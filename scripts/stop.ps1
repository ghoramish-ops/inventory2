# Horalo Clone - Stop Script (Windows PowerShell 5.1 compatible)
$ErrorActionPreference = "Stop"

$pidFile = Join-Path "logs" "server.pid"
if (-not (Test-Path $pidFile)) {
    Write-Host "No server PID file found." -ForegroundColor Yellow
    exit 0
}

$serverPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
if ($serverPid -gt 0) {
    $proc = Get-Process -Id $serverPid -ErrorAction SilentlyContinue
    if ($proc) {
        Stop-Process -Id $serverPid -Force
        Write-Host "Stopped server process (PID $serverPid)." -ForegroundColor Green
    } else {
        Write-Host "Process $serverPid is not running."
    }
}
Remove-Item $pidFile -ErrorAction SilentlyContinue
