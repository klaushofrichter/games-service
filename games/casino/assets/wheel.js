// The wheel: three pictures made once for each look (the bowl, the part that turns, the room's light on both) and the ball,
// which runs as physics.js worked it out. Lengths in wheel radii.
import { ORDER, RED } from "./spots.js";
import { PUSHED, runTo, WHEELS, slower, rollAngle, rollSpeed } from "./physics.js";

const TAU = 2 * Math.PI, STEP = TAU / 37, PX = 900, C = PX / 2, U = C * 0.985;
const LOOK = {
  velvet: { rim: "#4a2412", track: ["#7a4420", "#bd8142", "#8b5226"], slope: ["#5b2e14", "#93532a"], red: "#ab1620", black: "#131112", zero: "#0d6b42", ink: "#fff4d8", inkRed: "#fff4d8", metal: ["#fff3c0", "#dfb253", "#82591a"], cone: ["#b36c32", "#5a2c12"], ball: ["#ffffff", "#ece7da", "#a29a89"], wood: 0.75 },
  // The old one: black lacquer with inlaid silver, deep pockets, numerals of metal, a stepped spire in the middle.
  silver: { rim: "#141414", track: ["#5c5c5c", "#a8a8a8", "#6e6e6e"], slope: ["#1c1c1c", "#4a4a4a"], red: "#c6c6c6", black: "#0d0d0d", zero: "#5b5b5b", ink: "#f2f2f2", inkRed: "#161616", metal: ["#ffffff", "#c9c9c9", "#5a5a5a"], cone: ["#777", "#1d1d1d"], ball: ["#ffffff", "#f3efe6", "#99958c"], wood: 0.3 },
};
const layer = () => { const c = document.createElement("canvas"); c.width = c.height = PX; const g = c.getContext("2d"); g.translate(C, C); return [c, g]; };

