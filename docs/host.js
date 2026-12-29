import { EV, A11Y_ACT, ROLE, A11Y_FLAG, CTRL_OVERLAY, EDIT_OP, STRIDE } from './abi.js'
import { bindEditor } from './editor.js'
import { openWindow } from './window.js?v=f1f7860f69'
import { load, renderer } from './render.js?v=f1f7860f69'

// Browsers wrap `setTimeout` delays past signed 32-bit int max to 1 ms.
export const MAX_TIMEOUT_MS = 2_147_483_647

export function clampTimeoutMs(delayMs) {
  if (typeof delayMs !== 'number' || Number.isNaN(delayMs) || delayMs <= 0) return 0
  if (!Number.isFinite(delayMs) || delayMs >= MAX_TIMEOUT_MS) return MAX_TIMEOUT_MS
  return Math.ceil(delayMs)
}

function applyOverlayBoxStyle(el) {
  el.style.position = 'absolute'
  el.style.inset = '0'
  el.style.width = '100%'
  el.style.height = '100%'
  el.style.pointerEvents = 'none'
}

// Mounts `#overlay`, `#overlay-labels`, and `#access-overlay` directly after `#access` so
// opaque overlays paint above base HTML inputs while overlay-owned controls stay visible
// above `#overlay-labels` and `pointer-events: none` keeps uncovered controls interactive.
export function ensureOverlayCanvases(surface, access) {
  const createdIds = []
  const placeAfter = (id, tag, ariaHidden, after) => {
    let c = document.getElementById(id)
    if (!c) {
      c = document.createElement(tag)
      c.id = id
      createdIds.push(id)
    }
    if (ariaHidden) c.setAttribute('aria-hidden', 'true')
    applyOverlayBoxStyle(c)
    const next = after?.parentNode === surface ? after.nextSibling : null
    if (next !== c) {
      if (next) surface.insertBefore(c, next)
      else if (c.parentNode !== surface || c.nextSibling !== null) surface.appendChild(c)
    }
    return c
  }
  const overlayBack = placeAfter('overlay', 'canvas', true, access)
  const overlayLabels = placeAfter('overlay-labels', 'canvas', true, overlayBack)
  const accessOverlay = placeAfter('access-overlay', 'div', false, overlayLabels)
  return { overlayBack, overlayLabels, accessOverlay, createdIds }
}

const HOST_STYLE_ID = 'blood-ui-host-style'
const HOST_STYLE_CSS = `@layer blood-ui-host {
  #surface { position: relative; }
  #surface > :is(canvas, #access, #access-overlay),
  :is(#access, #access-overlay) button { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  :is(#access, #access-overlay) button { margin: 0; background: none; border: 0; padding: 0; color: transparent; border-radius: 8px; }
  :is(#access, #access-overlay) button:focus-visible { outline: 2px solid #F4F4F5; outline-offset: 2px; border-radius: 8px; }
  :is(#access, #access-overlay) input { position: absolute; top: 0; left: 0; margin: 0; pointer-events: auto; user-select: text; touch-action: auto; background: transparent; border: 0; padding: 0 12px; font: 1rem -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', 'Hiragino Sans', 'Noto Sans JP', system-ui, sans-serif; color: #F4F4F5; caret-color: #F4F4F5; border-radius: 8px; min-width: 0; box-sizing: border-box; outline: none; }
  :is(#access, #access-overlay):not(.blood-focus) input:focus-visible,
  :is(#access, #access-overlay).no-shapes input:focus-visible { outline: 2px solid #F4F4F5; outline-offset: 2px; }
  @media (forced-colors: none) {
    :is(#access, #access-overlay).blood-focus:not(.no-shapes) button:focus-visible { outline: none; }
  }
  @media (forced-colors: active) {
    :is(#access, #access-overlay) input:focus { outline: 2px solid Highlight; }
  }
  :is(#access, #access-overlay).pointer-focus :is(input, button):focus { outline: none; }
  .blood-ui-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; pointer-events: none; }
}`
const hostStyleState = new WeakMap()

// Prepends layered fallback CSS for the invisible accessibility mirror so host pages do not need
// to duplicate mirror positioning/hiding rules; both later host @layers and unlayered CSS win.
export function ensureHostStyle() {
  if (typeof document === 'undefined' || !document.head) return () => {}
  const doc = document
  const head = doc.head
  let state = hostStyleState.get(doc)
  if (!state) {
    state = { refs: 0, ownedEl: null }
    hostStyleState.set(doc, state)
  }
  const existingStyle = doc.getElementById(HOST_STYLE_ID)
  if (!existingStyle) {
    const styleEl = doc.createElement('style')
    styleEl.id = HOST_STYLE_ID
    styleEl.textContent = HOST_STYLE_CSS
    head.insertBefore(styleEl, head.firstChild ?? null)
    state.ownedEl = styleEl
  } else if (state.ownedEl && existingStyle !== state.ownedEl) {
    state.ownedEl = null
  }
  state.refs++
  let released = false
  return () => {
    if (released) return
    released = true
    state.refs = Math.max(0, state.refs - 1)
    if (state.refs === 0) {
      if (state.ownedEl && state.ownedEl.isConnected !== false) state.ownedEl.remove()
      state.ownedEl = null
      hostStyleState.delete(doc)
    }
  }
}

function applySrOnlyStyle(el) {
  el.style.position = 'absolute'
  el.style.width = '1px'
  el.style.height = '1px'
  el.style.padding = '0'
  el.style.margin = '-1px'
  el.style.overflow = 'hidden'
  el.style.clipPath = 'inset(50%)'
  el.style.whiteSpace = 'nowrap'
  el.style.border = '0'
  el.style.pointerEvents = 'none'
}

// Pre-mounts polite/assertive live regions as siblings before `surface` (outside `#access` and
// `#access-overlay`) so modal `inert` masking never silences announcements and `surface.children`
// ordering stays unchanged.
export function ensureLiveRegions(surface) {
  const parent = surface?.parentNode
  if (typeof document === 'undefined' || !parent) {
    return { polite: null, assertive: null, createdIds: [] }
  }
  const createdIds = []
  const mount = (id, politeness) => {
    let node = document.getElementById(id)
    let created = false
    if (!node) {
      node = document.createElement('div')
      node.id = id
      applySrOnlyStyle(node)
      createdIds.push(id)
      created = true
    }
    if (node.classList && !node.classList.contains('blood-ui-sr-only')) node.classList.add('blood-ui-sr-only')
    if (node.getAttribute?.('aria-live') == null) node.setAttribute?.('aria-live', politeness)
    if (node.getAttribute?.('aria-atomic') == null) node.setAttribute?.('aria-atomic', 'true')
    if ((created || !node.parentNode) && node.parentNode !== parent) parent.insertBefore(node, surface)
    return node
  }
  try {
    const polite = mount('blood-ui-live-polite', 'polite')
    const assertive = mount('blood-ui-live-assertive', 'assertive')
    return { polite, assertive, createdIds }
  } catch (err) {
    for (const id of createdIds) document.getElementById(id)?.remove()
    throw err
  }
}

// Clears synchronously and writes on a 0 ms timer (not requestAnimationFrame, which suspends in
// hidden tabs) so repeated identical messages re-announce and same-tick messages coalesce.
export function createAnnouncer(politeEl, assertiveEl) {
  let destroyed = false
  const makeSlot = el => ({ el, pending: [], timer: null })
  const politeSlot = makeSlot(politeEl)
  const assertiveSlot = makeSlot(assertiveEl)
  const flush = slot => {
    slot.timer = null
    if (destroyed || !slot.el || !slot.pending.length) { slot.pending.length = 0; return }
    const msg = slot.pending.join('\n')
    slot.pending.length = 0
    slot.el.textContent = msg
  }
  const announce = (text, polite = true) => {
    if (destroyed || typeof text !== 'string') return false
    const cleaned = text.replace(/\u200B+$/g, '')
    if (!cleaned.trim()) return false
    const slot = polite ? politeSlot : assertiveSlot
    if (!slot.el) return false
    slot.pending.push(cleaned)
    if (slot.timer === null) {
      slot.el.textContent = ''
      if (typeof setTimeout === 'function') {
        slot.timer = setTimeout(() => flush(slot), 0)
      } else {
        flush(slot)
      }
    }
    return true
  }
  const destroy = () => {
    destroyed = true
    for (const slot of [politeSlot, assertiveSlot]) {
      if (slot.timer !== null && typeof clearTimeout === 'function') clearTimeout(slot.timer)
      slot.timer = null
      slot.pending.length = 0
    }
  }
  return { announce, destroy }
}

const encoder = new TextEncoder()

const ev = { resize: EV.resize, move: EV.move, down: EV.down, up: EV.up, scroll: EV.scroll, key: EV.key, cancel: EV.blur, access: EV.a11yAction }
const press = A11Y_ACT.press, focus = A11Y_ACT.focus
const el = id => document.getElementById(id)
const setText = (id, text) => { const n = el(id); if (n) n.textContent = text }
const posFinite = v => Number.isFinite(v) && v > 0 ? v : 0
const clampI32 = v => v > 0x7fffffff ? 0x7fffffff : v < -0x80000000 ? -0x80000000 : (Math.round(v) || 0)
const isInputElement = node => !!node && (typeof HTMLInputElement !== 'undefined' ? node instanceof HTMLInputElement : node.tagName === 'INPUT')
const isEditableTarget = node => isInputElement(node) || (!!node && (node.tagName === 'TEXTAREA' || !!node.isContentEditable))
const isTextTarget = node => isEditableTarget(node) || (!!node && node.tagName === 'SELECT')
const INTERACTIVE_SELECTOR = 'a,button,summary,details,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[tabindex]:not([tabindex="-1"])'
const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'SUMMARY', 'DETAILS', 'INPUT', 'TEXTAREA', 'SELECT'])
const isInteractiveOutside = node => {
  for (let cur = node; cur; cur = cur.parentNode) {
    if (typeof cur.closest === 'function') return !!cur.closest(INTERACTIVE_SELECTOR)
    if (INTERACTIVE_TAGS.has(cur.tagName) || cur.isContentEditable) return true
    const ce = cur.attrs?.contenteditable
    if (ce !== undefined && ce !== 'false') return true
    const ti = cur.attrs?.tabindex ?? (typeof cur.tabIndex === 'number' && cur.tabIndex >= 0 ? String(cur.tabIndex) : undefined)
    if (ti !== undefined && ti !== '' && ti !== '-1') return true
  }
  return false
}
const f32Scratch = new Float32Array(1)
const u32Scratch = new Uint32Array(f32Scratch.buffer)

