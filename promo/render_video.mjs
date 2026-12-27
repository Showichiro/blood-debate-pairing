import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import ffmpegPath from 'ffmpeg-static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const capDir = path.join(__dirname, 'captures');
const audioPath = path.join(__dirname, 'audio.wav');
const outMp4 = path.join(__dirname, 'tabula-promo-vertical.mp4');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const FPS = 30;
const DURATION = 30.0;
const TOTAL_FRAMES = FPS * DURATION; // 900

function loadDataUri(file) {
  const buf = fs.readFileSync(path.join(capDir, file));
  return 'data:image/png;base64,' + buf.toString('base64');
}

const imgs = {
  s01: loadDataUri('01_start_modal.png'),
  s02: loadDataUri('02_master_aff.png'),
  s03: loadDataUri('03_schedule_before.png'),
  s04: loadDataUri('04_schedule_after.png'),
  s05: loadDataUri('05_schedule_locked.png'),
  s06: loadDataUri('06_settings_history.png'),
  s07: loadDataUri('07_share_sheet.png'),
  s08: loadDataUri('08_viewer_locked.png'),
};

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background: #09090B;
    color: #F4F4F5;
    font-family: "Yu Gothic UI", "Meiryo", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative;
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background: #09090B;
  }
  /* Subtle top ambient monochrome glow */
  #ambient {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 900px 640px at 50% 8%, rgba(255,255,255,0.055), rgba(255,255,255,0) 70%);
    pointer-events: none;
  }
  /* Emerald ambient pulse on 自動生成 snap */
  #emerald-glow {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle 680px at 50% 56%, rgba(52,211,153,0.18), rgba(16,185,129,0.06) 42%, rgba(0,0,0,0) 72%);
    opacity: 0;
    pointer-events: none;
  }
  /* Opening hook */
  #opening {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    opacity: 0;
    pointer-events: none;
  }
  #opening .kicker {
    font-size: 26px;
    font-weight: 600;
    letter-spacing: 0.42em;
    color: #71717A;
    margin-bottom: 34px;
    padding-left: 0.42em;
  }
  #opening .hook-line {
    font-size: 74px;
    font-weight: 700;
    line-height: 1.32;
    letter-spacing: -0.02em;
    color: #F4F4F5;
  }
  /* Safe-zone headline above phone (y = 140..280px) */
  #headline-wrap {
    position: absolute;
    left: 60px;
    right: 60px;
    top: 164px;
    height: 120px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    opacity: 0;
    pointer-events: none;
  }
  #headline {
    font-size: 56px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #F4F4F5;
    text-shadow: 0 2px 24px rgba(0,0,0,0.45);
  }
  /* Phone mockup */
  #phone-wrap {
    position: absolute;
    left: 50%;
    top: 334px;
    width: 676px;
    height: 1463px;
    margin-left: -338px;
    transform-origin: center center;
    opacity: 0;
    will-change: transform, opacity;
  }
  #phone-frame {
    position: relative;
    width: 676px;
    height: 1463px;
    border-radius: 50px;
    background: #0E0E10;
    border: 2px solid #2A2A32;
    box-shadow:
      0 0 0 1px rgba(255,255,255,0.04) inset,
      0 32px 96px rgba(0,0,0,0.75),
      0 0 120px rgba(255,255,255,0.025);
    overflow: hidden;
  }
  #phone-screen {
    position: absolute;
    inset: 0;
    border-radius: 48px;
    overflow: hidden;
    background: #0E0E10;
  }
  .screen-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    opacity: 0;
    will-change: opacity, transform;
  }
  /* Crisp subtle white flash inside screen on 自動生成 snap */
  #snap-flash {
    position: absolute;
    inset: 0;
    background: #FFFFFF;
    opacity: 0;
    pointer-events: none;
  }
  /* Animated white tap ripple ring over 自動生成 button (~x=18%, y=21.6%) */
  #tap-ripple {
    position: absolute;
    left: 18%;
    top: 21.6%;
    width: 140px;
    height: 140px;
    margin-left: -70px;
    margin-top: -70px;
    border-radius: 999px;
    border: 4px solid rgba(255,255,255,0.95);
    background: rgba(255,255,255,0.22);
    box-shadow: 0 0 32px rgba(255,255,255,0.45);
    opacity: 0;
    transform: scale(0.2);
    pointer-events: none;
  }
  #tap-dot {
    position: absolute;
    left: 18%;
    top: 21.6%;
    width: 28px;
    height: 28px;
    margin-left: -14px;
    margin-top: -14px;
    border-radius: 999px;
    background: #FFFFFF;
    box-shadow: 0 0 18px rgba(255,255,255,0.8);
    opacity: 0;
    transform: scale(0.4);
    pointer-events: none;
  }
  /* End card */
  #endcard {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    opacity: 0;
    pointer-events: none;
  }
  #endcard .brand {
    font-size: 108px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #F4F4F5;
    line-height: 1.05;
  }
  #endcard .sub {
    font-size: 36px;
    font-weight: 500;
    color: #A1A1AA;
    margin-top: 18px;
    letter-spacing: 0.04em;
  }
  #endcard .tagline {
    font-size: 40px;
    font-weight: 600;
    color: #E4E4E7;
    margin-top: 54px;
    letter-spacing: -0.01em;
  }
  #endcard .url {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 26px;
    color: #71717A;
    margin-top: 38px;
    letter-spacing: 0.02em;
  }
  /* Hairline top sheen on phone frame */
  #phone-sheen {
    position: absolute;
    inset: 0;
    border-radius: 48px;
    border: 1px solid rgba(255,255,255,0.07);
    pointer-events: none;
  }
  /* Subtle bottom vignette so screen feels anchored */
  #bottom-fade {
    position: absolute;
    left: 0; right: 0; bottom: 0;
    height: 160px;
    background: linear-gradient(to top, #09090B 0%, rgba(9,9,11,0) 100%);
    pointer-events: none;
  }
