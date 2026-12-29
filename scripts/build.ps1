# Horalo Clone - Build Script (Windows PowerShell 5.1 compatible)
$ErrorActionPreference = "Stop"

Write-Host "=== Horalo Clone Build ===" -ForegroundColor Cyan

# Check Node.js version (requires 22.13.0+)
$nodeVer = & node -v
if ($LASTEXITCODE -ne 0) { throw "Node.js not found in PATH." }
Write-Host "Detected Node.js: $nodeVer"

$parts = $nodeVer.TrimStart('v').Split('.')
$major = [int]$parts[0]
$minor = [int]$parts[1]
if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 13)) {
    throw "Node.js 22.13.0+ is required. Found $nodeVer"
}

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example"
}

Write-Host "Installing npm dependencies..."
& npm.cmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm.cmd install failed." }

Write-Host "Running complete JavaScript syntax checks..."
& npm.cmd run check
if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax checks failed." }

Write-Host "Running API integration tests..."
& npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "API integration tests failed." }

Write-Host "Installing Chromium for browser tests..."
& npx.cmd playwright install chromium
if ($LASTEXITCODE -ne 0) { throw "Playwright Chromium installation failed." }

Write-Host "Running browser end-to-end tests..."
& npm.cmd run test:e2e
if ($LASTEXITCODE -ne 0) { throw "Playwright end-to-end tests failed." }

Write-Host "Initializing and seeding SQLite database..."
& node db/seed.js
if ($LASTEXITCODE -ne 0) { throw "Database seeding failed." }

Write-Host "Build completed successfully." -ForegroundColor Green
