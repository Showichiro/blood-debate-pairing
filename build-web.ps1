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
# 1. Cap canvas backing-store DPR at 2 (keeps 720px tall surface <= 1440px, avoiding iOS 2048px tile limits & halving GPU RAM).
# 2. Forward vertical touch drags inside #surface to EV.scroll so Blood's v.scroll scrolls natively on touchscreens.
$hostPath = Join-Path $OutDir 'host.js'
$hostJs = [System.IO.File]::ReadAllText($hostPath)
$hostJs = Patch-Text $hostJs `
    "    const nextS = Math.min(rawDpr || 1, 3)" `
    "    const nextS = Math.min(rawDpr || 1, 2)" `
    'host.js DPR cap'

$hostJs = Patch-Text $hostJs `
    "    listen(surface, 'wheel', e => {" `
    "    let touchScrollId = null, touchLastY = 0, touchDragging = false`n    listen(surface, 'touchstart', e => {`n      if (e.touches.length !== 1 || isInputElement(e.target)) { touchScrollId = null; touchDragging = false; return }`n      const t = e.touches[0]`n      touchScrollId = t.identifier`n      touchLastY = t.clientY`n      touchDragging = false`n    }, { passive: true })`n    listen(surface, 'touchmove', e => {`n      if (touchScrollId === null || tornDown || ui.dead) return`n      const t = [...e.touches].find(x => x.identifier === touchScrollId)`n      if (!t) return`n      const dy = t.clientY - touchLastY`n      if (!touchDragging && Math.abs(dy) < 4) return`n      const sy = clampI32(dy * 16)`n      if (sy === 0) return`n      const pt = readPoint(t)`n      if (dispatchScroll(pt, 0, sy)) {`n        touchDragging = true`n        touchLastY = t.clientY`n        e.preventDefault()`n      } else {`n        touchLastY = t.clientY`n      }`n    }, { passive: false })`n    const clearTouchScroll = () => { touchScrollId = null; touchDragging = false }`n    listen(surface, 'touchend', clearTouchScroll, { passive: true })`n    listen(surface, 'touchcancel', clearTouchScroll, { passive: true })`n    listen(surface, 'wheel', e => {" `
    'host.js touch scroll forwarding'

[System.IO.File]::WriteAllText($hostPath, $hostJs, $utf8NoBom)

Copy-Item -Force (Join-Path $stage 'surface.wasm') (Join-Path $OutDir 'surface.wasm')
Copy-Item -Force (Join-Path $stage 'pkg\ui\linux\shaders.wgsl.inc') (Join-Path $OutDir 'ui.wgsl')

$html = @"
<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>ディベート対戦表作成ツール</title>
<style>
  * { box-sizing:border-box }
  :root { color-scheme:dark; font:15px/1.5 system-ui,-apple-system,sans-serif; color:#edeef0; background:#101012 }
  body { margin:0; padding:16px; min-height:100svh; display:grid; grid-template-columns:minmax(0,1fr); align-content:start }
  main { width:min(100%,860px); min-width:0; justify-self:center }
  #surface { position:relative; isolation:isolate; width:100%; height:min(calc(100svh - 32px), 780px); min-height:540px; overflow:hidden; border-radius:12px; outline:1px solid #ffffff14; background:#111113; box-shadow:0 6px 24px #0004; user-select:none; touch-action:pan-y; cursor:pointer }
  canvas,#access,#access-overlay,:is(#access,#access-overlay) button { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
  #back { z-index:1 }
  #labels { z-index:2 }
  #access { z-index:3 }
  #overlay { z-index:4 }
  #overlay-labels { z-index:5 }
  #access-overlay { z-index:6 }
  :is(#access,#access-overlay) input { position:absolute; top:0; left:0; pointer-events:auto; user-select:text; touch-action:auto; background:transparent; border:0; padding:0 10px; font:13px system-ui; color:#efeff1; caret-color:#b9d5ff; border-radius:6px; min-width:0; box-sizing:border-box; outline:none }
  :is(#access,#access-overlay):not(.blood-focus) input:focus-visible, :is(#access,#access-overlay).no-shapes input:focus-visible { outline:1.5px solid #dee2e7; outline-offset:2px }
  @media (forced-colors:active) { :is(#access,#access-overlay) input:focus { outline:2px solid Highlight } }
  :is(#access,#access-overlay) button { background:none; padding:0; border:none; border-radius:6px; color:transparent }
  :is(#access,#access-overlay) button:focus-visible { outline:1.5px solid #dee2e7; outline-offset:-5px; border-radius:12px }
  @media (forced-colors:none) { :is(#access,#access-overlay).blood-focus:not(.no-shapes) button:focus-visible { outline:none } }
  :is(#access,#access-overlay).pointer-focus :is(input,button):focus { outline:none }
  #error { margin:12px 0 0; color:#ffb6b5; font-size:13px; overflow-wrap:anywhere }
  @media(max-width:480px) {
    body { padding:8px }
    #surface { height:calc(100svh - 16px); min-height:480px; border-radius:10px }
  }
</style>
<main>
  <div id="surface" data-height="auto" role="group" aria-label="ディベート対戦表作成ツール">
    <canvas id="back" aria-hidden="true"></canvas>
    <canvas id="labels" aria-hidden="true"></canvas>
    <div id="access"></div>
  </div>
  <p id="error" role="alert" hidden></p>
</main>
<script type="module" src="host.js"></script>
</html>
"@
[System.IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $html + "`n", $utf8NoBom)

# Disable Jekyll on GitHub Pages so files serve verbatim
[System.IO.File]::WriteAllText((Join-Path $OutDir '.nojekyll'), "", $utf8NoBom)

Write-Host "Web build complete: $OutDir"
Get-Item (Join-Path $OutDir 'surface.wasm') | Select-Object Name, Length
