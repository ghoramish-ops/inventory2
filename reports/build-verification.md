# Build Verification

| Check | Result | Status |
| --- | --- | --- |
| Node.js minimum | 22.13.0+ declared and enforced by server startup | Verified |
| Complete JavaScript syntax scan | Server, database, scripts, frontend, Playwright config and tests | CI |
| API integration suite | Isolated SQLite database; API, CSRF, stock, PO, return, date, backup, and dashboard regressions | CI |
| Browser end-to-end suite | Chromium direct navigation, core interactions, responsive layouts, and empty dashboard | CI |
| Node.js 22 | GitHub Actions workflow | Passed |
| Node.js 24 | GitHub Actions workflow | Passed |
| Windows PowerShell build script | Updated to run syntax, integration, and browser tests | Not executed on Windows in this audit |
| Local sandbox runtime | Not used as the verification authority | GitHub Actions is authoritative |
