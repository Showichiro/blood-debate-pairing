#!/usr/bin/env node
/**
 * Tabula — Single Source of Truth OKLCH Palette Generator & WCAG 2.1 Contrast Verifier
 *
 * Uses chroma.js OKLCH space with one unified warm-stone neutral axis (H_WARM = 85)
 * and perceptually balanced semantic hues so Light ("Unified Warm Paper") and
 * Dark ("Unified Warm Obsidian") share visual harmony and guaranteed legibility.
 *
 * Usage:
 *   node scripts/palette.mjs          # Print generated Light & Dark hex tokens
 *   node scripts/palette.mjs --check  # Assert WCAG AA/AAA + zero drift vs blood/theme.blood
 *   node scripts/palette.mjs --json   # Print machine-readable JSON tokens
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import chroma from 'chroma-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Unified OKLCH hue anchors
const H_WARM = 85;  // Warm stone / archival paper neutral axis
const H_AFF = 258;  // Cobalt Blue (Affirmative)
const H_NEG = 46;   // Terracotta Amber-Orange (Negative)
const H_OK = 160;   // Emerald (Valid / OK)
const H_WARN = 72;  // Warm Amber (Warning)
const H_ERR = 22;   // Crimson (Strictly reserved for violations/errors)

const okHex = (l, c, h) => chroma.oklch(l, c, h).hex().toUpperCase();
const cr = (fg, bg) => chroma.contrast(fg, bg);

export function buildPalettes() {
  const light = {
    bg_root: okHex(0.973, 0.004, H_WARM),
    bg_surface: '#FFFFFF',
    bg_rail: okHex(0.942, 0.005, H_WARM),
    bg_hover: okHex(0.958, 0.005, H_WARM),
    bg_pressed: okHex(0.916, 0.006, H_WARM),
    bg_btn_quiet: '#FFFFFF',
    bg_pill_subtle: okHex(0.985, 0.003, H_WARM),
    bg_active: okHex(0.938, 0.006, H_WARM),
    bg_tab_active: '#FFFFFF',
    border: okHex(0.888, 0.007, H_WARM),
    border_divider: okHex(0.936, 0.005, H_WARM),
    border_quiet: okHex(0.858, 0.008, H_WARM),
    border_control: okHex(0.858, 0.008, H_WARM),
    border_tab_active: okHex(0.840, 0.008, H_WARM),
    border_active: okHex(0.680, 0.010, H_WARM),
    text_main: okHex(0.180, 0.006, H_WARM),
    text_sec: okHex(0.410, 0.010, H_WARM),
    text_muted: okHex(0.420, 0.010, H_WARM),
    text_dim: okHex(0.475, 0.009, H_WARM),
    text_subtle: okHex(0.475, 0.009, H_WARM),
    cta_bg: okHex(0.180, 0.006, H_WARM),
    cta_hov: okHex(0.270, 0.008, H_WARM),
    cta_prs: okHex(0.360, 0.009, H_WARM),
    cta_fg: '#FFFFFF',
    aff: {
      bg: okHex(0.966, 0.018, H_AFF),
      hov: okHex(0.928, 0.036, H_AFF),
      prs: okHex(0.882, 0.056, H_AFF),
      border: okHex(0.870, 0.055, H_AFF),
      text: okHex(0.345, 0.130, H_AFF),
      tag_bg: okHex(0.460, 0.185, H_AFF),
      tag_fg: '#FFFFFF',
      hdr_text: okHex(0.440, 0.175, H_AFF),
    },
    neg: {
      bg: okHex(0.970, 0.018, H_NEG),
      hov: okHex(0.938, 0.038, H_NEG),
      prs: okHex(0.896, 0.062, H_NEG),
      border: okHex(0.878, 0.064, H_NEG),
      text: okHex(0.370, 0.105, H_NEG),
      tag_bg: okHex(0.505, 0.155, H_NEG),
      tag_fg: '#FFFFFF',
      hdr_text: okHex(0.475, 0.145, H_NEG),
    },
    judge: {
      bg: okHex(0.960, 0.005, H_WARM),
      hov: okHex(0.916, 0.006, H_WARM),
      prs: okHex(0.865, 0.008, H_WARM),
      border: okHex(0.858, 0.008, H_WARM),
      text: okHex(0.280, 0.008, H_WARM),
      tag_bg: okHex(0.415, 0.010, H_WARM),
      tag_fg: '#FFFFFF',
      hdr_text: okHex(0.415, 0.010, H_WARM),
    },
    ok: {
      bg: okHex(0.966, 0.022, H_OK),
      hov: okHex(0.930, 0.042, H_OK),
      prs: okHex(0.888, 0.062, H_OK),
      border: okHex(0.855, 0.068, H_OK),
      text: okHex(0.425, 0.105, H_OK),
    },
    warn: {
      bg: okHex(0.974, 0.026, H_WARN),
      hov: okHex(0.942, 0.052, H_WARN),
      prs: okHex(0.900, 0.078, H_WARN),
      border: okHex(0.840, 0.110, H_WARN),
      text: okHex(0.425, 0.105, H_WARN),
    },
    danger: {
      bg: okHex(0.940, 0.032, H_ERR),
      hov: okHex(0.900, 0.052, H_ERR),
      prs: okHex(0.848, 0.078, H_ERR),
      border: okHex(0.820, 0.088, H_ERR),
      text: okHex(0.440, 0.155, H_ERR),
    },
    row_danger: okHex(0.970, 0.016, H_ERR),
    row_warn: okHex(0.974, 0.024, H_WARN),
    row_locked: okHex(0.954, 0.005, H_WARM),
  };

  // Unified Warm Obsidian Dark — fixes old cool-slate drift & dark tag_bg AA failures
  const dark = {
    bg_root: okHex(0.150, 0.006, H_WARM),
    bg_surface: okHex(0.205, 0.007, H_WARM),
    bg_rail: okHex(0.238, 0.008, H_WARM),
    bg_hover: okHex(0.285, 0.009, H_WARM),
    bg_pressed: okHex(0.328, 0.010, H_WARM),
    bg_btn_quiet: okHex(0.238, 0.008, H_WARM),
    bg_pill_subtle: okHex(0.258, 0.008, H_WARM),
    bg_active: okHex(0.298, 0.009, H_WARM),
    bg_tab_active: okHex(0.298, 0.009, H_WARM),
    border: okHex(0.345, 0.009, H_WARM),
    border_divider: okHex(0.295, 0.008, H_WARM),
    border_quiet: okHex(0.385, 0.010, H_WARM),
    border_control: okHex(0.455, 0.011, H_WARM),
    border_tab_active: okHex(0.510, 0.011, H_WARM),
    border_active: okHex(0.640, 0.012, H_WARM),
    text_main: okHex(0.975, 0.004, H_WARM),
    text_sec: okHex(0.800, 0.008, H_WARM),
    text_muted: okHex(0.735, 0.009, H_WARM),
    text_dim: okHex(0.695, 0.009, H_WARM),
    text_subtle: okHex(0.660, 0.009, H_WARM),
    cta_bg: okHex(0.975, 0.004, H_WARM),
    cta_hov: '#FFFFFF',
    cta_prs: okHex(0.910, 0.006, H_WARM),
    cta_fg: okHex(0.145, 0.006, H_WARM),
    aff: {
      bg: okHex(0.252, 0.042, H_AFF),
      hov: okHex(0.305, 0.056, H_AFF),
      prs: okHex(0.355, 0.068, H_AFF),
      border: okHex(0.520, 0.125, H_AFF),
      text: okHex(0.928, 0.036, H_AFF),
      // Darkened from ~0.62 -> 0.50 so #FFFFFF text achieves >= 4.5:1 AA (was 3.68:1!)
      tag_bg: okHex(0.500, 0.180, H_AFF),
      tag_fg: '#FFFFFF',
      hdr_text: okHex(0.815, 0.095, H_AFF),
    },
    neg: {
      bg: okHex(0.248, 0.044, H_NEG),
      hov: okHex(0.298, 0.056, H_NEG),
      prs: okHex(0.348, 0.068, H_NEG),
      border: okHex(0.555, 0.125, H_NEG),
      text: okHex(0.935, 0.036, H_NEG),
      // Darkened from ~0.64 -> 0.52 so #FFFFFF text achieves >= 4.5:1 AA (was 3.56:1!)
      tag_bg: okHex(0.520, 0.155, H_NEG),
      tag_fg: '#FFFFFF',
      hdr_text: okHex(0.830, 0.095, H_NEG),
    },
    judge: {
      bg: okHex(0.258, 0.008, H_WARM),
      hov: okHex(0.302, 0.009, H_WARM),
      prs: okHex(0.345, 0.010, H_WARM),
      border: okHex(0.395, 0.010, H_WARM),
      text: okHex(0.915, 0.006, H_WARM),
      tag_bg: okHex(0.395, 0.010, H_WARM),
      tag_fg: okHex(0.975, 0.004, H_WARM),
      hdr_text: okHex(0.790, 0.008, H_WARM),
    },
    ok: {
      bg: okHex(0.255, 0.036, H_OK),
      hov: okHex(0.308, 0.048, H_OK),
      prs: okHex(0.358, 0.058, H_OK),
      border: okHex(0.505, 0.095, H_OK),
      text: okHex(0.865, 0.115, H_OK),
    },
    warn: {
      bg: okHex(0.262, 0.036, H_WARN),
      hov: okHex(0.315, 0.048, H_WARN),
      prs: okHex(0.365, 0.058, H_WARN),
      border: okHex(0.585, 0.105, H_WARN),
      text: okHex(0.910, 0.115, H_WARN),
    },
    danger: {
      bg: okHex(0.260, 0.055, H_ERR),
      hov: okHex(0.312, 0.068, H_ERR),
      prs: okHex(0.362, 0.080, H_ERR),
      border: okHex(0.535, 0.135, H_ERR),
      text: okHex(0.835, 0.095, H_ERR),
    },
    row_danger: okHex(0.218, 0.036, H_ERR),
    row_warn: okHex(0.228, 0.026, H_WARN),
    row_locked: okHex(0.242, 0.008, H_WARM),
  };

  return { light, dark };
}

// Canonical Option C (Editorial Swiss Tabula Seal) geometry on a 64x64 integer canvas (r=28 at (32,32); 4u=1px @ 16px)
export const OPTION_C_PATHS = Object.freeze({
  crown: 'M6.7 20 A28 28 0 0 1 57.3 20 Z',
  aff: 'M4.29 28 H28 V59.71 A28 28 0 0 1 4.29 28 Z',
  neg: 'M36 28 H59.71 A28 28 0 0 1 36 59.71 Z',
});

export function buildBrandTokens() {
  const { light, dark } = buildPalettes();
  return {
    light: {
      bg: light.bg_root,                 // #F7F6F3 Warm Paper
      crown: light.text_main,            // #13110F Warm Ink (17.43:1 on #F7F6F3)
      aff: light.aff.tag_bg,             // #0050BC Aff Cobalt (6.76:1 on #F7F6F3)
      neg: light.neg.tag_bg,             // #A83E00 Neg Terracotta (5.79:1 on #F7F6F3)
    },
    dark: {
      bg: dark.bg_root,                  // #0C0B08 Warm Obsidian
      tab_bg: '#202124',                 // Browser dark tab surface reference
      crown: dark.text_main,             // #F8F7F4 Warm Ivory (18.37:1 on #0C0B08, 15.03:1 on #202124)
      aff: okHex(0.680, 0.155, H_AFF),   // #5898F6 High-contrast Aff Cobalt (6.78:1 on #0C0B08, 5.55:1 on #202124)
      neg: okHex(0.700, 0.150, H_NEG),   // #E97D46 High-contrast Neg Terracotta (7.02:1 on #0C0B08, 5.74:1 on #202124)
    },
  };
}

function brandContrastChecks(brand) {
  return [
    ['brand.light.crown / Warm Paper', brand.light.crown, brand.light.bg, 7.0],
    ['brand.light.aff / Warm Paper', brand.light.aff, brand.light.bg, 4.5],
    ['brand.light.neg / Warm Paper', brand.light.neg, brand.light.bg, 4.5],
    ['brand.dark.crown / Warm Obsidian', brand.dark.crown, brand.dark.bg, 7.0],
    ['brand.dark.aff / Warm Obsidian', brand.dark.aff, brand.dark.bg, 4.5],
    ['brand.dark.neg / Warm Obsidian', brand.dark.neg, brand.dark.bg, 4.5],
    ['brand.dark.crown / Dark Browser Tab', brand.dark.crown, brand.dark.tab_bg, 7.0],
    ['brand.dark.aff / Dark Browser Tab', brand.dark.aff, brand.dark.tab_bg, 4.5],
    ['brand.dark.neg / Dark Browser Tab', brand.dark.neg, brand.dark.tab_bg, 4.5],
  ];
}

function contrastChecks(name, p) {
  return [
    [`${name}.text_main / bg_surface`, p.text_main, p.bg_surface, 7.0],
    [`${name}.text_sec / bg_surface`, p.text_sec, p.bg_surface, 7.0],
    [`${name}.text_main / bg_root`, p.text_main, p.bg_root, 7.0],
    [`${name}.text_muted / bg_surface`, p.text_muted, p.bg_surface, 4.5],
    [`${name}.text_dim / bg_surface`, p.text_dim, p.bg_surface, 4.5],
    [`${name}.text_subtle / bg_surface`, p.text_subtle, p.bg_surface, 4.5],
    [`${name}.cta_fg / cta_bg`, p.cta_fg, p.cta_bg, 7.0],
    [`${name}.aff.text / aff.bg`, p.aff.text, p.aff.bg, 4.5],
    [`${name}.aff.tag_fg / aff.tag_bg`, p.aff.tag_fg, p.aff.tag_bg, 4.5],
    [`${name}.aff.hdr_text / bg_surface`, p.aff.hdr_text, p.bg_surface, 4.5],
    [`${name}.neg.text / neg.bg`, p.neg.text, p.neg.bg, 4.5],
    [`${name}.neg.tag_fg / neg.tag_bg`, p.neg.tag_fg, p.neg.tag_bg, 4.5],
    [`${name}.neg.hdr_text / bg_surface`, p.neg.hdr_text, p.bg_surface, 4.5],
    [`${name}.judge.text / judge.bg`, p.judge.text, p.judge.bg, 4.5],
    [`${name}.judge.tag_fg / judge.tag_bg`, p.judge.tag_fg, p.judge.tag_bg, 4.5],
    [`${name}.judge.hdr_text / bg_surface`, p.judge.hdr_text, p.bg_surface, 4.5],
    [`${name}.ok.text / ok.bg`, p.ok.text, p.ok.bg, 4.5],
    [`${name}.warn.text / warn.bg`, p.warn.text, p.warn.bg, 4.5],
    [`${name}.danger.text / danger.bg`, p.danger.text, p.danger.bg, 4.5],
  ];
}

function parseThemeBlock(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  const e = src.indexOf(endMarker, s);
  if (s === -1 || e === -1) {
    throw new Error(`Could not locate block ${startMarker} .. ${endMarker} in blood/theme.blood`);
  }
  const block = src.slice(s, e);
  const map = {};
  const scalarRe = /^\s*([a-z_]+):\s*rgb\(0x([0-9A-Fa-f]{6})u32\)\s*$/gm;
  for (const m of block.matchAll(scalarRe)) {
    map[m[1]] = '#' + m[2].toUpperCase();
  }
  for (const group of ['aff', 'neg', 'judge']) {
    const gm = block.match(new RegExp(`${group}:\\s*SideColors\\s*\\{([\\s\\S]*?)\\}`));
    if (!gm) throw new Error(`Missing SideColors group ${group}`);
    map[group] = {};
    for (const fm of gm[1].matchAll(/([a-z_]+):\s*rgb\(0x([0-9A-Fa-f]{6})u32\)/g)) {
      map[group][fm[1]] = '#' + fm[2].toUpperCase();
    }
  }
  for (const group of ['ok', 'warn', 'danger']) {
    const gm = block.match(new RegExp(`${group}:\\s*BadgeColors\\s*\\{([\\s\\S]*?)\\}`));
    if (!gm) throw new Error(`Missing BadgeColors group ${group}`);
    map[group] = {};
    for (const fm of gm[1].matchAll(/([a-z_]+):\s*rgb\(0x([0-9A-Fa-f]{6})u32\)/g)) {
      map[group][fm[1]] = '#' + fm[2].toUpperCase();
    }
  }
  return map;
}

function diffTokens(label, expected, actual, out) {
  for (const [k, v] of Object.entries(expected)) {
    if (typeof v === 'string') {
      if (actual[k] !== v) {
        out.push(`${label}.${k}: expected ${v}, found ${actual[k] ?? '(missing)'}`);
      }
    } else {
      for (const [sk, sv] of Object.entries(v)) {
        if (actual[k]?.[sk] !== sv) {
          out.push(`${label}.${k}.${sk}: expected ${sv}, found ${actual[k]?.[sk] ?? '(missing)'}`);
        }
      }
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const palettes = buildPalettes();

  if (args.includes('--json')) {
    console.log(JSON.stringify(palettes, null, 2));
    process.exit(0);
  }

  if (args.includes('--check')) {
    const brand = buildBrandTokens();
    const checks = [
      ...contrastChecks('light', palettes.light),
      ...contrastChecks('dark', palettes.dark),
      ...brandContrastChecks(brand),
    ];
    const failures = [];
    for (const [label, fg, bg, minRatio] of checks) {
      const ratio = cr(fg, bg);
      const pass = ratio >= minRatio;
      const tag = minRatio >= 7.0 ? 'AAA' : 'AA';
      if (!pass) {
        failures.push(`FAIL [${tag}] ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (need >= ${minRatio.toFixed(1)}:1)`);
      }
    }

    // Verify zero drift against blood/theme.blood
    const themeSrc = fs.readFileSync(path.join(ROOT, 'blood/theme.blood'), 'utf8');
    const darkActual = parseThemeBlock(themeSrc, 'if is_dark {', '    Palette {');
    const lightActual = parseThemeBlock(themeSrc, '    Palette {', 'fn make_ctx(');
    const drift = [];
    diffTokens('dark', palettes.dark, darkActual, drift);
    diffTokens('light', palettes.light, lightActual, drift);

    // Verify zero brand color/geometry drift across all 6 brand mark sources
    for (const relPath of [
      'web/public/favicon.svg',
      'blood/export_svg.blood',
      'assets/readme/hero-light.svg',
      'assets/readme/hero-dark.svg',
      'promo/render_video.mjs',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      for (const [part, d] of Object.entries(OPTION_C_PATHS)) {
        if (!src.includes(d)) {
          drift.push(`${relPath} missing Option C ${part} path (${d})`);
        }
      }
      if (/#09090B|#27272A/i.test(src)) {
        drift.push(`${relPath} retains legacy cool-zinc token (#09090B / #27272A)`);
      }
    }
    const faviconSrc = fs.readFileSync(path.join(ROOT, 'web/public/favicon.svg'), 'utf8');
    for (const [label, hex] of [
      ['brand.light.crown', brand.light.crown],
      ['brand.light.aff', brand.light.aff],
      ['brand.light.neg', brand.light.neg],
      ['brand.dark.crown', brand.dark.crown],
      ['brand.dark.aff', brand.dark.aff],
      ['brand.dark.neg', brand.dark.neg],
    ]) {
      if (!faviconSrc.toUpperCase().includes(hex)) {
        drift.push(`favicon.svg missing ${label} token ${hex}`);
      }
    }

    if (failures.length > 0 || drift.length > 0) {
      for (const f of failures) console.error(f);
      for (const d of drift) console.error(`DRIFT ${d}`);
      process.exit(1);
    }

    const darkAffTag = cr(palettes.dark.aff.tag_fg, palettes.dark.aff.tag_bg).toFixed(2);
    const darkNegTag = cr(palettes.dark.neg.tag_fg, palettes.dark.neg.tag_bg).toFixed(2);
    const lightMain = cr(palettes.light.text_main, palettes.light.bg_surface).toFixed(2);
    const lightSec = cr(palettes.light.text_sec, palettes.light.bg_surface).toFixed(2);
    const darkMain = cr(palettes.dark.text_main, palettes.dark.bg_surface).toFixed(2);
    const darkSec = cr(palettes.dark.text_sec, palettes.dark.bg_surface).toFixed(2);
    console.log(
      `OK: ${checks.length}/${checks.length} WCAG 2.1 AA/AAA checks passed, 0 drift vs blood/theme.blood & brand SVGs ` +
      `(light main=${lightMain}:1 sec=${lightSec}:1; dark main=${darkMain}:1 sec=${darkSec}:1 aff.tag=${darkAffTag}:1 neg.tag=${darkNegTag}:1)`
    );
    process.exit(0);
  }

  console.log(JSON.stringify(palettes, null, 2));
}
