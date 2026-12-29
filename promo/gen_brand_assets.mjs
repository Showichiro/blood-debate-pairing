import path from 'node:path';
import { chromium } from './node_modules/playwright-core/index.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const outDir = path.join(rootDir, 'web', 'public');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Option A: Pairing Matrix "T" (rounded container for favicon)
const markRoundedSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" width="100%" height="100%">
  <rect x="1" y="1" width="62" height="62" rx="14" fill="#09090B" stroke="#27272A" stroke-width="2"/>
  <rect x="13" y="14" width="38" height="8" rx="2.5" fill="#F4F4F5"/>
  <rect x="28" y="21" width="8" height="29" rx="2.5" fill="#F4F4F5"/>
  <rect x="13" y="27" width="10" height="9" rx="2" fill="#52525B"/>
  <rect x="41" y="27" width="10" height="9" rx="2" fill="#52525B"/>
  <rect x="13" y="40" width="10" height="9" rx="2" fill="#3F3F46"/>
  <rect x="41" y="40" width="10" height="9" rx="2" fill="#3F3F46"/>
</svg>`;

// Solid full-bleed square version for iOS Apple Touch Icon & PWA icons (no transparent outer corners)
const markFullBleedSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" width="100%" height="100%">
  <rect x="0" y="0" width="64" height="64" fill="#09090B"/>
  <rect x="13" y="14" width="38" height="8" rx="2.5" fill="#F4F4F5"/>
  <rect x="28" y="21" width="8" height="29" rx="2.5" fill="#F4F4F5"/>
  <rect x="13" y="27" width="10" height="9" rx="2" fill="#52525B"/>
  <rect x="41" y="27" width="10" height="9" rx="2" fill="#52525B"/>
  <rect x="13" y="40" width="10" height="9" rx="2" fill="#3F3F46"/>
  <rect x="41" y="40" width="10" height="9" rx="2" fill="#3F3F46"/>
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
    background: #F7F7F5;
    color: #111113;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Yu Gothic UI", "Meiryo", "Noto Sans JP", sans-serif;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 630px;
    background:
      radial-gradient(700px 460px at 82% 45%, rgba(255, 255, 255, 0.72), transparent 72%),
      linear-gradient(to right, rgba(17, 17, 19, 0.04) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(17, 17, 19, 0.04) 1px, transparent 1px),
      #F7F7F5;
    background-size: 100% 100%, 60px 60px, 60px 60px, 100% 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 60px 68px;
    border: 1px solid #E4E4DE;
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
    filter: drop-shadow(0 8px 18px rgba(17, 17, 19, 0.14));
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
    color: #111113;
  }
  .brand-sub {
    font-size: 18px;
    font-weight: 500;
    color: #52525B;
    line-height: 1.2;
  }
  .headline {
    font-size: 46px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: -0.025em;
    color: #111113;
  }
  .subtitle {
    font-size: 21px;
    font-weight: 400;
    line-height: 1.55;
    color: #52525B;
    max-width: 500px;
  }
  .url {
    font-family: ui-monospace, "Cascadia Mono", "SFMono-Regular", Menlo, monospace;
    font-size: 16px;
    color: #52525B;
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
    background: #FFFFFF;
    border: 1px solid #DCDCD6;
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 16px 40px rgba(17, 17, 19, 0.07);
  }
  .card-hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 22px;
    border-bottom: 1px solid #ECECE7;
    background: #FAFAF8;
  }
  .round-title {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .round-name {
    font-size: 19px;
    font-weight: 700;
    color: #111113;
    letter-spacing: -0.01em;
  }
  .round-meta {
    font-size: 13px;
    color: #52525B;
    font-variant-numeric: tabular-nums;
  }
  .ok-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 8px;
    background: #ECFDF5;
    border: 1px solid #A7F3D0;
    color: #047857;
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
    border-bottom: 1px solid #ECECE7;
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
    color: #52525B;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .row-judge {
    font-size: 13px;
    color: #52525B;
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
    background: #EFF6FF;
    border: 1px solid #BFDBFE;
    color: #1E3A8A;
  }
  .chip-neg {
    background: #FFF7ED;
    border: 1px solid #FED7AA;
    color: #7C2D12;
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
    color: #FFFFFF;
    flex: 0 0 36px;
  }
  .pill-aff { background: #1D4ED8; }
  .pill-neg { background: #C2410C; }
  .vs {
    font-size: 12px;
    color: #71717A;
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
    background: #FFFFFF;
    border: 1px solid #DCDCD6;
    color: #3F3F46;
    font-size: 13px;
    font-weight: 500;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="left">
      <div class="brand">
        <div class="icon-box">${markRoundedSvg}</div>
        <div class="brand-text">
          <div class="brand-name">Tabula</div>
          <div class="brand-sub">ディベート対戦表</div>
        </div>
      </div>
      <div class="headline">大会も練習会も、<br>もっと気軽に。</div>
      <div class="subtitle">運営のノウハウをアルゴリズム化。<br>作成から配布まで、ワンストップで。</div>
      <div class="url">showichiro.github.io/blood-debate-pairing</div>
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
  // 1. favicon-32.png (transparent outer corners around rounded rect)
  {
    const ctx = await browser.newContext({ viewport: { width: 32, height: 32 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markRoundedSvg, 32));
    await page.screenshot({ path: path.join(outDir, 'favicon-32.png'), omitBackground: true });
    await ctx.close();
    console.log('wrote web/public/favicon-32.png');
  }

  // 2. apple-touch-icon.png (180x180 solid full-bleed #09090B)
  {
    const ctx = await browser.newContext({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markFullBleedSvg, 180));
    await page.screenshot({ path: path.join(outDir, 'apple-touch-icon.png'), omitBackground: false });
    await ctx.close();
    console.log('wrote web/public/apple-touch-icon.png');
  }

  // 3. icon-192.png & icon-512.png (solid full-bleed #09090B)
  for (const size of [192, 512]) {
    const ctx = await browser.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.setContent(iconHtml(markFullBleedSvg, size));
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
