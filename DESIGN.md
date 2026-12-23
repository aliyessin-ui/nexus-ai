# Nexus Design System

Flat, phone-first, fennec/zellige identity exactly like the preview
(exact1): Dark deep emerald background `#0A2A1F`, Light mint
`#EAF7EF`, flat emerald buttons `#14965e` (dark) / `#128a58`
(light) with white text, green accent text `#2fbf82` (dark) /
`#0f7a4c` (light). The Design System tool still generates the
Emerald night palette (base `#4da277`; 100 `#eaf4ef`, 200 `#cde5d9`,
300 `#aad2be`, 400 `#82bea0`, 500 `#4da277`, 600 `#3f8562`,
700 `#31684c`, 800 `#234b37`, 900 `#173124`). Green-only: no color
outside the emerald family (plus white/black neutrals and the
fennec artwork). No 3D, shadows, blur, gradients, or decorative
animation on the homepage.

## Tokens (public/styles.css `:root`)

- Color: `--ds-color-bg`, `--ds-color-bg-2`, `--ds-color-surface`,
  `--ds-color-surface-2`, `--ds-color-border`, `--ds-color-text`,
  `--ds-color-muted`, `--ds-color-primary`, `--ds-color-accent`,
  `--ds-color-accent-2`, `--ds-color-danger`, `--ds-color-on-primary`
- Spacing: `--ds-space-1` … `--ds-space-6` (4px scale)
- Radius: `--ds-radius-sm/md/lg/full`
- Type: `--ds-font-xs/sm/md/lg/xl`
- `--ds-border-width`, `--ds-touch` (44px minimum tap target)

Legacy variables (`--bg`, `--panel`, `--accent`, …) are aliases of the
tokens, so older rules stay consistent.

## Components

Buttons (`.solid-btn`, `.run-btn`, `.ghost-btn`), inputs/selects/textareas,
cards/panels/tools/folds, chips (`.connector-chip`, `.language-chip`),
the side drawer, composer card, quick chips and bottom nav use the tokens above.

## User tool

Drawer → Tools → "Design System · نظام التصميم": pick a preset
(Emerald night — default, Algerian green, Deep forest, Mint) and a base
color to generate a palette, typography/spacing/radius tokens, a live
component preview, WCAG contrast ratios, and copy/download of CSS
variables or JSON tokens. Client-side only; nothing is uploaded.

- Emerald night is the default preset; its generated palette matches the exact 100-900 shades above. The sitting fennec crop is embedded as-is (no hue tint).

## Themes

Dark (`#0A2A1F` bg) / Light (`#EAF7EF` bg, `#0A2A1F` text) / System
(follows OS, live), in a full-width pill under the header with
moon/sun/monitor icons and the selected option filled (mint on
dark, emerald on light). Sitting fennec + zellige arch/sparkles in
both; choice persisted in localStorage `nexus-ai-theme`;
`theme-init.js` prevents flash. Homepage: geometric logo, bell,
circular zellige avatar opening the drawer, MADE FOR ALGERIA badge,
"Your AI. / Your workforce.", Try-the-demo pill + play circle, New
task composer card (⌘K, +/attach/image/mic, green send = Run
agent), Summarize/Write/Code/Translate chips, fixed bottom nav
Home/Tasks/Library/Settings.
