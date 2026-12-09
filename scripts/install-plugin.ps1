$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$TargetDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\agy-free-search"

if (-not (Test-Path (Join-Path $RepoRoot "dist\picker.html")) -or -not (Test-Path (Join-Path $RepoRoot "dist\settings.html")) -or -not (Test-Path (Join-Path $RepoRoot "dist\sidecar-picker.html"))) {
  Write-Host "Building MCP App UI bundles..."
  Push-Location $RepoRoot
  try {
    npm run build:ui
  } finally {
    Pop-Location
  }
}

Write-Host "Installing agy-free-search plugin to $TargetDir ..."
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

$Items = @("plugin.json", "mcp_config.json", "package.json", "LICENSE", "README.md", "assets", "rules", "skills", "sidecars", "bin", "src", "lib", "dist")
foreach ($item in $Items) {
  $srcPath = Join-Path $RepoRoot $item
  $dstPath = Join-Path $TargetDir $item
  if (Test-Path $srcPath) {
    if ((Get-Item $srcPath).PSIsContainer) {
      New-Item -ItemType Directory -Force -Path $dstPath | Out-Null
      Copy-Item -Recurse -Force (Join-Path $srcPath "*") $dstPath
    } else {
      Copy-Item -Force $srcPath $dstPath
    }
  }
}

Write-Host "Installed! Antigravity will auto-discover agy-free-search (open Customizations -> Plugins or '+' in the side pane)."
