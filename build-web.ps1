param(
    [string]$BloodRoot = $(if ($env:BLOOD_REPO) { $env:BLOOD_REPO } else { Join-Path (Split-Path $PSScriptRoot -Parent) 'blood' }),
    [string]$OutDir = (Join-Path $PSScriptRoot 'docs'),
    [int]$Height = 720
)

$ErrorActionPreference = 'Stop'

$pathSep = [System.IO.Path]::PathSeparator
$defaultBloodExe = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs\Blood\bin\blood.exe' } else { $null }
$bloodExe = if ($env:BLOOD_EXE) {
    $env:BLOOD_EXE
} elseif ($defaultBloodExe -and (Test-Path $defaultBloodExe)) {
    $defaultBloodExe
} else {
    'blood'
}
$wasmLd = if ($env:WASM_LD) {
    $env:WASM_LD
} elseif (Test-Path 'C:\Program Files\LLVM\bin\wasm-ld.exe') {
    'C:\Program Files\LLVM\bin\wasm-ld.exe'
} else {
    'wasm-ld'
}

$extraPaths = @()
foreach ($exePath in @($bloodExe, $wasmLd)) {
    if ($exePath -and (Test-Path $exePath)) {
        $dir = Split-Path -Parent (Resolve-Path $exePath).Path
        if ($dir -and ($extraPaths -notcontains $dir)) { $extraPaths += $dir }
    }
}
if ($extraPaths.Count -gt 0) {
    $env:Path = ($extraPaths -join $pathSep) + $pathSep + $env:Path
}
$env:BLOOD_STD_STORE = '0'

if (-not (Test-Path $BloodRoot)) {
    throw "Blood repo not found at '$BloodRoot'. Set BLOOD_REPO env var or pass -BloodRoot."
}

$stage = Join-Path (Join-Path $BloodRoot '.blood') 'ui-preview-win'
$previewDir = Join-Path (Join-Path $stage 'pkg') 'preview'
$webDir = Join-Path $PSScriptRoot 'web'
$publicDir = Join-Path $webDir 'public'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Copy-DirMirror {
    param([string]$Src, [string]$Dst)
    if (Test-Path $Dst) { Remove-Item -Recurse -Force $Dst }
    $parent = Split-Path -Parent $Dst
    if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    Copy-Item -Recurse -Force $Src $Dst
}

# Reuse already-staged std & pkg/ui libraries if present
$uiEntry = Join-Path (Join-Path (Join-Path $stage 'pkg') 'ui') 'ui.blood'
if (-not (Test-Path $uiEntry)) {
    $libs = @(
        'std',
        (Join-Path 'pkg' 'verify'),
        (Join-Path 'pkg' 'abi'),
        (Join-Path 'pkg' 'color'),
        (Join-Path 'pkg' 'gpu'),
        (Join-Path 'pkg' 'motion'),
        (Join-Path 'pkg' 'xml'),
        (Join-Path 'pkg' 'ui')
    )
    foreach ($lib in $libs) {
        $src = Join-Path $BloodRoot $lib
        $dst = Join-Path $stage $lib
        Copy-DirMirror $src $dst
    }
    $workspace = 'Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/color", "pkg/gpu", "pkg/motion", "pkg/xml", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/web", "pkg/preview"] }' + "`n"
    [System.IO.File]::WriteAllText((Join-Path $stage 'workspace.blood'), $workspace, $utf8NoBom)
}

# Stage checked-in preview manifest and blood/*.blood modules
Get-ChildItem -Path $previewDir -Filter '*.blood' -ErrorAction SilentlyContinue | Remove-Item -Force
Copy-Item -Force (Join-Path $PSScriptRoot 'package.blood') (Join-Path $previewDir 'package.blood')
Get-ChildItem -Path (Join-Path $PSScriptRoot 'blood') -Filter '*.blood' | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $previewDir $_.Name)
}

Push-Location $stage
try {
    & $bloodExe --db db build preview --cdylib --target wasm32-unknown-unknown -o surface.wasm
    if ($LASTEXITCODE -ne 0) { throw "blood build wasm32 failed" }
} finally {
    Pop-Location
}

function Read-TextLF {
    param([string]$Path)
    return ([System.IO.File]::ReadAllText($Path) -replace "`r`n", "`n")
}

