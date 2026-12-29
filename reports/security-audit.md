# Security Audit (No-Auth Architecture)

| Control | Implementation | Status |
| --- | --- | --- |
| No auth libraries | Zero `bcrypt`, `bcryptjs`, `passport`, `jsonwebtoken` in `package.json` | Passed |
| Prepared statements | All SQL queries use `db.prepare(...).run/get/all(...)` parameterized bindings | Passed |
| Input validation | `sanitizeStr`, `toPosInt`, `toNonNegNum`, enum whitelists on every write route | Passed |
| CSRF protection | Double-submit cookie (`horalo_csrf`) + `X-CSRF-Token` verification on POST/PATCH/DELETE | Passed |
| Rate limiting | Sliding-window in-memory limiter on `/api/` (`RATE_LIMIT_MAX=300` / 60s) | Passed |
| Content Security Policy | `default-src 'self'; script-src 'self'; frame-ancestors 'none'` | Passed |
| Security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP | Passed |
| Output escaping | `UI.esc()` escapes `& < > " '` on all dynamic HTML interpolations | Passed |
| CSV formula neutralization | Leading `= + - @` prefixed with `'` in `csvCell()` | Passed |
| Request size limits | `express.json({ limit: '1mb' })` + safe 413 response | Passed |
| Safe error handling | Generic 500 JSON message; no stack traces or secrets returned | Passed |
| Secrets hygiene | `.env` excluded by `.gitignore`; only safe `.env.example` committed | Passed |
