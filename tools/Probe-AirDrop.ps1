<#
.SYNOPSIS
Read-only inventory for an experimental Windows AirDrop port.
.DESCRIPTION
Does not install software, capture packets, change adapter modes, or test
transmission. Inventory is not proof of AWDL compatibility.
#>
[CmdletBinding()]
param([string]$OutputPath)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') {
    throw 'This diagnostic requires Windows.'
}

$issues = [System.Collections.Generic.List[string]]::new()
$adapters = @()
try {
    $adapters = @(Get-NetAdapter -Physical | ForEach-Object {
        [pscustomobject]@{
            name = $_.Name
            description = $_.InterfaceDescription
            status = [string]$_.Status
            medium = [string]$_.NdisPhysicalMedium
            driverProvider = $_.DriverProvider
            driverVersion = $_.DriverVersion
            driverDate = [string]$_.DriverDate
        }
    })
} catch {
    $issues.Add('Adapter inventory failed: ' + $_.Exception.Message + ' Try running PowerShell as Administrator.')
}

$inventorySucceeded = $issues.Count -eq 0
$services = @{}
foreach ($serviceName in @('WlanSvc', 'npcap')) {
    $service = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    $services[$serviceName] = if ($null -eq $service) {
        if ($inventorySucceeded) { 'Not found' } else { 'Unknown: inventory access failed' }
    } else { [string]$service.Status }
}

$nativeCapabilities = [pscustomobject]@{
    querySucceeded = $false
    interfaces = @()
    rawOutput = ''
}
try {
    $nativeOutput = @(& "$env:SystemRoot\System32\netsh.exe" wlan show wirelesscapabilities 2>&1)
    $nativeExitCode = $LASTEXITCODE
    $nativeCapabilities.rawOutput = ($nativeOutput | ForEach-Object { [string]$_ }) -join "`n"
    # netsh output is localized. Always retain the raw text. Interpret only
    # recognized English labels; no match must remain unknown, not unsupported.
    $sections = @()
    $currentSection = $null
    foreach ($line in $nativeOutput) {
        $text = [string]$line
        if ($text -match '^\s*Interface name\s*:\s*(.+?)\s*$') {
            $currentSection = [pscustomobject]@{
                name = $Matches[1]
                networkMonitorMode = 'Unknown'
                ibss = 'Unknown'
                promiscuousMode = 'Unknown'
                actionFrame = 'Unknown'
            }
            $sections += $currentSection
        } elseif ($null -ne $currentSection -and $text -match '^\s*(Network monitor mode|IBSS|Promiscuous Mode|Action Frame)\s*:\s*(.+?)\s*$') {
            $property = switch ($Matches[1]) {
                'Network monitor mode' { 'networkMonitorMode' }
                'IBSS' { 'ibss' }
                'Promiscuous Mode' { 'promiscuousMode' }
                'Action Frame' { 'actionFrame' }
            }
            $currentSection.$property = $Matches[2]
        }
    }
    $nativeCapabilities.querySucceeded = $nativeExitCode -eq 0 -and $nativeCapabilities.rawOutput.Length -gt 0
    $nativeCapabilities.interfaces = @($sections)
    if (-not $nativeCapabilities.querySucceeded) {
        $issues.Add('Windows wireless capability query failed; consult nativeCapabilities.rawOutput.')
    } elseif ($sections.Count -eq 0) {
        $issues.Add('No English interface labels recognized. Review localized nativeCapabilities.rawOutput; capabilities remain unknown.')
    }
    foreach ($section in $sections) {
        if ($section.networkMonitorMode -eq 'Not supported') {
            $issues.Add($section.name + ': Windows reports network monitor mode unsupported. The existing OWL radio design cannot run on this driver as-is.')
        }
    }
} catch {
    $issues.Add('Windows wireless capability query failed: ' + $_.Exception.Message)
}

$captureDirectory = Join-Path $env:SystemRoot 'System32\Npcap'
$captureDll = Test-Path -LiteralPath (Join-Path $captureDirectory 'wpcap.dll')
$captureHelper = Test-Path -LiteralPath (Join-Path $captureDirectory 'WlanHelper.exe')
if (-not $captureDll) {
    $issues.Add('Npcap DLL not found in its standard native installation directory. Installing Npcap would not establish AWDL transmission support.')
}
$issues.Add('No verified Windows AWDL radio backend is implemented in this project.')
$issues.Add('Raw frame transmission, ACK handling, channel control, and iPhone interoperability require separate on-air validation.')

$report = [pscustomobject]@{
    schemaVersion = 1
    collectedAtUtc = [DateTime]::UtcNow.ToString('o')
    adapters = $adapters
    services = $services
    nativeCapabilities = $nativeCapabilities
    npcap = [pscustomobject]@{
        nativeDllFound = $captureDll
        wlanHelperFound = $captureHelper
        rawCaptureSupport = 'Not tested'
        rawTransmissionSupport = 'Not tested; inventory cannot establish support'
    }
    awdl = [pscustomobject]@{
        ready = $false
        status = 'Unimplemented'
        iPhoneTransferTest = 'Not performed'
    }
    issues = @($issues.ToArray())
}

$json = $report | ConvertTo-Json -Depth 6
if ($OutputPath) {
    # Caller chooses the output location; do not create unrelated directories.
    $json | Set-Content -LiteralPath $OutputPath -Encoding UTF8
}
$json
