# Tabula Design System (Unified HIG Specification)

Concise project reference for **blood-debate-pairing (Tabula)**, aligned to the unified Apple HIG-backbone design system across both the Blood Wasm canvas UI (`view_web.blood`) and the HTML/CSS shell & modals (`build-web.ps1` -> `docs/index.html`, `docs/render.js`, `docs/host.js`).

---

## 1. Palette (Calm Minimal Monochrome + WCAG AA)

Preserve the calm Notion/Linear minimal monochrome palette. Avoid blue-slate/indigo AI accents. Use high-contrast white (`#F4F4F5`) as the **single primary action accent** per screen.

| Token | Hex | Blood (`view_web.blood`) | Contrast / Usage |
| :--- | :--- | :--- | :--- |
| `--bg-page` | `#09090B` | HTML page | Page canvas |
| `--bg-root` | `#0E0E10` | `c_bg_root()` | App surface background |
| `--bg-rail` | `#111114` | `c_bg_rail()` | Tab rail, section headers, modals |
| `--bg-surface` | `#141417` | `c_bg_surface()` | Cards |
| `--bg-btn` | `#18181D` | `c_bg_btn_quiet()` | Quiet / secondary buttons, toast |
| `--bg-hover` | `#202027` | `c_bg_hover()` | Hover state |
| `--bg-active` | `#262630` | `c_bg_active()` | Active toggle / selected row |
| `--border-subtle` | `#2C2C34` | `c_border()` | Decorative dividers & card hairlines |
| `--border-control` | `#62626E` | `c_border_control()` | Interactive control borders (`>= 3:1` vs `#141417`) |
| `--border-active` | `#8A8A98` | `c_border_active()` | Active control borders (`>= 5:1`) |
| `--text-main` | `#F4F4F5` | `c_text_main()` | Primary text (`16.6:1`) |
| `--text-sec` | `#B4B4BE` | `c_text_sec()` | Secondary text (`9.2:1`) |
| `--text-muted` | `#9A9AA6` | `c_text_muted()` | Muted labels (`6.8:1`) |
| `c_text_dim` | `#8E8E9A` | `c_text_dim()` | Disabled / inactive text (`5.7:1`) |
| `c_text_subtle` | `#858592` | `c_text_subtle()` | Subtle separators (`5.0:1`) |
| `--cta-bg` / `--cta-fg` | `#F4F4F5` / `#09090B` | `c_cta_bg()` / `c_cta_fg()` | Primary CTA (`18.2:1`) |
| OK (Semantic) | `#6EE7B7` / `#0F1F18` / `#347A5B` | `c_ok_*()` | `✓` prefix required (`11.7:1` text, `3.2:1` border) |
| Warn (Semantic) | `#FBBF24` / `#1F1A10` / `#8C6820` | `c_warn_*()` | `⚠` prefix required (`10.0:1` text, `3.3:1` border) |
| Danger (Semantic) | `#F87171` / `#221315` / `#9E3E44` | `c_danger_*()` | `✕` prefix required (`5.7:1` text, `3.1:1` border) |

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

- **Sans stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif`
- **Mono / Tabular stack:** `ui-monospace, "SF Mono", "Menlo", "Cascadia Mono", monospace` (`FACE_TABULAR_MONO` in Blood canvas; `font-variant-numeric: tabular-nums` in HTML/CSS on all counts, rounds, scores, and previews).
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
- **Focus rings:** Visible `2px solid #F4F4F5` with `2px` offset on `:focus-visible` across all canvas a11y mirror controls and HTML modal controls; `Escape` closes modals.
- **Non-color-only state:** Always pair status/selection colors with symbols and labels (`✓`, `⚠`, `✕`, `aria-pressed`).
- **Reduced motion:** Respects `prefers-reduced-motion: reduce` in Blood `openWindow`, HTML CSS transitions/animations, and touch scroll momentum.
- **200% zoom resilience:** `rem` typography, no rigid `height` clipping on modals/buttons, pinch-zoom enabled.

---

## 6. Review Checklist (Run After UI Changes)

- [ ] No non-4px `margin` / `padding` / `gap` values (only `0`, `2px` optical-only, `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80`)
- [ ] Proximity law holds: inner gap <= card pad <= inter-card gap <= section gap
- [ ] Only M3 Window Size Class breakpoints (`<600`, `600–839`, `840–1199`, `1200–1599`, `>=1600`)
- [ ] No text `< 12px`; body `>= 14px`; mobile inputs `>= 16px`; `tabular-nums` / `FACE_TABULAR_MONO` on numbers
- [ ] Mobile (`390×844`) interactive controls `>= 44×44px`; desktop `>= 32px`
- [ ] Contrast `>= 4.5:1` text & `>= 3:1` interactive borders; `:focus-visible >= 2px`; non-color state icons; `prefers-reduced-motion`; 200% zoom safe
- [ ] Calm monochrome hierarchy with single primary accent (`#F4F4F5`) and `4/8/12px` radii