// Dual 32-bit FNV-1a snapshot of the rendered frame's geometry, text, and metadata planes,
// evaluated only around synchronous `EV.scroll` steps when `captureScroll` is false so unconsumed
// wheel/page-key events fall through to the host page without changing the ABI v2 wire contract.
function frameDigest(frame) {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  const mix = v => {
    const x = v >>> 0
    h1 = Math.imul(h1 ^ x, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ ((x >>> 16) | (x << 16)), 0x85ebca6b) >>> 0
  }
  const mixF32 = v => { f32Scratch[0] = v; mix(u32Scratch[0]) }
  const mixBytes = (view, count, stride) => {
    const n = (count || 0) * stride
    mix(n)
    if (!n || !view) return
    const len = Math.min(n, view.byteLength)
    const u8 = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, len)
    let i = 0
    for (; i + 4 <= len; i += 4) {
      mix(u8[i] | (u8[i + 1] << 8) | (u8[i + 2] << 16) | (u8[i + 3] << 24))
    }
    for (; i < len; i++) mix(u8[i])
  }
  const mixStr = s => {
    if (!s) { mix(0); return }
    mix(s.length)
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i))
  }
  mixBytes(frame.quads, frame.count, STRIDE.quad)
  mixBytes(frame.tris, frame.triCount, STRIDE.tri)
  mixBytes(frame.icons, frame.iconCount, STRIDE.icon)
  mixBytes(frame.glyphs, frame.glyphCount, STRIDE.glyph)
  mixBytes(frame.strokes, frame.strokeCount, STRIDE.stroke)
  mixBytes(frame.images, frame.imageCount, STRIDE.image)
  mixBytes(frame.clips, frame.clipCount, STRIDE.clip)
  mixBytes(frame.text, frame.textBytes, 1)
  mixBytes(frame.names, frame.nameBytes, 1)
  mixBytes(frame.runBytes, frame.runBytes ? frame.runBytes.byteLength : 0, 1)
  const runs = frame.runs
  mix(runs ? runs.length : 0)
  if (runs) {
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i]
      mixF32(r.x); mixF32(r.y); mixF32(r.w); mixF32(r.h)
      if (r.bounds) { mix(1); mixF32(r.bounds[0]); mixF32(r.bounds[1]); mixF32(r.bounds[2]); mixF32(r.bounds[3]) } else mix(0)
      if (r.radii) { mix(1); mixF32(r.radii[0]); mixF32(r.radii[1]); mixF32(r.radii[2]); mixF32(r.radii[3]) } else mix(0)
      mixF32(r.size); mix(r.face); mix(r.align); mix(r.overlay ? 1 : 0)
      mixStr(r.ink); mixStr(r.text)
    }
  }
  const ctrls = frame.controls
  mix(ctrls ? ctrls.length : 0)
  if (ctrls) {
    for (let i = 0; i < ctrls.length; i++) {
      const c = ctrls[i]
      mix(Number(c.id & 0xffffffffn)); mix(Number((c.id >> 32n) & 0xffffffffn))
      mix(c.role); mix(c.flags); mix(c.posInSet || 0); mix(c.setSize || 0)
      mixF32(c.rect[0]); mixF32(c.rect[1]); mixF32(c.rect[2]); mixF32(c.rect[3])
      mixStr(c.name); mixStr(c.value)
    }
  }
  mix(frame.modal ? 1 : 0)
  const surfs = frame.surfaces
  mix(surfs ? surfs.length : 0)
  if (surfs) {
    for (let i = 0; i < surfs.length; i++) {
      const s = surfs[i]
      mix(s.slotId); mix((s.visible ? 1 : 0) | (s.overlay ? 2 : 0))
      mixF32(s.rect[0]); mixF32(s.rect[1]); mixF32(s.rect[2]); mixF32(s.rect[3])
      mixF32(s.clip[0]); mixF32(s.clip[1]); mixF32(s.clip[2]); mixF32(s.clip[3])
      if (s.radii) { mix(1); mixF32(s.radii[0]); mixF32(s.radii[1]); mixF32(s.radii[2]); mixF32(s.radii[3]) } else mix(0)
    }
  }
  mix(frame.wakeup?.kind === 'now' ? 2 : frame.wakeup?.kind === 'at' ? 1 : 0)
  return `${h1}:${h2}`
}
const isNavKey = key => typeof key === 'string' && (
  key === 'Tab' || key === 'Enter' || key === ' ' ||
  key.startsWith('Arrow') || key === 'Home' || key === 'End' || key === 'PageUp' || key === 'PageDown'
)
const keyCode = key => key === 'Enter' ? 13
  : key === 'Escape' ? 27
  : typeof key === 'string' && key.length === 1 ? key.codePointAt(0)
  : 0

