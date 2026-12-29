# Horalo Clone - Build Script (Windows PowerShell 5.1 compatible)
$ErrorActionPreference = "Stop"

Write-Host "=== Horalo Clone Build ===" -ForegroundColor Cyan

# Check Node.js version (requires 22.5+)
$nodeVer = & node -v
if ($LASTEXITCODE -ne 0) { throw "Node.js not found in PATH." }
Write-Host "Detected Node.js: $nodeVer"

$parts = $nodeVer.TrimStart('v').Split('.')
$major = [int]$parts[0]
$minor = [int]$parts[1]
if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 5)) {
    throw "Node.js 22.5+ is required for node:sqlite. Found $nodeVer"
}

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example"
}

Write-Host "Installing npm dependencies..."
& npm.cmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm.cmd install failed." }

Write-Host "Running syntax checks..."
& node --check server.js
if ($LASTEXITCODE -ne 0) { throw "Syntax error in server.js" }
& node --check db/database.js
if ($LASTEXITCODE -ne 0) { throw "Syntax error in db/database.js" }
& node --check db/seed.js
if ($LASTEXITCODE -ne 0) { throw "Syntax error in db/seed.js" }

Write-Host "Initializing and seeding SQLite database..."
& node db/seed.js
if ($LASTEXITCODE -ne 0) { throw "Database seeding failed." }

Write-Host "Build completed successfully." -ForegroundColor Green
