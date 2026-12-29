param(
    [string]$BloodRoot = (Join-Path (Split-Path $PSScriptRoot -Parent) 'blood')
)

$ErrorActionPreference = 'Stop'
$env:Path = '$env:LOCALAPPDATA\Programs\Blood\bin;C:\Program Files\LLVM\bin;' + $env:Path
$env:BLOOD_STD_STORE = '0'

Write-Host '=== 1/2: Node unit tests (web/codec.test.mjs + web/wasm.test.mjs) ==='
Push-Location $PSScriptRoot
try {
    & node --test web/codec.test.mjs web/wasm.test.mjs
    if ($LASTEXITCODE -ne 0) { throw "Node unit tests failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host '=== 2/2: Blood native unit tests (blood/core_tests.blood) ==='
$stage = Join-Path $BloodRoot '.blood\ui-preview-win'
Copy-Item -Force (Join-Path $PSScriptRoot 'package.blood') (Join-Path $stage 'pkg\preview\package.blood')
Get-ChildItem -Path (Join-Path $PSScriptRoot 'blood') -Filter '*.blood' | ForEach-Object {
    Copy-Item -Force $_.FullName (Join-Path $stage "pkg\preview\$($_.Name)")
}

Push-Location $stage
try {
    & blood --db db test preview
    if ($LASTEXITCODE -ne 0) { throw "Blood unit tests failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host 'All Tabula test suites passed!'
