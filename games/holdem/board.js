// Hold'em's board (D-468): a card table in the saloon car of a night train. The cards are large, everything else keeps out
// of their way. What happened is shown one step after another (a queue, whenIdle), and the state is always drawn from the
// view at the end of a step. The travellers' little habits come by chance: they never say anything about their cards.
import { esc, html, playerColor, playSound, remainingMs, ROT, seatPlates, useStyles } from "/shared/board-kit.js";
import { slingBoard } from "/shared/sling.js";
import { CARDS } from "/games/holdem/assets/cards.js";
import { CAST, coin, COINS, DISMAY, JOY, nth, pile, portrait } from "/games/holdem/assets/table.js";
import { betsNow, betsNext, placeAt, sceneAt, upIn } from "/games/holdem/assets/journey.js";
import { lineUp } from "/games/holdem/assets/odds.js";
import { loadSounds, sounds as S, TRAIN, trainLevel, trainSound } from "/games/holdem/assets/sounds.js";

const CX = 960, CY = 540;
// board.css draws the felt here.
const FELT = { left: 176, right: 1744, top: 176, bottom: 904 };
const INSET = 84; // the felt's edge to the middle of a player's cards
const SIDE = 150; // from there to the chips: one's points on the left, one's bet on the right
// The brass line on the felt: what lies in it is the middle of the table.
const RING = { left: 352, right: 1568, top: 350, bottom: 730 };
const EVEN = 100; // the shared cards lie this much to the right, beside the folded ones
/** How long the sign may stay (the manifest's signSeconds). */
const STAYS = [["0", "Until tapped"], ["5", "5 seconds"], ["20", "20 seconds"], ["60", "1 minute"], ["120", "2 minutes"]].map(([value, label]) => ({ value, label }));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function mount(root, ctx = {}) {
  for (const f of ["/shared/cards.css", "/games/holdem/assets/table.css", "/games/holdem/board.css"]) useStyles(f);
  const url = ctx.assetUrl ?? ((p) => `/games/holdem/assets/${p}`);
  const box = html(`<div class="he-table">
    <div class="he-view north"><div class="he-scene a"></div><div class="he-scene b"></div><div class="he-poles"></div></div>
    <div class="he-view south"><div class="he-scene a"></div><div class="he-scene b"></div><div class="he-poles"></div></div>
    <div class="he-car"></div><div class="he-felt"><div class="he-lamp"></div><div class="he-dawn"></div></div>
    <div class="he-spots"></div><div class="he-dealer" hidden>D</div>
    <div class="he-center"><div class="he-verdict far" hidden></div><div class="he-says far"></div><div class="he-street"></div><div class="he-muck"></div><div class="he-board"></div>
      <div class="he-below"><div class="he-pot"></div><div class="he-msg"></div><button type="button" class="he-pause" hidden>Closer look</button><button class="primary he-next" hidden></button></div></div>
    <div class="he-faces"></div><div class="he-zones" hidden></div><div class="he-tray" hidden></div><div class="he-look" hidden></div>
    <div class="he-count he-count-north" hidden></div><div class="he-count he-count-south" hidden></div></div>`);
  root.appendChild(box);
  const $ = (s) => box.querySelector(s);
  let info = null, view = null, gone = false;
  const design = () => info?.prefs?.cards;
  const C = (c, cls = "") => CARDS.card(c, { cls, design: design() }), back = () => CARDS.card("back", { design: design(), back: info?.prefs?.back });
  loadSounds(url);

  // ---------- places ----------
  /** A seat's cards: straight in from the seat, just inside the felt's edge. */
  const spotAt = (seat) => {
    const p = info?.seatPositions?.[seat];
    if (!p) return null;
    const [x, y] = p.edge === "north" ? [p.x, FELT.top + INSET] : p.edge === "south" ? [p.x, FELT.bottom - INSET] : p.edge === "east" ? [FELT.right - INSET, p.y] : [FELT.left + INSET, p.y];
    return { x, y, rot: p.rot };
  };
  /** A point beside a seat's cards, as the player sees it: `right` and `ahead` of their middle. */
  const beside = (seat, right, ahead = 0) => {
    const s = spotAt(seat);
    if (!s) return null;
    const a = (s.rot * Math.PI) / 180;
    return { x: s.x + right * Math.cos(a) + ahead * Math.sin(a), y: s.y + right * Math.sin(a) - ahead * Math.cos(a), angle: s.rot };
  };
  const turned = (x, y) => { const a = ((info?.rotation ?? 0) * Math.PI) / 180; return { x: CX + x * Math.cos(a) - y * Math.sin(a), y: CY + x * Math.sin(a) + y * Math.cos(a), angle: info?.rotation ?? 0 }; };
  /**
   * A remote player at a short side sees the whole table turned by a quarter (the platform turns it): then the shared
   * cards lie one below the other as they see them, a little smaller, and the pot and the words between those and them.
   */
  const quarter = () => Math.abs(info?.rotation ?? 0) === 90;
  const SMALL = 0.85;
  /** Where the pot's chips lie, wherever the words beside them put them. */
  const potAt = () => {
    const at = quarter() ? turned(-60, 470) : turned(-110, 146), pile = box.querySelector(".he-pot .he-pile .he-column") && box.querySelector(".he-pot .he-pile");
    if (!pile) return at;
    const r = pile.getBoundingClientRect(), all = box.getBoundingClientRect(), k = all.width / 1920;
    return r.width ? { x: (r.left + r.width / 2 - all.left) / k, y: (r.top + r.height / 2 - all.top) / k, angle: at.angle } : at;
  };
  const cardAt = (k) => (quarter() ? { ...turned(0, -492 + k * 202), scale: SMALL } : turned((k - 2) * 174 + EVEN, 0));
  /** Folded cards lie face down beside the shared ones. */
  const muckAt = () => (quarter() ? { ...turned(-136, -400), scale: 0.72 } : turned(-448, 0));
  const DECK = () => (quarter() ? turned(0, 440) : turned(620, 0));

  // ---------- things in flight ----------
  const speed = () => ({ slow: 1.5, quick: 0.6 })[info?.prefs?.pace] ?? 1;
  const sling = slingBoard(root, { size: { w: 112, h: 157 }, speed, spread: 180, render: (item) => slung(item) });
  /** What a phone pushes over: chips, or cards seen from behind. Only known things are drawn. */
  function slung(item) {
    if (item?.k === "chips") return `<div class="he-slung">${pile(Number(item.n) || 0, 2, 6)}</div>`;
    return `<div class="he-slung cards" style="--w:78px">${back()}${back()}</div>`;
  }
  /** Moves markup from one pose to another; resolves when it is there. */
  function fly(markup, from, to, ms, { delay = 0, lift = 1.12, w = 0, h = 0 } = {}) {
    if (!from || !to || gone) return Promise.resolve();
    const el = html(`<div class="he-fly">${markup}</div>`);
    box.appendChild(el);
    w ||= el.offsetWidth; h ||= el.offsetHeight;
    const turn = ((((to.angle - from.angle + 180) % 360) + 360) % 360) - 180;
    const at = (p, a, s = 1) => `translate(${p.x - w / 2}px,${p.y - h / 2}px) rotate(${a}deg) scale(${s})`;
    const anim = el.animate([{ transform: at(from, from.angle, from.scale) }, { transform: at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, from.angle + turn * 0.6, lift * (((from.scale ?? 1) + (to.scale ?? 1)) / 2)), offset: 0.5 }, { transform: at(to, from.angle + turn, to.scale) }],
      { duration: ms * speed(), delay: delay * speed(), easing: "cubic-bezier(.3,.6,.3,1)", fill: "both" });
    return new Promise((done) => (anim.onfinish = anim.oncancel = () => (el.remove(), done())));
  }
  const pause = (ms) => wait(ms * speed());
  const sound = (name, make) => playSound(info, name, make);

  // ---------- drawing the view ----------
  const nameOf = (seat) => view?.players.find((p) => p.seat === seat)?.name ?? "?";
  const p0 = (seat) => view.players.find((p) => p.seat === seat);
  const short = (seat) => nameOf(seat).replace(/ \(AI\)$/, "");
  /** What the state's drawing leaves out for now: things still on their way, or not turned yet. */
  let hold = { board: 5, hidden: new Set(), result: true, bets: true };
  const free = () => (hold = { board: 5, hidden: new Set(), result: true, bets: true });
  let showing = false; // a step is on its way: nobody acts on the board before it is seen
  let homed = true; // the pot has gone to who won it

  function draw(v) {
    if (gone || !info) return;
    const over = v.phase === "handOver" && !!v.result && hold.result, winners = new Map((over ? v.result.winners : []).map((w) => [w.seat, w]));
    const lit = new Set(over && !v.result.byFold ? v.result.winners.flatMap((w) => w.best ?? []) : []);
    const mark = (c) => (!lit.size ? "" : lit.has(c) ? "win" : "dim");
    const center = $(".he-center");
    center.style.transform = `translate(-50%,-50%) rotate(${info.rotation}deg)`;
    box.classList.toggle("quarter", quarter());
    for (const el of box.querySelectorAll(".he-count")) {
      el.hidden = v.over || !v.hand;
      el.style.rotate = quarter() ? `${info.rotation}deg` : "";
      const j = v.journey, legHands = Math.round(v.hands / j.legs), up = upIn(v), there = up ? `, at ${placeAt(j.leg + 1, j.legs)}` : "";
      el.innerHTML = `<div class="he-count-k">${v.phase === "handOver" ? "result" : esc(v.street === "preflop" ? "before the flop" : v.street)}</div><div class="he-count-v">Hand ${v.hand}<span> of ${v.hands} · </span>Bet ${v.smallBet}</div>
        <div class="he-count-r">${up ? `${up}${esc(there)}` : v.hand === v.hands ? "The last hand" : "The same bet to the end"}</div>
        ${j.legs > 1 ? `<div class="he-line">${Array.from({ length: j.legs }, (_, i) => `<b class="${i <= j.leg ? "done" : ""}"></b><i class="${i < j.leg ? "done" : i === j.leg ? "now" : ""}" style="--at:${Math.round((100 * (legHands - j.left)) / legHands)}%"></i>`).join("")}<b></b></div>` : ""}`;
    }
    const folded = v.phase === "betting" || !hold.result || !Object.keys(v.rest).length ? v.players.filter((p) => p.folded && !hold.hidden.has(p.seat)) : [];
    set($(".he-muck"), folded.map((p, k) => `<div style="rotate:${[-3, 4, -7, 2, 6, -5, 1][k % 7]}deg;translate:${(k % 3) * 3 - 3}px ${(k % 2) * 4 - 2}px">${back()}${back()}</div>`).join(""));
    $(".he-street").textContent = v.over ? "End of the line" : "";
    set($(".he-board"), Array.from({ length: 5 }, (_, k) => (k < hold.board && v.board[k] ? C(v.board[k], mark(v.board[k])) : C(null))).join(""));
    const collected = v.players.reduce((n, p) => n - (hold.bets ? p.bet : 0), v.pot);
    const lying = v.phase === "handOver" ? (homed ? 0 : v.pot) : collected;
    set($(".he-pot"), over && homed ? "" : `${pile(lying, 3, 6)}<span>In the pot: <b>${v.pot}</b></span>`);
    $(".he-pot").classList.toggle("drag", over && !homed);

    // Who won, with what, and why: said to both long sides of the table.
    const wins = over ? v.result.winners : [], alike = wins.length > 1 && wins.every((w) => w.says === wins[0].says), names = wins.map((w) => `<b style="color:${playerColor(info, w.seat)}">${esc(short(w.seat))}</b>`);
    const verdict = alike ? `<div class="he-won"><h3>${names.slice(0, -1).join(", ")} and ${names.at(-1)} share ${wins.reduce((n, w) => n + w.amount, 0)} <span>with ${esc(wins[0].says)}</span></h3><p>their hands are equal</p></div>` : wins.slice(0, 2).map((w) => `<div class="he-won" style="--seat:${playerColor(info, w.seat)}"><h3><b>${esc(short(w.seat))}</b> wins ${w.amount}${w.says ? ` <span>with ${esc(w.says)}</span>` : ""}</h3>${w.why ? `<p>${esc(w.why)}</p>` : ""}</div>`).join("");
    const far = $(".he-verdict.far");
    far.hidden = !over;
    center.classList.toggle("two", wins.length > 1 && !alike);
    center.classList.toggle("long", alike);
    set(far, verdict);
    const msg = $(".he-below .he-msg");
    msg.classList.toggle("result", over);
    // Whose turn it is, and what it costs: in the middle, to both long sides as well.
    const turn = v.toAct !== null && v.phase === "betting" ? `<b style="color:${playerColor(info, v.toAct)}">${esc(short(v.toAct))}</b> to act · ${v.may?.call ? `${v.may.call} to stay in` : "may check"}` : "";
    set(msg, over ? `<div class="he-verdict">${verdict}</div>` : turn);
    $(".he-below").classList.toggle("he-end", over);
    const there = $(".he-says.far");
    there.hidden = over;
    set(there, `<div class="he-msg">${turn}</div>${v.phase === "betting" ? `<div class="he-potsays">In the pot: <b>${v.pot}</b></div>` : ""}`);

    const spots = $(".he-spots"), mayAct = (seat) => !showing && v.phase === "betting" && v.toAct === seat && info.controlSeats?.includes(seat) && !!ctx.act;
    for (const p of v.players) {
      const at = spotAt(p.seat);
      if (!at) continue;
      let el = spots.querySelector(`[data-seat="${p.seat}"]`);
      if (!el) spots.appendChild((el = html(`<div class="he-spot" data-seat="${p.seat}"><div class="he-stack"></div><div class="he-hole"></div><div class="he-bet"></div><div class="he-act" hidden></div></div>`)));
      el.style.cssText = `left:${at.x}px;top:${at.y}px;transform:rotate(${at.rot}deg)`;
      const open = hold.result ? v.result?.shown?.[p.seat] : null, rest = hold.result && !open ? v.rest[p.seat] : null, shown = open ?? rest, hole = el.querySelector(".he-hole"), mine = mayAct(p.seat);
      const cards = !p.dealt || hold.hidden.has(p.seat) || (p.folded && !shown) ? "" : shown ? shown.map((c) => C(c, winners.has(p.seat) ? mark(c) : lit.size || p.folded ? "dim" : "")).join("") : back() + back();
      set(hole, cards);
      hole.classList.toggle("mine", mine);
      const stack = el.querySelector(".he-stack");
      // Points won lie in the pot until it has gone home.
      const has = v.phase === "handOver" && !homed ? p.stack - (v.result?.winners.find((w) => w.seat === p.seat)?.amount ?? 0) : p.stack;
      set(stack, has > 0 ? pile(has, 2, 6) : "");
      stack.classList.toggle("mine", mine);
      set(el.querySelector(".he-bet"), hold.bets && p.bet && v.phase === "betting" ? `${pile(p.bet, 2, 5)}<span>${p.bet}</span>` : "");
      const act = el.querySelector(".he-act"), last = v.lastAction?.seat === p.seat && v.phase === "betting" ? v.lastAction.action : "";
      act.hidden = !last && !p.allIn;
      act.textContent = p.allIn && !v.result ? "all in" : { call: "calls", check: "checks", bet: "bets", raise: "raises", fold: "folds" }[last] ?? last;
      if (v.result) { act.hidden = !(rest && p.folded); act.textContent = "folded"; }
      act.classList.toggle("after", !!v.result);
    }
    const d = $(".he-dealer"), dp = beside(v.dealer, -SIDE, 40);
    d.hidden = !dp || v.over;
    if (dp) (d.style.left = `${dp.x}px`), (d.style.top = `${dp.y}px`), (d.style.rotate = `${dp.angle}deg`);

    const even = v.players.every((p) => p.place === 1); // nobody leads yet
    seatPlates(root, info, (seat) => {
      const p = v.players.find((x) => x.seat === seat);
      if (!p) return "";
      const status = p.stack === 0 && !p.dealt ? "out" : v.phase === "betting" && p.allIn ? "all in" : v.phase === "betting" && p.folded ? "folded" : "";
      return `${p.stack} points${status ? "" : even ? "" : ` · <b class="he-place${p.place === 1 ? " first" : ""}">${nth(p.place)}</b>`}${status ? ` · ${status}` : ""}${winners.has(seat) ? `<span class="he-badge">Winner</span>` : ""}`;
    }, { active: v.phase === "betting" ? v.toAct : null });
    drawFaces(v);
    drawNext(v);
    if (tray && (v.toAct !== tray.seat || v.phase !== "betting" || v.log.length !== tray.at)) tray = null;
    drawTray();
    if (zones && !carry && (v.toAct !== zones.seat || v.phase !== "betting" || v.log.length !== zones.at)) aimAt(null);
  }

  // ---------- betting with chips on the board ----------
  /** The chips of the player to act, laid out: { seat, at (the log's length then), sum } while it is open. */
  let tray = null;
  const sizes = () => { const has = p0(tray.seat).stack; return COINS.filter((w) => w <= has && w >= Math.max(1, Math.floor(view.smallBet / 5))).slice(0, 4).reverse(); };
  /** What the chips laid out so far would do: { name, payload, says } or null. */
  function meant() {
    const m = view.may, bet = p0(tray.seat).bet, to = bet + tray.sum;
    if (!m || !tray.sum) return null;
    if (tray.sum === m.call) return { name: "call", payload: {}, says: `Call ${m.call}` };
    if (!m.free) return null;
    return to >= m.free.min && to <= m.free.max ? { name: "raise", payload: { to }, says: to === m.free.max ? `All in: ${tray.sum}` : m.raiseKind === "bet" ? `Bet ${to}` : `Raise to ${to}` } : null;
  }
  /**
   * Where one's chips may go while they are in the finger: beside the cards, where one's bet lies, to call; into the middle,
   * all of what the brass line holds, to bet or raise. With free bets the middle has a few sizes side by side (any other: a tap
   * on the chips). Each place: { box: { left, top, width, height } on the board, … what it does and says }.
   */
  function spotsFor(seat) {
    const m = view.may, me = p0(seat), out = [], across = beside(seat, 1).x !== beside(seat, 0).x && Math.abs(beside(seat, 1).x - beside(seat, 0).x) > 0.5;
    if (!m) return out;
    if (m.call) out.push({ box: around(beside(seat, SIDE + 8, 0), across ? 210 : 176, across ? 176 : 210), call: true, name: "call", payload: {}, says: m.call >= me.stack ? `All in ${m.call}` : `Call ${m.call}` });
    if (m.raise === null) return out;
    const word = m.raiseKind === "bet" ? "Bet" : "Raise to", W = RING.right - RING.left, H = RING.bottom - RING.top;
    // Side by side as the player sees them, the smallest on their left.
    const back = beside(seat, 1)[across ? "x" : "y"] < beside(seat, 0)[across ? "x" : "y"];
    const share = (i, n) => { const k = back ? n - 1 - i : i; return across ? { left: RING.left + (W * k) / n, top: RING.top, width: W / n, height: H } : { left: RING.left, top: RING.top + (H * k) / n, width: W, height: H / n }; };
    if (!m.free) return [...out, { box: share(0, 1), name: m.raiseKind, payload: {}, says: m.raise >= me.stack ? `All in ${m.raise}` : `${word} ${me.bet + m.raise}` }];
    const whole = view.pot + (m.call ?? 0), size = (k) => Math.min(m.free.max, Math.max(m.free.min, Math.round((view.currentBet + whole * k) / view.smallBet) * view.smallBet));
    const tos = [...new Set([m.free.min, size(0.5), size(1), m.free.max])].sort((x, y) => x - y);
    return [...out, ...tos.map((to, i) => ({ box: share(i, tos.length), name: m.raiseKind, payload: { to }, says: to === m.free.max ? `All in ${to - me.bet}` : `${word} ${to}`}))];
  }
  /** The outer ones follow the brass line's round ends. */
  const round = (b) => { const l = b.left <= RING.left + 1, r = b.left + b.width >= RING.right - 1, t = b.top <= RING.top + 1, u = b.top + b.height >= RING.bottom - 1; return [l && t, r && t, r && u, l && u].map((x) => (x ? "190px" : "0")).join(" "); };
  const around = (p, width, height) => ({ left: p.x - width / 2, top: p.y - height / 2, width, height });
  /** The place under the finger. */
  const under = (at) => zones.spots.find(({ box: b }) => at.x >= b.left && at.x < b.left + b.width && at.y >= b.top && at.y < b.top + b.height) ?? null;
  let zones = null, zoned = 0;
  function aimAt(seat, on = null) {
    const el = $(".he-zones");
    clearTimeout(zoned);
    box.classList.toggle("aiming", seat !== null && !!on);
    if (seat === null) { zones = null; el.hidden = true; return; }
    if (zones?.seat !== seat || zones.at !== view.log.length) zones = { seat, at: view.log.length, spots: spotsFor(seat) };
    el.hidden = false;
    el.style.setProperty("--seat", playerColor(info, seat));
    const rot = spotAt(seat).rot
    set(el, zones.spots.map((z) => `<div class="he-zone${z.call ? " call" : ""}" style="left:${z.box.left}px;top:${z.box.top}px;width:${z.box.width}px;height:${z.box.height}px;border-radius:${z.call ? "50%" : round(z.box)}"><span style="transform:translate(-50%,-50%) rotate(${rot}deg)" class="e${((rot % 360) + 360) % 360}">${!z.call && rot % 180 && zones.spots.length > 2 ? z.says.replace(/^(Raise to|Bet) /, "") : z.says}</span></div>`).join(""));
    zones.spots.forEach((z, i) => el.children[i].classList.toggle("on", z === on));
  }
  function add(n) { tray.sum = Math.min(p0(tray.seat).stack, tray.sum + n); drawTray(); }
  function drawTray() {
    const el = $(".he-tray");
    el.hidden = !tray;
    if (!tray) return;
    const m = view.may, at = beside(tray.seat, 0, 14), does = meant();
    el.style.cssText = `left:${at.x}px;top:${at.y}px;transform:translate(-50%,-50%) rotate(${at.angle}deg);--seat:${playerColor(info, tray.seat)}`;
    const low = m.free && tray.sum > 0 && !does ? `at least ${tray.sum < (m.call ?? 0) ? m.call : m.free.min - p0(tray.seat).bet}` : "";
    set(el, `<div class="he-out"><div class="he-lay${tray.sum ? "" : " none"}">${tray.sum ? pile(tray.sum, 2, 6) : "<span>Your bet</span>"}</div>
      <div class="he-coins">${sizes().map((w) => `<span class="he-coin" data-n="${w}">${coin(w)}<b>${w}</b></span>`).join("")}<span class="he-coin" data-n="${p0(tray.seat).stack}">${pile(p0(tray.seat).stack, 1, 6)}<b>All in</b></span></div></div>
      <div class="he-does"><button type="button" data-tray="back">${tray.sum ? "Take back" : "Close"}</button><button type="button" class="primary" data-tray="go" ${does ? "" : "disabled"}>${does?.says ?? (low || "Bet")}</button></div>`);
  }
  $(".he-tray").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tray]");
    if (!b || !tray || b.disabled) return;
    if (b.dataset.tray === "back") { if (tray.sum) tray.sum = 0; else tray = null; return drawTray(); }
    const does = meant(), seat = tray.seat;
    tray = null;
    drawTray();
    ctx.act(seat, does.name, does.payload);
  });
  /** Written only when it changed, so nothing starts anew for nothing. */
  const written = new WeakMap();
  function set(el, markup) { if (written.get(el) !== markup) (written.set(el, markup), (el.innerHTML = markup)); }

  // ---------- the travellers ----------
  const poses = new Map(); // seat → { pose, at }
  function drawFaces(v) {
    const layer = $(".he-faces"), plates = [...root.querySelectorAll(".kit-plate")];
    let i = 0;
    for (const who of info.players.filter((p) => p.seat !== null && info.seatPositions[p.seat])) {
      const p = v.players.find((x) => x.seat === who.seat), plate = plates[i++], pos = info.seatPositions[who.seat];
      if (!p) continue;
      let el = layer.querySelector(`[data-seat="${p.seat}"]`);
      if (!el) layer.appendChild((el = html(`<div class="he-face" data-seat="${p.seat}"></div>`)));
      const a = (pos.rot * Math.PI) / 180, off = (plate?.offsetWidth ?? 240) / 2 + 50;
      el.style.left = `${pos.x - off * Math.cos(a)}px`; el.style.top = `${pos.y - off * Math.sin(a)}px`;
      el.style.rotate = `${pos.rot}deg`;
      el.style.setProperty("--seat", playerColor(info, p.seat));
      set(el, portrait({ ...p, name: who.name }, url));
      el.classList.toggle("folded", v.phase === "betting" && (p.folded || !p.dealt));
      el.classList.toggle("active", v.phase === "betting" && v.toAct === p.seat);
      pose(p.seat);
    }
  }
  function pose(seat) {
    const pic = box.querySelector(`.he-face[data-seat="${seat}"] .he-pic.cast:not(.over)`);
    if (!pic) return;
    // The other pose lies over the calm one and comes and goes softly.
    const n = poses.get(seat) ?? 0;
    let over = pic.nextElementSibling;
    if (!over && n) { pic.after((over = pic.cloneNode())); over.classList.add("over"); over.offsetWidth; }
    if (n) over.style.backgroundPosition = `${n * 20}% 0`;
    over?.classList.toggle("on", n > 0);
  }
  // A habit now and then, whoever's turn it is and whatever they hold: pure chance.
  const habits = setInterval(() => {
    if (!view || view.phase !== "betting" || calm() || !info?.prefs?.gestures) return;
    for (const p of view.players) {
      if (!(p.face in CAST) || poses.get(p.seat) || Math.random() > 0.045) continue;
      gesture(p.seat);
    }
  }, 500);
  /** One little habit, by chance. */
  function gesture(seat) {
    poses.set(seat, 1 + Math.floor(Math.random() * 3));
    pose(seat);
    setTimeout(() => { if ((poses.get(seat) ?? 0) < JOY) (poses.delete(seat), pose(seat)); }, 1250); // a quarter of a second to come, one to stay
  }
  // A tap on a character brings one out, also while they stand still otherwise.
  $(".he-faces").addEventListener("click", (e) => { const el = e.target.closest(".he-face"); if (el?.querySelector(".cast")) gesture(Number(el.dataset.seat)); });
  /** Joy and dismay once everybody has seen the cards. */
  function react(v) {
    if (!info.prefs?.gestures) return;
    for (const p of v.players) {
      const won = v.result.winners.some((w) => w.seat === p.seat);
      if (won) poses.set(p.seat, JOY);
      else if (v.result.shown[p.seat] && !v.result.byFold) poses.set(p.seat, DISMAY);
      pose(p.seat);
    }
  }

  // ---------- outside the windows ----------
  const HEIGHT = 124, TILE = { dusk: 2186, snow: 1914, city: 1856, sunrise: 1914, station: 1612 };
  const rolling = [];
  let scene = null, rate = 1;
  function show(name) {
    if (scene === name) return;
    const first = scene === null;
    scene = name;
    for (const w of box.querySelectorAll(".he-view")) {
      const [a, b] = w.querySelector(".he-scene.b").dataset.on ? [w.querySelector(".b"), w.querySelector(".a")] : [w.querySelector(".a"), w.querySelector(".b")];
      const tile = (TILE[name] * HEIGHT) / 200, back = w.classList.contains("south");
      b.style.backgroundImage = `url("${url(`train/${name}.webp`)}")`;
      b.getAnimations().forEach((x) => x.cancel());
      if (!calm()) {
        const run = b.animate(back ? [{ transform: `translateX(${-tile}px)` }, { transform: "none" }] : [{ transform: "none" }, { transform: `translateX(${-tile}px)` }], { duration: tile * (name === "station" ? 11 : 17), iterations: Infinity });
        run.playbackRate = rate || 0.001;
        rolling.push(run);
      }
      a.style.opacity = 0; b.style.opacity = 1;
      delete a.dataset.on; b.dataset.on = "1";
      if (first && !calm()) {
        const p = w.querySelector(".he-poles").animate(back ? [{ transform: "translateX(-1800px)" }, { transform: "none" }] : [{ transform: "none" }, { transform: "translateX(-1800px)" }], { duration: 5200, iterations: Infinity });
        rolling.push(p);
      }
    }
    while (rolling.length > 8) rolling.splice(2, 1);
  }
  /** The train changes its speed, 1 being full. */
  async function pull(to, ms) {
    const from = rate, t0 = performance.now();
    while (!gone) {
      const k = Math.min(1, (performance.now() - t0) / ms);
      rate = from + (to - from) * k;
      for (const r of rolling) try { r.updatePlaybackRate(Math.max(0.0001, rate)); } catch {}
      train.speed(rate);
      if (k === 1) return;
      await wait(60);
    }
  }
  const train = trainSound(() => info);
  /**
   * The bets that count from now on, for both sides of the table. The rules wait until somebody takes it away with a tap (or its
   * time is up); only with AI players alone it goes by itself.
   */
  let sign = null;
  function signText(v) {
    const { leg, legs } = v.journey, over = v.hand > 1 ? `Station: ${placeAt(leg, legs)}` : "All aboard", title = v.hand > 1 ? `The bets go up to ${v.smallBet}` : `The first bet is ${v.smallBet}`;
    const half = `<div><small>${esc(over)}</small><h2>${esc(title)}</h2><p>${esc(betsNow(v))}</p><p class="next">${esc(betsNext(v))}</p><p class="tap"></p></div>`;
    return `${half}${half}`;
  }
  function raiseSign(v) {
    if (sign) return;
    const el = (sign = html(`<div class="he-sign" style="transform:translate(-50%,-50%) rotate(${info.rotation}deg)">${signText(v)}</div>`));
    box.appendChild(el);
    tellSign();
    el.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 300 });
    el.addEventListener("click", () => { if (view.sign && voice() !== undefined) ctx.act(voice(), "go", {}); });
  }
  async function dropSign() {
    const el = sign;
    if (!el) return;
    sign = null;
    await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished.catch(() => {});
    el.remove();
  }
  /** How it goes away: a tap here, or on a phone if this board speaks for nobody. */
  function tellSign() {
    const ms = view?.sign ? remainingMs(info, "sign") : null;
    for (const el of sign?.querySelectorAll(".tap") ?? []) el.textContent = `${!view?.sign ? "" : voice() !== undefined ? "Tap to continue" : "Continue on a phone"}${ms === null ? "" : ` · ${Math.ceil(ms / 1000)} s`}`;
  }
  /** The train stops for the sign, and goes on when it is gone. */
  let stopped = false;
  async function arrive() {
    stopped = true;
    sound("holdem-brakes", S.brakes);
    pull(0, 1500);
    await pause(700);
    show("station");
  }
  function leave(v) {
    if (!stopped) return;
    stopped = false;
    sound("holdem-whistle", S.whistle);
    show(sceneAt(v.journey.leg, v.journey.legs));
    pull(1, 2600);
  }

  // ---------- what happened, step by step ----------
  const BACK = () => `<div style="--w:106px">${back()}</div>`;
  const chips = (n) => `<div class="he-slung">${pile(n, 2, 5)}</div>`;
  async function dealt(v) {
    hold.hidden = new Set(v.players.map((p) => p.seat));
    draw(v);
    sound("holdem-shuffle", S.shuffle);
    const deck = DECK(), heap = html(`<div class="he-fly" style="--w:96px;transform:translate(${deck.x - 48}px,${deck.y - 67}px) rotate(${deck.angle}deg)">${[0, 1, 2, 3].map((i) => `<div style="position:absolute;left:${-i}px;top:${-i * 2}px">${back()}</div>`).join("")}</div>`);
    box.appendChild(heap);
    // In its place: turned about its own middle, not the board's corner.
    const lies = heap.style.transform;
    heap.style.transformOrigin = "0 0";
    heap.animate([0, -9, 9, 0].map((a) => ({ transform: `${lies} translate(48px,67px) rotate(${a}deg) translate(-48px,-67px)` })), { duration: 420, iterations: 1 });
    await pause(560);
    const order = v.players.filter((p) => p.dealt).map((p) => p.seat), start = order.findIndex((x) => x > v.dealer), seats = [...order.slice(Math.max(0, start)), ...order.slice(0, Math.max(0, start))];
    sound("holdem-deal", S.deal(seats.length * 2));
    const all = [];
    for (let round = 0; round < 2; round++) seats.forEach((seat, i) => {
      const last = fly(BACK(), deck, beside(seat, round ? 56 : -56), 330, { delay: (round * seats.length + i) * 75 });
      if (round) last.then(() => { hold.hidden.delete(seat); draw(v); });
      else all.push(last);
      all.push(last);
    });
    await Promise.all(all);
    heap.remove();
  }
  async function bets(v) {
    // What lies before the players goes to the middle.
    const from = [...box.querySelectorAll(".he-spot")].filter((el) => el.querySelector(".he-bet .he-pile"));
    if (!from.length) return;
    const all = from.map((el) => { const seat = Number(el.dataset.seat), n = Number(el.querySelector(".he-bet span:last-child").textContent); written.delete(el.querySelector(".he-bet")); el.querySelector(".he-bet").innerHTML = ""; return fly(chips(n), beside(seat, SIDE), potAt(), 420); });
    sound("holdem-chips", S.chips(3));
    await Promise.all(all);
  }
  /** The shared cards from `from` on, turned one after another; the last ones slowly. */
  async function street(v, from, upto) {
    await pause(120);
    const deck = DECK();
    const slow = from >= 3;
    for (let k = from; k < upto; k++) {
      const to = cardAt(k), el = html(`<div class="he-fly" style="--w:160px"><div class="he-flip"><div>${back()}</div><div>${C(v.board[k])}</div></div></div>`);
      box.appendChild(el);
      const at = (p, s = 1) => `translate(${p.x - 80}px,${p.y - 112}px) rotate(${p.angle}deg) scale(${s})`;
      const ms = (slow ? 380 : 260) * speed();
      sound("holdem-street", S.street(1));
      await el.animate([{ transform: at(deck, 0.6) }, { transform: at(to, (to.scale ?? 1) * (slow ? 1.1 : 1.04)) }], { duration: ms, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
      const flip = el.firstElementChild.animate([{ transform: "perspective(900px) rotateY(0)" }, { transform: "perspective(900px) rotateY(180deg)" }], { duration: (slow ? 620 : 240) * speed(), easing: "ease-in-out", fill: "forwards" });
      await flip.finished.catch(() => {});
      hold.board = k + 1;
      draw(v);
      el.remove();
    }
  }
  async function step(v, events) {
    showing = true;
    try { await steps(v, events); } finally { showing = false; }
    draw(v);
  }
  async function steps(v, events) {
    const seen = $(".he-board").querySelectorAll(".gtc:not(.empty)").length;
    for (const e of events) {
      if (gone) return;
      if (e.name === "handStarted") {
        goHome(true);
        poses.clear();
        hold = { board: 0, hidden: new Set(v.players.map((p) => p.seat)), result: false, bets: false };
        draw(v);
        if (e.data.station) await arrive();
        else show(sceneAt(v.journey.leg, v.journey.legs));
        if (v.sign || e.data.station) raiseSign(v);
        if (!v.sign && sign) await pause(4000); // AI players alone: it goes by itself
      } else if (e.name === "dealt") {
        hold = { board: 0, hidden: new Set(v.players.map((p) => p.seat)), result: false, bets: false };
        await dropSign();
        leave(v);
        await dealt(v);
        const blinds = v.players.filter((p) => p.bet);
        sound("holdem-chips", S.chips(2));
        await Promise.all(blinds.map((p) => fly(chips(p.bet), beside(p.seat, -SIDE), beside(p.seat, SIDE), 320)));
        free();
      } else if (e.name === "action") {
        const { seat, action, amount } = e.data, spot = box.querySelector(`.he-spot[data-seat="${seat}"]`);
        if (action === "fold") {
          sound("holdem-fold", S.fold);
          const pile = muckAt(), gone2 = { ...pile, scale: (160 / 78) * (pile.scale ?? 1) };
          hold.hidden.add(seat);
          const live = sling.fly(seat, { id: "cards", item: { k: "cards" }, to: { ...gone2 } });
          if (spot) { written.delete(spot.querySelector(".he-hole")); spot.querySelector(".he-hole").innerHTML = ""; }
          await live;
          hold.hidden.delete(seat);
        } else if (action === "check") {
          sound("holdem-check", S.check);
          spot?.querySelector(".he-hole").animate([{ translate: "0 0" }, { translate: "0 7px" }, { translate: "0 0" }, { translate: "0 7px" }, { translate: "0 0" }], { duration: 320 });
          await pause(260);
        } else {
          const p = v.players.find((x) => x.seat === seat);
          sound("holdem-chips", S.chips(p?.allIn ? 9 : action === "call" ? 3 : 5));
          await sling.fly(seat, { id: action === "call" ? "call" : "raise", item: { k: "chips", n: amount }, to: { ...beside(seat, SIDE), scale: 0.8 } });
        }
      } else if (e.name === "street") {
        await bets(v);
        hold.board = seen;
        hold.bets = true;
        draw(v);
        await street(v, seen, v.board.length);
        free();
      } else if (e.name === "showdown" || e.name === "wonByFold") {
        await bets(v);
        homed = false;
        hold = { board: seen, hidden: new Set(), result: false, bets: true };
        draw(v);
        if (v.board.length > seen && e.name === "showdown") {
          // Everybody is all in: first the hands, then the cards that are still to come.
          await turnUp(v);
          for (const to of [3, 4, 5]) if (hold.board < to) { await street(v, hold.board, to); await pause(260); }
        } else if (e.name === "showdown") await turnUp(v);
        free();
        draw(v);
        react(v);
        sound("holdem-win", S.win);
        homing();
      } else if (e.name === "shown") {
        const hole = box.querySelector(`.he-spot[data-seat="${e.data.seat}"] .he-hole`);
        draw(v);
        sound("holdem-street", S.street(1));
        hole?.animate([{ transform: "translate(-50%,-50%) scaleX(.05)" }, { transform: "translate(-50%,-50%)" }], { duration: 300 });
      }
      draw(v);
    }
  }
  /** The hands still in the game, turned over one after another. */
  async function turnUp(v) {
    for (const [seat, cards] of Object.entries(v.result.shown)) {
      const hole = box.querySelector(`.he-spot[data-seat="${seat}"] .he-hole`);
      if (!hole) continue;
      const half = 150 * speed();
      sound("holdem-street", S.street(1));
      await hole.animate([{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-50%) scaleX(.05)" }], { duration: half }).finished.catch(() => {});
      set(hole, cards.map((c) => C(c)).join(""));
      await hole.animate([{ transform: "translate(-50%,-50%) scaleX(.05)" }, { transform: "translate(-50%,-50%)" }], { duration: half }).finished.catch(() => {});
      await pause(140);
    }
  }

  // ---------- the pot goes home ----------
  let home = 0, carry = null;
  /** Whoever won may drag the pot to their place; after a moment it goes by itself. */
  function homing() { clearTimeout(home); home = setTimeout(() => goHome(), 4200); }
  function goHome(now = false, from = null) {
    clearTimeout(home);
    if (homed) return;
    homed = true;
    const v = view;
    if (now || !v?.result) return;
    sound("holdem-chips", S.chips(8));
    for (const w of v.result.winners) fly(chips(w.amount), from ?? potAt(), beside(w.seat, -SIDE), 620).then(() => { if (!gone && view === v) draw(v); });
    draw(v);
    // The phone of who won lets them come in at its top.
    for (const w of v.result.winners) sling.toSeat(w.seat, { item: { k: "chips", n: w.amount }, from: beside(w.seat, -SIDE) }).catch(() => {});
  }

  // ---------- fingers on the board ----------
  const place = (e) => { const r = box.getBoundingClientRect(), k = r.width / 1920; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
  let lastTap = null;
  box.addEventListener("pointerdown", (e) => {
    if (carry || !view) return;
    const from = tray && e.target.closest(".he-coin");
    if (from) {
      // One chip in the finger, to be laid on the pile (a tap does it too).
      e.preventDefault();
      const n = Number(from.dataset.n), p = place(e);
      carry = { id: e.pointerId, what: "coin", n, seat: tray.seat, el: html(`<div class="he-fly">${n === p0(tray.seat).stack ? pile(n, 1, 6) : coin(n)}</div>`), from: p, at: p, moved: false, angle: info.seatPositions[tray.seat].rot };
      carry.el.style.setProperty("--c", "58px");
      try { box.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    const pot = e.target.closest(".he-pot.drag"), mine = e.target.closest(".he-stack.mine, .he-hole.mine");
    if (!pot && !mine) return;
    e.preventDefault();
    const seat = mine ? Number(mine.closest(".he-spot").dataset.seat) : null, what = pot ? "pot" : mine.classList.contains("he-stack") ? "chips" : "cards";
    const p = place(e), el = html(`<div class="he-fly">${what === "cards" ? slung(null) : chips(what === "pot" ? view.pot : Math.max(view.currentBet - (view.players.find((x) => x.seat === seat)?.bet ?? 0), view.smallBet))}</div>`);
    carry = { id: e.pointerId, what, seat, el, from: p, at: p, moved: false, angle: seat === null ? info.rotation : info.seatPositions[seat].rot };
    try { box.setPointerCapture(e.pointerId); } catch {}
  });
  const deals = (c) => { const s = spotAt(c.seat); return Math.hypot(c.at.x - s.x, c.at.y - s.y) > 170 && Math.hypot(c.at.x - CX, c.at.y - CY) < Math.hypot(s.x - CX, s.y - CY); };
  /** The nearest winner's place under the pot being carried. */
  const target = (c) => view.result?.winners.map((w) => w.seat).find((seat) => { const s = spotAt(seat); return Math.hypot(c.at.x - s.x, c.at.y - s.y) < 230; });
  box.addEventListener("pointermove", (e) => {
    if (!carry || e.pointerId !== carry.id) return;
    carry.at = place(e);
    if (!carry.moved && Math.hypot(carry.at.x - carry.from.x, carry.at.y - carry.from.y) < 14) return;
    if (!carry.moved) { carry.moved = true; box.appendChild(carry.el); clearTimeout(home); carry.hint = html(`<div class="he-hint"></div>`); box.appendChild(carry.hint); }
    const { x, y } = carry.at;
    carry.el.style.transform = `translate(${x - carry.el.offsetWidth / 2}px,${y - carry.el.offsetHeight / 2}px) rotate(${carry.angle}deg) scale(1.15)`;
    // Chips: the places they may go to light up and say what they do.
    let spot = null;
    if (carry.what === "chips" && view.toAct === carry.seat) { aimAt(carry.seat); spot = under(carry.at); aimAt(carry.seat, spot); }
    carry.hint.hidden = carry.what === "chips" && !spot;
    // Above the finger, which covers the place itself.
    carry.hint.textContent = carry.what === "chips" ? spot?.says ?? "" : carry.what === "coin" ? `+${carry.n}` : carry.what === "pot" ? (target(carry) !== undefined ? "Yours!" : "To whoever won it") : deals(carry) ? "Let go to fold" : "To the middle: fold";
    const a = (carry.angle * Math.PI) / 180;
    carry.hint.style.cssText = `left:${x + 90 * Math.sin(a)}px;top:${y - 90 * Math.cos(a)}px;rotate:${carry.angle}deg`;
  });
  const drop = (e) => {
    if (!carry || e.pointerId !== carry.id) return;
    const c = carry;
    carry = null;
    c.el.remove(); c.hint?.remove();
    if (c.what === "coin") {
      if (!tray || e.type !== "pointerup") return;
      // Put back where it was taken: no.
      if (c.moved && Math.hypot(c.at.x - c.from.x, c.at.y - c.from.y) < 60) return;
      sound("holdem-chips", S.chips(2));
      return add(c.n);
    }
    if (c.what === "pot") {
      if (c.moved && target(c) !== undefined && e.type === "pointerup") goHome(false, { ...c.at, angle: c.angle });
      else if (!homed) home = setTimeout(() => goHome(), 2500);
      return;
    }
    const spot = c.what === "chips" && c.moved && zones?.seat === c.seat && zones.at === view.log.length ? under(c.at) : null;
    if (c.what === "chips") aimAt(null);
    if (e.type !== "pointerup" || view.toAct !== c.seat) return;
    if (!c.moved) {
      // Two knocks on one's own cards: check.
      const now = e.timeStamp; // when the finger was there, however busy the board is
      if (c.what === "cards" && lastTap?.seat === c.seat && now - lastTap.t < 600) (lastTap = null), ctx.act(c.seat, "check", {});
      else lastTap = { seat: c.seat, t: now };
      if (c.what !== "chips") return;
      // A tap on one's own chips: with free bets it lays them out, for any size; with fixed ones it shows where they may go.
      if (view.free) { tray = tray ? null : { seat: c.seat, at: view.log.length, sum: 0 }; drawTray(); }
      else { aimAt(c.seat); zoned = setTimeout(() => aimAt(null), 2600); }
      return;
    }
    if (c.what === "chips") return void (spot && ctx.act(c.seat, spot.name, spot.payload));
    if (deals(c)) ctx.act(c.seat, "fold", {});
  };
  for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, drop);

  // ---------- the result's pause ----------
  const next = $(".he-next");
  const nextLabel = () => { const ms = remainingMs(info, "next"), what = view && view.hand >= view.hands ? "Finish" : "Next hand"; return ms === null ? what : `${what} · ${Math.ceil(ms / 1000)} s`; };
  next.addEventListener("click", async () => {
    if (next.disabled) return;
    next.disabled = true; // until the next view: one tap is one skip
    if (!(await goOn()).ok) next.disabled = false;
  });
  /** On to the next hand: the pause's timer, or if it waits for a word, that word. */
  const goOn = async () => (remainingMs(info, "next") !== null && ctx.skipTimer ? ctx.skipTimer("next") : view?.held && voice() !== undefined ? ctx.act(voice(), "next", {}) : { ok: false });
  /** Somebody this board may speak for. */
  const voice = () => info?.controlSeats?.find((x) => p0(x));

  // ---------- a closer look at the hands ----------
  let looking = false, turn = 0;
  $(".he-pause").addEventListener("click", () => { looking = true; turn = info.rotation; if (!view.held && voice() !== undefined) ctx.act(voice(), "pause", {}); drawLook(view); });
  function drawLook(v) {
    const el = $(".he-look");
    if (v.phase !== "handOver" || v.over) looking = false;
    el.hidden = !looking;
    if (!looking) return;
    const wins = new Map(v.result.winners.map((w) => [w.seat, w])), n = v.showing.length;
    el.style.transform = `translate(-50%,-50%) rotate(${turn}deg)`;
    el.classList.toggle("many", n > 4);
    // The player's two cards, and all of their cards in a row: the five that make the hand, then the others.
    const row = (h) => { const { five, rest } = lineUp([...h.cards, ...v.board]), own = (c) => (h.cards.includes(c) ? "own" : ""); return five.map((c) => C(c, own(c))).join("") + rest.map((c) => C(c, `${own(c)}${five.length ? " dim" : ""}`)).join(""); };
    const hand = (h) => {
      const w = wins.get(h.seat), says = h.says ? h.says[0].toUpperCase() + h.says.slice(1) : "";
      return `<section class="${w ? "won" : h.folded ? "folded" : ""}" style="--seat:${playerColor(info, h.seat)}"><div class="he-two">${h.cards.map((c) => C(c)).join("")}</div><div class="he-tell"><b>${esc(short(h.seat))}</b><span>${esc(says)}</span>${w ? `<em>wins ${w.amount}</em>` : h.folded ? "<em>folded</em>" : ""}</div><div class="he-five">${v.board.length ? row(h) : ""}</div></section>`;
    };
    set(el, `<header><h2>${esc(v.result.byFold ? "Everybody else folded" : "The hands")}</h2><button type="button" data-look="turn" aria-label="Turn to the other side">⟲ Turn</button><button type="button" data-look="close">Close</button><button type="button" class="primary" data-look="next">${v.hand >= v.hands ? "Finish" : "Next hand"}</button></header>
      <div class="he-hands">${v.showing.map(hand).join("")}</div>${n ? "" : "<p>Nobody has shown any cards.</p>"}`);
  }
  $(".he-look").addEventListener("click", (e) => {
    const b = e.target.closest("[data-look]");
    if (!b) return;
    if (b.dataset.look === "turn") turn += 180;
    else { looking = false; if (b.dataset.look === "next") goOn(); }
    drawLook(view);
  });
  function drawNext(v) {
    // The table's board, and remote boards with board control (D-136); not before the result is on the table.
    const over = v.phase === "handOver" && hold.result && !v.over && info.boardControl !== false;
    const can = over && ((!!ctx.skipTimer && remainingMs(info, "next") !== null) || (v.held && voice() !== undefined));
    $(".he-pause").hidden = !over || voice() === undefined || !v.showing.length;
    drawLook(v);
    if (can && next.hidden) next.disabled = false;
    next.hidden = !can;
    if (can) next.textContent = nextLabel();
  }
  const tick = setInterval(() => {
    if (!view || !info) return;
    if (!next.hidden) next.textContent = nextLabel();
    if (sign) tellSign();
    const ms = view.phase === "betting" ? remainingMs(info, "turn") : null, all = view.turnSeconds * 1000;
    for (const el of box.querySelectorAll(".he-face")) el.style.setProperty("--left", ms !== null && all && Number(el.dataset.seat) === view.toAct ? Math.max(0, ms / all).toFixed(3) : 1);
  }, 250);

  let queue = Promise.resolve(), waiting = 0;
  return {
    update(v, events, i) {
      const first = view === null;
      info = i;
      sling.info(i);
      train.update();
      $(".he-table, .he-car") && box.classList.toggle("blinds", !!i.prefs?.blinds);
      $(".he-dawn").style.opacity = v.journey.legs > 1 && v.journey.leg === v.journey.legs - 1 ? 1 : 0;
      for (const e of events) if (e.name === "peek") peek(e.data.seat);
      const todo = events.filter((e) => e.name !== "peek");
      if (first && !todo.length && v.hand === 1 && v.phase === "betting" && !v.log.length && !v.board.length) todo.push({ name: "handStarted", data: { hand: 1 } }, ...(v.sign ? [] : [{ name: "dealt" }]));
      // A board that comes in while a sign is up shows it, too.
      else if (first && v.sign) todo.push({ name: "handStarted", data: { hand: v.hand } });
      if (first) show(sceneAt(v.journey.leg, v.journey.legs));
      if (!todo.length && !waiting) { view = v; return draw(v); }
      if (!todo.length) { queue = queue.then(() => { view = v; draw(v); }); return; }
      waiting++;
      queue = queue.then(async () => {
        view = v;
        // A board that fell behind catches up.
        if (waiting > 4 || document.hidden) { free(); homed = v.phase !== "handOver" || waiting > 1; if (v.sign) raiseSign(v); else dropSign(), leave(v); draw(v); if (!homed) homing(); }
        else await step(v, todo);
      }).catch((e) => { console.error(e); free(); draw(v); }).finally(() => { waiting--; });
    },
    whenIdle: () => queue,
    gesture(seat, data) { sling.gesture(seat, data); },
    settings({ info: i, setPrefs, remember }) {
      const seat = i.controlSeats?.find((x) => view?.players.some((p) => p.seat === x));
      // Rules that may change during the game: they count at once, and the next game begins with them.
      const rule = (key, label, max) => (seat === undefined || !view || view.over ? [] : [{ type: "number", setting: key, label, value: view[key], min: 0, max, onChange: async (n) => { if ((await ctx.act(seat, "rule", { [key]: n })).ok) remember?.({ [key]: n }); } }]);
      return [
        ...rule("turnSeconds", "Automatic fold after seconds (0 = wait)", 120),
        ...rule("showdownSeconds", "Next hand after seconds (0 = wait)", 60),
        ...(seat === undefined || !view || view.over ? [] : [
          { type: "choice", label: "Sign with the bets stays", value: String(view.signSeconds), options: STAYS, onChange: async (n) => { if ((await ctx.act(seat, "rule", { signSeconds: Number(n) })).ok) remember?.({ signSeconds: n }); } },
          { type: "toggle", label: "Show folded hands after a round", value: view.showFolded, onChange: async (on) => { if ((await ctx.act(seat, "rule", { showFolded: on })).ok) remember?.({ showFolded: on }); } },
        ]),
        { type: "choice", label: "Cards", value: CARDS.design(i.prefs?.cards), options: CARDS.options(), onChange: (cards) => setPrefs({ cards }) },
        { type: "choice", label: "Card backs", value: CARDS.back(i.prefs?.back), options: CARDS.backOptions(), onChange: (b) => setPrefs({ back: b }) },
        { type: "choice", label: "Pace", value: i.prefs?.pace ?? "normal", options: [{ value: "slow", label: "Slow" }, { value: "normal", label: "Normal" }, { value: "quick", label: "Quick" }], onChange: (pace) => setPrefs({ pace }) },
        { type: "choice", label: "Train sound", value: trainLevel(i.prefs), options: TRAIN.map(([value, label]) => ({ value, label })), onChange: (train) => setPrefs({ train }) },
        { type: "toggle", label: "Characters move now and then", value: !!i.prefs?.gestures, hint: "By chance: it never says anything about their cards.", onChange: (gestures) => setPrefs({ gestures }) },
        { type: "toggle", label: "Close the window blinds", value: !!i.prefs?.blinds, onChange: (blinds) => setPrefs({ blinds }) },
      ];
    },
    destroy() { gone = true; clearInterval(tick); clearInterval(habits); clearTimeout(home); train.stop(); sling.destroy(); },
  };

  /** Somebody looks at their cards: the corners come up for a moment. */
  function peek(seat) {
    const hole = box.querySelector(`.he-spot[data-seat="${seat}"] .he-hole`);
    if (!hole) return;
    hole.classList.add("peek");
    setTimeout(() => hole.classList.remove("peek"), 700);
  }
}
