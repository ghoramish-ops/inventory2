# Horalo Clone (Stovra PRO Reference)

A direct-to-dashboard inventory, point-of-sale, purchasing, and reporting web application inspired by **Stovra PRO** (*Harbourline Outdoor Co.*).

## Features
- 21 dashboard pages across inventory, sales, purchasing, reports, and workspace.
- SQLite persistence using Node.js `node:sqlite`, WAL mode, foreign keys, prepared statements, and itemized purchase receiving.
- CSRF protection, request-size limits, rate limiting, strict Content Security Policy, security headers, parameterized SQL, output escaping, and CSV formula neutralization.
- Five accent palettes and light/dark themes.
- Responsive desktop, tablet, and mobile navigation.

## Requirements
- Node.js **22.13.0+** (Node 22 or 24 recommended)
- npm

## Quick start

```bash
npm install
cp .env.example .env
npm start
```

Open http://127.0.0.1:3000.

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
npm.cmd install
npm.cmd start
```

The server creates and seeds the SQLite database at `data/horalo.db` on first start. Set `DB_PATH` in `.env` to use another location. Keep the database and backups safe; they contain business data.

## Verification

```bash
npm run check
npm test
npm run test:e2e
```

The integration suite starts the real server against a temporary SQLite database and checks the dashboard, core API endpoints, CSRF enforcement, settings persistence, exports, startup binding policy, health endpoints, date validation, purchase and return integrity, and empty-data metrics. The Playwright suite launches an isolated server and Chromium to check direct navigation, core interactions, and responsive layouts. GitHub Actions runs both suites on Node.js 22 and 24.

## Security note

This application intentionally has **no login or user authentication**. CSRF protection is not authentication. The server binds to `127.0.0.1` by default and refuses non-loopback hosts unless `ALLOW_PUBLIC=true` is explicitly set. That override does not add authentication; do not expose it directly to the public internet with real business data. Keep it on localhost or behind a trusted network boundary until an authentication and access-control layer is added.
