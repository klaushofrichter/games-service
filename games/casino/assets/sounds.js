// The sounds, made here: chips, the ball's run as physics.js worked it out, and what is said without words.
import { ping } from "/shared/board-kit.js";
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
export const tick = (a, t, out) => knock(a, out, t, { freq: 2400, q: 9, long: 0.03, gain: 0.2 });
export const bell = (a, t, out) => { for (const [d, freq] of [[0, 1046], [0.18, 1318]]) ping(a, out, t + d, { freq, partials: [1, 2.01, 3], decay: 1, gain: 0.16 }); };
export const number = (won) => (a, t, out) => (won ? [784, 988, 1175, 1568] : [880, 659]).forEach((freq, i) => ping(a, out, t + i * 0.11, { freq, partials: [1, 2.01, 3], decay: 0.9, gain: 0.17 }));
/** The ball's run: it rolls, ever slower, then every stop, fret and hop as it happens. */
export const run = (r, late, old) => (a, t0, out) => {
  const t = t0 - late, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), end = r.hits.find((h) => h[1] === "leave")?.[0] ?? r.seconds;
  s.buffer = hiss(a); s.loop = true; f.type = "bandpass"; f.Q.value = 1.3;
  g.gain.setValueAtTime(0.0001, t0);
  for (let at = Math.max(0.1, late); at < end; at += 0.15) { const k = 4 * Math.floor(at * 120), v = Math.abs(r.samples[k] - r.samples[k - 4]) * 120; g.gain.linearRampToValueAtTime(Math.min(0.34, 0.03 * v), t + at); f.frequency.linearRampToValueAtTime((old ? 320 : 420) + v * 48, t + at); }
  g.gain.linearRampToValueAtTime(0.0001, t + end + 0.5);
  s.connect(f).connect(g).connect(out); s.start(t0); s.stop(Math.max(t0 + 0.1, t + end + 0.6));
  for (const [at, what, v] of r.hits) if (at > late && v > 0.05 && what !== "leave") knock(a, out, t + at, { freq: { stud: 2500, fret: old ? 2900 : 3800, land: 1800, cone: 1500 }[what] ?? 2500, q: what === "land" ? 2 : 6, long: what === "stud" ? 0.09 : 0.055, gain: 0.05 + 0.6 * v });
};
