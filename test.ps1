param(
    [string]$BloodRoot = $(if ($env:BLOOD_REPO) { $env:BLOOD_REPO } else { Join-Path (Split-Path $PSScriptRoot -Parent) 'blood' })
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

Write-Host '=== 1/4: OKLCH palette & WCAG 2.1 AA/AAA contrast check ==='
Push-Location $PSScriptRoot
try {
    & node scripts/palette.mjs --check
    if ($LASTEXITCODE -ne 0) { throw "Palette contrast/drift check failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host '=== 2/4: Node unit tests (web/codec.test.mjs + web/wasm.test.mjs) ==='
Push-Location $PSScriptRoot
try {
    & node --test web/codec.test.mjs web/wasm.test.mjs
    if ($LASTEXITCODE -ne 0) { throw "Node unit tests failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host '=== 2/3: Blood native unit tests (core + PBT + model check + mutation gate) ==='
$stage = Join-Path (Join-Path $BloodRoot '.blood') 'ui-preview-win'
$previewDir = Join-Path (Join-Path $stage 'pkg') 'preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot 'package.blood') (Join-Path $previewDir 'package.blood')
Get-ChildItem -Path (Join-Path $PSScriptRoot 'blood') -Filter '*.blood' | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $previewDir $_.Name)
}

Push-Location $stage
try {
    & $bloodExe --db db test preview
    if ($LASTEXITCODE -ne 0) { throw "Blood unit tests failed (exit $LASTEXITCODE)" }

    Write-Host '=== 3/3: Blood VM fuzzing (fuzz: targets, 30 candidates) ==='
    & $bloodExe --db db test preview -k "fuzz:" --fuzz 30 --engine vm
    if ($LASTEXITCODE -ne 0) { throw "Blood fuzzing failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host 'All Tabula test suites passed!'
