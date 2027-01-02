// Casino's board: a long roulette table for eight, the wheel at one end and the cloth beside it. Each player's chips lie in a
// tray at their seat. Fingers may put chips down and move them, several at once; what they did waits, pulsing, until the player
// whose chips they are says yes on the phone. So everybody may reach over the table, and nobody can bet for another.
import { esc, inkOn, localFrame, playerColor, playSound, remainingMs, ROT, seatPlates, touchScroll, useStyles } from "/shared/board-kit.js";
import { cell, CH, colorOf, CW, DH, EVEN, SIZE, SPOTS, spotAt, whoBet, ZW, CO, pays } from "./assets/spots.js";
import { graph } from "./assets/graph.js";
import { CLOSING_MS, SPIN_MS, VALUES } from "./assets/table.js";
import { wheel } from "./assets/wheel.js";
import { background } from "./assets/music.js";
import { back, bell, chip, cut, fanfare, no, number, payOut, rake, roll, run, sigh, stopRoll } from "./assets/sounds.js";

const CLOTH = { x: 822, y: 227 }, HUB = { x: 518, y: 540 };
const TRAY = { south: [0, 902], north: [0, 178], west: [184, 540], east: [1736, 540] };
const EDGE = 60; // px from the board's edge to the middle of a name card: nearer than the platform's, so that the cloth can be large (Klaus)
/** The points without what the house lent. */
const worth = (p) => p.points - p.owed;
/** So much further apart lie the chips of a pile that has won, so that everybody's colour is seen. */
const FAN = 1.45;
const short = (n) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : String(n));
/** How chips move by themselves: they gather speed and slow down as they arrive, and longer ways take longer. */
const MOVE = "cubic-bezier(.45,.05,.2,1)", span = (dx, dy) => Math.min(850, 190 + 0.55 * Math.hypot(dx, dy));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const LOOKS = [{ value: "velvet", label: "Velvet", hint: "A private salon on the Riviera in the sixties." }, { value: "silver", label: "Silver screen", hint: "A night club in a film of the forties, black and white." }];

function cloth() {
  const at = (b, cls, html, data = "") => `<div class="cs-cell ${cls}" ${data} style="left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px">${html}</div>`, n36 = Array.from({ length: 36 }, (_, i) => i + 1);
  return at(cell(0), "zero", "<b>0</b>", 'data-n="0"')
    + n36.map((n) => at(cell(n), colorOf(n), `<i>${n}</i><b>${n}</b>`, `data-n="${n}"`)).join("")
    + [0, 1, 2].map((r) => at([ZW + 12 * CW, r * CH, CO, CH], "out", "<span>2 : 1</span>", `data-s="column${3 - r}"`)).join("")
    + ["First dozen", "Second dozen", "Third dozen"].map((t, i) => at([ZW + i * 4 * CW, 3 * CH, 4 * CW, DH], "out", `<span>${t}</span>`, `data-s="dozen${i + 1}"`)).join("")
    + EVEN.map(([id, t], i) => at([ZW + i * 2 * CW, 3 * CH + DH, 2 * CW, DH], "out", id === "red" || id === "black" ? `<em class="${id}"></em>` : `<span>${t}</span>`, `data-s="${id}"`)).join("");
}

