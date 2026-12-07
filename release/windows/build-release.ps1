[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$PayloadDirectory,
    [Parameter(Mandatory)]
    [string]$PortableArchive,
    [Parameter(Mandatory)]
    [string]$OutputDirectory,
    [Parameter(Mandatory)]
    [string]$Version,
    [Parameter(Mandatory)]
    [string]$IsccPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PayloadDirectory = (Resolve-Path -LiteralPath $PayloadDirectory).Path
$PortableArchive = (Resolve-Path -LiteralPath $PortableArchive).Path
$IsccPath = (Resolve-Path -LiteralPath $IsccPath).Path
$baseScriptPath = Join-Path $PSScriptRoot 'NewzDeck.iss'
$scriptPath = Join-Path $env:TEMP ("NewzDeck-v{0}.iss" -f $Version)
$installerSource = Get-Content -LiteralPath $baseScriptPath -Raw
$retiredYencDelete = 'Type: files; Name: "{app}\NewzDeckYenc.exe"'
if (-not $installerSource.Contains($retiredYencDelete)) {
    $anchor = 'Type: files; Name: "{app}\NewzDeckCore.exe"'
    if (-not $installerSource.Contains($anchor)) {
        throw 'Installer retired-binary cleanup anchor is missing.'
    }
    $installerSource = $installerSource.Replace($anchor, $anchor + [Environment]::NewLine + $retiredYencDelete)
}
[System.IO.File]::WriteAllText($scriptPath, $installerSource, [System.Text.UTF8Encoding]::new($false))

if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Version '$Version' is invalid. Expected X.Y.Z."
}

$requiredFiles = @(
    'version.txt',
    'NewzDeck.exe',
    'NewzDeck.portable',
    'NewzDeck.ico',
    'NewzDeckService.exe',
    'NewzDeckTray.exe',
    'NewzDeckPicker.exe',
    'NewzDeckThumb.exe',
    'server.py',
    'flat_output.py',
    'sab_engine.py',
    'automation_engine.py',
    'portable_runtime.py',
    'spam_filter.py',
    'header_index.py',
    'yenc_decoder.py',
    'sabctools/__init__.py',
    'sabctools/sabctools.cp312-win_amd64.pyd',
    'static/index.html',
    'static/app.js',
    'static/styles.css',
    'LICENSE.txt',
    'THIRD_PARTY_NOTICES.txt',
    'licenses/GO-BSD-3-CLAUSE.txt',
    'licenses/SABCTOOLS-LICENSE.md',
    'SOURCE_MANIFEST.json'
)
foreach ($requiredFile in $requiredFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $PayloadDirectory $requiredFile) -PathType Leaf)) {
        throw "Release payload is missing required file '$requiredFile'."
    }
}

foreach ($retiredFile in @('NewzDeckBootstrap.exe', 'NewzDeckCore.exe', 'NewzDeckYenc.exe')) {
    if (Test-Path -LiteralPath (Join-Path $PayloadDirectory $retiredFile)) {
        throw "Retired legacy helper '$retiredFile' must not be present in a source-complete release payload."
    }
}

$payloadVersion = (Get-Content -LiteralPath (Join-Path $PayloadDirectory 'version.txt') -Raw).Trim()
if ($payloadVersion -cne $Version) {
    throw "Payload version '$payloadVersion' does not match requested version '$Version'."
}
if ((Get-Content -LiteralPath (Join-Path $PayloadDirectory 'NewzDeck.portable') -Raw).Trim() -cne 'NewzDeck Portable 1') {
    throw 'The Portable payload edition marker is invalid.'
}

