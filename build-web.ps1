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
$pkgNew = 'ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*", "export_state_json", "import_state_json", "export_schedule_text", "export_schedule_csv", "set_viewer_mode", "export_master_tsv", "import_master_data", "hard_violation_count", "export_schedule_text_round", "poll_ui_action"] }'
$pkgPrev = @($pkgOld, $pkgMid, $pkgPhase32) | Where-Object { $pkgText.Contains($_) } | Select-Object -First 1
if ($pkgPrev) {
    $utf8Early = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($pkgPath, $pkgText.Replace($pkgPrev, $pkgNew), $utf8Early)
} elseif (-not $pkgText.Contains('"poll_ui_action"')) {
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
$assetVer = (Get-FileHash (Join-Path $OutDir 'surface.wasm') -Algorithm SHA256).Hash.Substring(0, 10).ToLower()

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
  let flashTimer = 0
  const flash = (text) => {
    if (!toastEl) return
    toastEl.textContent = text
    toastEl.hidden = false
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      flashTimer = 0
      toastEl.hidden = true
    }, 1600)
  }
  const persistNow = () => {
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
  try {
    const saved = localStorage.getItem('tabula_state_v1')
    if (saved && !ui.tabulaImport(saved)) flash('保存データを読めませんでした', false)
  } catch {
    flash('保存データを読めませんでした', false)
  }
  try {
    if (new URLSearchParams(location.search).get('mode') === 'view') ui.tabulaSetViewer(true)
  } catch {}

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

  const modal = document.getElementById('master-modal')
  const share = document.getElementById('share-sheet')
  const scope = document.getElementById('sh-scope')
  const preview = document.getElementById('sh-preview')
  const teamsBox = document.getElementById('mm-teams')
  const judgesBox = document.getElementById('mm-judges')
  let shareRound = 0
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
  const closeMaster = () => { if (modal) modal.hidden = true }
  const closeShare = () => { if (share) share.hidden = true }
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
    closeMaster()
    shareRound = 0
    refreshShare()
    share.hidden = false
  }
  const openMaster = () => {
    if (!modal || !teamsBox || !judgesBox) return
    closeShare()
    const tsv = readOrNull('export_master_tsv')
    const cut = tsv.indexOf('#JUDGES')
    const teamPart = cut >= 0 ? tsv.slice(0, cut) : tsv
    const judgePart = cut >= 0 ? tsv.slice(cut + '#JUDGES'.length) : ''
    teamsBox.value = teamPart.replace(/^#TEAMS\s*/, '').trim()
    judgesBox.value = judgePart.trim()
    modal.hidden = false
    teamsBox.focus()
  }
  on('sh-copy', () => { copyText(preview ? preview.textContent : '', 'コピーしました') })
  on('sh-cancel', closeShare)
  on('mm-cancel', closeMaster)
  on('mm-apply', () => {
    const teams = parseTeams(teamsBox ? teamsBox.value : '')
    const judges = parseJudges(judgesBox ? judgesBox.value : '')
    if (!teams || teams.length < 2 || teams.length > 24) { flash('チームは2〜24件です'); return }
    if (!judges || judges.length < 1 || judges.length > 32) { flash('ジャッジは1〜32名です'); return }
    try {
      const payload = JSON.stringify({ teams, judges })
      if (!ui.tabulaMasterImport(payload)) { flash('マスタを更新できませんでした'); return }
      send()
      persistNow()
      closeMaster()
      flash('マスタを更新しました（' + teams.length + 'チーム・' + judges.length + 'ジャッジ）')
    } catch {
      flash('マスタを更新できませんでした')
    }
  })
  const onSheetBack = (ev) => {
    if (ev.target && ev.target.classList && ev.target.classList.contains('mm-back')) {
      if (share && ev.currentTarget === share) closeShare()
      if (modal && ev.currentTarget === modal) closeMaster()
    }
  }
  if (share) {
    share.addEventListener('click', onSheetBack)
    cleanups.push(() => share.removeEventListener('click', onSheetBack))
  }
  if (modal) {
    modal.addEventListener('click', onSheetBack)
    cleanups.push(() => modal.removeEventListener('click', onSheetBack))
  }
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
    else if (action === 2) openMaster()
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
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Tabula — ディベート対戦表</title>
<style>
  * { box-sizing:border-box }
  :root { color-scheme:dark; font:15px/1.5 system-ui,-apple-system,sans-serif; color:#F4F4F5; background:#09090B }
  body { margin:0; padding:16px; min-height:100svh; display:grid; grid-template-columns:minmax(0,1fr); align-content:start }
  main { width:min(100%,860px); min-width:0; justify-self:center }
  #surface { position:relative; isolation:isolate; width:100%; height:min(calc(100svh - 32px), 800px); height:min(calc(100dvh - 32px), 800px); min-height:480px; overflow:hidden; border-radius:12px; outline:1px solid #232329; background:#0E0E10; user-select:none; -webkit-user-select:none; touch-action:none; overscroll-behavior:contain; cursor:pointer }
  #io-file { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); border:0 }
  #toast[hidden] { display:none !important }
  #toast { position:fixed; left:50%; bottom:max(16px, env(safe-area-inset-bottom)); transform:translateX(-50%); z-index:50; max-width:min(420px, calc(100% - 32px)); padding:8px 12px; background:#18181D; color:#F4F4F5; border:1px solid #2E2E37; border-radius:6px; font:12px/1.4 system-ui,-apple-system,sans-serif; pointer-events:none; text-align:center }
  #master-modal[hidden], #share-sheet[hidden] { display:none !important }
  #master-modal, #share-sheet { position:fixed; inset:0; z-index:30; display:flex; align-items:center; justify-content:center; padding:16px }
  .mm-back { position:absolute; inset:0; background:rgba(9,9,11,.72) }
  .mm-panel { position:relative; width:min(560px, 100%); max-height:min(92dvh, 760px); overflow:auto; background:#111114; border:1px solid #26262C; border-radius:10px; padding:16px; display:flex; flex-direction:column; gap:8px; color:#F4F4F5 }
  #master-modal h2, #share-sheet h2 { margin:0; font-size:15px; font-weight:600; letter-spacing:0 }
  .mm-help { margin:0; color:#A1A1AA; font-size:12px; line-height:1.45 }
  #master-modal label { font-size:12px; font-weight:600; color:#F4F4F5 }
  #master-modal textarea { width:100%; min-height:132px; resize:vertical; background:#09090B; color:#F4F4F5; border:1px solid #26262C; border-radius:6px; padding:8px; font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace; user-select:text; -webkit-user-select:text; touch-action:auto }
  #master-modal textarea:focus-visible { outline:1.5px solid #A1A1AA; outline-offset:2px }
  .mm-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:4px }
  #mm-cancel, #sh-cancel, .sh-quiet { appearance:none; background:#141417; color:#F4F4F5; border:1px solid #2E2E37; border-radius:4px; padding:6px 10px; font:12px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  #mm-apply, #sh-copy { appearance:none; background:#F4F4F5; color:#09090B; border:0; border-radius:4px; padding:8px 12px; font:600 13px/1.3 system-ui,-apple-system,sans-serif; cursor:pointer }
  #sh-copy { width:100% }
  #mm-apply:hover, #sh-copy:hover { background:#FFFFFF }
  #mm-cancel:hover, #sh-cancel:hover, .sh-quiet:hover { background:#1E1E24 }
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
  :is(#access,#access-overlay) input { position:absolute; top:0; left:0; pointer-events:auto; user-select:text; touch-action:auto; background:transparent; border:0; padding:0 10px; font:13px system-ui; color:#F4F4F5; caret-color:#F4F4F5; border-radius:5px; min-width:0; box-sizing:border-box; outline:none }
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
    #master-modal, #share-sheet { padding:8px; align-items:stretch }
    .mm-panel, .sh-panel { width:100%; max-height:100%; }
    #master-modal textarea, #sh-preview { min-height:96px; max-height:28dvh }
  }
</style>
<main>
  <div id="surface" data-height="auto" role="group" aria-label="Tabula — ディベート対戦表">
    <canvas id="back" aria-hidden="true"></canvas>
    <canvas id="labels" aria-hidden="true"></canvas>
    <div id="access"></div>
  </div>
  <input id="io-file" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true">
  <div id="toast" hidden role="status" aria-live="polite"></div>
  <div id="share-sheet" hidden>
    <div class="mm-back"></div>
    <div class="sh-panel" role="dialog" aria-modal="true" aria-labelledby="sh-title">
      <h2 id="sh-title">共有・出力</h2>
      <div id="sh-scope" role="group" aria-label="コピー範囲"></div>
      <pre id="sh-preview"></pre>
      <button type="button" id="sh-copy">テキストをコピー</button>
      <div class="sh-secondary">
        <button type="button" class="sh-quiet" id="sh-csv">CSV で書き出し</button>
        <button type="button" class="sh-quiet" id="sh-json-save">バックアップ保存</button>
        <button type="button" class="sh-quiet" id="sh-json-load">バックアップ復元</button>
      </div>
      <div class="mm-actions">
        <button type="button" id="sh-cancel">キャンセル</button>
      </div>
    </div>
  </div>
  <div id="master-modal" hidden>
    <div class="mm-back"></div>
    <div class="mm-panel" role="dialog" aria-modal="true" aria-labelledby="mm-title">
      <h2 id="mm-title">マスタ編集</h2>
      <label for="mm-teams">チーム一覧</label>
      <p class="mm-help">チーム名、所属、参加。1行1チーム。Tabまたはカンマ区切り。GoogleスプレッドシートのA〜C列をそのまま貼り付けできます。</p>
      <textarea id="mm-teams" spellcheck="false" aria-label="チーム一覧"></textarea>
      <label for="mm-judges">ジャッジ一覧</label>
      <p class="mm-help">ジャッジ名、所属、稼働、開始R、終了R。1行1名。GoogleスプレッドシートのE〜I列をそのまま貼り付けできます。</p>
      <textarea id="mm-judges" spellcheck="false" aria-label="ジャッジ一覧"></textarea>
      <div class="mm-actions">
        <button type="button" id="mm-cancel">キャンセル</button>
        <button type="button" id="mm-apply">適用して枠を更新</button>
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
