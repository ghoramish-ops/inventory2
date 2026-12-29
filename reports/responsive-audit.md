# Responsive Audit

Breakpoints implemented in `public/css/layout.css` and `public/css/components.css`:
- `1440x900` (Desktop wide): 3-col top dashboard grid, expanded 248px sidebar — **Approximated** (CSS verified; live Playwright screenshot pending)
- `1280x800` (Desktop standard): Full grid with fluid `minmax(0, 1fr)` columns — **Approximated**
- `1024x768` (Landscape tablet): `<=1180px` rule stacks 3rd dash card & converts 4-col to 2-col — **Approximated**
- `768x1024` (Portrait tablet): `<=900px` rule collapses sidebar to mobile drawer, 1-col cards — **Approximated**
- `390x844` (Mobile): `<=560px` rule hides search placeholder text & palette select, 4-col bin grid — **Approximated**
- `375x812` (Compact mobile): `overflow-x: hidden` on `html, body, .app-shell`, horizontal scroll confined to `.table-wrap` — **Approximated**