$sourceManifest = Get-Content -LiteralPath (Join-Path $PayloadDirectory 'SOURCE_MANIFEST.json') -Raw | ConvertFrom-Json
if ($sourceManifest.version -cne $Version -or $sourceManifest.license -cne 'GPL-3.0-only') {
    throw 'SOURCE_MANIFEST.json version/license validation failed.'
}
if (@($sourceManifest.newzdeck_owned_binaries).Count -ne 5) {
    throw 'SOURCE_MANIFEST.json must map exactly five NewzDeck-owned Windows binaries.'
}
$sab = @($sourceManifest.vendored_python_packages | Where-Object { $_.name -ceq 'sabctools' })
if ($sab.Count -ne 1 -or [string]$sab[0].version -cne '9.6.3' -or [string]$sab[0].python_abi -cne 'cp312') {
    throw 'SOURCE_MANIFEST.json SABCTools provenance is missing or incorrect.'
}

$iconBytes = [System.IO.File]::ReadAllBytes((Join-Path $PayloadDirectory 'NewzDeck.ico'))
if ($iconBytes.Length -lt 6 -or $iconBytes[0] -ne 0 -or $iconBytes[1] -ne 0 -or $iconBytes[2] -ne 1 -or $iconBytes[3] -ne 0) {
    throw 'NewzDeck.ico is not a valid Windows icon file.'
}

if (Test-Path -LiteralPath $OutputDirectory) {
    if (@(Get-ChildItem -LiteralPath $OutputDirectory -Force).Count -ne 0) {
        throw "Output directory '$OutputDirectory' must be empty."
    }
}
else {
    New-Item -ItemType Directory -Path $OutputDirectory | Out-Null
}
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path

# Bundle the same pinned CPython distribution used by the desktop launcher.
# Setup must never elevate a runtime copied from a desktop user's profile.
$runtimeStage = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
try {
    $runtimeZip = Join-Path $runtimeStage.FullName 'python.zip'
    Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' -OutFile $runtimeZip
    if ((Get-FileHash -LiteralPath $runtimeZip).Hash -ne '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3') {
        throw 'Embedded CPython failed SHA-256 verification.'
    }
    $runtimeDirectory = Join-Path $runtimeStage.FullName 'runtime'
    Expand-Archive -LiteralPath $runtimeZip -DestinationPath $runtimeDirectory
    $compilerArguments = @(
        "/DAppVersion=$Version",
        "/DRuntimeDir=$runtimeDirectory",
        "/DPayloadDir=$PayloadDirectory",
        "/DOutputDir=$OutputDirectory",
        $scriptPath
    )

    & $IsccPath @compilerArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Inno Setup compilation failed with exit code $LASTEXITCODE."
    }
}
finally {
    $stagePath = $runtimeStage.FullName
    if ([IO.Path]::GetDirectoryName($stagePath) -eq [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') -and [IO.Path]::GetFileName($stagePath) -match '^[0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $stagePath -Recurse -Force
    }
}

$installerName = "NewzDeck_v${Version}_Setup.exe"
$portableName = "NewzDeck_v${Version}_Portable.zip"
$checksumName = "NewzDeck_v${Version}_SHA256.txt"
$installerPath = Join-Path $OutputDirectory $installerName
$portablePath = Join-Path $OutputDirectory $portableName
$checksumPath = Join-Path $OutputDirectory $checksumName

if (-not (Test-Path -LiteralPath $installerPath -PathType Leaf)) {
    throw "Inno Setup did not produce expected installer '$installerName'."
}

Copy-Item -LiteralPath $PortableArchive -Destination $portablePath -Force

$checksumLines = foreach ($artifact in @($installerPath, $portablePath)) {
    $hash = (Get-FileHash -LiteralPath $artifact -Algorithm SHA256).Hash.ToLowerInvariant()
    '{0}  {1}' -f $hash, (Split-Path -Leaf $artifact)
}
[System.IO.File]::WriteAllLines(
    $checksumPath,
    $checksumLines,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host "Built NewzDeck source-complete Windows release assets for v${Version}:"
Get-ChildItem -LiteralPath $OutputDirectory -File | ForEach-Object {
    Write-Host " - $($_.Name)"
}
