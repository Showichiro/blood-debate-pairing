param(
    [string]$BloodRoot = (Join-Path (Split-Path $PSScriptRoot -Parent) 'blood'),
    [string]$ViewFile = (Join-Path $PSScriptRoot 'view_web.blood'),
    [string]$OutDir = (Join-Path $PSScriptRoot 'docs'),
    [int]$Height = 720
)

$ErrorActionPreference = 'Stop'
$env:Path = '$env:LOCALAPPDATA\Programs\Blood\bin;C:\Program Files\LLVM\bin;' + $env:Path
$env:BLOOD_STD_STORE = '0'

$stage = Join-Path $BloodRoot '.blood\ui-preview-win'
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'pkg\preview') | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Reuse already-staged std & pkg/ui libraries if present
if (-not (Test-Path (Join-Path $stage 'pkg\ui\ui.blood'))) {
    $libs = @('std', 'pkg\verify', 'pkg\abi', 'pkg\color', 'pkg\gpu', 'pkg\motion', 'pkg\ui')
    foreach ($lib in $libs) {
        $src = Join-Path $BloodRoot $lib
        $dst = Join-Path $stage $lib
        New-Item -ItemType Directory -Force -Path $dst | Out-Null
        & robocopy $src $dst /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $lib" }
    }
    $workspace = 'Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/color", "pkg/gpu", "pkg/motion", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/web", "pkg/preview"] }' + "`n"
    [System.IO.File]::WriteAllText((Join-Path $stage 'workspace.blood'), $workspace, (New-Object System.Text.UTF8Encoding($false)))
    Copy-Item -Force (Join-Path $PSScriptRoot 'frame.blood') (Join-Path $stage 'pkg\preview\frame.blood')
    Copy-Item -Force (Join-Path $BloodRoot 'tools\ui-preview\package.blood') (Join-Path $stage 'pkg\preview\package.blood')
}

# Always refresh the app frame (staged std/ui may be reused) and admit the I/O exports.
Copy-Item -Force (Join-Path $PSScriptRoot 'frame.blood') (Join-Path $stage 'pkg\preview\frame.blood')
$pkgPath = Join-Path $stage 'pkg\preview\package.blood'
$pkgText = [System.IO.File]::ReadAllText($pkgPath)
$pkgOld = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*"] }'
$pkgMid = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode"] }'
$pkgPhase32 = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count"] }'
$pkgPrevPoll = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count", "export_schedule_text_round", "poll_ui_action"] }'
$pkgPrevStart = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count", "export_schedule_text_round", "poll_ui_action", "start_fresh_tournament"] }'
$pkgPrevLock = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count", "export_schedule_text_round", "poll_ui_action", "start_fresh_tournament", "set_viewer_locked"] }'
$pkgNew = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count", "export_schedule_text_round", "poll_ui_action", "start_fresh_tournament", "set_viewer_locked", "append_history_session"] }'
$pkgPrev = @($pkgOld, $pkgMid, $pkgPhase32, $pkgPrevPoll, $pkgPrevStart, $pkgPrevLock) | Where-Object { $pkgText.Contains($_) } | Select-Object -First 1
if ($pkgPrev) {
    $utf8Early = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($pkgPath, $pkgText.Replace($pkgPrev, $pkgNew), $utf8Early)
} elseif (-not $pkgText.Contains('"append_history_session"')) {
    throw "preview package.blood FFI symbol list is not in a recognized form"
}

Copy-Item -Force $ViewFile (Join-Path $stage 'pkg\preview\view.blood')