// The DOM is a keyboard and accessibility surface split between base (`#access`) and overlay
// (`#access-overlay`) containers. Pointer hits are resolved inside Window.input, even when
// controls cross in the middle of a spring.
export function semantics(access, accessOverlay, send, commit, getPointerMode = null) {
  const containers = accessOverlay ? [access, accessOverlay] : [access]
  const nodes = new Map()
  const pendingMoves = new Map()
  const pendingBlurDrops = new Map()
  const parked = new Set()
  let syncing = false, destroyed = false, lastFocus = 0n, syncedFocus = 0n, blurring = null
  let lastSyncOwned = false, hadExternalBlur = false
  let modalOpen = false, modalReturnId = 0n, modalReturnEl = null
  let prevAccessInert = false, prevAccessAriaHidden = null
  let prevOverlayRole = null, prevOverlayAriaModal = null, prevOverlayTabIndex = null, prevOverlayAriaLabel = null
  const restoreModalAttrs = () => {
    if (!modalOpen || !accessOverlay) return
    modalOpen = false
    access.inert = !!prevAccessInert
    if (prevAccessAriaHidden === null) access.removeAttribute?.('aria-hidden')
    else access.setAttribute?.('aria-hidden', prevAccessAriaHidden)
    if (prevOverlayRole === null) accessOverlay.removeAttribute?.('role')
    else accessOverlay.setAttribute?.('role', prevOverlayRole)
    if (prevOverlayAriaModal === null) accessOverlay.removeAttribute?.('aria-modal')
    else accessOverlay.setAttribute?.('aria-modal', prevOverlayAriaModal)
    if (prevOverlayTabIndex === null) accessOverlay.removeAttribute?.('tabindex')
    else accessOverlay.setAttribute?.('tabindex', prevOverlayTabIndex)
    if (prevOverlayAriaLabel === null) accessOverlay.removeAttribute?.('aria-label')
    else accessOverlay.setAttribute?.('aria-label', prevOverlayAriaLabel)
  }
  const action = (kind, id) => send(ev.access, kind, Number(id & 0xffffffffn), Number(id >> 32n))
  const inAccess = target => !!target && containers.some(c => c.contains(target))
  const setClass = (name, on) => { for (const c of containers) c.classList.toggle(name, on) }
  const parkNode = b => {
    b.dataset.offscreen = '1'
    b.style.position = 'fixed'
    b.style.left = '-9999px'
    b.style.top = '-9999px'
    b.style.width = '1px'
    b.style.height = '1px'
    b.style.opacity = '0'
    b.style.pointerEvents = 'none'
    b.style.overflow = 'hidden'
    b.style.transform = ''
  }
  const unparkNode = b => {
    delete b.dataset.offscreen
    b.style.position = ''
    b.style.left = ''
    b.style.top = ''
    b.style.width = ''
    b.style.height = ''
    b.style.opacity = ''
    b.style.pointerEvents = ''
    b.style.overflow = ''
  }
  const clearBlurDrop = b => {
    const entry = pendingBlurDrops.get(b)
    if (!entry) return undefined
    pendingBlurDrops.delete(b)
    if (entry.timer !== null && typeof clearTimeout === 'function') clearTimeout(entry.timer)
    return entry.id
  }
  const dropNode = (id, b) => {
    parked.delete(id)
    pendingMoves.delete(id)
    clearBlurDrop(b)
    if (nodes.get(id) === b) nodes.delete(id)
    b.remove()
  }
  const scheduleBlurDrop = (id, b) => {
    if (!inAccess(b)) {
      const shouldClear = !syncing && lastFocus === id && !inAccess(document.activeElement)
      dropNode(id, b)
      if (shouldClear) action(focus, 0n)
      return
    }
    clearBlurDrop(b)
    // Keep `b` attached until `focusout` bubbles to `#access` / `#access-overlay` so an
    // external blur emits `action(focus, 0n)` before detaching; sweep on a macrotask (not a
    // microtask, which browsers run between `blur` and `focusout` while `activeElement` is
    // `body`) if a synthetic `blur` fires without a matching `focusout`.
    const entry = { id, timer: null }
    pendingBlurDrops.set(b, entry)
    if (typeof setTimeout === 'function') {
      entry.timer = setTimeout(() => {
        entry.timer = null
        if (destroyed || pendingBlurDrops.get(b) !== entry) return
        pendingBlurDrops.delete(b)
        if (!syncing && parked.has(id) && nodes.get(id) === b && !b.isComposing?.() && document.activeElement !== b) {
          const shouldClear = lastFocus === id && !inAccess(document.activeElement)
          dropNode(id, b)
          if (shouldClear) action(focus, 0n)
        }
      }, 0)
    }
  }
  const dropParked = (id, b) => {
    if (blurring === b) {
      scheduleBlurDrop(id, b)
      return
    }
    const shouldClear = !syncing && lastFocus === id && !inAccess(document.activeElement)
    dropNode(id, b)
    if (shouldClear) action(focus, 0n)
  }

  function insertPreservingFocus(b, host, ref) {
    const wasFocused = document.activeElement === b
    let saved = null, savedScroll = null
    if (wasFocused) {
      if (typeof b.setSelectionRange === 'function' && b.selectionStart != null && b.selectionEnd != null) {
        saved = { start: b.selectionStart, end: b.selectionEnd, dir: b.selectionDirection }
      }
      if (typeof b.scrollLeft === 'number') savedScroll = b.scrollLeft
    }
    b.setReparenting?.(true)
    try {
      host.insertBefore(b, ref)
      if (wasFocused) {
        b.focus({ preventScroll: true })
        if (saved) b.setSelectionRange(saved.start, saved.end, saved.dir)
        if (savedScroll !== null) b.scrollLeft = savedScroll
      }
    } finally {
      b.setReparenting?.(false)
    }
  }

  function flushPendingMove(id, b) {
    const pending = pendingMoves.get(id)
    if (!pending || destroyed || nodes.get(id) !== b || b.isComposing?.()) return
    pendingMoves.delete(id)
    const { host, idx } = pending
    const ref = host.children[idx] ?? null
    if (b.parentNode === host && (ref === b || b.nextSibling === ref)) return
    const prevSyncing = syncing
    syncing = true
    try {
      insertPreservingFocus(b, host, ref === b ? b.nextSibling : ref)
    } finally {
      syncing = prevSyncing
    }
  }

  function create(id, input) {
    const b = document.createElement(input ? 'input' : 'button')
    if (input) {
      b.syncEditor = bindEditor(
        b,
        id,
        (cid, op, anchor, caret, text, basis) => {
          if (destroyed || nodes.get(id) !== b) return
          return commit(cid, op, anchor, caret, text, basis)
        },
        () => {
          if (destroyed || nodes.get(id) !== b) return
          if (parked.has(id) && !b.isComposing?.() && (document.activeElement !== b || lastFocus !== id)) {
            dropParked(id, b)
            return
          }
          flushPendingMove(id, b)
        },
      )
      const prevBlur = b.onblur
      b.onblur = e => {
        const prevBlurring = blurring
        blurring = b
        try {
          prevBlur?.(e)
        } finally {
          blurring = prevBlurring
        }
        if (!syncing && parked.has(id) && nodes.get(id) === b && !b.isComposing?.() && !pendingBlurDrops.has(b)) {
          scheduleBlurDrop(id, b)
        }
      }
    } else b.type = 'button'
    b.dataset.id = id.toString(16).padStart(16, '0')
    b.onfocus = () => {
      if (syncing) return
      hadExternalBlur = false
      clearBlurDrop(b)
      for (const pid of [...parked]) {
        if (pid === id) continue
        const pb = nodes.get(pid)
        if (pb && !pb.isComposing?.()) dropNode(pid, pb)
      }
      setClass('pointer-focus', !!(getPointerMode && getPointerMode()))
      action(focus, id)
      if (input && !b.readOnly) {
        const end = encoder.encode(b.value).length
        commit(id, EDIT_OP.select, end, end, '', b.syncEditor.rev())
      }
    }
    if (!input) b.onclick = () => action(press, id)
    nodes.set(id, b)
    return b
  }

  const onFocusOut = e => {
    const target = e.target
    const dropId = target ? clearBlurDrop(target) : undefined
    if (!syncing && !inAccess(e.relatedTarget) && e.relatedTarget !== access.parentNode) {
      hadExternalBlur = true
    }
    const emitClear = !syncing && !inAccess(e.relatedTarget) && (dropId === undefined || lastFocus === dropId)
    if (dropId !== undefined && !syncing && parked.has(dropId) && !target.isComposing?.() && nodes.get(dropId) === target) {
      dropNode(dropId, target)
    }
    if (emitClear) action(focus, 0n)
  }
  const onKeyDown = e => {
    if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return
    const wasPointer = !!(getPointerMode && getPointerMode())
    if (isTextTarget(e.target)) {
      if (e.target.isComposing?.()) return
      if (e.key === 'Escape' && isEditableTarget(e.target) && inAccess(e.target)) {
        e.preventDefault()
        setClass('pointer-focus', false)
        if (!e.repeat) send(ev.key, e.shiftKey ? 2 : 0, 27)
        else if (wasPointer) send(ev.key, 0, 0)
        return
      }
      if (e.key === 'Tab') {
        setClass('pointer-focus', false)
        if (wasPointer) send(ev.key, 0, 0)
      }
      return
    }
    const code = keyCode(e.key)
    if (code || isNavKey(e.key)) setClass('pointer-focus', false)
    if (!code) {
      // Emit zero-key sentinel when switching from pointer to keyboard so Blood clears
      // pointer modality without preventing native Tab/Shift+Tab or arrow navigation.
      if (wasPointer && isNavKey(e.key)) send(ev.key, 0, 0)
      return
    }
    e.preventDefault()
    if (!e.repeat) send(ev.key, e.shiftKey ? 2 : 0, code)
    else if (wasPointer) send(ev.key, 0, 0)
  }
  for (const c of containers) {
    c.addEventListener('focusout', onFocusOut)
    c.onkeydown = onKeyDown
  }

  const sync = (frame, pointerDown) => {
    const prevSyncing = syncing
    syncing = true
    let clearedParkedFocus = false
    let restoredFocusId = 0n
    const active = document.activeElement
    const prevFocus = lastFocus
    const nextFocus = frame.focus ?? 0n
    const surfaceEl = access.parentNode
    const isSurfaceOwned = node => !!node && (inAccess(node) || (surfaceEl != null && node === surfaceEl))
    const activeWasOwned = isSurfaceOwned(active)
    const activeWasInBase = !!(active && access.contains(active))
    const activeWasInAccess = inAccess(active)
    const activeComposing = !!(activeWasInAccess && active.isComposing?.())
    // Capture the active control's ID before control reconciliation drops occluded/removed nodes.
    let activeId = 0n
    if (activeWasInAccess) {
      for (const [id, b] of nodes) {
        if (b === active) { activeId = id; break }
      }
    }
    if (activeWasOwned) hadExternalBlur = false
    try {
      lastFocus = nextFocus
      const pointerFocus = !!(pointerDown || frame.pointerFocus || (getPointerMode && getPointerMode()))
      setClass('blood-focus', !!frame.ring && !pointerFocus)
      if (pointerFocus) setClass('pointer-focus', true)
      else if (getPointerMode || frame.pointerFocus === false || frame.ring || !frame.focus) setClass('pointer-focus', false)
      const live = new Set()
      let baseIx = 0, ovIx = 0
      for (const c of frame.controls) {
        live.add(c.id)
        const isOverlay = !!(c.flags & CTRL_OVERLAY)
        const host = (isOverlay && accessOverlay) ? accessOverlay : access
        const idx = host === accessOverlay ? ovIx++ : baseIx++
        const input = c.role === ROLE.textField
        let b = nodes.get(c.id)
        if (b && input !== isInputElement(b)) { dropNode(c.id, b); b = null }
        b ??= create(c.id, input)
        if (parked.delete(c.id)) {
          clearBlurDrop(b)
          unparkNode(b)
        }
        const [x, y, w, h] = c.rect
        b.style.transform = `translate3d(${x}px,${y}px,0)`
        b.style.width = `${w}px`
        b.style.height = `${h}px`
        const disabled = !!(c.flags & A11Y_FLAG.disabled)
        if (b.disabled !== disabled) b.disabled = disabled
        const readOnly = !!(c.flags & A11Y_FLAG.readOnly)
        if (input) {
          if (b.readOnly !== readOnly) b.readOnly = readOnly
        }
        if (b.ariaLabel !== c.name) b.ariaLabel = c.name
        if (input) b.syncEditor(c, frame)
        const isPlainButton = !input && c.role !== ROLE.switch
        if (isPlainButton && (c.flags & A11Y_FLAG.selectable)) b.ariaPressed = String(!!(c.flags & A11Y_FLAG.selected))
        else b.removeAttribute('aria-pressed')
        // Only emit aria-expanded="true" on plain buttons: the 6-bit A11Y_FLAG ABI has no EXPANDABLE
        // bit, and ARIA 1.2 disallows aria-expanded on textbox/switch (and aria-posinset/aria-setsize
        // on button/switch/checkbox/textbox; posInSet/setSize stay decoded for Phase 1 set roles).
        if (isPlainButton && (c.flags & A11Y_FLAG.expanded)) b.setAttribute('aria-expanded', 'true')
        else b.removeAttribute('aria-expanded')
        b.removeAttribute('aria-posinset')
        b.removeAttribute('aria-setsize')
        const isMixedSwitch = c.role === ROLE.switch && c.value === 'mixed'
        if (c.role === ROLE.switch) {
          const wantRole = isMixedSwitch ? 'checkbox' : 'switch'
          const checked = isMixedSwitch ? 'mixed' : String(!!(c.flags & A11Y_FLAG.checked))
          if (b.role !== wantRole) b.role = wantRole
          if (b.ariaChecked !== checked) b.ariaChecked = checked
        } else if (b.role) {
          b.removeAttribute('role')
          b.removeAttribute('aria-checked')
        }
        const desc = !input && c.value && c.value !== c.name && !isMixedSwitch ? c.value : ''
        if (desc) b.setAttribute('aria-description', desc)
        else b.removeAttribute('aria-description')
        const ref = host.children[idx] ?? null
        if (b.parentNode === host && (ref === b || b.nextSibling === ref)) {
          pendingMoves.delete(c.id)
        } else if (b.parentNode && typeof host.moveBefore === 'function' && b.isConnected && host.isConnected && (!b.getRootNode || !host.getRootNode || b.getRootNode() === host.getRootNode())) {
          pendingMoves.delete(c.id)
          b.setReparenting?.(true)
          try {
            host.moveBefore(b, ref === b ? b.nextSibling : ref)
          } finally {
            b.setReparenting?.(false)
          }
        } else if (b.parentNode && b.isComposing?.()) {
          pendingMoves.set(c.id, { host, idx })
        } else {
          pendingMoves.delete(c.id)
          insertPreservingFocus(b, host, ref === b ? b.nextSibling : ref)
        }
      }
      for (const [id, b] of nodes) {
        if (live.has(id)) continue
        if (isInputElement(b) && frame.focus === id && frame.focusValue === null) {
          if (!b.readOnly) b.readOnly = true
          b.cancelComposition?.(false)
        }
        const composing = !!b.isComposing?.()
        if (isEditableTarget(b) && (composing || (document.activeElement === b && frame.focus === id))) {
          pendingMoves.delete(id)
          if (!parked.has(id)) {
            parked.add(id)
            parkNode(b)
          }
          if (frame.focus === id && frame.focusValue !== undefined && frame.focusValue !== null) {
            if (b.readOnly) b.readOnly = false
            b.syncEditor({ value: frame.focusValue }, frame)
          }
          continue
        }
        if (parked.has(id) && !composing && frame.focus === id && !inAccess(document.activeElement)) {
          clearedParkedFocus = true
        }
        dropNode(id, b)
      }
      const activeStillComposing = !!(activeWasInAccess && active.isComposing?.())
      const wantModal = !!(frame.modal && accessOverlay)
      let modalJustOpened = false
      let modalRestoreTarget = null
      let modalRestoreId = 0n
      if (wantModal && !modalOpen) {
        modalOpen = true
        modalJustOpened = true
        prevAccessInert = !!access.inert
        prevAccessAriaHidden = access.getAttribute?.('aria-hidden') ?? null
        prevOverlayRole = accessOverlay.getAttribute?.('role') ?? null
        prevOverlayAriaModal = accessOverlay.getAttribute?.('aria-modal') ?? null
        prevOverlayTabIndex = accessOverlay.getAttribute?.('tabindex') ?? null
        prevOverlayAriaLabel = accessOverlay.getAttribute?.('aria-label') ?? null
        modalReturnId = 0n
        modalReturnEl = null
        if (active && (activeWasInBase || (surfaceEl != null && active === surfaceEl))) {
          modalReturnEl = active
          modalReturnId = activeId
        } else if (activeWasInAccess) {
          modalReturnEl = surfaceEl ?? null
        }
        access.inert = true
        access.setAttribute?.('aria-hidden', 'true')
        accessOverlay.setAttribute?.('role', 'dialog')
        accessOverlay.setAttribute?.('aria-modal', 'true')
        if (prevOverlayAriaLabel === null && accessOverlay.getAttribute?.('aria-labelledby') == null) {
          accessOverlay.setAttribute?.('aria-label', 'Dialog')
        }
      } else if (!wantModal && modalOpen) {
        restoreModalAttrs()
        const savedId = modalReturnId
        const savedEl = modalReturnEl
        modalReturnId = 0n
        modalReturnEl = null
        const body = typeof document !== 'undefined' ? document.body : null
        const docEl = typeof document !== 'undefined' ? document.documentElement : null
        const canRestore = !activeStillComposing && (
          activeWasOwned || (lastSyncOwned && !hadExternalBlur && (active == null || active === body || active === docEl))
        )
        if (canRestore && (nextFocus === 0n || nextFocus === savedId)) {
          const byId = savedId !== 0n && !parked.has(savedId) ? nodes.get(savedId) ?? null : null
          let cand = savedId !== 0n ? byId : savedEl
          if (!cand || cand.dataset?.offscreen === '1' || cand.disabled || cand.isConnected === false || !isSurfaceOwned(cand)) {
            cand = surfaceEl ?? null
          }
          if (cand && typeof cand.focus === 'function') {
            modalRestoreTarget = cand
            if (byId && cand === byId) modalRestoreId = savedId
          }
        }
      }

      const focusMoved = nextFocus !== prevFocus
      if (focusMoved) syncedFocus = 0n
      const target = nextFocus !== 0n && !parked.has(nextFocus) ? nodes.get(nextFocus) ?? null : null
      const targetUsable = !!(target && !target.disabled && (!modalOpen || !access.contains(target)))
      const effectiveComposing = activeStillComposing && !(modalOpen && activeWasInBase)
      const focusDom = el => {
        if (!el || typeof el.focus !== 'function') return
        el.setReparenting?.(true)
        try {
          el.focus({ preventScroll: true })
        } finally {
          el.setReparenting?.(false)
        }
      }
      const focusOverlayFallback = () => {
        if (!accessOverlay) return
        const firstOv = [...(accessOverlay.children ?? [])].find(ch => !ch.disabled && !ch.dataset?.offscreen && typeof ch.focus === 'function')
        if (firstOv) {
          if (document.activeElement !== firstOv) focusDom(firstOv)
          for (const [id, b] of nodes) {
            if (b === firstOv) { syncedFocus = id; if (nextFocus !== id) restoredFocusId = id; break }
          }
        } else if (typeof accessOverlay.focus === 'function') {
          if (prevOverlayTabIndex === null) accessOverlay.setAttribute?.('tabindex', '-1')
          if (document.activeElement !== accessOverlay) focusDom(accessOverlay)
        } else if (surfaceEl && document.activeElement !== surfaceEl) {
          focusDom(surfaceEl)
        }
      }
      if (pointerDown) {
        if (targetUsable) {
          target.focus({ preventScroll: true })
          syncedFocus = nextFocus
        } else if (modalJustOpened && activeWasInBase) {
          focusOverlayFallback()
        }
      } else if (!effectiveComposing) {
        if (targetUsable && syncedFocus !== nextFocus && activeWasOwned) {
          if (document.activeElement !== target) focusDom(target)
          syncedFocus = nextFocus
        } else if (targetUsable && document.activeElement === target) {
          syncedFocus = nextFocus
        } else if (modalJustOpened && activeWasOwned && (!accessOverlay.contains(active) || active.isConnected === false)) {
          focusOverlayFallback()
        } else if (modalRestoreTarget && document.activeElement !== modalRestoreTarget) {
          focusDom(modalRestoreTarget)
          if (modalRestoreId !== 0n) {
            syncedFocus = modalRestoreId
            if (nextFocus === 0n) restoredFocusId = modalRestoreId
          }
        } else if (focusMoved && nextFocus === 0n && activeWasInAccess) {
          if (modalOpen) focusOverlayFallback()
          else if (surfaceEl && typeof surfaceEl.focus === 'function') focusDom(surfaceEl)
          else active.blur?.()
        } else if (modalOpen && activeWasOwned && (!accessOverlay.contains(document.activeElement) || document.activeElement?.isConnected === false)) {
          focusOverlayFallback()
        }
      }
      lastSyncOwned = isSurfaceOwned(document.activeElement)
    } finally {
      syncing = prevSyncing
    }
    if (clearedParkedFocus && !destroyed && !syncing) action(focus, 0n)
    else if (restoredFocusId !== 0n && !destroyed && !syncing) action(focus, restoredFocusId)
  }
  sync.destroy = () => {
    destroyed = true
    restoreModalAttrs()
    lastSyncOwned = false
    hadExternalBlur = false
    modalReturnId = 0n
    modalReturnEl = null
    for (const c of containers) {
      c.removeEventListener('focusout', onFocusOut)
      c.onkeydown = null
    }
    for (const b of [...pendingBlurDrops.keys()]) clearBlurDrop(b)
    for (const id of [...parked]) nodes.get(id)?.remove()
    parked.clear()
    pendingMoves.clear()
    nodes.clear()
  }
  return sync
}

