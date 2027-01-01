param(
    [string]$BloodRoot = $(if ($env:BLOOD_REPO) {
        $env:BLOOD_REPO
    } elseif (Test-Path (Join-Path (Split-Path -Parent $PSScriptRoot) 'blood')) {
        Join-Path (Split-Path -Parent $PSScriptRoot) 'blood'
    } else {
        throw "Blood repo not found. Set BLOOD_REPO env var or pass -BloodRoot."
    }),
    [string]$OutDir = (Join-Path $PSScriptRoot 'dist')
)

$ErrorActionPreference = 'Stop'

$pathSep = [System.IO.Path]::PathSeparator
$localBloodExe = if ($env:LOCALAPPDATA) { Join-Path (Join-Path (Join-Path $env:LOCALAPPDATA 'Programs') 'Blood') 'bin\blood.exe' } else { '' }
$bloodExe = if ($env:BLOOD_EXE) {
    $env:BLOOD_EXE
} elseif ($localBloodExe -and (Test-Path $localBloodExe)) {
    $localBloodExe
} else {
    'blood'
}

if ($bloodExe -and (Test-Path $bloodExe)) {
    $dir = Split-Path -Parent (Resolve-Path $bloodExe).Path
    if ($dir) { $env:Path = $dir + $pathSep + $env:Path }
}
$env:BLOOD_STD_STORE = '0'

$stage = Join-Path (Join-Path $BloodRoot '.blood') 'tabula-mcp'
$pkgDir = Join-Path (Join-Path $stage 'pkg') 'tabula_mcp'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

New-Item -ItemType Directory -Force -Path $pkgDir | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Copy-DirMirror {
    param([string]$Src, [string]$Dst)
    if (Test-Path $Dst) { Remove-Item -Recurse -Force $Dst }
    $parent = Split-Path -Parent $Dst
    if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    Copy-Item -Recurse -Force $Src $Dst
}

# Stage std, pkg/jsonrpc, and pkg/mcp once
$mcpEntry = Join-Path (Join-Path (Join-Path $stage 'pkg') 'mcp') 'package.blood'
if (-not (Test-Path $mcpEntry)) {
    $libs = @(
        'std',
        (Join-Path 'pkg' 'jsonrpc'),
        (Join-Path 'pkg' 'mcp'),
        (Join-Path 'pkg' 'xml')
    )
    foreach ($lib in $libs) {
        Copy-DirMirror (Join-Path $BloodRoot $lib) (Join-Path $stage $lib)
    }
    $workspace = 'Workspace { members: ["std", "pkg/jsonrpc", "pkg/mcp", "pkg/mcp/stdio", "pkg/xml", "pkg/tabula_mcp"] }' + "`n"
    [System.IO.File]::WriteAllText((Join-Path $stage 'workspace.blood'), $workspace, $utf8NoBom)
}

# Stage shared pure blood/*.blood (zero UI deps) + mcp/*.blood
Get-ChildItem -Path $pkgDir -Filter '*.blood' -ErrorAction SilentlyContinue | Remove-Item -Force
Copy-Item -Force (Join-Path (Join-Path $PSScriptRoot 'mcp') 'package.blood') (Join-Path $pkgDir 'package.blood')
$pureFiles = @(
    'constants.blood',
    'model.blood',
    'history.blood',
    'constraints.blood',
    'optimizer.blood',
    'codec.blood',
    'export_svg.blood'
)
foreach ($f in $pureFiles) {
    Copy-Item -Force (Join-Path (Join-Path $PSScriptRoot 'blood') $f) (Join-Path $pkgDir $f)
}
Copy-Item -Force (Join-Path (Join-Path $PSScriptRoot 'mcp') 'main.blood') (Join-Path $pkgDir 'main.blood')

$exeName = if ($IsWindows -or $env:OS -eq 'Windows_NT') { 'tabula-mcp.exe' } else { 'tabula-mcp' }
$exeOut = Join-Path $OutDir $exeName

Push-Location $stage
try {
    & $bloodExe --db db build preview.main -o $exeOut
    if ($LASTEXITCODE -ne 0) { throw "blood build tabula-mcp failed" }
} finally {
    Pop-Location
}

Write-Host "MCP server build complete: $exeOut"
Get-Item $exeOut | Select-Object Name, Length
