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
  s04: loadDataUri('04_schedule_after.png'),
  s07: loadDataUri('07_share_sheet.png'),
  s08: loadDataUri('08_viewer_locked.png'),
};

const STAGE_W = 960;
const STAGE_H = 1180;
const IMG_H = STAGE_W * (844 / 390); // 2077.54px (~2.4615x zoom!)
const SCALE_FROM_390 = STAGE_W / 390;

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
  #ambient {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 980px 680px at 50% 6%, rgba(255,255,255,0.06), rgba(255,255,255,0) 70%);
    pointer-events: none;
  }
  #emerald-glow {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 940px 860px at 50% 52%, rgba(52,211,153,0.26), rgba(16,185,129,0.09) 46%, rgba(0,0,0,0) 76%);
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
    letter-spacing: 0.44em;
    color: #71717A;
    margin-bottom: 36px;
    padding-left: 0.44em;
  }
  #opening .hook-line {
    font-size: 76px;
    font-weight: 700;
    line-height: 1.32;
    letter-spacing: -0.02em;
    color: #F4F4F5;
  }
  /* Safe-zone headline above macro UI stage */
  #headline-wrap {
    position: absolute;
    left: 48px;
    right: 48px;
    top: 152px;
    height: 196px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    opacity: 0;
    pointer-events: none;
  }
  #headline {
    font-size: 58px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: -0.02em;
    color: #F4F4F5;
    text-shadow: 0 2px 24px rgba(0,0,0,0.45);
    white-space: pre-line;
  }
  /* Wide, crisp Macro UI Stage (960 x 1180) */
  #macro-wrap {
    position: absolute;
    left: 60px;
    top: 380px;
    width: ${STAGE_W}px;
    height: ${STAGE_H}px;
    transform-origin: center center;
    opacity: 0;
    will-change: transform, opacity;
  }
  #macro-card {
    position: relative;
    width: ${STAGE_W}px;
    height: ${STAGE_H}px;
    border-radius: 36px;
    background: #111114;
    border: 2px solid #27272A;
    box-shadow:
      0 0 0 1px rgba(255,255,255,0.05) inset,
      0 40px 110px rgba(0,0,0,0.78),
      0 0 90px rgba(255,255,255,0.03);
    overflow: hidden;
  }
  .shot-layer {
    position: absolute;
    inset: 0;
    opacity: 0;
    overflow: hidden;
    will-change: opacity, transform;
  }
  .shot-img {
    position: absolute;
    left: 0;
    top: 0;
    width: ${STAGE_W}px;
    height: ${IMG_H.toFixed(2)}px;
    display: block;
    transform-origin: top center;
    will-change: transform;
  }
  /* Cut 2A: Tacit Knowledge Checklist inside the 960x1180 stage */
  #tacit-layer {
    position: absolute;
    inset: 0;
    background: #111114;
    padding: 64px 52px 54px 52px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 24px;
    opacity: 0;
    will-change: opacity, transform;
  }
  .tacit-header {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 22px;
    letter-spacing: 0.16em;
    color: #71717A;
    margin-bottom: 6px;
    padding-left: 4px;
  }
  .rule-row {
    height: 132px;
    background: #18181B;
    border: 1px solid #27272A;
    border-radius: 22px;
    padding: 0 32px;
    display: flex;
    align-items: center;
    gap: 28px;
    opacity: 0;
    transform: translateY(28px);
    will-change: opacity, transform;
  }
  .rule-num {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 28px;
    font-weight: 600;
    color: #71717A;
    flex: 0 0 46px;
  }
  .rule-text {
    font-size: 38px;
    font-weight: 600;
    color: #F4F4F5;
    letter-spacing: -0.015em;
    flex: 1 1 auto;
  }
  .rule-check {
    width: 52px;
    height: 52px;
    border-radius: 999px;
    background: rgba(52,211,153,0.14);
    border: 1.5px solid rgba(52,211,153,0.42);
    color: #34D399;
    font-size: 28px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 52px;
    transform: scale(0.4);
    opacity: 0;
  }
  #tacit-cta-wrap {
    margin-top: 22px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    opacity: 0;
    transform: translateY(20px);
  }
  .tacit-cue {
    font-size: 29px;
    font-weight: 600;
    color: #A1A1AA;
    letter-spacing: 0.02em;
  }
  #tacit-gen-btn {
    position: relative;
    background: #F4F4F5;
    color: #09090B;
    font-size: 36px;
    font-weight: 700;
    padding: 22px 72px;
    border-radius: 18px;
    box-shadow: 0 12px 42px rgba(255,255,255,0.14);
    overflow: visible;
  }
  #tacit-ripple {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 190px;
    height: 190px;
    margin-left: -95px;
    margin-top: -95px;
    border-radius: 999px;
    border: 5px solid rgba(255,255,255,0.95);
    background: rgba(255,255,255,0.22);
    box-shadow: 0 0 42px rgba(255,255,255,0.55);
    opacity: 0;
    transform: scale(0.2);
    pointer-events: none;
  }
  #card-bottom-fade {
    position: absolute;
    left: 0; right: 0; bottom: 0;
    height: 86px;
    background: linear-gradient(to top, rgba(14,14,16,0.90) 0%, rgba(14,14,16,0) 100%);
    pointer-events: none;
  }
  #snap-flash {
    position: absolute;
    inset: 0;
    background: #FFFFFF;
    opacity: 0;
    pointer-events: none;
  }
  #card-sheen {
    position: absolute;
    inset: 0;
    border-radius: 34px;
    border: 1px solid rgba(255,255,255,0.07);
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
    font-size: 112px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #F4F4F5;
    line-height: 1.05;
  }
  #endcard .sub {
    font-size: 38px;
    font-weight: 500;
    color: #A1A1AA;
    margin-top: 18px;
    letter-spacing: 0.04em;
  }
  #endcard .tagline {
    font-size: 42px;
    font-weight: 600;
    color: #E4E4E7;
    margin-top: 56px;
    letter-spacing: -0.01em;
  }
  #endcard .url {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 27px;
    color: #71717A;
    margin-top: 40px;
    letter-spacing: 0.02em;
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

  <div id="macro-wrap">
    <div id="macro-card">
      <div class="shot-layer" id="l01"><img class="shot-img" id="i01" src="${imgs.s01}"></div>

      <!-- Cut 2A: Tacit Knowledge Checklist -->
      <div id="tacit-layer">
        <div class="tacit-header">TABULA PAIRING ENGINE</div>
        <div class="rule-row" id="rr1"><span class="rule-num">01</span><span class="rule-text">同じチーム同士の再戦を回避</span><span class="rule-check" id="rc1">✓</span></div>
        <div class="rule-row" id="rr2"><span class="rule-num">02</span><span class="rule-text">同サークル（同門）対決を回避</span><span class="rule-check" id="rc2">✓</span></div>
        <div class="rule-row" id="rr3"><span class="rule-num">03</span><span class="rule-text">Aff / Neg の回数を均等に配分</span><span class="rule-check" id="rc3">✓</span></div>
        <div class="rule-row" id="rr4"><span class="rule-num">04</span><span class="rule-text">ジャッジのNG・参加R・連戦を配慮</span><span class="rule-check" id="rc4">✓</span></div>
        <div class="rule-row" id="rr5"><span class="rule-num">05</span><span class="rule-text">過去の練習試合履歴も自動で加味</span><span class="rule-check" id="rc5">✓</span></div>
        <div id="tacit-cta-wrap">
          <div class="tacit-cue">↓ すべて Tabula の「自動生成」に内蔵</div>
          <div id="tacit-gen-btn">自動生成<div id="tacit-ripple"></div></div>
        </div>
      </div>

      <div class="shot-layer" id="l04"><img class="shot-img" id="i04" src="${imgs.s04}"></div>
      <div class="shot-layer" id="l07"><img class="shot-img" id="i07" src="${imgs.s07}"></div>
      <div class="shot-layer" id="l08"><img class="shot-img" id="i08" src="${imgs.s08}"></div>
      <div id="card-bottom-fade"></div>
      <div id="snap-flash"></div>
      <div id="card-sheen"></div>
    </div>
  </div>

  <div id="endcard">
    <div class="brand">Tabula</div>
    <div class="sub">ディベート対戦表</div>
    <div class="tagline">作成から配布まで、ワンストップで。</div>
    <div class="url">showichiro.github.io/blood-debate-pairing</div>
  </div>