export async function start(opts = {}) {
  const surface = el('surface'), access = el('access'), back = el('back'), labelsEl = el('labels')
  const missing = [
    ['#surface', surface],
    ['#access', access],
    ['#back', back],
    ['#labels', labelsEl],
  ].filter(([, node]) => !node).map(([id]) => id)
  if (missing.length) {
    throw Error(`Missing required surface element: ${missing.join(', ')}`)
  }
  const captureScroll = opts?.captureScroll !== undefined
    ? !!opts.captureScroll : surface.dataset.captureScroll === 'true'
  const fixedHeight = surface.dataset.height && surface.dataset.height !== 'auto'
    ? posFinite(Number(surface.dataset.height)) : 0
  if (fixedHeight > 0) surface.style.height = `${fixedHeight}px`
  const ink = labelsEl.getContext('2d')
  const { overlayBack, overlayLabels, accessOverlay, createdIds: createdOverlayIds } = ensureOverlayCanvases(surface, access)
  const overlayInk = overlayLabels.getContext('2d')
  let releaseHostStyle = () => {}
  let createdLiveIds = []
  let announcer = createAnnouncer(null, null)
  const removeCreatedOverlays = () => {
    announcer.destroy()
    for (const id of createdOverlayIds) el(id)?.remove()
    for (const id of createdLiveIds) el(id)?.remove()
    releaseHostStyle()
  }
  try {
    releaseHostStyle = ensureHostStyle()
    const live = ensureLiveRegions(surface)
    createdLiveIds = live.createdIds
    announcer = createAnnouncer(live.polite, live.assertive)
  } catch (err) {
    removeCreatedOverlays()
    throw err
  }

  let startupLoss = null
  let runtimeReady = false
  const onDeviceLost = err => {
    if (!runtimeReady) {
      startupLoss ??= err
      return
    }
    failRuntime(err, true)
  }
  const [wasmRes, renRes] = await Promise.allSettled([
    load('surface.wasm?v=f1f7860f69').then(r => r.arrayBuffer()),
    renderer(back, onDeviceLost, overlayBack),
  ])
  let destroyRenderer = renRes.status === 'fulfilled' ? renRes.value[2] : () => {}
  if (wasmRes.status === 'rejected') { destroyRenderer(); removeCreatedOverlays(); throw wasmRes.reason }
  if (renRes.status === 'rejected') { removeCreatedOverlays(); throw renRes.reason }
  if (startupLoss) { destroyRenderer(); removeCreatedOverlays(); throw startupLoss }
  const bytes = wasmRes.value
  const [kind, draw] = renRes.value
  let width = 0, height = fixedHeight || posFinite(surface.clientHeight) || 134
  let scale = 1, serial = 0, sendSeq = 0, raf = 0, timer = 0, pointer = null, pointerCaptured = false
  let detachWindowPointer = null, observer = null, sync = null, tornDown = false
  let lastInputWasPointer = false, lastFrame = null, lastStepNow = 0
  let showShapes = el('back-toggle')?.checked !== false, showLabels = el('labels-toggle')?.checked !== false, lastInterleaved = false
  function applyShapesVis() {
    const vis = showShapes ? 'visible' : 'hidden'
    const backEl = el('back')
    if (backEl) backEl.style.visibility = vis
    const ov = el('overlay')
    if (ov) ov.style.visibility = vis
    access.classList.toggle('no-shapes', !showShapes)
    accessOverlay.classList.toggle('no-shapes', !showShapes)
  }
  function applyLabelsVis() {
    const vis = showLabels ? 'visible' : 'hidden'
    const lbl = el('labels')
    if (lbl) lbl.style.visibility = vis
    const ovl = el('overlay-labels')
    if (ovl) ovl.style.visibility = vis
  }
  const cleanups = []
  const listen = (target, type, fn, opts) => {
    if (!target) return
    target.addEventListener(type, fn, opts)
    cleanups.push(() => target.removeEventListener(type, fn, opts))
  }
  let ui
  try {
    ui = await openWindow(bytes, posFinite(surface.clientWidth), height, matchMedia('(prefers-reduced-motion: reduce)').matches)
  } catch (err) {
    destroyRenderer()
    removeCreatedOverlays()
    throw err
  }
  if (startupLoss) {
    destroyRenderer()
    removeCreatedOverlays()
    try { ui?.close() } catch {}
    throw startupLoss
  }
  runtimeReady = true

  function clearSchedule() {
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    if (timer) { clearTimeout(timer); timer = 0 }
  }

  function paint(frame) {
    lastInterleaved = !!draw(frame, width, height, scale, { baseInk: ink, overlayInk, showShapes, showLabels })
  }

  function releasePointer() {
    if (detachWindowPointer) {
      const detach = detachWindowPointer
      detachWindowPointer = null
      detach()
    }
    if (pointer === null) return
    const id = pointer
    const wasCaptured = pointerCaptured
    pointer = null
    pointerCaptured = false
    if (!wasCaptured || typeof surface.releasePointerCapture !== 'function') return
    try {
      if (typeof surface.hasPointerCapture !== 'function' || surface.hasPointerCapture(id)) {
        surface.releasePointerCapture(id)
      }
    } catch {}
  }

  function teardown() {
    if (tornDown) return
    tornDown = true
    lastFrame = null
    lastInterleaved = false
    releasePointer()
    observer?.disconnect()
    clearSchedule()
    sync?.destroy()
    while (cleanups.length) cleanups.pop()()
    destroyRenderer()
    while (access.firstChild) access.firstChild.remove()
    while (accessOverlay.firstChild) accessOverlay.firstChild.remove()
    removeCreatedOverlays()
    try { ui?.close() } catch {}
  }

  function failRuntime(err, forceTeardown = false) {
    lastFrame = null
    lastInterleaved = false
    if (forceTeardown || ui?.dead) teardown()
    else clearSchedule()
    fail(err)
  }

  function send(type = 0, mods = 0, a = 0, b = 0, now = performance.now()) {
    if (tornDown || ui.dead) return null
    const mySeq = ++sendSeq
    let frame
    lastFrame = null
    lastInterleaved = false
    try {
      if (type === ev.key) lastInputWasPointer = false
      lastStepNow = now
      frame = ui.step(now, type, mods, a, b)
      if (frame.quit) {
        setText('status', 'Closed')
        setText('counter', `${++serial} · closed`)
        teardown()
        return null
      }
      lastFrame = frame
      frame.pointerFocus = lastInputWasPointer
      paint(frame)
      sync(frame, type === ev.down)
    } catch (err) {
      failRuntime(err, serial === 0)
      return null
    }
    if (tornDown || ui.dead) return null
    if (sendSeq !== mySeq) return lastFrame
    const state = frame.wakeup.kind === 'now' ? 'moving' : frame.wakeup.kind === 'at' ? 'waiting' : 'at rest'
    setText('counter', `${++serial} · ${state}`)
    setText('stats', `${frame.count} shapes · ${frame.runs.length} labels · ${frame.controls.length} HTML controls`)
    clearSchedule()
    if (type === ev.up || type === ev.key || type === ev.access) {
      if (typeof ui.tabulaTouch === 'function') ui.tabulaTouch()
    }
    if (frame.wakeup.kind === 'now') {
      raf = requestAnimationFrame(() => { raf = 0; send() })
    } else if (frame.wakeup.kind === 'at') {
      const waitMs = clampTimeoutMs(frame.wakeup.deadline - performance.now())
      timer = setTimeout(() => { timer = 0; send() }, waitMs)
    }
    return frame
  }

  function repaintIfInterleaved() {
    if (!lastInterleaved || !lastFrame || tornDown || ui.dead || !(width > 0 && height > 0)) return
    try {
      paint(lastFrame)
    } catch (err) {
      failRuntime(err)
    }
  }

  // Reuses the same timestamp for the preceding `EV.move` and `EV.scroll` so `route_event_tick`
  // never injects a `Tick` between them; an unconsumed scroll leaves `FrameBuffers` untouched.
  function dispatchScroll(movePt, sx, sy) {
    const now = movePt ? performance.now() : lastStepNow
    if (movePt && !send(ev.move, 0, movePt[0], movePt[1], now)) return false
    if (tornDown || ui.dead) return false
    const before = !captureScroll && lastFrame ? frameDigest(lastFrame) : null
    const after = send(ev.scroll, 0, sx, sy, now)
    if (!after) return false
    return captureScroll || (before !== null && frameDigest(after) !== before)
  }

  function resize() {
    if (tornDown || ui.dead) return
    const nextW = posFinite(surface.clientWidth)
    const nextH = fixedHeight || posFinite(surface.clientHeight)
    const rawDpr = typeof devicePixelRatio === 'number' ? posFinite(devicePixelRatio) : 0
    const nextS = Math.min(rawDpr || 1, 2)
    if (!nextW || !nextH || (nextW === width && nextH === height && nextS === scale)) return
    width = nextW
    height = nextH
    scale = nextS
    for (const canvas of surface.querySelectorAll('canvas')) {
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
    }
    send(ev.resize, 0, Math.round(width * 16), Math.round(height * 16))
  }

  function readPoint(e) {
    const box = surface.getBoundingClientRect()
    const bw = posFinite(box?.width)
    const bh = posFinite(box?.height)
    if (!bw || !bh) return null
    const x = Math.round(16 * (e.clientX - box.left) * width / bw)
    const y = Math.round(16 * (e.clientY - box.top) * height / bh)
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }

  function point(type, e) {
    const pt = readPoint(e)
    if (!pt) return false
    send(type, 0, pt[0], pt[1])
    return true
  }

  try {
    const hasTabIndex = (typeof surface.getAttribute === 'function'
      ? surface.getAttribute('tabindex')
      : surface.attrs?.tabindex) != null
    const addAttrOnce = (node, name, val) => {
      const had = (typeof node.getAttribute === 'function' ? node.getAttribute(name) : node.attrs?.[name]) != null
      if (!had && typeof node.setAttribute === 'function') {
        node.setAttribute(name, val)
        cleanups.push(() => node.removeAttribute?.(name))
      }
    }
    if (!hasTabIndex && typeof surface.setAttribute === 'function') {
      surface.setAttribute('tabindex', '-1')
      cleanups.push(() => surface.removeAttribute?.('tabindex'))
    }
    addAttrOnce(back, 'aria-hidden', 'true')
    addAttrOnce(labelsEl, 'aria-hidden', 'true')
    for (const c of [access, accessOverlay]) {
      addAttrOnce(c, 'translate', 'no')
      if (c.classList && !c.classList.contains('notranslate')) {
        c.classList.add('notranslate')
        cleanups.push(() => c.classList.remove('notranslate'))
      }
    }
    sync = semantics(access, accessOverlay, send, (id, op, anchor, caret, text, basis) => {
      if (tornDown || ui.dead) return false
      lastFrame = null
      lastInterleaved = false
      try {
        const ok = ui.edit(performance.now(), id, op, anchor, caret, text, basis)
        send()
        return ok
      } catch (err) {
        failRuntime(err)
        return false
      }
    }, () => lastInputWasPointer)
    setText('status', `Blood / Wasm / ${kind}`)
    setText('renderer', kind === 'WebGPU' ? 'WebGPU uses the shared WGSL shader' : 'Canvas 2D draws the shapes here')
    let touchScrollId = null, touchStartX = 0, touchStartY = 0, touchLastY = 0, touchLastT = 0, touchVelY = 0, touchDragging = false, touchAnchorPt = null, touchMomentumRaf = 0, suppressTouchUntil = 0
    const stopTouchMomentum = () => { if (touchMomentumRaf) { cancelAnimationFrame(touchMomentumRaf); touchMomentumRaf = 0 } }
    cleanups.push(stopTouchMomentum)
    const onPointerUp = e => {
      if (e.pointerType === 'touch' && (touchDragging || performance.now() < suppressTouchUntil)) {
        if (pointer !== null && pointer === e.pointerId) { releasePointer(); send(ev.cancel) }
        return
      }
      if (pointer === null || pointer !== e.pointerId) return
      releasePointer()
      if (!point(ev.up, e)) send(ev.cancel)
    }
    const onPointerCancel = e => {
      if (pointer === null || e.pointerId !== pointer) return
      releasePointer()
      send(ev.cancel)
    }
    listen(surface, 'pointerdown', e => {
      if (tornDown) return
      lastInputWasPointer = true
      access.classList.add('pointer-focus')
      accessOverlay.classList.add('pointer-focus')
      if (pointer !== null || e.button !== 0 || !e.isPrimary) return
      if (isInputElement(e.target)) {
        if (point(ev.down, e)) send(ev.cancel)
        return
      }
      e.preventDefault()
      const pt = readPoint(e)
      if (!pt) return
      let captured = false
      if (typeof surface.setPointerCapture === 'function') {
        try {
          surface.setPointerCapture(e.pointerId)
          captured = true
        } catch {}
      }
      pointer = e.pointerId
      pointerCaptured = captured
      if (!captured) {
        const capture = { capture: true }
        window.addEventListener('pointerup', onPointerUp, capture)
        window.addEventListener('pointercancel', onPointerCancel, capture)
        detachWindowPointer = () => {
          window.removeEventListener('pointerup', onPointerUp, capture)
          window.removeEventListener('pointercancel', onPointerCancel, capture)
        }
      }
      const frame = send(ev.down, 0, pt[0], pt[1])
      if (frame && !tornDown && !access.contains(e.target) && !accessOverlay.contains(e.target)
          && (!frame.focus || (!access.contains(document.activeElement) && !accessOverlay.contains(document.activeElement)))
          && document.activeElement !== surface) {
        surface.focus?.({ preventScroll: true })
      }
    })
    listen(surface, 'pointermove', e => {
      if (isInputElement(e.target)) return
      if (e.pointerType === 'touch' && (touchDragging || performance.now() < suppressTouchUntil)) return
      if (e.isPrimary && (pointer === null || e.pointerId === pointer)) point(ev.move, e)
    })
    listen(surface, 'pointerup', onPointerUp)
    listen(surface, 'pointerleave', () => { if (pointer === null) send(ev.move, 0, -16, -16) })
    listen(surface, 'lostpointercapture', onPointerCancel)
    listen(surface, 'pointercancel', onPointerCancel)
    listen(surface, 'touchstart', e => {
      stopTouchMomentum()
      if (e.touches.length !== 1 || isInputElement(e.target)) { touchScrollId = null; touchDragging = false; return }
      const t = e.touches[0]
      touchScrollId = t.identifier
      touchStartX = t.clientX
      touchStartY = t.clientY
      touchLastY = t.clientY
      touchLastT = performance.now()
      touchVelY = 0
      touchDragging = false
      touchAnchorPt = readPoint(t)
    }, { passive: false })
    listen(surface, 'touchmove', e => {
      if (touchScrollId === null || tornDown || ui.dead) return
      const t = [...e.touches].find(x => x.identifier === touchScrollId)
      if (!t) return
      if (e.cancelable) e.preventDefault()
      const now = performance.now()
      let dy = t.clientY - touchLastY
      if (!touchDragging) {
        const totalDist = Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY)
        if (totalDist < 8) return
        touchDragging = true
        if (pointer !== null) { releasePointer(); send(ev.cancel) }
        dy = t.clientY - touchStartY
      }
      const dt = Math.max(1, now - touchLastT)
      touchVelY = 0.7 * (dy / dt) + 0.3 * touchVelY
      touchLastY = t.clientY
      touchLastT = now
      const sy = clampI32(dy * 16)
      if (sy === 0) return
      const pt = touchAnchorPt || readPoint(t)
      dispatchScroll(pt, 0, sy)
    }, { passive: false })
    const finishTouchScroll = (runMomentum) => {
      const wasDragging = touchDragging
      const vel0 = touchVelY
      const pt = touchAnchorPt
      touchScrollId = null
      touchDragging = false
      touchVelY = 0
      if (!wasDragging) return
      suppressTouchUntil = performance.now() + 120
      if (pointer !== null) { releasePointer(); send(ev.cancel) }
      if (!runMomentum || !pt || Math.abs(vel0) < 0.12) return
      if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
      let vel = Math.max(-3.5, Math.min(3.5, vel0))
      let prevT = performance.now()
      const tickMomentum = (now) => {
        touchMomentumRaf = 0
        if (tornDown || ui.dead || touchScrollId !== null) return
        const dt = Math.min(32, Math.max(4, now - prevT))
        prevT = now
        const sy = clampI32(vel * dt * 16)
        if (sy === 0 || Math.abs(vel) < 0.03) return
        if (!dispatchScroll(pt, 0, sy)) return
        vel *= Math.pow(0.92, dt / 16)
        if (Math.abs(vel) >= 0.03) touchMomentumRaf = requestAnimationFrame(tickMomentum)
      }
      touchMomentumRaf = requestAnimationFrame(tickMomentum)
    }
    listen(surface, 'touchend', () => finishTouchScroll(true), { passive: true })
    listen(surface, 'touchcancel', () => finishTouchScroll(false), { passive: true })
    listen(surface, 'wheel', e => {
      if (tornDown || ui.dead || e.defaultPrevented || e.ctrlKey || e.metaKey) return
      if (!Number.isFinite(e.deltaX) || !Number.isFinite(e.deltaY)) return
      const mult = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? (height || 600) : 1
      // EV_SCROLL uses content-motion sign (+a content right, +b content down); DOM wheel is viewport-offset.
      const dx = -e.deltaX * mult
      const dy = -e.deltaY * mult
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
      const sx = clampI32(dx * 16)
      const sy = clampI32(dy * 16)
      if ((dx === 0 && dy === 0) || (sx === 0 && sy === 0)) return
      if (dispatchScroll(readPoint(e), sx, sy)) e.preventDefault()
    }, { passive: false })
    const isRootTarget = node => !node || node === window || node === document
      || (document.body != null && node === document.body)
      || (document.documentElement != null && node === document.documentElement)
    const inSurface = node => !!node && (surface.contains(node) || access.contains(node) || accessOverlay.contains(node))
    listen(window, 'keydown', e => {
      if (tornDown || ui.dead) return
      const noMod = !e.metaKey && !e.ctrlKey && !e.altKey
      let needKeyModeSync = false
      if (noMod && !e.isComposing && !e.defaultPrevented && (e.key === 'Tab' || (!isTextTarget(e.target) && isNavKey(e.key)))) {
        needKeyModeSync = lastInputWasPointer
        lastInputWasPointer = false
        access.classList.remove('pointer-focus')
        accessOverlay.classList.remove('pointer-focus')
      }
      const syncKeyMode = () => {
        if (needKeyModeSync && !tornDown && !ui.dead) {
          needKeyModeSync = false
          send(ev.key, 0, 0)
        }
      }
      if (e.defaultPrevented || !noMod || e.isComposing) return
      if (isTextTarget(e.target)) { syncKeyMode(); return }
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        syncKeyMode()
        if (e.shiftKey) return
        const active = document.activeElement
        if (active && !isRootTarget(active) && !inSurface(active)) return
        if (!inSurface(e.target) && !(captureScroll && isRootTarget(e.target))) return
        // PageDown scrolls the viewport down -> negative EV_SCROLL content-motion delta.
        const delta = (e.key === 'PageDown' ? -1 : 1) * Math.round((height || 600) * 0.85)
        const sy = clampI32(delta * 16)
        if (sy === 0) return
        if (dispatchScroll([Math.round(width * 8), Math.round(height * 8)], 0, sy)) {
          e.preventDefault()
        }
        return
      }
      if (access.contains(e.target) || accessOverlay.contains(e.target)) { syncKeyMode(); return }
      const active = document.activeElement
      const targetIn = inSurface(e.target)
      const activeIn = inSurface(active)
      const ownsKeys = (targetIn || (captureScroll && isRootTarget(e.target)))
        && (!active || activeIn || (captureScroll && isRootTarget(active)))
        && (targetIn || !isInteractiveOutside(e.target))
        && (!active || activeIn || !isInteractiveOutside(active))
      if (!ownsKeys) { syncKeyMode(); return }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!e.repeat) send(ev.key, e.shiftKey ? 2 : 0, 27)
        else syncKeyMode()
      } else if (typeof e.key === 'string' && e.key.length === 1) {
        e.preventDefault()
        if (!e.repeat) send(ev.key, e.shiftKey ? 2 : 0, e.key.codePointAt(0))
        else syncKeyMode()
      } else {
        syncKeyMode()
      }
    })
    listen(window, 'blur', () => { releasePointer(); send(ev.cancel) })
    observer = new ResizeObserver(resize)
    observer.observe(surface)
    listen(window, 'resize', resize)
    listen(window, 'pagehide', e => {
      if (e.persisted) return
      teardown()
    })
    listen(el('back-toggle'), 'change', e => {
      showShapes = !!e.target.checked
      applyShapesVis()
      repaintIfInterleaved()
    })
    listen(el('labels-toggle'), 'change', e => {
      showLabels = !!e.target.checked
      applyLabelsVis()
      repaintIfInterleaved()
    })
    showShapes = el('back-toggle')?.checked !== false
    showLabels = el('labels-toggle')?.checked !== false
    listen(el('inspect'), 'change', e => {
      access.classList.toggle('inspect', e.target.checked)
      accessOverlay.classList.toggle('inspect', e.target.checked)
    })
    teardown.announce = announcer.announce
    if (!showShapes) applyShapesVis()
    if (!showLabels) applyLabelsVis()
    tabulaInstall(ui, send, cleanups)
    resize()
    return teardown
  } catch (err) {
    teardown()
    throw err
  }
}

