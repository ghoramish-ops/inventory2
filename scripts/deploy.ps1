# Horalo Clone - Local Deploy Script (Windows PowerShell 5.1 compatible)
$ErrorActionPreference = "Stop"

Write-Host "=== Horalo Clone Local Deploy ===" -ForegroundColor Cyan
& .\scripts\stop.ps1
& .\scripts\build.ps1
& .\scripts\start.ps1
& .\scripts\status.ps1
Write-Host "Local deployment sequence complete (no external deployment required)." -ForegroundColor Green