Push-Location $stage
try {
    & blood --db db build preview --cdylib --target wasm32-unknown-unknown -o surface.wasm
    if ($LASTEXITCODE -ne 0) { throw "blood build wasm32 failed" }
} finally {
    Pop-Location
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Patch-Text {
    param([string]$Text, [string]$Old, [string]$New, [string]$Label)
    if (-not $Text.Contains($Old)) {
        throw "Patch failed: expected snippet not found for $Label"
    }
    return $Text.Replace($Old, $New)
}

$jsFiles = @('abi.js', 'trap.js', 'host.js', 'window.js', 'render.js', 'editor.js')
foreach ($f in $jsFiles) {
    Copy-Item -Force (Join-Path $BloodRoot "pkg\ui\web\js\$f") (Join-Path $OutDir $f)
}

# Patch render.js for iOS Safari WebGPU/Canvas2D compositing stability:
# 1. Re-configure WebGPU swapchains whenever canvas pixel dimensions change after initial configure.
# 2. Hide unused #overlay WebGPU canvas when no overlay shapes are active so an empty CAMetalLayer never sits over #labels.
# 3. On iOS/iPadOS WebKit, use single-canvas Canvas 2D compositing on #labels so shapes and labels never split/desync across GPU tiles.
$renderPath = Join-Path $OutDir 'render.js'
$renderJs = [System.IO.File]::ReadAllText($renderPath)
$renderJs = Patch-Text $renderJs `
    "export async function renderer(back, fail, overlay = null) {`n  if (typeof navigator !== 'undefined' && navigator.gpu) {" `
    "export async function renderer(back, fail, overlay = null) {`n  const isIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1))`n  if (!isIOS && typeof navigator !== 'undefined' && navigator.gpu) {" `
    'render.js iOS WebGPU guard'

$renderJs = Patch-Text $renderJs `
    "      let overlayDirty = false`n      const draw = (frame, w, h, scale, targets = null) => {`n        if (destroyed) return false" `
    "      let overlayDirty = false`n      let backCfgW = back.width, backCfgH = back.height`n      let ovCfgW = overlay ? overlay.width : 0, ovCfgH = overlay ? overlay.height : 0`n      if (overlay) overlay.style.display = 'none'`n      const draw = (frame, w, h, scale, targets = null) => {`n        if (destroyed) return false`n        if (back.width !== backCfgW || back.height !== backCfgH) {`n          backCfgW = back.width; backCfgH = back.height`n          gpu.configure({ device, format, viewFormats: [target], alphaMode: 'premultiplied' })`n        }" `
    'render.js WebGPU resize reconfigure'

$renderJs = Patch-Text $renderJs `
    "        if (overlayGpu) {`n          const ovRuns = overlayInk ? scanRuns(frame.runs, true) : null" `
    "        if (overlayGpu) {`n          const needOv = ovShapes > 0 || overlayDirty`n          overlay.style.display = needOv ? '' : 'none'`n          if (needOv && (overlay.width !== ovCfgW || overlay.height !== ovCfgH)) {`n            ovCfgW = overlay.width; ovCfgH = overlay.height`n            overlayGpu.configure({ device, format, viewFormats: [target], alphaMode: 'premultiplied' })`n          }`n          const ovRuns = overlayInk ? scanRuns(frame.runs, true) : null" `
    'render.js hide unused overlay canvas'

$renderJs = Patch-Text $renderJs `
    "      const baseInterleave = needsInterleave(baseShapeCount, baseBandMax, baseRuns)" `
    "      const baseInterleave = isIOS || needsInterleave(baseShapeCount, baseBandMax, baseRuns)" `
    'render.js iOS single-canvas 2D compositing'

[System.IO.File]::WriteAllText($renderPath, $renderJs, $utf8NoBom)

# Patch host.js:
# 1. Cap canvas backing-store DPR at 2 (keeps tall surfaces <= 1440px, avoiding iOS 2048px tile limits & halving GPU RAM).
# 2. Full iOS Safari touch-drag scrolling with slop detection (8px), EV_BLUR press cancellation, anchor point retention,
#    synthetic-click suppression after drag, and smooth damped momentum inertia, while preserving taps on buttons.
$hostPath = Join-Path $OutDir 'host.js'
$hostJs = [System.IO.File]::ReadAllText($hostPath)
$hostJs = Patch-Text $hostJs `
    "    const nextS = Math.min(rawDpr || 1, 3)" `
    "    const nextS = Math.min(rawDpr || 1, 2)" `
    'host.js DPR cap'

$hostJs = Patch-Text $hostJs `
    "    const onPointerUp = e => {`n      if (pointer === null || pointer !== e.pointerId) return`n      releasePointer()`n      if (!point(ev.up, e)) send(ev.cancel)`n    }" `
    "    let touchScrollId = null, touchStartX = 0, touchStartY = 0, touchLastY = 0, touchLastT = 0, touchVelY = 0, touchDragging = false, touchAnchorPt = null, touchMomentumRaf = 0, suppressTouchUntil = 0`n    const stopTouchMomentum = () => { if (touchMomentumRaf) { cancelAnimationFrame(touchMomentumRaf); touchMomentumRaf = 0 } }`n    cleanups.push(stopTouchMomentum)`n    const onPointerUp = e => {`n      if (e.pointerType === 'touch' && (touchDragging || performance.now() < suppressTouchUntil)) {`n        if (pointer !== null && pointer === e.pointerId) { releasePointer(); send(ev.cancel) }`n        return`n      }`n      if (pointer === null || pointer !== e.pointerId) return`n      releasePointer()`n      if (!point(ev.up, e)) send(ev.cancel)`n    }" `
    'host.js touch-safe pointerup'

