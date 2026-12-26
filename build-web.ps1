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
    Copy-Item -Force (Join-Path $BloodRoot 'tools\ui-preview\frame.blood') (Join-Path $stage 'pkg\preview\frame.blood')
    Copy-Item -Force (Join-Path $BloodRoot 'tools\ui-preview\package.blood') (Join-Path $stage 'pkg\preview\package.blood')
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

[System.IO.File]::WriteAllText($hostPath, $hostJs, $utf8NoBom)

$html = @"
<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Tabula — ディベート対戦表</title>
<style>
  * { box-sizing:border-box }
  :root { color-scheme:dark; font:15px/1.5 system-ui,-apple-system,sans-serif; color:#F1F5F9; background:#0B1120 }
  body { margin:0; padding:16px; min-height:100svh; display:grid; grid-template-columns:minmax(0,1fr); align-content:start }
  main { width:min(100%,860px); min-width:0; justify-self:center }
  #surface { position:relative; isolation:isolate; width:100%; height:min(calc(100svh - 32px), 780px); height:min(calc(100dvh - 32px), 780px); min-height:540px; overflow:hidden; border-radius:12px; outline:1px solid #334155; background:#0F172A; box-shadow:0 10px 30px #02061799; user-select:none; -webkit-user-select:none; touch-action:none; overscroll-behavior:contain; cursor:pointer }
  canvas,#access,#access-overlay,:is(#access,#access-overlay) button { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
  #back { z-index:1 }
  #labels { z-index:2 }
  #access { z-index:3 }
  #overlay { z-index:4 }
  #overlay-labels { z-index:5 }
  #access-overlay { z-index:6 }
  :is(#access,#access-overlay) input { position:absolute; top:0; left:0; pointer-events:auto; user-select:text; touch-action:auto; background:transparent; border:0; padding:0 10px; font:13px system-ui; color:#F1F5F9; caret-color:#818CF8; border-radius:6px; min-width:0; box-sizing:border-box; outline:none }
  :is(#access,#access-overlay):not(.blood-focus) input:focus-visible, :is(#access,#access-overlay).no-shapes input:focus-visible { outline:1.5px solid #818CF8; outline-offset:2px }
  @media (forced-colors:active) { :is(#access,#access-overlay) input:focus { outline:2px solid Highlight } }
  :is(#access,#access-overlay) button { background:none; padding:0; border:none; border-radius:6px; color:transparent }
  :is(#access,#access-overlay) button:focus-visible { outline:1.5px solid #818CF8; outline-offset:-5px; border-radius:12px }
  @media (forced-colors:none) { :is(#access,#access-overlay).blood-focus:not(.no-shapes) button:focus-visible { outline:none } }
  :is(#access,#access-overlay).pointer-focus :is(input,button):focus { outline:none }
  #error { margin:12px 0 0; color:#FCA5A5; font-size:13px; overflow-wrap:anywhere }
  @media(max-width:480px) {
    html, body { height:100svh; height:100dvh; overflow:hidden; overscroll-behavior:none }
    body { padding:8px; min-height:0 }
    #surface { height:calc(100svh - 16px); height:calc(100dvh - 16px); min-height:420px; border-radius:10px }
  }
</style>
<main>
  <div id="surface" data-height="auto" role="group" aria-label="Tabula — ディベート対戦表">
    <canvas id="back" aria-hidden="true"></canvas>
    <canvas id="labels" aria-hidden="true"></canvas>
    <div id="access"></div>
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
Get-Item (Join-Path $OutDir 'surface.wasm') | Select-Object Name, Length
