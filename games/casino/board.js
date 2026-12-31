// Casino's board: a long roulette table for eight, the wheel at one end and the cloth beside it. Each player's chips lie in a
// tray at their seat. Fingers may put chips down and move them, several at once; what they did waits, pulsing, until the player
// whose chips they are says yes on the phone. So everybody may reach over the table, and nobody can bet for another.
import { esc, inkOn, localFrame, playerColor, playSound, remainingMs, seatPlates, touchScroll, useStyles } from "/shared/board-kit.js";
import { cell, CH, colorOf, CW, DH, EVEN, SIZE, SPOTS, spotAt, whoBet, chipsOf, ZW, CO, pays } from "./assets/spots.js";
import { wheel } from "./assets/wheel.js";
import { background } from "./assets/music.js";
import { back, bell, chip, number, payOut, rake, run, tick } from "./assets/sounds.js";

/** Degrees by which something turns to be read from a side. */
const TURN = { south: 0, north: 180, east: -90, west: 90 };
const VALUES = [10, 50, 100, 500], CLOTH = { x: 822, y: 227 }, HUB = { x: 518, y: 540 }, SPIN_MS = 14_000; // as in rules.ts
const TRAY = { south: [0, 902], north: [0, 178], west: [184, 540], east: [1736, 540] };
const EDGE = 60; // px from the board's edge to the middle of a name card: nearer than the platform's, so that the cloth can be large (Klaus)
const short = (n) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));
/** How chips move by themselves: they gather speed and slow down as they arrive, and longer ways take longer. */
const MOVE = "cubic-bezier(.45,.05,.2,1)", span = (dx, dy) => Math.min(850, 190 + 0.55 * Math.hypot(dx, dy));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const LOOKS = [{ value: "velvet", label: "Velvet", hint: "A private salon on the Riviera in the sixties." }, { value: "silver", label: "Silver screen", hint: "A night club in a film of the forties, black and white." }];

function cloth() {
  const at = (b, cls, html, data = "") => `<div class="cs-cell ${cls}" ${data} style="left:${b[0]}px;top:${b[1]}px;width:${b[2]}px;height:${b[3]}px">${html}</div>`, n36 = Array.from({ length: 36 }, (_, i) => i + 1);
  return at(cell(0), "zero", "<b>0</b>", 'data-n="0"')
    + n36.map((n) => at(cell(n), colorOf(n), `<i>${n}</i><b>${n}</b>`, `data-n="${n}"`)).join("")
    + [0, 1, 2].map((r) => at([ZW + 12 * CW, r * CH, CO, CH], "out", "<span>2 : 1</span>")).join("")
    + ["First dozen", "Second dozen", "Third dozen"].map((t, i) => at([ZW + i * 4 * CW, 3 * CH, 4 * CW, DH], "out", `<span>${t}</span>`)).join("")
    + EVEN.map(([id, t], i) => at([ZW + i * 2 * CW, 3 * CH + DH, 2 * CW, DH], "out", id === "red" || id === "black" ? `<em class="${id}"></em>` : `<span>${t}</span>`)).join("");
}

