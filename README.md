# Horalo Clone (Stovra PRO Reference)

A complete, no-auth, direct-to-dashboard inventory, point-of-sale, purchasing, and reporting web application inspired by **Stovra PRO** (*Harbourline Outdoor Co.*).

## Key Highlights
- **No Login / No Auth**: Opens directly to the Dashboard. Every route is reachable without credentials. Zero password fields, zero auth middleware, zero auth tables.
- **21 Complete Pages** across 6 sidebar groups: Overview, Inventory, Sales, Purchasing, Reports, Workspace.
- **Real SQLite Persistence** via Node.js built-in `node:sqlite` (`DatabaseSync`, WAL mode, foreign keys, prepared statements, indexes).
- **Security Hardening (no auth)**: Input validation, parameterized prepared statements, CSRF token protection, rate limiting, strict CSP and security headers, output escaping, safe error handling, and request body size limits.
- **5 Accent Palettes & Light/Dark Modes**: Ember (default), Indigo, Pine, Glacier, Graphite.
- **Responsive**: Desktop, tablet, and mobile drawer navigation across 1440×900 down to 375×812.

## Requirements
- Node.js **22.5+** (or 24 LTS) for `node:sqlite`
- npm

## Quick Start (Windows PowerShell 5.1)
```powershell
.\scripts\build.ps1
.\scripts\start.ps1
.\scripts\status.ps1
.\scripts\stop.ps1
```

## Quick Start (Git Bash / macOS / Linux)
```bash
npm install
node server.js
```
Open `http://127.0.0.1:3000`.
