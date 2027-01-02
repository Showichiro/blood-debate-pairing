# Tabula Design System (Unified HIG Specification)

Concise project reference for **blood-debate-pairing (Tabula)**, aligned to the unified Apple HIG-backbone design system across the Blood Wasm canvas UI (`blood/theme.blood`), the HTML/CSS shell & modals (`web/styles.css`, `build-web.ps1` -> `docs/`), and all brand assets (`scripts/palette.mjs`).

---

## 1. OKLCH Palette & Brand Identity (Single Source of Truth)

`scripts/palette.mjs` (`node scripts/palette.mjs --check`) is the single source of truth for all colors, verified against `blood/theme.blood` and brand SVGs with zero drift. All neutrals share a single warm-stone OKLCH hue (`H_WARM = 85`), paired with perceptually balanced semantic hues for Affirmative (`H_AFF = 258` Cobalt Blue) and Negative (`H_NEG = 46` Terracotta).

| Token | Light ("Warm Paper") | Dark ("Warm Obsidian") | Usage / WCAG 2.1 Contrast |
| :--- | :--- | :--- | :--- |
| `bg_root` / `--bg-page` | `#F7F6F3` | `#0C0B08` | App & page canvas |
| `bg_surface` | `#FFFFFF` | `#191714` | Cards & table rows |
| `bg_rail` | `#EDECE8` | `#201F1B` | Segmented tab rail, modals, quiet controls |
| `border` / `border_control` | `#DCDAD5` / `#D3D0CB` | `#3B3934` / `#595650` | Card hairlines & interactive control borders |
| `text_main` | `#13110F` | `#F8F7F4` | Primary ink (`18.8:1` light / `16.7:1` dark, AAA) |
| `text_sec` | `#4D4A44` | `#C0BDB8` | Secondary labels (`8.8:1` light / `9.6:1` dark, AAA) |
| `text_muted` / `text_dim` | `#504D47` / `#5E5C57` | `#ACA9A3` / `#9F9C97` | Metadata & muted captions (`>= 4.5:1`, AA) |
| `cta_bg` / `cta_fg` | `#13110F` / `#FFFFFF` | `#F8F7F4` / `#0B0A07` | Single primary action accent per screen (`> 18:1`, AAA) |
| `aff` (Semantic Side) | `#0050BC` tag / `#ECF4FF` bg / `#00357B` text | `#085DC7` tag / `#152236` bg / `#D9E9FF` text | Affirmative (left column / badge, `>= 4.5:1` AA) |
| `neg` (Semantic Side) | `#A83E00` tag / `#FFF2EB` bg / `#6A2900` text | `#AD4300` tag / `#321A0E` bg / `#FFE3D6` text | Negative (right column / badge, `>= 4.5:1` AA) |
| `ok` / `warn` / `danger` | `#005F3A` / `#714200` / `#951D28` | `#8BEAB9` / `#FFD589` / `#FFB1AD` | Paired with `✓` / `⚠` / `✕` icons (`>= 4.5:1` AA) |

### Brand Mark — Option C (Editorial Swiss *Tabula* Seal)

- **Concept & Geometry:** Analytic circle (`r = 28` centered at `(32, 32)` on an integer `viewBox="0 0 64 64"`) carved in a `1:2` harmonic ratio by a negative-space **"T"**:
  - Top crown (`y = 4..20`): `M6.7 20 A28 28 0 0 1 57.3 20 Z`
  - Left Aff quadrant (`x = 4.29..28, y = 28..59.71`): `M4.29 28 H28 V59.71 A28 28 0 0 1 4.29 28 Z`
  - Right Neg quadrant (`x = 36..59.71, y = 28..59.71`): `M36 28 H59.71 A28 28 0 0 1 36 59.71 Z`
- **16px Pixel-Grid Alignment:** Every straight edge (`20, 28, 36`, outer tangent `4..60`) is an exact multiple of `4` (`4u = 1.0px @ 16px`, `8u` channel = exact `2.0px @ 16px`) for zero subpixel blur.
- **Seal Color Variants (`buildBrandTokens()` in `scripts/palette.mjs`):**
  - **Light / Print / App Tile (`#F7F6F3` Warm Paper):** Crown `#13110F` (`17.43:1`), Aff `#0050BC` (`6.76:1`), Neg `#A83E00` (`5.79:1`).
  - **Dark Browser Tab & Hero (`#0C0B08` / `#202124`):** Crown `#F8F7F4` (`18.37:1` / `15.03:1`), Aff `#5898F6` (`6.78:1` / `5.55:1`), Neg `#E97D46` (`7.02:1` / `5.74:1`).