</style>
</head>
<body>
<div id="stage">
  <div id="ambient"></div>
  <div id="emerald-glow"></div>

  <div id="opening">
    <div class="kicker">TABULA</div>
    <div class="hook-line" id="hook1">大会も練習会も、</div>
    <div class="hook-line" id="hook2">もっと気軽に。</div>
  </div>

  <div id="headline-wrap">
    <div id="headline"></div>
  </div>

  <div id="phone-wrap">
    <div id="phone-frame">
      <div id="phone-screen">
        <img class="screen-img" id="s01" src="${imgs.s01}">
        <img class="screen-img" id="s02" src="${imgs.s02}">
        <img class="screen-img" id="s03" src="${imgs.s03}">
        <img class="screen-img" id="s04" src="${imgs.s04}">
        <img class="screen-img" id="s05" src="${imgs.s05}">
        <img class="screen-img" id="s06" src="${imgs.s06}">
        <img class="screen-img" id="s07" src="${imgs.s07}">
        <img class="screen-img" id="s08" src="${imgs.s08}">
        <div id="snap-flash"></div>
        <div id="tap-ripple"></div>
        <div id="tap-dot"></div>
      </div>
      <div id="phone-sheen"></div>
    </div>
  </div>

  <div id="endcard">
    <div class="brand">Tabula</div>
    <div class="sub">ディベート対戦表</div>
    <div class="tagline">作成から配布まで、ワンストップで。</div>
    <div class="url">showichiro.github.io/blood-debate-pairing</div>
  </div>

  <div id="bottom-fade"></div>
</div>
<script>
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeOutQuart = (x) => 1 - Math.pow(1 - clamp(x), 4);
const easeInOutCubic = (x) => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const el = (id) => document.getElementById(id);
const imgIds = ['s01','s02','s03','s04','s05','s06','s07','s08'];

function setHeadline(text, opacity, y = 0) {
  const w = el('headline-wrap');
  const h = el('headline');
  if (h.textContent !== text) h.textContent = text;
  w.style.opacity = opacity.toFixed(4);
  w.style.transform = 'translateY(' + y.toFixed(2) + 'px)';
}

function setOnly(activeMap) {
  for (const id of imgIds) {
    const info = activeMap[id];
    const node = el(id);
    if (!info) {
      node.style.opacity = '0';
      node.style.transform = 'translateX(0px)';
    } else {
      node.style.opacity = (info.o ?? 1).toFixed(4);
      node.style.transform = info.t || 'translateX(0px)';
    }
  }
}