$hostJs = Patch-Text $hostJs `
    "    listen(surface, 'pointermove', e => {`n      if (isInputElement(e.target)) return`n      if (e.isPrimary && (pointer === null || e.pointerId === pointer)) point(ev.move, e)`n    })" `
    "    listen(surface, 'pointermove', e => {`n      if (isInputElement(e.target)) return`n      if (e.pointerType === 'touch' && (touchDragging || performance.now() < suppressTouchUntil)) return`n      if (e.isPrimary && (pointer === null || e.pointerId === pointer)) point(ev.move, e)`n    })" `
    'host.js touch-safe pointermove'

$hostJs = Patch-Text $hostJs `
    "    listen(surface, 'wheel', e => {" `
    "    listen(surface, 'touchstart', e => {`n      stopTouchMomentum()`n      if (e.touches.length !== 1 || isInputElement(e.target)) { touchScrollId = null; touchDragging = false; return }`n      const t = e.touches[0]`n      touchScrollId = t.identifier`n      touchStartX = t.clientX`n      touchStartY = t.clientY`n      touchLastY = t.clientY`n      touchLastT = performance.now()`n      touchVelY = 0`n      touchDragging = false`n      touchAnchorPt = readPoint(t)`n    }, { passive: false })`n    listen(surface, 'touchmove', e => {`n      if (touchScrollId === null || tornDown || ui.dead) return`n      const t = [...e.touches].find(x => x.identifier === touchScrollId)`n      if (!t) return`n      if (e.cancelable) e.preventDefault()`n      const now = performance.now()`n      let dy = t.clientY - touchLastY`n      if (!touchDragging) {`n        const totalDist = Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY)`n        if (totalDist < 8) return`n        touchDragging = true`n        if (pointer !== null) { releasePointer(); send(ev.cancel) }`n        dy = t.clientY - touchStartY`n      }`n      const dt = Math.max(1, now - touchLastT)`n      touchVelY = 0.7 * (dy / dt) + 0.3 * touchVelY`n      touchLastY = t.clientY`n      touchLastT = now`n      const sy = clampI32(dy * 16)`n      if (sy === 0) return`n      const pt = touchAnchorPt || readPoint(t)`n      dispatchScroll(pt, 0, sy)`n    }, { passive: false })`n    const finishTouchScroll = (runMomentum) => {`n      const wasDragging = touchDragging`n      const vel0 = touchVelY`n      const pt = touchAnchorPt`n      touchScrollId = null`n      touchDragging = false`n      touchVelY = 0`n      if (!wasDragging) return`n      suppressTouchUntil = performance.now() + 120`n      if (pointer !== null) { releasePointer(); send(ev.cancel) }`n      if (!runMomentum || !pt || Math.abs(vel0) < 0.12) return`n      let vel = Math.max(-3.5, Math.min(3.5, vel0))`n      let prevT = performance.now()`n      const tickMomentum = (now) => {`n        touchMomentumRaf = 0`n        if (tornDown || ui.dead || touchScrollId !== null) return`n        const dt = Math.min(32, Math.max(4, now - prevT))`n        prevT = now`n        const sy = clampI32(vel * dt * 16)`n        if (sy === 0 || Math.abs(vel) < 0.03) return`n        if (!dispatchScroll(pt, 0, sy)) return`n        vel *= Math.pow(0.92, dt / 16)`n        if (Math.abs(vel) >= 0.03) touchMomentumRaf = requestAnimationFrame(tickMomentum)`n      }`n      touchMomentumRaf = requestAnimationFrame(tickMomentum)`n    }`n    listen(surface, 'touchend', () => finishTouchScroll(true), { passive: true })`n    listen(surface, 'touchcancel', () => finishTouchScroll(false), { passive: true })`n    listen(surface, 'wheel', e => {" `
    'host.js touch scroll forwarding'