- **Synchronized Sources:** `web/public/favicon.svg` (`prefers-color-scheme: dark` auto-switch), `promo/gen_brand_assets.mjs` (`favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `ogp.png`), `blood/export_svg.blood`, `assets/readme/hero-{light,dark}.svg`, and `promo/render_video.mjs`. Never introduce unbaked dark rounded-rect containers (`#09090B` / `#27272A`).

---

## 2. Spacing Scale (Strict 4px Base — No Mixing)

All `margin`, `padding`, and `gap` values MUST come from this single 4px scale. Non-4px values (`5, 6, 7, 9, 10, 14, 18, 22, 26, 30px`) are forbidden.

| CSS Token | Blood Constant | px | rem | Usage |
| :--- | :--- | :---: | :---: | :--- |
| `--space-0` | `SPACE_0` | `0` | `0` | Zero |
| `--space-0-5` | `SPACE_OPT` | `2` | `0.125rem` | **Optical micro-adjustment only** (pill vertical pad) |
| `--space-1` | `SPACE_1` | `4` | `0.25rem` | Tight pairs, tab rail inset/gap |
| `--space-2` | `SPACE_2` | `8` | `0.5rem` | Base rhythm, row item gap, compact heading-to-card |
| `--space-3` | `SPACE_3` | `12` | `0.75rem` | Compact card pad, desktop heading-to-card, control pad |
| `--space-4` | `SPACE_4` | `16` | `1rem` | Compact outer margin, desktop card pad, compact inter-card gap |
| `--space-5` | `SPACE_5` | `20` | `1.25rem` | Modal panel inner padding (desktop) |
| `--space-6` | `SPACE_6` | `24` | `1.5rem` | Medium/Expanded margin, desktop inter-card gap, compact section gap |
| `--space-8` | `SPACE_8` | `32` | `2rem` | Large outer margin, desktop section gap |

**Proximity rule (mandatory):** `inner element gap <= card inner padding <= inter-card gap <= section gap`.
- Compact: `8px <= 12px <= 16px <= 24px`
- Desktop: `8–12px <= 16px <= 24px <= 32px`

**Corner radii:** `4px` (`RADIUS_SM` / badges & tabs), `8px` (`RADIUS_MD` / cards, buttons, inputs), `12px` (`RADIUS_LG` / app surface & modal panels).

---

## 3. Responsive Breakpoints (M3 Window Size Classes)

| Class | Viewport | Grid | Outer Margin | Gutter | Layout Behavior |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Compact** | `< 600px` | 4 col | `16px` (`SPACE_4`, full-bleed surface) | `16px` | Single-pane stacked cards, `>= 44×44px` hit areas |
| **Medium** | `600–839px` | 8 col | `24px` (`SPACE_6`) | `16px` | Fluid stacked cards, max-width `792px` |
| **Expanded** | `840–1199px` | 12 col | `24px` (`SPACE_6`) | `24px` | Full multi-column tables, max-width `1152px` |
| **Large** | `1200–1599px` | 12 col | `32px` (`SPACE_8`) | `24px` | Full tables + 4-col picker, centered max-width `1280px` |
| **Extra-large** | `>= 1600px` | 12 col | Auto-centered | `32px` | Centered max-width `1280px` (no awkward empty voids) |

---

## 4. Typography & Readability

- **Sans stack:** `"Inter", "IBM Plex Sans JP", -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic UI", "Segoe UI", sans-serif`
- **Mono / Tabular stack:** `ui-monospace, "SF Mono", "Menlo", "Cascadia Mono", "IBM Plex Sans JP", monospace` (`FACE_TABULAR_MONO` in Blood canvas; `font-variant-numeric: tabular-nums` in HTML/CSS on all counts, rounds, scores, and previews).
- **Scale (Productive UI):**
  - `TEXT_TITLE_1`: `24px` (`1.5rem`, 600) — desktop brand / page title
  - `TEXT_TITLE_2`: `20px` (`1.25rem`, 600) — compact brand / modal titles
  - `TEXT_HEADLINE`: `16px` (`1rem`, 600) — section & round headings
  - `TEXT_BODY`: `14px` (`0.875rem`, 400) — body text, labels, primary CTA
  - `TEXT_CALLOUT`: `13px` (`0.8125rem`, 500) — dense table controls, secondary buttons
  - `TEXT_CAPTION`: `12px` (`0.75rem`, 500) — badges, hints, metadata (**`< 12px` is strictly forbidden**)
- **Mobile inputs:** `16px` (`1rem`) on all `<input>` / `<textarea>` to prevent iOS Safari auto-zoom without blocking pinch-zoom (`maximum-scale=1` must never be set).

---

## 5. Accessibility & Usability (Apple HIG Backbone)

- **Hit targets:** `>= 44×44px` (`HIT_COMPACT = 44.0`) on Compact (`< 600px`); `>= 36px` (`HIT_DESKTOP = 36.0`) on Medium+ (`>= 600px`).
- **Focus rings:** Visible `2px solid var(--focus-ring)` (`#13110F` light / `#F8F7F4` dark) with `2px` offset on `:focus-visible` across all canvas a11y mirror controls and HTML modal controls; `Escape` closes modals.
- **Non-color-only state:** Always pair status/selection colors with symbols and labels (`✓`, `⚠`, `✕`, `aria-pressed`).
- **Reduced motion:** Respects `prefers-reduced-motion: reduce` in Blood `openWindow`, HTML CSS transitions/animations, and touch scroll momentum.
- **200% zoom resilience:** `rem` typography, no rigid `height` clipping on modals/buttons, pinch-zoom enabled.

---

## 6. Review Checklist (Run After UI Changes)

- [ ] `node scripts/palette.mjs --check` passes (0 WCAG AA/AAA failures, 0 `blood/theme.blood` or Option C brand drift)
- [ ] No non-4px `margin` / `padding` / `gap` values (only `0`, `2px` optical-only, `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80`)
- [ ] Proximity law holds: inner gap <= card pad <= inter-card gap <= section gap
- [ ] Only M3 Window Size Class breakpoints (`<600`, `600–839`, `840–1199`, `1200–1599`, `>=1600`)
- [ ] No text `< 12px`; body `>= 14px`; mobile inputs `>= 16px`; `tabular-nums` / `FACE_TABULAR_MONO` on numbers
- [ ] Mobile (`390×844`) interactive controls `>= 44×44px`; desktop `>= 36px`
- [ ] Contrast `>= 4.5:1` text & `>= 3:1` interactive borders; `:focus-visible >= 2px`; non-color state icons; `prefers-reduced-motion`; 200% zoom safe
- [ ] Warm Paper / Warm Obsidian OKLCH hierarchy with single primary CTA (`#13110F` / `#F8F7F4`) and `4/8/12px` radii
