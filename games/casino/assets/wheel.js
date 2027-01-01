// The wheel: three pictures made once for each look (the bowl, the part that turns, the room's light on both) and the ball,
// which runs as physics.js worked it out. Lengths in wheel radii. What moves is a layer of its own, and its whole way is
// handed to the browser beforehand: so the graphics turn it by themselves, evenly, also while the page is busy (Klaus).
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
/** So long the ball runs at the rim at most, seconds: it is told where to go before. */
const ROLL = 14;
/** `pushed`: a hand turned the wheel, which nobody but the croupier may.
 * @param {HTMLElement} el @param {string} woodUrl @param {() => void} [pushed] */
export function wheel(el, woodUrl, pushed) {
  const art = {}, wood = new Image(), add = (cls, tag = "i") => { const e = document.createElement(tag); e.className = cls; el.append(e); return e; };
  const [bowl, rotor] = ["bowl", "rotor"].map((c) => add(c, "canvas")), shade = add("shade"), ghosts = [4, 3, 2, 1].map((n) => { const e = add("ball ghost"); e.style.opacity = 0.05 * (5 - n); return { e, late: n * 17 }; }), ballEl = add("ball"), light = add("light", "canvas");
  for (const c of [bowl, rotor, light]) c.width = c.height = PX;
  let look = "velvet", shown = "", gone = false, raf = 0;
  /** The way that is under way: { at: seconds of each point, rot: the wheel's angle there, ball: [angle, radius, height] or null, until: when the ball lies }. */
  let way = null, clock = null, moving = [], rot = 0.3, lock = null, rolling = false;
  function draw() {
    if (gone) return;
    const A = (art[look] ??= paint(look, wood));
    for (const [c, pic] of [[bowl, A.bowl], [rotor, A.rotor], [light, A.light]]) { const g = c.getContext("2d"); g.clearRect(0, 0, PX, PX); g.drawImage(pic, 0, 0); }
    shown = look; const [a, b, c] = LOOK[look].ball; el.style.setProperty("--b1", a); el.style.setProperty("--b2", b); el.style.setProperty("--b3", c);
  }
  const fresh = () => { for (const k of Object.keys(art)) delete art[k]; draw(); };
  wood.onload = fresh; wood.src = woodUrl;
  document.fonts?.ready.then(fresh);
  // ---------- where everything is ----------
  const R = () => (el.offsetWidth / 2) * (U / C), turnOf = (a) => `rotate(${a.toFixed(5)}rad)`;
  const spot = ([th, r, z], dx = 0, dy = 0, s = 1) => `translate(${(Math.cos(th) * r * R() + dx).toFixed(2)}px, ${(Math.sin(th) * r * R() + dy).toFixed(2)}px) scale(${s.toFixed(3)})`;
  const ballAt = (b) => spot(b, 0, 0, 1 + b[2] * 1.6), shadeAt = (b) => spot(b, 2.6 + b[2] * 45, 3.9 + b[2] * 64, (1 + b[2] * 1.6) * (1 + b[2]));
  const now = () => (clock ? clock.currentTime / 1000 : 0);
  /** The point of the way before `t`, and how far on to the next one. */
  function near(t) { const { at } = way; let a = 0, b = at.length - 1; if (t >= at[b]) return [b, b, 0]; while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= t) a = m; else b = m; } return [a, b, Math.max(0, (t - at[a]) / (at[b] - at[a]))]; }
  const angle = (t = now()) => { if (!way) return rot; const [a, b, k] = near(t); return way.rot[a] + (way.rot[b] - way.rot[a]) * k; };
  /** How fast it turns, radians a second. */
  const speed = () => (way ? (angle(now() + 0.02) - angle(now() - 0.02)) / 0.04 : 0);
  /** It stands (or a hand holds it) at `rot`. */
  function stand() {
    for (const m of moving) m.cancel();
    moving = []; way = clock = null; rotor.style.transform = turnOf(rot);
    const b = lock === null ? null : [rot + lock, resting(), 0];
    el.classList.toggle("empty", !b); for (const g of ghosts) g.e.hidden = true;
    if (b) { ballEl.style.transform = ballAt(b); shade.style.transform = shadeAt(b); }
  }
  const resting = () => (WHEELS[look].pocketIn + WHEELS[look].pocketOut) / 2 - 0.01;
  /** The whole way at once, `late` seconds of it over already; at its end everything stands. */
  function go(next, late = 0) {
    const long = next.at.at(-1), offs = next.at.map((t) => t / long), frames = (f) => offs.map((offset, i) => ({ offset, transform: f(i) })), time = { duration: long * 1000, fill: "both" };
    const start = document.timeline.currentTime - late * 1000, run = (e, f, behind = 0) => { const m = e.animate(f, time); m.startTime = start + behind; return m; }, old = moving;
    way = next;
    clock = run(rotor, frames((i) => turnOf(next.rot[i])));
    moving = [clock];
    el.classList.toggle("empty", !next.ball);
    if (next.ball) {
      const f = frames((i) => ballAt(next.ball[i]));
      moving.push(run(ballEl, f), run(shade, frames((i) => shadeAt(next.ball[i]))));
      for (const g of ghosts) { g.e.hidden = !next.until; if (next.until) moving.push(run(g.e, f, g.late)); }
    }
    for (const m of old) m.cancel();
    clock.onfinish = () => { rot = next.rot.at(-1); if (next.until) lock = next.ball.at(-1)[0] - rot; rolling = false; stand(); };
  }
  /** Left alone it turns ever slower, until it stands (Klaus): the points of that, from `rot` on. */
  function coast(from, turn, byHand, t0 = 0) {
    const at = [], out = []; let a = from, v = turn, t = 0;
    while (v && t < 60) { for (let i = 0; i < 4 && v; i++) { v = slower(v, 1 / 60, byHand); a += v / 60; t += 1 / 60; } at.push(t0 + t); out.push(a); }
    return { at, rot: out };
  }
  const withBall = (rots) => (lock === null ? null : rots.map((a) => [a + lock, resting(), 0]));
  function leave(turn, byHand) { const c = coast(rot, turn, byHand); if (!c.at.length) return stand(); const rots = [rot, ...c.rot]; go({ at: [0, ...c.at], rot: rots, ball: withBall(rots) }); }
  // ---------- a hand on the ring of numbers and pockets ----------
  let grab = null, then = 0;
  const under = (e) => { const b = el.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; return { th: Math.atan2(y, x), r: Math.hypot(x, y) / (b.width / 2) / (U / C) }; };
  const running = () => rolling || (!!way?.until && now() < way.until);
  const onRing = (e) => { const { r } = under(e); return !running() && r < WHEELS[look].rotor + 0.01 && r > WHEELS[look].pocketIn - 0.01; };
  /** It is heavy: it follows the hand a little behind, and goes on as fast as it went. */
  function follow(ms) {
    if (gone || !grab) return;
    const dt = Math.min(0.05, (ms - then) / 1000), d = (grab.to - rot) * (1 - Math.exp(-dt * 22)); then = ms;
    rot += d; if (dt) grab.v += (d / dt - grab.v) * Math.min(1, dt * 14);
    if (Math.abs(d) > 1e-5) stand();
    raf = requestAnimationFrame(follow);
  }
  el.addEventListener("pointerdown", (e) => {
    if (grab || e.button > 0 || !onRing(e)) return;
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    if (way) { rot = angle(); if (way.until) lock = way.ball.at(-1)[0] - way.rot.at(-1); }
    stand();
    grab = { id: e.pointerId, th: under(e).th, to: rot, from: rot, told: false, v: 0 }; el.style.cursor = "grabbing"; then = performance.now(); raf = requestAnimationFrame(follow);
  });
  el.addEventListener("pointermove", (e) => {
    if (!grab) el.style.cursor = onRing(e) ? "grab" : "";
    if (grab?.id !== e.pointerId) return;
    const { th } = under(e), d = th - grab.th;
    grab.th = th; grab.to += d - TAU * Math.round(d / TAU);
    if (!grab.told && Math.abs(grab.to - grab.from) > 0.09) { grab.told = true; pushed?.(); }
  });
  const drop = () => { grab = null; cancelAnimationFrame(raf); el.style.cursor = ""; };
  const letGo = (e) => { if (grab?.id !== e.pointerId) return; const v = Math.max(-PUSHED, Math.min(PUSHED, grab.v)); drop(); if (Math.abs(v) >= 0.12) leave(v, true); };
  for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, letGo);
  draw(); stand(); leave(-0.5, false);
  return {
    look(l) { if (l === look && shown === l) return; look = l; draw(); if (!way) stand(); },
    /** The ball runs to `n`; `late`: ms of its run that are over already (a board that comes in meanwhile). Gives the run, for its sounds. */
    spin(n, seed, late = 0) {
      let on = null;
      if (rolling && way) { const t = now(), [a, b, k] = near(t); on = { th: (way.ball[a][0] + (way.ball[b][0] - way.ball[a][0]) * k) % TAU, w: rollSpeed(t) }; }
      rot = angle() % TAU; drop();
      const lag = on ? 0 : LAG, r = runTo(n, seed, rot + lag, look, undefined, on);
      rolling = false;
      if (!r) return null;
      const s = r.samples, at = [], rots = [], ball = [], end = s.length / 4 - 1, put = (i) => { at.push(i / 120); rots.push(s[i * 4 + 3] - lag * Math.exp(-i / 120 / PUSH)); ball.push([s[i * 4], s[i * 4 + 1], s[i * 4 + 2]]); };
      for (let i = 0; i < end; i += 2) put(i);
      put(end);
      // It goes on with the ball in its pocket until it stands.
      const until = at.at(-1), last = rots.at(-1), rest = ball.at(-1), c = coast(last, (rots.at(-1) - rots.at(-2)) / (at.at(-1) - at.at(-2)), false, until);
      c.at.forEach((x, i) => { at.push(x); rots.push(c.rot[i]); ball.push([rest[0] + c.rot[i] - last, rest[1], 0]); });
      go({ at, rot: rots, ball, until }, late / 1000);
      return r;
    },
    /** The ball sets out and stays at the rim until it is told where to go; `late`: ms that it has been running already. */
    roll(late = 0) {
      if (running()) return;
      const th = Math.random() * TAU, at = [], rots = [], ball = []; let a = (rot = angle()), v = speed(); drop();
      for (let i = 0; i <= ROLL * 60; i++) { const t = i / 60; at.push(t); rots.push(a); ball.push([th + rollAngle(t), WHEELS[look].track + 0.002 * Math.sin(t * 9), 0]); v += (-2.7 - v) / 60 / PUSH; a += v / 60; }
      rolling = true; lock = null;
      go({ at, rot: rots, ball, until: ROLL }, late / 1000);
    },
    /** The ball lies in the pocket of `n`, without a run (a board that comes in later). */
    rest(n) { if (running() || lock !== null) return; lock = ORDER.indexOf(n) * STEP; const v = speed(); rot = angle(); if (v) leave(v, false); else stand(); },
    get running() { return running(); },
    /** How fast it turns, in radians a second. */
    get turning() { return running() ? 2 : Math.abs(speed()); },
    destroy() { gone = true; cancelAnimationFrame(raf); for (const m of moving) m.cancel(); },
  };
}
