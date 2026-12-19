# Builds the package and installs it on the TV.
# Run:  powershell -ExecutionPolicy Bypass -File install-to-tv.ps1
# First run asks for the Passphrase shown in the Developer Mode app on the TV.
# First run also needs the TV IP (shown in the Developer Mode app):  install-to-tv.ps1 -Ip 192.168.0.100
param([string]$Ip = '', [string]$Device = 'tv')

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
Set-Location $PSScriptRoot
$appId = 'com.homebrew.rezkatv'

if (-not (Get-Command ares-install.cmd -ErrorAction SilentlyContinue)) {
    Write-Host 'webOS CLI not found. Install it:  npm install -g @webos-tools/cli' -ForegroundColor Red
    exit 1
}

$devices = ares-setup-device.cmd --list
if (-not ($devices -match "^$Device\b")) {
    if (-not $Ip) { Write-Host 'TV not set up yet. Run again with the TV IP:  install-to-tv.ps1 -Ip <IP>' -ForegroundColor Red; exit 1 }
    Write-Host "== Adding device $Device ($Ip)" -ForegroundColor Cyan
    ares-setup-device.cmd --add $Device --info "host=$Ip" --info 'port=9922' --info 'username=prisoner' --info 'default=true'
}

$key = Join-Path $env:USERPROFILE ".ssh\${Device}_webos"
if (-not (Test-Path $key)) {
    Write-Host '== Getting the key from the TV. Type the Passphrase from the Developer Mode app:' -ForegroundColor Cyan
    ares-novacom.cmd --device $Device --getkey
    if ($LASTEXITCODE -ne 0) { Write-Host 'Could not get the key.' -ForegroundColor Red; exit 1 }
}

Write-Host '== Packaging' -ForegroundColor Cyan
ares-package.cmd --no-minify app service -o dist
if ($LASTEXITCODE -ne 0) { exit 1 }
$ipk = Get-ChildItem dist -Filter "${appId}_*.ipk" | Sort-Object LastWriteTime | Select-Object -Last 1

Write-Host "== Installing $($ipk.Name)" -ForegroundColor Cyan
ares-install.cmd --device $Device $ipk.FullName
if ($LASTEXITCODE -ne 0) { Write-Host 'Install failed.' -ForegroundColor Red; exit 1 }

Write-Host '== Launching' -ForegroundColor Cyan
ares-launch.cmd --device $Device $appId
Write-Host 'DONE' -ForegroundColor Green
