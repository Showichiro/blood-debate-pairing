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
  v01: loadDataUri('v3_01_start_modal.png'),
  v02: loadDataUri('v3_02_schedule_own.png'),
  v03: loadDataUri('v3_03_share_own.png'),
  v04: loadDataUri('v3_04_viewer_own.png'),
};

// Option A Pairing Matrix "T" brand icon
const brandIconSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" width="96" height="96">
  <rect x="1" y="1" width="62" height="62" rx="14" fill="#09090B" stroke="#27272A" stroke-width="2"/>
  <rect x="13" y="14" width="38" height="8" rx="2.5" fill="#F3F1ED"/>
  <rect x="28" y="21" width="8" height="29" rx="2.5" fill="#F3F1ED"/>
  <rect x="13" y="27" width="10" height="9" rx="2" fill="#4D4A44"/>
  <rect x="41" y="27" width="10" height="9" rx="2" fill="#4D4A44"/>
  <rect x="13" y="40" width="10" height="9" rx="2" fill="#3F3D38"/>
  <rect x="41" y="40" width="10" height="9" rx="2" fill="#3F3D38"/>
</svg>`;

// Exact measured Warm Paper Light crop geometry in 390x844 CSS coordinates (1-row header decluttered UI):
// - tacit: 880 x 1180 (centered at x=100, y=392)
// - v01 (start modal):       y=16..498  (h=482) @ W=880 (S=2.25641) => 880 x 1088
// - v02 (own schedule):      y=0..748   (h=748) @ W=680 (S=1.74359) => 680 x 1304
// - v03 (own share sheet):   y=16..572  (h=556) @ W=880 (S=2.25641) => 880 x 1255 (includes SVG & PDF export)
// - v04 (own locked viewer): y=0..630   (h=630) @ W=800 (S=2.05128) => 800 x 1292 (ALL 3 R1 rooms, clean stop before Round 2)
const SHOTS = {
  tacit: { w: 880, h: 1180, top: 392 },
  v01:   { w: 880, h: Math.round(482 * (880 / 390)), top: 392, origY: 16 },
  v02:   { w: 680, h: Math.round(748 * (680 / 390)), top: 378, origY: 0 },
  v03:   { w: 880, h: Math.round(556 * (880 / 390)), top: 392, origY: 16 },
  v04:   { w: 800, h: Math.round(630 * (800 / 390)), top: 386, origY: 0 },
};

const S_V01 = SHOTS.v01.w / 390;
const S_V02 = SHOTS.v02.w / 390;
const S_V03 = SHOTS.v03.w / 390;
const S_V04 = SHOTS.v04.w / 390;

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
    background: #F7F6F3;
    color: #13110F;
    font-family: "Yu Gothic UI", "Meiryo", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #stage {
    position: relative;
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background:
      radial-gradient(ellipse 980px 680px at 50% 8%, rgba(255,255,255,0.75), rgba(247,247,245,0) 72%),
      linear-gradient(to right, rgba(17,17,19,0.032) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(17,17,19,0.032) 1px, transparent 1px),
      #F7F6F3;
    background-size: 100% 100%, 72px 72px, 72px 72px, 100% 100%;
  }
  #emerald-glow {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 900px 840px at 50% 54%, rgba(4,120,87,0.14), rgba(16,185,129,0.05) 48%, rgba(247,247,245,0) 78%);
    opacity: 0;
    pointer-events: none;
  }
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
    font-weight: 700;
    letter-spacing: 0.44em;
    color: #4D4A44;
    margin-bottom: 36px;
    padding-left: 0.44em;
  }
  #opening .hook-line {
    font-size: 76px;
    font-weight: 700;
    line-height: 1.32;
    letter-spacing: -0.02em;
    color: #13110F;
  }
  #headline-wrap {
    position: absolute;
    left: 48px;
    right: 48px;
    top: 148px;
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
    font-size: 62px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: -0.02em;
    color: #13110F;
    white-space: pre-line;
  }
  #macro-wrap {
    position: absolute;
    left: 100px;
    top: 392px;
    width: 880px;
    height: 1180px;
    transform-origin: center top;
    opacity: 0;
    will-change: transform, opacity;
  }
  #macro-card {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 36px;
    background: #FFFFFF;
    border: 1.5px solid #DCDAD5;
    box-shadow:
      0 18px 48px rgba(17,17,19,0.08),
      0 4px 12px rgba(17,17,19,0.04);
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
    display: block;
    transform-origin: top center;
    will-change: transform;
  }
  #tacit-layer {
    position: absolute;
    inset: 0;
    background: #FFFFFF;
    padding: 68px 46px 54px 46px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 26px;
    opacity: 0;
    will-change: opacity, transform;
  }
  .tacit-header {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 21px;
    font-weight: 600;
    letter-spacing: 0.16em;
    color: #4D4A44;
    margin-bottom: 6px;
    padding-left: 4px;
  }
  .rule-row {
    height: 132px;
    background: #FBFAF8;
    border: 1px solid #E6E6E1;
    border-radius: 22px;
    padding: 0 28px;
    display: flex;
    align-items: center;
    gap: 24px;
    opacity: 0;
    transform: translateY(28px);
    will-change: opacity, transform;
  }
  .rule-num {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 26px;
    font-weight: 600;
    color: #5E5C57;
    flex: 0 0 42px;
  }
  .rule-text {
    font-size: 35px;
    font-weight: 600;
    color: #13110F;
    letter-spacing: -0.015em;
    flex: 1 1 auto;
  }
  .rule-check {
    width: 50px;
    height: 50px;
    border-radius: 999px;
    background: #E8F9EF;
    border: 1.5px solid #A9DEC0;
    color: #005F3A;
    font-size: 26px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 50px;
    transform: scale(0.4);
    opacity: 0;
  }
  #tacit-badge-wrap {
    margin-top: 30px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    opacity: 0;
    transform: translateY(18px);
  }
  .tacit-divider {
    width: 120px;
    height: 2px;
    background: #DCDAD5;
  }
  .tacit-badge {
    font-size: 29px;
    font-weight: 600;
    color: #FFFFFF;
    background: #13110F;
    border-radius: 999px;
    padding: 16px 46px;
    letter-spacing: 0.03em;
    box-shadow: 0 10px 24px rgba(17,17,19,0.16);
  }
  .tap-ripple-light {
    position: absolute;
    width: 164px;
    height: 164px;
    margin-left: -82px;
    margin-top: -82px;
    border-radius: 999px;
    border: 5px solid rgba(255,255,255,0.96);
    background: rgba(255,255,255,0.22);
    box-shadow: 0 0 28px rgba(17,17,19,0.28);
    opacity: 0;
    transform: scale(0.2);
    pointer-events: none;
  }
  .tap-dot-light {
    position: absolute;
    width: 32px;
    height: 32px;
    margin-left: -16px;
    margin-top: -16px;
    border-radius: 999px;
    background: #FFFFFF;
    box-shadow: 0 0 18px rgba(17,17,19,0.45);
    opacity: 0;
    transform: scale(0.4);
    pointer-events: none;
  }
  .tap-ripple-dark {
    position: absolute;
    width: 164px;
    height: 164px;
    margin-left: -82px;
    margin-top: -82px;
    border-radius: 999px;
    border: 5px solid rgba(17,17,19,0.72);
    background: rgba(17,17,19,0.10);
    box-shadow: 0 0 24px rgba(17,17,19,0.14);
    opacity: 0;
    transform: scale(0.2);
    pointer-events: none;
  }
  .tap-dot-dark {
    position: absolute;
    width: 30px;
    height: 30px;
    margin-left: -15px;
    margin-top: -15px;
    border-radius: 999px;
    background: #13110F;
    opacity: 0;
    transform: scale(0.4);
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
    border-radius: 35px;
    border: 1px solid rgba(17,17,19,0.04);
    pointer-events: none;
  }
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
  #endcard .logo {
    margin-bottom: 28px;
    filter: drop-shadow(0 12px 24px rgba(17,17,19,0.14));
  }
  #endcard .brand {
    font-size: 112px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #13110F;
    line-height: 1.05;
  }
  #endcard .sub {
    font-size: 38px;
    font-weight: 500;
    color: #4D4A44;
    margin-top: 18px;
    letter-spacing: 0.04em;
  }
  #endcard .tagline {
    font-size: 42px;
    font-weight: 600;
    color: #18181B;
    margin-top: 52px;
    letter-spacing: -0.01em;
  }
  #endcard .url {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 27px;
    color: #4D4A44;
    margin-top: 38px;
    letter-spacing: 0.02em;
  }
</style>
</head>
<body>
<div id="stage">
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
      <div id="tacit-layer">
        <div class="tacit-header">TABULA PAIRING ENGINE</div>
        <div class="rule-row" id="rr1"><span class="rule-num">01</span><span class="rule-text">同じチーム同士の再戦を回避</span><span class="rule-check" id="rc1">✓</span></div>
        <div class="rule-row" id="rr2"><span class="rule-num">02</span><span class="rule-text">同サークル（同門）対決を回避</span><span class="rule-check" id="rc2">✓</span></div>
        <div class="rule-row" id="rr3"><span class="rule-num">03</span><span class="rule-text">Aff / Neg の回数を均等に配分</span><span class="rule-check" id="rc3">✓</span></div>
        <div class="rule-row" id="rr4"><span class="rule-num">04</span><span class="rule-text">ジャッジのNG・参加R・連戦を配慮</span><span class="rule-check" id="rc4">✓</span></div>
        <div class="rule-row" id="rr5"><span class="rule-num">05</span><span class="rule-text">過去の練習試合履歴も自動で加味</span><span class="rule-check" id="rc5">✓</span></div>
        <div id="tacit-badge-wrap">
          <div class="tacit-divider"></div>
          <div class="tacit-badge">すべて Tabula に内蔵</div>
        </div>
      </div>

      <div class="shot-layer" id="l01"><img class="shot-img" id="i01" src="${imgs.v01}" style="width:${SHOTS.v01.w}px; height:${(844 * S_V01).toFixed(2)}px;"></div>
      <div class="shot-layer" id="l02"><img class="shot-img" id="i02" src="${imgs.v02}" style="width:${SHOTS.v02.w}px; height:${(844 * S_V02).toFixed(2)}px;"></div>
      <div class="shot-layer" id="l03"><img class="shot-img" id="i03" src="${imgs.v03}" style="width:${SHOTS.v03.w}px; height:${(844 * S_V03).toFixed(2)}px;"></div>
      <div class="shot-layer" id="l04"><img class="shot-img" id="i04" src="${imgs.v04}" style="width:${SHOTS.v04.w}px; height:${(844 * S_V04).toFixed(2)}px;"></div>

      <div id="snap-flash"></div>
      <!-- Measured pixel centers from recapture_v3.mjs (1-row header decluttered UI) -->
      <div class="tap-ripple-light" id="rip-start" style="left:${(271.70 * S_V01).toFixed(1)}px; top:${((458.17 - SHOTS.v01.origY) * S_V01).toFixed(1)}px;"></div>
      <div class="tap-dot-light" id="dot-start" style="left:${(271.70 * S_V01).toFixed(1)}px; top:${((458.17 - SHOTS.v01.origY) * S_V01).toFixed(1)}px;"></div>
      <div class="tap-ripple-dark" id="rip-link" style="left:${(195.0 * S_V03).toFixed(1)}px; top:${((344.0 - SHOTS.v03.origY) * S_V03).toFixed(1)}px;"></div>
      <div class="tap-dot-dark" id="dot-link" style="left:${(195.0 * S_V03).toFixed(1)}px; top:${((344.0 - SHOTS.v03.origY) * S_V03).toFixed(1)}px;"></div>
      <div id="card-sheen"></div>
    </div>
  </div>

  <div id="endcard">
    <div class="logo">${brandIconSvg}</div>
    <div class="brand">Tabula</div>
    <div class="sub">ディベート対戦表</div>
    <div class="tagline">作成から配布まで、ワンストップで。</div>
    <div class="url">tabula.showichiro.dev</div>
  </div>
</div>
<script>
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeOutQuart = (x) => 1 - Math.pow(1 - clamp(x), 4);
const easeOutBack = (x) => {
  const t = clamp(x);
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOutCubic = (x) => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const el = (id) => document.getElementById(id);
const layers = ['01', '02', '03', '04'];

function setHeadline(text, opacity, y = 0, sizePx = 62) {
  const w = el('headline-wrap');
  const h = el('headline');
  if (h.textContent !== text) h.textContent = text;
  h.style.fontSize = sizePx + 'px';
  w.style.opacity = opacity.toFixed(4);
  w.style.transform = 'translateY(' + y.toFixed(2) + 'px)';
}

function setCardBox(w, h, top) {
  const wrap = el('macro-wrap');
  wrap.style.width = w.toFixed(1) + 'px';
  wrap.style.height = h.toFixed(1) + 'px';
  wrap.style.left = ((1080 - w) * 0.5).toFixed(1) + 'px';
  wrap.style.top = top.toFixed(1) + 'px';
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

function setRipple(prefix, t, tStart, dur) {
  const r = el('rip-' + prefix);
  const d = el('dot-' + prefix);
  if (t >= tStart && t <= tStart + dur) {
    const p = clamp((t - tStart) / dur);
    r.style.opacity = ((1 - p) * 0.95).toFixed(4);
    r.style.transform = 'scale(' + (0.25 + easeOutCubic(p) * 1.15).toFixed(4) + ')';
    const dp = p < 0.4 ? easeOutCubic(p / 0.4) : 1 - easeOutCubic((p - 0.4) / 0.6);
    d.style.opacity = (dp * 0.95).toFixed(4);
    d.style.transform = 'scale(' + (0.7 + dp * 0.35).toFixed(4) + ')';
  } else {
    r.style.opacity = '0';
    d.style.opacity = '0';
  }
}

window.renderFrame = function(frame) {
  const t = frame / ${FPS};

  el('emerald-glow').style.opacity = '0';
  el('snap-flash').style.opacity = '0';
  el('tacit-layer').style.opacity = '0';
  el('macro-card').style.borderColor = '#DCDAD5';
  el('opening').style.opacity = '0';
  el('endcard').style.opacity = '0';
  setRipple('start', -1, 0, 1);
  setRipple('link', -1, 0, 1);

  // Scene 0: Opening (0:00.0 - 0:03.5)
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

  // Scene 4: End Card (0:26.0 - 0:30.0)
  if (t >= 26.0) {
    const pOut = clamp((t - 26.0) / 0.55);
    const pFade = 1 - easeInOutCubic(pOut);
    setCardBox(${SHOTS.v04.w}, ${SHOTS.v04.h}, ${SHOTS.v04.top});
    el('macro-wrap').style.opacity = pFade.toFixed(4);
    el('macro-wrap').style.transform = 'translateY(' + (pOut * 60).toFixed(2) + 'px) scale(' + (1.0 - pOut * 0.06).toFixed(4) + ')';
    setHeadline('共有も、\\nワンタップで。', 1 - easeOutCubic((t - 26.0) / 0.35), (t - 26.0) * -20, 62);

    const eIn = easeOutCubic((t - 26.35) / 0.85);
    const eDrift = 1 + 0.02 * clamp((t - 26.35) / 3.65);
    el('endcard').style.opacity = eIn.toFixed(4);
    el('endcard').style.transform = 'translateY(' + ((1 - eIn) * 26).toFixed(2) + 'px) scale(' + eDrift.toFixed(4) + ')';
    setShots({ '04': { o: 1, y: 0 } });
    return;
  }

  const enter = easeOutQuart((t - 3.5) / 0.72);
  el('macro-wrap').style.opacity = clamp((t - 3.5) / 0.4).toFixed(4);
  el('macro-wrap').style.transform = 'translateY(' + ((1 - enter) * 100).toFixed(2) + 'px) scale(' + (0.95 + 0.05 * enter).toFixed(4) + ')';

  // Scene 1: Tacit Knowledge Algorithmized (0:03.5 - 0:10.5)
  if (t < 10.5) {
    setCardBox(${SHOTS.tacit.w}, ${SHOTS.tacit.h}, ${SHOTS.tacit.top});
    const hIn = easeOutCubic((t - 3.55) / 0.45);
    const hOut = 1 - easeInOutCubic((t - 10.15) / 0.35);
    setHeadline('運営のノウハウを、\\nアルゴリズムに。', hIn * hOut, (1 - hIn) * 18, 62);

    const inL = easeOutCubic((t - 3.5) / 0.35);
    const outL = 1 - easeInOutCubic((t - 10.1) / 0.38);
    el('tacit-layer').style.opacity = (inL * outL).toFixed(4);
    el('tacit-layer').style.transform = 'scale(' + (1 - (1 - outL) * 0.04).toFixed(4) + ')';

    for (let i = 1; i <= 5; i++) {
      const st = 3.8 + (i - 1) * 0.55;
      const rp = easeOutCubic((t - st) / 0.42);
      const row = el('rr' + i);
      row.style.opacity = rp.toFixed(4);
      row.style.transform = 'translateY(' + ((1 - rp) * 26).toFixed(2) + 'px)';
      const cp = clamp((t - (st + 0.16)) / 0.28);
      const chk = el('rc' + i);
      chk.style.opacity = cp.toFixed(4);
      chk.style.transform = 'scale(' + (0.4 + 0.6 * easeOutBack(cp)).toFixed(4) + ')';
    }

    const bp = easeOutCubic((t - 7.15) / 0.55);
    el('tacit-badge-wrap').style.opacity = bp.toFixed(4);
    el('tacit-badge-wrap').style.transform = 'translateY(' + ((1 - bp) * 18).toFixed(2) + 'px)';
    setShots({});
    return;
  }

  // Scene 2: Just Enter & Generate (0:10.5 - 0:19.5)
  if (t < 19.5) {
    const hIn = easeOutCubic((t - 10.55) / 0.45);
    const hOut = 1 - easeInOutCubic((t - 19.15) / 0.35);
    setHeadline('入力するだけで、\\n一瞬で組める。', hIn * hOut, (1 - hIn) * 18, 62);

    if (t < 14.3) {
      setCardBox(${SHOTS.v01.w}, ${SHOTS.v01.h}, ${SHOTS.v01.top});
      const pIn = easeOutCubic((t - 10.5) / 0.38);
      setShots({
        '01': { o: pIn, y: ${-(SHOTS.v01.origY * S_V01).toFixed(2)}, s: 1.0 },
      });
      setRipple('start', t, 13.45, 0.72);
    } else {
      setCardBox(${SHOTS.v02.w}, ${SHOTS.v02.h}, ${SHOTS.v02.top});
      const snapP = easeOutCubic((t - 14.3) / 0.16);
      const driftP = clamp((t - 14.3) / 5.2);
      setShots({
        '02': { o: snapP, y: 0, s: 1.0 + 0.015 * driftP },
      });
      const flash = Math.max(0, 1 - (t - 14.3) / 0.22);
      el('snap-flash').style.opacity = (flash * 0.24).toFixed(4);
      const glowIn = easeOutCubic((t - 14.3) / 0.25);
      const glowOut = 1 - easeInOutCubic((t - 15.0) / 2.8);
      const glow = glowIn * glowOut;
      el('emerald-glow').style.opacity = (glow * 0.94).toFixed(4);
      if (glow > 0.04) {
        el('macro-card').style.borderColor = 'rgba(4, 120, 87, ' + (0.28 + 0.22 * glow).toFixed(3) + ')';
      }
    }
    return;
  }

  // Scene 3: Effortless Sharing (0:19.5 - 0:26.0)
  {
    const hIn = easeOutCubic((t - 19.55) / 0.45);
    setHeadline('共有も、\\nワンタップで。', hIn, (1 - hIn) * 18, 62);

    if (t < 22.3) {
      setCardBox(${SHOTS.v03.w}, ${SHOTS.v03.h}, ${SHOTS.v03.top});
      const pIn = easeOutCubic((t - 19.5) / 0.35);
      setShots({
        '03': { o: pIn, y: ${-(SHOTS.v03.origY * S_V03).toFixed(2)}, s: 1.0 },
      });
      setRipple('link', t, 21.65, 0.62);
    } else {
      const xf = easeOutCubic((t - 22.3) / 0.36);
      const curH = ${SHOTS.v03.h} + (${SHOTS.v04.h} - ${SHOTS.v03.h}) * xf;
      setCardBox(${SHOTS.v04.w}, curH, ${SHOTS.v04.top});
      const driftP = clamp((t - 22.3) / 3.7);
      setShots({
        '03': { o: 1 - xf, y: ${-(SHOTS.v03.origY * S_V03).toFixed(2)}, lx: -xf * 38 },
        '04': { o: xf, y: 0, lx: (1 - xf) * 38, s: 1.0 + 0.012 * driftP },
      });
    }
  }
};
window.renderFrame(0);
</script>
</body>
</html>`;

const htmlFile = path.join(__dirname, '_render_stage_v4_light.html');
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
console.log(`DONE v4 Warm Paper Light: ${outMp4} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
