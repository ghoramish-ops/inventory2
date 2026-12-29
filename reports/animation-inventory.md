# Animation Inventory

| Animation | Selector / Keyframes | Duration & Easing | Status |
| --- | --- | --- | --- |
| Page entrance slide-fade | `.anim-in` / `fadeSlideUp` | `280ms cubic-bezier(.22,1,.36,1)` | Verified |
| Staggered card reveal | `.anim-stagger > *` | `20ms–125ms` delay | Verified |
| Bar chart grow | `.chart-bar-anim` / `barGrow` | `460ms cubic-bezier(.22,1,.36,1)` | Verified |
| Modal & command pop | `.modal-card, .cmd-dialog` / `modalPop` | `180ms cubic-bezier(.22,1,.36,1)` | Verified |
| Toast slide-in | `.toast` / `toastIn` | `200ms cubic-bezier(.22,1,.36,1)` | Verified |
| Progress bar width | `.progress-fill` | `420ms cubic-bezier(.22,1,.36,1)` | Verified |
| Sidebar collapse/drawer | `.sidebar`, `.main-col` | `220ms–240ms ease` | Verified |
| Reduced motion guard | `@media (prefers-reduced-motion: reduce)` | `0.01ms` override | Verified |
