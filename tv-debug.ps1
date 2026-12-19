# Shows TV system info and opens a remote Web Inspector session for the app.
# Run:  powershell -ExecutionPolicy Bypass -File tv-debug.ps1     (Ctrl+C to stop)
param([string]$Device = 'tv')
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
ares-device.cmd --system-info --device $Device
ares-inspect.cmd --device $Device --app com.homebrew.rezkatv
