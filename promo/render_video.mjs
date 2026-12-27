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

// Stage width = 960px => 390px capture fills full width (~2.4615x zoom!)
const STAGE_W = 960;
const SCALE = STAGE_W / 390; // 2.461538
const IMG_H = STAGE_W * (844 / 390); // 2077.54px

// Clean, zero-clipping crop geometry (in original 390x844 CSS coordinates):
// v01 (start modal):       y = 12..444  => h = 432  => 1063px (hugs modal, hides dimmed sample behind!)
// v02 (own schedule):      y = 0..428   => h = 428  => 1054px (Header + Tabs + Toolbar + complete Round 1)
// v03 (own share sheet):   y = 12..442  => h = 430  => 1058px (Top 共有・出力 + preview + copy + view link)
// v04 (own locked viewer): y = 0..404   => h = 404  => 995px  (Header 閲覧専用 + Tabs + Filters + complete Round 1)
const SHOT_H = {
  tacit: 1180,
  v01: Math.round(432 * SCALE), // 1063 (hugs modal cleanly)
  v02: Math.round(396 * SCALE), // 975  (Header + Tabs + Toolbar + complete Round 1, no Round 2 peek!)
  v03: Math.round(430 * SCALE), // 1058 (Top 共有・出力 + preview + copy + view link)
  v04: Math.round(358 * SCALE), // 881  (Header 閲覧専用 + Tabs + Filters + complete Round 1, no Round 2 peek!)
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
  #ambient {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 980px 680px at 50% 6%, rgba(255,255,255,0.06), rgba(255,255,255,0) 70%);
    pointer-events: none;
  }
  #emerald-glow {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 940px 840px at 50% 50%, rgba(52,211,153,0.24), rgba(16,185,129,0.08) 46%, rgba(0,0,0,0) 76%);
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
    font-size: 62px;
    font-weight: 700;
    line-height: 1.24;
    letter-spacing: -0.02em;
    color: #F4F4F5;
    text-shadow: 0 2px 24px rgba(0,0,0,0.45);
    white-space: pre-line;
  }
  /* Macro UI Stage (width 960, height fitted cleanly per shot!) */
  #macro-wrap {
    position: absolute;
    left: 60px;
    top: 392px;
    width: ${STAGE_W}px;
    height: 1180px;
    transform-origin: center top;
    opacity: 0;
    will-change: transform, opacity;
  }
  #macro-card {
    position: relative;
    width: ${STAGE_W}px;
    height: 1180px;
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
  /* Scene 1: Tacit Knowledge Checklist */
  #tacit-layer {
    position: absolute;
    inset: 0;
    background: #111114;
    padding: 68px 52px 54px 52px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 26px;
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
  #tacit-badge-wrap {
    margin-top: 34px;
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
    background: #27272A;
  }
  .tacit-badge {
    font-size: 30px;
    font-weight: 600;
    color: #E4E4E7;
    background: #18181B;
    border: 1px solid #3F3F46;
    border-radius: 999px;
    padding: 16px 46px;
    letter-spacing: 0.03em;
  }
  /* Crisp white tap ripple ring */
  .tap-ripple {
    position: absolute;
    width: 170px;
    height: 170px;
    margin-left: -85px;
    margin-top: -85px;
    border-radius: 999px;
    border: 5px solid rgba(255,255,255,0.95);
    background: rgba(255,255,255,0.20);
    box-shadow: 0 0 38px rgba(255,255,255,0.52);
    opacity: 0;
    transform: scale(0.2);
    pointer-events: none;
  }
  .tap-dot {
    position: absolute;
    width: 34px;
    height: 34px;
    margin-left: -17px;
    margin-top: -17px;
    border-radius: 999px;
    background: #FFFFFF;
    box-shadow: 0 0 22px rgba(255,255,255,0.85);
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
      <!-- Scene 1: Tacit Knowledge Checklist -->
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

      <!-- Scene 2A/2B/3A/3B: Own-Tournament Macro Captures -->
      <div class="shot-layer" id="l01"><img class="shot-img" id="i01" src="${imgs.v01}"></div>
      <div class="shot-layer" id="l02"><img class="shot-img" id="i02" src="${imgs.v02}"></div>
      <div class="shot-layer" id="l03"><img class="shot-img" id="i03" src="${imgs.v03}"></div>
      <div class="shot-layer" id="l04"><img class="shot-img" id="i04" src="${imgs.v04}"></div>

      <div id="snap-flash"></div>
      <div class="tap-ripple" id="rip-start" style="left:${(297.52 * SCALE).toFixed(1)}px; top:${((408.12 - 12) * SCALE).toFixed(1)}px;"></div>
      <div class="tap-dot" id="dot-start" style="left:${(297.52 * SCALE).toFixed(1)}px; top:${((408.12 - 12) * SCALE).toFixed(1)}px;"></div>
      <div class="tap-ripple" id="rip-link" style="left:${(195.0 * SCALE).toFixed(1)}px; top:${((411.74 - 12) * SCALE).toFixed(1)}px;"></div>
      <div class="tap-dot" id="dot-link" style="left:${(195.0 * SCALE).toFixed(1)}px; top:${((411.74 - 12) * SCALE).toFixed(1)}px;"></div>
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
const SCALE = ${SCALE.toFixed(6)};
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

function setCardHeight(h) {
  el('macro-card').style.height = h.toFixed(1) + 'px';
  el('macro-wrap').style.height = h.toFixed(1) + 'px';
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
  el('macro-card').style.borderColor = '#27272A';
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
    setCardHeight(${SHOT_H.v04});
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

  // Macro card entrance at 3.5s
  const enter = easeOutQuart((t - 3.5) / 0.72);
  el('macro-wrap').style.opacity = clamp((t - 3.5) / 0.4).toFixed(4);
  el('macro-wrap').style.transform = 'translateY(' + ((1 - enter) * 100).toFixed(2) + 'px) scale(' + (0.95 + 0.05 * enter).toFixed(4) + ')';

  // Scene 1: Tacit Knowledge Algorithmized (0:03.5 - 0:10.5, 7.0s)
  if (t < 10.5) {
    setCardHeight(${SHOT_H.tacit});
    const hIn = easeOutCubic((t - 3.55) / 0.45);
    const hOut = 1 - easeInOutCubic((t - 10.15) / 0.35);
    setHeadline('運営のノウハウを、\\nアルゴリズムに。', hIn * hOut, (1 - hIn) * 18, 62);

    const inL = easeOutCubic((t - 3.5) / 0.35);
    const outL = 1 - easeInOutCubic((t - 10.1) / 0.38);
    el('tacit-layer').style.opacity = (inL * outL).toFixed(4);
    el('tacit-layer').style.transform = 'scale(' + (1 - (1 - outL) * 0.04).toFixed(4) + ')';

    // 5 items stagger every 0.55s: 3.8, 4.35, 4.9, 5.45, 6.0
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

    // Bottom badge: すべて Tabula に内蔵 (fades in at 7.2s)
    const bp = easeOutCubic((t - 7.15) / 0.55);
    el('tacit-badge-wrap').style.opacity = bp.toFixed(4);
    el('tacit-badge-wrap').style.transform = 'translateY(' + ((1 - bp) * 18).toFixed(2) + 'px)';
    setShots({});
    return;
  }

  // Scene 2: Just Enter & Generate (0:10.5 - 0:19.5, 9.0s)
  if (t < 19.5) {
    const hIn = easeOutCubic((t - 10.55) / 0.45);
    const hOut = 1 - easeInOutCubic((t - 19.15) / 0.35);
    setHeadline('入力するだけで、\\n一瞬で組める。', hIn * hOut, (1 - hIn) * 18, 62);

    if (t < 14.3) {
      // Part 2A: Start Modal (exact hug height, zero dimmed sample visible behind!)
      setCardHeight(${SHOT_H.v01});
      const pIn = easeOutCubic((t - 10.5) / 0.38);
      setShots({
        '01': { o: pIn, y: -12 * SCALE, s: 1.0 + 0.015 * clamp((t - 10.5) / 3.8) },
      });
      setRipple('start', t, 13.45, 0.72);
    } else {
      // Part 2B: Own-Tournament Schedule (constraints OK, zero sample banner, complete Round 1!)
      setCardHeight(${SHOT_H.v02});
      const snapP = easeOutCubic((t - 14.3) / 0.16);
      const driftP = clamp((t - 14.3) / 5.2);
      setShots({
        '02': { o: snapP, y: 0, s: 1.0 + 0.018 * driftP },
      });
      const flash = Math.max(0, 1 - (t - 14.3) / 0.22);
      el('snap-flash').style.opacity = (flash * 0.22).toFixed(4);
      const glowIn = easeOutCubic((t - 14.3) / 0.25);
      const glowOut = 1 - easeInOutCubic((t - 15.0) / 2.8);
      const glow = glowIn * glowOut;
      el('emerald-glow').style.opacity = (glow * 0.94).toFixed(4);
      if (glow > 0.04) {
        el('macro-card').style.borderColor = 'rgba(52, 211, 153, ' + (0.28 + 0.24 * glow).toFixed(3) + ')';
      }
    }
    return;
  }

  // Scene 3: Effortless Sharing (0:19.5 - 0:26.0, 6.5s)
  {
    const hIn = easeOutCubic((t - 19.55) / 0.45);
    setHeadline('共有も、\\nワンタップで。', hIn, (1 - hIn) * 18, 62);

    if (t < 22.3) {
      // Part 3A: Share sheet (starts cleanly at very top 共有・出力, zero clipped top line!)
      setCardHeight(${SHOT_H.v03});
      const pIn = easeOutCubic((t - 19.5) / 0.35);
      setShots({
        '03': { o: pIn, y: -12 * SCALE, s: 1.0 },
      });
      setRipple('link', t, 21.65, 0.62);
    } else {
      // Part 3B: Own-Tournament Locked Viewer (complete Round 1, zero half-cut rows!)
      const xf = easeOutCubic((t - 22.3) / 0.36);
      const curH = ${SHOT_H.v03} + (${SHOT_H.v04} - ${SHOT_H.v03}) * xf;
      setCardHeight(curH);
      const driftP = clamp((t - 22.3) / 3.7);
      setShots({
        '03': { o: 1 - xf, y: -12 * SCALE, lx: -xf * 38 },
        '04': { o: xf, y: 0, lx: (1 - xf) * 38, s: 1.0 + 0.015 * driftP },
      });
    }
  }
};
window.renderFrame(0);
</script>
</body>
</html>`;

const htmlFile = path.join(__dirname, '_render_stage_v3.html');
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
console.log(`DONE v3: ${outMp4} (${(st.size / (1024 * 1024)).toFixed(2)} MB)`);
