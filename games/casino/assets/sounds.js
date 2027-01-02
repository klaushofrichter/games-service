// The sounds, made here: chips, the ball's run as physics.js worked it out, and what is said without words.
import { ping } from "/shared/board-kit.js";
import { rollAngle, rollSpeed } from "./physics.js";
let noise = null;
const hiss = (a) => { if (!noise) { noise = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noise; };
/** A short knock of filtered noise. */
function knock(a, out, t, { freq, q = 6, long = 0.05, gain }) {
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = hiss(a); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.8, long + 0.03);
}
const clay = (a, out, t, gain) => { knock(a, out, t, { freq: 3300 + Math.random() * 600, q: 7, long: 0.035, gain }); ping(a, out, t, { freq: 4300 + Math.random() * 500, partials: [1, 1.71], decay: 0.06, gain: gain * 0.2 }); };
export const chip = (a, t, out) => { clay(a, out, t, 0.4); clay(a, out, t + 0.055, 0.2); };
export const back = (a, t, out) => { knock(a, out, t, { freq: 1400, q: 0.8, long: 0.2, gain: 0.14 }); clay(a, out, t + 0.17, 0.25); };
export const rake = (a, t, out) => { knock(a, out, t, { freq: 1100, q: 0.7, long: 0.55, gain: 0.2 }); for (let i = 0; i < 9; i++) clay(a, out, t + 0.05 + i * 0.06 + Math.random() * 0.03, 0.16); };
export const payOut = (a, t, out) => { for (let i = 0; i < 6; i++) clay(a, out, t + i * 0.075, 0.3 - i * 0.02); };
export const bell = (a, t, out) => { for (const [d, freq] of [[0, 1046], [0.18, 1318]]) ping(a, out, t + d, { freq, partials: [1, 2.01, 3], decay: 1, gain: 0.16 }); };
export const number = (won) => (a, t, out) => (won ? [784, 988, 1175, 1568] : [880, 659]).forEach((freq, i) => ping(a, out, t + i * 0.11, { freq, partials: [1, 2.01, 3], decay: 0.9, gain: 0.17 }));
/** The recorded ones. Of the rolling ball half a second before and after the circle that is played. */
const files = {};
for (const n of ["roll", "no-velvet", "no-silver", "fanfare-velvet", "fanfare-silver"]) fetch(new URL(`./sounds/${n}.mp3`, import.meta.url)).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, 44_100).decodeAudioData(b)).then((b) => (files[n] = b)).catch(() => {});
const file = (name, gain) => (a, t, out) => { if (!files[name]) return; const s = a.createBufferSource(), g = a.createGain(); s.buffer = files[name]; g.gain.value = gain; s.connect(g).connect(out); s.start(t); };
/** That can't be: a knock on the wood and two falling tones, or a muted trumpet. */
export const no = (look) => look === "silver" ? file("no-silver", 0.5) : (a, t, out) => { file("no-velvet", 0.8)(a, t, out); for (const [d, freq] of [[0.26, 233], [0.4, 185]]) ping(a, out, t + d, { freq, partials: [1, 2, 3.01], decay: 0.3, gain: 0.16 }); };
export const fanfare = (look) => file(`fanfare-${look}`, 0.55);
/** Nobody is ahead: four tones that sink, the last one long. */
export const sigh = (look) => (a, t, out) => [[0, 392], [0.34, 370], [0.68, 349], [1.02, 311]].forEach(([d, freq], i) => ping(a, out, t + d, { freq: freq / (look === "silver" ? 2 : 1), partials: [1, 2, 3.01, 4.02], decay: i === 3 ? 2 : 0.6, gain: 0.2 }));
export const cut = (a, t, out) => ping(a, out, t, { freq: 784, partials: [1, 2.01, 3], decay: 1.2, gain: 0.2 });
/** The ball at the rim while last bets are taken: `left` seconds. It ends when `stopRoll` says so, or by itself. */
let circling = null;
const old = (look) => look === "silver";
export const roll = (left, look, t1) => (a, t0, out) => {
  if (!files.roll) return;
  const s = a.createBufferSource(), g = a.createGain();
  Object.assign(s, { buffer: files.roll, loop: true, loopStart: 0.5, loopEnd: files.roll.duration - 0.5 });
  g.gain.setValueAtTime(0.0001, t0);
  for (let at = 0.05; at < left; at += 0.05) { const v = rollSpeed(t1 + at); g.gain.linearRampToValueAtTime(Math.min(1, at / 0.6) * 0.028 * v * (1 + 0.25 * Math.cos(rollAngle(t1 + at))), t0 + at); s.playbackRate.linearRampToValueAtTime((old(look) ? 0.48 : 0.55) + 0.1 * v, t0 + at); }
  s.connect(g).connect(out); s.start(t0, 0.5); s.stop(t0 + left + 1);
  circling = { a, g };
};
export const stopRoll = () => { if (circling) { const { a, g } = circling; circling = null; g.gain.cancelScheduledValues(a.currentTime); g.gain.setTargetAtTime(0, a.currentTime, 0.12); } };
/** The ball's run: it rolls, ever slower, deeper and softer, a little nearer once in every lap; then every stop, fret and hop as it happens. */
export const run = (r, late, dark) => (a, t0, out) => {
  const t = t0 - late, end = r.hits.find((h) => h[1] === "leave")?.[0] ?? r.seconds;
  if (files.roll && late < end) {
    const s = a.createBufferSource(), g = a.createGain();
    Object.assign(s, { buffer: files.roll, loop: true, loopStart: 0.5, loopEnd: files.roll.duration - 0.5 });
    g.gain.setValueAtTime(0.0001, t0);
    for (let at = late + 0.05; at < end; at += 0.05) {
      const k = 4 * Math.floor(at * 120), v = Math.abs(r.samples[k + 4] - r.samples[k]) * 120;
      g.gain.linearRampToValueAtTime(Math.min(1, at / 0.4) * 0.028 * v * (1 + 0.25 * Math.cos(r.samples[k])), t + at);
      s.playbackRate.linearRampToValueAtTime((dark ? 0.48 : 0.55) + 0.1 * v, t + at);
    }
    g.gain.linearRampToValueAtTime(0.0001, t + end + 0.4);
    s.connect(g).connect(out); s.start(t0, 0.5); s.stop(t + end + 0.5);
  }
  for (const [at, what, v] of r.hits) if (at > late && v > 0.05 && what !== "leave") knock(a, out, t + at, { freq: { stud: 2500, fret: dark ? 2900 : 3800, land: 1800, cone: 1500 }[what] ?? 2500, q: what === "land" ? 2 : 6, long: what === "stud" ? 0.09 : 0.055, gain: 0.03 + 0.4 * v });
};