function paint(look, wood) {
  const L = LOOK[look], R = WHEELS[look], old = look === "silver", [bowl, b] = layer(), [rotor, r] = layer(), [light, l] = layer();
  const ring = (g, a, o, fill) => { g.beginPath(); g.arc(0, 0, a * U, 0, TAU); g.arc(0, 0, o * U, 0, TAU, true); g.fillStyle = fill; g.fill(); };
  const radial = (g, a, o, stops) => { const x = g.createRadialGradient(0, 0, a * U, 0, 0, o * U); for (const [p, c] of stops) x.addColorStop(p, c); return x; };
  const metal = (g, w = 0.7) => { const x = g.createLinearGradient(-w * U, -w * U, w * U, w * U), [h, m, d] = L.metal; for (const [p, c] of [[0, h], [0.22, m], [0.4, d], [0.55, m], [0.68, h], [0.85, m], [1, d]]) x.addColorStop(p, c); return x; };
  const grain = (g, a, o, alpha, parts = 0) => {
    if (!wood?.width) return;
    g.save(); g.beginPath(); g.arc(0, 0, a * U, 0, TAU); g.arc(0, 0, o * U, 0, TAU, true); g.clip(); g.globalAlpha = alpha; if (old) g.filter = "grayscale(1) contrast(1.2)";
    if (!parts) g.drawImage(wood, -U, -U, 2 * U, 2 * U);
    for (let i = 0; i < parts; i++) { g.save(); g.rotate((i * TAU) / parts); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, a * U, 0, TAU / parts + 0.004); g.clip(); g.rotate(TAU / parts / 2); g.scale(1, i % 2 ? 1 : -1); g.drawImage(wood, (i * 60) % 300, 100, 500, 330, 0, -0.32 * U, a * U, 0.64 * U); g.restore(); }
    g.restore();
  };
  // ---------- the bowl: rim, the ball's track, the slope with its stops ----------
  ring(b, 1, 0.84, L.rim); grain(b, 1, 0.84, L.wood);
  ring(b, 1, 0.84, radial(b, 0.84, 1, [[0, "rgba(0,0,0,.65)"], [0.2, "rgba(255,255,255,.16)"], [0.5, "rgba(255,255,255,.22)"], [0.85, "rgba(0,0,0,.25)"], [1, "rgba(0,0,0,.75)"]]));
  if (old) {
    // Inlay round the rim: two fine lines and a row of small fans.
    ring(b, 0.975, 0.969, L.metal[1]); ring(b, 0.875, 0.869, L.metal[1]);
    for (let i = 0; i < 48; i++) { b.save(); b.rotate((i * TAU) / 48); b.fillStyle = i % 2 ? "rgba(225,225,225,.78)" : "rgba(120,120,120,.7)"; b.beginPath(); b.moveTo(0.965 * U, 0); b.lineTo(0.88 * U, -0.03 * U); b.lineTo(0.88 * U, 0.03 * U); b.closePath(); b.fill(); b.restore(); }
  }
  ring(b, 0.852, 0.836, metal(b));
  ring(b, 0.838, R.lip, radial(b, R.lip, 0.838, [[0, L.track[0]], [0.35, L.track[1]], [0.7, L.track[2]], [1, "#120a05"]])); grain(b, 0.838, R.lip, 0.22);
  ring(b, R.lip, R.rotor, radial(b, R.rotor, R.lip, [[0, L.slope[0]], [0.9, L.slope[1]], [1, "rgba(255,240,210,.7)"]])); grain(b, R.lip - 0.004, R.rotor, 0.4);
  for (let i = 0; i < 8; i++) {
    b.save(); b.rotate((i + 0.5) * (TAU / 8)); b.translate(R.stud * U, 0); b.shadowColor = "rgba(0,0,0,.7)"; b.shadowBlur = 8; b.shadowOffsetY = 4;
    if (old) { // round heads in a collar
      b.fillStyle = L.metal[2]; b.beginPath(); b.arc(0, 0, 0.027 * U, 0, TAU); b.fill(); b.shadowColor = "transparent";
      const q = b.createRadialGradient(-3, -3, 1, 0, 0, 0.021 * U); q.addColorStop(0, "#fff"); q.addColorStop(0.5, L.metal[1]); q.addColorStop(1, "#333"); b.fillStyle = q; b.beginPath(); b.arc(0, 0, 0.02 * U, 0, TAU); b.fill();
    } else {
      if (i % 2) b.rotate(Math.PI / 2);
      const dia = (half) => { b.beginPath(); b.moveTo(-0.04 * U, 0); b.lineTo(0, -0.016 * U); b.lineTo(0.04 * U, 0); if (!half) b.lineTo(0, 0.016 * U); b.closePath(); b.fill(); };
      b.fillStyle = L.metal[1]; dia(false); b.shadowColor = "transparent"; b.fillStyle = L.metal[0]; dia(true);
    }
    b.restore();
  }
  // ---------- what turns: numbers, pockets and frets, the cone and what stands on it ----------
  ring(r, R.rotor, 0, "#0c0705"); ring(r, R.rotor - 0.004, R.rotor - 0.016, metal(r));
  const seat = (a, o, f) => { r.beginPath(); r.arc(0, 0, a * U, -STEP / 2, STEP / 2); r.arc(0, 0, o * U, STEP / 2, -STEP / 2, true); r.closePath(); r.fillStyle = f; r.fill(); };
  ORDER.forEach((n, i) => {
    r.save(); r.rotate(i * STEP);
    const c = n === 0 ? L.zero : RED.has(n) ? L.red : L.black, k = old ? 0.2 : 0;
    seat(R.rotor - 0.016, R.pocketOut, c); seat(R.pocketOut, R.pocketIn, c);
    seat(R.pocketOut, R.pocketIn, radial(r, R.pocketIn, R.pocketOut, [[0, `rgba(0,0,0,${0.7 + k / 2})`], [0.55, `rgba(0,0,0,${0.34 + k})`], [0.92, `rgba(0,0,0,${0.18 + k})`], [1, "rgba(0,0,0,.65)"]]));
    r.save(); r.translate(((R.rotor + R.pocketOut) / 2 - 0.004) * U, 0); r.rotate(Math.PI / 2); r.font = old ? `400 ${0.063 * U}px "Casino Film", Georgia, serif` : `700 ${0.064 * U}px "Times New Roman", Times, serif`; r.textAlign = "center"; r.textBaseline = "middle";
    if (old) { r.fillStyle = "rgba(0,0,0,.6)"; r.fillText(String(n), 0, 3); }
    r.fillStyle = RED.has(n) ? L.inkRed : L.ink; r.fillText(String(n), 0, 1.5); r.restore(); r.restore();
  });
  ring(r, R.pocketOut + 0.004, R.pocketOut - 0.004, metal(r));
  const thick = old ? 6.5 : 4;
  for (let i = 0; i < 37; i++) {
    r.save(); r.rotate((i + 0.5) * STEP); const x = R.pocketIn * U, w = (R.pocketOut - R.pocketIn) * U;
    r.fillStyle = "rgba(0,0,0,.6)"; r.fillRect(x, 1, w, thick + (old ? 4 : 1)); r.fillStyle = L.metal[1]; r.fillRect(x, -thick / 2, w, thick); r.fillStyle = L.metal[0]; r.fillRect(x, -thick / 2, w, 1.4);
    r.fillRect(R.pocketOut * U, -0.8, (R.rotor - 0.016 - R.pocketOut) * U, 1.6); r.restore();
  }
  ring(r, R.pocketIn, 0, radial(r, 0, R.pocketIn, [[0, L.cone[0]], [0.75, L.cone[1]], [1, "#0c0a08"]]));
  if (old) {
    // A sunburst of light and dark, as on the furniture of the time, and scallops at its edge.
    for (let i = 0; i < 24; i++) { r.save(); r.rotate((i * TAU) / 24); const g = r.createLinearGradient(0, 0, R.pocketIn * U, 0), c = i % 2 ? 205 : 28; g.addColorStop(0, `rgba(${c},${c},${c},.9)`); g.addColorStop(1, `rgba(${c * 0.55},${c * 0.55},${c * 0.55},.9)`); r.fillStyle = g; r.beginPath(); r.moveTo(0, 0); r.arc(0, 0, (R.pocketIn - 0.03) * U, -TAU / 48, TAU / 48); r.closePath(); r.fill(); r.restore(); }
    grain(r, R.pocketIn - 0.03, 0, 0.2);
    for (let i = 0; i < 24; i++) { r.save(); r.rotate(((i + 0.5) * TAU) / 24); r.fillStyle = "#111"; r.beginPath(); r.arc((R.pocketIn - 0.028) * U, 0, 0.022 * U, 0, TAU); r.fill(); r.strokeStyle = L.metal[1]; r.lineWidth = 1.5; r.stroke(); r.restore(); }
  } else { grain(r, R.pocketIn - 0.006, 0, 0.62, 8); for (let i = 0; i < 8; i++) { r.save(); r.rotate((i * TAU) / 8); r.fillStyle = "rgba(255,222,150,.5)"; r.fillRect(0.12 * U, -0.8, (R.pocketIn - 0.13) * U, 1.6); r.restore(); } }
  ring(r, R.pocketIn + 0.005, R.pocketIn - 0.009, metal(r));
  if (old) {
    for (const [a, k] of [[0.19, 0.9], [0.155, 1], [0.12, 0.85], [0.085, 1], [0.05, 1]]) { r.save(); r.shadowColor = "rgba(0,0,0,.6)"; r.shadowBlur = 10; r.shadowOffsetY = 5; r.globalAlpha = 1; ring(r, a, 0, metal(r, a)); r.restore(); ring(r, a, a - 0.005, `rgba(0,0,0,${0.35 * k})`); }
    for (let i = 0; i < 4; i++) { r.save(); r.rotate((i * TAU) / 4 + 0.4); r.shadowColor = "rgba(0,0,0,.6)"; r.shadowBlur = 8; r.shadowOffsetY = 5; r.fillStyle = L.metal[1]; r.beginPath(); r.moveTo(0.05 * U, -0.012 * U); r.lineTo(0.22 * U, -0.005 * U); r.lineTo(0.22 * U, 0.005 * U); r.lineTo(0.05 * U, 0.012 * U); r.closePath(); r.fill(); r.strokeStyle = L.metal[0]; r.lineWidth = 4.5; r.beginPath(); r.arc(0.243 * U, 0, 0.022 * U, 0, TAU); r.stroke(); r.restore(); }
  } else {
    ring(r, 0.13, 0, metal(r, 0.13)); ring(r, 0.112, 0.104, "rgba(0,0,0,.35)");
    for (let i = 0; i < 4; i++) {
      r.save(); r.rotate((i * TAU) / 4); r.shadowColor = "rgba(0,0,0,.65)"; r.shadowBlur = 11; r.shadowOffsetY = 6;
      const g = r.createLinearGradient(0, -0.016 * U, 0, 0.016 * U); g.addColorStop(0, L.metal[0]); g.addColorStop(0.5, L.metal[1]); g.addColorStop(1, L.metal[2]); r.fillStyle = g; r.beginPath(); r.roundRect(0.02 * U, -0.0125 * U, 0.19 * U, 0.025 * U, 0.012 * U); r.fill();
      const q = r.createRadialGradient(0.205 * U, -0.01 * U, 1, 0.215 * U, 0, 0.032 * U); q.addColorStop(0, "#fff"); q.addColorStop(0.35, L.metal[1]); q.addColorStop(1, L.metal[2]); r.fillStyle = q; r.beginPath(); r.arc(0.215 * U, 0, 0.03 * U, 0, TAU); r.fill(); r.restore();
    }
  }
  { const q = r.createRadialGradient(-0.02 * U, -0.025 * U, 1, 0, 0, 0.062 * U); q.addColorStop(0, "#fff"); q.addColorStop(0.3, L.metal[0]); q.addColorStop(0.65, L.metal[1]); q.addColorStop(1, L.metal[2]); r.fillStyle = q; r.beginPath(); r.arc(0, 0, (old ? 0.032 : 0.06) * U, 0, TAU); r.fill(); }
  // ---------- the room's light stands still while the wheel turns under it ----------
  const c = l.createConicGradient(-2.4, 0, 0), k = old ? 1.35 : 1; for (const [p, a] of [[0, 0.3], [0.06, 0.1], [0.14, 0], [0.42, 0], [0.5, 0.17], [0.58, 0], [0.88, 0], [0.95, 0.12], [1, 0.3]]) c.addColorStop(p, `rgba(255,248,230,${a * k})`); ring(l, 0.99, 0, c);
  const s = l.createLinearGradient(-U, -U, U, U); s.addColorStop(0, "rgba(0,0,0,0)"); s.addColorStop(0.55, "rgba(0,0,0,.05)"); s.addColorStop(1, "rgba(0,0,0,.42)"); ring(l, 1, 0, s);
  ring(l, R.rotor + 0.012, R.rotor - 0.03, radial(l, R.rotor - 0.03, R.rotor + 0.012, [[0, "rgba(0,0,0,0)"], [0.7, "rgba(0,0,0,.6)"], [1, "rgba(0,0,0,0)"]]));
  return { bowl, rotor, light };
}