Copy-Item -Force (Join-Path $stage 'surface.wasm') (Join-Path $OutDir 'surface.wasm')
Copy-Item -Force (Join-Path $stage 'pkg\ui\linux\shaders.wgsl.inc') (Join-Path $OutDir 'ui.wgsl')
$wasmHash = (Get-FileHash (Join-Path $OutDir 'surface.wasm') -Algorithm SHA256).Hash.Substring(0, 6).ToLower()
$scriptHash = (Get-FileHash $PSCommandPath -Algorithm SHA256).Hash.Substring(0, 4).ToLower()
$assetVer = "$wasmHash$scriptHash"

$hostJs = Patch-Text $hostJs `
    "load('surface.wasm')" `
    "load('surface.wasm?v=$assetVer')" `
    'host.js cache-bust surface.wasm'

$hostJs = Patch-Text $hostJs `
    "from './render.js'" `
    "from './render.js?v=$assetVer'" `
    'host.js cache-bust render.js'

$hostJs = Patch-Text $hostJs `
    "from './window.js'" `
    "from './window.js?v=$assetVer'" `
    'host.js cache-bust window.js'

$winPath = Join-Path $OutDir 'window.js'
$winJs = [System.IO.File]::ReadAllText($winPath)
$winJs = Patch-Text $winJs `
    "    get dead() { return dead },`n    edit(now, id, command, anchor, caret, data = '', basis = undefined) {" `
    @"
    get dead() { return dead },
    tabulaRead(exportName) {
      const fn = e[exportName]
      if (typeof fn !== 'function') throw Error('Missing Wasm export ' + exportName)
      return guard(() => {
        let need = 4096
        for (let attempt = 0; attempt < 8; attempt++) {
          ensurePlane(planes.input, need)
          const cap = planes.input.cap
          const n = fn(handle, planes.input.ptr, cap) >>> 0
          if (n > 0 && n <= cap) {
            return decoder.decode(new Uint8Array(e.memory.buffer, planes.input.ptr, n))
          }
          const grown = cap * 2
          if (!Number.isSafeInteger(grown) || grown > 0x7fffffff) break
          need = grown
        }
        return ''
      })
    },
    tabulaImport(text) {
      if (typeof text !== 'string' || typeof e.import_state_json !== 'function') return false
      let body = text
      if (body.charCodeAt(0) === 0xFEFF) body = body.slice(1)
      const payload = encoder.encode(body)
      if (payload.length === 0 || payload.length > 65536) return false
      return guard(() => {
        ensurePlane(planes.input, payload.length)
        new Uint8Array(e.memory.buffer, planes.input.ptr, payload.length).set(payload)
        return !!e.import_state_json(handle, planes.input.ptr, payload.length)
      })
    },
    tabulaSetViewer(enabled) {
      if (typeof e.set_viewer_mode !== 'function') return false
      return guard(() => !!e.set_viewer_mode(handle, enabled ? 1 : 0))
    },
    tabulaSetViewerLocked(locked) {
      if (typeof e.set_viewer_locked !== 'function') return false
      return guard(() => !!e.set_viewer_locked(handle, locked ? 1 : 0))
    },
    tabulaMasterImport(text) {
      if (typeof text !== 'string' || typeof e.import_master_data !== 'function') return false
      const payload = encoder.encode(text)
      if (payload.length === 0 || payload.length > 65536) return false
      return guard(() => {
        ensurePlane(planes.input, payload.length)
        new Uint8Array(e.memory.buffer, planes.input.ptr, payload.length).set(payload)
        return !!e.import_master_data(handle, planes.input.ptr, payload.length)
      })
    },
    tabulaStartFresh(text) {
      if (typeof text !== 'string' || typeof e.start_fresh_tournament !== 'function') return false
      const payload = encoder.encode(text)
      if (payload.length === 0 || payload.length > 65536) return false
      return guard(() => {
        ensurePlane(planes.input, payload.length)
        new Uint8Array(e.memory.buffer, planes.input.ptr, payload.length).set(payload)
        return !!e.start_fresh_tournament(handle, planes.input.ptr, payload.length)
      })
    },
    tabulaAppendHistory(text) {
      if (typeof text !== 'string' || typeof e.append_history_session !== 'function') return false
      const payload = encoder.encode(text)
      if (payload.length === 0 || payload.length > 65536) return false
      return guard(() => {
        ensurePlane(planes.input, payload.length)
        new Uint8Array(e.memory.buffer, planes.input.ptr, payload.length).set(payload)
        return !!e.append_history_session(handle, planes.input.ptr, payload.length)
      })
    },
    tabulaPoll() {
      if (typeof e.poll_ui_action !== 'function') return 0
      return guard(() => e.poll_ui_action(handle) >>> 0)
    },
    tabulaReadRound(round) {
      const fn = e.export_schedule_text_round
      if (typeof fn !== 'function') return ''
      const filter = Number.isInteger(round) && round >= 0 && round <= 255 ? round : 0
      return guard(() => {
        let need = 4096
        for (let attempt = 0; attempt < 8; attempt++) {
          ensurePlane(planes.input, need)
          const cap = planes.input.cap
          const n = fn(handle, filter, planes.input.ptr, cap) >>> 0
          if (n > 0 && n <= cap) {
            return decoder.decode(new Uint8Array(e.memory.buffer, planes.input.ptr, n))
          }
          const grown = cap * 2
          if (!Number.isSafeInteger(grown) || grown > 0x7fffffff) break
          need = grown
        }
        return ''
      })
    },
    edit(now, id, command, anchor, caret, data = '', basis = undefined) {
"@ `
    'window.js tabula io exports'

