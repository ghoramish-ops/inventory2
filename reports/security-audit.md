# Security Audit (No-Auth Architecture)

| Control | Implementation | Status |
| --- | --- | --- |
| Authentication boundary | Intentionally no login or user authentication | Explicit limitation |
| Network exposure | Defaults to 127.0.0.1; non-loopback bind is rejected unless ALLOW_PUBLIC=true | Passed |
| Runtime | Node.js 22.13.0+ checked in package metadata and at server startup | Passed |
| Prepared statements | Database reads and writes use bound SQL parameters | Passed |
| Input validation | String, numeric, enum, quantity, date, product, warehouse, and status validation on covered write routes | Passed |
| CSRF protection | HttpOnly, SameSite=Lax double-submit cookie and X-CSRF-Token verification on state-changing API requests | Passed |
| Rate limiting | In-memory per-IP limiter on /api/ | Passed |
| Content Security Policy | Restrictive same-origin policy with frame-ancestors none | Passed |
| Security headers | nosniff, DENY framing, same-origin referrer, permissions policy, and COOP | Passed |
| Output escaping | UI.esc() is used for dynamic user-facing text interpolated into HTML | Passed |
| CSV formula neutralization | Formula-leading cells are prefixed before CSV export | Passed |
| Request size limits | Express JSON and URL-encoded parsers have configurable size limits | Passed |
| Error handling | Generic server error responses avoid returning stack traces | Passed |
| Secrets hygiene | Local .env remains untracked; .env.example contains non-secret defaults | Passed |

CSRF protection is not authentication. ALLOW_PUBLIC=true is an explicit exposure override and does not make the no-auth application suitable for public internet use.