/** A wheel that stands, or nearly, is pushed: it takes PUSH seconds to gather its speed, and is LAG behind the run until then. */
const PUSH = 0.7, LAG = 1.5;
/** `pushed`: a hand turned the wheel, which nobody but the croupier may.
 * @param {HTMLCanvasElement} canvas @param {string} woodUrl @param {() => void} [pushed] */
export function wheel(canvas, woodUrl, pushed) {
  const g = canvas.getContext("2d"), art = {}, wood = new Image();
  canvas.width = canvas.height = PX;
  let look = "velvet", rot = 0.3, ball = null, lock = null, trail = [], play = null, then = performance.now(), raf = 0, odd = 0, gone = false, turn = -0.5, stale = true, rolling = null;
  /** The hand on the ring of numbers and pockets: where it holds it, and how fast it went lately. */
  let grab = null, byHand = false;
  const under = (e) => { const b = canvas.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; return { th: Math.atan2(y, x), r: Math.hypot(x, y) / (b.width / 2) / (U / C) }; };
  const onRing = (e) => { const { r } = under(e); return !play && !rolling && r < WHEELS[look].rotor + 0.01 && r > WHEELS[look].pocketIn - 0.01; };
  canvas.addEventListener("pointerdown", (e) => {
    if (grab || e.button > 0 || !onRing(e)) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, th: under(e).th, to: rot, from: rot, told: false, v: 0 }; turn = 0; byHand = true; canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!grab) canvas.style.cursor = onRing(e) ? "grab" : "";
    if (grab?.id !== e.pointerId) return;
    const { th } = under(e), d = th - grab.th;
    grab.th = th; grab.to += d - TAU * Math.round(d / TAU);
    if (!grab.told && Math.abs(grab.to - grab.from) > 0.09) { grab.told = true; pushed?.(); }
  });
  const letGo = (e) => { if (grab?.id !== e.pointerId) return; turn = Math.max(-PUSHED, Math.min(PUSHED, grab.v)); if (Math.abs(turn) < 0.12) turn = 0; grab = null; canvas.style.cursor = ""; };
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, letGo);
  const fresh = () => { for (const k of Object.keys(art)) delete art[k]; stale = true; };
  wood.onload = fresh; wood.src = woodUrl;
  document.fonts?.ready.then(fresh);
  function draw() {
    const A = (art[look] ??= paint(look, wood)), L = LOOK[look];
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, PX, PX); g.drawImage(A.bowl, 0, 0);
    g.translate(C, C); g.save(); g.rotate(rot); g.drawImage(A.rotor, -C, -C); g.restore();
    if (ball) {
      const [th, r, z] = ball, x = Math.cos(th) * r * U, y = Math.sin(th) * r * U, s = 0.027 * U * (1 + z * 1.6);
      trail.forEach(([a, q], i) => { g.globalAlpha = 0.055 * i; g.fillStyle = L.ball[0]; g.beginPath(); g.arc(Math.cos(a) * q * U, Math.sin(a) * q * U, s * 0.9, 0, TAU); g.fill(); }); g.globalAlpha = 1;
      g.fillStyle = `rgba(0,0,0,${0.55 / (1 + z * 6)})`; g.beginPath(); g.arc(x + 4 + z * 70, y + 6 + z * 100, s * (1 + z), 0, TAU); g.fill();
      const q = g.createRadialGradient(x - s * 0.35, y - s * 0.4, 1, x, y, s); q.addColorStop(0, L.ball[0]); q.addColorStop(0.55, L.ball[1]); q.addColorStop(1, L.ball[2]); g.fillStyle = q; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(A.light, 0, 0);
  }
  function frame(now) {
    if (gone) return;
    const dt = Math.min(0.05, (now - then) / 1000); then = now;
    if (play || rolling) { grab = null; byHand = false; }
    if (play) {
      const s = play.samples, i = Math.min(s.length / 4 - 1, Math.max(0, Math.floor(((now - play.t0) / 1000) * 120))), k = i * 4;
      if (ball) { trail.push([ball[0], ball[1]]); if (trail.length > 6) trail.shift(); }
      ball = [s[k], s[k + 1], s[k + 2]]; rot = s[k + 3] - play.lag * Math.exp((play.t0 - now) / 1000 / PUSH);
      if (i === s.length / 4 - 1) { lock = ball[0] - rot; turn = (s[k + 3] - s[k - 1]) * 120; play = null; trail = []; }
    } else if (rolling) {
      // Last bets: the ball runs along the rim, against the wheel.
      const t = (now - rolling.t0) / 1000;
      if (ball) { trail.push([ball[0], ball[1]]); if (trail.length > 6) trail.shift(); }
      ball = [rolling.th + rollAngle(t), WHEELS[look].track + 0.002 * Math.sin(t * 9), 0];
      turn += (-2.7 - turn) * Math.min(1, dt / PUSH); rot += turn * dt;
    } else if (grab) {
      // It is heavy: it follows the hand a little behind, and goes on as fast as it went.
      const d = (grab.to - rot) * (1 - Math.exp(-dt * 22));
      rot += d; if (dt) grab.v += (d / dt - grab.v) * Math.min(1, dt * 14);
      if (Math.abs(d) > 1e-5) stale = true;
      if (ball) ball[0] = rot + lock;
    } else if (turn) {
      // Left alone it turns ever slower, until it stands (Klaus).
      turn = slower(turn, dt, byHand); rot += turn * dt;
      if (ball) ball[0] = rot + lock;
    }
    // Slowly turning, half the frames are enough; standing still, none.
    if (play || rolling || stale || (turn && (byHand || (odd ^= 1)))) { stale = false; draw(); }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    look(l) { if (l !== look) stale = true; look = l; },
    /** The ball runs to `n`; `late`: ms of its run that are over already (a board that comes in meanwhile). Gives the run, for its sounds. */
    spin(n, seed, late = 0) { const now = performance.now(), on = rolling && ball && { th: ball[0] % TAU, w: rollSpeed((now - rolling.t0) / 1000) }, lag = on ? 0 : LAG, r = runTo(n, seed, (rot % TAU) + lag, look, undefined, on || null); rolling = null; if (!r) return null; if (!on) trail = []; play = { ...r, lag, t0: now - late }; return r; },
    /** The ball sets out and stays at the rim until it is told where to go; `late`: ms that it has been running already. */
    roll(late = 0) { if (rolling || play) return; trail = []; rolling = { t0: performance.now() - late, th: Math.random() * TAU }; },
    /** The ball lies in the pocket of `n`, without a run (a board that comes in later). */
    rest(n) { if (play || ball) return; const R = WHEELS[look]; lock = ORDER.indexOf(n) * STEP; ball = [rot + lock, (R.pocketIn + R.pocketOut) / 2 - 0.01, 0]; stale = true; },
    get running() { return !!play || !!rolling; },
    /** How fast it turns, in radians a second. */
    get turning() { return play || rolling ? 2 : Math.abs(turn); },
    destroy() { gone = true; cancelAnimationFrame(raf); },
  };
}