window.renderFrame = function(frame) {
  const t = frame / ${FPS};

  // Reset transient overlays
  el('emerald-glow').style.opacity = '0';
  el('snap-flash').style.opacity = '0';
  el('tap-ripple').style.opacity = '0';
  el('tap-dot').style.opacity = '0';
  el('opening').style.opacity = '0';
  el('endcard').style.opacity = '0';

  // 1. Opening Hook (0:00 - 0:04)
  if (t < 4.0) {
    const fadeOut = 1 - easeInOutCubic((t - 3.35) / 0.55);
    const in1 = easeOutCubic((t - 0.15) / 0.7);
    const in2 = easeOutCubic((t - 0.65) / 0.75);
    el('opening').style.opacity = fadeOut.toFixed(4);
    el('opening').style.transform = 'translateY(' + ((1 - fadeOut) * -24).toFixed(2) + 'px)';
    el('hook1').style.opacity = in1.toFixed(4);
    el('hook1').style.transform = 'translateY(' + ((1 - in1) * 32).toFixed(2) + 'px)';
    el('hook2').style.opacity = in2.toFixed(4);
    el('hook2').style.transform = 'translateY(' + ((1 - in2) * 32).toFixed(2) + 'px)';
    el('phone-wrap').style.opacity = '0';
    setHeadline('', 0, 0);
    setOnly({});
    return;
  }

  // 6. End Card (0:26 - 0:30)
  if (t >= 26.0) {
    const pOut = clamp((t - 26.0) / 0.65);
    const pFade = 1 - easeInOutCubic(pOut);
    el('phone-wrap').style.opacity = pFade.toFixed(4);
    el('phone-wrap').style.transform = 'translateY(' + (pOut * 64).toFixed(2) + 'px) scale(' + (1.02 - pOut * 0.08).toFixed(4) + ')';
    setHeadline('', 1 - easeOutCubic((t - 26.0) / 0.4), (t - 26.0) * -20);

    const eIn = easeOutCubic((t - 26.35) / 0.85);
    const eDrift = 1 + 0.02 * clamp((t - 26.35) / 3.65);
    el('endcard').style.opacity = eIn.toFixed(4);
    el('endcard').style.transform = 'translateY(' + ((1 - eIn) * 28).toFixed(2) + 'px) scale(' + eDrift.toFixed(4) + ')';
    setOnly({ s08: { o: 1 } });
    return;
  }

  // Phone entrance spring at 4.0s and gentle continuous scale drift across 4..26s
  const enter = easeOutQuart((t - 4.0) / 0.85);
  const drift = 1.0 + 0.03 * ((t - 4.0) / 22.0);
  const phoneY = (1 - enter) * 140;
  el('phone-wrap').style.opacity = clamp((t - 4.0) / 0.45).toFixed(4);
  el('phone-wrap').style.transform = 'translateY(' + phoneY.toFixed(2) + 'px) scale(' + (0.94 + 0.06 * enter * drift).toFixed(4) + ')';

  // 2. Cut 1: Setup (0:04 - 0:09)
  if (t < 9.0) {
    const hIn = easeOutCubic((t - 4.1) / 0.55);
    const hOut = 1 - easeInOutCubic((t - 8.65) / 0.35);
    setHeadline('メンバーを入れて、', hIn * hOut, (1 - hIn) * 18);
    const xf = easeInOutCubic((t - 6.4) / 0.45);
    setOnly({
      s01: { o: 1 - xf },
      s02: { o: xf },
    });
    return;
  }

  // 3. Cut 2: Algorithmic Magic (0:09 - 0:16)
  if (t < 16.0) {
    const hIn = easeOutCubic((t - 9.05) / 0.5);
    const hOut = 1 - easeInOutCubic((t - 15.65) / 0.35);
    setHeadline('運営のノウハウで、一瞬で組む。', hIn * hOut, (1 - hIn) * 18);

    // Animated tap ripple over 自動生成 button (11.2 - 11.8s)
    if (t >= 11.15 && t <= 11.9) {
      const rp = clamp((t - 11.15) / 0.65);
      el('tap-ripple').style.opacity = ((1 - rp) * 0.95).toFixed(4);
      el('tap-ripple').style.transform = 'scale(' + (0.25 + easeOutCubic(rp) * 1.15).toFixed(4) + ')';
      const dp = t < 11.45 ? easeOutCubic((t - 11.15) / 0.2) : 1 - easeOutCubic((t - 11.45) / 0.25);
      el('tap-dot').style.opacity = (dp * 0.95).toFixed(4);
      el('tap-dot').style.transform = 'scale(' + (0.7 + dp * 0.35).toFixed(4) + ')';
    }

    // Crisp snap from 03_schedule_before to 04_schedule_after at 11.6s + emerald glow pulse
    if (t < 11.6) {
      setOnly({ s03: { o: 1 } });
    } else {
      const snapP = easeOutCubic((t - 11.6) / 0.16);
      setOnly({
        s03: { o: 1 - snapP },
        s04: { o: snapP },
      });
      const flash = Math.max(0, 1 - (t - 11.6) / 0.22);
      el('snap-flash').style.opacity = (flash * 0.28).toFixed(4);
      const glowIn = easeOutCubic((t - 11.6) / 0.25);
      const glowOut = 1 - easeInOutCubic((t - 12.1) / 2.2);
      el('emerald-glow').style.opacity = (glowIn * glowOut * 0.95).toFixed(4);
    }
    return;
  }

  // 4. Cut 3: Event-day Lock & Practice History (0:16 - 0:21)
  if (t < 21.0) {
    const hIn = easeOutCubic((t - 16.05) / 0.5);
    const hOut = 1 - easeInOutCubic((t - 20.65) / 0.35);
    setHeadline('当日の変更も、前回の履歴も。', hIn * hOut, (1 - hIn) * 18);
    const xf = easeInOutCubic((t - 18.25) / 0.45);
    setOnly({
      s05: { o: 1 - xf },
      s06: { o: xf },
    });
    return;
  }

  // 5. Cut 4: One-stop Share to Locked Viewer (0:21 - 0:26)
  {
    const hIn = easeOutCubic((t - 21.05) / 0.5);
    const hOut = 1 - easeInOutCubic((t - 25.65) / 0.35);
    setHeadline('そのまま、全員へ配布。', hIn * hOut, (1 - hIn) * 18);
    const xf = easeInOutCubic((t - 23.15) / 0.5);
    const slideOut = -xf * 42;
    const slideIn = (1 - xf) * 42;
    setOnly({
      s07: { o: 1 - xf, t: 'translateX(' + slideOut.toFixed(2) + 'px)' },
      s08: { o: xf, t: 'translateX(' + slideIn.toFixed(2) + 'px)' },
    });
  }
};
window.renderFrame(0);
</script>
</body>
</html>`;

const htmlFile = path.join(__dirname, '_render_stage.html');
fs.writeFileSync(htmlFile, html, 'utf8');

console.log('Launching ffmpeg:', ffmpegPath);
const ff = spawn(ffmpegPath, [
  '-y',
  '-f', 'image2pipe',
  '-vcodec', 'png',
  '-framerate', String(FPS),
  '-i', '-',
  '-i', audioPath,
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '18',
  '-pix_fmt', 'yuv420p',
  '-c:a', 'aac',
  '-b:a', '192k',
  '-movflags', '+faststart',
  '-shortest',
  outMp4,
], { stdio: ['pipe', 'ignore', 'pipe'] });

let ffErr = '';
ff.stderr.on('data', (d) => { ffErr += d.toString(); });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox'],
});

const t0 = Date.now();
try {
  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto('file:///' + htmlFile.replace(/\\/g, '/'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((idx) => window.renderFrame(idx), f);
    const png = await page.screenshot({ type: 'png', animations: 'disabled' });
    if (!ff.stdin.write(png)) {
      await new Promise((res) => ff.stdin.once('drain', res));
    }
    if ((f + 1) % 150 === 0 || f === 0 || f === TOTAL_FRAMES - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`Rendered frame ${f + 1}/${TOTAL_FRAMES} (${elapsed}s elapsed)`);
    }
  }
} finally {
  await browser.close();
  ff.stdin.end();
}

const code = await new Promise((res) => ff.on('close', res));
fs.unlinkSync(htmlFile);
if (code !== 0) {
  console.error('ffmpeg stderr:', ffErr);
  throw new Error('ffmpeg exited with code ' + code);
}
const st = fs.statSync(outMp4);
console.log(`DONE: ${outMp4} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
