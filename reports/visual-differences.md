# Visual Differences vs Reference (`demo.codeandchill.store/stovra/`)

| Aspect | Reference | Horalo Clone | Status |
| --- | --- | --- | --- |
| Demo promo badge | Floating orange "BUY THIS TEMPLATE ->" badge | Intentionally omitted | Verified |
| Offline indicator | "Works offline · saved on this device" | "SQLite local · no login required" | Verified |
| Fonts | Web-hosted Urbanist font | System fallback stack `'Urbanist', system-ui, ...` (no external font CDN blocked by strict CSP) | Approximated |
| Data persistence | Client-side demo storage | Real SQLite (`node:sqlite` DatabaseSync, WAL, FK, 20 tables) | Verified |
| Auth screens | None in reference | None in clone (verified zero login/register/password controls) | Verified |
| Bookmark button | Not present in reference header | Added per requirement, backed by SQLite `bookmarks` table | Verified |
