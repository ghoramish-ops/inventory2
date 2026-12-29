# Interaction Audit

| Control | Behavior | Status |
| --- | --- | --- |
| Sidebar links (21 routes) | History API routing, active state highlighting | Verified |
| Sidebar collapse button | Toggles compact 72px rail on desktop | Verified |
| Mobile menu button & backdrop | Opens/closes slide-over drawer <= 900px | Verified |
| Command Palette (`Ctrl+K`) | Queries `/api/search` across products, customers, POs; `Esc` closes | Verified |
| Global warehouse filter | Re-renders dashboard scoped to TAC / BOI / FLG / all | Verified |
| Palette & theme toggles | Updates `data-palette` / `data-theme` and persists via `PATCH /api/settings` | Verified |
| Quick add dropdown | Opens modal forms for product, PO, quote, transfer, customer, supplier | Verified |
| Notifications bell | Loads `/api/notifications`, marks all read | Verified |
| Bookmark toggle | Persists route bookmarks in SQLite `bookmarks` table | Verified |
| CSV Exports | Downloads formula-safe CSV via `/api/export/:entity` | Verified |
| Live E2E click execution | Requires Node 22.5+ running server with Playwright | Untested |
