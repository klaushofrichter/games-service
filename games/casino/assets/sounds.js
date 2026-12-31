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
/** A small ball on a wooden track (sounds/roll.mp3, half a second of itself before and after the circle that is played). */
let rolling = null;
fetch(new URL("./sounds/roll.mp3", import.meta.url)).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(1, 1, 44_100).decodeAudioData(b)).then((b) => (rolling = b)).catch(() => {});
/** The ball's run: it rolls, ever slower, deeper and softer, a little nearer once in every lap; then every stop, fret and hop as it happens. */
export const run = (r, late, old) => (a, t0, out) => {
  const t = t0 - late, end = r.hits.find((h) => h[1] === "leave")?.[0] ?? r.seconds;
  if (rolling && late < end) {
    const s = a.createBufferSource(), g = a.createGain();
    Object.assign(s, { buffer: rolling, loop: true, loopStart: 0.5, loopEnd: rolling.duration - 0.5 });
    g.gain.setValueAtTime(0.0001, t0);
    for (let at = late + 0.05; at < end; at += 0.05) {
      const k = 4 * Math.floor(at * 120), v = Math.abs(r.samples[k + 4] - r.samples[k]) * 120;
      g.gain.linearRampToValueAtTime(Math.min(1, at / 0.4) * 0.011 * v * (1 + 0.25 * Math.cos(r.samples[k])), t + at);
      s.playbackRate.linearRampToValueAtTime((old ? 0.48 : 0.55) + 0.04 * v, t + at);
    }
    g.gain.linearRampToValueAtTime(0.0001, t + end + 0.4);
    s.connect(g).connect(out); s.start(t0, 0.5); s.stop(t + end + 0.5);
  }
  for (const [at, what, v] of r.hits) if (at > late && v > 0.05 && what !== "leave") knock(a, out, t + at, { freq: { stud: 2500, fret: old ? 2900 : 3800, land: 1800, cone: 1500 }[what] ?? 2500, q: what === "land" ? 2 : 6, long: what === "stud" ? 0.09 : 0.055, gain: 0.03 + 0.4 * v });
};
