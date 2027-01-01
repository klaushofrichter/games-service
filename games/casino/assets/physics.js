// The ball: a real run, worked out beforehand in small steps, with lengths in wheel radii. The game draws the number; runs
// are tried from it until one comes to rest there by itself, so nothing pushes the ball at the end.
import { ORDER } from "./spots.js";
/** The two wheels, by their look. The old one has deep pockets with high frets between them: the ball hops less and lies sooner. */
export const WHEELS = {
  velvet: { track: 0.79, lip: 0.735, stud: 0.675, rotor: 0.615, pocketOut: 0.505, pocketIn: 0.385, fret: 0.034, hop: 1.08, again: 0.96 },
  silver: { track: 0.79, lip: 0.735, stud: 0.675, rotor: 0.615, pocketOut: 0.52, pocketIn: 0.35, fret: 0.045, hop: 1.05, again: 0.88 },
};
const STEP = (2 * Math.PI) / 37, DT = 1 / 480, BALL = 0.021, TAU = 2 * Math.PI;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const STUDS = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * (TAU / 8); return [Math.cos(a), Math.sin(a)]; });
const mod = (x, m) => ((x % m) + m) % m;

/** One run on a wheel. `rotor0`: how it stands; `from`: a ball that runs already, { th, w }. Gives a sample every 1/120 s: [ball angle, radius, height, rotor angle], and what was hit. */
export function run(seed, rotor0, wheel = "velvet", from = null) {
  const R = WHEELS[wheel], mid = (R.pocketOut + R.pocketIn) / 2;
  const rnd = rng(seed), out = [], hits = [];
  let th = rnd() * TAU, r = R.track, w = 4.9 + rnd() * 0.9, vr = 0, z = 0, vz = 0, rot = rotor0, wr = -2.5 - rnd() * 0.6, still = 0, left = false, last = -1, hops = 0;
  // (Where a running ball slows down is never quite the same: so every number can still come.)
  const drag = from ? 0.9 + rnd() * 0.2 : 1;
  if (from) { th = from.th; w = from.w; }
  const G = 5.4, GZ = 7.5, idle = -0.55;
  for (let k = 0; k < 480 * 22; k++) {
    const t = k * DT;
    wr += (idle - wr) * 0.11 * DT;
    rot += wr * DT;
    const air = z > 0.002;
    if (r >= R.lip && !left) {
      // On the track: rolling friction and air; it leaves when it is too slow for the slope.
      w -= drag * (0.26 + 0.036 * w * w) * DT;
      if (w * w * r < G) { left = true; hits.push([t, "leave", 0.2]); }
      r = R.track + 0.004 * Math.sin(th * 2 + 1) * Math.min(1, 6 / w);
    } else if (r > R.rotor) {
      // Down the slope, past the studs.
      vr += (r * w * w * 0.75 - G * 0.62) * DT;
      w -= 0.25 * w * DT;
      // (Only a ball beside their ring, and low, is looked at: this runs hundreds of times for one spin.)
      const min = BALL + 0.017;
      if (z < 0.05 && Math.abs(r - R.stud) < min + 0.001) for (const [ca, sa] of STUDS) {
        const dx = r * Math.cos(th) - R.stud * ca, dy = r * Math.sin(th) - R.stud * sa;
        if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
        const d = Math.hypot(dx, dy);
        if (d < min && z < 0.05) {
          let vx = vr * Math.cos(th) - r * w * Math.sin(th), vy = vr * Math.sin(th) + r * w * Math.cos(th);
          const j = (rnd() - 0.5) * 0.9, nx = (dx * Math.cos(j) - dy * Math.sin(j)) / d, ny = (dx * Math.sin(j) + dy * Math.cos(j)) / d, vn = vx * nx + vy * ny;
          if (vn < 0) { const e = 1.45 + rnd() * 0.2; vx -= e * vn * nx; vy -= e * vn * ny; vz = Math.min(0.7, 0.12 + Math.abs(vn) * 0.28); z = Math.max(z, 0.003); hits.push([t, "stud", Math.min(1, Math.abs(vn) / 1.6)]); }
          const x = R.stud * ca + (dx / d) * min, y = R.stud * sa + (dy / d) * min;
          r = Math.hypot(x, y); th = Math.atan2(y, x); vr = (vx * x + vy * y) / r; w = (vy * x - vx * y) / (r * r);
        }
      }
      if (r > R.lip) { r = R.lip; vr = -Math.abs(vr) * 0.3; }
    } else {
      // On the turning wheel: the numbers' ring slopes down to the pockets.
      const inPocket = r < R.pocketOut, rel = w - wr;
      if (!air) { w -= rel * (inPocket ? 1.1 : 0.4) * DT; vr -= vr * (inPocket ? 3 : 0.6) * DT; }
      vr += (r * w * w * 0.6 - (r > mid ? G * 0.55 : (-G * 0.35 * (mid - r)) / (mid - R.pocketIn))) * DT;
      if (r < R.pocketIn + BALL) { r = R.pocketIn + BALL; if (vr < 0) { hits.push([t, "cone", Math.min(1, -vr)]); vr = -vr * 0.45; } }
      if (inPocket || r < R.pocketOut + 0.01) {
        const a = mod(th - rot, TAU) + STEP / 2, p = Math.floor(a / STEP), into = a - p * STEP, half = BALL * 0.55 / r;
        if (z < R.fret && (into < half || into > STEP - half)) {
          const low = into < half, rv = w - wr, going = low ? rv < 0 : rv > 0;
          if (going) {
            const v = Math.abs(rv) * r;
            hits.push([t, "fret", Math.min(1, v / 1.4)]);
            if (v > 0.2 && z < 0.012 && rnd() < R.again) { hops++; vz = R.hop * (0.4 + v * (0.34 + rnd() * 0.42)); z = R.fret + 0.002; w = wr + rv * (0.74 + rnd() * 0.2); vr += (rnd() - 0.3) * v * 0.8; }
            else w = wr - rv * (0.32 + rnd() * 0.2);
          }
          if (z < R.fret) th += (low ? half - into : STEP - half - into);
        }
      }
    }
    if (z > 0 || vz > 0) { vz -= GZ * DT; z += vz * DT; if (z <= 0) { z = 0; if (vz < -0.25) { hits.push([t, "land", Math.min(1, -vz)]); vz = -vz * 0.5; } else vz = 0; } }
    r = Math.max(R.pocketIn, r + (left ? vr * DT : 0));
    th += w * DT;
    if (k % 4 === 0) out.push(th, r, z, rot);
    if (left && r < R.pocketOut && z === 0 && Math.abs(w - wr) * r < 0.05 && Math.abs(vr) < 0.05) { if (++still > 200) { last = Math.floor(mod(mod(th - rot, TAU) + STEP / 2, TAU) / STEP); break; } } else still = 0;
  }
  return { samples: out, hits, hops, pocket: last, seconds: out.length / 4 / 120 };
}
/** A run that ends in `number`, no longer than `longest` seconds, and in which the ball hops before it lies: one that drops in at once is dull (Klaus). */
export function runTo(number, seed, rotor0, wheel, longest = 12.4, from = null) {
  for (let i = 0; i < 3000; i++) { const x = run(seed + i * 7919, rotor0, wheel, from); if (x.pocket >= 0 && ORDER[x.pocket] === number && x.seconds < longest && (x.hops > 1 || i > 1500)) return { ...x, tried: i + 1 }; }
  return null;
}
/** The turning wheel left alone (radians a second, either way): ever slower, until it stands. After the ball's run once
 * round, or a little more, in some ten seconds; pushed by a hand it stops sooner (Klaus). */
export const slower = (turn, dt, byHand = false) => { const v = Math.abs(turn), left = v - (byHand ? 0.45 + 0.4 * v : 0.11 + 0.02 * v) * dt; return left > 0 ? Math.sign(turn) * left : 0; };
/** As fast as a hand may push it. */
export const PUSHED = 4.2;
/** While last bets are taken the ball keeps its place at the rim: a hand sets it going, then it is a little slower every
 * second (Klaus: not too fast at first). So fast it is after t seconds, and so far it has come. */
const FAST = 5.2, CALM = 4.7, OVER = 8, HAND = 0.45;
export const rollSpeed = (t) => FAST - ((FAST - CALM) * Math.min(t, OVER)) / OVER - FAST * Math.exp(-t / HAND);
export const rollAngle = (t) => { const k = Math.min(t, OVER); return FAST * k - ((FAST - CALM) * k * k) / (2 * OVER) + CALM * Math.max(0, t - OVER) - FAST * HAND * (1 - Math.exp(-t / HAND)); };
