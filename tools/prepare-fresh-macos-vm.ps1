# Creates files for a NEW VM only. Does not launch VMware or access an existing VM.
[CmdletBinding()]
param(
    [string]$Destination = (Join-Path $env:USERPROFILE 'VMs\Virtual Mac')
)

$ErrorActionPreference = 'Stop'
$targetRoot = [System.IO.Path]::GetFullPath($Destination)
if ($targetRoot -match '(?i)(^|[\\/])OneDrive(?: - [^\\/]+)?([\\/]|$)') {
    throw 'Choose a local destination outside OneDrive. Nothing was changed.'
}
foreach ($syncVariable in @('OneDrive', 'OneDriveConsumer', 'OneDriveCommercial')) {
    $syncValue = [Environment]::GetEnvironmentVariable($syncVariable)
    if ([string]::IsNullOrWhiteSpace($syncValue)) { continue }
    $syncRoot = [System.IO.Path]::GetFullPath($syncValue).TrimEnd([char[]]'\/')
    if ($targetRoot -ieq $syncRoot -or $targetRoot.StartsWith($syncRoot + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'Choose a local destination outside OneDrive. Nothing was changed.'
    }
}
if (Test-Path -LiteralPath $targetRoot) {
    throw "Destination already exists. Choose a NEW empty destination; nothing was changed: $targetRoot"
}

$releaseUrl = 'https://github.com/DrDonk/OC4VM/releases/download/3.0.1/oc4vm-3.0.1.zip'
$expectedHash = '143b947e6d538a8b635a9c919e611705b03356964a7cfcbbe96e923e54dc1dbb'
New-Item -ItemType Directory -Path $targetRoot | Out-Null
$zipPath = Join-Path $targetRoot 'oc4vm-3.0.1.zip'
$packagePath = Join-Path $targetRoot 'Package'
$newVmPath = Join-Path $targetRoot 'VM'

Write-Host 'Downloading OC4VM 3.0.1 from its upstream release (approximately 265 MB)...'
Invoke-WebRequest -Uri $releaseUrl -OutFile $zipPath
$actualHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
if ($actualHash -ine $expectedHash) {
    throw "Download hash mismatch. Package will not be extracted or run. Download remains at $zipPath"
}
Expand-Archive -LiteralPath $zipPath -DestinationPath $packagePath

$templates = @(Get-ChildItem -LiteralPath $packagePath -Recurse -File -Filter 'macos.vmx' |
    Where-Object { $_.FullName -match '[\\/]vmware[\\/]intel[\\/]macos\.vmx$' })
if ($templates.Count -ne 1) { throw 'Expected exactly one Intel template in the release; stop and inspect the package.' }
$templatePath = $templates[0].Directory.FullName
New-Item -ItemType Directory -Path $newVmPath | Out-Null
Get-ChildItem -LiteralPath $templatePath -Force | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $newVmPath -Recurse
}

$newVmx = Join-Path $newVmPath 'macos.vmx'
$newText = [System.IO.File]::ReadAllText($newVmx)
$settings = [ordered]@{
    'displayName' = 'Virtual Mac'
    'memsize' = '12288'
    'numvcpus' = '4'
    'cpuid.coresPerSocket' = '2'
    'ethernet0.connectionType' = 'nat'
}
foreach ($entry in $settings.GetEnumerator()) {
    $pattern = '(?m)^\s*' + [regex]::Escape($entry.Key) + '\s*=.*$'
    $line = $entry.Key + ' = "' + $entry.Value + '"'
    if ([regex]::Matches($newText, $pattern).Count -gt 1) { throw "Duplicate setting: $($entry.Key)" }
    if ([regex]::IsMatch($newText, $pattern)) {
        $newText = [regex]::Replace($newText, $pattern, $line)
    } else {
        $newText = $newText.TrimEnd() + "`r`n" + $line + "`r`n"
    }
}
[System.IO.File]::WriteAllText($newVmx, $newText, [System.Text.UTF8Encoding]::new($false))
if ([System.IO.File]::ReadAllText($newVmx) -cne $newText) { throw 'New VMX read-back verification failed.' }

$recoveryTools = @(Get-ChildItem -LiteralPath $packagePath -Recurse -File -Filter 'recoveryOS.exe' |
    Where-Object { $_.FullName -match '[\\/]tools[\\/]windows[\\/]recoveryOS\.exe$' })
if ($recoveryTools.Count -ne 1) { throw 'Expected exactly one Windows recoveryOS tool; stop and inspect the package.' }
$windowsTools = $recoveryTools[0].Directory.FullName

$manifest = [ordered]@{
    VMX = $newVmx
    VMDirectory = $newVmPath
    WindowsTools = $windowsTools
    PackageSHA256 = $actualHash.ToLowerInvariant()
    Release = '3.0.1'
    RAM_MB = 12288
    CPUs = 4
    Network = 'NAT'
    ExistingVMUsed = $false
    GuestInstalled = $false
    NativeAppleSignInVerified = $false
}
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $targetRoot 'fresh-vm-manifest.json') -Encoding utf8

Write-Host "New VM files: $newVmPath"
Write-Host "Recovery/identity tools: $windowsTools"
Write-Host 'Next: follow docs/fresh-macos-icloud-guide.md. No VMware process has been started.'