[System.IO.File]::WriteAllText($winPath, $winJs, $utf8NoBom)

$hostJs = Patch-Text $hostJs `
    "    if (frame.wakeup.kind === 'now') {" `
    "    if (type === ev.up || type === ev.key || type === ev.access) {`n      if (typeof ui.tabulaTouch === 'function') ui.tabulaTouch()`n    }`n    if (frame.wakeup.kind === 'now') {" `
    'host.js debounced autosave hook'

$hostJs = Patch-Text $hostJs `
    "    if (!showLabels) applyLabelsVis()`n    resize()" `
    "    if (!showLabels) applyLabelsVis()`n    tabulaInstall(ui, send, cleanups)`n    resize()" `
    'host.js restore before first paint'

$tabulaJs = @'
function tabulaInstall(ui, send, cleanups) {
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
      b.className = 'chip' + (value.key === current ? ' on' : '')
      b.textContent = value.label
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
      b.textContent = label
      if (value === shareRound) b.className = 'on'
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
    else if (action >= 100 && action < 200) openRename('team', action - 100)
    else if (action >= 200 && action < 300) openRename('judge', action - 200)
    else if (action >= 300 && action < 400) openNewAff('team', action - 300)
    else if (action >= 400 && action < 500) openNewAff('judge', action - 400)
    return frame
  }
}

'@
$hostJs += "`n" + $tabulaJs

[System.IO.File]::WriteAllText($hostPath, $hostJs, $utf8NoBom)

