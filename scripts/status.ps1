# Horalo Clone - Status Script (Windows PowerShell 5.1 compatible)
$pidFile = Join-Path "logs" "server.pid"
if (Test-Path $pidFile) {
    $serverPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
    $proc = if ($serverPid -gt 0) { Get-Process -Id $serverPid -ErrorAction SilentlyContinue } else { $null }
    if ($proc) {
        Write-Host "Process: RUNNING (PID $serverPid)" -ForegroundColor Green
    } else {
        Write-Host "Process: STOPPED (stale PID file)" -ForegroundColor Yellow
    }
} else {
    Write-Host "Process: STOPPED" -ForegroundColor Yellow
}

try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/health" -TimeoutSec 3
    Write-Host "HTTP Health: OK ($($res | ConvertTo-Json -Compress))" -ForegroundColor Green
} catch {
    Write-Host "HTTP Health: UNREACHABLE" -ForegroundColor Red
}