export function mount(root, ctx) {
  useStyles("/games/casino/board.css");
  root.insertAdjacentHTML("beforeend", `<div class="cs-root" data-look="velvet"><div class="cs-room"></div><div class="cs-fan"></div>
    <div class="cs-table"><div class="cs-felt"></div></div><div class="cs-bowl"></div>
    <div class="cs-cloth" style="left:${CLOTH.x}px;top:${CLOTH.y}px;width:${SIZE.w}px;height:${SIZE.h}px">${cloth()}<div class="cs-chips"></div><div class="cs-pays"></div><div class="cs-marker"></div></div><div class="cs-wait" style="left:${CLOTH.x}px;top:${CLOTH.y}px"></div>
    <div class="cs-wheel"></div><div class="cs-hub" style="left:${HUB.x}px;top:${HUB.y}px"></div>
    <div class="cs-trays"></div><div class="cs-slot"><button type="button" class="cs-pull" aria-label="What the last spin brought">${ICON.list}</button><div class="cs-bill"><div></div></div></div><div class="cs-slot right"><button type="button" class="cs-pull right" aria-label="How the evening ended">${ICON.cup}</button><div class="cs-final"><div></div></div></div><div class="cs-rain"></div><div class="cs-people"></div><div class="cs-info"><div></div></div><div class="cs-sign far"></div><div class="cs-sign near"></div><div class="cs-seats"></div><div class="cs-free"></div><div class="cs-grain"></div><div class="cs-held"></div></div>`);
  const box = root.lastElementChild, $ = (s) => box.querySelector(s), chipsEl = $(".cs-chips"), waitEl = $(".cs-wait"), hub = $(".cs-hub"), clothEl = $(".cs-cloth"), marker = $(".cs-marker");
  // Nobody but the croupier turns the wheel. A hand may, for fun, while no ball runs; the table doesn't like it (Klaus).
  const w = wheel($(".cs-wheel"), "/games/casino/assets/wood.webp", () => { if (view) playSound(info, "casino-no", no(view.look)); });
  const sound = background(ctx.assetUrl ?? ((p) => `/games/casino/assets/${p}`), box);
  let view = null, info = null, gone = false, told = false, trusted = null, late = null, busy = Promise.resolve(), armed = null, lastSec = null;
  /** The points while the bets are still being paid; null: as they are. */
  let held = null;
  /** The chips of the spin that just ended still lie there, with what became of them (D-583); and while they are cleared away, until when. */
  let due = false, cleaning = null, line = false;
  const shown = new Map(); // chips on the cloth: "seat|spot" → { el, amount }
  const seatOf = (seat) => { const p = info.seatPositions[seat]; return p && (p.edge === "south" ? { ...p, y: 1080 - EDGE } : p.edge === "north" ? { ...p, y: EDGE } : { ...p, x: p.edge === "west" ? EDGE : 1920 - EDGE }); };
  const trayAt = (seat) => { const p = seatOf(seat), [x, y] = TRAY[p.edge]; return { x: x || p.x, y, rot: p.rot }; };
  const mine = (seat) => info.controlSeats.includes(seat) && view.players.some((p) => p.seat === seat && !p.done);
  const color = (seat) => playerColor(info, seat);
  const face = (f) => `/games/casino/assets/${view.look}/${f}.webp`;
  /** One chip for a player's bet on a field, with all of it on it (Klaus). */
  const inside = (amount) => `<span>${short(amount)}</span>`;
  const disc = (seat, amount, cls = "") => `<div class="cs-chip ${cls}" style="--c:${color(seat)};--ink:${inkOn(color(seat))}">${inside(amount)}</div>`;
  /** How the cloth is printed (Klaus): for one side, as on a real table, or for north and south, every number twice. As set for this board, or by where people sit: for both sides when they sit at both, else as the board is turned. AI players don't read. */
  const printed = () => {
    const set = info.prefs?.cloth ?? "auto", front = info.frontEdge ?? "south", at = (edge) => info.players.some((p) => p.kind === "human" && p.location === "local" && p.seat !== null && info.seatEdges[p.seat] === edge);
    if (set === "north" || set === "south") return { num: "one", face: set, front };
    return { num: set === "both" || (!info.remote && at("north") && at("south")) ? "both" : "one", face: front, front };
  };
  /** A chip lies a little nearer to the reader than what is printed in the field, so that this can still be read. */
  const lower = (s) => {
    const to = { south: 1, north: -1 }[box.dataset.face] ?? 0;
    return s.kind === "even" ? 19 * to : s.kind === "column" ? 34 * to : s.kind === "number" && s.id !== "0" && box.dataset.num === "one" ? 36 * to : 0;
  };
  /** In a dozen there is room beside the words, on the reader's right. */
  const beside = (s) => (s.kind === "dozen" ? 88 * ({ south: 1, north: -1 }[box.dataset.face] ?? 0) : 0);
  const anyone = () => info.controlSeats.find((s) => view.players.some((p) => p.seat === s));

  // ---------- chips on the cloth: bets, and what fingers did that nobody has said yes to yet ----------
  // Every chip is there once (Klaus): it lies where it was put last, and every change moves it on from there. What was moved
  // and waits for a yes leaves only an empty ring behind; what was taken off waits beside its player's tray.
  function piles(v) {
    const out = new Map(), add = (key, p) => { const q = out.get(key); if (q) q.amount += p.amount; else out.set(key, { ...p }); };
    // While somebody looks back, the last spin's bets lie there, and those of now wait unseen (Klaus).
    if (slip.open) { for (const b of v.bill.bets) out.set(`h|${b.seat}|${b.spot}`, { seat: b.seat, spot: b.spot, amount: b.amount, how: "past", won: b.back > 0 }); return out; }
    if (v.phase !== "bet" && v.phase !== "spin") return out;
    for (const b of v.bets) add(`b|${b.seat}|${b.spot}`, { seat: b.seat, spot: b.spot, amount: b.amount });
    const off = new Map();
    for (const a of v.asks) {
      const q = a.from === null ? null : out.get(`b|${a.seat}|${a.from}`);
      if (q) q.amount -= a.amount;
      const nth = a.to === null ? (off.get(a.seat) ?? 0) : 0; if (a.to === null) off.set(a.seat, nth + 1);
      out.set(`a|${a.id}`, { seat: a.seat, spot: a.to, amount: a.amount, how: "ask", ask: a.id, from: a.from, nth });
    }
    for (const a of v.asks) if (a.from !== null && (out.get(`b|${a.seat}|${a.from}`)?.amount ?? 0) <= 0) out.set(`r|${a.seat}|${a.from}`, { seat: a.seat, spot: a.from, amount: 0, how: "ring" });
    for (const [k, p] of out) if (p.amount <= 0 && p.how !== "ring") out.delete(k);
    return out;
  }
  /** Beside the tray, on the table's side: where a chip waits that was taken off the cloth. */
  const besideTray = (seat, nth) => { const t = trayAt(seat), a = (t.rot * Math.PI) / 180, along = (nth - 0.5) * 48; return { x: t.x + Math.sin(a) * 64 + Math.cos(a) * along - CLOTH.x, y: t.y - Math.cos(a) * 64 + Math.sin(a) * along - CLOTH.y }; };
  function layChips(v, quiet) {
    if (cleaning) return; // (they are laid when the last round's are gone)
    const now = piles(v), at = new Map(), place = new Map();
    for (const [k, p] of now) if (p.spot !== null) at.set(p.spot, [...(at.get(p.spot) ?? []), k]); else place.set(k, besideTray(p.seat, p.nth));
    for (const [spot, keys] of at) {
      const s = SPOTS.get(spot), m = keys.length, wide = s.kind === "even" || s.kind === "dozen", apart = now.get(keys[0]).won ? FAN : 1, rad = m === 1 || wide ? 0 : (13 + 2.3 * m) * apart;
      keys.sort((a, b) => (a.slice(2) < b.slice(2) ? -1 : 1)).forEach((k, j) => { const a = (j / m) * 6.283 + 0.6; place.set(k, { x: s.x + beside(s) + (wide ? (j - (m - 1) / 2) * Math.min(30 * apart, ((s.kind === "even" ? 78 : 46) / m) * apart) : Math.cos(a) * rad), y: s.y + (wide ? 0 : Math.sin(a) * rad) + lower(s) }); });
    }
    let i = 0, fell = false, up = false;
    const gone = [...shown].filter(([k]) => !now.has(k)), past = (p) => p.how === "past", find = (f) => { const at = gone.findIndex(([, c]) => c.how !== "ring" && !past(c) && f(c)); return at < 0 ? null : gone.splice(at, 1)[0]; };
    /** A chip that is let go of its key goes on under another one. */
    const born = new Map();
    for (const [k, p] of now) if (!shown.has(k) && !past(p) && p.how !== "ring") {
      const mine = (c) => c.seat === p.seat, was = p.how === "ask"
        ? (now.has(`b|${p.seat}|${p.from}`) ? null : find((c) => mine(c) && !c.how && c.spot === p.from))
        : find((c) => mine(c) && c.how === "ask" && c.spot === p.spot) ?? find((c) => mine(c) && c.how === "ask" && c.from === p.spot) ?? find((c) => mine(c) && !c.how && c.amount === p.amount);
      if (was) { const c = was[1]; shown.delete(was[0]); shown.set(k, c); c.el.classList.remove("ask", "taken"); if (p.how) c.el.classList.add(p.how); }
      else if (p.how === "ask" && shown.has(`b|${p.seat}|${p.from}`)) { const c = shown.get(`b|${p.seat}|${p.from}`); born.set(k, { x: c.x, y: c.y }); }
    }
    for (const [k, c] of gone) {
      shown.delete(k); c.el.classList.remove("own");
      const off = drops.get(`${c.seat}|null`), lies = (spot) => v.bets.reduce((n, b) => n + (b.seat === c.seat && b.spot === spot ? b.amount : 0), 0), stood = (spot) => shown.get(`b|${c.seat}|${spot}`)?.amount ?? 0;
      // Was it agreed to? Then there is more where it went, or less where it came from.
      const yes = c.how === "ask" && (c.spot !== null ? lies(c.spot) > stood(c.spot) : lies(c.from) < stood(c.from) + c.amount), goal = c.how !== "ask" ? null : yes ? c.spot : c.from, into = goal && now.has(`b|${c.seat}|${goal}`) ? `b|${c.seat}|${goal}` : null;
      if (quiet || c.how === "ring") c.el.remove();
      else if (off?.el === c.el) { drops.delete(`${c.seat}|null`); c.el.remove(); const t = trayAt(c.seat); up = true; bring(off.h, t.x, t.y).then(() => off.h.remove()); }
      // It joins chips of its player that lie there already …
      else if (into) { const to = place.get(into); fell = true; travel(c, to).then(() => c.el.remove()); }
      // … or was agreed to go: it waited beside the tray, and is in it now.
      else if (yes && c.spot === null) c.el.animate([{ scale: 1, opacity: 1 }, { scale: 0.4, opacity: 0 }], { duration: 260, fill: "forwards" }).finished.catch(() => {}).then(() => c.el.remove());
      else { up = true; const h = home(c.seat); fly(c.el, c, h, span(c.x - h.x, c.y - h.y)).then(() => c.el.remove()); }
    }
    for (const [k, p] of now) {
      const { x, y } = place.get(k), layer = p.spot === null ? waitEl : chipsEl;
      let c = shown.get(k);
      const fresh = !c, hand = p.how === "ring" || past(p) ? undefined : drops.get(`${p.seat}|${p.spot}`), before = c && { x: c.x, y: c.y };
      if (fresh) { layer.insertAdjacentHTML("beforeend", p.how === "ring" ? `<div class="cs-ring" style="--c:${color(p.seat)}"></div>` : disc(p.seat, p.amount, p.how ?? "")); c = { el: layer.lastElementChild, amount: 0 }; shown.set(k, c); }
      else if (c.el.parentElement !== layer) layer.append(c.el);
      Object.assign(c.el.style, { left: `${x}px`, top: `${y}px` });
      if (p.how === "ring") { Object.assign(c, { ...p, x, y }); continue; }
      Object.assign(c.el.dataset, { seat: p.seat, spot: p.spot ?? "", v: p.amount }); if (p.ask) c.el.dataset.ask = p.ask; else delete c.el.dataset.ask;
      if (c.amount !== p.amount && !fresh) { put(c.el, inside(p.amount)); for (const e of c.el.querySelectorAll(".cs-gain")) e.remove(); }
      const landed = hand && (fresh || c.el === hand.el || p.amount > c.amount);
      if (landed) {
        drops.delete(`${p.seat}|${p.spot}`); hand.el.classList.remove("taken"); fell = true;
        if (fresh || c.el === hand.el) { hand.h.remove(); glide(c.el, hand.x - CLOTH.x - x, hand.y - CLOTH.y - y, 1.24); }
        else bring(hand.h, CLOTH.x + x, CLOTH.y + y).then(() => { hand.h.remove(); c.el.animate([{ scale: 1.18 }, { scale: 1 }], 160); });
      } else if (!quiet) {
        const from = before ?? born.get(k);
        if (from) { if (Math.hypot(from.x - x, from.y - y) > 1) { const far = Math.hypot(from.x - x, from.y - y) > 60; if (far) { fell = true; fly(c.el, { x, y }, from, span(from.x - x, from.y - y), true); } else glide(c.el, from.x - x, from.y - y); } }
        else { fell = true; const h = home(p.seat); fly(c.el, { x, y }, h, span(x - h.x, y - h.y) + 70 * Math.min(8, i++), true); }
        // Some of a bet is taken back on the phone, or put there: those chips go and come.
        if (before && !p.how && !c.how && p.amount !== c.amount && v.phase === "bet" && !v.asks.some((a) => a.seat === p.seat && a.from === p.spot)) {
          const less = p.amount < c.amount, n = Math.abs(p.amount - c.amount), h = home(p.seat);
          if (![...born.values()].length) { chipsEl.insertAdjacentHTML("beforeend", disc(p.seat, n)); const e = chipsEl.lastElementChild; Object.assign(e.style, { left: `${x}px`, top: `${y}px` }); if (less) up = true; else fell = true; fly(e, { x, y }, h, span(x - h.x, y - h.y), !less).then(() => e.remove()); }
        }
      }
      c.el.classList.toggle("won", !!p.won); c.el.classList.toggle("lost", p.won === false);
      c.el.classList.toggle("own", p.how !== "past" && mine(p.seat) && v.phase === "bet");
      Object.assign(c, { how: undefined, from: undefined, ask: undefined, ...p, x, y });
    }
    paint();
    if (!quiet && fell) playSound(info, "casino-chip", chip); else if (!quiet && up) playSound(info, "casino-back", back);
  }
  /** A colour that a player changes goes for all their chips, wherever they are (Klaus). */
  function paint() { for (const e of box.querySelectorAll(".cs-chips > [data-seat], .cs-wait > [data-seat], .cs-held > [data-seat]")) { const c = color(Number(e.dataset.seat)); if (e.dataset.c !== c) { e.dataset.c = c; e.style.setProperty("--c", c); e.style.setProperty("--ink", inkOn(c)); } } }
  /** A chip that is on its way out goes to another place first. */
  const travel = (c, to) => c.el.animate([{ translate: "0 0" }, { translate: `${to.x - c.x}px ${to.y - c.y}px` }], { duration: span(to.x - c.x, to.y - c.y), easing: MOVE, fill: "forwards" }).finished.catch(() => {});
  const home = (seat) => { const t = trayAt(seat); return { x: t.x - CLOTH.x, y: t.y - CLOTH.y }; };
  function fly(el, here, there, ms, from = false) {
    const away = { translate: `${there.x - here.x}px ${there.y - here.y}px`, scale: 1.12 }, lies = { translate: "0 0", scale: 1 }, up = { scale: 1.3, offset: 0.5 };
    return el.animate(from ? [away, up, lies] : [{ ...lies, opacity: 1 }, up, { opacity: 1, offset: 0.9 }, { ...away, opacity: 0.2 }], { duration: ms, easing: MOVE, fill: from ? "none" : "forwards" }).finished.catch(() => {});
  }
  /** A chip that lies there already comes from a little way off, beside whatever else moves it. */
  function glide(el, dx, dy, big = 1) { el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: span(dx, dy), easing: MOVE, composite: "add" }); if (big !== 1) el.animate([{ scale: big }, { scale: 1 }], { duration: span(dx, dy), easing: MOVE }); }
  /** A chip in a hand goes somewhere by itself. */
  function bring(h, x, y) { const x0 = parseFloat(h.style.left), y0 = parseFloat(h.style.top); return h.animate([{ left: `${x0}px`, top: `${y0}px` }, { left: `${x}px`, top: `${y}px` }], { duration: span(x - x0, y - y0), easing: MOVE, fill: "forwards" }).finished.catch(() => {}); }

  // ---------- fingers: a chip out of a tray, or one that lies on the cloth; as many at once as there are hands ----------
  let pulled = 0; // when a chip was let go last: the browser calls that a tap, too
  const drops = new Map(); // "seat|spot" → the chip that was let go there, until it is on the cloth
  const aims = new Map(); // finger → the numbers under its chip
  function aim(id, spot) { if (spot) aims.set(id, spot); else aims.delete(id); glow(); }
  /** What lights up on the cloth: under chips in a hand, the field that was asked about, and what was tapped in the slip. An outer field lights with its numbers. */
  function glow() {
    const spots = [...aims.values(), ...(asking ? [SPOTS.get(asking)] : []), ...picked().map((x) => SPOTS.get(x.spot))], n = new Set(spots.flatMap((s) => s.n)), ids = new Set(spots.map((s) => s.id));
    for (const e of clothEl.querySelectorAll(".cs-cell")) e.classList.toggle("on", e.dataset.n !== undefined ? n.has(Number(e.dataset.n)) : ids.has(e.dataset.s));
  }
  /** Something a player's hand did can't be: they are told in their own name field, with a sound (Klaus). */
  const notes = new Map(); let lastNo = 0;
  function refuse(seat, why) {
    clearTimeout(notes.get(seat)?.gone);
    notes.set(seat, { why, gone: setTimeout(() => { notes.delete(seat); plates(); }, 4000) });
    plates();
    if (Date.now() - lastNo > 900) { lastNo = Date.now(); playSound(info, "casino-no", no(view.look)); }
  }
  const act = async (seat, name, payload) => { const a = await ctx.act(seat, name, payload, { quiet: true }); if (!a.ok) refuse(seat, a.reason ?? "That can’t be."); return a; };
  function disarm() { armed = null; for (const e of box.querySelectorAll(".cs-chip.armed")) e.classList.remove("armed"); }
  /** Chips go to a spot; null: off the cloth. `it`: { seat, amount } from the tray, with `spot` or `ask` from the cloth. */
  async function send(it, spot) {
    const to = spot?.id ?? null, r = it.ask ? await act(it.seat, "move", { ask: it.ask, to }) : it.spot ? await act(it.seat, "move", { from: it.spot, to, amount: it.amount }) : await act(it.seat, "put", { to, amount: it.amount });
    return r.ok;
  }
  const read = (el) => ({ seat: Number(el.dataset.seat), amount: Number(el.dataset.v), ...(el.dataset.ask ? { ask: Number(el.dataset.ask) } : el.dataset.spot ? { spot: el.dataset.spot } : {}) });
  function take(e, el, it, X, Y) {
    const f = localFrame(box), inTray = !it.spot && !it.ask;
    let h = null, spot = null;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const d = f(ev.clientX - e.clientX, ev.clientY - e.clientY);
      if (!h) {
        if (Math.hypot(d.x, d.y) < 12) return;
        $(".cs-held").insertAdjacentHTML("beforeend", disc(it.seat, it.amount)); h = $(".cs-held").lastElementChild; h.dataset.seat = it.seat; h.style.rotate = `${trayAt(it.seat).rot}deg`; h.animate([{ scale: inTray ? 0.9 : 0.8 }, { scale: 1 }], 140); disarm();
        if (!inTray) el.classList.add("taken");
      }
      // The chip stays under the finger or the pointer just as it was taken (Klaus); the numbers it is for light up around it.
      const x = X + d.x, y = Y + d.y;
      away(ev.clientX, ev.clientY);
      h.style.left = `${x}px`; h.style.top = `${y}px`;
      aim(e.pointerId, (spot = spotAt(x - CLOTH.x, y - CLOTH.y)));
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      for (const [n, g] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.removeEventListener(n, g);
      aim(e.pointerId, null);
      if (!h) return ev.type === "pointerup" ? tapped(el, it, ev) : undefined;
      pulled = Date.now();
      // Let go where it can't lie, it glides back to where it came from (Klaus); off the cloth, into its player's tray.
      const key = `${it.seat}|${spot?.id ?? null}`, there = (x, y) => bring(h, x, y).then(() => { h.remove(); el.classList.remove("taken"); });
      const ask = it.ask ? view.asks.find((q) => q.id === it.ask) : null, sent = ev.type === "pointerup" && view.phase === "bet" && (inTray ? spot : (spot?.id ?? null) !== (it.spot ?? ask?.to ?? null));
      if (!sent) return there(X, Y);
      const hand = { h, el, x: parseFloat(h.style.left), y: parseFloat(h.style.top) };
      drops.set(key, hand);
      const still = () => drops.get(key) === hand && drops.delete(key);
      send(it, spot).then((ok) => { if (!ok) { still(); there(X, Y); } else setTimeout(() => { if (still()) { h.remove(); el.classList.remove("taken"); } }, 1500); });
    };
    for (const [n, g] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.addEventListener(n, g);
  }
  // Or two taps: on a chip in the tray, and then on the cloth. (A chip that was tapped long ago is forgotten: the next finger may be another player's.)
  const ready4 = () => armed && Date.now() - armed.at < 8000 && view.phase === "bet";
  function tapped(el, it, ev) {
    // A chip that lies on the cloth is moved by pulling it; a tap there asks what is on the field, or puts the chip in hand there, too.
    if (it.spot || it.ask) { if (armed && armed.it.seat !== it.seat) disarm(); return toCloth(ev); }
    const was = armed?.el === el; disarm();
    if (!was && view.phase === "bet" && el.isConnected) { tell(null); armed = { el, it, at: Date.now() }; el.classList.add("armed"); }
  }
  // A tap on a field, with no chip in hand, says what it is and who has bet there: the chips may hide it (Klaus).
  let asking = null, forget = 0;
  function tell(spot) {
    clearTimeout(forget);
    asking = spot && spot.id !== asking ? spot.id : null;
    if (!asking) delete $(".cs-info").dataset.at;
    // One thing at a time stands out: what was tapped in the slip gives way to the field (Klaus; the other way round the note goes).
    if (asking && slip.at !== null) { slip.at = null; bill(); }
    glow();
    if (asking) forget = setTimeout(() => tell(null), 5000);
    drawInfo();
  }
  /** The bets that are seen on the cloth. */
  box.addEventListener("pointerdown", (e) => { if (asking && !e.target.closest(".cs-cloth, .cs-chips, .cs-wait")) { tell(null); if (e.target.closest(".cs-info")) e.stopPropagation(); } }, true);
  const seen = () => (slip.open ? view.bill.bets : view.bets);
  /** The note lies over everything, beside its field and never over the table's end; when the board is turned it turns where it is. */
  function drawInfo() {
    const s = asking && SPOTS.get(asking), layer = $(".cs-info"), el = layer.firstElementChild;
    layer.classList.toggle("show", !!s);
    if (!s) return;
    const fresh = !layer.dataset.at; layer.dataset.at = s.id;
    const n = slip.open ? view.bill.n : null, all = whoBet(s.id, seen(), slip.open ? [] : view.asks).filter((b) => view.players.some((p) => p.seat === b.seat));
    put(el, `<h4>${s.kind === "number" ? `<u class="${colorOf(s.n[0])}">${s.n[0]}</u>` : `<b>${esc(s.name)}</b>`}<span>pays ${pays(s.id)} to 1</span></h4>${all.map((b) => { const p = view.players.find((x) => x.seat === b.seat), more = [b.on && `on ${b.on}`, b.note].filter(Boolean).join(", "), won = SPOTS.get(b.spot).n.includes(n); return `<p class="${b.note ? "asks" : ""}" style="--c:${color(b.seat)}"><img src="${face(p.face)}" alt=""><span>${esc(p.name)}${more ? `<small>${esc(more)}</small>` : ""}</span><b>${b.amount}${n === null ? "" : `<small class="${won ? "won" : "lost"}">${won ? `won ${b.amount * pays(b.spot)}` : "lost"}</small>`}</b></p>`; }).join("") || "<p class=\"none\">Nobody has bet here.</p>"}`);
    const front = box.dataset.front, side = front === "east" || front === "west", hw = (side ? el.offsetHeight : el.offsetWidth) / 2, hh = (side ? el.offsetWidth : el.offsetHeight) / 2, x = CLOTH.x + s.x, y = CLOTH.y + s.y, within = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
    if (fresh) el.style.transition = "none";
    el.style.left = `${within(side ? x + (s.x < SIZE.w / 2 ? 1 : -1) * (40 + hw) : x, 840 + hw, 1712 - hw)}px`; el.style.top = `${within(side ? y : y + (s.y < SIZE.h / 2 ? 1 : -1) * (40 + Math.abs(lower(s)) + hh), 124 + hh, 956 - hh)}px`; el.style.rotate = `${ROT[front] ?? 0}deg`;
    if (fresh) { el.offsetWidth; el.style.transition = ""; }
  }
  function toCloth(e) {
    const r = clothEl.getBoundingClientRect(), d = localFrame(box)(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)), x = SIZE.w / 2 + d.x, y = SIZE.h / 2 + d.y, spot = spotAt(x, y);
    if (!ready4()) {
      disarm();
      // On a line without a bet the number beside it is meant.
      const line = spot && spot.n.length > 1 && spot.n.length < 7 && !seen().some((b) => b.spot === spot.id) && (slip.open || !view.asks.some((a) => a.to === spot.id));
      return tell(line ? spot.n.map((n) => SPOTS.get(String(n))).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] : spot);
    }
    if (!spot) return;
    armed.at = Date.now();
    send(armed.it, spot);
  }
  $(".cs-trays").addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".cs-chip"), tray = e.target.closest(".cs-tray"), seat = Number(tray?.dataset.seat);
    if (!el || e.button > 0 || el.classList.contains("off") || !mine(seat) || view.phase !== "bet") return;
    e.preventDefault();
    look(false);
    const t = trayAt(seat), a = (t.rot * Math.PI) / 180, side = el.offsetLeft + el.offsetWidth / 2 - tray.offsetWidth / 2;
    take(e, el, { seat, amount: Number(el.dataset.v) }, t.x + Math.cos(a) * side, t.y + Math.sin(a) * side);
  });
  for (const layer of [chipsEl, waitEl]) layer.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".cs-chip.own");
    if (!el || e.button > 0 || view.phase !== "bet") return;
    e.preventDefault(); e.stopPropagation();
    take(e, el, read(el), CLOTH.x + parseFloat(el.style.left), CLOTH.y + parseFloat(el.style.top));
  });
  clothEl.addEventListener("click", (e) => { if (!e.target.closest(".cs-chip.own") && Date.now() - pulled > 400) toCloth(e); });
  $(".cs-trays").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    look(false);
    const seat = Number(b.closest(".cs-tray").dataset.seat), p = view.players.find((x) => x.seat === seat);
    if (b.dataset.do === "spin") return void act(seat, "spin", null);
    // The last chip back, or the same bets again: proposals like any other from the board.
    if (b.dataset.do === "again") { for (const x of p.before) if (!(await act(seat, "put", { to: x.spot, amount: x.amount })).ok) break; return; }
    const a = view.asks.filter((x) => x.seat === seat).at(-1), last = view.bets.filter((x) => x.seat === seat).at(-1);
    if (a) act(seat, "move", { ask: a.id, to: a.from }); else if (last) act(seat, "move", { from: last.spot, to: null, amount: last.amount });
  });
  hub.addEventListener("click", (e) => { const b = e.target.closest("button"), seat = anyone(); if (b && seat !== undefined) ctx.act(seat, b.dataset.do, null); });
  $(".cs-free").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) ctx.invite?.(Number(b.dataset.seat)); });

  // ---------- drawing ----------
  const put = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
  function trays() {
    put($(".cs-trays"), view.players.filter((p) => seatOf(p.seat)).map((p) => {
      const t = trayAt(p.seat), own = info.controlSeats.includes(p.seat) && !view.over, bets = view.phase === "bet" && !p.done, asks = view.asks.filter((a) => a.seat === p.seat), any = p.staked || asks.length, again = !any && p.before.length;
      const back = own ? `<button data-do="${again ? "again" : "undo"}" ${bets && (any || again) ? "" : "disabled"} aria-label="${again ? "The same bets again" : "Take the last chip back"}">${again ? ICON.again : ICON.undo}</button>` : "";
      // Ready is said on the phone; on the board only by those whose chips count there at once.
      const done = !own ? "" : p.free ? `<button data-do="spin" class="cs-go" ${view.phase === "bet" && !view.closing ? "" : "disabled"}>Spin</button>` : `<span class="cs-phone ${asks.length ? "ask" : ""} ">${ICON.phone}</span>`;
      return `<div class="cs-tray ${p.done ? "ready" : ""} ${own ? "own" : ""}" data-seat="${p.seat}" style="left:${t.x}px;top:${t.y}px;transform:translate(-50%,-50%) rotate(${t.rot}deg)">${back}${VALUES.map((v) => disc(p.seat, v, p.points < v ? "off" : "").replace("<div ", `<div data-v="${v}" `)).join("")}${done}</div>`;
    }).join(""));
    if (armed && (!mine(armed.it.seat) || view.phase !== "bet")) disarm();
    if (armed && !armed.el.isConnected) { const e = armed.it.spot || armed.it.ask ? null : box.querySelector(`.cs-tray[data-seat="${armed.it.seat}"] [data-v="${armed.it.amount}"]`); if (e) { armed.el = e; e.classList.add("armed"); } else armed = null; }
  }
  /** Whose name field is lit: whose bets were tapped in the slip, or who won the evening. */
  const lit = () => {
    if (final.open) { if (final.at?.[0] === "s") return [Number(final.at.slice(1))]; return view.winners; }
    return slip.open && slip.at !== null ? (slip.at[0] === "s" ? [Number(slip.at.slice(1))] : picked().map((x) => x.seat)) : [];
  };
  const points = (p) => (held ? (held.get(p.seat) ?? p.points) : p.points);
  function plates() {
    const layer = $(".cs-seats");
    seatPlates(layer, { ...info, seatPositions: info.seatPositions.map((_, s) => seatOf(s)) }, (seat) => {
      const p = view.players.find((x) => x.seat === seat);
      if (!p) return "sits down";
      const past = slip.open && view.bill, note = notes.get(seat), sign = (n) => `<em class="${n > 0 ? "up" : n < 0 ? "down" : ""}">${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}</em>`;
      if (note) return `<span class="cs-why">${esc(note.why)}</span>`;
      const badge = view.over && !held && !line && view.winners.includes(seat) ? `<span class="cs-badge">Winner</span>` : "";
      // Looking back, the fields do, too: what the spin brought, and what was there after it (Klaus).
      if (past) { const net = view.log.at(-1)?.net[seat]; return `${badge}<b>${p.points + (view.phase === "bet" ? p.staked : 0)}</b>${net === undefined ? "<small>no bet</small>" : sign(net)}`; }
      const won = view.last && !held ? view.last.net[seat] : undefined, wait = view.asks.some((a) => a.seat === seat);
      return `${badge}<b>${points(p)}</b>${p.owed ? `<small title="Lent by the house">− ${p.owed} lent</small>` : ""}${won ? sign(won) : wait ? `<small class="cs-asks">asks the phone</small>` : p.staked ? `<small>${p.staked} on the cloth</small>` : ""}`;
    });
    layer.querySelectorAll(".kit-plate").forEach((e, i) => { const who = info.players.filter((p) => p.seat !== null && seatOf(p.seat))[i], p = view.players.find((x) => x.seat === who?.seat); if (!p) return; e.dataset.of = p.seat; e.classList.toggle("lit", lit().includes(p.seat)); const told2 = slip.open && line && slip.at === null, net = view.log.at(-1)?.net[p.seat] ?? 0; e.classList.toggle("win", told2 && net > 0); e.classList.toggle("top", told2 && spinBest().seats.includes(p.seat)); e.style.setProperty("--c", color(p.seat)); e.style.setProperty("--h", `${e.offsetHeight}px`); if (!e.querySelector(".cs-face")) e.insertAdjacentHTML("afterbegin", `<img class="cs-face" alt="" draggable="false">`); const g = e.querySelector(".cs-face"); if (g.getAttribute("src") !== face(p.face)) g.src = face(p.face); });
    put($(".cs-free"), ctx.invite && !view.over ? (info.openSeats ?? []).filter((s) => seatOf(s)).map((s) => { const p = seatOf(s); return `<button data-seat="${s}" style="left:${p.x}px;top:${p.y}px;transform:translate(-50%,-50%) rotate(${p.rot}deg)">${ICON.seat}<span>Free seat</span></button>`; }).join("") : "");
  }
  function signs() {
    const past = slip.open && view.phase === "bet", n = past ? view.bill.n : view.last && (!held || told) ? view.last.n : null, open = view.phase === "bet";
    const say = past ? "Looking back" : line && verdict() ? verdict() : view.over && !held ? (view.look === "silver" ? "The End" : "Good night") : open ? (view.closing ? "Last bets" : "Place your bets") : view.phase === "spin" ? (view.look === "silver" ? "Rien ne va plus" : "No more bets") : n !== null ? `${n === 0 ? "Zero" : `${colorOf(n) === "red" ? "Red" : "Black"}, ${n % 2 ? "odd" : "even"}`}` : "";
    const log = (view.phase === "pay" || view.over) && held && !told ? view.log.slice(0, -1) : view.log;
    const html = `<div class="cs-say">${n !== null ? `<u class="${colorOf(n)}">${n}</u>` : ""}<b class="${line && say.length > (view.look === "silver" ? 12 : 15) ? "long" : ""}">${say}</b></div><div class="cs-log"><small>Spin ${past ? view.bill.round : `${view.round} of ${view.rounds}`}</small>${log.slice(-5).reverse().map((r) => `<u class="${colorOf(r.n)}">${r.n}</u>`).join("")}</div>`;
    for (const e of box.querySelectorAll(".cs-sign")) put(e, html);
  }
  function middle() {
    const can = anyone() !== undefined && !view.over;
    const n = view.last && !held ? view.last.n : null, off = view.phase === "bet" && view.closing;
    put(hub, off ? `<button disabled class="last">Last<br>bets</button>` : view.phase === "bet" && can ? `<button data-do="spin">Spin</button>`
      : view.phase === "pay" && view.wait && can && !held ? `<button data-do="next">Next<br>spin</button>`
      : n !== null ? `<div class="cs-number ${colorOf(n)}">${n}${n === 6 || n === 9 ? "<i></i>" : ""}</div>` : "");
  }
  let marked = null;
  function mark(n) {
    marked = n;
    clothEl.classList.toggle("won", n !== null);
    for (const e of clothEl.querySelectorAll("[data-n]")) e.classList.toggle("win", n !== null && Number(e.dataset.n) === n);
    if (n !== null) { const [x, y, a, b] = cell(n); marker.style.left = `${x + a / 2}px`; marker.style.top = `${y + b / 2 - (n ? 38 : 74) * (box.dataset.face === "north" ? -1 : 1)}px`; }
    marker.classList.toggle("show", n !== null);
  }
  // ---------- what the last spin brought: a slip that slides out from under the golden frame, over the wheel's edge; meanwhile the cloth looks back (Klaus) ----------
  let slip = { open: false, by: "bets", at: null, read: false }, rise = 20;
  /** Back to the last spin, or to now: the chips of the one go home, and those of the other come. */
  function look(open) {
    if (slip.open === open || (open && !view.bill)) return;
    Object.assign(slip, { open, at: null, read: false });
    untuck();
    tell(null);
    if (!open && due) clean();
    if (!cleaning) mark(marking());
    layChips(view, false); draw();
  }
  /** Which number is marked on the cloth: that of the spin that is looked at. */
  const marking = () => (slip.open ? view.bill.n : view.phase === "bet" || view.phase === "spin" ? null : (view.last?.n ?? null));
  /** The one clean-up after a spin (D-583): what is lost goes to the bank, which pays what is won; then the winners' chips go to their players. */
  function clean() {
    due = line = false;
    const bank = { x: HUB.x + 270 - CLOTH.x, y: HUB.y - CLOTH.y }, all = [...shown].map(([, c]) => c), won = all.filter((c) => c.won), lost = all.filter((c) => !c.won);
    shown.clear();
    for (const c of all) { c.el.classList.remove("sel", "dim", "own"); c.el.querySelector(".cs-gain")?.remove(); }
    const pays2 = (c) => { chipsEl.insertAdjacentHTML("beforeend", disc(c.seat, view.bill.bets.find((b) => b.seat === c.seat && b.spot === c.spot).back - c.amount, "gain")); const el = chipsEl.lastElementChild; Object.assign(el.style, { left: `${c.x + 30}px`, top: `${c.y - 6}px` }); c.gain = el; return fly(el, { x: c.x + 30, y: c.y - 6 }, bank, 620, true); };
    busy = cleaning = (async () => {
      if (lost.length) playSound(info, "casino-rake", rake); if (won.length) playSound(info, "casino-pay", payOut);
      await Promise.all([...lost.map((c) => fly(c.el, c, bank, 700).then(() => c.el.remove())), ...won.map(pays2)]);
      if (won.length) await wait(180);
      if (!gone) await Promise.all(won.flatMap((c) => [c.el, c.gain].map((el, i) => fly(el, { x: c.x + 30 * i, y: c.y - 6 * i }, home(c.seat), 640).then(() => el.remove()))));
    })().catch((e) => console.error(e)).then(() => { cleaning = null; if (gone) return; mark(marking()); layChips(view, false); draw(); });
  }
  /** What each field that won pays, once for all who bet there (D-583), beside its chips and never over another such note, the chips or the marker. */
  function odds() {
    const layer = $(".cs-pays"), front = box.dataset.front, side = front === "east" || front === "west";
    if (!slip.open || slip.at !== null || cleaning) return put(layer, "");
    const here = [...shown.values()].filter((c) => c.won), spots = [...new Set(here.map((c) => c.spot))], full = (b) => ({ l: b.x - b.w / 2, r: b.x + b.w / 2, t: b.y - b.h / 2, b: b.y + b.h / 2 });
    // What a note should leave free, and how much so: chips and the marker, then what is printed on the cloth.
    const taken = [...shown.values()].map((c) => ({ ...full({ x: c.x, y: c.y, w: 48, h: 48 }), much: 4 }));
    if (marked !== null) taken.push({ ...full({ x: parseFloat(marker.style.left), y: parseFloat(marker.style.top), w: 34, h: 50 }), much: 4 });
    for (const e of clothEl.querySelectorAll(".cs-cell > *")) if (e.offsetWidth) { const c = e.parentElement; taken.push({ l: c.offsetLeft + e.offsetLeft, t: c.offsetTop + e.offsetTop, r: c.offsetLeft + e.offsetLeft + e.offsetWidth, b: c.offsetTop + e.offsetTop + e.offsetHeight, much: 1 }); }
    put(layer, spots.map((id) => {
      const text = `${pays(id)} : 1`, long = text.length * 7 + 12, [w, h] = side ? [26, long] : [long, 26], own = here.filter((c) => c.spot === id), box4 = { l: Math.min(...own.map((c) => c.x)) - 24, r: Math.max(...own.map((c) => c.x)) + 24, t: Math.min(...own.map((c) => c.y)) - 24, b: Math.max(...own.map((c) => c.y)) + 24 }, x = (box4.l + box4.r) / 2, y = (box4.t + box4.b) / 2;
      const places = [0, 14, 30, 54].flatMap((d) => [{ x: box4.r + w / 2 + 3 + d, y }, { x, y: box4.b + h / 2 + 3 + d }, { x, y: box4.t - h / 2 - 3 - d }, { x: box4.l - w / 2 - 3 - d, y }]).map((p) => ({ ...p, w, h }));
      const over = (p) => { const a = full(p); return taken.reduce((n, b) => n + b.much * Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)), 0) + (a.l < 0 || a.r > SIZE.w || a.t < 0 || a.b > SIZE.h ? 9000 : 0); };
      const at = places.reduce((m, p) => (over(p) < over(m) ? p : m));
      taken.push({ ...full(at), much: 4 });
      return `<span data-spot="${id}" style="left:${at.x.toFixed(1)}px;top:${at.y.toFixed(1)}px;rotate:${ROT[front] ?? 0}deg">${text}</span>`;
    }).join(""));
  }
  /** Who won most in the spin that just ended, and how it is said. */
  const spinBest = () => { const net = Object.entries(view.log.at(-1)?.net ?? {}).filter(([s]) => view.players.some((p) => p.seat === Number(s))), top = Math.max(0, ...net.map(([, n]) => n)); return { top, seats: top ? net.filter(([, n]) => n === top).map(([s]) => Number(s)) : [], lost: net.some(([, n]) => n < 0) }; };
  function verdict() {
    const { top, seats, lost } = spinBest(), names = seats.map((s) => esc(view.players.find((p) => p.seat === s).name.replace(/ \(AI\)$/, "")));
    return !top ? (lost ? "The house wins" : "") : names.length > 2 ? `${names.length} players win ${top}` : `${names.join(" and ")} ${names.length > 1 ? "win" : "wins"} ${top}`;
  }
  /** The winners' amounts run up in their name fields. */
  function runUp() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now(), net = view.log.at(-1)?.net ?? {}, step = () => {
      if (gone || !slip.open || !due) return;
      const k = Math.min(1, (performance.now() - t0) / 1000);
      for (const e of box.querySelectorAll(".kit-plate.win em.up")) { const n = net[e.closest("[data-of]").dataset.of]; e.textContent = `+${Math.round(n * (1 - (1 - k) ** 3))}`; }
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }
  const sign = (n) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`, plus = (n) => `<b class="${n > 0 ? "up" : n < 0 ? "down" : ""}">${sign(n)}</b>`;
  /** What was tapped in the slip: bets of the last spin. */
  const picked = () => (!slip.open || slip.at === null ? [] : slip.at[0] === "b" ? [view.bill.bets[Number(slip.at.slice(1))]] : view.bill.bets.filter((x) => x.seat === Number(slip.at.slice(1))));
  function bill() {
    const b = view.bill, ready = b && !held && view.phase !== "spin", el = $(".cs-bill"), who = (s) => view.players.find((p) => p.seat === s);
    el.classList.toggle("out", slip.open); $(".cs-pull").classList.toggle("show", !!ready && !slip.open);
    // Under the chips of whoever sits at that side, and beyond them.
    $(".cs-slot").classList.toggle("in", view.players.some((p) => info.seatEdges[p.seat] === "west"));
    if (ready) {
      const one = (s, text, n, key) => `<button type="button" data-key="${key}" class="${slip.at === key ? "sel" : ""}" style="--c:${color(s)}"><img src="${face(who(s).face)}" alt="" draggable="false"><span>${esc(who(s).name)}${text}</span>${n === null ? "<b>–</b>" : plus(n)}</button>`;
      // Where everybody stands after the spin: what they have, with what lies on the cloth again by now, without what the house lent; and the places they went up or down.
      const standing = () => {
        const has = new Map(view.players.map((p) => [p.seat, worth(p) + p.staked])), was = new Map([...has].map(([s, n]) => [s, n - (net[s] ?? 0)])), place = (m, s) => 1 + [...m.values()].filter((n) => n > m.get(s)).length;
        return [...view.players].sort((p, q) => has.get(q.seat) - has.get(p.seat) || p.seat - q.seat).map((p) => {
          const now = place(has, p.seat), by = b.round > 1 && net[p.seat] !== undefined ? place(was, p.seat) - now : 0;
          return `<button type="button" data-key="s${p.seat}" class="cs-place ${now === 1 ? "first" : ""} ${slip.at === `s${p.seat}` ? "sel" : ""}" style="--c:${color(p.seat)}"><i>${now}</i><img src="${face(p.face)}" alt="" draggable="false"><span>${esc(p.name)}<small>${by ? `<em class="${by > 0 ? "up" : "down"}">${by > 0 ? "▲" : "▼"} ${Math.abs(by)}</em> · ` : ""}${net[p.seat] === undefined ? "no bet" : sign(net[p.seat])}</small></span><b>${has.get(p.seat)}</b></button>`;
        });
      };
      const net = view.log.at(-1)?.net ?? {}, rows = slip.by === "place" ? standing() : slip.by === "bets"
        ? b.bets.map((x, i) => who(x.seat) ? one(x.seat, `<small>${x.amount} on ${esc(SPOTS.get(x.spot).name)}</small>`, x.back - x.amount, `b${i}`) : "")
        : [...view.players].sort((p, q) => (net[q.seat] ?? -1e9) - (net[p.seat] ?? -1e9)).map((p) => { const m = b.bets.filter((x) => x.seat === p.seat); return one(p.seat, `<small>${m.length ? `${m.length} ${m.length === 1 ? "bet" : "bets"}, ${m.reduce((a, x) => a + x.amount, 0)} in all` : "no bet"}</small>`, net[p.seat] ?? null, `s${p.seat}`); });
      const inner = el.firstElementChild;
      const html = `<header><u class="${colorOf(b.n)}">${b.n}</u><span>Spin ${b.round}</span><button type="button" data-slip="again" aria-label="See this spin once more">${ICON.replay}</button><button type="button" data-slip="close" aria-label="Put it away">${ICON.close}</button></header><nav><button type="button" data-by="bets" class="${slip.by === "bets" ? "on" : ""}">Bets</button><button type="button" data-by="net" class="${slip.by === "net" ? "on" : ""}">Results</button><button type="button" data-by="place" class="${slip.by === "place" ? "on" : ""}">Standings</button></nav><div class="cs-rows">${rows.join("") || "<p>Nobody bet.</p>"}</div>`;
      inner.dataset.to = box.dataset.front;
      if (inner.dataset.html !== html) { const top = inner.querySelector(".cs-rows")?.scrollTop ?? 0, same = inner.dataset.by === `${b.round}${slip.by}`; put(inner, html); inner.dataset.by = `${b.round}${slip.by}`; const r = inner.querySelector(".cs-rows"); touchScroll(r); if (same) r.scrollTop = top; }
    }
    // What was tapped stands out: its chips with a ring, bright or black, and what they brought; its numbers, and whose it was.
    const some = picked(), keys = new Map(some.map((x) => [`h|${x.seat}|${x.spot}`, x]));
    if (slip.open) for (const [k, c] of shown) {
      const x = keys.get(k), tag = c.el.querySelector(".cs-gain");
      c.el.classList.toggle("sel", !!x); c.el.classList.toggle("dim", slip.at !== null && !x);
      if (x && !tag) c.el.insertAdjacentHTML("beforeend", `<em class="cs-gain ${x.back > x.amount ? "up" : "down"}">${x.back > x.amount ? "+" : "−"}${Math.abs(x.back - x.amount)}</em>`); else if (!x) tag?.remove();
    }
    glow(); plates(); odds();
  }
  /** The last spin once more: the slip makes way, and the ball runs as it did. */
  let again = 0;
  const untuck = () => { clearTimeout(again); $(".cs-bill").classList.remove("tuck"); box.classList.remove("rerun"); };
  function replay() {
    const b = view.bill, r = !w.running && (view.phase !== "bet" || !view.closing) && w.spin(b.n, b.seed);
    if (!r) return;
    clearTimeout(again); $(".cs-bill").classList.add("tuck"); box.classList.add("rerun"); mark(null);
    playSound(info, "casino-run", run(r, 0, view.look === "silver"));
    again = setTimeout(() => { untuck(); if (slip.open) { mark(view.bill.n); playSound(info, "casino-number", number(view.bill.bets.some((x) => x.back))); } }, r.seconds * 1000 + 900);
  }
  // ---------- a tap on somebody's picture: how their evening goes, to be read from their side (Klaus) ----------
  const shownOf = new Map(); // seat → when it goes by itself
  function person(seat) {
    clearTimeout(shownOf.get(seat));
    if (!shownOf.delete(seat)) shownOf.set(seat, setTimeout(() => { shownOf.delete(seat); people(); }, 10_000));
    people();
  }
  function people() {
    if (held) return; // (while the chips are paid nothing is told before it is seen)
    const layer = $(".cs-people");
    for (const e of [...layer.children]) if (!e.classList.contains("gone") && (!shownOf.has(Number(e.dataset.of)) || !view.players.some((p) => p.seat === Number(e.dataset.of)))) { e.classList.add("gone"); e.classList.remove("out"); setTimeout(() => e.remove(), 650); }
    for (const seat of shownOf.keys()) {
      const p = view.players.find((x) => x.seat === seat), at = p && seatOf(seat);
      if (!at) continue;
      // A drawer under the frame, in front of its player and beneath their chips. Each is made once: the others are left alone when one comes or goes.
      let el = layer.querySelector(`[data-of="${seat}"]:not(.gone)`);
      const fresh = !el;
      if (fresh) { layer.insertAdjacentHTML("beforeend", `<div class="cs-drawer" data-of="${seat}" data-at="${at.edge}"><button type="button"><span></span></button></div>`); el = layer.lastElementChild; }
      el.style.setProperty("--c", color(seat));
      if (at.edge === "south" || at.edge === "north") el.style.left = `${at.x}px`; else el.style.top = `${at.y}px`;
      const e = p.evening, nets = view.log.map((r) => r.net[seat]), all = worth(p) + p.staked, by = all - view.start;
      // The points after each spin, counted back from now.
      const line = [all]; for (const n of [...nets].reverse()) line.unshift(line[0] - (n ?? 0));
      const last = view.log.map((r) => ({ n: r.n, net: r.net[seat] })).filter((r) => r.net !== undefined).slice(-4).reverse();
      // What lies on the cloth now, and what waits for a yes.
      const now = new Map(), wait = view.asks.filter((a) => a.seat === seat && a.to !== null), going = view.phase === "bet" || view.phase === "spin";
      if (going) for (const b of view.bets) if (b.seat === seat) now.set(b.spot, (now.get(b.spot) ?? 0) + b.amount);
      const bets = [...now].sort((a, b) => b[1] - a[1]).map(([id, n]) => `<b>${n}</b> on ${esc(SPOTS.get(id).name)}`), few = bets.length > 5 ? [...bets.slice(0, 4), `${bets.length - 4} more`] : bets;
      const card = el.querySelector("span");
      put(card, `<span class="cs-name">${esc(p.name)}${e.played ? plus(by) : ""}</span>`
        + (e.played ? graph([{ values: line, color: color(seat), own: true }], { w: 290, h: 96, base: view.start, size: 11.5, most: 2 })
          + `<span class="cs-facts"><i><b>${e.won} of ${e.played}</b>spins won</i><i><b>${e.biggest ? `+${e.biggest}` : "–"}</b>best spin</i><i><b>${e.staked}</b>bet so far</i></span><span class="cs-last">${last.map((r) => `<i><u class="${colorOf(r.n)}">${r.n}</u>${plus(r.net)}</i>`).join("")}</span>` : "")
        + (going ? `<span class="cs-now">${bets.length ? `On the cloth: ${few.join(", ")}` : wait.length ? "" : p.done ? "Bets nothing on this spin." : e.played ? "No bet on this spin yet." : "Has not placed a bet."}${wait.length ? `${bets.length ? "<br>" : ""}<em>${wait.reduce((a, x) => a + x.amount, 0)} waiting for a yes</em>` : ""}</span>` : "")
        + (e.played ? "" : `<small>No results yet</small>`) + (p.owed ? `<small>${p.owed} lent by the house</small>` : ""));
      // It turns with the board (Klaus); the drawer takes the room that needs.
      const side = box.dataset.front === "east" || box.dataset.front === "west", room = el.firstElementChild;
      room.style.width = `${side ? card.offsetHeight : card.offsetWidth}px`; room.style.height = `${side ? card.offsetWidth : card.offsetHeight}px`;
      card.style.rotate = `${ROT[box.dataset.front] ?? 0}deg`;
      if (fresh) { el.offsetWidth; el.classList.add("out"); }
    }
  }
  /** A chip in a hand needs the cloth under it: a drawer in its way goes back. */
  function away(x, y) { for (const e of $(".cs-people").children) if (e.classList.contains("out")) { const b = e.firstElementChild.getBoundingClientRect(); if (x > b.left && x < b.right && y > b.top && y < b.bottom) person(Number(e.dataset.of)); } }
  $(".cs-seats").addEventListener("click", (e) => { const t = e.target.closest(".kit-plate"); if (t?.dataset.of && !e.target.closest("button")) person(Number(t.dataset.of)); });
  $(".cs-people").addEventListener("click", (e) => { const t = e.target.closest("[data-of]"); if (t) person(Number(t.dataset.of)); });
  $(".cs-pull").addEventListener("click", () => { look(true); slip.read = true; });
  // Somebody reads: the next spin waits until it is asked for, and the slip stays until it is put away or the ball is spun.
  $(".cs-bill").addEventListener("pointerdown", (e) => {
    slip.read = true;
    const seat = anyone(); if (view.phase === "pay" && !view.wait && seat !== undefined && !e.target.closest("[data-slip=close]")) ctx.act(seat, "hold", null);
  });
  $(".cs-bill").addEventListener("click", (e) => {
    const t = e.target.closest("button"), seat = anyone();
    if (!t) return;
    if (t.dataset.slip === "again") return replay();
    // Put away right after a spin, the next round opens (Klaus).
    if (t.dataset.slip) { look(false); if (view.phase === "pay" && seat !== undefined) ctx.act(seat, "next", null); return; }
    evening(false);
    if (t.dataset.by) { slip.by = t.dataset.by; slip.at = null; }
    else {
      slip.at = slip.at === t.dataset.key ? null : t.dataset.key;
      // Out of its pile onto the top; there it stays (Klaus).
      for (const x of picked()) { const c = shown.get(`h|${x.seat}|${x.spot}`); if (c) { c.el.style.zIndex = ++rise; c.el.animate([{ scale: 1 }, { scale: 1.45, offset: 0.45 }, { scale: 1.22 }], { duration: 420, easing: MOVE }); } }
    }
    bill();
  });
  // ---------- the evening is over: a larger slip from the right, with the winner, everybody, and the bank (Klaus) ----------
  const final = { open: false, at: null, gone: 0, read: false };
  const ranked = () => [...view.players].sort((a, b) => worth(b) - worth(a) || a.seat - b.seat);
  /** Curves over the evening: what somebody (or the bank) had after each spin, from 0. */
  const curve = (net) => { const out = [0]; for (const x of view.log) out.push(out.at(-1) + net(x)); return out; };
  const chart = (line, c) => graph([{ values: line, color: c, own: true }], { w: 600, h: 104, base: 0, size: 13, most: 3 });
  function evening(open) {
    clearTimeout(final.gone);
    if (final.open === open) return;
    Object.assign(final, { open, at: null, read: false });
    drawFinal(); plates();
    if (!open) return;
    final.gone = setTimeout(() => { if (!final.read) evening(false); }, 15_000);
    // The winner's points run up, chips rain, and the band plays; when the house wins, its own run up, and nobody cheers (D-584).
    const house = !view.winners.length;
    playSound(info, "casino-fanfare", house ? sigh(view.look) : fanfare(view.look));
    const t0 = performance.now(), goal = ranked()[0], most = house ? view.house : worth(goal), up = () => { const e = box.querySelector(".cs-podium [data-up]"), k = Math.min(1, (performance.now() - t0 - 500) / 1600); if (!e || !final.open || gone) return; e.textContent = Math.round(Math.max(0, 1 - (1 - k) ** 3) * most); if (k < 1) requestAnimationFrame(up); };
    requestAnimationFrame(up);
    if (house || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rain = $(".cs-rain"), some = Array.from({ length: 46 }, (_, i) => `<b style="left:${Math.random() * 100}%;--c:${i % 3 ? "var(--gold)" : color(goal.seat)};--s:${0.55 + Math.random() * 0.75};animation-delay:${(Math.random() * 1.9).toFixed(2)}s;animation-duration:${(1.9 + Math.random() * 1.6).toFixed(2)}s"></b>`).join("");
    rain.innerHTML = `<div>${some}</div>`; setTimeout(() => { rain.innerHTML = ""; }, 5600);
  }
  function drawFinal() {
    const over = view.over && !held, el = $(".cs-final"), inner = el.firstElementChild;
    if (!over && final.open) { final.open = false; clearTimeout(final.gone); }
    el.classList.toggle("out", final.open); $(".cs-pull.right").classList.toggle("show", over && !final.open);
    $(".cs-slot.right").classList.toggle("in", view.players.some((p) => info.seatEdges[p.seat] === "east"));
    if (!over) return;
    const all = ranked(), best = all.filter((p) => view.winners.includes(p.seat)), bank = view.house, house = !best.length;
    const one = (p, cls, n) => `<button type="button" data-key="s${p.seat}" class="${cls} ${final.at === `s${p.seat}` ? "sel" : ""}" style="--c:${color(p.seat)}">${cls === "top" ? "<i></i>" : ""}<img src="${face(p.face)}" alt="" draggable="false"><span>${esc(house ? p.name.replace(/ \(AI\)$/, "") : p.name)}</span><b ${cls === "top" && all[0] === p ? "data-up" : ""}>${worth(p)}</b>${cls === "rest" ? "" : `<small>${n}</small>`}</button>`;
    const places = house ? [`<button type="button" class="house ${final.at === "bank" ? "sel" : ""}" data-key="bank">${ICON.bank}<span>${bank > 0 ? "The house wins tonight" : "Nobody won tonight"}</span>${bank > 0 ? `<b data-up>${bank}</b>` : "<small>The house came out even, too.</small>"}</button>`] : best.length > 1 ? best.slice(0, 3).map((p) => one(p, "top", "Winner")) : [all[1] && one(all[1], "", "2nd"), one(all[0], "top", "Winner"), all[2] && one(all[2], "", "3rd")].filter(Boolean);
    const rest = house ? all : all.filter((p) => !(best.length > 1 ? best.slice(0, 3) : all.slice(0, 3)).includes(p));
    // Three small things worth telling.
    let top = null, run = { n: 0 }; const often = new Map();
    view.log.forEach((x, i) => { often.set(x.n, (often.get(x.n) ?? 0) + 1); for (const [s, n] of Object.entries(x.net)) if (n > 0 && (!top || n > top.n)) top = { n, seat: Number(s), i }; });
    for (const p of view.players) if (p.evening.streak > run.n) run = { n: p.evening.streak, p };
    const fav = [...often].sort((a, b) => b[1] - a[1])[0], name = (seat) => esc(view.players.find((p) => p.seat === seat)?.name ?? ""), fact = (key, title, what) => `<button type="button" data-key="${key}" class="${final.at === key ? "sel" : ""}"><small>${title}</small><b>${what}</b></button>`;
    const facts = [top && fact("top", "Best spin", `+${top.n}`), run.n > 1 && fact("run", "Lucky streak", `${run.n} in a row`), fav && fact("fav", "The wheel’s favourite", `${fav[0]}${fav[1] > 1 ? `, ${fav[1]} times` : ""}`)].filter(Boolean).join("");
    // What was tapped, in the lower half.
    const at = final.at, who = at?.[0] === "s" ? view.players.find((p) => p.seat === Number(at.slice(1))) : null; let more = "";
    if (who) { const nets = view.log.map((x) => x.net[who.seat]).filter((n) => n !== undefined); more = `<p>${esc(who.name)}: best spin <b>${nets.length ? plus(Math.max(...nets)) : "–"}</b>, worst <b>${nets.length ? plus(Math.min(...nets)) : "–"}</b>, ${who.evening.won} of ${who.evening.played} spins won</p>${chart(curve((x) => x.net[who.seat] ?? 0), color(who.seat))}`; }
    // Everybody together, each in their colour, the winner on top (Klaus); the bank makes room for it.
    else if (at === "all") more = graph([...all].reverse().map((p) => { const c = curve((x) => x.net[p.seat] ?? 0); return { values: c.map((v) => v + view.start), color: color(p.seat), own: !house && p === all[0] }; }), { w: 600, h: 184, base: view.start, size: 13, most: 4 });
    else if (at === "bank") more = `<p>The bank after each spin</p>${chart(curve((x) => -Object.values(x.net).reduce((a, b) => a + b, x.gone ?? 0)), "var(--gold)")}`;
    else if (at === "top") { const x = view.log[top.i]; more = `<p>Spin ${top.i + 1}: the ball lay on <u class="${colorOf(x.n)}">${x.n}</u>, and ${name(top.seat)} won ${plus(top.n)}</p><p>${Object.entries(x.net).filter(([s]) => Number(s) !== top.seat).map(([s, n]) => `${name(Number(s))} ${plus(n)}`).join(" · ") || "Nobody else had bet."}</p>`; }
    else if (at === "run") more = `<p>${esc(run.p.name)} came out ahead ${run.n} times in a row.</p>${chart(curve((x) => x.net[run.p.seat] ?? 0), color(run.p.seat))}`;
    else if (at === "fav") more = `<p>All the numbers of the evening</p><p class="cs-nums">${view.log.map((x) => `<u class="${colorOf(x.n)}">${x.n}</u>`).join("")}</p>`;
    inner.dataset.to = box.dataset.front;
    put(inner, `<header><button type="button" data-key="all" class="cs-title ${at === "all" ? "sel" : ""}" title="Everybody’s points">${view.look === "silver" ? "The End" : "The evening"}<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 4v16h16M7 15l4-5 3 3 5-7"/></svg></button><button type="button" data-close aria-label="Put it away">${ICON.close}</button></header><div class="cs-podium">${places.join("")}</div>${rest.length ? `<div class="cs-rest">${rest.map((p) => one(p, "rest", "")).join("")}</div>` : ""}${at === "all" || house ? "" : `<button type="button" class="cs-bank ${at === "bank" ? "sel" : ""}" data-key="bank">${bank === 0 ? "The house came out even tonight" : `The house ${bank > 0 ? "won" : "lost"} <b>${Math.abs(bank)}</b> tonight`}</button>`}${more ? `<div class="cs-more ${at === "all" ? "all" : ""}">${more}</div>` : `<div class="cs-tales">${facts}</div>`}`);
  }
  $(".cs-pull.right").addEventListener("click", () => evening(true));
  $(".cs-final").addEventListener("click", (e) => {
    const t = e.target.closest("button");
    final.read = true;
    // (Beside the buttons, or on what they told: back to the evening's facts.)
    if (!t) { if (final.at !== null) { final.at = null; drawFinal(); plates(); } return; }
    if (t.dataset.close !== undefined) return evening(false);
    final.at = final.at === t.dataset.key ? null : t.dataset.key;
    drawFinal(); plates();
  });
  function draw() { trays(); plates(); signs(); middle(); bill(); people(); drawFinal(); paint(); if (asking) drawInfo(); }

  /** The ball lies: the marker; then the chips that lie there say who won (D-583). They go when the slip does, all at once. */
  async function pay(v, was) {
    held = new Map(was.players.map((p) => [p.seat, p.points]));
    const n = v.last.n, wins = v.paid.some((p) => p.back > 0);
    draw();
    await wait(150); if (gone) return;
    told = true;
    put(hub, `<div class="cs-number ${colorOf(n)}">${n}${n === 6 || n === 9 ? "<i></i>" : ""}</div>`);
    mark(n); signs();
    playSound(info, "casino-number", number(wins));
    await wait(1100); if (gone) return;
    held = null; told = false;
    if ((view.phase === "pay" || view.over) && view.bill?.bets.length) { stay(); look(true); runUp(); } else draw();
    if (view.over) setTimeout(() => { if (gone || !view.over) return; line = false; signs(); evening(true); }, 3200);
  }
  /** The bets stay where they are and become those of the spin that is looked at. */
  function stay() {
    due = line = true;
    for (const [k, c] of [...shown]) if (k.startsWith("b|") && view.bill.bets.some((b) => b.seat === c.seat && b.spot === c.spot)) { shown.delete(k); shown.set(`h${k.slice(1)}`, c); c.el.classList.remove("own"); c.el.classList.add("past"); }
  }
  const timer = setInterval(() => { if (view && !held) middle(); }, 500);

  // The look is the game's, and a game that is over takes no more moves: what is chosen then is this board's, and the next game's.
  let after = null;
  function dress() {
    if (box.dataset.look !== view.look) { box.dataset.look = view.look; $(".cs-trays").dataset.html = ""; }
    w.look(view.look);
    sound.set(view, info);
  }
  async function choose(look, remember) {
    if (view.over) { after = look; view = { ...view, look }; dress(); draw(); }
    else if (!(await ctx.act(anyone(), "look", { look })).ok) return;
    remember?.({ look });
  }

  return {
    update(v, events, i) {
      const was = view, first = !was;
      if (!v.over) after = null; else if (after) v = { ...v, look: after };
      view = v; info = i;
      dress();
      // A remote player's own board is touched by nobody else: there is nothing to ask.
      const me = i.remote ? v.players.find((p) => i.controlSeats.includes(p.seat)) : null;
      if (me && !me.remote && trusted !== me.name) { trusted = me.name; ctx.act(me.seat, "trust", { on: true, remote: true }); }
      const faced = box.dataset.face; Object.assign(box.dataset, printed());
      if (faced !== box.dataset.face && marked !== null) mark(marked);
      box.classList.toggle("still", i.prefs?.film === false);
      if (v.phase === "bet" && v.closing && (first || !was.closing || was.phase !== "bet")) {
        // Last bets: the ball is under way, and is told its number when they are over.
        const gone8 = Math.max(0, CLOSING_MS - (remainingMs(i, "bets") ?? CLOSING_MS));
        untuck();
        w.roll(gone8); playSound(i, "casino-roll", roll((CLOSING_MS - gone8) / 1000 + 0.6, v.look, gone8 / 1000));
      }
      if (v.phase === "spin" && (first || was.phase !== "spin") && v.spin) {
        // The ball sets out; a board that comes in later finds it on its way.
        const left = remainingMs(i, "land"), over = left === null ? 0 : Math.max(0, SPIN_MS - left), r = w.spin(v.spin.n, v.spin.seed, over > 900 ? over : 0);
        if (was?.closing) stopRoll();
        playSound(i, "casino-cut", cut);
        if (r) playSound(i, "casino-run", run(r, over > 900 ? over / 1000 : 0, v.look === "silver"));
        mark(null);
      }
      const landed = events.some((e) => e.name === "landed") && !first;
      if (v.phase === "bet" || v.phase === "spin") {
        // The look back ends with the last bets, and by itself when the next round opens and nobody has touched the slip.
        if (slip.open && (v.phase === "spin" || v.closing || (was?.phase !== "bet" && !slip.read))) look(false);
        if (was && was.phase !== v.phase && v.phase === "bet") { line = false; if (!slip.open && !cleaning) mark(null); playSound(i, "casino-open", bell); }
        // (The heaps of the last round may still be on their way.)
        const show = () => { if (!gone && (view.phase === "bet" || view.phase === "spin")) { layChips(view, first); draw(); } };
        if (held) { if (!late) late = busy.then(() => { late = null; show(); }); } else show();
        return;
      }
      if (landed && !held && (was.phase === "spin" || was.phase === "bet")) { busy = pay(v, was).catch((e) => { console.error(e); held = null; told = false; draw(); }); return; }
      if (first && v.phase === "pay" && v.bill?.bets.length) { due = line = true; slip.open = true; }
      if (!held) { const n = v.last?.n ?? null; layChips(v, first); mark(n); if (n !== null && first) w.rest(n); draw(); }
    },
    // The ball's run isn't waited for (the rules' own timer spans it); chips that are paid are.
    whenIdle: () => busy,
    settings({ info: i, setPrefs, remember }) {
      const seat = anyone();
      return [
        ...(view && seat !== undefined ? [{ type: "choice", setting: "look", label: "Look", value: view.look, options: LOOKS, onChange: (look) => choose(look, remember) }] : []),
        ...(view && seat !== undefined && !view.over ? [{ type: "choice", setting: "confirm", label: "Ask the phone about moved chips", value: view.confirm, options: [{ value: "auto", label: "Automatic", hint: "Only with two or more people at the table." }, { value: "yes", label: "Yes", hint: "Always, also when you play alone." }, { value: "no", label: "No", hint: "Never: chips count at once." }], onChange: async (mode) => { if ((await ctx.act(seat, "confirm", { mode })).ok) remember?.({ confirm: mode }); } }] : []),
        { type: "choice", label: "Numbers on the cloth", value: i.prefs?.cloth ?? "auto", options: [{ value: "auto", label: "By who sits there", hint: "For both sides when people sit north and south, else as the board is turned. AI players don't count." }, { value: "both", label: "North and south", hint: "Always every number twice, for both sides." }, { value: "north", label: "North", hint: "Always once, as on a real table, to be read from the north." }, { value: "south", label: "South", hint: "Always once, as on a real table, to be read from the south." }], onChange: (cloth) => setPrefs({ cloth }) },
        ...[["music", "Music"], ["room", "Room sounds"]].map(([key, label]) => ({ type: "choice", label, value: i.prefs?.[key] ?? "quiet", options: [{ value: "off", label: "Off" }, { value: "quiet", label: "Quiet" }, { value: "middle", label: "Middle" }, { value: "loud", label: "Loud" }], onChange: (x) => setPrefs({ [key]: x }) })),
        ...(view?.look === "silver" ? [{ type: "toggle", label: "Fan and film grain", value: i.prefs?.film !== false, hint: "The shadow of the fan overhead, and the grain of an old film.", onChange: (film) => setPrefs({ film }) }] : []),
      ];
    },
    destroy() { gone = true; clearTimeout(forget); for (const t of shownOf.values()) clearTimeout(t); clearTimeout(again); clearTimeout(final.gone); stopRoll(); sound.destroy(); clearInterval(timer); w.destroy(); box.remove(); },
  };
}
const svg = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), again: svg('<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 4v7h-7"/>'),
  bank: svg('<path d="M3 9l9-5 9 5v1H3zM5 10v7M10 10v7M14 10v7M19 10v7M3 20h18M4 17h16"/>'), cup: svg('<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3.5 4M17 6h3a3 3 0 0 1-3.5 4M12 14v4M8 20h8"/>'), replay: svg('<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.500"/><path d="M4 3.500v5h5"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  phone: svg('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>'), seat: svg('<path d="M12 5v14M5 12h14"/>'),
};