function Patch-Text {
    param([string]$Text, [string]$Old, [string]$New, [string]$Label)
    if (-not $Text.Contains($Old)) {
        throw "Patch failed: expected snippet not found for $Label"
    }
    return $Text.Replace($Old, $New)
}

# Copy static brand assets from web/public (including dotfiles like .nojekyll)
if (Test-Path $publicDir) {
    Get-ChildItem -Force -Path $publicDir | ForEach-Object {
        Copy-Item -Force -Recurse $_.FullName (Join-Path $OutDir $_.Name)
    }
}

# Copy upstream Blood Web JS runtime
$upstreamJsDir = Join-Path (Join-Path (Join-Path (Join-Path $BloodRoot 'pkg') 'ui') 'web') 'js'
$jsFiles = @('abi.js', 'trap.js', 'host.js', 'window.js', 'render.js', 'editor.js')
foreach ($f in $jsFiles) {
    Copy-Item -Force (Join-Path $upstreamJsDir $f) (Join-Path $OutDir $f)
}

# Patch render.js for iOS Safari WebGPU/Canvas2D stability and unified system font stack
$renderPath = Join-Path $OutDir 'render.js'
$renderJs = Read-TextLF $renderPath
$renderJs = Patch-Text $renderJs `
    "const FACES = {`n  [FACE.regular]: '400 {s}px system-ui,sans-serif',`n  [FACE.medium]: '500 {s}px system-ui,sans-serif',`n  [FACE.semibold]: '600 {s}px system-ui,sans-serif',`n  [FACE.bold]: '700 {s}px system-ui,sans-serif',`n  [FACE.mono]: '400 {s}px ui-monospace,SFMono-Regular,Menlo,monospace',`n  [FACE.light]: '300 {s}px system-ui,sans-serif',`n  [FACE.tabularMono]: '400 {s}px ui-monospace,SFMono-Regular,Menlo,monospace',`n}" `
    "const FONT_SANS = '""Inter"",""IBM Plex Sans JP"",-apple-system,BlinkMacSystemFont,""Hiragino Sans"",""Yu Gothic UI"",""Segoe UI"",sans-serif'`nconst FONT_MONO = 'ui-monospace,""SF Mono"",""Menlo"",""Cascadia Mono"",""IBM Plex Sans JP"",monospace'`nconst FACES = {`n  [FACE.regular]: '400 {s}px ' + FONT_SANS,`n  [FACE.medium]: '500 {s}px ' + FONT_SANS,`n  [FACE.semibold]: '600 {s}px ' + FONT_SANS,`n  [FACE.bold]: '700 {s}px ' + FONT_SANS,`n  [FACE.mono]: '400 {s}px ' + FONT_MONO,`n  [FACE.light]: '300 {s}px ' + FONT_SANS,`n  [FACE.tabularMono]: '500 {s}px ' + FONT_MONO,`n}" `
    'render.js unified Inter + IBM Plex Sans JP font stack'
$renderJs = Patch-Text $renderJs `
    "export async function renderer(back, fail, overlay = null) {`n  if (typeof navigator !== 'undefined' && navigator.gpu) {" `
    "export async function renderer(back, fail, overlay = null) {`n  const isIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1))`n  if (!isIOS && typeof navigator !== 'undefined' && navigator.gpu) {" `
    'render.js iOS WebGPU guard'
