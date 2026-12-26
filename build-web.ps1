param(
    [string]$BloodRoot = (Join-Path (Split-Path $PSScriptRoot -Parent) 'blood'),
    [string]$ViewFile = (Join-Path $PSScriptRoot 'view_web.blood'),
    [string]$OutDir = (Join-Path $PSScriptRoot 'docs'),
    [int]$Height = 580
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

$jsFiles = @('abi.js', 'trap.js', 'host.js', 'window.js', 'render.js', 'editor.js')
foreach ($f in $jsFiles) {
    Copy-Item -Force (Join-Path $BloodRoot "pkg\ui\web\js\$f") (Join-Path $OutDir $f)
}
Copy-Item -Force (Join-Path $stage 'surface.wasm') (Join-Path $OutDir 'surface.wasm')
Copy-Item -Force (Join-Path $stage 'pkg\ui\linux\shaders.wgsl.inc') (Join-Path $OutDir 'ui.wgsl')
Copy-Item -Force $ViewFile (Join-Path $OutDir 'view.txt')

$html = [System.IO.File]::ReadAllText((Join-Path $BloodRoot 'tools\ui-preview\index.html'))
$html = ($html -split "`n" | Where-Object { $_ -notmatch 'data-example' }) -join "`n"
$html = $html -replace 'data-height="134"', "data-height=`"$Height`""
$html = $html -replace 'width:min\(100%,488px\)', 'width:min(100%,760px)'
$html = $html -replace '<title>.*?</title>', '<title>ディベート対戦表作成ツール · Blood Wasm</title>'
[System.IO.File]::WriteAllText((Join-Path $OutDir 'index.html'), $html, (New-Object System.Text.UTF8Encoding($false)))

# Disable Jekyll on GitHub Pages so files serve verbatim
[System.IO.File]::WriteAllText((Join-Path $OutDir '.nojekyll'), "", (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Web build complete: $OutDir"
Get-Item (Join-Path $OutDir 'surface.wasm') | Select-Object Name, Length
