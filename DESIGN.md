# Nexus Design System

Flat, phone-first, fennec/zellige identity in the Emerald night
palette (base `#4da277`; 100 `#eaf4ef`, 200 `#cde5d9`, 300 `#aad2be`,
400 `#82bea0`, 500 `#4da277`, 600 `#3f8562`, 700 `#31684c`,
800 `#234b37`, 900 `#173124`). Background `#0d1f16`, drawer/surface
`#173124` / `#1a3a2a`, text `#eaf4ef`, muted/accent `#aad2be`,
accent-2 `#82bea0`, borders `rgba(170,210,190,.28)`; gradients run
400 → 600 on decorative borders and 400 → 500 on primary buttons.
White on primary is only 3.11:1, so on-primary text is dark
`#0d1f16` (5.51:1 on `#4da277`, WCAG AA); text on background is
15.26:1 and muted on background 10.35:1. Green-only: no color
outside this palette (plus white/black neutrals). No 3D, shadows,
blur, or decorative animation in components.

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
the side drawer, and plan cards use the tokens above.

## User tool

Drawer → Tools → "Design System · نظام التصميم": pick a preset
(Emerald night — default, Algerian green, Deep forest, Mint) and a base
color to generate a palette, typography/spacing/radius tokens, a live
component preview, WCAG contrast ratios, and copy/download of CSS
variables or JSON tokens. Client-side only; nothing is uploaded.

- Emerald night is the default preset; its generated palette matches the exact 100-900 shades above. Fennec artwork is hue-tinted to the emerald family.
