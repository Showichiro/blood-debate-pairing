import path from 'node:path';
import { chromium } from './node_modules/playwright-core/index.mjs';
import { buildPalettes, buildBrandTokens, OPTION_C_PATHS } from '../scripts/palette.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const outDir = path.join(rootDir, 'web', 'public');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const { light } = buildPalettes();
const brand = buildBrandTokens().light;

// Option C: Editorial Swiss Tabula Seal (transparent outer canvas for 32px favicon & OGP lockup)
const markSealSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" role="img" aria-label="Tabula">
  <title>Tabula</title>
  <path fill="${brand.crown}" d="${OPTION_C_PATHS.crown}"/>
  <path fill="${brand.aff}" d="${OPTION_C_PATHS.aff}"/>
  <path fill="${brand.neg}" d="${OPTION_C_PATHS.neg}"/>
</svg>`;

// Opaque Warm Paper (#F7F6F3) full-bleed square tile for iOS Apple Touch Icon & PWA icons.
// translate(8,8) scale(0.75) frames the r=28 seal at 42/64 (65.625%) inside squircle/circle safe zones
// while keeping all negative-space "T" straight edges on exact integers (23, 29, 35 in 64x64).
const markTileSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" role="img" aria-label="Tabula">
  <title>Tabula</title>
  <rect x="0" y="0" width="64" height="64" fill="${brand.bg}"/>
  <g transform="translate(8, 8) scale(0.75)">
    <path fill="${brand.crown}" d="${OPTION_C_PATHS.crown}"/>
    <path fill="${brand.aff}" d="${OPTION_C_PATHS.aff}"/>
    <path fill="${brand.neg}" d="${OPTION_C_PATHS.neg}"/>
  </g>
</svg>`;

