$ErrorActionPreference = 'Stop'
$relayRoot = Split-Path -Parent $PSScriptRoot
$relayCompiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$relayMetadata = 'C:/Program Files (x86)/Windows Kits/10/UnionMetadata/10.0.26100.0/Windows.winmd'
$relayFramework = Split-Path -Parent $relayCompiler
Push-Location -LiteralPath $relayRoot
try {
    $relayArguments = @('/nologo', '/target:exe', '/platform:x64', '/out:assets\RelayShare.exe', ('/reference:"' + $relayMetadata + '"'), ('/reference:"' + $relayFramework + '\System.Runtime.WindowsRuntime.dll"'), ('/reference:"' + $relayFramework + '\System.Runtime.dll"'), ('/reference:"' + $relayFramework + '\System.Runtime.InteropServices.WindowsRuntime.dll"'), '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.Runtime.Serialization.dll', 'desktop\windows-share\Program.cs')
    New-Item -ItemType Directory -Force -Path release | Out-Null
    Set-Content -LiteralPath release/windows-share.rsp -Value $relayArguments -Encoding UTF8
    & $relayCompiler '@release/windows-share.rsp'
} finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'Windows share helper compilation failed.' }
Write-Output 'Built the Windows share helper.'
