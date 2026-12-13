// audio.js — every sound is synthesised in WebAudio: soft stone footsteps,
// a glassy shard chime, the gate's grind, a wraith's cold hiss, and a low
// lantern hum under it all. No audio files, nothing loaded.

let ctx = null;
let master = null;
let muted = false;
let humNodes = null;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startLanternHum();
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, filterFreq, gain = 0.15, type = 'lowpass', delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  source.connect(filter).connect(env).connect(master);
  source.start(t0);
}

// The lantern itself: a warm low hum with a slow breathing wobble.
function startLanternHum() {
  if (!ctx || humNodes) return;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = 82;
  const gain = ctx.createGain();
  gain.gain.value = 0.018;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.4;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.008;
  lfo.connect(lfoGain).connect(gain.gain);
  osc.connect(gain).connect(master);
  osc.start();
  lfo.start();
  humNodes = { osc, lfo, gain };
}

export function playStep(sprinting) {
  noiseBurst(0.07, sprinting ? 900 : 620, sprinting ? 0.1 : 0.06);
}

export function playShard() {
  tone(880, 0.35, 'sine', 0.22);
  tone(1318, 0.45, 'sine', 0.18, null, 0.07);
  tone(1760, 0.6, 'triangle', 0.12, null, 0.14);
}

export function playGateOpen() {
  noiseBurst(1.1, 240, 0.3);
  tone(98, 1.2, 'sawtooth', 0.12, 65);
  tone(523, 0.7, 'triangle', 0.16, null, 0.55);
  tone(784, 0.9, 'triangle', 0.16, null, 0.72);
}

export function playWraithHit() {
  noiseBurst(0.5, 3200, 0.22, 'highpass');
  tone(392, 0.5, 'sawtooth', 0.14, 98);
}

export function playFlare() {
  noiseBurst(0.35, 1800, 0.18, 'bandpass');
  tone(1568, 0.4, 'sine', 0.1, 2093);
}

export function playChalk() {
  noiseBurst(0.09, 2400, 0.07, 'bandpass');
}

export function playOilLow() {
  tone(659, 0.18, 'square', 0.08);
  tone(659, 0.18, 'square', 0.08, null, 0.24);
}

export function playFloorClear() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, 'triangle', 0.18, null, i * 0.13));
}

export function playWon() {
  [392, 523, 659, 784, 1046, 1318].forEach((f, i) =>
    tone(f, 0.8, 'triangle', 0.18, null, i * 0.16),
  );
}

export function playLost() {
  tone(220, 1.4, 'triangle', 0.2, 55);
  noiseBurst(1.2, 300, 0.12);
}

export function playUiClick() {
  tone(740, 0.08, 'triangle', 0.12);
}
