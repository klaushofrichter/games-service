// Hold'em's sounds (D-468), on the board only: recordings in assets/sounds, decoded once and played through the board
// kit's playSound, so the table's sound switch applies. Until they are loaded, or without them, small ones made here stand in.
import { audio, ping } from "/shared/board-kit.js";

const FILES = ["whistle", "brakes", "chips", "heap", "shuffle", "card", "knock", "win", "train"];
const GAIN = { whistle: 0.35, brakes: 0.4, chips: 0.8, heap: 0.7, shuffle: 0.7, card: 0.75, knock: 0.9, win: 0.45 };
const buffers = new Map();
let loading = null;
export function loadSounds(url) {
  loading ??= Promise.all(FILES.map(async (name) => {
    try {
      const ac = audio(), res = ac && (await fetch(url(`sounds/${name}.mp3`)));
      if (res?.ok) buffers.set(name, await ac.decodeAudioData(await res.arrayBuffer()));
    } catch {}
  }));
  return loading;
}
function play(ac, out, t, name, gain = 1, rate = 1) {
  const buf = buffers.get(name);
  if (!buf) return false;
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; src.playbackRate.value = rate; g.gain.value = (GAIN[name] ?? 0.6) * gain;
  src.connect(g).connect(out); src.start(t);
  return true;
}
/** A dry click or a card's slide, made of noise. */
let noise = null;
function burst(ac, out, t, from, to, dur, gain) {
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate / 2, ac.sampleRate); const d = noise.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1; }
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noise; f.type = "bandpass"; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out); src.start(t, Math.random() * 0.3); src.stop(t + dur + 0.02);
}
const wander = () => 0.94 + Math.random() * 0.12;
const flick = (ac, out, t, k = 1) => play(ac, out, t, "card", k, wander()) || burst(ac, out, t, 5200, 1800, 0.08, 0.35 * k);
export const sounds = {
  shuffle: (ac, t, out) => { play(ac, out, t, "shuffle") || Array.from({ length: 16 }, (_, k) => burst(ac, out, t + k * 0.025, 5500, 4000, 0.02, 0.15)); },
  deal: (n) => (ac, t, out) => { for (let k = 0; k < Math.min(n, 16); k++) flick(ac, out, t + k * 0.075, 0.55); },
  street: (n) => (ac, t, out) => { for (let k = 0; k < n; k++) flick(ac, out, t + k * 0.13); },
  check: (ac, t, out) => { play(ac, out, t, "knock") || [0, 0.11].forEach((d) => burst(ac, out, t + d, 260, 180, 0.07, 0.8)); },
  fold: (ac, t, out) => { flick(ac, out, t, 0.6); flick(ac, out, t + 0.06, 0.45); },
  /** A few chips, or a heap of them. */
  chips: (n) => (ac, t, out) => { play(ac, out, t, n > 6 ? "heap" : "chips", n > 6 ? 1 : 0.6 + n * 0.08, wander()) || Array.from({ length: n }, (_, k) => burst(ac, out, t + k * 0.05, 3400, 3000, 0.03, 0.4)); },
  win: (ac, t, out) => { play(ac, out, t + 0.1, "win") || [1568, 2093, 2637].forEach((f, k) => ping(ac, out, t + 0.2 + k * 0.08, { freq: f, partials: [1, 2.01], decay: 0.4, gain: 0.18 })); },
  whistle: (ac, t, out) => { play(ac, out, t, "whistle") || [440, 554].forEach((f) => ping(ac, out, t, { freq: f, partials: [1, 2], decay: 0.9, gain: 0.12 })); },
  brakes: (ac, t, out) => { play(ac, out, t, "brakes") || burst(ac, out, t, 3000, 500, 1.4, 0.12); },
};

/** How loud the train is: a choice in the board's settings. */
export const TRAIN = [["off", "Off"], ["faint", "Very soft"], ["soft", "Soft"], ["normal", "Normal"], ["loud", "Loud"]];
const LOUD = { off: 0, faint: 0.03, soft: 0.065, normal: 0.11, loud: 0.22 };
export const trainLevel = (prefs) => (prefs?.train === false ? "off" : prefs?.train in LOUD ? prefs.train : "soft");

/** The wheels on the rails: a soft loop that follows the train's speed. It stops with the sound, the setting or the game. */
export function trainSound(info) {
  let src = null, gain = null, speed = 1, gone = false;
  const level = () => (info()?.sound === false ? 0 : LOUD[trainLevel(info()?.prefs)] * Math.min(1, speed * 1.4));
  const update = () => {
    if (gone) return;
    const ac = audio(), buf = buffers.get("train");
    if (!ac || ac.state !== "running" || !buf) return;
    if (!src && level() > 0) {
      // Without a seam: the end blended into the beginning.
      const n = buf.length, x = Math.floor(buf.sampleRate * 0.8), from = buf.getChannelData(0), out = ac.createBuffer(1, n - x, buf.sampleRate), d = out.getChannelData(0);
      for (let i = 0; i < n - x; i++) d[i] = i < x ? from[i] * Math.sqrt(i / x) + from[n - x + i] * Math.sqrt(1 - i / x) : from[i];
      src = ac.createBufferSource(); src.buffer = out; src.loop = true; gain = ac.createGain(); gain.gain.value = 0;
      src.connect(gain).connect(ac.destination); src.start();
    }
    if (gain) { gain.gain.setTargetAtTime(level(), ac.currentTime, 0.4); src.playbackRate.setTargetAtTime(0.55 + 0.45 * speed, ac.currentTime, 0.2); }
  };
  const timer = setInterval(update, 1000);
  return { update, speed(k) { speed = k; update(); }, stop() { gone = true; clearInterval(timer); try { src?.stop(); } catch {} } };
}
