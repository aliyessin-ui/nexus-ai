# Nexus Design System

Flat, phone-first, fennec/zellige identity. No 3D, shadows, blur, or
decorative animation in components.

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
(Nexus dark, Light clean, Algerian green, Warm sand, Ocean) and a base
color to generate a palette, typography/spacing/radius tokens, a live
component preview, WCAG contrast ratios, and copy/download of CSS
variables or JSON tokens. Client-side only; nothing is uploaded.
