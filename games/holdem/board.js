// Hold'em's board (D-468): a card table in the saloon car of a night train. The cards are large, everything else keeps out
// of their way. What happened is shown one step after another (a queue, whenIdle), and the state is always drawn from the
// view at the end of a step. The travellers' little habits come by chance: they never say anything about their cards.
import { esc, html, playerColor, playSound, remainingMs, ROT, seatPlates, useStyles } from "/shared/board-kit.js";
import { slingBoard } from "/shared/sling.js";
import { CARDS } from "/games/holdem/assets/cards.js";
import { CAST, coin, COINS, DISMAY, heap, JOY, nth, pile, portrait } from "/games/holdem/assets/table.js";
import { announcement, headline, pictured } from "/games/holdem/assets/finale.js";
import { betsNow, betsNext, placeAt, sceneAt, upIn } from "/games/holdem/assets/journey.js";
import { lineUp } from "/games/holdem/assets/odds.js";
import { loadSounds, sounds as S, TRAIN, trainLevel, trainSound } from "/games/holdem/assets/sounds.js";

// The styles of the version this file belongs to (D-470): never an older one that a browser still has.
const VERSION = new URL(import.meta.url).search;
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
  for (const f of ["/shared/cards.css", "/games/holdem/assets/table.css", "/games/holdem/board.css"]) useStyles(f + (f.startsWith("/games/") ? VERSION : ""));
  for (const old of document.querySelectorAll('link[data-kit^="/games/holdem/"]')) if (!old.dataset.kit.endsWith(VERSION)) old.remove();
  const url = ctx.assetUrl ?? ((p) => `/games/holdem/assets/${p}`);
  const box = html(`<div class="he-table">
    <div class="he-view north"><div class="he-scene a"></div><div class="he-scene b"></div><div class="he-poles"></div></div>
    <div class="he-view south"><div class="he-scene a"></div><div class="he-scene b"></div><div class="he-poles"></div></div>
    <div class="he-car"></div><div class="he-felt"><div class="he-lamp"></div><div class="he-dawn"></div><div class="he-glows"></div></div>
    <div class="he-spots"></div><div class="he-dealer" hidden>D</div>
    <div class="he-center"><div class="he-after far" hidden><div class="he-verdict far"></div><button type="button" class="he-pause" hidden>Closer look</button><button type="button" class="primary he-next" hidden></button></div><div class="he-says far"></div><div class="he-street"></div><div class="he-muck"></div><div class="he-heap" hidden></div><div class="he-board"></div>
      <div class="he-below"><div class="he-pot"></div><div class="he-msg"></div><button type="button" class="he-pause" hidden>Closer look</button><button type="button" class="primary he-next" hidden></button></div></div>
    <div class="he-faces"></div><div class="he-zones" hidden></div><div class="he-tray" hidden></div><div class="he-look" hidden></div><div class="he-final" hidden></div>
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
  /** The middle of what a player owns: a heap on the left of their cards, clear of the dealer's button and the table's edge. */
  const own = (seat) => beside(seat, -177, -20);
  const turned = (x, y) => { const a = ((info?.rotation ?? 0) * Math.PI) / 180; return { x: CX + x * Math.cos(a) - y * Math.sin(a), y: CY + x * Math.sin(a) + y * Math.cos(a), angle: info?.rotation ?? 0 }; };
  /**
   * A remote player at a short side sees the whole table turned by a quarter (the platform turns it): then the shared
   * cards lie one below the other as they see them, a little smaller, and the pot and the words between those and them.
   */
  const quarter = () => Math.abs(info?.rotation ?? 0) === 90;
  const SMALL = 0.85;
  /** The board speaks to the side it faces, unless the table wants its words for both long sides; then the middle lies a little higher. */
  const one = () => !info?.prefs?.bothSides;
  const up = () => (one() && !quarter() ? -35 : 0);
  /** Where the pot's chips lie, wherever the words beside them put them. */
  const potAt = () => {
    if (view?.phase === "handOver" && gathered) return muckAt();
    const at = quarter() ? turned(-60, 470) : turned(-250, 146 + up()), pile = box.querySelector(".he-pot .he-pile .he-column") && box.querySelector(".he-pot .he-pile");
    if (!pile) return at;
    const r = pile.getBoundingClientRect(), all = box.getBoundingClientRect(), k = all.width / 1920;
    return r.width ? { x: (r.left + r.width / 2 - all.left) / k, y: (r.top + r.height / 2 - all.top) / k, angle: at.angle } : at;
  };
  const cardAt = (k) => (quarter() ? { ...turned(0, -492 + k * 202), scale: SMALL } : turned((k - 2) * 174 + EVEN, up()));
  /** Folded cards lie face down beside the shared ones. */
  const muckAt = () => (quarter() ? { ...turned(-138.5, -431.5), scale: 115 / 160 } : { ...turned(-448, up()), scale: 1 });
  /** How the k-th folded hand lies there: a little askew, and exactly there it stays. The second card lies on the first. */
  const askew = (k) => ({ turn: [-3, 4, -7, 2, 6, -5, 1][k % 7], x: (k % 3) * 3 - 3, y: (k % 2) * 4 - 2 });
  const PAIR = { turn: 5, x: 5, y: 2 };
  const step2 = (p, d) => { const a = (p.angle * Math.PI) / 180, k = p.scale ?? 1; return { x: p.x + k * (d.x * Math.cos(a) - d.y * Math.sin(a)), y: p.y + k * (d.x * Math.sin(a) + d.y * Math.cos(a)), angle: p.angle + d.turn, scale: k }; };
  const pairAt = (k) => step2(muckAt(), askew(k));
  const DECK = () => (quarter() ? turned(0, 440) : turned(620, up()));

  // ---------- things in flight ----------
  const speed = () => ({ slow: 1.5, quick: 0.6 })[info?.prefs?.pace] ?? 1;
  const sling = slingBoard(root, { size: { w: 112, h: 157 }, speed, spread: 180, render: (item) => slung(item) });
  /** What a phone pushes over: chips, or cards seen from behind. Only known things are drawn. */
  function slung(item) {
    if (item?.k === "chips") return `<div class="he-slung">${pile(Number(item.n) || 0, 2, 6)}</div>`;
    // As large as at the player's place, and lying on each other as they will on the pile.
    return `<div class="he-slung"><div style="scale:${106 / 160}">${PAIRED()}</div></div>`;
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
  /** The seats that folded this hand, one after another. */
  const foldedIn = (v) => v.log.filter((l) => l.action === "fold").map((l) => l.seat);
  const PAIRED = () => `<div class="he-pair">${back()}${back()}</div>`;
  /** What was let go on this board, and what a phone pushes over just now: the move goes on from there. */
  let dropped = null;
  const slinging = new Map();
  /** The table follows two cards pushed over from a phone when it is too early for that: nothing to pay, one may check. */
  let stop = null;
  function follow(seat, data) {
    const no = data && !data.end && data.id === "cards" && view?.phase === "betting" && view.toAct === seat && !view.may?.fold && spotAt(seat);
    clearTimeout(stop?.timer);
    if (!no) { stop?.el.remove(); stop = null; return; }
    if (!stop) {
      const at = beside(seat, 0, 0);
      stop = { el: html(`<div class="he-hint" style="left:${at.x}px;top:${at.y}px;rotate:${at.angle}deg">Nothing to pay: you can check</div>`) };
      box.appendChild(stop.el);
    }
    stop.timer = setTimeout(() => follow(seat, null), 1500);
  }
  /** Nothing a phone pushed over stays lying at the table's edge: with no word from it for a while, it goes back. */
  const settling = new Map();
  function settle(seat, done) { clearTimeout(settling.get(seat)); if (!done) settling.set(seat, setTimeout(() => { slinging.delete(seat); follow(seat, null); sling.gesture(seat, { end: true }); }, 6000)); }
  /** What a phone pushed over for this move, once; it waits at the edge until the board is there (settle: not for ever). */
  const comes = (seat, id) => { const g = slinging.get(seat); if (g?.id !== id) return null; slinging.delete(seat); return g; };
  const from = (seat, what) => { const d = dropped; dropped = null; d?.el.remove(); return d?.seat === seat && d.what === what && performance.now() - d.t < 4000 ? d : null; };
  /** One's cards (drawn 160 wide) are as large as on their place there, as the big ones on the pile, and in between on the way. */
  const cardsAt = (seat, at) => {
    const pile = muckAt(), s = spotAt(seat), end = pile.scale, start = 106 / 160, way = Math.hypot(pile.x - s.x, pile.y - s.y);
    return start + (end - start) * Math.max(0, Math.min(1, 1 - Math.hypot(pile.x - at.x, pile.y - at.y) / way));
  };
  const sound = (name, make) => playSound(info, name, make);

  // ---------- drawing the view ----------
  const nameOf = (seat) => view?.players.find((p) => p.seat === seat)?.name ?? "?";
  const p0 = (seat) => view.players.find((p) => p.seat === seat);
  const short = (seat) => nameOf(seat).replace(/ \(AI\)$/, "");
  /** What the state's drawing leaves out for now: things still on their way, or not turned yet. */
  let hold = { board: 5, hidden: new Set(), half: new Set(), up: false, result: true };
  /**
   * The chips on the table while steps are shown: what lies before each player (seat → points) and in the pot. The view is
   * already further: when a call ends a round, its bets are in the pot there. null: as the view says.
   */
  let table = null;
  const tableOf = (v) => { const bets = new Map(v.phase === "betting" ? v.players.filter((p) => p.bet).map((p) => [p.seat, p.bet]) : []); return { bets, pot: v.pot - [...bets.values()].reduce((a, b) => a + b, 0) }; };
  const free = () => { hold = { board: 5, hidden: new Set(), half: new Set(), up: false, result: true }; table = null; };
  let gathered = false; // the pot has left the line of words: it lies where the folded cards were, for whoever won it
  let showing = false; // a step is on its way: nobody acts on the board before it is seen
  let homed = true; // the pot has gone to who won it ("going": it is on its way)

  function draw(v) {
    if (gone || !info) return;
    const chipsNow = table ?? tableOf(v);
    // Points won lie in the pot until it has gone home.
    const has = (p) => (v.phase === "handOver" && homed !== true ? p.stack - (v.result?.winners.find((w) => w.seat === p.seat)?.amount ?? 0) : p.stack);
    const over = v.phase === "handOver" && !!v.result && hold.result, winners = new Map((over ? v.result.winners : []).map((w) => [w.seat, w]));
    const lit = new Set(over && !v.result.byFold ? v.result.winners.flatMap((w) => w.best ?? []) : []);
    const mark = (c) => (!lit.size ? "" : lit.has(c) ? "win" : "dim");
    // What everybody begins with, more or less: all points at the table, shared out evenly.
    const usual = (v.players.reduce((n, p) => n + p.stack, v.phase === "betting" ? v.pot : 0) || 1) / v.players.length;
    box.classList.toggle("ended", v.over);
    const center = $(".he-center");
    center.style.transform = `translate(-50%,-50%) rotate(${info.rotation}deg) translateY(${up()}px)`;
    box.classList.toggle("quarter", quarter());
    box.classList.toggle("one", one());
    box.classList.toggle("facing-north", info.rotation === 180);
    for (const el of box.querySelectorAll(".he-count")) {
      el.hidden = v.over || !v.hand;
      el.style.rotate = quarter() ? `${info.rotation}deg` : "";
      const j = v.journey, legHands = Math.round(v.hands / j.legs), up = upIn(v), there = up ? `, at ${placeAt(j.leg + 1, j.legs)}` : "";
      el.innerHTML = `<div class="he-count-k">${over ? "result" : esc(v.street === "preflop" ? "before the flop" : v.street)}</div><div class="he-count-v">Hand ${v.hand}<span> of ${v.hands} · </span>${over ? `Pot ${v.pot}` : `Bet ${v.smallBet}`}</div>
        <div class="he-count-r">${up ? `${up}${esc(there)}` : v.hand === v.hands ? "The last hand" : "The same bet to the end"}</div>
        ${j.legs > 1 ? `<div class="he-line">${Array.from({ length: j.legs }, (_, i) => `<b class="${i <= j.leg ? "done" : ""}"></b><i class="${i < j.leg ? "done" : i === j.leg ? "now" : ""}" style="--at:${Math.round((100 * (legHands - j.left)) / legHands)}%"></i>`).join("")}<b></b></div>` : ""}`;
    }
    // In the order they were folded, so that no hand moves when another one comes.
    const folded = v.phase === "betting" || !hold.result || !Object.keys(v.rest).length ? foldedIn(v).filter((x) => !hold.hidden.has(x) && !v.result?.shown?.[x]) : [];
    set($(".he-muck"), folded.map((x) => { const d = askew(foldedIn(v).indexOf(x)), u = 160 / (quarter() ? 115 : 160); return `<div style="rotate:${d.turn}deg;translate:${d.x / u}px ${d.y / u}px">${back()}${back()}</div>`; }).join(""));
    set($(".he-board"), Array.from({ length: 5 }, (_, k) => (k < hold.board && v.board[k] ? C(v.board[k], mark(v.board[k])) : C(null))).join(""));
    // What is in the pot, without the bets that still lie before the players; nothing of it stands between the words about who won.
    const inPot = `In the pot: <b>${chipsNow.pot}</b>`, quiet = over || (v.phase === "handOver" && gathered);
    set($(".he-pot"), quiet ? "" : `${pile(chipsNow.pot, 3, 6)}<span>${inPot}</span>`);
    const pot = $(".he-heap");
    pot.hidden = v.phase !== "handOver" || !gathered || homed;
    set(pot, pot.hidden ? "" : heap(v.pot, usual));

    // Who won, with what, and why: said to both long sides of the table.
    const wins = over ? v.result.winners : [], alike = wins.length > 1 && wins.every((w) => w.equal), names = wins.map((w) => `<b style="color:${playerColor(info, w.seat)}">${esc(short(w.seat))}</b>`);
    // Two hands of the same name need not be equal: then each names the card that makes the difference (D-478).
    // What nobody matched went back: said where there is room for it, so that nobody wonders about the points.
    const returned = over && !v.result.byFold && v.result.back ? `${v.result.back.amount} back to ${esc(short(v.result.back.seat))}: nobody matched them` : "", and = (why) => [esc(why ?? ""), returned].filter(Boolean).join(" · ");
    const verdict = alike ? `<div class="he-won"><h3>${names.slice(0, -1).join(", ")} and ${names.at(-1)} share ${wins.reduce((n, w) => n + w.amount, 0)} <span>with ${esc(wins[0].says)}</span></h3><p>${and("their hands are equal")}</p></div>` : wins.slice(0, 2).map((w) => `<div class="he-won" style="--seat:${playerColor(info, w.seat)}"><h3><b>${esc(short(w.seat))}</b> wins ${w.side ? "the side pot of " : ""}${w.amount}${w.says ? ` <span>with ${esc(w.says)}${w.beside ? ` and ${esc(w.beside)}` : ""}</span>` : ""}</h3>${wins.length === 1 && and(w.why) ? `<p>${and(w.why)}</p>` : ""}</div>`).join("");
    $(".he-after.far").hidden = !over;
    center.classList.toggle("two", wins.length > 1 && !alike);
    center.classList.toggle("long", alike);
    set($(".he-verdict.far"), verdict);
    const msg = $(".he-below .he-msg");
    msg.classList.toggle("result", over);
    // Whose turn it is, and what it costs: in the middle, to both long sides as well.
    const turn = v.toAct !== null && v.phase === "betting" ? `<b style="color:${playerColor(info, v.toAct)}">${esc(short(v.toAct))}</b> to act · ${v.may?.call ? `${v.may.call} to stay in` : "may check"}${v.may?.raise ? `, ${v.may.raise} to ${v.may.raiseKind}` : ""}` : "";
    set(msg, over ? `<div class="he-verdict">${verdict}</div>` : turn);
    $(".he-below").classList.toggle("he-end", over);
    const there = $(".he-says.far");
    there.hidden = over;
    set(there, `<div class="he-msg">${turn}</div>${quiet ? "" : `<div class="he-potsays">${inPot}</div>`}`);

    const spots = $(".he-spots"), mayAct = (seat) => !showing && v.phase === "betting" && v.toAct === seat && info.controlSeats?.includes(seat) && !!ctx.act;
    for (const p of v.players) {
      const at = spotAt(p.seat);
      if (!at) continue;
      let el = spots.querySelector(`[data-seat="${p.seat}"]`);
      if (!el) spots.appendChild((el = html(`<div class="he-spot" data-seat="${p.seat}"><div class="he-stack"></div><div class="he-hole"></div><div class="he-bet"></div><div class="he-act" hidden></div><div class="he-knock" hidden><span>Knock twice</span><span>to check</span></div></div>`)));
      el.style.cssText = `left:${at.x}px;top:${at.y}px;transform:rotate(${at.rot}deg)`;
      const open = hold.result || hold.up ? v.result?.shown?.[p.seat] : null, rest = hold.result && !open ? v.rest[p.seat] : null, shown = open ?? rest, hole = el.querySelector(".he-hole"), mine = mayAct(p.seat);
      const cards = !p.dealt || hold.hidden.has(p.seat) || (p.folded && !shown) ? "" : shown ? shown.map((c) => C(c, winners.has(p.seat) ? mark(c) : lit.size || p.folded ? "dim" : "")).join("") : back() + back();
      // One card is dealt, the other one still on its way.
      const one = p.dealt && hold.half.has(p.seat) ? `${back()}<div class="he-gap"></div>` : "";
      set(hole, one || cards);
      hole.classList.toggle("mine", mine);
      const stack = el.querySelector(".he-stack");
      set(stack, heap(has(p), usual));
      stack.classList.toggle("mine", mine);
      const lies = chipsNow.bets.get(p.seat), blind = lies && v.blinds?.[p.seat];
      set(el.querySelector(".he-bet"), lies ? `${blind ? `<small>${blind}<br>blind</small>` : ""}${pile(lies, 2, 5)}<span>${lies}</span>` : "");
      const act = el.querySelector(".he-act"), last = v.lastAction?.seat === p.seat && v.phase === "betting" ? v.lastAction.action : "";
      act.hidden = (!last || mine) && !p.allIn; // not on the cards of who moves now
      act.textContent = p.allIn && !v.result ? "all in" : { call: "calls", check: "checks", bet: "bets", raise: "raises", fold: "folded" }[last] ?? last;
      if (v.result) { act.hidden = !p.folded || !hold.result; act.textContent = "folded"; }
      // Over cards that lie open it stands at their near edge; where no cards are left it belongs to the player beside it.
      act.classList.toggle("after", !!v.result && !!shown);
      act.classList.toggle("alone", !shown && p.folded);
      el.querySelector(".he-knock").hidden = !(mine && v.may?.check);
    }
    const d = $(".he-dealer"), dp = beside(v.dealer, -SIDE, 62);
    d.hidden = !dp || v.over;
    if (dp) (d.style.left = `${dp.x}px`), (d.style.top = `${dp.y}px`), (d.style.rotate = `${dp.angle}deg`);

    const even = v.players.every((p) => p.place === 1) || (v.phase === "handOver" && homed !== true); // nobody leads yet, or the pot is still on its way
    seatPlates(root, info, (seat) => {
      const p = v.players.find((x) => x.seat === seat);
      if (!p) return "";
      const status = p.out && (v.phase !== "handOver" || over) ? "out" : v.phase === "betting" && p.allIn ? "all in" : v.phase === "betting" && p.folded ? "folded" : "";
      return `${has(p)} points${status ? "" : even ? "" : ` · <b class="he-place${p.place === 1 ? " first" : ""}">${nth(p.place)}</b>`}${status ? ` · ${status}` : ""}${(v.over ? p.place === 1 : winners.has(seat)) ? `<span class="he-badge">Winner</span>` : ""}`;
    }, { active: v.phase === "betting" ? v.toAct : null });
    drawFaces(v);
    // The picture and the chips of who has to act glow in the same beat.
    for (const el of box.querySelectorAll(".he-face.active, .he-stack.mine .he-pile")) for (const x of el.getAnimations()) if (x.animationName) x.startTime = 0;
    drawNext(v);
    if (over) fitWords();
    if (tray && (v.toAct !== tray.seat || v.phase !== "betting" || v.log.length !== tray.at)) tray = null;
    drawTray();
    if (zones && !carry && (v.toAct !== zones.seat || v.phase !== "betting" || v.log.length !== zones.at)) aimAt(null);
  }

  /** Who won stands in one line, however long the names and the hands are: a little smaller then. */
  function fitWords() {
    for (const row of [$(".he-below"), $(".he-after.far")]) {
      const says = row.querySelector(".he-verdict"), lines = says ? [...says.querySelectorAll("h3, p")] : [];
      for (const x of lines) x.style.fontSize = "";
      if (!lines.length || quarter()) continue;
      // The page may be so new that its styles are still on their way: measured then, the words would become tiny.
      if (getComputedStyle(says).whiteSpace !== "nowrap") { if (!gone) setTimeout(fitWords, 120); return; }
      const room = 1190 - [...row.querySelectorAll("button")].reduce((n, b) => n + (b.offsetWidth ? b.offsetWidth + 22 : 0), 0), k = room / says.scrollWidth;
      if (k < 1) for (const x of lines) x.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(x).fontSize) * k * 10) / 10}px`;
    }
  }

  // ---------- betting with chips on the board, and folding ----------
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
   * Where one's chips may go while they are in the finger: beside the cards, where one's bet lies, to call (or check); into
   * the middle, all of what the brass line holds, to bet or raise. With free bets the middle has a few sizes side by side (any other: a tap
   * on the chips). Each place: { box: { left, top, width, height } on the board, … what it does and says }.
   * One's cards go into the middle to fold; the folded ones' pile glows.
   */
  function spotsFor(seat, cards) {
    if (cards) return view.may?.fold ? [{ box: { left: RING.left, top: RING.top, width: RING.right - RING.left, height: RING.bottom - RING.top }, light: around(muckAt(), 420, 460), at: muckAt(), name: "fold", payload: {}, says: "Fold" }] : [];
    const m = view.may, me = p0(seat), out = [], across = beside(seat, 1).x !== beside(seat, 0).x && Math.abs(beside(seat, 1).x - beside(seat, 0).x) > 0.5;
    if (!m) return out;
    if (m.call) out.push({ box: around(beside(seat, SIDE + 8, 0), across ? 210 : 176, across ? 176 : 210), call: true, name: "call", payload: {}, says: m.call >= me.stack ? `All in ${m.call}` : `Call ${m.call}` });
    else if (m.check) out.push({ box: around(beside(seat, SIDE + 8, 0), across ? 210 : 176, across ? 176 : 210), call: true, name: "check", payload: {}, says: "Check" });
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
  const around = (p, width, height) => ({ left: p.x - width / 2, top: p.y - height / 2, width, height });
  /** The place under the finger. One's cards may be let go anywhere on the way there, too. */
  const under = (at, c) => zones.spots.find(({ box: b }) => at.x >= b.left && at.x < b.left + b.width && at.y >= b.top && at.y < b.top + b.height) ?? (c?.what === "cards" && deals(c) ? zones.spots[0] ?? null : null);
  /** What may be done while something is in the finger: a soft light on the felt, under everything, and a small plate with words. */
  let zones = null, zoned = 0;
  function aimAt(seat, on = null, cards = false) {
    const el = $(".he-zones"), lights = $(".he-glows");
    clearTimeout(zoned);
    if (seat === null) { zones = null; el.hidden = lights.hidden = true; return; }
    if (zones?.seat !== seat || zones.at !== view.log.length || zones.cards !== cards) zones = { seat, cards, at: view.log.length, spots: spotsFor(seat, cards) };
    el.hidden = lights.hidden = false;
    const { rot } = spotAt(seat), many = zones.spots.length > 2;
    set(lights, zones.spots.map(({ box, light: l = box }) => `<i style="left:${l.left - FELT.left}px;top:${l.top - FELT.top}px;width:${l.width}px;height:${l.height}px"></i>`).join(""));
    set(el, zones.spots.map((z) => { const at = z.at ?? { x: z.box.left + z.box.width / 2 + (many && rot % 180 && !z.call ? (zones.spots.indexOf(z) % 2 ? 30 : -30) : 0), y: z.box.top + z.box.height / 2 }; return `<div class="he-zone" style="left:${at.x}px;top:${at.y}px;transform:translate(-50%,-50%) rotate(${rot}deg)">${many && rot % 180 && !z.call ? z.says.replace(/^(Raise to|Bet) /, "") : z.says}</div>`; }).join(""));
    zones.spots.forEach((z, k) => { for (const layer of [el, lights]) layer.children[k].classList.toggle("on", z === on); });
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
  const poses = new Map(); // seat → the pose
  const moving = new Set(); // who folds just now: their picture goes dark when they have moved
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
      el.classList.toggle("folded", v.phase === "betting" && (p.folded || !p.dealt) && !moving.has(p.seat));
      el.classList.toggle("out", p.out && v.phase === "handOver" && hold.result && !v.over);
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
    const to = (seat, n) => { if (gone || view !== v && (view.hand !== v.hand || view.phase !== "handOver")) return; n ? poses.set(seat, n) : poses.delete(seat); pose(seat); };
    // Everybody still in the hand, one shortly after the other: a move, as after a tap on them, then joy or dismay until the next hand.
    v.players.filter((p) => p.dealt && !p.folded).forEach((p, k) => {
      const last = v.result.winners.some((w) => w.seat === p.seat) ? JOY : DISMAY, t = k * 260;
      setTimeout(() => to(p.seat, 1 + Math.floor(Math.random() * 3)), t);
      setTimeout(() => to(p.seat, 0), t + 1100);
      setTimeout(() => to(p.seat, last), t + 1400);
    });
  }
  /** Who folds makes a move, and only then the picture goes dark. By chance, too: it says nothing about the cards. */
  function parting(seat) {
    if (!info.prefs?.gestures || !(p0(seat)?.face in CAST)) return;
    moving.add(seat);
    gesture(seat);
    setTimeout(() => { moving.delete(seat); if (!gone && view) drawFaces(view); }, 1300);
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
    el.addEventListener("click", () => { if (view.sign) goOn(); });
  }
  async function dropSign() {
    const el = sign;
    if (!el) return;
    sign = null;
    await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished.catch(() => {});
    el.remove();
  }
  /** How it goes away: a tap here, or everybody on their phones. */
  function tellSign() {
    const ms = view?.sign ? remainingMs(info, "sign") : null;
    for (const el of sign?.querySelectorAll(".tap") ?? []) el.textContent = `${!view?.sign ? "" : voice() === undefined ? "Continue on a phone" : mineIsReady() ? "Waiting for the others" : "Tap to continue"}${view?.sign ? told() : ""}${ms === null ? "" : ` · ${Math.ceil(ms / 1000)} s`}`;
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
    // From the dealer's left around the table, the dealer last; every card stays where it lands.
    const at = v.players.findIndex((p) => p.seat === v.dealer) + 1, seats = [...v.players.slice(at), ...v.players.slice(0, at)].filter((p) => p.dealt).map((p) => p.seat);
    sound("holdem-deal", S.deal(seats.length * 2));
    const all = [];
    for (let round = 0; round < 2; round++) seats.forEach((seat, i) => {
      all.push(fly(BACK(), deck, beside(seat, round ? 56 : -56), 330, { delay: (round * seats.length + i) * 75 }).then(() => {
        if (round) hold.hidden.delete(seat), hold.half.delete(seat);
        else hold.half.add(seat);
        draw(v);
      }));
    });
    await Promise.all(all);
    heap.remove();
  }
  async function bets(v) {
    // What lies before the players goes to the middle, all of it together; only then the pot has it.
    const lay = [...table.bets];
    if (!lay.length) return;
    draw(v);
    await pause(450); // the last bet is seen where it lies
    const to = { ...potAt(), scale: 0.8 };
    table.bets = new Map();
    draw(v);
    sound("holdem-chips", S.chips(3));
    await Promise.all(lay.map(([seat, n]) => fly(chips(n), { ...beside(seat, SIDE), scale: 0.8 }, to, 520)));
    table.pot += lay.reduce((n, [, x]) => n + x, 0);
    draw(v);
    await pause(200);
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
  async function step(v, events, was) {
    showing = true;
    table ??= tableOf(was ?? v);
    try { await steps(v, events); } finally { showing = false; if (!v.sign) table = null; }
    draw(v);
  }
  async function steps(v, events) {
    const seen = $(".he-board").querySelectorAll(".gtc:not(.empty)").length;
    // The view is already at the end of all this: nothing of it is drawn before its step.
    const ends = events.some((e) => e.name === "showdown" || e.name === "wonByFold");
    if (ends || events.some((e) => e.name === "street")) hold = { ...hold, board: seen, result: !ends };
    if (ends) homed = gathered = false;
    for (const e of events) {
      if (gone) return;
      table ??= tableOf(v);
      if (e.name === "handStarted") {
        goHome(true);
        poses.clear();
        hold = { board: 0, hidden: new Set(v.players.map((p) => p.seat)), half: new Set(), up: false, result: false };
        table = { bets: new Map(), pot: 0 };
        gathered = false;
        moving.clear();
        draw(v);
        if (e.data.station) await arrive();
        else show(sceneAt(v.journey.leg, v.journey.legs));
        if (v.sign || e.data.station) raiseSign(v);
        if (!v.sign && sign) await pause(4000); // AI players alone: it goes by itself
      } else if (e.name === "dealt") {
        hold = { board: 0, hidden: new Set(v.players.map((p) => p.seat)), half: new Set(), up: false, result: false };
        table = { bets: new Map(), pot: 0 };
        await dropSign();
        leave(v);
        await dealt(v);
        // Everybody all in from the blinds: the hand is over already, and the pot has them.
        const blinds = v.players.filter((p) => p.bet);
        if (v.phase !== "betting") { table.pot = v.pot; hold.hidden.clear(); draw(v); continue; }
        sound("holdem-chips", S.chips(2));
        await Promise.all(blinds.map((p) => fly(chips(p.bet), { ...own(p.seat), scale: 0.8 }, { ...beside(p.seat, SIDE), scale: 0.8 }, 320)));
        free();
      } else if (e.name === "action") {
        const { seat, action, amount } = e.data, spot = box.querySelector(`.he-spot[data-seat="${seat}"]`);
        if (action === "fold") {
          sound("holdem-fold", S.fold);
          // They go straight to where they will lie, growing on the way, and stay there: from where they were let go, from the
          // phone's edge, or one after the other from the player's place.
          const lies = pairAt(foldedIn(v).indexOf(seat)), let_ = from(seat, "cards"), slid = !let_ && comes(seat, "cards");
          hold.hidden.add(seat);
          parting(seat);
          drawFaces(v);
          if (spot) { written.delete(spot.querySelector(".he-hole")); spot.querySelector(".he-hole").innerHTML = ""; spot.querySelector(".he-hole").classList.remove("carried"); }
          // Pushed off a phone they come on from the table's edge, where the finger left them.
          if (slid) await sling.fly(seat, { id: "cards", item: { k: "cards" }, to: { ...lies, scale: (lies.scale * 160) / 106 } });
          else if (let_) await fly(PAIRED(), let_, lies, 340, { lift: 1 });
          else {
            const one = `<div style="--w:160px">${back()}</div>`, small = (right) => ({ ...beside(seat, right), scale: 106 / 160 });
            await Promise.all([fly(one, small(-56), lies, 560, { lift: 1 }), fly(one, small(56), step2(lies, PAIR), 560, { lift: 1, delay: 60 })]);
          }
          hold.hidden.delete(seat);
        } else if (action === "check") {
          sound("holdem-check", S.check);
          spot?.querySelector(".he-hole").animate([{ translate: "0 0" }, { translate: "0 7px" }, { translate: "0 0" }, { translate: "0 7px" }, { translate: "0 0" }], { duration: 320 });
          await pause(260);
        } else {
          const p = v.players.find((x) => x.seat === seat);
          sound("holdem-chips", S.chips(p?.allIn ? 9 : action === "call" ? 3 : 5));
          const id = action === "call" ? "call" : "raise", let_ = from(seat, "chips"), to = { ...beside(seat, SIDE), scale: 0.8 };
          await (!let_ && comes(seat, id) ? sling.fly(seat, { id, item: { k: "chips", n: amount }, to }) : fly(chips(amount), let_ ?? { ...own(seat), scale: 0.8 }, to, 380));
          table.bets.set(seat, (table.bets.get(seat) ?? 0) + amount);
        }
      } else if (e.name === "street") {
        await bets(v);
        hold.board = seen;
        draw(v);
        await street(v, seen, v.board.length);
        free();
      } else if (e.name === "showdown" || e.name === "wonByFold") {
        hold = { board: seen, hidden: new Set(), half: new Set(), up: false, result: false };
        await bets(v);
        draw(v);
        if (v.board.length > seen && e.name === "showdown") {
          // Everybody is all in: the cards still to come first, one by one, and the hands at the very end (Klaus).
          for (const to of [3, 4, 5]) if (hold.board < to) { await street(v, hold.board, to); await pause(260); }
        }
        if (e.name === "showdown") await turnUp(v), (hold.up = true);
        // The pot makes room for the words: it goes to where the folded cards lay, and from there to who won it.
        const lay = potAt();
        gathered = true;
        table.pot = 0;
        $(".he-pot").innerHTML = "", written.delete($(".he-pot"));
        await fly(chips(v.pot), { ...lay, scale: 0.8 }, muckAt(), 360, { lift: 1 });
        free();
        draw(v);
        react(v);
        sound("holdem-win", S.win);
        homing();
      } else if (e.name === "shown") {
        const seat = e.data.seat, hole = box.querySelector(`.he-spot[data-seat="${seat}"] .he-hole`);
        // Pushed over from a phone they come in at the table's edge, lie down at the player's place, and turn over there.
        if (comes(seat, "cards")) await sling.fly(seat, { id: "cards", item: { k: "cards" }, to: beside(seat, 0) });
        draw(v);
        sound("holdem-street", S.street(1));
        hole?.animate([{ transform: "translate(-50%,-50%) scaleX(.05)" }, { transform: "translate(-50%,-50%)" }], { duration: 300 });
      }
      else if (e.name === "gameOver") await finish(v);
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
    // It stays on the board: onto the winner's heap, which grows when it lands.
    homed = "going";
    sound("holdem-chips", S.chips(8));
    const usual = v.players.reduce((n, p) => n + p.stack, 0) / v.players.length;
    Promise.all(v.result.winners.map((w) => fly(heap(w.amount, usual), from ?? potAt(), own(w.seat), 760, { lift: 1.15 }))).then(() => {
      if (gone || homed !== "going") return;
      homed = true;
      if (view.hand !== v.hand || view.phase !== "handOver") return;
      sound("holdem-chips", S.chips(5));
      draw(view);
      for (const w of v.result.winners) box.querySelector(`.he-spot[data-seat="${w.seat}"] .he-stack`)?.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: 260 });
    });
    draw(v);
  }

  // ---------- the end of the line ----------
  /** The last station: the train stops, the last hand is cleared away, and the winner is announced in the middle. */
  async function finish(v) {
    goHome(true);
    free();
    poses.clear();
    draw(v);
    stopped = true;
    sound("holdem-brakes", S.brakes);
    pull(0, 1800);
    await pause(900);
    show("station");
    await pause(1100);
    announce(v, true);
  }
  /** Come in late: everything stands already. */
  function finished(v) {
    homed = true;
    free();
    if (!stopped) (stopped = true), pull(0, 1);
    show("station");
    announce(v);
  }
  function announce(v, big = false) {
    const el = $(".he-final"), color = (seat) => playerColor(info, seat), first = el.hidden;
    for (const p of headline(v).won) poses.set(p.seat, JOY);
    drawFaces(v);
    el.hidden = false;
    el.style.transform = `translate(-50%,-50%) rotate(${info.rotation}deg)`;
    set(el, announcement(v, color, url));
    if (!first || !big) return;
    sound("holdem-win", S.win);
    sound("holdem-whistle", S.whistle);
    el.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 500, easing: "ease-out" });
  }
  let again = false;
  /** Once more, for whoever missed it: the train rolls in again, stops, and the winner is announced. */
  $(".he-final").addEventListener("click", async (e) => {
    if (!e.target.closest("[data-replay]") || !view?.over || again) return;
    again = true;
    $(".he-final").hidden = true;
    show("sunrise");
    await pull(1, 700);
    await pause(900);
    if (!gone && view.over) await finish(view);
    again = false;
  });
  /** Awards and Results is the platform's window; on this board it wears the train's looks, and everybody's picture stands at their awards. */
  const dress = new MutationObserver(() => {
    const o = document.querySelector(".overlay.statistics.of-game");
    if (!o || !view?.over || o.dataset.train) return;
    o.dataset.train = "1";
    const head = o.querySelector(".stats-head");
    head?.insertAdjacentHTML("afterbegin", `<span class="he-champion">${headline(view).won.slice(0, 2).map((p) => `<span style="--seat:${playerColor(info, p.seat)}">${pictured(p, url, JOY)}</span>`).join("")}</span>`);
    for (const a of o.querySelectorAll(".award")) {
      const icon = a.querySelector(".award-icon"), who = [...a.querySelectorAll(".award-name")].map((n) => p0(Number(n.dataset.seat))).filter(Boolean).slice(0, 3);
      if (icon && who.length) icon.innerHTML = `<span class="he-holders">${who.map((p) => `<span style="--seat:${playerColor(info, p.seat)}">${pictured(p, url, a.dataset.award === "bad-luck" ? DISMAY : JOY)}</span>`).join("")}</span><b>${icon.innerHTML}</b>`;
    }
  });
  dress.observe(document.body, { childList: true, subtree: true });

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
    const pot = e.target.closest(".he-heap"), mine = e.target.closest(".he-stack.mine, .he-hole.mine");
    if (!pot && !mine) return;
    e.preventDefault();
    const seat = mine ? Number(mine.closest(".he-spot").dataset.seat) : null, what = pot ? "pot" : mine.classList.contains("he-stack") ? "chips" : "cards";
    const p = place(e), el = html(`<div class="he-fly">${what === "cards" ? PAIRED() : chips(what === "pot" ? view.pot : Math.max(view.currentBet - (view.players.find((x) => x.seat === seat)?.bet ?? 0), view.smallBet))}</div>`);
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
    if (!carry.moved) { carry.moved = true; box.appendChild(carry.el); if (carry.what === "cards") box.querySelector(`.he-spot[data-seat="${carry.seat}"] .he-hole`).classList.add("carried"); if (carry.what === "pot") $(".he-heap").style.visibility = "hidden"; clearTimeout(home); carry.hint = html(`<div class="he-hint"></div>`); box.appendChild(carry.hint); }
    const { x, y } = carry.at;
    carry.el.style.transform = `translate(${x - carry.el.offsetWidth / 2}px,${y - carry.el.offsetHeight / 2}px) rotate(${carry.angle}deg) scale(${(carry.scale = carry.what === "cards" ? cardsAt(carry.seat, carry.at) : 1.15)})`;
    // Chips: the places they may go to light up and say what they do.
    let spot = null;
    const cards = carry.what === "cards", mine = cards || carry.what === "chips";
    if (mine && view.toAct === carry.seat) { aimAt(carry.seat, null, cards); spot = under(carry.at, carry); aimAt(carry.seat, spot, cards); }
    const stays = cards && !view.may?.fold;
    carry.hint.hidden = mine && !spot && !stays;
    // Above the finger, which covers the place itself.
    carry.hint.textContent = mine ? spot?.says ?? (stays ? "Nothing to pay: you can check" : "") : carry.what === "coin" ? `+${carry.n}` : target(carry) !== undefined ? "Yours!" : "To whoever won it";
    const a = (carry.angle * Math.PI) / 180, up = cards ? 50 + 60 * carry.scale : 90;
    carry.hint.style.cssText = `left:${x + up * Math.sin(a)}px;top:${y - up * Math.cos(a)}px;rotate:${carry.angle}deg`;
  });
  const drop = (e) => {
    if (!carry || e.pointerId !== carry.id) return;
    const c = carry;
    carry = null;
    c.hint?.remove();
    $(".he-heap").style.visibility = "";
    // What is let go for a move lies there until the move comes back from the rules.
    const keep = () => { c.kept = true; };
    try { letGo(c, e, keep); } finally { if (!c.kept) { c.el.remove(); if (c.what === "cards") box.querySelector(`.he-spot[data-seat="${c.seat}"] .he-hole`)?.classList.remove("carried"); } }
  };
  function letGo(c, e, keep) {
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
    const spot = c.moved && zones?.seat === c.seat && zones.at === view.log.length ? under(c.at, c) : null;
    aimAt(null);
    if (e.type !== "pointerup" || view.toAct !== c.seat) return;
    if (!c.moved) {
      // Two knocks on one's own cards: check.
      const now = e.timeStamp; // when the finger was there, however busy the board is
      if (c.what === "cards" && lastTap?.seat === c.seat && now - lastTap.t < 600) (lastTap = null), ctx.act(c.seat, "check", {});
      else {
        lastTap = { seat: c.seat, t: now };
        // The first knock is felt.
        if (c.what === "cards") box.querySelector(`.he-spot[data-seat="${c.seat}"] .he-hole`)?.animate([{ translate: "0 0" }, { translate: "0 6px" }, { translate: "0 0" }], { duration: 160 });
      }
      if (c.what !== "chips") return;
      // A tap on one's own chips: with free bets it lays them out, for any size; with fixed ones it shows where they may go.
      if (view.free) { tray = tray ? null : { seat: c.seat, at: view.log.length, sum: 0 }; drawTray(); }
      else { aimAt(c.seat); zoned = setTimeout(() => aimAt(null), 2600); }
      return;
    }
    const here = { ...c.at, angle: c.angle, scale: c.scale };
    // Let go anywhere else (or to check), they go back.
    const goBack = () => c.what === "chips" && fly(c.el.innerHTML, here, { ...own(c.seat), scale: 0.8 }, 240, { lift: 1 });
    if (!spot || spot.name === "check") goBack();
    if (!spot) return;
    const mine = spot.name === "check" ? null : (dropped = { seat: c.seat, what: c.what, t: performance.now(), el: c.el, ...here });
    if (mine) keep();
    const undo = () => { if (dropped === mine && mine) (dropped = null), c.el.remove(), box.querySelector(`.he-spot[data-seat="${c.seat}"] .he-hole`)?.classList.remove("carried"); };
    Promise.resolve(ctx.act(c.seat, spot.name, spot.payload)).then((r) => { if (r?.ok === false) undo(); }, undo);
    setTimeout(undo, 4000);
  }
  for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, drop);

  // ---------- the result's pause ----------
  // Both long sides have the buttons. On the table's board one tap is enough for everybody; a remote player's own board speaks for them alone.
  const nexts = [...box.querySelectorAll(".he-next")], pauses = [...box.querySelectorAll(".he-pause")];
  const nameless = (p) => p.name.replace(/ \(AI\)$/, "");
  /** The people the table waits for: everybody who is here. `ready`: how many of them are. */
  const crowd = () => { const people = info.players.filter((p) => p.kind === "human" && p.seat !== null), playing = people.filter((p) => !p0(p.seat)?.out), all = playing.length ? playing : people, here = all.filter((p) => p.connected !== false); return { all, here, ready: here.filter((p) => view.ready.includes(p.seat)) }; };
  const distant = () => { const seat = voice(); return seat !== undefined && info.players.find((p) => p.seat === seat)?.location === "remote"; };
  const told = () => { const { here, ready } = crowd(); return here.length > 1 && ready.length ? ` · ${ready.length} of ${here.length} ready` : ""; };
  const mineIsReady = () => distant() && view.ready.includes(voice());
  /** The button's words; who is ready stands below them, so that it is always as large. */
  const nextLabel = () => { const ms = remainingMs(info, "next"), what = mineIsReady() ? "Waiting" : view && view.hand >= view.hands ? "Finish" : "Next hand"; return `<span>${what}${ms === null ? "" : ` · ${Math.ceil(ms / 1000)} s`}</span>${told() ? `<small>${told().slice(3)}</small>` : ""}`; };
  /** On with it: the sign, or the next hand. */
  const goOn = async () => {
    if (distant()) return mineIsReady() ? { ok: false } : ctx.act(voice(), view.sign ? "go" : "next", {});
    if (!view.sign && remainingMs(info, "next") !== null && ctx.skipTimer) return ctx.skipTimer("next");
    return voice() === undefined ? { ok: false } : ctx.act(voice(), "onward", {});
  };
  let asked = "";
  /** Somebody whose phone is away holds nobody up: when all the others are ready, the table's board goes on (a remote one if nobody sits here). */
  function dontWait() {
    if (!view || view.over || (!view.sign && view.phase !== "handOver") || voice() === undefined) return;
    if (distant() && info.players.some((p) => p.kind === "human" && p.location === "local")) return;
    const { all, here, ready } = crowd(), now = `${view.hand}${view.sign}`;
    if (here.length < all.length && here.length && ready.length === here.length && asked !== now) (asked = now), ctx.act(voice(), "onward", {});
  }
  box.addEventListener("click", async (e) => {
    const b = e.target.closest(".he-next, .he-pause");
    if (!b || b.disabled) return;
    if (b.classList.contains("he-pause")) {
      looking = true; turn = info.rotation + (b.closest(".far") ? 180 : 0);
      if (!view.held && voice() !== undefined) ctx.act(voice(), "pause", {});
      return drawLook(view);
    }
    for (const x of nexts) x.disabled = true; // until the next view: one tap is one skip
    if (!(await goOn()).ok) for (const x of nexts) x.disabled = false;
  });
  /** Somebody this board may speak for. */
  const voice = () => info?.controlSeats?.find((x) => p0(x));

  // ---------- a closer look at the hands ----------
  let looking = false, turn = 0, explaining = false;
  const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "");
  /** More than one pot, more than one winner, or points that went back: worth an explanation (D-479). */
  const puzzling = (r) => !!r.pots && (r.pots.length > 1 || r.winners.length > 1 || !!r.back);
  /** Pot by pot: who paid what, who could win it, who did and why. */
  function explained(v) {
    const { pots, back } = v.result, named = (x) => `<b style="color:${playerColor(info, x)}">${esc(short(x))}</b>`;
    const paid = (p) => {
      const sums = [...new Set(Object.values(p.paid))].sort((a, b) => b - a);
      return sums.map((n) => { const who = Object.keys(p.paid).map(Number).filter((x) => p.paid[x] === n); return `${n}${who.length > 1 ? " each" : ""} from ${and(who.map((x) => named(x) + (p.can.includes(x) ? "" : " (folded)")))}`; }).join(", ");
    };
    const part = (p, k) => {
      const winners = Object.keys(p.won).map(Number), more = k < pots.length - 1;
      const who = k ? (p.can.length > 1 ? `Only ${and(p.can.map(named))} had put in more than ${pots[k - 1].upTo}, so only they could win it.` : `Of those who had put in more than ${pots[k - 1].upTo}, only ${named(p.can[0])} did not fold.`) : "";
      const cap = more && p.allIn.length ? `${and(p.allIn.map(named))} ${p.allIn.length > 1 ? "were" : "was"} all in with ${p.upTo} and can win no more than that from anybody. What the others bet beyond it is a pot of its own.` : "";
      const won = p.can.length < 2 ? `${named(winners[0])} wins it.` : winners.length > 1 ? `${and(winners.map(named))} share it with equal hands, ${esc(p.says)}: ${and(winners.map((x) => String(p.won[x])))}.` : `${named(winners[0])} wins it with ${esc(p.says)}${p.why ? `: ${esc(p.why)}` : ""}.`;
      return `<section><h3>${pots.length < 2 ? "The pot" : k ? `Side pot${pots.length > 2 ? ` ${k}` : ""}` : "Main pot"}<em>${p.amount}</em></h3><div><p>${paid(p)}.</p>${who || cap ? `<p>${[who, cap].filter(Boolean).join(" ")}</p>` : ""}<p class="who">${won}</p></div></section>`;
    };
    return pots.map(part).join("") + (back ? `<section><h3>Back<em>${back.amount}</em></h3><div><p>${named(back.seat)} had put in ${back.amount} more than anybody else. Nobody matched that, so it was never at stake.</p></div></section>` : "");
  }
  function drawLook(v) {
    const el = $(".he-look");
    if (v.phase !== "handOver" || v.over) looking = false;
    if (!looking || !puzzling(v.result)) explaining = false;
    el.hidden = !looking;
    if (!looking) return;
    const wins = new Map(v.result.winners.map((w) => [w.seat, w])), n = v.showing.length;
    el.style.transform = `translate(-50%,-50%) rotate(${turn}deg)`;
    el.classList.toggle("many", n > 4 && !explaining);
    // The player's two cards, and all of their cards in a row: the five that make the hand, then the others.
    const row = (h) => { const { five, rest } = lineUp([...h.cards, ...v.board]), own = (c) => (h.cards.includes(c) ? "own" : ""); return five.map((c) => C(c, own(c))).join("") + rest.map((c) => C(c, `${own(c)}${five.length ? " dim" : ""}`)).join(""); };
    const hand = (h) => {
      const w = wins.get(h.seat), says = h.says ? h.says[0].toUpperCase() + h.says.slice(1) : "";
      return `<section class="${w ? "won" : h.folded ? "folded" : ""}" style="--seat:${playerColor(info, h.seat)}"><div class="he-two">${lineUp(h.cards).rest.map((c) => C(c)).join("")}</div><div class="he-tell"><b>${esc(short(h.seat))}</b><span>${esc(says)}</span>${w ? `<em>wins ${w.side ? "the side pot of " : ""}${w.amount}</em>` : h.folded ? "<em>folded</em>" : ""}</div><div class="he-five">${v.board.length ? row(h) : ""}</div></section>`;
    };
    set(el, `<header><h2>${esc(explaining ? "Who won what, and why" : v.result.byFold ? "Everybody else folded" : "The hands")}</h2>${puzzling(v.result) ? `<button type="button" data-look="explain">${explaining ? "The hands" : "Explanation"}</button>` : ""}<button type="button" data-look="turn" aria-label="Turn to the other side">⟲ Turn</button><button type="button" data-look="close">Close</button><button type="button" class="primary" data-look="next">${v.hand >= v.hands ? "Finish" : "Next hand"}</button></header>
      ${explaining ? `<div class="he-why">${explained(v)}</div>` : `<div class="he-hands">${v.showing.map(hand).join("")}</div>`}${n ? "" : "<p>Nobody has shown any cards.</p>"}`);
  }
  $(".he-look").addEventListener("click", (e) => {
    const b = e.target.closest("[data-look]");
    if (!b) return;
    if (b.dataset.look === "turn") turn += 180;
    else if (b.dataset.look === "explain") explaining = !explaining;
    else { looking = false; if (b.dataset.look === "next") goOn(); }
    drawLook(view);
  });
  function drawNext(v) {
    // The table's board, and remote boards with board control (D-136); not before the result is on the table.
    const over = v.phase === "handOver" && hold.result && !v.over && info.boardControl !== false;
    const can = over && ((!!ctx.skipTimer && remainingMs(info, "next") !== null) || (v.held && voice() !== undefined));
    for (const b of pauses) b.hidden = !over || voice() === undefined || !v.showing.length;
    drawLook(v);
    for (const b of nexts) { if (can) (b.disabled = mineIsReady()), set(b, nextLabel()); b.hidden = !can; }
    dontWait();
  }
  const tick = setInterval(() => {
    if (!view || !info) return;
    if (!nexts[0].hidden) for (const b of nexts) set(b, nextLabel());
    dontWait();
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
      if (first && v.over) { view = v; return finished(v), draw(v); }
      if (first) show(sceneAt(v.journey.leg, v.journey.legs));
      if (!todo.length && !waiting) { view = v; draw(v); if (v.over) announce(v); return; }
      if (!todo.length) { queue = queue.then(() => { view = v; draw(v); }); return; }
      waiting++;
      queue = queue.then(async () => {
        const was = view;
        view = v;
        // A board that fell behind catches up.
        if ((waiting > 4 || document.hidden) && v.over) { finished(v); draw(v); }
        else if (waiting > 4 || document.hidden) { free(); homed = v.phase !== "handOver" || waiting > 1; gathered = v.phase === "handOver"; if (v.sign) raiseSign(v); else dropSign(), leave(v); draw(v); if (!homed) homing(); }
        else await step(v, todo, was);
      }).catch((e) => { console.error(e); free(); draw(v); }).finally(() => { waiting--; });
    },
    whenIdle: () => queue,
    gesture(seat, data) { data?.end ? slinging.delete(seat) : slinging.set(seat, { id: data?.id, t: performance.now() }); follow(seat, data); sling.gesture(seat, data); settle(seat, data?.end); },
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
        { type: "toggle", label: "Words to both long sides", value: !!i.prefs?.bothSides, hint: "For people in the south and in the north. Otherwise only to the side the board faces.", onChange: (bothSides) => setPrefs({ bothSides }) },
        { type: "choice", label: "Cards", value: CARDS.design(i.prefs?.cards), options: CARDS.options(), onChange: (cards) => setPrefs({ cards }) },
        { type: "choice", label: "Card backs", value: CARDS.back(i.prefs?.back), options: CARDS.backOptions(), onChange: (b) => setPrefs({ back: b }) },
        { type: "choice", label: "Pace", value: i.prefs?.pace ?? "normal", options: [{ value: "slow", label: "Slow" }, { value: "normal", label: "Normal" }, { value: "quick", label: "Quick" }], onChange: (pace) => setPrefs({ pace }) },
        { type: "choice", label: "Train sound", value: trainLevel(i.prefs), options: TRAIN.map(([value, label]) => ({ value, label })), onChange: (train) => setPrefs({ train }) },
        { type: "toggle", label: "Characters move now and then", value: !!i.prefs?.gestures, hint: "By chance: it never says anything about their cards.", onChange: (gestures) => setPrefs({ gestures }) },
        { type: "toggle", label: "Close the window blinds", value: !!i.prefs?.blinds, onChange: (blinds) => setPrefs({ blinds }) },
      ];
    },
    destroy() { gone = true; clearInterval(tick); clearInterval(habits); clearTimeout(home); dress.disconnect(); for (const t of settling.values()) clearTimeout(t); train.stop(); sling.destroy(); },
  };

  /** Somebody looks at their cards: the corners come up for a moment. */
  function peek(seat) {
    const hole = box.querySelector(`.he-spot[data-seat="${seat}"] .he-hole`);
    if (!hole) return;
    hole.classList.add("peek");
    setTimeout(() => hole.classList.remove("peek"), 700);
  }
}
