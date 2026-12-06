$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root 'manifest.json'
$manifest = Get-Content -Raw -Encoding utf8 -LiteralPath $manifestPath | ConvertFrom-Json
$version = $manifest.version
$dist = Join-Path $root 'dist'
$zipPath = Join-Path $dist "lumaswitch-$version.zip"
$tempZip = "$zipPath.tmp"
$shaPath = "$zipPath.sha256"

$files = @(
  'manifest.json',
  'background.js',
  'shared.js',
  'updates.js',
  'update-ui.js',
  'content.js',
  'content.css',
  'popup.html',
  'popup.css',
  'popup.js',
  'options.html',
  'options.css',
  'options.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png'
)

foreach ($relative in $files) {
  $fullPath = Join-Path $root $relative
  if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    throw "Missing release file: $relative"
  }
  if ((Get-Item -LiteralPath $fullPath).Length -eq 0) {
    throw "Empty release file: $relative"
  }
}

New-Item -ItemType Directory -Force -Path $dist | Out-Null
if (Test-Path -LiteralPath $tempZip) {
  Remove-Item -LiteralPath $tempZip -Force
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$stream = [System.IO.File]::Open($tempZip, [System.IO.FileMode]::CreateNew)
$archive = New-Object System.IO.Compression.ZipArchive(
  $stream,
  [System.IO.Compression.ZipArchiveMode]::Create
)

try {
  foreach ($relative in $files) {
    $fullPath = Join-Path $root $relative
    $entryName = $relative -replace '\\', '/'
    $entry = $archive.CreateEntry(
      $entryName,
      [System.IO.Compression.CompressionLevel]::Optimal
    )
    $entryStream = $entry.Open()
    $fileStream = [System.IO.File]::OpenRead($fullPath)
    try {
      $fileStream.CopyTo($entryStream)
    } finally {
      $fileStream.Dispose()
      $entryStream.Dispose()
    }
  }
} finally {
  $archive.Dispose()
  $stream.Dispose()
}

Move-Item -LiteralPath $tempZip -Destination $zipPath -Force

$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLowerInvariant()
"$hash  $(Split-Path -Leaf $zipPath)" |
  Set-Content -LiteralPath $shaPath -Encoding ascii

$size = (Get-Item -LiteralPath $zipPath).Length
Write-Host "Created: $zipPath"
Write-Host "Size:    $size bytes"
Write-Host "SHA256:  $hash"