function fail(err) {
  setText('status', 'Preview unavailable')
  const errEl = el('error')
  if (errEl) {
    errEl.hidden = false
    errEl.textContent = err?.message ?? String(err)
  }
}

if (typeof document !== 'undefined' && document.getElementById('surface')) {
  start().catch(fail)
}

function tabulaInstall(ui, send, cleanups) {
  const THEME_KEY = 'tabula_theme'
  const applyHostTheme = (isDark, persist) => {
    const mode = isDark ? 'dark' : 'light'
    document.documentElement.dataset.theme = mode
    const meta = document.getElementById('meta-theme-color') || document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', isDark ? '#0B0B0E' : '#F7F7F5')
    if (persist) {
      try { localStorage.setItem(THEME_KEY, mode) } catch {}
    }
  }
  let initialDark = false
  try { initialDark = localStorage.getItem(THEME_KEY) === 'dark' } catch {}
  applyHostTheme(initialDark, false)
  if (typeof ui.tabulaSetTheme === 'function') ui.tabulaSetTheme(initialDark)
  const toastEl = document.getElementById('toast')
  const toastText = document.getElementById('toast-text')
  const undoBtn = document.getElementById('toast-undo')
  let flashTimer = 0
  let undoJson = ''
  let autosaveDisabled = false
  let pendingHandoffJson = ''
  const bytesToBase64Url = (u8) => {
    let bin = ''
    for (let i = 0; i < u8.length; i += 0x8000) {
      bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }
  const base64UrlToBytes = (b64u) => {
    if (typeof b64u !== 'string' || !b64u || !/^[A-Za-z0-9\-_]+$/.test(b64u)) return null
    let b64 = b64u.replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  const pipeBytes = async (u8, stream) => {
    const writer = stream.writable.getWriter()
    const writePromise = writer.write(u8).then(() => writer.close())
    const reader = stream.readable.getReader()
    const chunks = []
    let total = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (value && value.length) {
        chunks.push(value)
        total += value.length
      }
    }
    await writePromise
    const merged = new Uint8Array(total)
    let off = 0
    for (const c of chunks) {
      merged.set(c, off)
      off += c.length
    }
    return merged
  }
  const encodeSharePayload = async (jsonStr) => {
    const raw = new TextEncoder().encode(jsonStr)
    if (typeof CompressionStream === 'function') {
      try {
        const compressed = await pipeBytes(raw, new CompressionStream('deflate-raw'))
        return 'v1.' + bytesToBase64Url(compressed)
      } catch {}
    }
    return 'v0.' + bytesToBase64Url(raw)
  }
  const decodeSharePayload = async (token) => {
    try {
      if (typeof token !== 'string' || token.length < 4) return null
      if (token.startsWith('v1.')) {
        if (typeof DecompressionStream !== 'function') return null
        const compressed = base64UrlToBytes(token.slice(3))
        if (!compressed) return null
        const raw = await pipeBytes(compressed, new DecompressionStream('deflate-raw'))
        return new TextDecoder().decode(raw)
      }
      if (token.startsWith('v0.')) {
        const raw = base64UrlToBytes(token.slice(3))
        if (!raw) return null
        return new TextDecoder().decode(raw)
      }
      return null
    } catch {
      return null
    }
  }
  const stripHash = () => {
    try {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    } catch {}
  }
  const hideToast = () => {
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = 0
    if (toastEl) {
      toastEl.hidden = true
      toastEl.classList.remove('undo')
    }
    if (undoBtn) undoBtn.hidden = true
    undoJson = ''
  }
  const flash = (text) => {
    if (!toastEl || !toastText) return
    undoJson = ''
    toastEl.classList.remove('undo')
    if (undoBtn) undoBtn.hidden = true
    toastText.textContent = text
    toastEl.hidden = false
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      flashTimer = 0
      toastEl.hidden = true
    }, 1600)
  }
  const flashUndo = (label) => {
    if (!toastEl || !toastText || !undoBtn) return
    toastEl.classList.add('undo')
    undoBtn.hidden = false
    toastText.textContent = '「' + label + '」を削除しました'
    toastEl.hidden = false
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(hideToast, 5000)
  }
  const persistNow = () => {
    if (autosaveDisabled) return true
    try {
      if (!ui || ui.dead) return false
      const json = ui.tabulaRead('export_state_json')
      if (!json) return false
      localStorage.setItem('tabula_state_v1', json)
      return true
    } catch {
      return false
    }
  }
  let saveTimer = 0
  ui.tabulaTouch = () => {
    if (autosaveDisabled) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = 0
      if (persistNow()) flash('保存済み', true)
      else flash('保存できません', false)
    }, 400)
  }
  cleanups.push(() => {
    if (saveTimer) clearTimeout(saveTimer)
    if (flashTimer) clearTimeout(flashTimer)
    saveTimer = 0
    flashTimer = 0
  })
  const rawHash = (location.hash || '').replace(/^#/, '')
  const viewToken = rawHash.startsWith('view=') ? rawHash.slice(5) : null
  const editToken = rawHash.startsWith('edit=') ? rawHash.slice(5) : null
  const modeViewQuery = (() => {
    try { return new URLSearchParams(location.search).get('mode') === 'view' } catch { return false }
  })()
  const isLockedViewBoot = viewToken !== null || (modeViewQuery && editToken === null)
  const handoffModal = document.getElementById('handoff-modal')
  const closeHandoff = () => {
    pendingHandoffJson = ''
    if (handoffModal) handoffModal.hidden = true
  }
  if (isLockedViewBoot) {
    autosaveDisabled = true
    ui.tabulaSetViewerLocked(true)
    if (viewToken === null) {
      try {
        const saved = localStorage.getItem('tabula_state_v1')
        if (saved && !ui.tabulaImport(saved)) flash('保存データを読めませんでした', false)
      } catch {
        flash('保存データを読めませんでした', false)
      }
      ui.tabulaSetViewerLocked(true)
    } else if (viewToken.length > 0) {
      decodeSharePayload(viewToken).then((json) => {
        if (!json || !ui.tabulaImport(json)) {
          flash('共有リンクを読み込めませんでした', false)
          return
        }
        ui.tabulaSetViewerLocked(true)
        send()
      })
    } else {
      flash('共有リンクを読み込めませんでした', false)
    }
  } else {
    let savedRaw = null
    try {
      savedRaw = localStorage.getItem('tabula_state_v1')
      if (savedRaw && !ui.tabulaImport(savedRaw)) flash('保存データを読めませんでした', false)
    } catch {
      flash('保存データを読めませんでした', false)
    }
    if (editToken !== null) {
      decodeSharePayload(editToken).then((incomingJson) => {
        if (!incomingJson) {
          stripHash()
          flash('引き継ぎリンクを読み込めませんでした', false)
          return
        }
        let hasOwnTournament = false
        if (savedRaw) {
          try {
            const parsed = JSON.parse(savedRaw)
            if (parsed && parsed.is_sample === false) hasOwnTournament = true
          } catch {}
        }
        if (hasOwnTournament && handoffModal) {
          pendingHandoffJson = incomingJson
          handoffModal.hidden = false
        } else {
          if (!ui.tabulaImport(incomingJson)) {
            stripHash()
            flash('引き継ぎリンクを読み込めませんでした', false)
            return
          }
          send()
          persistNow()
          stripHash()
          flash('引き継ぎデータを読み込みました')
        }
      })
    }
  }

  const readOrNull = (name) => {
    try { return ui.tabulaRead(name) } catch { return '' }
  }
  const copyText = async (text, okMsg) => {
    if (!text) { flash('出力に失敗しました', false); return }
    try {
      await navigator.clipboard.writeText(text)
      flash(okMsg, true)
    } catch {
      flash('コピーに失敗しました', false)
    }
  }
  const download = (filename, text, mime, bom) => {
    if (!text) { flash('出力に失敗しました', false); return }
    const blob = new Blob([bom ? '\uFEFF' + text : text], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return true
  }
  const on = (id, fn) => {
    const node = document.getElementById(id)
    if (!node) return
    node.addEventListener('click', fn)
    cleanups.push(() => node.removeEventListener('click', fn))
  }
  on('sh-csv', () => { if (download('tabula-schedule.csv', readOrNull('export_schedule_csv'), 'text/csv;charset=utf-8', true)) flash('書き出しました') })
  on('sh-json-save', () => { if (download('tabula-backup.json', readOrNull('export_state_json'), 'application/json;charset=utf-8', false)) flash('書き出しました') })
  on('sh-json-load', () => {
    const input = document.getElementById('io-file')
    if (input) input.click()
  })
  const file = document.getElementById('io-file')
  if (file) {
    const onFile = () => {
      const picked = file.files && file.files[0]
      file.value = ''
      if (!picked) return
      const reader = new FileReader()
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : ''
        try {
          if (!ui.tabulaImport(raw)) { flash('読み込めませんでした', false); return }
          send()
          persistNow()
          flash('読み込みました', true)
        } catch {
          flash('読み込めませんでした', false)
        }
      }
      reader.onerror = () => flash('読み込めませんでした', false)
      reader.readAsText(picked)
    }
    file.addEventListener('change', onFile)
    cleanups.push(() => file.removeEventListener('change', onFile))
  }

  const share = document.getElementById('share-sheet')
  const scope = document.getElementById('sh-scope')
  const preview = document.getElementById('sh-preview')
  const addTeams = document.getElementById('add-teams')
  const addJudges = document.getElementById('add-judges')
  const startModal = document.getElementById('start-modal')
  const stTeams = document.getElementById('st-teams')
  const stJudges = document.getElementById('st-judges')
  const stNote = document.getElementById('st-note')
  const stApply = document.getElementById('st-apply')
  const histModal = document.getElementById('history-modal')
  const hiLabel = document.getElementById('hi-label')
  const hiText = document.getElementById('hi-text')
  const hiNote = document.getElementById('hi-note')
  const hiApply = document.getElementById('hi-apply')
  const renameModal = document.getElementById('rename-modal')
  const affModal = document.getElementById('aff-modal')
  const atBox = document.getElementById('at-names')
  const atAff = document.getElementById('at-aff')
  const atNew = document.getElementById('at-new-aff')
  const atNote = document.getElementById('at-note')
  const atApply = document.getElementById('at-apply')
  const ajBox = document.getElementById('aj-names')
  const ajAff = document.getElementById('aj-aff')
  const ajNew = document.getElementById('aj-new-aff')
  const ajRound = document.getElementById('aj-round')
  const ajNote = document.getElementById('aj-note')
  const ajApply = document.getElementById('aj-apply')
  const rnName = document.getElementById('rn-name')
  const rnNote = document.getElementById('rn-note')
  const rnSave = document.getElementById('rn-save')
  const rnDelete = document.getElementById('rn-delete')
  const naName = document.getElementById('na-name')
  const naNote = document.getElementById('na-note')
  let shareRound = 0
  let teamAffPick = ''
  let judgeAffPick = ''
  let judgeRoundPick = 'all'
  let renameKind = 'team'
  let renameIdx = 0
  let affKind = 'team'
  let affIdx = 0
  const roundPresets = {
    all: { min_r: 1, max_r: 9, label: '全R' },
    r1: { min_r: 1, max_r: 1, label: 'R1のみ' },
    to2: { min_r: 1, max_r: 2, label: '〜R2' },
    from2: { min_r: 2, max_r: 9, label: 'R2〜' },
  }
  const parseBool = (v) => {
    const s = String(v ?? '').trim()
    const u = s.toUpperCase()
    if (u === 'TRUE' || u === '1' || u === 'ON' || u === 'YES' || u === 'Y' || s === '○' || s === '◯') return true
    if (u === 'FALSE' || u === '0' || u === 'OFF' || u === 'NO' || u === 'N' || s === '×' || s === '✕' || s === '') return false
    return null
  }
  const parseRound = (v) => {
    const raw = String(v ?? '').trim()
    const u = raw.toUpperCase().replace(/^R/, '')
    if (u === '' || u === '全' || u === 'ALL') return 9
    const n = Number(u)
    if (!Number.isInteger(n) || n < 1 || n > 9) return null
    return n
  }
  const splitCells = (line) => line.includes('\t') ? line.split('\t') : line.split(',')
  const parseTeams = (text) => {
    const teams = []
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      if (line.startsWith('チーム名')) continue
      const c = splitCells(line)
      const name = (c[0] || '').trim()
      if (!name) continue
      const active = parseBool(c[2] == null ? 'TRUE' : c[2])
      if (active === null) return null
      teams.push({ name, aff: (c[1] || '').trim(), active })
    }
    return teams
  }
  const parseJudges = (text) => {
    const judges = []
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      if (line.startsWith('ジャッジ名')) continue
      const c = splitCells(line)
      const name = (c[0] || '').trim()
      if (!name) continue
      const active = parseBool(c[2] == null ? 'TRUE' : c[2])
      const minR = parseRound(c[3] == null || String(c[3]).trim() === '' ? '1' : c[3])
      const maxR = parseRound(c[4] == null || String(c[4]).trim() === '' ? '9' : c[4])
      if (active === null || minR === null || maxR === null) return null
      judges.push({ name, aff: (c[1] || '').trim(), active, min_r: minR, max_r: maxR })
    }
    return judges
  }
  const closeShare = () => { if (share) share.hidden = true }
  const closeAddTeams = () => { if (addTeams) addTeams.hidden = true }
  const closeAddJudges = () => { if (addJudges) addJudges.hidden = true }
  const closeStartModal = () => { if (startModal) startModal.hidden = true }
  const closeHistoryModal = () => { if (histModal) histModal.hidden = true }
  const closeRename = () => { if (renameModal) renameModal.hidden = true }
  const closeAff = () => { if (affModal) affModal.hidden = true }
  const closeSheets = () => {
    closeShare()
    closeAddTeams()
    closeAddJudges()
    closeStartModal()
    closeHistoryModal()
    closeRename()
    closeAff()
  }
  const readState = () => {
    try { return JSON.parse(readOrNull('export_state_json') || '') } catch { return null }
  }
  const applyRoster = (teams, judges) => {
    try {
      if (!ui.tabulaMasterImport(JSON.stringify({ teams, judges }))) return false
      send()
      persistNow()
      return true
    } catch {
      return false
    }
  }
  const blankAff = (name) => {
    const t = String(name || '').trim()
    return t === '' || t === '—' || t === '-' || t === '－' || t === 'なし' || t === '無し'
  }
  const affList = (state) => {
    const seen = []
    const push = (name) => {
      const t = String(name || '').trim()
      if (blankAff(t) || seen.indexOf(t) >= 0) return
      seen.push(t)
    }
    ;(state.teams || []).forEach(row => push(row.aff))
    ;(state.judges || []).forEach(row => push(row.aff))
    return seen
  }
  const paintChips = (host, values, current, onPick) => {
    if (!host) return
    host.replaceChildren()
    values.forEach(value => {
      const b = document.createElement('button')
      b.type = 'button'
      const isOn = value.key === current
      b.className = 'chip' + (isOn ? ' on' : '')
      b.setAttribute('aria-pressed', isOn ? 'true' : 'false')
      b.textContent = (isOn ? '✓ ' : '') + value.label
      b.addEventListener('click', () => onPick(value.key))
      host.appendChild(b)
    })
  }
  const chosenAff = (typed, picked) => {
    const custom = String(typed || '').trim()
    if (custom) return custom
    return picked || ''
  }
  const splitPlain = (text) => {
    const rows = []
    const dupes = []
    const seen = Object.create(null)
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      if (line.startsWith('チーム名') || line.startsWith('ジャッジ名')) continue
      const cells = line.includes('\t') ? line.split('\t') : null
      const name = (cells ? cells[0] : line).trim()
      if (!name) continue
      if (seen[name]) { dupes.push(name); continue }
      seen[name] = true
      rows.push({ name, cells })
    }
    return { rows, dupes }
  }
  const noteText = (okCount, dupes, room, kind) => {
    const bits = []
    bits.push(okCount > 0 ? (kind + ' ' + okCount + '件を追加できます') : '追加できる名前がありません')
    if (dupes.length) bits.push('重複を除外: ' + dupes.join('、'))
    if (room <= 0) bits.push('これ以上追加できません')
    else if (okCount > room) bits.push('上限のため ' + room + '件まで')
    return bits.join(' / ')
  }
  const roundCountFromState = () => {
    try {
      const parsed = JSON.parse(readOrNull('export_state_json') || '{}')
      const rooms = Math.max(1, Number(parsed.rooms_per_round) || 1)
      const mc = Number(parsed.match_count) || 0
      if (mc <= 0) return 1
      return Math.max(1, Math.ceil(mc / rooms))
    } catch {
      return 1
    }
  }
  const readRoundText = (round) => {
    try {
      if (typeof ui.tabulaReadRound === 'function') return ui.tabulaReadRound(round) || ''
    } catch {}
    return round === 0 ? (readOrNull('export_schedule_text') || '') : ''
  }
  const refreshShare = () => {
    if (!scope || !preview) return
    const rounds = roundCountFromState()
    if (shareRound > rounds) shareRound = 0
    scope.replaceChildren()
    const addPill = (label, value) => {
      const b = document.createElement('button')
      b.type = 'button'
      const isOn = value === shareRound
      b.setAttribute('aria-pressed', isOn ? 'true' : 'false')
      b.textContent = (isOn ? '✓ ' : '') + label
      if (isOn) b.className = 'on'
      b.addEventListener('click', () => {
        shareRound = value
        refreshShare()
      })
      scope.appendChild(b)
    }
    addPill('全R', 0)
    for (let r = 1; r <= rounds; r++) addPill('R' + r, r)
    preview.textContent = readRoundText(shareRound)
  }
  const openShare = () => {
    if (!share) return
    closeSheets()
    shareRound = 0
    refreshShare()
    share.hidden = false
  }
  const refreshTeamAdd = () => {
    const state = readState()
    const existing = ((state && state.teams) || []).map(row => String(row.name || '').trim())
    const parsed = splitPlain(atBox ? atBox.value : '')
    const room = Math.max(0, 24 - existing.length)
    const fresh = []
    const dupes = parsed.dupes.slice()
    parsed.rows.forEach(row => {
      if (existing.indexOf(row.name) >= 0 || fresh.some(item => item.name === row.name)) dupes.push(row.name)
      else fresh.push(row)
    })
    const take = fresh.slice(0, room)
    if (atNote) atNote.textContent = noteText(take.length, dupes, room, 'チーム')
    if (atApply) {
      atApply.disabled = take.length === 0
      atApply.textContent = '追加する（' + take.length + '件）'
    }
    return { state, take, room }
  }
  const refreshJudgeAdd = () => {
    const state = readState()
    const existing = ((state && state.judges) || []).map(row => String(row.name || '').trim())
    const parsed = splitPlain(ajBox ? ajBox.value : '')
    const room = Math.max(0, 32 - existing.length)
    const fresh = []
    const dupes = parsed.dupes.slice()
    parsed.rows.forEach(row => {
      if (existing.indexOf(row.name) >= 0 || fresh.some(item => item.name === row.name)) dupes.push(row.name)
      else fresh.push(row)
    })
    const take = fresh.slice(0, room)
    if (ajNote) ajNote.textContent = noteText(take.length, dupes, room, 'ジャッジ')
    if (ajApply) {
      ajApply.disabled = take.length === 0
      ajApply.textContent = '追加する（' + take.length + '件）'
    }
    return { state, take, room }
  }
  const paintAffChips = (host, state, current, setCurrent) => {
    const values = [{ key: '', label: '所属なし' }].concat(affList(state || {}).map(name => ({ key: name, label: name })))
    paintChips(host, values, current, (key) => {
      setCurrent(key)
      paintAffChips(host, state, key, setCurrent)
    })
  }
  const refreshStartModal = () => {
    const tParsed = splitPlain(stTeams ? stTeams.value : '')
    const jParsed = splitPlain(stJudges ? stJudges.value : '')
    const tTake = tParsed.rows.slice(0, 24)
    const jTake = jParsed.rows.slice(0, 32)
    const bits = ['登録予定: ' + tTake.length + 'チーム · ' + jTake.length + 'ジャッジ']
    const dupes = tParsed.dupes.concat(jParsed.dupes)
    if (dupes.length) bits.push('重複を除外: ' + dupes.join('、'))
    if (tParsed.rows.length > 24) bits.push('チームは上限24件まで')
    if (jParsed.rows.length > 32) bits.push('ジャッジは上限32件まで')
    if (stNote) stNote.textContent = bits.join(' / ')
    if (stApply) stApply.disabled = tTake.length === 0 && jTake.length === 0
    return { tTake, jTake }
  }
  const openStartModal = () => {
    if (!startModal) return
    closeSheets()
    if (stTeams) stTeams.value = ''
    if (stJudges) stJudges.value = ''
    refreshStartModal()
    startModal.hidden = false
    if (stTeams) stTeams.focus()
  }
  const applyStartFresh = (teams, judges, toastMsg) => {
    try {
      if (!ui.tabulaStartFresh(JSON.stringify({ teams, judges }))) {
        flash('開始できませんでした')
        return false
      }
      send()
      persistNow()
      closeStartModal()
      flash(toastMsg)
      return true
    } catch {
      flash('開始できませんでした')
      return false
    }
  }
  const formatMMDD = () => {
    const d = new Date()
    return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0')
  }
  const parseHistoryLines = (text) => {
    const pairs = []
    for (const raw of String(text || '').split(/\r?\n/)) {
      let line = raw.trim()
      if (!line || line.startsWith('#') || line.startsWith('【') || line.startsWith('■')) continue
      // Tabula format: "Room 1: サークルA2 (Aff) vs 一般B (Neg) | Judge: J"
      const mTab = line.match(/(?:Room\s*\d+\s*:\s*)?(.+?)\s*\(Aff\)\s*vs\s*(.+?)\s*\(Neg\)/i)
      if (mTab) {
        const a = mTab[1].trim(), n = mTab[2].trim()
        if (a && n && a !== n) pairs.push({ aff: a, neg: n })
        continue
      }
      if (line.includes('|')) line = line.split('|')[0].trim()
      if (line.includes('\t')) {
        const cols = line.split('\t')
        const a = (cols[0] || '').trim(), n = (cols[1] || '').trim()
        if (a && n && a !== n) pairs.push({ aff: a, neg: n })
        continue
      }
      const mVs = line.match(/^(.+?)\s+(?:vs\.?|v\.?|×|✕)\s+(.+)$/i)
      if (mVs) {
        const a = mVs[1].trim(), n = mVs[2].trim()
        if (a && n && a !== n) pairs.push({ aff: a, neg: n })
        continue
      }
      if (line.includes(',')) {
        const cols = line.split(',')
        const a = (cols[0] || '').trim(), n = (cols[1] || '').trim()
        if (a && n && a !== n) pairs.push({ aff: a, neg: n })
      }
    }
    return pairs.slice(0, 32)
  }
  const refreshHistoryModal = () => {
    const pairs = parseHistoryLines(hiText ? hiText.value : '')
    if (hiNote) hiNote.textContent = '抽出できた対戦: ' + pairs.length + '試合'
    if (hiApply) {
      hiApply.disabled = pairs.length === 0
      hiApply.textContent = '履歴に追加（' + pairs.length + '試合）'
    }
    return pairs
  }
  const openHistoryModal = () => {
    if (!histModal) return
    closeSheets()
    if (hiLabel) hiLabel.value = ''
    if (hiText) hiText.value = ''
    refreshHistoryModal()
    histModal.hidden = false
    if (hiText) hiText.focus()
  }
  const recordCurrentHistory = () => {
    const state = readState()
    if (!state || !state.teams || !state.match_count) {
      flash('記録できる対戦がありません')
      return
    }
    const pairs = []
    for (let m = 0; m < state.match_count; m++) {
      const a = state.teams[state.aff[m]]
      const n = state.teams[state.neg[m]]
      if (a && n && a.name && n.name && a.name !== n.name) {
        pairs.push({ aff: a.name, neg: n.name })
      }
    }
    if (!pairs.length) {
      flash('記録できる対戦がありません')
      return
    }
    const payload = { label: formatMMDD() + ' 記録', pairs }
    if (!ui.tabulaAppendHistory(JSON.stringify(payload))) {
      flash('履歴に記録できませんでした')
      return
    }
    closeShare()
    send()
    persistNow()
    flash('練習履歴に記録しました（' + pairs.length + '試合）')
  }
  const openAddTeams = () => {
    const state = readState()
    if (!addTeams || !state) return
    closeSheets()
    teamAffPick = ''
    if (atBox) atBox.value = ''
    if (atNew) atNew.value = ''
    paintAffChips(atAff, state, teamAffPick, (key) => { teamAffPick = key; if (atNew) atNew.value = '' })
    refreshTeamAdd()
    addTeams.hidden = false
    if (atBox) atBox.focus()
  }
  const openAddJudges = () => {
    const state = readState()
    if (!addJudges || !state) return
    closeSheets()
    judgeAffPick = ''
    judgeRoundPick = 'all'
    if (ajBox) ajBox.value = ''
    if (ajNew) ajNew.value = ''
    paintAffChips(ajAff, state, judgeAffPick, (key) => { judgeAffPick = key; if (ajNew) ajNew.value = '' })
    const paintJudgeRounds = () => {
      paintChips(ajRound, Object.keys(roundPresets).map(key => ({ key, label: roundPresets[key].label })), judgeRoundPick, (key) => {
        judgeRoundPick = key
        paintJudgeRounds()
      })
    }
    paintJudgeRounds()
    refreshJudgeAdd()
    addJudges.hidden = false
    if (ajBox) ajBox.focus()
  }
  const openRename = (kind, idx) => {
    const state = readState()
    if (!renameModal || !state || !rnName) return
    const list = kind === 'judge' ? state.judges : state.teams
    if (!list || idx < 0 || idx >= list.length) return
    closeSheets()
    renameKind = kind
    renameIdx = idx
    rnName.value = list[idx].name || ''
    if (rnNote) rnNote.textContent = ''
    const guardDelete = (Number(state.match_count) || 0) > 0
    if (rnDelete) rnDelete.disabled = guardDelete && (kind === 'team' ? list.length <= 2 : list.length <= 1)
    renameModal.hidden = false
    rnName.focus()
  }
  const openNewAff = (kind, idx) => {
    const state = readState()
    if (!affModal || !state || !naName) return
    const list = kind === 'judge' ? state.judges : state.teams
    if (!list || idx < 0 || idx >= list.length) return
    closeSheets()
    affKind = kind
    affIdx = idx
    naName.value = ''
    if (naNote) naNote.textContent = ''
    affModal.hidden = false
    naName.focus()
  }
  const shiftIndex = (value, idx) => {
    const n = Number(value) || 0
    if (n === idx) return 0
    if (n > idx) return n - 1
    return n
  }
  const deletePerson = () => {
    const before = readOrNull('export_state_json')
    const state = readState()
    if (!before || !state) { flash('削除できませんでした'); return }
    const key = renameKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (renameIdx < 0 || renameIdx >= list.length) return
    const guardDelete = (Number(state.match_count) || 0) > 0
    if (guardDelete && renameKind === 'team' && list.length <= 2) return
    if (guardDelete && renameKind === 'judge' && list.length <= 1) return
    const removed = String(list[renameIdx].name || '')
    list.splice(renameIdx, 1)
    const teams = renameKind === 'team' ? list : state.teams
    const judges = renameKind === 'judge' ? list : state.judges
    undoJson = before
    if (!applyRoster(teams, judges)) { undoJson = ''; flash('削除できませんでした'); return }
    const after = readState()
    if (after) {
      if (renameKind === 'team') {
        after.ng_team = (after.ng_team || []).map(n => shiftIndex(n, renameIdx))
        after.aff = (after.aff || []).map(n => shiftIndex(n, renameIdx))
        after.neg = (after.neg || []).map(n => shiftIndex(n, renameIdx))
      } else {
        after.ng_judge = (after.ng_judge || []).map(n => shiftIndex(n, renameIdx))
        after.j1 = (after.j1 || []).map(n => shiftIndex(n, renameIdx))
        after.j2 = (after.j2 || []).map(n => shiftIndex(n, renameIdx))
        after.j3 = (after.j3 || []).map(n => shiftIndex(n, renameIdx))
        after.j4 = (after.j4 || []).map(n => shiftIndex(n, renameIdx))
        after.j5 = (after.j5 || []).map(n => shiftIndex(n, renameIdx))
      }
      try {
        if (ui.tabulaImport(JSON.stringify(after))) { send(); persistNow() }
      } catch {}
    }
    closeRename()
    flashUndo(removed)
  }
  on('sh-copy', () => { copyText(preview ? preview.textContent : '', 'コピーしました') })
  on('sh-link-view', async () => {
    const json = readOrNull('export_state_json')
    if (!json) { flash('出力に失敗しました'); return }
    const token = await encodeSharePayload(json)
    await copyText(location.origin + location.pathname + '#view=' + token, '閲覧専用リンクをコピーしました')
  })
  on('sh-link-edit', async () => {
    const json = readOrNull('export_state_json')
    if (!json) { flash('出力に失敗しました'); return }
    const token = await encodeSharePayload(json)
    await copyText(location.origin + location.pathname + '#edit=' + token, '引き継ぎリンクをコピーしました')
  })
  on('ho-cancel', () => {
    closeHandoff()
    stripHash()
  })
  on('ho-apply', () => {
    const incoming = pendingHandoffJson
    closeHandoff()
    if (!incoming || !ui.tabulaImport(incoming)) {
      stripHash()
      flash('引き継ぎリンクを読み込めませんでした')
      return
    }
    send()
    persistNow()
    stripHash()
    flash('引き継ぎデータを読み込みました')
  })
  on('sh-record-history', recordCurrentHistory)
  on('hi-cancel', closeHistoryModal)
  if (hiText) hiText.addEventListener('input', refreshHistoryModal)
  on('hi-apply', () => {
    const pairs = refreshHistoryModal()
    if (!pairs.length) return
    const rawLbl = hiLabel ? hiLabel.value.trim() : ''
    const label = rawLbl || (formatMMDD() + ' 貼付')
    if (!ui.tabulaAppendHistory(JSON.stringify({ label, pairs }))) {
      flash('履歴に追加できませんでした')
      return
    }
    closeHistoryModal()
    send()
    persistNow()
    flash('練習履歴に追加しました（' + pairs.length + '試合）')
  })
  on('sh-cancel', closeShare)
  on('at-cancel', closeAddTeams)
  on('aj-cancel', closeAddJudges)
  on('st-cancel', closeStartModal)
  on('rn-cancel', closeRename)
  on('na-cancel', closeAff)
  if (stTeams) stTeams.addEventListener('input', refreshStartModal)
  if (stJudges) stJudges.addEventListener('input', refreshStartModal)
  on('st-empty', () => {
    applyStartFresh([], [], '空の大会を開始しました')
  })
  on('st-apply', () => {
    const plan = refreshStartModal()
    if (plan.tTake.length === 0 && plan.jTake.length === 0) return
    const teams = plan.tTake.map(row => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        return { name: row.name, aff: String(row.cells[1] || '').trim(), active: active !== false }
      }
      return { name: row.name, aff: '', active: true }
    })
    const judges = plan.jTake.map(row => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        const minR = parseRound(row.cells[3] == null || String(row.cells[3]).trim() === '' ? '1' : row.cells[3])
        const maxR = parseRound(row.cells[4] == null || String(row.cells[4]).trim() === '' ? '9' : row.cells[4])
        return {
          name: row.name,
          aff: String(row.cells[1] || '').trim(),
          active: active !== false,
          min_r: minR == null ? 1 : minR,
          max_r: maxR == null ? 9 : maxR,
        }
      }
      return { name: row.name, aff: '', active: true, min_r: 1, max_r: 9 }
    })
    applyStartFresh(teams, judges, teams.length + 'チーム・' + judges.length + 'ジャッジを登録しました（所属を設定できます）')
  })
  if (atBox) atBox.addEventListener('input', refreshTeamAdd)
  if (ajBox) ajBox.addEventListener('input', refreshJudgeAdd)
  if (atNew) atNew.addEventListener('input', refreshTeamAdd)
  if (ajNew) ajNew.addEventListener('input', refreshJudgeAdd)
  on('at-apply', () => {
    const plan = refreshTeamAdd()
    if (!plan.state || !plan.take.length) return
    const affFallback = chosenAff(atNew ? atNew.value : '', teamAffPick)
    const added = plan.take.map(row => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        return { name: row.name, aff: String(row.cells[1] || '').trim(), active: active !== false }
      }
      return { name: row.name, aff: affFallback, active: true }
    })
    const teams = plan.state.teams.concat(added)
    if (!applyRoster(teams, plan.state.judges)) { flash('追加できませんでした'); return }
    closeAddTeams()
    flash(added.length + 'チームを追加しました')
  })
  on('aj-apply', () => {
    const plan = refreshJudgeAdd()
    if (!plan.state || !plan.take.length) return
    const affFallback = chosenAff(ajNew ? ajNew.value : '', judgeAffPick)
    const preset = roundPresets[judgeRoundPick] || roundPresets.all
    const added = plan.take.map(row => {
      if (row.cells) {
        const active = parseBool(row.cells[2] == null ? 'TRUE' : row.cells[2])
        const minR = parseRound(row.cells[3] == null || String(row.cells[3]).trim() === '' ? '1' : row.cells[3])
        const maxR = parseRound(row.cells[4] == null || String(row.cells[4]).trim() === '' ? '9' : row.cells[4])
        return {
          name: row.name,
          aff: String(row.cells[1] || '').trim(),
          active: active !== false,
          min_r: minR == null ? 1 : minR,
          max_r: maxR == null ? 9 : maxR,
        }
      }
      return { name: row.name, aff: affFallback, active: true, min_r: preset.min_r, max_r: preset.max_r }
    })
    const judges = plan.state.judges.concat(added)
    if (!applyRoster(plan.state.teams, judges)) { flash('追加できませんでした'); return }
    closeAddJudges()
    flash(added.length + 'ジャッジを追加しました')
  })
  on('rn-save', () => {
    const state = readState()
    const name = rnName ? rnName.value.trim() : ''
    if (!state || !name) { if (rnNote) rnNote.textContent = '名前を入力してください'; return }
    const key = renameKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (list.some((row, i) => i !== renameIdx && String(row.name || '').trim() === name)) {
      if (rnNote) rnNote.textContent = '同じ名前があります'
      return
    }
    list[renameIdx] = Object.assign({}, list[renameIdx], { name })
    const teams = renameKind === 'team' ? list : state.teams
    const judges = renameKind === 'judge' ? list : state.judges
    if (!applyRoster(teams, judges)) { flash('保存できませんでした'); return }
    closeRename()
    flash('名前を保存しました')
  })
  on('rn-delete', deletePerson)
  on('na-save', () => {
    const state = readState()
    const name = naName ? naName.value.trim() : ''
    if (!state || !name) { if (naNote) naNote.textContent = '所属名を入力してください'; return }
    const key = affKind === 'judge' ? 'judges' : 'teams'
    const list = (state[key] || []).slice()
    if (!list[affIdx]) return
    list[affIdx] = Object.assign({}, list[affIdx], { aff: name })
    const teams = affKind === 'team' ? list : state.teams
    const judges = affKind === 'judge' ? list : state.judges
    if (!applyRoster(teams, judges)) { flash('保存できませんでした'); return }
    closeAff()
    flash('所属を設定しました')
  })
  if (undoBtn) {
    const onUndo = () => {
      const snap = undoJson
      if (!snap) return
      try {
        if (!ui.tabulaImport(snap)) { flash('元に戻せませんでした'); return }
        send()
        persistNow()
        hideToast()
        flash('元に戻しました')
      } catch {
        flash('元に戻せませんでした')
      }
    }
    undoBtn.addEventListener('click', onUndo)
    cleanups.push(() => undoBtn.removeEventListener('click', onUndo))
  }
  const blurActive = () => {
    try {
      const ae = document.activeElement
      if (ae && typeof ae.blur === 'function' && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) ae.blur()
      window.scrollTo(0, 0)
    } catch {}
  }
  const onSheetBack = (ev) => {
    const t = ev.target
    if (t && t.classList && t.classList.contains('mm-back')) {
      blurActive()
      if (share && ev.currentTarget === share) closeShare()
      if (addTeams && ev.currentTarget === addTeams) closeAddTeams()
      if (addJudges && ev.currentTarget === addJudges) closeAddJudges()
      if (startModal && ev.currentTarget === startModal) closeStartModal()
      if (histModal && ev.currentTarget === histModal) closeHistoryModal()
      if (renameModal && ev.currentTarget === renameModal) closeRename()
      if (affModal && ev.currentTarget === affModal) closeAff()
      if (handoffModal && ev.currentTarget === handoffModal) { closeHandoff(); stripHash() }
      return
    }
    if (t && !t.closest('input, textarea, button, label, a')) blurActive()
  }
  const onFieldBlur = () => { setTimeout(() => { try { window.scrollTo(0, 0) } catch {} }, 60) }
  ;[atBox, atNew, ajBox, ajNew, stTeams, stJudges, hiLabel, hiText, rnName, naName].forEach(el => {
    if (!el) return
    el.addEventListener('blur', onFieldBlur)
    cleanups.push(() => el.removeEventListener('blur', onFieldBlur))
  })
  ;[share, addTeams, addJudges, startModal, histModal, renameModal, affModal, handoffModal].forEach(node => {
    if (!node) return
    node.addEventListener('click', onSheetBack)
    cleanups.push(() => node.removeEventListener('click', onSheetBack))
  })
  const onModalEsc = (ev) => {
    if (ev.key !== 'Escape') return
    if (handoffModal && !handoffModal.hidden) { closeHandoff(); stripHash(); return }
    const anyOpen = [share, addTeams, addJudges, startModal, histModal, renameModal, affModal].some(n => n && !n.hidden)
    if (anyOpen) { blurActive(); closeSheets() }
  }
  document.addEventListener('keydown', onModalEsc)
  cleanups.push(() => document.removeEventListener('keydown', onModalEsc))
  const rawStep = ui.step.bind(ui)
  ui.step = (now, type, mods, a, b) => {
    const frame = rawStep(now, type, mods, a, b)
    let action = 0
    try {
      if (typeof ui.tabulaPoll === 'function') action = ui.tabulaPoll()
    } catch {
      action = 0
    }
    if (action === 1) openShare()
    else if (action === 2) openAddTeams()
    else if (action === 3) openAddJudges()
    else if (action === 4) openStartModal()
    else if (action === 5) openHistoryModal()
    else if (action === 6) setTimeout(() => recordCurrentHistory(), 0)
    else if (action === 7) applyHostTheme(false, true)
    else if (action === 8) applyHostTheme(true, true)
    else if (action >= 100 && action < 200) openRename('team', action - 100)
    else if (action >= 200 && action < 300) openRename('judge', action - 200)
    else if (action >= 300 && action < 400) openNewAff('team', action - 300)
    else if (action >= 400 && action < 500) openNewAff('judge', action - 400)
    return frame
  }
}
