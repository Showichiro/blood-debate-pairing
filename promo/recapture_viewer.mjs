import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(__dirname, 'captures', '08_viewer_locked.png');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Start serve-web.mjs
const server = spawn(process.execPath, ['serve-web.mjs'], {
  cwd: rootDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => resolve(), 2000);
  server.stdout.on('data', (chunk) => {
    const s = chunk.toString();
    process.stdout.write('[serve] ' + s);
    if (s.includes('4174') || s.includes('http')) {
      clearTimeout(timer);
      setTimeout(resolve, 300);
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
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4174/?mode=view', { waitUntil: 'networkidle' });
  // Wait for Wasm surface to finish first paint
  await page.waitForTimeout(1200);
  await page.screenshot({ path: outFile });
  console.log('Saved clean locked viewer capture:', outFile);
} finally {
  await browser.close();
  server.kill();
}
