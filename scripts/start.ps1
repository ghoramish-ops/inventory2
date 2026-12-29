# Horalo Clone - Start Script (Windows PowerShell 5.1 compatible)
$ErrorActionPreference = "Stop"

$logDir = "logs"
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
$pidFile = Join-Path $logDir "server.pid"

if (Test-Path $pidFile) {
    $existingPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
    if ($existingPid -gt 0 -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
        Write-Host "Server already running with PID $existingPid." -ForegroundColor Yellow
        exit 0
    }
}

$outLog = Join-Path $logDir "server.out.log"
$errLog = Join-Path $logDir "server.err.log"
$proc = Start-Process -FilePath "node" -ArgumentList "server.js" -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru -WindowStyle Hidden
Set-Content -Path $pidFile -Value $proc.Id

Start-Sleep -Seconds 2
try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/health" -TimeoutSec 5
    Write-Host "Server started (PID $($proc.Id)) at http://127.0.0.1:3000" -ForegroundColor Green
    Write-Host "Health: $($res | ConvertTo-Json -Compress)"
} catch {
    Write-Host "Server process launched (PID $($proc.Id)), check logs/server.err.log if not responding." -ForegroundColor Yellow
}
