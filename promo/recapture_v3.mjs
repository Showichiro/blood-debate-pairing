import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const capDir = path.join(__dirname, 'captures');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const teamsText = ['早稲田A', '早稲田B', '慶應A', '慶應B', '東大A', '上智A'].join('\n');
const judgesText = ['佐藤', '鈴木', '高橋', '田中'].join('\n');

const server = spawn(process.execPath, ['serve-web.mjs'], {
  cwd: rootDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, 2000);
  server.stdout.on('data', (chunk) => {
    const s = chunk.toString();
    process.stdout.write('[serve] ' + s);
    if (s.includes('4174') || s.includes('http')) {
      clearTimeout(timer);
      setTimeout(resolve, 350);
    }
  });
  server.stderr.on('data', (chunk) => process.stderr.write('[serve err] ' + chunk.toString()));
  server.on('error', reject);
});

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox'],
});

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });
  await context.addInitScript(() => {
    window.__copiedText = '';
    const orig = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText.bind(navigator.clipboard)
      : null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedText = String(text);
          if (orig) {
            try { await orig(text); } catch {}
          }
        },
      },
    });
  });

  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // 1. Open 自分の大会を始める modal
  await page.getByRole('button', { name: '自分の大会を始める' }).click({ force: true });
  await page.waitForSelector('#start-modal:not([hidden])');
  await page.fill('#st-teams', teamsText);
  await page.fill('#st-judges', judgesText);
  await page.evaluate(() => {
    // Blur so no blinking cursor or focus ring distracts
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const t = document.getElementById('st-teams');
    const j = document.getElementById('st-judges');
    if (t) t.scrollTop = 0;
    if (j) j.scrollTop = 0;
  });
  await page.waitForTimeout(350);

  const startBoxes = await page.evaluate(() => {
    const p = document.querySelector('#start-modal .mm-panel')?.getBoundingClientRect();
    const b = document.getElementById('st-apply')?.getBoundingClientRect();
    return {
      panel: p ? { x: p.x, y: p.y, w: p.width, h: p.height } : null,
      apply: b ? { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 } : null,
    };
  });
  console.log('v3_01 boxes:', JSON.stringify(startBoxes));
  await page.screenshot({ path: path.join(capDir, 'v3_01_start_modal.png') });

  // 2. Submit -> enter own tournament -> create schedule
  await page.click('#st-apply');
  await page.waitForSelector('#start-modal', { state: 'hidden' });
  await page.waitForTimeout(500);

  // Switch to 対戦表 tab and click 対戦表を自動生成する (safe regardless of マスタ scroll height)
  await page.getByRole('button', { name: '対戦表', exact: true }).click({ force: true });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '対戦表を自動生成する', exact: true }).click({ force: true });
  await page.waitForTimeout(900);

  // Wait for any toast like 保存済み to fade out or dismiss it so schedule screenshot is ultra clean
  await page.waitForTimeout(800);
  const dismissBtn = page.getByRole('button', { name: '×' });
  if (await dismissBtn.count() > 0) {
    await dismissBtn.first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
  }

  const schedInfo = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('#access button')].map(b => b.getAttribute('aria-label') || b.textContent || '');
    const toastHidden = document.getElementById('toast')?.hidden;
    return { toastHidden, btns: btns.slice(0, 30) };
  });
  console.log('v3_02 info:', JSON.stringify(schedInfo));
  await page.screenshot({ path: path.join(capDir, 'v3_02_schedule_own.png') });

  // 3. Open Share sheet
  await page.getByRole('button', { name: '共有' }).click({ force: true });
  await page.waitForSelector('#share-sheet:not([hidden])');
  await page.evaluate(() => {
    const panel = document.querySelector('#share-sheet .sh-panel');
    if (panel) panel.scrollTop = 0;
    const pre = document.getElementById('sh-preview');
    if (pre) pre.scrollTop = 0;
  });
  await page.waitForTimeout(400);

  const shareBoxes = await page.evaluate(() => {
    const p = document.querySelector('#share-sheet .sh-panel')?.getBoundingClientRect();
    const lv = document.getElementById('sh-link-view')?.getBoundingClientRect();
    return {
      panel: p ? { x: p.x, y: p.y, w: p.width, h: p.height } : null,
      linkView: lv ? { x: lv.x, y: lv.y, w: lv.width, h: lv.height, cx: lv.x + lv.width / 2, cy: lv.y + lv.height / 2 } : null,
    };
  });
  console.log('v3_03 boxes:', JSON.stringify(shareBoxes));
  await page.screenshot({ path: path.join(capDir, 'v3_03_share_own.png') });

  // Extract #view=... URL
  await page.click('#sh-link-view');
  await page.waitForTimeout(500);
  const viewUrl = await page.evaluate(() => window.__copiedText);
  console.log('Captured #view URL length:', viewUrl.length, 'prefix:', viewUrl.slice(0, 60));
  if (!viewUrl.includes('#view=')) {
    throw new Error('Failed to capture #view= URL: ' + viewUrl);
  }

  // 4. Open #view=... in a fresh page
  const viewerCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });
  const viewerPage = await viewerCtx.newPage();
  await viewerPage.goto(viewUrl, { waitUntil: 'networkidle' });
  await viewerPage.waitForTimeout(1400);
  await viewerPage.screenshot({ path: path.join(capDir, 'v3_04_viewer_own.png') });
  console.log('Saved v3_04_viewer_own.png');
  await viewerCtx.close();
} finally {
  await browser.close();
  server.kill();
}