</div>
<script>
const SCALE = ${SCALE_FROM_390.toFixed(6)};
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeOutQuart = (x) => 1 - Math.pow(1 - clamp(x), 4);
const easeOutBack = (x) => {
  const t = clamp(x);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOutCubic = (x) => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const el = (id) => document.getElementById(id);
const layers = ['01', '04', '07', '08'];

function setHeadline(text, opacity, y = 0, sizePx = 58) {
  const w = el('headline-wrap');
  const h = el('headline');
  if (h.textContent !== text) h.textContent = text;
  h.style.fontSize = sizePx + 'px';
  w.style.opacity = opacity.toFixed(4);
  w.style.transform = 'translateY(' + y.toFixed(2) + 'px)';
}

function setShots(map) {
  for (const k of layers) {
    const L = el('l' + k);
    const I = el('i' + k);
    const info = map[k];
    if (!info) {
      L.style.opacity = '0';
      L.style.transform = 'translateX(0px)';
    } else {
      L.style.opacity = (info.o ?? 1).toFixed(4);
      L.style.transform = 'translateX(' + (info.lx ?? 0).toFixed(2) + 'px)';
      I.style.transform = 'translateY(' + (info.y ?? 0).toFixed(2) + 'px) scale(' + (info.s ?? 1).toFixed(4) + ')';
    }
  }
}

window.renderFrame = function(frame) {
  const t = frame / ${FPS};

  el('emerald-glow').style.opacity = '0';
  el('snap-flash').style.opacity = '0';
  el('tacit-layer').style.opacity = '0';
  el('tacit-ripple').style.opacity = '0';
  el('card-bottom-fade').style.opacity = '1';
  el('macro-card').style.borderColor = '#27272A';
  el('opening').style.opacity = '0';
  el('endcard').style.opacity = '0';

  // 1. Opening Hook (0:00 - 0:03.5)
  if (t < 3.5) {
    const fadeOut = 1 - easeInOutCubic((t - 2.95) / 0.5);
    const in1 = easeOutCubic((t - 0.12) / 0.65);
    const in2 = easeOutCubic((t - 0.55) / 0.70);
    el('opening').style.opacity = fadeOut.toFixed(4);
    el('opening').style.transform = 'translateY(' + ((1 - fadeOut) * -28).toFixed(2) + 'px)';
    el('hook1').style.opacity = in1.toFixed(4);
    el('hook1').style.transform = 'translateY(' + ((1 - in1) * 32).toFixed(2) + 'px)';
    el('hook2').style.opacity = in2.toFixed(4);
    el('hook2').style.transform = 'translateY(' + ((1 - in2) * 32).toFixed(2) + 'px)';
    el('macro-wrap').style.opacity = '0';
    setHeadline('', 0, 0);
    setShots({});
    return;
  }

  // 5. End Card (0:25.5 - 0:30.0)
  if (t >= 25.5) {
    const pOut = clamp((t - 25.5) / 0.6);
    const pFade = 1 - easeInOutCubic(pOut);
    el('macro-wrap').style.opacity = pFade.toFixed(4);
    el('macro-wrap').style.transform = 'translateY(' + (pOut * 60).toFixed(2) + 'px) scale(' + (1.0 - pOut * 0.06).toFixed(4) + ')';
    setHeadline('そのまま、全員へ配布。', 1 - easeOutCubic((t - 25.5) / 0.35), (t - 25.5) * -20, 58);

    const eIn = easeOutCubic((t - 25.85) / 0.85);
    const eDrift = 1 + 0.02 * clamp((t - 25.85) / 4.15);
    el('endcard').style.opacity = eIn.toFixed(4);
    el('endcard').style.transform = 'translateY(' + ((1 - eIn) * 26).toFixed(2) + 'px) scale(' + eDrift.toFixed(4) + ')';
    setShots({ '08': { o: 1, y: -40 } });
    return;
  }

  // Macro card entrance at 3.5s
  const enter = easeOutQuart((t - 3.5) / 0.75);
  el('macro-wrap').style.opacity = clamp((t - 3.5) / 0.4).toFixed(4);
  el('macro-wrap').style.transform = 'translateY(' + ((1 - enter) * 110).toFixed(2) + 'px) scale(' + (0.95 + 0.05 * enter).toFixed(4) + ')';

  // 2. Cut 1: Quick Member Entry (0:03.5 - 0:09.5, 6.0s)
  if (t < 9.5) {
    const p = (t - 3.5) / 6.0;
    const hIn = easeOutCubic((t - 3.6) / 0.5);
    const hOut = 1 - easeInOutCubic((t - 9.15) / 0.35);
    setHeadline('メンバーを入れて、', hIn * hOut, (1 - hIn) * 18, 58);
    setShots({
      '01': { o: 1, y: -24 * easeInOutCubic(p), s: 1.0 + 0.03 * p },
    });
    return;
  }

  // 3. Cut 2: Tacit Knowledge Checklist (0:09.5 - 0:14.2) -> Product Macro Reveal (0:14.2 - 0:18.5)
  if (t < 18.5) {
    const hIn = easeOutCubic((t - 9.55) / 0.45);
    const hOut = 1 - easeInOutCubic((t - 18.15) / 0.35);
    setHeadline('運営の暗黙知を、\\nアルゴリズムに。', hIn * hOut, (1 - hIn) * 18, 66);

    if (t < 14.35) {
      el('card-bottom-fade').style.opacity = '0';
      const inL = easeOutCubic((t - 9.5) / 0.35);
      const outL = t >= 14.0 ? 1 - easeInOutCubic((t - 14.0) / 0.32) : 1;
      const compScale = t >= 14.0 ? 1 - 0.05 * easeInOutCubic((t - 14.0) / 0.32) : 1;
      el('tacit-layer').style.opacity = (inL * outL).toFixed(4);
      el('tacit-layer').style.transform = 'scale(' + compScale.toFixed(4) + ')';

      // Sequential rule rows every 0.55s starting at 9.75s
      for (let i = 1; i <= 5; i++) {
        const st = 9.75 + (i - 1) * 0.55;
        const rp = easeOutCubic((t - st) / 0.40);
        const row = el('rr' + i);
        row.style.opacity = rp.toFixed(4);
        row.style.transform = 'translateY(' + ((1 - rp) * 28).toFixed(2) + 'px)';

        const cp = clamp((t - (st + 0.16)) / 0.28);
        const chk = el('rc' + i);
        chk.style.opacity = cp.toFixed(4);
        chk.style.transform = 'scale(' + (0.4 + 0.6 * easeOutBack(cp)).toFixed(4) + ')';
      }

      // Bottom cue & 自動生成 pill button at 13.15s - 14.2s
      const ctaP = easeOutCubic((t - 13.15) / 0.35);
      const cta = el('tacit-cta-wrap');
      cta.style.opacity = ctaP.toFixed(4);
      cta.style.transform = 'translateY(' + ((1 - ctaP) * 20).toFixed(2) + 'px)';

      // Press scale + white tap ripple on 自動生成 button at 13.8s - 14.25s
      const btn = el('tacit-gen-btn');
      if (t >= 13.78 && t <= 14.28) {
        const dp = clamp((t - 13.78) / 0.46);
        const pressScale = dp < 0.35 ? 1 - 0.06 * (dp / 0.35) : 0.94 + 0.06 * ((dp - 0.35) / 0.65);
        btn.style.transform = 'scale(' + pressScale.toFixed(4) + ')';
        const rip = el('tacit-ripple');
        rip.style.opacity = ((1 - dp) * 0.95).toFixed(4);
        rip.style.transform = 'scale(' + (0.25 + easeOutCubic(dp) * 1.15).toFixed(4) + ')';
      } else {
        btn.style.transform = 'scale(1)';
      }
    }

    if (t >= 14.15) {
      const snapP = easeOutCubic((t - 14.15) / 0.18);
      const pAfter = clamp((t - 14.2) / 4.3);
      setShots({
        '04': { o: snapP, y: -42 * easeInOutCubic(pAfter), s: 1.0 + 0.03 * pAfter },
      });
      const flash = Math.max(0, 1 - (t - 14.15) / 0.22);
      el('snap-flash').style.opacity = (flash * 0.24).toFixed(4);
      const glowIn = easeOutCubic((t - 14.15) / 0.25);
      const glowOut = 1 - easeInOutCubic((t - 14.8) / 2.6);
      const glow = glowIn * glowOut;
      el('emerald-glow').style.opacity = (glow * 0.96).toFixed(4);
      if (glow > 0.05) {
        el('macro-card').style.borderColor = 'rgba(52, 211, 153, ' + (0.28 + 0.26 * glow).toFixed(3) + ')';
      }
    } else {
      setShots({});
    }
    return;
  }

  // 4. Cut 3: One-Stop Share to Locked Viewer (0:18.5 - 0:25.5, 7.0s)
  {
    const hIn = easeOutCubic((t - 18.55) / 0.45);
    setHeadline('そのまま、全員へ配布。', hIn, (1 - hIn) * 18, 58);
    const shareY = -180 * SCALE - 18 * clamp((t - 18.5) / 2.7);
    const viewY = -40 * easeInOutCubic((t - 21.5) / 3.8);
    const xf = easeInOutCubic((t - 21.0) / 0.48);
    setShots({
      '07': { o: 1 - xf, y: shareY, lx: -xf * 48 },
      '08': { o: xf, y: viewY, lx: (1 - xf) * 48 },
    });
  }
};
window.renderFrame(0);
</script>
</body>
</html>`;

const htmlFile = path.join(__dirname, '_render_stage_v2.html');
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
console.log(`DONE v2: ${outMp4} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