export function mount(root, ctx) {
  useStyles("/games/casino/board.css");
  root.insertAdjacentHTML("beforeend", `<div class="cs-root" data-look="velvet"><div class="cs-room"></div><div class="cs-fan"></div>
    <div class="cs-table"><div class="cs-felt"></div></div><div class="cs-bowl"></div>
    <div class="cs-cloth" style="left:${CLOTH.x}px;top:${CLOTH.y}px;width:${SIZE.w}px;height:${SIZE.h}px">${cloth()}<div class="cs-chips"></div><div class="cs-marker"></div></div>
    <canvas class="cs-wheel"></canvas><div class="cs-hub" style="left:${HUB.x}px;top:${HUB.y}px"></div>
    <div class="cs-trays"></div><div class="cs-slot"><button type="button" class="cs-pull" aria-label="What the last spin brought">${ICON.list}</button><div class="cs-bill"><div></div></div></div><div class="cs-lit"></div><div class="cs-people"></div><div class="cs-info"><div></div></div><div class="cs-sign far"></div><div class="cs-sign near"></div><div class="cs-seats"></div><div class="cs-free"></div><div class="cs-grain"></div><div class="cs-held"></div></div>`);
  const box = root.lastElementChild, $ = (s) => box.querySelector(s), chipsEl = $(".cs-chips"), hub = $(".cs-hub"), clothEl = $(".cs-cloth"), marker = $(".cs-marker");
  const w = wheel($(".cs-wheel"), "/games/casino/assets/wood.webp");
  const sound = background(ctx.assetUrl ?? ((p) => `/games/casino/assets/${p}`), box);
  let view = null, info = null, gone = false, told = false, trusted = null, late = null, busy = Promise.resolve(), armed = null, lastSec = null;
  /** The points while the bets are still being paid; null: as they are. */
  let held = null;
  const shown = new Map(); // chips on the cloth: "seat|spot" → { el, amount }
  const seatOf = (seat) => { const p = info.seatPositions[seat]; return p && (p.edge === "south" ? { ...p, y: 1080 - EDGE } : p.edge === "north" ? { ...p, y: EDGE } : { ...p, x: p.edge === "west" ? EDGE : 1920 - EDGE }); };
  const trayAt = (seat) => { const p = seatOf(seat), [x, y] = TRAY[p.edge]; return { x: x || p.x, y, rot: p.rot }; };
  const mine = (seat) => info.controlSeats.includes(seat) && view.players.some((p) => p.seat === seat && !p.done);
  const color = (seat) => playerColor(info, seat);
  const face = (f) => `/games/casino/assets/${view.look}/${f}.webp`;
  const disc = (seat, amount, cls = "") => `<div class="cs-chip ${cls}" style="--c:${color(seat)};--ink:${inkOn(color(seat))}"><span>${short(amount)}</span></div>`;
  /** How the cloth is printed (Klaus): for one side, as on a real table, or for north and south, every number twice. As set for this board, or by where people sit: for both sides when they sit at both, else as the board is turned. AI players don't read. */
  const printed = () => {
    const set = info.prefs?.cloth ?? "auto", front = info.frontEdge ?? "south", at = (edge) => info.players.some((p) => p.kind === "human" && p.location === "local" && p.seat !== null && info.seatEdges[p.seat] === edge);
    if (set === "north" || set === "south") return { num: "one", face: set, front };
    return { num: set === "both" || (!info.remote && at("north") && at("south")) ? "both" : "one", face: front, front };
  };
  /** A chip lies a little nearer to the reader than what is printed in the field, so that this can still be read. */
  const lower = (s) => {
    const to = { south: 1, north: -1 }[box.dataset.face] ?? 0;
    return s.kind === "even" || s.kind === "dozen" ? 19 * to : s.kind === "column" ? 34 * to : s.kind === "number" && s.id !== "0" && box.dataset.num === "one" ? 36 * to : 0;
  };
  const anyone = () => info.controlSeats.find((s) => view.players.some((p) => p.seat === s));

  // ---------- chips on the cloth: bets, and what fingers did that nobody has said yes to yet ----------
  function piles(v) {
    const out = new Map(), add = (key, p) => { const q = out.get(key); if (q) q.amount += p.amount; else out.set(key, { ...p }); };
    // While somebody looks back, the last spin's bets lie there, and those of now wait unseen (Klaus).
    if (slip.open) { for (const b of v.bill.bets) out.set(`h|${b.seat}|${b.spot}`, { seat: b.seat, spot: b.spot, amount: b.amount, how: "past", won: b.back > 0 }); return out; }
    if (v.phase !== "bet" && v.phase !== "spin") return out;
    for (const b of v.bets) add(`b|${b.seat}|${b.spot}`, { seat: b.seat, spot: b.spot, amount: b.amount });
    for (const a of v.asks) {
      if (a.from !== null) { const q = out.get(`b|${a.seat}|${a.from}`); if (q) q.amount -= a.amount; add(`l|${a.seat}|${a.from}`, { seat: a.seat, spot: a.from, amount: a.amount, how: "leaving", off: a.to === null }); }
      if (a.to !== null) add(`a|${a.id}`, { seat: a.seat, spot: a.to, amount: a.amount, how: "ask", ask: a.id, from: a.from });
    }
    for (const [k, p] of out) if (p.amount <= 0) out.delete(k);
    return out;
  }
  function layChips(v, quiet) {
    const now = piles(v), at = new Map(), went = new Set();
    for (const [k, p] of now) at.set(p.spot, [...(at.get(p.spot) ?? []), k]);
    let i = 0, fell = false, up = false;
    for (const [k, c] of shown) if (!now.has(k)) {
      shown.delete(k); c.el.classList.remove("own");
      // (A chip that is agreed to becomes a bet where it lies: no other way than that.)
      const stays = c.how !== "past" && now.has(`b|${c.seat}|${c.spot}`) && c.how; if (stays) went.add(`${c.seat}|${c.spot}`);
      // Taken off the cloth with a yes: now it goes to its player's tray.
      const real = v.bets.reduce((n, b) => n + (b.seat === c.seat && b.spot === c.spot ? b.amount : 0), 0), off = c.how === "leaving" && c.off && real < c.amount + (shown.get(`b|${c.seat}|${c.spot}`)?.amount ?? 0) && v.phase === "bet";
      if (off && !quiet) { up = true; c.el.classList.remove("leaving"); const h = home(c.seat); fly(c.el, c, h, span(c.x - h.x, c.y - h.y)).then(() => c.el.remove()); }
      else if (quiet || stays || c.how === "leaving" || (c.how !== "ask" && now.has(`l|${c.seat}|${c.spot}`))) c.el.remove();
      else { up = true; const ways = c.from ? { x: SPOTS.get(c.from).x, y: SPOTS.get(c.from).y } : home(c.seat); fly(c.el, c, ways, span(c.x - ways.x, c.y - ways.y)).then(() => c.el.remove()); }
    }
    for (const [spot, keys] of at) {
      const s = SPOTS.get(spot), m = keys.length, wide = s.kind === "even" || s.kind === "dozen", r = m === 1 || wide ? 0 : 13 + 2.3 * m;
      keys.sort((a, b) => (a.slice(2) < b.slice(2) ? -1 : 1)).forEach((k, j) => {
        const p = now.get(k), a = (j / m) * 6.283 + 0.6;
        const x = s.x + (wide ? (j - (m - 1) / 2) * Math.min(30, (s.kind === "even" ? 78 : 190) / m) : Math.cos(a) * r), y = s.y + (wide ? 0 : Math.sin(a) * r) + lower(s);
        let c = shown.get(k);
        const fresh = !c, hand = drops.get(`${p.seat}|${spot}`), before = c && { x: c.x, y: c.y };
        if (fresh) { chipsEl.insertAdjacentHTML("beforeend", disc(p.seat, p.amount, p.how ?? "")); c = { el: chipsEl.lastElementChild, amount: 0 }; shown.set(k, c); Object.assign(c.el.dataset, { seat: p.seat, spot, ...(p.ask ? { ask: p.ask } : {}) }); }
        Object.assign(c.el.style, { left: `${x}px`, top: `${y}px` });
        c.el.dataset.spot = spot;
        // A chip out of a hand glides on from where it was let go; one that makes room for others moves over. None jumps (Klaus).
        const landed = hand && p.how !== "leaving" && (c.el === hand.el || p.amount > c.amount);
        if (landed) {
          drops.delete(`${p.seat}|${spot}`); hand.el.classList.remove("taken"); fell = true;
          if (fresh || c.el === hand.el) { hand.h.remove(); glide(c.el, hand.x - CLOTH.x - x, hand.y - CLOTH.y - y, 1.24); }
          else bring(hand.h, CLOTH.x + x, CLOTH.y + y).then(() => { hand.h.remove(); c.el.animate([{ scale: 1.18 }, { scale: 1 }], 160); });
        } else if (before && !quiet && (before.x !== x || before.y !== y)) glide(c.el, before.x - x, before.y - y);
        c.el.classList.toggle("won", !!p.won);
        c.el.classList.toggle("own", p.how !== "leaving" && p.how !== "past" && mine(p.seat) && v.phase === "bet");
        if (p.amount < c.amount && !p.how && !quiet && v.phase === "bet" && !now.has(`l|${p.seat}|${spot}`)) {
          // Some of it is taken back on the phone: those chips go home.
          chipsEl.insertAdjacentHTML("beforeend", disc(p.seat, c.amount - p.amount)); const e = chipsEl.lastElementChild, h = home(p.seat); up = true;
          Object.assign(e.style, { left: `${x}px`, top: `${y}px` }); fly(e, { x, y }, h, span(x - h.x, y - h.y)).then(() => e.remove());
        }
        if (c.amount !== p.amount) {
          c.el.firstElementChild.textContent = short(p.amount); c.el.dataset.high = Math.min(3, chipsOf(p.amount) - 1); c.el.dataset.v = p.amount;
          if (p.amount > c.amount && !quiet && !landed && p.how !== "leaving") {
            if (went.has(`${p.seat}|${spot}`)) { fell = true; c.el.animate([{ scale: 1.35, filter: "brightness(1.6)" }, { scale: 1, filter: "none" }], 320); }
            else if (!(fresh && [...shown.values()].some((q) => q !== c && q.seat === p.seat && q.how === "leaving" && q.spot === spot))) { fell = true; const h = home(p.seat); fly(c.el, { x, y }, h, span(x - h.x, y - h.y) + 70 * Math.min(8, i++), true); }
          }
        }
        Object.assign(c, { ...p, x, y });
      });
    }
    if (!quiet && fell) playSound(info, "casino-chip", chip); else if (!quiet && up) playSound(info, "casino-back", back);
  }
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
  function aim(id, spot) {
    if (spot) aims.set(id, spot); else aims.delete(id);
    const on = new Set([...aims.values()].flatMap((s) => s.n));
    for (const e of clothEl.querySelectorAll("[data-n]")) e.classList.toggle("on", on.has(Number(e.dataset.n)));
  }
  function disarm() { armed = null; for (const e of box.querySelectorAll(".cs-chip.armed")) e.classList.remove("armed"); }
  /** Chips go to a spot; null: off the cloth. `it`: { seat, amount } from the tray, with `spot` or `ask` from the cloth. */
  async function send(it, spot) {
    const to = spot?.id ?? null, r = it.ask ? await ctx.act(it.seat, "move", { ask: it.ask, to }) : it.spot ? await ctx.act(it.seat, "move", { from: it.spot, to, amount: it.amount }) : await ctx.act(it.seat, "put", { to, amount: it.amount });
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
        $(".cs-held").insertAdjacentHTML("beforeend", disc(it.seat, it.amount)); h = $(".cs-held").lastElementChild; h.style.rotate = `${trayAt(it.seat).rot}deg`; h.animate([{ scale: inTray ? 0.9 : 0.8 }, { scale: 1 }], 140); disarm();
        if (!inTray) el.classList.add("taken");
      }
      // The chip stays under the finger or the pointer just as it was taken (Klaus); the numbers it is for light up around it.
      const x = X + d.x, y = Y + d.y;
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
      const key = `${it.seat}|${spot?.id}`, there = (x, y) => bring(h, x, y).then(() => { h.remove(); el.classList.remove("taken"); });
      const sent = ev.type === "pointerup" && view.phase === "bet" && (inTray ? spot : spot?.id !== (it.spot ?? view.asks.find((q) => q.id === it.ask)?.to));
      if (!sent) return there(X, Y);
      if (!spot) { const t = trayAt(it.seat); there(t.x, t.y); }
      if (spot) drops.set(key, { h, el, x: parseFloat(h.style.left), y: parseFloat(h.style.top) });
      const mineStill = () => spot && drops.get(key)?.h === h && drops.delete(key);
      send(it, spot).then((ok) => { if (!ok) { mineStill(); there(X, Y); } else setTimeout(() => { if (mineStill()) { h.remove(); el.classList.remove("taken"); } }, 1500); });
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
    if (asking) forget = setTimeout(() => tell(null), 5000);
    drawInfo();
  }
  /** The bets that are seen on the cloth. */
  const seen = () => (slip.open ? view.bill.bets : view.bets);
  /** The note lies over everything, beside its field and never over the table's end; when the board is turned it turns where it is. */
  function drawInfo() {
    const s = asking && SPOTS.get(asking), layer = $(".cs-info"), el = layer.firstElementChild;
    layer.classList.toggle("show", !!s);
    if (!s) return;
    const fresh = !layer.dataset.at; layer.dataset.at = s.id;
    const all = whoBet(s.id, seen(), slip.open ? [] : view.asks).filter((b) => view.players.some((p) => p.seat === b.seat));
    put(el, `<h4>${s.kind === "number" ? `<u class="${colorOf(s.n[0])}">${s.n[0]}</u>` : `<b>${esc(s.name)}</b>`}<span>pays ${pays(s.id)} to 1</span></h4>${all.map((b) => { const p = view.players.find((x) => x.seat === b.seat), more = [b.on && `on ${b.on}`, b.note].filter(Boolean).join(", "); return `<p class="${b.note ? "asks" : ""}" style="--c:${color(b.seat)}"><img src="${face(p.face)}" alt=""><span>${esc(p.name)}${more ? `<small>${esc(more)}</small>` : ""}</span><b>${b.amount}</b></p>`; }).join("") || "<p class=\"none\">Nobody has bet here.</p>"}`);
    const front = box.dataset.front, side = front === "east" || front === "west", hw = (side ? el.offsetHeight : el.offsetWidth) / 2, hh = (side ? el.offsetWidth : el.offsetHeight) / 2, x = CLOTH.x + s.x, y = CLOTH.y + s.y, within = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
    if (fresh) el.style.transition = "none";
    el.style.left = `${within(side ? x + (s.x < SIZE.w / 2 ? 1 : -1) * (40 + hw) : x, 840 + hw, 1712 - hw)}px`; el.style.top = `${within(side ? y : y + (s.y < SIZE.h / 2 ? 1 : -1) * (40 + Math.abs(lower(s)) + hh), 124 + hh, 956 - hh)}px`; el.style.rotate = `${TURN[front] ?? 0}deg`;
    if (fresh) { el.offsetWidth; el.style.transition = ""; }
  }
  function toCloth(e) {
    const r0 = clothEl.getBoundingClientRect(), f0 = localFrame(box), d0 = f0(e.clientX - (r0.left + r0.width / 2), e.clientY - (r0.top + r0.height / 2)), x0 = SIZE.w / 2 + d0.x, y0 = SIZE.h / 2 + d0.y;
    if (!ready4()) {
      disarm();
      // On a line without a bet the number beside it is meant.
      const near = spotAt(x0, y0), line = near && near.n.length > 1 && near.n.length < 7 && !seen().some((b) => b.spot === near.id) && (slip.open || !view.asks.some((a) => a.to === near.id));
      return tell(line ? near.n.map((n) => SPOTS.get(String(n))).sort((a, b) => Math.hypot(a.x - x0, a.y - y0) - Math.hypot(b.x - x0, b.y - y0))[0] : near);
    }
    const r = clothEl.getBoundingClientRect(), f = localFrame(box), d = f(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)), spot = spotAt(SIZE.w / 2 + d.x, SIZE.h / 2 + d.y);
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
  chipsEl.addEventListener("pointerdown", (e) => {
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
    if (b.dataset.do === "done") return void ctx.act(seat, "done", { done: b.dataset.on !== "1" });
    // The last chip back, or the same bets again: proposals like any other from the board.
    if (b.dataset.do === "again") { for (const x of p.before) if (!(await ctx.act(seat, "put", { to: x.spot, amount: x.amount })).ok) break; return; }
    const a = view.asks.filter((x) => x.seat === seat).at(-1), last = view.bets.filter((x) => x.seat === seat).at(-1);
    if (a) ctx.act(seat, "move", { ask: a.id, to: a.from }); else if (last) ctx.act(seat, "move", { from: last.spot, to: null, amount: last.amount });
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
      const done = !own ? "" : p.free ? `<button data-do="done" data-on="${p.done ? 1 : 0}" class="${p.done ? "on" : ""}" ${view.phase === "bet" && p.points + p.staked >= view.minBet ? "" : "disabled"} aria-label="${p.done ? "Bet more" : "Ready"}">${ICON.done}</button>` : `<span class="cs-phone ${asks.length ? "ask" : ""} ${p.done ? "on" : ""}">${p.done ? ICON.done : ICON.phone}</span>`;
      return `<div class="cs-tray ${p.done ? "ready" : ""} ${own ? "own" : ""}" data-seat="${p.seat}" style="left:${t.x}px;top:${t.y}px;transform:translate(-50%,-50%) rotate(${t.rot}deg)">${back}${VALUES.map((v) => disc(p.seat, v, p.points < v ? "off" : "").replace("<div ", `<div data-v="${v}" `)).join("")}${done}</div>`;
    }).join(""));
    if (armed && (!mine(armed.it.seat) || view.phase !== "bet")) disarm();
    if (armed && !armed.el.isConnected) { const e = armed.it.spot || armed.it.ask ? null : box.querySelector(`.cs-tray[data-seat="${armed.it.seat}"] [data-v="${armed.it.amount}"]`); if (e) { armed.el = e; e.classList.add("armed"); } else armed = null; }
  }
  const points = (p) => (held ? (held.get(p.seat) ?? p.points) : p.points);
  function plates() {
    const best = view.over && !held ? Math.max(...view.players.map((p) => p.points - p.owed)) : null, layer = $(".cs-seats");
    seatPlates(layer, { ...info, seatPositions: info.seatPositions.map((_, s) => seatOf(s)) }, (seat) => {
      const p = view.players.find((x) => x.seat === seat);
      if (!p) return "sits down";
      const won = view.last && !held ? view.last.net[seat] : undefined;
      return `${best !== null && p.points - p.owed === best ? `<span class="cs-badge">Winner</span>` : ""}<b>${points(p)}</b>${p.owed ? `<small title="Lent by the house">− ${p.owed} lent</small>` : ""}${won ? `<em class="${won > 0 ? "up" : "down"}">${won > 0 ? "+" : "−"}${Math.abs(won)}</em>` : view.asks.some((a) => a.seat === seat) ? `<small class="cs-asks">asks the phone</small>` : p.staked ? `<small>${p.staked} on the cloth</small>` : ""}`;
    });
    layer.querySelectorAll(".kit-plate").forEach((e, i) => { const who = info.players.filter((p) => p.seat !== null && seatOf(p.seat))[i], p = view.players.find((x) => x.seat === who?.seat); if (!p) return; e.dataset.of = p.seat; if (!e.querySelector(".cs-face")) e.insertAdjacentHTML("afterbegin", `<img class="cs-face" alt="" draggable="false">`); const g = e.querySelector(".cs-face"); if (g.getAttribute("src") !== face(p.face)) g.src = face(p.face); });
    put($(".cs-free"), ctx.invite && !view.over ? (info.openSeats ?? []).filter((s) => seatOf(s)).map((s) => { const p = seatOf(s); return `<button data-seat="${s}" style="left:${p.x}px;top:${p.y}px;transform:translate(-50%,-50%) rotate(${p.rot}deg)">${ICON.seat}<span>Free seat</span></button>`; }).join("") : "");
  }
  function signs() {
    const past = slip.open && view.phase === "bet", n = past ? view.bill.n : view.last && (!held || told) ? view.last.n : null, open = view.phase === "bet";
    const say = past ? "Looking back" : view.over && !held ? (view.look === "silver" ? "The End" : "Good night") : open ? (view.closing ? "Last bets" : "Place your bets") : view.phase === "spin" ? "No more bets" : n !== null ? `${n === 0 ? "Zero" : `${colorOf(n) === "red" ? "Red" : "Black"}, ${n % 2 ? "odd" : "even"}`}` : "";
    const log = (view.phase === "pay" || view.over) && held && !told ? view.log.slice(0, -1) : view.log;
    const html = `<div class="cs-say">${n !== null ? `<u class="${colorOf(n)}">${n}</u>` : ""}<b>${say}</b></div><div class="cs-log"><small>Spin ${past ? view.bill.round : `${view.round} of ${view.rounds}`}</small>${log.slice(-5).reverse().map((r) => `<u class="${colorOf(r.n)}">${r.n}</u>`).join("")}</div>`;
    for (const e of box.querySelectorAll(".cs-sign")) put(e, html);
  }
  function middle() {
    const can = anyone() !== undefined && !view.over;
    const secs = view.phase === "bet" ? remainingMs(info, "bets") : null, s = secs === null ? null : Math.ceil(secs / 1000);
    const n = view.last && !held ? view.last.n : null;
    put(hub, view.phase === "bet" && (can || s !== null) ? `<button data-do="spin" ${can && !view.closing ? "" : "disabled"}>${s === null || (s > 20 && can) ? "Spin" : `<b>${s}</b>`}</button>`
      : view.phase === "pay" && view.wait && can && !held ? `<button data-do="next">Next<br>spin</button>`
      : n !== null ? `<div class="cs-number ${colorOf(n)}">${n}${n === 6 || n === 9 ? "<i></i>" : ""}</div>` : "");
    if (s !== null && s !== lastSec && s <= 5 && s > 0 && lastSec !== null) playSound(info, "casino-tick", tick);
    lastSec = s;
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
  let slip = { open: false, by: "bets", at: null, read: false }, rise = 10;
  /** Back to the last spin, or to now: the chips of the one go home, and those of the other come. */
  function look(open) {
    if (slip.open === open || (open && !view.bill)) return;
    Object.assign(slip, { open, at: null, read: false });
    tell(null);
    mark(open ? view.bill.n : view.phase === "bet" || view.phase === "spin" ? null : (view.last?.n ?? null));
    layChips(view, false); draw();
  }
  const plus = (n) => `<b class="${n > 0 ? "up" : n < 0 ? "down" : ""}">${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}</b>`;
  /** What was tapped in the slip: bets of the last spin. */
  const picked = () => (!slip.open || slip.at === null ? [] : slip.at[0] === "b" ? [view.bill.bets[Number(slip.at.slice(1))]] : view.bill.bets.filter((x) => x.seat === Number(slip.at.slice(1))));
  function bill() {
    const b = view.bill, ready = b && !held && view.phase !== "spin", el = $(".cs-bill"), who = (s) => view.players.find((p) => p.seat === s);
    el.classList.toggle("out", slip.open); $(".cs-pull").classList.toggle("show", !!ready && !slip.open && !view.over);
    // Under the chips of whoever sits at that side, and beyond them.
    $(".cs-slot").classList.toggle("in", view.players.some((p) => info.seatEdges[p.seat] === "west"));
    if (ready) {
      const one = (s, text, n, key) => `<button type="button" data-key="${key}" class="${slip.at === key ? "sel" : ""}" style="--c:${color(s)}"><img src="${face(who(s).face)}" alt="" draggable="false"><span>${esc(who(s).name)}${text}</span>${n === null ? "<b>–</b>" : plus(n)}</button>`;
      const net = view.log.at(-1)?.net ?? {}, rows = slip.by === "bets"
        ? b.bets.map((x, i) => who(x.seat) ? one(x.seat, `<small>${x.amount} on ${esc(SPOTS.get(x.spot).name)}</small>`, x.back - x.amount, `b${i}`) : "")
        : [...view.players].sort((p, q) => (net[q.seat] ?? -1e9) - (net[p.seat] ?? -1e9)).map((p) => { const m = b.bets.filter((x) => x.seat === p.seat); return one(p.seat, `<small>${m.length ? `${m.length} ${m.length === 1 ? "bet" : "bets"}, ${m.reduce((a, x) => a + x.amount, 0)} in all` : "no bet"}</small>`, net[p.seat] ?? null, `s${p.seat}`); });
      const inner = el.firstElementChild, go = view.over || anyone() === undefined ? "" : `<button type="button" class="cs-go" data-do="${view.phase === "pay" ? "next" : "spin"}" ${view.closing ? "disabled" : ""}>${view.phase === "pay" ? "Next spin" : "Spin"}</button>`;
      const html = `<header><u class="${colorOf(b.n)}">${b.n}</u><span>Spin ${b.round}</span><button type="button" data-slip="close" aria-label="Put it away">${ICON.close}</button></header><nav><button type="button" data-by="bets" class="${slip.by === "bets" ? "on" : ""}">Bets</button><button type="button" data-by="net" class="${slip.by === "net" ? "on" : ""}">Results</button></nav><div class="cs-rows">${rows.join("") || "<p>Nobody bet.</p>"}</div>${go}`;
      inner.dataset.to = box.dataset.front;
      if (inner.dataset.html !== html) { const top = inner.querySelector(".cs-rows")?.scrollTop ?? 0, same = inner.dataset.by === `${b.round}${slip.by}`; put(inner, html); inner.dataset.by = `${b.round}${slip.by}`; const r = inner.querySelector(".cs-rows"); touchScroll(r); if (same) r.scrollTop = top; }
    }
    // What was tapped stands out: its chips with a ring, its numbers, and whose it was.
    const some = picked(), keys = new Set(some.map((x) => `h|${x.seat}|${x.spot}`)), seat = !slip.open || slip.at === null ? null : slip.at[0] === "s" ? Number(slip.at.slice(1)) : some[0].seat, p = seat === null ? null : seatOf(seat);
    if (slip.open) for (const [k, c] of shown) { c.el.classList.toggle("sel", keys.has(k)); c.el.classList.toggle("dim", slip.at !== null && !keys.has(k)); }
    if (slip.at !== null || slip.lit) { const on = new Set(some.flatMap((x) => SPOTS.get(x.spot).n)); for (const e of clothEl.querySelectorAll("[data-n]")) e.classList.toggle("on", on.has(Number(e.dataset.n))); }
    slip.lit = slip.at !== null;
    put($(".cs-lit"), p ? `<i style="--c:${color(seat)};left:${p.x}px;top:${p.y}px;rotate:${p.rot}deg"></i>` : "");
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
    for (const e of [...layer.children]) if (!shownOf.has(Number(e.dataset.of)) || !view.players.some((p) => p.seat === Number(e.dataset.of))) e.remove();
    for (const seat of shownOf.keys()) {
      const p = view.players.find((x) => x.seat === seat), at = p && seatOf(seat);
      if (!at) continue;
      // Each card is made once: the others are left alone when one comes or goes.
      let el = layer.querySelector(`[data-of="${seat}"]`);
      if (!el) { layer.insertAdjacentHTML("beforeend", `<div data-of="${seat}"><button type="button"></button></div>`); el = layer.lastElementChild; }
      el.style.cssText = `--c:${color(seat)};left:${at.x}px;top:${at.y}px;rotate:${at.rot}deg`;
      const e = p.evening, nets = view.log.map((r) => r.net[seat]), all = p.points - p.owed + p.staked, by = all - view.start;
      // The points after each spin, counted back from now.
      const line = [all]; for (const n of [...nets].reverse()) line.unshift(line[0] - (n ?? 0));
      const lo = Math.min(...line, view.start), hi = Math.max(...line, view.start, lo + 1), X = (i) => 6 + (288 * i) / Math.max(1, line.length - 1), Y = (v) => 66 - (58 * (v - lo)) / (hi - lo);
      const last = view.log.map((r) => ({ n: r.n, net: r.net[seat] })).filter((r) => r.net !== undefined).slice(-4).reverse();
      // What lies on the cloth now, and what waits for a yes.
      const now = new Map(), wait = view.asks.filter((a) => a.seat === seat && a.to !== null), going = view.phase === "bet" || view.phase === "spin";
      if (going) for (const b of view.bets) if (b.seat === seat) now.set(b.spot, (now.get(b.spot) ?? 0) + b.amount);
      const bets = [...now].sort((a, b) => b[1] - a[1]).map(([id, n]) => `<b>${n}</b> on ${esc(SPOTS.get(id).name)}`), few = bets.length > 5 ? [...bets.slice(0, 4), `${bets.length - 4} more`] : bets;
      put(el.firstElementChild, `<span class="cs-name">${esc(p.name)}${e.played ? plus(by) : ""}</span>`
        + (e.played ? `<svg viewBox="0 0 300 74"><line x1="6" x2="294" y1="${Y(view.start)}" y2="${Y(view.start)}"/><polyline points="${line.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}"/><circle cx="${X(line.length - 1)}" cy="${Y(all)}" r="5"/></svg>`
          + `<span class="cs-facts"><i><b>${e.won} of ${e.played}</b>spins won</i><i><b>${e.biggest ? `+${e.biggest}` : "–"}</b>best spin</i><i><b>${e.staked}</b>bet so far</i></span><span class="cs-last">${last.map((r) => `<i><u class="${colorOf(r.n)}">${r.n}</u>${plus(r.net)}</i>`).join("")}</span>` : "")
        + (going ? `<span class="cs-now">${bets.length ? `On the cloth: ${few.join(", ")}` : wait.length ? "" : p.done ? "Bets nothing on this spin." : e.played ? "No bet on this spin yet." : "Has not placed a bet."}${wait.length ? `${bets.length ? "<br>" : ""}<em>${wait.reduce((a, x) => a + x.amount, 0)} waiting for a yes</em>` : ""}</span>` : "")
        + (e.played ? "" : `<small>No results yet</small>`) + (p.owed ? `<small>${p.owed} lent by the house</small>` : ""));
    }
  }
  $(".cs-seats").addEventListener("click", (e) => { const t = e.target.closest(".kit-plate"); if (t?.dataset.of && !e.target.closest("button")) person(Number(t.dataset.of)); });
  $(".cs-people").addEventListener("click", (e) => { const t = e.target.closest("[data-of]"); if (t) person(Number(t.dataset.of)); });
  $(".cs-pull").addEventListener("click", () => { look(true); slip.read = true; });
  // Somebody reads: the next spin waits until it is asked for, and the slip stays until it is put away or the ball is spun.
  $(".cs-bill").addEventListener("pointerdown", (e) => {
    slip.read = true;
    const seat = anyone(); if (view.phase === "pay" && !view.wait && seat !== undefined && !e.target.closest(".cs-go, [data-slip]")) ctx.act(seat, "hold", null);
  });
  $(".cs-bill").addEventListener("click", (e) => {
    const t = e.target.closest("button"), seat = anyone();
    if (!t) return;
    if (t.dataset.slip) return look(false);
    if (t.dataset.do) return void (seat !== undefined && ctx.act(seat, t.dataset.do, null));
    if (t.dataset.by) { slip.by = t.dataset.by; slip.at = null; }
    else {
      slip.at = slip.at === t.dataset.key ? null : t.dataset.key;
      // Out of its pile onto the top; there it stays (Klaus).
      for (const x of picked()) { const c = shown.get(`h|${x.seat}|${x.spot}`); if (c) { c.el.style.zIndex = ++rise; c.el.animate([{ scale: 1 }, { scale: 1.45, offset: 0.45 }, { scale: 1.22 }], { duration: 420, easing: MOVE }); } }
    }
    bill();
  });
  function draw() { trays(); plates(); signs(); middle(); bill(); people(); if (asking) drawInfo(); }

  /** The ball lies: the marker, the chips that are lost, then those that are won, to their players. */
  async function pay(v, was) {
    held = new Map(was.players.map((p) => [p.seat, p.points]));
    const n = v.last.n, wins = v.paid.some((p) => p.back > 0);
    draw();
    await wait(150); if (gone) return;
    told = true;
    put(hub, `<div class="cs-number ${colorOf(n)}">${n}${n === 6 || n === 9 ? "<i></i>" : ""}</div>`);
    mark(n); signs();
    playSound(info, "casino-number", number(wins));
    await wait(900); if (gone) return;
    const lost = [...shown].filter(([k]) => !v.paid.some((p) => `b|${p.seat}|${p.spot}` === k));
    if (lost.length) { playSound(info, "casino-rake", rake); await Promise.all(lost.map(([k, c]) => { shown.delete(k); return fly(c.el, c, { x: HUB.x + 270 - CLOTH.x, y: HUB.y - CLOTH.y }, 720).then(() => c.el.remove()); })); }
    if (gone) return;
    if (wins) {
      playSound(info, "casino-pay", payOut);
      const heaps = v.paid.filter((p) => shown.has(`b|${p.seat}|${p.spot}`));
      await Promise.all(heaps.map((p) => { const c = shown.get(`b|${p.seat}|${p.spot}`); chipsEl.insertAdjacentHTML("beforeend", disc(p.seat, p.back, "gain")); const el = chipsEl.lastElementChild, x = c.x + 30, y = c.y - 6; Object.assign(el.style, { left: `${x}px`, top: `${y}px` }); c.gain = el; return fly(el, { x, y }, { x: HUB.x + 270 - CLOTH.x, y: HUB.y - CLOTH.y }, 600, true); }));
      await wait(750); if (gone) return;
      await Promise.all(heaps.flatMap((p) => { const k = `b|${p.seat}|${p.spot}`, c = shown.get(k); shown.delete(k); return [c.el, c.gain].map((el, i) => fly(el, { x: c.x + 30 * i, y: c.y - 6 * i }, home(p.seat), 640).then(() => el.remove())); }));
    }
    held = null; told = false;
    draw();
    if (view.phase === "pay" || view.over) { if (view.bill?.bets.length) look(true); }
  }
  const timer = setInterval(() => { if (!view || held) return; if (slip.open && view.phase === "bet" && (remainingMs(info, "bets") ?? 1e9) < 9000) look(false); middle(); }, 200);

  return {
    update(v, events, i) {
      const was = view, first = !was;
      view = v; info = i;
      if (box.dataset.look !== v.look) { box.dataset.look = v.look; $(".cs-trays").dataset.html = ""; }
      w.look(v.look);
      sound.set(v, i);
      // A remote player's own board is touched by nobody else: there is nothing to ask.
      const me = i.remote ? v.players.find((p) => i.controlSeats.includes(p.seat)) : null;
      if (me && !me.remote && trusted !== me.name) { trusted = me.name; ctx.act(me.seat, "trust", { on: true, remote: true }); }
      const faced = box.dataset.face; Object.assign(box.dataset, printed());
      if (faced !== box.dataset.face && marked !== null) mark(marked);
      box.classList.toggle("still", i.prefs?.film === false);
      if (v.phase === "spin" && (first || was.phase !== "spin") && v.spin) {
        // The ball sets out; a board that comes in later finds it on its way.
        const left = remainingMs(i, "land"), over = left === null ? 0 : Math.max(0, SPIN_MS - left), r = w.spin(v.spin.n, v.spin.seed, over > 900 ? over : 0);
        if (r) playSound(i, "casino-run", run(r, over > 900 ? over / 1000 : 0, v.look === "silver"));
        mark(null);
      }
      const landed = events.some((e) => e.name === "landed") && !first;
      if (v.phase === "bet" || v.phase === "spin") {
        // The look back ends with the last bets, and by itself when the next round opens and nobody has touched the slip.
        if (slip.open && (v.phase === "spin" || v.closing || (was?.phase !== "bet" && !slip.read))) { Object.assign(slip, { open: false, at: null }); tell(null); mark(null); }
        if (was && was.phase !== v.phase && v.phase === "bet") { if (!slip.open) mark(null); playSound(i, "casino-open", bell); }
        // (The heaps of the last round may still be on their way.)
        const show = () => { if (!gone && (view.phase === "bet" || view.phase === "spin")) { layChips(view, first); draw(); } };
        if (held) { if (!late) late = busy.then(() => { late = null; show(); }); } else show();
        return;
      }
      if (landed && !held && (was.phase === "spin" || was.phase === "bet")) { busy = pay(v, was).catch((e) => { console.error(e); held = null; told = false; draw(); }); return; }
      if (!held) { const n = v.last?.n ?? null; layChips(v, first); mark(n); if (n !== null && first) w.rest(n); draw(); }
    },
    // The ball's run isn't waited for (the rules' own timer spans it); chips that are paid are.
    whenIdle: () => busy,
    settings({ info: i, setPrefs, remember }) {
      const seat = anyone();
      return [
        ...(view && seat !== undefined ? [{ type: "choice", setting: "look", label: "Look", value: view.look, options: LOOKS, onChange: async (look) => { if ((await ctx.act(seat, "look", { look })).ok) remember?.({ look }); } }] : []),
        ...(view && seat !== undefined && !view.over ? [{ type: "choice", setting: "confirm", label: "Chips moved on the board need a yes on the phone", value: view.confirm, options: [{ value: "auto", label: "Automatic", hint: "Only when more than one person sits at the table. AI players and remote players don't count." }, { value: "yes", label: "Yes", hint: "Always, also when you play alone." }, { value: "no", label: "No", hint: "What lies on the cloth counts." }], onChange: async (mode) => { if ((await ctx.act(seat, "confirm", { mode })).ok) remember?.({ confirm: mode }); } }] : []),
        { type: "choice", label: "Numbers on the cloth", value: i.prefs?.cloth ?? "auto", options: [{ value: "auto", label: "By who sits there", hint: "For both sides when people sit north and south, else as the board is turned. AI players don't count." }, { value: "both", label: "North and south", hint: "Always every number twice, for both sides." }, { value: "north", label: "North", hint: "Always once, as on a real table, to be read from the north." }, { value: "south", label: "South", hint: "Always once, as on a real table, to be read from the south." }], onChange: (cloth) => setPrefs({ cloth }) },
        { type: "choice", label: "In the background", value: i.prefs?.background ?? "music", options: [{ value: "music", label: "Music and the room" }, { value: "room", label: "Only the room", hint: "Voices far away, a glass now and then." }, { value: "off", label: "Nothing" }], onChange: (b) => setPrefs({ background: b }) },
        ...(i.prefs?.background !== "off" ? [{ type: "choice", label: "How loud the background is", value: i.prefs?.musicLevel ?? "quiet", options: [{ value: "quiet", label: "Quiet" }, { value: "middle", label: "Middle" }, { value: "loud", label: "Loud" }], onChange: (musicLevel) => setPrefs({ musicLevel }) }] : []),
        ...(view?.look === "silver" ? [{ type: "toggle", label: "Fan and film grain", value: i.prefs?.film !== false, hint: "The shadow of the fan overhead, and the grain of an old film.", onChange: (film) => setPrefs({ film }) }] : []),
      ];
    },
    destroy() { gone = true; clearTimeout(forget); for (const t of shownOf.values()) clearTimeout(t); sound.destroy(); clearInterval(timer); w.destroy(); box.remove(); },
  };
}
const svg = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), again: svg('<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 4v7h-7"/>'), done: svg('<path d="m5 13 4.5 4.5L19 7"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  phone: svg('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>'), seat: svg('<path d="M12 5v14M5 12h14"/>'),
};
