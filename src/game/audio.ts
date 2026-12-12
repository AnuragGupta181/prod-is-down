// Synthesized sound effects and a small step-sequencer soundtrack (Web Audio, no files).
import { settingsStore } from './store';

let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let noiseBuf: AudioBuffer;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  return ctx;
}

export function applyVolumes() {
  if (!ctx) return;
  const s = settingsStore.get();
  const on = s.muted ? 0 : 1;
  sfxBus.gain.value = s.sfx * 0.55 * on;
  musicBus.gain.value = s.music * 0.32 * on;
}
settingsStore.subscribe(applyVolumes);

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') void c.resume();
}

interface ToneOpts {
  freq: number;
  to?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  bus?: 'sfx' | 'music';
  attack?: number;
}

function tone({ freq, to, dur, type = 'square', vol = 0.2, delay = 0, bus = 'sfx', attack = 0.005 }: ToneOpts) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus === 'sfx' ? sfxBus : musicBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, freq = 1200, delay = 0, bus: 'sfx' | 'music' = 'sfx', q = 0.8) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus === 'sfx' ? sfxBus : musicBus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  incidentAlarm: (offline: number) => {
    [240, 360, 480].slice(0, offline).forEach(freq => tone({ freq, dur: .13, type: 'triangle', vol: .065 }));
  },
  click: () => tone({ freq: 660, dur: 0.05, vol: 0.12 }),
  lane: () => noise(0.08, 0.18, 2400, 0, 'sfx', 1.5),
  jump: () => tone({ freq: 300, to: 720, dur: 0.16, type: 'triangle', vol: 0.25 }),
  land: () => noise(0.06, 0.12, 500),
  slide: () => noise(0.25, 0.22, 900, 0, 'sfx', 0.6),
  coffee: (combo: number) => {
    const base = 880 * Math.pow(2, Math.min(combo - 1, 8) / 12);
    tone({ freq: base, dur: 0.07, type: 'square', vol: 0.09 });
    tone({ freq: base * 1.5, dur: 0.09, type: 'square', vol: 0.07, delay: 0.045 });
  },
  power: () => [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.1, type: 'triangle', vol: 0.2, delay: i * 0.05 })),
  shieldBreak: () => {
    noise(0.3, 0.3, 3000);
    tone({ freq: 1200, to: 200, dur: 0.3, type: 'sawtooth', vol: 0.12 });
  },
  stumble: () => {
    noise(0.2, 0.35, 300);
    tone({ freq: 180, to: 90, dur: 0.25, type: 'square', vol: 0.2 });
  },
  crash: () => {
    noise(0.7, 0.5, 200, 0, 'sfx', 0.5);
    tone({ freq: 220, to: 40, dur: 0.8, type: 'sawtooth', vol: 0.3 });
  },
  badge: () => [784, 988, 1175, 1568].forEach((f, i) => tone({ freq: f, dur: 0.09, vol: 0.12, delay: i * 0.07 })),
  count: (final: boolean) => tone({ freq: final ? 1046 : 523, dur: final ? 0.3 : 0.12, type: 'triangle', vol: 0.22 }),
  near: () => tone({ freq: 1400, to: 2000, dur: 0.08, type: 'sine', vol: 0.1 }),
  level: () => [392, 523, 784].forEach((f, i) => tone({ freq: f, dur: 0.18, type: 'sawtooth', vol: 0.1, delay: i * 0.09 })),
};

// ---- Music: a minimal tense chiptune loop whose tempo follows the incident level ----
const BASS = [0, 0, 12, 0, 3, 3, 15, 3, 5, 5, 17, 5, 3, 3, 15, 7];
const ARP = [12, 15, 19, 24, 19, 15, 12, 7];
let musicTimer = 0;
let nextNoteTime = 0;
let step = 0;
let tempo = 118;
let playing = false;
let intensity = 0;

function scheduler() {
  const c = ctx;
  if (!c || !playing) return;
  while (nextNoteTime < c.currentTime + 0.12) {
    const t = nextNoteTime - c.currentTime;
    const s = step % 16;
    const root = 110; // A2
    const bassNote = root * Math.pow(2, BASS[s] / 12);
    tone({ freq: bassNote, dur: 0.11, type: 'square', vol: 0.18, delay: t, bus: 'music' });
    if (s % 4 === 0) tone({ freq: 140, to: 45, dur: 0.12, type: 'sine', vol: 0.5, delay: t, bus: 'music' });
    if (s % 4 === 2 || intensity > 1) noise(0.03, 0.1, 8000, t, 'music', 1);
    if (s % 8 === 4) noise(0.12, 0.22, 1800, t, 'music', 0.7);
    if (intensity > 0 && s % 2 === 0) {
      const a = root * 2 * Math.pow(2, ARP[(step / 2) % 8 | 0] / 12);
      tone({ freq: a, dur: 0.08, type: 'triangle', vol: 0.07, delay: t, bus: 'music' });
    }
    nextNoteTime += 60 / tempo / 4;
    step++;
  }
}

export function startMusic() {
  const c = ensure();
  if (!c) return;
  if (playing) return;
  playing = true;
  nextNoteTime = c.currentTime + 0.05;
  step = 0;
  musicTimer = window.setInterval(scheduler, 25);
}

export function stopMusic() {
  playing = false;
  window.clearInterval(musicTimer);
}

export function setMusicLevel(bpm: number, level: number) {
  tempo = bpm;
  intensity = level;
}