$renderJs = Patch-Text $renderJs `
    "      let overlayDirty = false`n      const draw = (frame, w, h, scale, targets = null) => {`n        if (destroyed) return false" `
    "      let overlayDirty = false`n      let backCfgW = back.width, backCfgH = back.height`n      let ovCfgW = overlay ? overlay.width : 0, ovCfgH = overlay ? overlay.height : 0`n      if (overlay) overlay.style.display = 'none'`n      const draw = (frame, w, h, scale, targets = null) => {`n        if (destroyed) return false`n        if (back.width !== backCfgW || back.height !== backCfgH) {`n          backCfgW = back.width; backCfgH = back.height`n          gpu.configure({ device, format, alphaMode: 'premultiplied' })`n        }" `
    'render.js WebGPU resize reconfigure'
$renderJs = Patch-Text $renderJs `
    "        if (overlayGpu) {`n          const ovRuns = overlayInk ? scanRuns(frame.runs, true) : null" `
    "        if (overlayGpu) {`n          const needOv = ovShapes > 0 || overlayDirty`n          overlay.style.display = needOv ? '' : 'none'`n          if (needOv && (overlay.width !== ovCfgW || overlay.height !== ovCfgH)) {`n            ovCfgW = overlay.width; ovCfgH = overlay.height`n            overlayGpu.configure({ device, format, alphaMode: 'premultiplied' })`n          }`n          const ovRuns = overlayInk ? scanRuns(frame.runs, true) : null" `
    'render.js hide unused overlay canvas'
$renderJs = Patch-Text $renderJs `
    "      const baseInterleave = needsInterleave(baseShapeCount, baseBandMax, baseRuns)" `
    "      const baseInterleave = isIOS || needsInterleave(baseShapeCount, baseBandMax, baseRuns)" `
    'render.js iOS single-canvas 2D compositing'
[System.IO.File]::WriteAllText($renderPath, $renderJs, $utf8NoBom)

# Copy Wasm + shaders + web source assets
$wgslSrc = Join-Path (Join-Path (Join-Path (Join-Path $stage 'pkg') 'ui') 'linux') 'shaders.wgsl.inc'
Copy-Item -Force (Join-Path $stage 'surface.wasm') (Join-Path $OutDir 'surface.wasm')
Copy-Item -Force $wgslSrc (Join-Path $OutDir 'ui.wgsl')
$webAssets = @('styles.css', 'codec.js', 'theme.js', 'modals.js', 'tabula.js')
$staleToast = Join-Path $OutDir 'toast.js'
if (Test-Path $staleToast) { Remove-Item -Force $staleToast }
foreach ($a in $webAssets) {
    Copy-Item -Force (Join-Path $webDir $a) (Join-Path $OutDir $a)
}

# Compute deterministic cache-bust hash across surface.wasm + web/* assets
$hashInput = (Get-FileHash (Join-Path $OutDir 'surface.wasm') -Algorithm SHA256).Hash
foreach ($a in $webAssets) {
    $hashInput += (Get-FileHash (Join-Path $webDir $a) -Algorithm SHA256).Hash
}
$hashInput += (Get-FileHash (Join-Path $webDir 'index.html') -Algorithm SHA256).Hash
$hashInput += (Get-FileHash (Join-Path $webDir 'sw.js') -Algorithm SHA256).Hash
$bytes = [System.Text.Encoding]::UTF8.GetBytes($hashInput)
$sha = [System.Security.Cryptography.SHA256]::Create()
$assetVer = ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').Substring(0, 10).ToLower()
$sha.Dispose()

# Patch docs/tabula.js ES module sub-imports with cache-bust hash
$tabulaOutPath = Join-Path $OutDir 'tabula.js'
$tabulaJs = Read-TextLF $tabulaOutPath
$tabulaJs = Patch-Text $tabulaJs "from './codec.js'" "from './codec.js?v=$assetVer'" 'tabula.js cache-bust codec.js'
$tabulaJs = Patch-Text $tabulaJs "from './theme.js'" "from './theme.js?v=$assetVer'" 'tabula.js cache-bust theme.js'
$tabulaJs = Patch-Text $tabulaJs "from './modals.js'" "from './modals.js?v=$assetVer'" 'tabula.js cache-bust modals.js'
[System.IO.File]::WriteAllText($tabulaOutPath, $tabulaJs, $utf8NoBom)

# Patch window.js with Tabula Wasm I/O exports & cache-busted render.js import
$winPath = Join-Path $OutDir 'window.js'
$winJs = Read-TextLF $winPath
$winJs = Patch-Text $winJs "from './render.js'" "from './render.js?v=$assetVer'" 'window.js cache-bust render.js'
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
    tabulaSetTheme(isDark) {
      if (typeof e.set_theme !== 'function') return false
      return guard(() => !!e.set_theme(handle, isDark ? 1 : 0))
    },
    tabulaGetTheme() {
      if (typeof e.get_theme !== 'function') return 0
      return guard(() => e.get_theme(handle) >>> 0)
    },
    tabulaShowToast(text, undoJson = '') {
      if (typeof e.show_toast !== 'function') return 0
      const tBytes = encoder.encode(String(text || ''))
      const uBytes = encoder.encode(String(undoJson || ''))
      const total = tBytes.length + uBytes.length
      if (total > 131072) return 0
      return guard(() => {
        ensurePlane(planes.input, Math.max(1, total))
        const mem = new Uint8Array(e.memory.buffer, planes.input.ptr, total)
        if (tBytes.length > 0) mem.set(tBytes, 0)
        if (uBytes.length > 0) mem.set(uBytes, tBytes.length)
        return e.show_toast(handle, planes.input.ptr, tBytes.length, planes.input.ptr + tBytes.length, uBytes.length) >>> 0
      })
    },
    tabulaClearToast(expectedId = 0) {
      if (typeof e.clear_toast !== 'function') return false
      return guard(() => !!e.clear_toast(handle, expectedId >>> 0))
    },
    tabulaToastId() {
      if (typeof e.get_toast_id !== 'function') return 0
      return guard(() => e.get_toast_id(handle) >>> 0)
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
    tabulaReadSvgRound(round) {
      const fn = round === 0 ? e.export_schedule_svg : e.export_schedule_svg_round
      if (typeof fn !== 'function') return ''
      const filter = Number.isInteger(round) && round >= 0 && round <= 255 ? round : 0
      return guard(() => {
        let need = 8192
        for (let attempt = 0; attempt < 8; attempt++) {
          ensurePlane(planes.input, need)
          const cap = planes.input.cap
          const n = (round === 0
            ? fn(handle, planes.input.ptr, cap)
            : fn(handle, filter, planes.input.ptr, cap)) >>> 0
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

# Patch host.js with DPR cap, iOS touch momentum scrolling, cache-bust URLs, and tabulaInstall import
$hostPath = Join-Path $OutDir 'host.js'
$hostJs = Read-TextLF $hostPath
$hostJs = "import { tabulaInstall } from './tabula.js?v=$assetVer'`n" + $hostJs
$hostJs = Patch-Text $hostJs `
    "  :is(#access, #access-overlay) button { margin: 0; background: none; border: 0; padding: 0; color: transparent; border-radius: 6px; }`n  :is(#access, #access-overlay) button:focus-visible { outline: 1.5px solid #dee2e7; outline-offset: -5px; border-radius: 12px; }`n  :is(#access, #access-overlay) input { position: absolute; top: 0; left: 0; margin: 0; pointer-events: auto; user-select: text; touch-action: auto; background: transparent; border: 0; padding: 0 10px; font: 13px system-ui; color: #efeff1; caret-color: #b9d5ff; border-radius: 6px; min-width: 0; box-sizing: border-box; outline: none; }`n  :is(#access, #access-overlay):not(.blood-focus) input:focus-visible,`n  :is(#access, #access-overlay).no-shapes input:focus-visible { outline: 1.5px solid #dee2e7; outline-offset: 2px; }" `
    "  :is(#access, #access-overlay) button { margin: 0; background: none; border: 0; padding: 0; color: transparent; border-radius: 8px; }`n  :is(#access, #access-overlay) button:focus-visible { outline: 2px solid #F4F4F5; outline-offset: 2px; border-radius: 8px; }`n  :is(#access, #access-overlay) input { position: absolute; top: 0; left: 0; margin: 0; pointer-events: auto; user-select: text; touch-action: auto; background: transparent; border: 0; padding: 0 12px; font: 1rem 'Inter', 'IBM Plex Sans JP', -apple-system, BlinkMacSystemFont, 'Hiragino Sans', 'Yu Gothic UI', 'Segoe UI', sans-serif; color: #F4F4F5; caret-color: #F4F4F5; border-radius: 8px; min-width: 0; box-sizing: border-box; outline: none; }`n  :is(#access, #access-overlay):not(.blood-focus) input:focus-visible,`n  :is(#access, #access-overlay).no-shapes input:focus-visible { outline: 2px solid #F4F4F5; outline-offset: 2px; }" `
    'host.js unified focus ring & 4px input padding'
$hostJs = Patch-Text $hostJs "    const nextS = Math.min(rawDpr || 1, 3)" "    const nextS = Math.min(rawDpr || 1, 2)" 'host.js DPR cap'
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
    "    listen(surface, 'touchstart', e => {`n      stopTouchMomentum()`n      if (e.touches.length !== 1 || isInputElement(e.target)) { touchScrollId = null; touchDragging = false; return }`n      const t = e.touches[0]`n      touchScrollId = t.identifier`n      touchStartX = t.clientX`n      touchStartY = t.clientY`n      touchLastY = t.clientY`n      touchLastT = performance.now()`n      touchVelY = 0`n      touchDragging = false`n      touchAnchorPt = readPoint(t)`n    }, { passive: false })`n    listen(surface, 'touchmove', e => {`n      if (touchScrollId === null || tornDown || ui.dead) return`n      const t = [...e.touches].find(x => x.identifier === touchScrollId)`n      if (!t) return`n      if (e.cancelable) e.preventDefault()`n      const now = performance.now()`n      let dy = t.clientY - touchLastY`n      if (!touchDragging) {`n        const totalDist = Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY)`n        if (totalDist < 8) return`n        touchDragging = true`n        if (pointer !== null) { releasePointer(); send(ev.cancel) }`n        dy = t.clientY - touchStartY`n      }`n      const dt = Math.max(1, now - touchLastT)`n      touchVelY = 0.7 * (dy / dt) + 0.3 * touchVelY`n      touchLastY = t.clientY`n      touchLastT = now`n      const sy = clampI32(dy * 16)`n      if (sy === 0) return`n      const pt = touchAnchorPt || readPoint(t)`n      dispatchScroll(pt, 0, sy)`n    }, { passive: false })`n    const finishTouchScroll = (runMomentum) => {`n      const wasDragging = touchDragging`n      const vel0 = touchVelY`n      const pt = touchAnchorPt`n      touchScrollId = null`n      touchDragging = false`n      touchVelY = 0`n      if (!wasDragging) return`n      suppressTouchUntil = performance.now() + 120`n      if (pointer !== null) { releasePointer(); send(ev.cancel) }`n      if (!runMomentum || !pt || Math.abs(vel0) < 0.12) return`n      if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return`n      let vel = Math.max(-3.5, Math.min(3.5, vel0))`n      let prevT = performance.now()`n      const tickMomentum = (now) => {`n        touchMomentumRaf = 0`n        if (tornDown || ui.dead || touchScrollId !== null) return`n        const dt = Math.min(32, Math.max(4, now - prevT))`n        prevT = now`n        const sy = clampI32(vel * dt * 16)`n        if (sy === 0 || Math.abs(vel) < 0.03) return`n        if (!dispatchScroll(pt, 0, sy)) return`n        vel *= Math.pow(0.92, dt / 16)`n        if (Math.abs(vel) >= 0.03) touchMomentumRaf = requestAnimationFrame(tickMomentum)`n      }`n      touchMomentumRaf = requestAnimationFrame(tickMomentum)`n    }`n    listen(surface, 'touchend', () => finishTouchScroll(true), { passive: true })`n    listen(surface, 'touchcancel', () => finishTouchScroll(false), { passive: true })`n    listen(surface, 'wheel', e => {" `
    'host.js touch scroll forwarding'
$hostJs = Patch-Text $hostJs "load('surface.wasm')" "load('surface.wasm?v=$assetVer')" 'host.js cache-bust surface.wasm'
$hostJs = Patch-Text $hostJs "from './render.js'" "from './render.js?v=$assetVer'" 'host.js cache-bust render.js'
$hostJs = Patch-Text $hostJs "from './window.js'" "from './window.js?v=$assetVer'" 'host.js cache-bust window.js'
$hostJs = Patch-Text $hostJs `
    "    if (frame.wakeup.kind === 'now') {" `
    "    if (type === ev.up || type === ev.key || type === ev.access) {`n      if (typeof ui.tabulaTouch === 'function') ui.tabulaTouch()`n    }`n    if (frame.wakeup.kind === 'now') {" `
    'host.js debounced autosave hook'
$hostJs = Patch-Text $hostJs `
    "    if (!showLabels) applyLabelsVis()`n    resize()" `
    "    if (!showLabels) applyLabelsVis()`n    tabulaInstall(ui, send, cleanups)`n    resize()" `
    'host.js restore before first paint'
[System.IO.File]::WriteAllText($hostPath, $hostJs, $utf8NoBom)

# Render web/index.html & web/sw.js with cache-bust hash
$indexHtml = [System.IO.File]::ReadAllText((Join-Path $webDir 'index.html')).Replace('{{HASH}}', $assetVer)
[System.IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $indexHtml, $utf8NoBom)
$swJs = (Read-TextLF (Join-Path $webDir 'sw.js')).Replace('__ASSET_VER__', $assetVer)
[System.IO.File]::WriteAllText((Join-Path $OutDir 'sw.js'), $swJs, $utf8NoBom)

Write-Host "Web build complete: $OutDir"
Write-Host "cache-bust: $assetVer"
Get-Item (Join-Path $OutDir 'surface.wasm') | Select-Object Name, Length
