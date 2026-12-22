# Vantage Design System & Engineering Rules

## 1. 5-Level Material Hierarchy (Single Source of Truth)
All UI surfaces in `renderer/styles/*.css` MUST map to one of five elevation layers instead of inventing ad-hoc backgrounds, borders, or shadows:

| Layer | Role | Tokens | Examples |
| --- | --- | --- | --- |
| **L0** | Stage & Sidebar | `--studio-stage-bg`, `--studio-sidebar-glass`, `--studio-main-tint` | Main canvas, left sidebar, split panes |
| **L1** | Chat Stream Content Surface (recessed, zero drop-shadow) | `--aglg-l1-bg`, `--aglg-l1-header-bg`, `--aglg-l1-hover-bg`, `--aglg-l1-border`, `--aglg-l1-shadow`, `--aglg-l1-btn-*` | Code blocks (`.md-code-surface`), Markdown tables, `step-plan`, `changed-files-card`, Q&A summary card, `artifact-card`, `.md-block-card` |
| **L2** | Panel Cards & Secondary Controls | `--aglg-l2-bg`, `--aglg-l2-border`, `--aglg-l2-shadow`, `--aglg-ctrl-*` | Dashboard cards, native Settings section cards, secondary buttons, inputs, chips |
| **L3** | Floating Glass Overlays & Attached Pills | `--aglg-l3-bg`, `--aglg-l3-blur`, `--aglg-l3-border`, `--aglg-l3-shadow`, `--aglg-l3-pill-bg`, `--aglg-l3-pill-shadow` | Popovers, menus, dropdowns, branch/draft attached trays, floating Toasts, tooltips |
| **L4** | Centered Modals & Viewers | `--aglg-l4-bg`, `--aglg-l4-blur`, `--aglg-l4-border`, `--aglg-l4-shadow`, `--aglg-l4-backdrop` | Dashboard shell, native Settings dialog, 3-pane merge modal, Office/PDF/Gallery viewers |

Status semantics use `--aglg-status-ok`, `--aglg-status-warn`, `--aglg-status-err`, `--aglg-status-info` and matching `--aglg-status-*-bg`.

Shared radius and stacking tokens live in `renderer/styles/00-tokens-shared.css`:
- Radii: `--aglg-r-modal`, `--aglg-r-composer`, `--aglg-r-card`, `--aglg-r-ctrl`, `--aglg-r-micro`, `--aglg-r-pill`.
- Stacking (`z-index`): `--aglg-z-sticky` (10), `--aglg-z-attached` (30), `--aglg-z-shell` (60), `--aglg-z-popover` (6990), `--aglg-z-viewer` (9990), `--aglg-z-modal` (9992), `--aglg-z-tooltip` (9995), `--aglg-z-toast` (2147483640).

## 2. Hard Rules for Style Changes
- **Single Source of Truth**: Define theme variations only in:
  - `renderer/styles/01-tokens-host.css` (Warm Stone, Dark, Onyx, White, White Refract, Flat)
  - `renderer/styles/06-tokens-fallback.css` (Glass-Off Fallback Light, Dark, Onyx)
  - Every new `--aglg-*` surface/status token MUST be added to all 9 token blocks.
- **No Copy-Pasted Theme Branches**: Do NOT add per-component `white` / `dark` / `onyx` / `flat` / `refract` blocks just to swap surface background, blur, border, or shadow. Consume `--aglg-l1-*` .. `--aglg-l4-*`, `--aglg-ctrl-*`, or `06b-primitives.css` (`.aglg-surface-l1..l4`, `.aglg-btn*`, `.aglg-badge*`, `.aglg-input`, `.aglg-menu-item`).
- **Preserve Component-Specific Optics**: Only keep dedicated theme blocks for genuinely distinct color palettes (e.g., CodeMirror syntax `--aglg-cm-*`, diff hunk tints, heatmap scale, theme swatch previews, Thinking Orbs / smooth caret glow, composer specular rim).
- **Accessibility Parity**: Any new top-level floating container or card MUST be listed in `renderer/styles/12-a11y-fallbacks.css` (or carry `.aglg-surface-l1..l4`).

## 3. Verification & Reload Notes
- Run `node scripts/audit-design-system.mjs` after any CSS or token change to confirm:
  - All 9 token blocks define the complete `--aglg-*` contract.
  - Zero undefined `var(--aglg-*)` / `var(--studio-*)` references.
  - `createAssetLoader(process.cwd())()` bundles cleanly with balanced braces and valid `ui.js`.
- Pure edits to existing CSS/renderer files hot-reload automatically in Antigravity. Adding/removing files in `lib/assets.mjs` or editing backend `.mjs` files requires toggling Vantage off/on in Plugins Manager (or restarting Antigravity).
- To regenerate the interactive 7-state design system preview page, run `node scripts/build-design-system-preview.mjs [outPath]`.
