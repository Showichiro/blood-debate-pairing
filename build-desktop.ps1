param(
    [string]$BloodRoot = $(if ($env:BLOOD_REPO) { $env:BLOOD_REPO } else { Join-Path (Split-Path $PSScriptRoot -Parent) 'blood' }),
    [string]$OutDir = (Join-Path $PSScriptRoot 'dist')
)

$ErrorActionPreference = 'Stop'
$bloodBin = if ($env:BLOOD_EXE) { Split-Path $env:BLOOD_EXE -Parent } elseif ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Programs\Blood\bin' } else { $null }
$extraBins = @()
if ($bloodBin -and (Test-Path $bloodBin)) { $extraBins += $bloodBin }
if (Test-Path 'C:\Program Files\LLVM\bin') { $extraBins += 'C:\Program Files\LLVM\bin' }
if ($extraBins.Count -gt 0) { $env:Path = ($extraBins -join [System.IO.Path]::PathSeparator) + [System.IO.Path]::PathSeparator + $env:Path }
$env:BLOOD_STD_STORE = '0'

$stage = Join-Path $BloodRoot '.blood\tabula-desktop-win'
$pkgDir = Join-Path $stage 'pkg\tabula_desktop'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

New-Item -ItemType Directory -Force -Path $pkgDir | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Reuse staged std & pkg/ui libraries if present
if (-not (Test-Path (Join-Path $stage 'pkg\ui\ui.blood'))) {
    $libs = @('std', 'pkg\verify', 'pkg\abi', 'pkg\color', 'pkg\gpu', 'pkg\motion', 'pkg\xml', 'pkg\ui')
    foreach ($lib in $libs) {
        $src = Join-Path $BloodRoot $lib
        $dst = Join-Path $stage $lib
        New-Item -ItemType Directory -Force -Path $dst | Out-Null
        & robocopy $src $dst /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $lib" }
    }
    $workspace = 'Workspace { members: ["std", "pkg/verify", "pkg/abi", "pkg/color", "pkg/gpu", "pkg/motion", "pkg/xml", "pkg/ui", "pkg/ui/tokens", "pkg/ui/authority", "pkg/ui/doc", "pkg/ui/handoff", "pkg/ui/render_plan", "pkg/ui/app", "pkg/tabula_desktop"] }' + "`n"
    [System.IO.File]::WriteAllText((Join-Path $stage 'workspace.blood'), $workspace, $utf8NoBom)
}

# Stage shared blood/*.blood (excluding Web adapter & tests) + desktop/*.blood
Get-ChildItem -Path $pkgDir -Filter '*.blood' -ErrorAction SilentlyContinue | Remove-Item -Force
Copy-Item -Force (Join-Path $PSScriptRoot 'desktop\package.blood') (Join-Path $pkgDir 'package.blood')

$exclude = @('frame.blood', 'host_web.blood')
Get-ChildItem -Path (Join-Path $PSScriptRoot 'blood') -Filter '*.blood' | Where-Object {
    ($exclude -notcontains $_.Name) -and ($_.Name -notlike '*_tests.blood')
} | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $pkgDir $_.Name)
}
Get-ChildItem -Path (Join-Path $PSScriptRoot 'desktop') -Filter '*.blood' | Where-Object {
    $_.Name -ne 'package.blood'
} | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $pkgDir $_.Name)
}

$exeOut = Join-Path $OutDir 'tabula.exe'
Push-Location $stage
try {
    & blood --db db build preview.main --target windows-x64 -o $exeOut
    if ($LASTEXITCODE -ne 0) { throw "blood build windows-x64 failed" }
} finally {
    Pop-Location
}

Write-Host "Desktop build complete: $exeOut"
Get-Item $exeOut | Select-Object Name, Length