$html = @"
<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<title>Tabula — ディベート対戦表</title>
<style>
  * { box-sizing:border-box }
  :root { color-scheme:dark; font:15px/1.5 system-ui,-apple-system,sans-serif; color:#F4F4F5; background:#09090B }
  body { margin:0; padding:16px; min-height:100svh; display:grid; grid-template-columns:minmax(0,1fr); align-content:start }
  main { width:min(100%,860px); min-width:0; justify-self:center }
  #surface { position:relative; isolation:isolate; width:100%; height:min(calc(100svh - 32px), 800px); height:min(calc(100dvh - 32px), 800px); min-height:480px; overflow:hidden; border-radius:12px; outline:1px solid #232329; background:#0E0E10; user-select:none; -webkit-user-select:none; touch-action:none; overscroll-behavior:contain; cursor:pointer }
  #io-file { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); border:0 }
  #toast[hidden] { display:none !important }
  #toast { position:fixed; left:50%; bottom:max(16px, env(safe-area-inset-bottom)); transform:translateX(-50%); z-index:50; max-width:min(440px, calc(100% - 32px)); padding:8px 12px; background:#18181D; color:#F4F4F5; border:1px solid #2E2E37; border-radius:6px; font:12px/1.4 system-ui,-apple-system,sans-serif; pointer-events:none; display:flex; align-items:center; gap:8px; text-align:left }
  #toast.undo { pointer-events:auto }
  #toast-undo { appearance:none; background:#141417; color:#F4F4F5; border:1px solid #2E2E37; border-radius:4px; padding:3px 8px; font:600 12px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer; pointer-events:auto }
  #toast-undo[hidden] { display:none !important }
  #share-sheet[hidden], #add-teams[hidden], #add-judges[hidden], #start-modal[hidden], #history-modal[hidden], #rename-modal[hidden], #aff-modal[hidden], #handoff-modal[hidden] { display:none !important }
  #share-sheet, #add-teams, #add-judges, #start-modal, #history-modal, #rename-modal, #aff-modal, #handoff-modal { position:fixed; inset:0; z-index:30; display:flex; align-items:center; justify-content:center; padding:16px }
  .mm-back { position:absolute; inset:0; background:rgba(9,9,11,.72) }
  .mm-panel { position:relative; width:min(560px, 100%); max-height:min(92dvh, 760px); overflow:auto; background:#111114; border:1px solid #26262C; border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:8px; color:#F4F4F5 }
  .mm-panel h2, #share-sheet h2 { margin:0; font-size:15px; font-weight:600; letter-spacing:0 }
  .mm-help, .mm-note { margin:0; color:#A1A1AA; font-size:12px; line-height:1.45 }
  .mm-panel label { font-size:12px; font-weight:600; color:#F4F4F5 }
  .mm-panel textarea, .mm-panel input[type="text"] { width:100%; background:#09090B; color:#F4F4F5; border:1px solid #26262C; border-radius:6px; padding:8px 10px; font:16px/1.45 system-ui,-apple-system,sans-serif; user-select:text; -webkit-user-select:text; touch-action:auto }
  .mm-panel textarea { min-height:132px; resize:vertical; font-family:ui-monospace,SFMono-Regular,Consolas,monospace }
  .mm-panel textarea:focus-visible, .mm-panel input:focus-visible { outline:1.5px solid #A1A1AA; outline-offset:2px }
  .mm-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; margin-top:4px }
  .mm-cancel, #sh-cancel, .sh-quiet { appearance:none; background:#141417; color:#F4F4F5; border:1px solid #2E2E37; border-radius:4px; padding:7px 12px; font:13px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  .mm-primary, #sh-copy { appearance:none; background:#F4F4F5; color:#09090B; border:0; border-radius:4px; padding:8px 14px; font:600 13px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  .mm-primary { min-width:88px }
  #sh-copy { width:100% }
  .mm-primary:hover, #sh-copy:hover { background:#FFFFFF }
  .mm-cancel:hover, #sh-cancel:hover, .sh-quiet:hover, .chip:hover { background:#1E1E24 }
  .mm-primary:disabled, .mm-danger:disabled { opacity:0.4; cursor:default }
  .mm-danger { appearance:none; background:#2A1C18; color:#E7C2B0; border:1px solid #5C3A32; border-radius:4px; padding:6px 10px; font:12px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  .chip-row { display:flex; flex-wrap:wrap; gap:6px }
  .chip { appearance:none; background:#141417; color:#A1A1AA; border:1px solid #2E2E37; border-radius:999px; padding:4px 10px; font:12px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  .chip.on { background:#24242B; color:#F4F4F5; border-color:#454552 }
  #sh-scope { display:flex; flex-wrap:wrap; gap:6px }
  #sh-scope button { appearance:none; background:#141417; color:#A1A1AA; border:1px solid #2E2E37; border-radius:999px; padding:4px 10px; font:12px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  #sh-scope button.on { background:#24242B; color:#F4F4F5; border-color:#454552 }
  #sh-scope button:focus-visible, #sh-copy:focus-visible, .sh-quiet:focus-visible, #sh-cancel:focus-visible, #mm-apply:focus-visible, #mm-cancel:focus-visible { outline:1.5px solid #A1A1AA; outline-offset:2px }
  #sh-preview { margin:0; max-height:240px; overflow:auto; white-space:pre-wrap; background:#09090B; color:#F4F4F5; border:1px solid #26262C; border-radius:6px; padding:10px; font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace; user-select:text; -webkit-user-select:text; touch-action:auto }
  .sh-quiet { width:100%; text-align:left }
  .sh-secondary { display:flex; flex-direction:column; gap:6px; padding-top:8px; border-top:1px solid #232329 }
  .sh-panel { position:relative; width:min(480px, 100%); max-height:min(92dvh, 760px); overflow:auto; background:#111114; border:1px solid #26262C; border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:10px; color:#F4F4F5 }
  canvas,#access,#access-overlay,:is(#access,#access-overlay) button { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
  #back { z-index:1 }
  #labels { z-index:2 }
  #access { z-index:3 }
  #overlay { z-index:4 }
  #overlay-labels { z-index:5 }
  #access-overlay { z-index:6 }
  :is(#access,#access-overlay) input { position:absolute; top:0; left:0; pointer-events:auto; user-select:text; touch-action:auto; background:transparent; border:0; padding:0 10px; font:16px system-ui; color:#F4F4F5; caret-color:#F4F4F5; border-radius:5px; min-width:0; box-sizing:border-box; outline:none }
  :is(#access,#access-overlay):not(.blood-focus) input:focus-visible, :is(#access,#access-overlay).no-shapes input:focus-visible { outline:1.5px solid #A1A1AA; outline-offset:2px }
  @media (forced-colors:active) { :is(#access,#access-overlay) input:focus { outline:2px solid Highlight } }
  :is(#access,#access-overlay) button { background:none; padding:0; border:none; border-radius:5px; color:transparent }
  :is(#access,#access-overlay) button:focus-visible { outline:1.5px solid #A1A1AA; outline-offset:-4px; border-radius:5px }
  @media (forced-colors:none) { :is(#access,#access-overlay).blood-focus:not(.no-shapes) button:focus-visible { outline:none } }
  :is(#access,#access-overlay).pointer-focus :is(input,button):focus { outline:none }
  #error { margin:12px 0 0; color:#F87171; font-size:13px; overflow-wrap:anywhere }
  @media(max-width:480px) {
    html, body { height:100svh; height:100dvh; overflow:hidden; overscroll-behavior:none }
    body { padding:8px; min-height:0; display:flex; align-items:stretch }
    main { flex:1 1 auto; min-height:0; width:100%; height:auto; display:flex; flex-direction:column }
    #surface { flex:1 1 auto; height:calc(100svh - 16px); height:calc(100dvh - 16px); min-height:0; max-height:none; border-radius:8px }
    #error { flex:0 0 auto }
    #share-sheet, #add-teams, #add-judges, #start-modal, #history-modal, #rename-modal, #aff-modal, #handoff-modal { padding:12px 10px; align-items:flex-start; overflow-y:auto; -webkit-overflow-scrolling:touch }
    .mm-panel, .sh-panel { width:100%; max-height:calc(100dvh - 24px); }
    .mm-panel textarea, #sh-preview { min-height:96px; max-height:28dvh }
  }
</style>
<main>
  <div id="surface" data-height="auto" role="group" aria-label="Tabula — ディベート対戦表">
    <canvas id="back" aria-hidden="true"></canvas>
    <canvas id="labels" aria-hidden="true"></canvas>
    <div id="access"></div>
  </div>
  <input id="io-file" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true">
  <div id="toast" hidden role="status" aria-live="polite"><span id="toast-text"></span><button type="button" id="toast-undo" hidden>元に戻す</button></div>
  <div id="share-sheet" hidden>
    <div class="mm-back"></div>
    <div class="sh-panel" role="dialog" aria-modal="true" aria-labelledby="sh-title">
      <h2 id="sh-title">共有・出力</h2>
      <div id="sh-scope" role="group" aria-label="コピー範囲"></div>
      <pre id="sh-preview"></pre>
      <button type="button" id="sh-copy">テキストをコピー</button>
      <div class="sh-secondary">
        <button type="button" class="sh-quiet" id="sh-link-view">閲覧専用リンクをコピー（選手・審判向け）</button>
        <button type="button" class="sh-quiet" id="sh-link-edit">運営引き継ぎリンクをコピー（編集可）</button>
      </div>
      <div class="sh-secondary">
        <button type="button" class="sh-quiet" id="sh-record-history">今回の対戦を練習履歴に記録</button>
        <button type="button" class="sh-quiet" id="sh-csv">CSV で書き出し</button>
        <button type="button" class="sh-quiet" id="sh-json-save">バックアップ保存</button>
        <button type="button" class="sh-quiet" id="sh-json-load">バックアップ復元</button>
      </div>
      <div class="mm-actions">
        <button type="button" id="sh-cancel">キャンセル</button>
      </div>
    </div>
  </div>
  <div id="start-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="st-title">
      <h2 id="st-title">自分の大会を始める</h2>
      <p class="mm-help">チーム名とジャッジ名を1行に1つずつ入力（貼り付けも可）。所属や参加Rは次のマスタ画面で選べます。</p>
      <label for="st-teams">チーム名（1行に1つ）</label>
      <textarea id="st-teams" spellcheck="false" placeholder="チームA&#10;チームB&#10;チームC&#10;チームD"></textarea>
      <label for="st-judges">ジャッジ名（1行に1つ）</label>
      <textarea id="st-judges" spellcheck="false" placeholder="ジャッジ1&#10;ジャッジ2"></textarea>
      <p id="st-note" class="mm-note"></p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="st-cancel">キャンセル</button>
        <button type="button" class="mm-cancel" id="st-empty">空のまま始める</button>
        <button type="button" class="mm-primary" id="st-apply" disabled>このメンバーで始める</button>
      </div>
    </div>
  </div>
  <div id="add-teams" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="at-title">
      <h2 id="at-title">チームをまとめて追加</h2>
      <label for="at-names">チーム名（1行に1つ）</label>
      <textarea id="at-names" spellcheck="false" placeholder="サークルA1&#10;サークルA2&#10;サークルA3"></textarea>
      <p class="mm-help">まとめて付ける所属</p>
      <div id="at-aff" class="chip-row"></div>
      <input id="at-new-aff" type="text" placeholder="新しい所属名..." autocomplete="off">
      <p id="at-note" class="mm-note"></p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="at-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="at-apply">追加する（0件）</button>
      </div>
    </div>
  </div>
  <div id="add-judges" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="aj-title">
      <h2 id="aj-title">ジャッジをまとめて追加</h2>
      <label for="aj-names">ジャッジ名（1行に1つ）</label>
      <textarea id="aj-names" spellcheck="false" placeholder="審判甲&#10;審判乙&#10;審判丙"></textarea>
      <p class="mm-help">まとめて付ける所属</p>
      <div id="aj-aff" class="chip-row"></div>
      <input id="aj-new-aff" type="text" placeholder="新しい所属名..." autocomplete="off">
      <p class="mm-help">参加可能ラウンド</p>
      <div id="aj-round" class="chip-row"></div>
      <p id="aj-note" class="mm-note"></p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="aj-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="aj-apply">追加する（0件）</button>
      </div>
    </div>
  </div>
  <div id="rename-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="rn-title">
      <h2 id="rn-title">名前を変更 / 削除</h2>
      <label for="rn-name">名前</label>
      <input id="rn-name" type="text" autocomplete="off">
      <p id="rn-note" class="mm-note"></p>
      <div class="mm-actions">
        <button type="button" class="mm-danger" id="rn-delete">削除</button>
        <button type="button" class="mm-cancel" id="rn-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="rn-save">保存</button>
      </div>
    </div>
  </div>
  <div id="handoff-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="ho-title">
      <h2 id="ho-title">引き継ぎデータを読み込みますか？</h2>
      <p class="mm-help">現在この端末に保存されている大会データを上書きして、リンク先のデータを読み込みます。</p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="ho-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="ho-apply">読み込む</button>
      </div>
    </div>
  </div>
  <div id="history-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="hi-title">
      <h2 id="hi-title">テキストから履歴を追加</h2>
      <p class="mm-help">Tabulaの出力・チームA vs チームB・タブ/カンマ区切りの対戦行からチーム対戦履歴を抽出します。</p>
      <label for="hi-label">ラベル（任意）</label>
      <input id="hi-label" type="text" placeholder="例: 12/20 練習会" autocomplete="off">
      <label for="hi-text">対戦テキスト</label>
      <textarea id="hi-text" spellcheck="false" placeholder="Room 1: チームA (Aff) vs チームB (Neg) | Judge: J1&#10;チームC vs チームD"></textarea>
      <p id="hi-note" class="mm-note">抽出できた対戦: 0試合</p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="hi-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="hi-apply" disabled>履歴に追加（0試合）</button>
      </div>
    </div>
  </div>
  <div id="aff-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="na-title">
      <h2 id="na-title">新しい所属を追加</h2>
      <label for="na-name">所属名</label>
      <input id="na-name" type="text" placeholder="例: サークルD" autocomplete="off">
      <p id="na-note" class="mm-note"></p>
      <div class="mm-actions">
        <button type="button" class="mm-cancel" id="na-cancel">キャンセル</button>
        <button type="button" class="mm-primary" id="na-save">保存</button>
      </div>
    </div>
  </div>
  <p id="error" role="alert" hidden></p>
</main>
<script type="module" src="host.js?v=$assetVer"></script>
</html>
"@
[System.IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $html + "`n", $utf8NoBom)

# Disable Jekyll on GitHub Pages so files serve verbatim
[System.IO.File]::WriteAllText((Join-Path $OutDir '.nojekyll'), "", $utf8NoBom)

Write-Host "Web build complete: $OutDir"
Write-Host "cache-bust: $assetVer"
Get-Item (Join-Path $OutDir 'surface.wasm') | Select-Object Name, Length