const ogpHtml = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: ${light.bg_root};
    color: ${light.text_main};
    font-family: "Inter", "IBM Plex Sans JP", -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Yu Gothic UI", "Meiryo", "Noto Sans JP", sans-serif;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 630px;
    background:
      radial-gradient(700px 460px at 82% 45%, rgba(255, 255, 255, 0.72), transparent 72%),
      linear-gradient(to right, rgba(19, 17, 15, 0.038) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(19, 17, 15, 0.038) 1px, transparent 1px),
      ${light.bg_root};
    background-size: 100% 100%, 60px 60px, 60px 60px, 100% 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 60px 68px;
    border: 1px solid ${light.border};
  }
  .left {
    width: 540px;
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .icon-box {
    width: 68px;
    height: 68px;
    flex: 0 0 68px;
  }
  .brand-text {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .brand-name {
    font-size: 36px;
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1.05;
    color: ${light.text_main};
  }
  .brand-sub {
    font-size: 18px;
    font-weight: 500;
    color: ${light.text_sec};
    line-height: 1.2;
  }
  .headline {
    font-size: 46px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: -0.025em;
    color: ${light.text_main};
  }
  .subtitle {
    font-size: 21px;
    font-weight: 400;
    line-height: 1.55;
    color: ${light.text_sec};
    max-width: 500px;
  }
  .url {
    font-family: ui-monospace, "Cascadia Mono", "SFMono-Regular", Menlo, monospace;
    font-size: 16px;
    color: ${light.text_sec};
    letter-spacing: 0.01em;
    margin-top: 6px;
  }
  .right {
    width: 486px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .card {
    background: ${light.bg_surface};
    border: 1px solid ${light.border};
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 16px 40px rgba(19, 17, 15, 0.07);
  }
  .card-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 22px;
    border-bottom: 1px solid ${light.border_divider};
    background: ${light.bg_pill_subtle};
  }
  .round-title {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .round-name {
    font-size: 19px;
    font-weight: 700;
    color: ${light.text_main};
    letter-spacing: -0.01em;
  }
  .round-meta {
    font-size: 13px;
    color: ${light.text_sec};
    font-variant-numeric: tabular-nums;
  }
  .ok-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 8px;
    background: ${light.ok.bg};
    border: 1px solid ${light.ok.border};
    color: ${light.ok.text};
    font-size: 14px;
    font-weight: 600;
    line-height: 1;
  }
  .rows {
    display: flex;
    flex-direction: column;
  }
  .row {
    padding: 16px 22px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-bottom: 1px solid ${light.border_divider};
  }
  .row:last-child {
    border-bottom: 0;
  }
  .row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .match-room {
    font-family: ui-monospace, "Cascadia Mono", "SFMono-Regular", Menlo, monospace;
    font-size: 13px;
    color: ${light.text_sec};
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .row-judge {
    font-size: 13px;
    color: ${light.text_sec};
    font-weight: 500;
  }
  .match-teams {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .team-chip {
    flex: 1 1 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 16px;
    font-weight: 600;
    min-width: 0;
  }
  .chip-aff {
    background: ${light.aff.bg};
    border: 1px solid ${light.aff.border};
    color: ${light.aff.text};
  }
  .chip-neg {
    background: ${light.neg.bg};
    border: 1px solid ${light.neg.border};
    color: ${light.neg.text};
  }
  .pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 22px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: ${light.aff.tag_fg};
    flex: 0 0 36px;
  }
  .pill-aff { background: ${light.aff.tag_bg}; }
  .pill-neg { background: ${light.neg.tag_bg}; }
  .vs {
    font-size: 12px;
    color: ${light.text_dim};
    font-weight: 600;
    flex: 0 0 auto;
  }
  .mini-tags {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }
  .mini-tag {
    padding: 7px 13px;
    border-radius: 8px;
    background: ${light.bg_surface};
    border: 1px solid ${light.border};
    color: ${light.cta_prs};
    font-size: 13px;
    font-weight: 500;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="left">
      <div class="brand">
        <div class="icon-box">${markSealSvg}</div>
        <div class="brand-text">
          <div class="brand-name">Tabula</div>
          <div class="brand-sub">ディベート対戦表</div>
        </div>
      </div>
      <div class="headline">大会も練習会も、<br>もっと気軽に。</div>
      <div class="subtitle">運営のノウハウをアルゴリズム化。<br>作成から配布まで、ワンストップで。</div>
      <div class="url">tabula.showichiro.dev</div>
    </div>

    <div class="right">
      <div class="card">
        <div class="card-hdr">
          <div class="round-title">
            <span class="round-name">Round 1</span>
            <span class="round-meta">3試合</span>
          </div>
          <div class="ok-pill">✓ 制約 OK</div>
        </div>
        <div class="rows">
          <div class="row">
            <div class="row-top">
              <span class="match-room">Room 1</span>
              <span class="row-judge">J: 田中</span>
            </div>
            <div class="match-teams">
              <div class="team-chip chip-aff"><span class="pill pill-aff">Aff</span><span>早稲田A</span></div>
              <span class="vs">vs</span>
              <div class="team-chip chip-neg"><span class="pill pill-neg">Neg</span><span>慶應A</span></div>
            </div>
          </div>
          <div class="row">
            <div class="row-top">
              <span class="match-room">Room 2</span>
              <span class="row-judge">J: 佐藤</span>
            </div>
            <div class="match-teams">
              <div class="team-chip chip-aff"><span class="pill pill-aff">Aff</span><span>慶應B</span></div>
              <span class="vs">vs</span>
              <div class="team-chip chip-neg"><span class="pill pill-neg">Neg</span><span>東大A</span></div>
            </div>
          </div>
          <div class="row">
            <div class="row-top">
              <span class="match-room">Room 3</span>
              <span class="row-judge">J: 高橋</span>
            </div>
            <div class="match-teams">
              <div class="team-chip chip-aff"><span class="pill pill-aff">Aff</span><span>早稲田B</span></div>
              <span class="vs">vs</span>
              <div class="team-chip chip-neg"><span class="pill pill-neg">Neg</span><span>上智A</span></div>
            </div>
          </div>
        </div>
      </div>
      <div class="mini-tags">
        <span class="mini-tag">自動最適化</span>
        <span class="mini-tag">URL共有</span>
        <span class="mini-tag">サーバーレス</span>
      </div>
    </div>
  </div>
</body>
</html>`;

function iconHtml(svg, size) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:${size}px;height:${size}px;overflow:hidden;background:transparent}</style></head><body>${svg}</body></html>`;
}

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox'],
});

try {
  // 1. favicon-32.png (transparent outer canvas around Option C Swiss circular seal)
  {
    const ctx = await browser.newContext({ viewport: { width: 32, height: 32 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markSealSvg, 32));
    await page.screenshot({ path: path.join(outDir, 'favicon-32.png'), omitBackground: true });
    await ctx.close();
    console.log('wrote web/public/favicon-32.png');
  }

  // 2. apple-touch-icon.png (180x180 opaque Warm Paper #F7F6F3 + Option C seal)
  {
    const ctx = await browser.newContext({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markTileSvg, 180));
    await page.screenshot({ path: path.join(outDir, 'apple-touch-icon.png'), omitBackground: false });
    await ctx.close();
    console.log('wrote web/public/apple-touch-icon.png');
  }

  // 3. icon-192.png & icon-512.png (opaque Warm Paper #F7F6F3 + Option C seal)
  for (const size of [192, 512]) {
    const ctx = await browser.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markTileSvg, size));
    await page.screenshot({ path: path.join(outDir, `icon-${size}.png`), omitBackground: false });
    await ctx.close();
    console.log(`wrote web/public/icon-${size}.png`);
  }

  // 4. ogp.png (1200x630)
  {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(ogpHtml, { waitUntil: 'load' });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, 'ogp.png'), omitBackground: false });
    await ctx.close();
    console.log('wrote web/public/ogp.png');
  }
} finally {
  await browser.close();
}
