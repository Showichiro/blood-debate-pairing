import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, 'audio.wav');

const sampleRate = 48000;
const duration = 30.0;
const numSamples = Math.floor(sampleRate * duration);
const channels = 2;

const left = new Float32Array(numSamples);
const right = new Float32Array(numSamples);

// Warm minimalist ambient chord progression synced to v3 timeline (0, 3.5, 10.5, 19.5, 26.0)
const chords = [
  { start: 0.0,  end: 4.0,  freqs: [130.81, 196.00, 246.94, 293.66] }, // Cmaj9
  { start: 3.5,  end: 11.0, freqs: [110.00, 164.81, 220.00, 261.63] }, // Am7
  { start: 10.5, end: 20.0, freqs: [146.83, 220.00, 261.63, 329.63] }, // Dm9
  { start: 19.5, end: 26.5, freqs: [164.81, 246.94, 293.66, 392.00] }, // Em7
  { start: 25.6, end: 30.0, freqs: [130.81, 196.00, 261.63, 329.63] }, // Cmaj
];

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

for (const chord of chords) {
  const i0 = Math.max(0, Math.floor(chord.start * sampleRate));
  const i1 = Math.min(numSamples, Math.floor(chord.end * sampleRate));
  for (let i = i0; i < i1; i++) {
    const t = i / sampleRate;
    const envIn = smoothstep(chord.start, chord.start + 1.1, t);
    const envOut = 1 - smoothstep(chord.end - 1.3, chord.end, t);
    const env = envIn * envOut;
    let sL = 0;
    let sR = 0;
    for (let k = 0; k < chord.freqs.length; k++) {
      const f = chord.freqs[k];
      const detuneL = 1 - 0.0012 * (k + 1);
      const detuneR = 1 + 0.0012 * (k + 1);
      const oscL = Math.sin(2 * Math.PI * f * detuneL * t) * 0.8 + Math.sin(2 * Math.PI * f * 2 * detuneL * t) * 0.14;
      const oscR = Math.sin(2 * Math.PI * f * detuneR * t) * 0.8 + Math.sin(2 * Math.PI * f * 2 * detuneR * t) * 0.14;
      const pan = k / Math.max(1, chord.freqs.length - 1);
      sL += oscL * (0.7 + 0.3 * (1 - pan));
      sR += oscR * (0.7 + 0.3 * pan);
    }
    const gain = 0.032 * env;
    left[i] += sL * gain;
    right[i] += sR * gain;
  }
}

function addPulse(timeSec, freq, amp, decay) {
  const start = Math.floor(timeSec * sampleRate);
  const len = Math.floor(decay * 5 * sampleRate);
  for (let j = 0; j < len && start + j < numSamples; j++) {
    const dt = j / sampleRate;
    const env = Math.exp(-dt / decay) * smoothstep(0, 0.004, dt);
    const val = Math.sin(2 * Math.PI * freq * dt) * env * amp;
    left[start + j] += val;
    right[start + j] += val;
  }
}

// Scene transition cues (3.5s, 10.5s, 19.5s, 26.0s)
for (const ts of [3.5, 10.5, 19.5, 26.0]) {
  addPulse(ts, 523.25, 0.035, 0.18);
  addPulse(ts, 1046.5, 0.015, 0.12);
}

// Subtle high-end percussive ticks matching 5 tacit-knowledge items (3.8, 4.35, 4.9, 5.45, 6.0)
const tickFreqs = [659.25, 739.99, 783.99, 880.00, 987.77];
[3.8, 4.35, 4.9, 5.45, 6.0].forEach((ts, idx) => {
  addPulse(ts, tickFreqs[idx], 0.028, 0.06);
  addPulse(ts + 0.01, tickFreqs[idx] * 2, 0.010, 0.035);
});

// Decisive tap + emerald resolve chord at 13.5s / 14.3s (Start -> Schedule generated)
addPulse(13.55, 180, 0.085, 0.025);
addPulse(14.30, 587.33, 0.058, 0.28); // D5
addPulse(14.38, 880.00, 0.048, 0.36); // A5
addPulse(14.46, 1174.66, 0.034, 0.50);// D6

// Crisp link-copy tap at 21.7s / 22.3s (Share -> Viewer)
addPulse(21.75, 210, 0.070, 0.022);
addPulse(22.30, 659.25, 0.042, 0.22); // E5
addPulse(22.38, 987.77, 0.030, 0.30); // B5

// Gentle master fade-in and fade-out
for (let i = 0; i < numSamples; i++) {
  const t = i / sampleRate;
  const master = smoothstep(0, 0.7, t) * (1 - smoothstep(28.2, 30.0, t));
  left[i] = Math.max(-0.98, Math.min(0.98, left[i] * master));
  right[i] = Math.max(-0.98, Math.min(0.98, right[i] * master));
}

const dataSize = numSamples * channels * 2;
const buf = Buffer.alloc(44 + dataSize);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + dataSize, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(channels, 22);
buf.writeUInt32LE(sampleRate, 24);
buf.writeUInt32LE(sampleRate * channels * 2, 28);
buf.writeUInt16LE(channels * 2, 32);
buf.writeUInt16LE(16, 34);
buf.write('data', 36);
buf.writeUInt32LE(dataSize, 40);

let off = 44;
for (let i = 0; i < numSamples; i++) {
  buf.writeInt16LE(Math.round(left[i] * 32767), off);
  buf.writeInt16LE(Math.round(right[i] * 32767), off + 2);
  off += 4;
}

fs.writeFileSync(outPath, buf);
console.log(`Generated ${outPath} (${buf.length} bytes, ${duration}s, 48kHz stereo)`);
