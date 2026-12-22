$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$package = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
$source = Join-Path $projectRoot 'release\win-unpacked'
if (!(Test-Path -LiteralPath (Join-Path $source 'riilay.exe'))) { throw 'Run npm run package:dir before installing riilay.' }
$installRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\Relay'
$destination = Join-Path $installRoot $package.version
# A versioned directory keeps the previous build available for recovery.
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $destination -Recurse -Force
$executable = Join-Path $destination 'riilay.exe'
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
$shell = New-Object -ComObject WScript.Shell
$shortcutPaths = @((Join-Path $desktop 'riilay.lnk'), (Join-Path $startMenu 'riilay.lnk'), (Join-Path $projectRoot 'release\Relay-0.1.0-Windows.exe - Shortcut.lnk'))
foreach ($shortcutDirectory in @($desktop,$startMenu)) {
  $oldShortcut = Join-Path $shortcutDirectory 'Relay.lnk'
  $newShortcut = Join-Path $shortcutDirectory 'riilay.lnk'
  if (Test-Path -LiteralPath $oldShortcut) { Move-Item -LiteralPath $oldShortcut -Destination $newShortcut -Force }
}
$pinned = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if (Test-Path -LiteralPath $pinned) {
  Get-ChildItem -LiteralPath $pinned -Filter '*.lnk' | ForEach-Object {
    $link = $shell.CreateShortcut($_.FullName)
    if ($link.TargetPath.StartsWith($installRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { $shortcutPaths += $_.FullName }
  }
}
foreach ($shortcutPath in $shortcutPaths) {
  $link = $shell.CreateShortcut($shortcutPath)
  $link.TargetPath = $executable
  $link.Arguments = ''
  $link.WorkingDirectory = $destination
  $link.IconLocation = "$executable,0"
  $link.Description = "riilay $($package.version)"
  $link.Save()
}
Write-Output "Installed riilay $($package.version): $executable"
Write-Output 'Desktop and Start menu shortcuts now launch the installed app directly. Saved account data stays in the existing Relay profile.'
