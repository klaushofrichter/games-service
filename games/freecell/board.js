// FreeCell on the board (D-308): the whole game is played here, with a finger or the mouse. Four free cells and four
// foundations on top, eight columns below. A card (or a run of cards) is dragged to where it should go, or tapped to
// go where it fits best. The 52 cards are 52 elements that stay: a move only changes where they lie, so every move,
// undo and card going home slides there by itself.
import { html, localFrame, ping, playSound, seatPlates, useStyles } from "/shared/board-kit.js";
import { DEFAULT_DESIGN, DESIGNS, RANKS, SUITS, cardClass, face, isDesign, rank, suit } from "/games/freecell/assets/cards.js";
import { SLIDE, schedule, writes } from "/games/freecell/assets/pace.js";

const W = 140, H = 196, GAP = 22; // a card, and the gap between columns
const X0 = (1920 - (8 * W + 7 * GAP)) / 2;
const TOP = 60; // the free cells and foundations
const TAB = 292; // the columns start here …
const TAB_END = 930; // … and their last card ends here at the latest (the seat plate is below)
const FAN = 46; // how far each card in a column lies below the one before, while there is room
const HOME = 12;
const DRAG_START = 8; // px a press may wander and still be a tap

const cardName = (c) => `${RANKS[rank(c)]}${SUITS[suit(c)]}`;
const colX = (i) => X0 + i * (W + GAP);
const placeName = (p) => (p === HOME ? "its foundation" : p >= 8 ? "a free cell" : `column ${p + 1}`);

function tick(ctx, t, out) {
  ping(ctx, out, t, { freq: 900, partials: [1, 2.4], decay: 0.05, gain: 0.18 });
}
function homeSound(ctx, t, out) {
  ping(ctx, out, t, { freq: 1500, partials: [1, 2], decay: 0.12, gain: 0.14 });
}
function winSound(ctx, t, out) {
  [1047, 1319, 1568, 2093].forEach((f, i) => ping(ctx, out, t + i * 0.13, { freq: f, decay: 0.5, gain: 0.25 }));
}
const SOUNDS = { "fc-move": tick, "fc-home": homeSound, "fc-won": winSound };

export function mount(root, ctx) {
  useStyles("/games/freecell/assets/cards.css");
  useStyles("/games/freecell/board.css");
  const box = html(`<div class="fc-root">
    <div class="fc-slots"></div>
    <div class="fc-cards"></div>
    <div class="fc-side fc-buttons">
      <button type="button" class="fc-btn" data-do="undo">Undo</button>
      <button type="button" class="fc-btn" data-do="hint">Hint</button>
      <button type="button" class="fc-btn" data-do="restart">Start again</button>
      <button type="button" class="fc-btn" data-do="giveUp">Give up</button>
    </div>
    <div class="fc-side fc-status">
      <div class="fc-eyebrow">FreeCell</div>
      <div class="fc-stat"><span>Deal</span><b class="fc-deal"></b></div>
      <div class="fc-stat"><span>Moves</span><b class="fc-moves"></b></div>
      <div class="fc-stat"><span>Time</span><b class="fc-time"></b></div>
      <div class="fc-stat"><span>Home</span><b class="fc-home"></b></div>
    </div>
    <div class="fc-note" hidden></div>
  </div>`);
  root.appendChild(box);
  const slots = box.querySelector(".fc-slots");
  const layer = box.querySelector(".fc-cards");
  const note = box.querySelector(".fc-note");

  // The places: four free cells, four foundations, eight columns.
  let slotMarkup = "";
  for (let i = 0; i < 4; i++) slotMarkup += `<div class="fc-slot fc-cell" data-place="${8 + i}" style="left:${colX(i)}px;top:${TOP}px"></div>`;
  for (let s = 0; s < 4; s++) slotMarkup += `<div class="fc-slot fc-found ${s === 1 || s === 2 ? "red" : ""}" data-place="${HOME}" data-suit="${s}" style="left:${colX(4 + s)}px;top:${TOP}px">${SUITS[s]}</div>`;
  for (let c = 0; c < 8; c++) slotMarkup += `<div class="fc-slot fc-col" data-place="${c}" style="left:${colX(c)}px;top:${TAB}px"></div>`;
  slotMarkup += `<div class="fc-label" style="left:${colX(0)}px;top:${TOP - 32}px">Free cells</div><div class="fc-label" style="left:${colX(4)}px;top:${TOP - 32}px">Foundations</div>`;
  slots.innerHTML = slotMarkup;

  const cards = [];
  for (let c = 0; c < 52; c++) {
    const el = html(`<div class="${cardClass(c)}" data-card="${c}">${face(c, DEFAULT_DESIGN)}</div>`);
    layer.appendChild(el);
    cards.push(el);
  }

  let view = null;
  let info = null;
  let where = new Map(); // card -> { place, index, x, y, z }
  const shown = new Map(); // card -> the transform it was last given (none while in the hand, or set elsewhere)
  let idleAt = 0;
  let drag = null; // { id, cards, from, n, x, y: the press (board pixels), moved, targets }
  let confirm = null; // { what, timer }: "Start again" and "Give up" ask once more
  let received = 0; // performance.now() when the latest view came
  let gone = false; // unmounted: nothing asks the table again
  // Cards going home by themselves (D-385, D-387): one after the other, each with its sound as it starts; the win is
  // shown when the last has landed. Until then the cards can't be picked up (the buttons still work: the rules decide),
  // and the next update that moves a card ends the run: what is still to come is not played. An update that moves
  // nothing (the table's state when the game ends, a hint) leaves the run going, the cards' delays too.
  let run = { timers: [], until: 0, homeLeft: 0, winLeft: false };
  function endRun() {
    for (const t of run.timers) clearTimeout(t);
    run = { timers: [], until: 0, homeLeft: 0, winLeft: false };
  }
  const running = () => performance.now() < run.until;

  // The cards' design (D-310): chosen on the phone, kept on the table (`design` in the game's data), changed at any
  // time. This screen reads it at the start and hears of every change.
  let design = DEFAULT_DESIGN;
  function setDesign(id) {
    const next = isDesign(id) ? id : DEFAULT_DESIGN;
    if (next === design && box.dataset.design) return;
    design = next;
    box.dataset.design = design;
    for (const d of DESIGNS) box.classList.toggle(`fc-d-${d.id}`, d.id === design);
    for (let c = 0; c < 52; c++) cards[c].innerHTML = face(c, design);
  }
  setDesign(DEFAULT_DESIGN);
  let designRetry = null;
  const readDesign = () => ctx.store?.get("design").then(setDesign, () => { if (!gone) designRetry = setTimeout(readDesign, 3000); });
  readDesign();
  const stopStore = ctx.store?.onChange((key, value) => {
    if (key === "design") setDesign(value);
    else if (key === null) readDesign();
  });
  const mine = () => !!view && !!info && info.controlSeats?.includes(view.seat) && !view.over;
  const north = () => info?.rotation === 180;

  /** How far the pointer has gone since a drag began, in the board's own pixels, whichever way the board is turned. */
  const dragged = (d, e) => d.frame(e.clientX - d.x, e.clientY - d.y);

  const fan = (n) => (n <= 1 ? FAN : Math.min(FAN, (TAB_END - TAB - H) / (n - 1)));

  /** Where every card lies in this view. */
  function layout(v) {
    const at = new Map();
    v.cols.forEach((col, c) => {
      const step = fan(col.length);
      col.forEach((card, i) => at.set(card, { place: c, index: i, x: colX(c), y: TAB + i * step, z: 10 + i }));
    });
    v.cells.forEach((card, i) => card !== null && at.set(card, { place: 8 + i, index: 0, x: colX(i), y: TOP, z: 10 }));
    for (let s = 0; s < 4; s++) for (let r = 0; r < v.home[s]; r++) at.set(r * 4 + s, { place: HOME, index: r, x: colX(4 + s), y: TOP, z: 10 + r });
    return at;
  }

  const spot = (p) => `translate(${p.x}px, ${p.y}px)`;
  function put(c, p, delay = 0, lift = false) {
    const el = cards[c];
    el.style.transitionDelay = delay ? `${delay}ms` : "";
    el.style.transform = spot(p);
    el.style.zIndex = String(lift ? 500 + p.z : p.z);
    shown.set(c, spot(p));
  }

  /**
   * When the slides an update has just set going start, in performance.now() time (D-391), or null when none does or
   * the browser can't say within half a second. A slide does not start when its card is given its place but at a
   * frame after that, and its delay counts from there; under load that frame can come 50 ms and more after the update.
   */
  function slidesStart() {
    const slide = layer.getAnimations?.({ subtree: true }).find((a) => a.pending && a.transitionProperty === "transform");
    if (!slide) return Promise.resolve(null);
    const late = new Promise((r) => setTimeout(r, 500, null));
    return Promise.race([slide.ready.then((a) => a.startTime, () => null), late]);
  }

  /** The cards and what is lit: from the view, and the hint. */
  function draw(delays = new Map()) {
    const next = layout(view);
    let longest = 0;
    const moves = (c) => {
      const old = where.get(c), p = next.get(c);
      return !old || old.x !== p.x || old.y !== p.y;
    };
    const anyMoved = [...next.keys()].some(moves);
    // An update that moves nothing leaves the cards that have their place as they are: those still waiting for their
    // turn to go home keep their delays (D-387).
    const write = writes(shown, new Map([...next].map(([c, p]) => [c, spot(p)])), delays, anyMoved);
    for (const [c, delay] of write) {
      if (drag?.moved && drag.cards.includes(c)) continue; // (in the hand)
      const moved = moves(c);
      put(c, next.get(c), delay, moved);
      if (moved) longest = Math.max(longest, delay + SLIDE);
      cards[c].classList.remove("fc-drag");
    }
    where = next;
    if (longest) {
      idleAt = Math.max(idleAt, performance.now() + longest);
      setTimeout(() => {
        if (!drag?.moved) for (let c = 0; c < 52; c++) if (where.get(c)) cards[c].style.zIndex = String(where.get(c).z);
      }, longest + 20);
    }
    // what can be picked up
    const movable = new Set();
    if (mine()) for (const key of Object.keys(view.legal ?? {})) {
      const [from, n] = key.split(":").map(Number);
      if (from >= HOME) movable.add((view.home[from - HOME] - 1) * 4 + (from - HOME));
      else if (from >= 8) movable.add(view.cells[from - 8]);
      else movable.add(view.cols[from][view.cols[from].length - n]);
    }
    for (let c = 0; c < 52; c++) cards[c].classList.toggle("fc-movable", movable.has(c));
    // the hint: the card, and where it goes
    for (const el of box.querySelectorAll(".fc-hint")) el.classList.remove("fc-hint", "fc-hint-from");
    if (view.hint) {
      const h = view.hint;
      const card = h.from >= 8 ? view.cells[h.from - 8] : view.cols[h.from][view.cols[h.from].length - h.n];
      cards[card]?.classList.add("fc-hint", "fc-hint-from");
      target(h.to, card)?.classList.add("fc-hint");
    }
    return anyMoved;
  }

  /** The element that stands for a place a card can go to: the top card of a column, or the empty slot. */
  function target(place, card) {
    if (place === HOME) return view.home[suit(card)] ? cards[(view.home[suit(card)] - 1) * 4 + suit(card)] : slots.querySelector(`.fc-found[data-suit="${suit(card)}"]`);
    if (place >= 8) return slots.querySelector(`.fc-cell[data-place="${place}"]`);
    const col = view.cols[place];
    return col.length ? cards[col[col.length - 1]] : slots.querySelector(`.fc-col[data-place="${place}"]`);
  }

  function status() {
    if (!view) return;
    box.querySelector(".fc-deal").textContent = `#${view.deal}`;
    box.querySelector(".fc-moves").textContent = view.moves;
    box.querySelector(".fc-home").textContent = `${view.home.reduce((a, b) => a + b, 0) - run.homeLeft} / 52`;
    const can = mine();
    const set = (what, on, label) => {
      const b = box.querySelector(`[data-do="${what}"]`);
      b.disabled = !on;
      b.textContent = confirm?.what === what ? "Tap again" : label;
      b.classList.toggle("fc-ask", confirm?.what === what);
    };
    set("undo", can && view.canUndo, "Undo");
    set("hint", can && !view.stuck, "Hint");
    set("restart", can && view.canUndo, "Start again");
    set("giveUp", can, "Give up");
    box.querySelector(".fc-buttons").hidden = !!view.over || !info?.controlSeats?.includes(view.seat);
    let text = "";
    const won = view.over === "won" && !run.winLeft; // (shown when the last card has landed)
    if (won) text = `Solved! Deal ${view.deal} in ${view.moves} moves.`;
    else if (view.over === "gaveUp") text = `Deal ${view.deal} given up.`;
    else if (view.stuck) text = "No card can move. Undo, start again, or give up.";
    else if (view.noWay) text = "No way to win from here was found. Take some moves back.";
    else if (view.hint) {
      const h = view.hint;
      const card = h.from >= 8 ? view.cells[h.from - 8] : view.cols[h.from][view.cols[h.from].length - h.n];
      text = `Hint: ${cardName(card)} to ${placeName(h.to)}`;
    }
    note.hidden = !text;
    note.textContent = text;
    note.classList.toggle("fc-won", won);
    clock();
  }

  function clock() {
    if (!view) return;
    let ms = view.firstAt === null ? 0 : view.lastAt - view.firstAt;
    if (view.firstAt !== null && !view.over) ms += performance.now() - received; // (runs on between moves)
    const s = Math.max(0, Math.floor(ms / 1000));
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (text !== timeEl.textContent) timeEl.textContent = text;
  }
  const timeEl = box.querySelector(".fc-time");
  const ticking = setInterval(clock, 1000);

  async function act(name, payload) {
    const r = await ctx.act(view.seat, name, payload);
    if (!r?.ok) draw(); // (refused: everything back to where it lies)
    return r;
  }

  // ---------- the buttons ----------
  box.querySelector(".fc-buttons").addEventListener("click", (e) => {
    const b = e.target.closest("[data-do]");
    if (!b || b.disabled || !mine()) return;
    const what = b.dataset.do;
    const asks = what === "restart" || what === "giveUp";
    if (asks && confirm?.what !== what) {
      clearTimeout(confirm?.timer);
      confirm = { what, timer: setTimeout(() => ((confirm = null), status()), 3000) };
      return status();
    }
    clearTimeout(confirm?.timer);
    confirm = null;
    status();
    act(what);
  });

  // ---------- picking up, dragging and dropping ----------
  /** The cards a press on this card would take: itself and what lies on it, if they can move together. */
  function grab(card) {
    const p = where.get(card);
    if (!p) return null;
    // a foundation's top card, where the house rule lets it back: dragged only (a tap has no best place for it)
    if (p.place === HOME) return p.index === view.home[suit(card)] - 1 && view.legal?.[`${HOME + suit(card)}:1`] ? { from: HOME + suit(card), n: 1, cards: [card], dragOnly: true } : null;
    if (p.place >= 8) return view.legal?.[`${p.place}:1`] ? { from: p.place, n: 1, cards: [card] } : null;
    const col = view.cols[p.place];
    const n = col.length - p.index;
    // (also a card that can't move anywhere may be tapped: the rules say why not)
    return { from: p.place, n, cards: col.slice(p.index), fixed: !view.legal?.[`${p.place}:${n}`] };
  }

  layer.addEventListener("pointerdown", (e) => {
    if (drag || e.button > 0 || !mine() || running()) return;
    const el = e.target.closest(".fc-card");
    if (!el) return;
    const g = grab(Number(el.dataset.card));
    if (!g) return;
    drag = { ...g, id: e.pointerId, x: e.clientX, y: e.clientY, frame: localFrame(layer), moved: false, targets: view.legal?.[`${g.from}:${g.n}`] ?? [] };
    layer.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });

  layer.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { x: dx, y: dy } = dragged(drag, e);
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_START || drag.fixed) return;
      drag.moved = true;
      for (const c of drag.cards) cards[c].classList.add("fc-drag");
      for (const t of drag.targets) target(t, drag.cards[0])?.classList.add("fc-target");
    }
    drag.cards.forEach((c, i) => {
      const p = where.get(c);
      shown.delete(c);
      cards[c].style.transform = `translate(${p.x + dx}px, ${p.y + dy}px)`;
      cards[c].style.zIndex = String(900 + i);
    });
    // the place under the cards lights up
    const over = dropPlace(drag, dx, dy);
    for (const el of box.querySelectorAll(".fc-over")) el.classList.remove("fc-over");
    if (over !== null) target(over, drag.cards[0])?.classList.add("fc-over");
  });

  /** The place the dragged cards are over, if they may go there: by the middle of the first card. */
  function dropPlace(drag, dx, dy) {
    const p = where.get(drag.cards[0]);
    const cx = p.x + dx + W / 2, cy = p.y + dy + H / 2;
    let best = null, bestD = Infinity;
    for (const t of drag.targets) {
      let x, y0, y1;
      if (t === HOME) (x = colX(4 + suit(drag.cards[0]))), (y0 = TOP), (y1 = TOP + H);
      else if (t >= 8) (x = colX(t - 8)), (y0 = TOP), (y1 = TOP + H);
      else (x = colX(t)), (y0 = TAB), (y1 = 1080);
      // (the foundations as a whole take a card for its own suit)
      const inX = t === HOME ? cx >= colX(4) - GAP / 2 && cx <= colX(7) + W + GAP / 2 : Math.abs(cx - (x + W / 2)) <= (W + GAP) / 2;
      const inY = cy >= y0 - H / 2 && cy <= y1 + H / 2;
      if (!inX || !inY) continue;
      const d = Math.abs(cx - (x + W / 2));
      if (d < bestD) (best = t), (bestD = d);
    }
    return best;
  }

  function drop(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    for (const el of box.querySelectorAll(".fc-target, .fc-over")) el.classList.remove("fc-target", "fc-over");
    if (!d.moved) {
      if (!cancelled && !d.dragOnly) act("tap", { from: d.from, n: d.n });
      return;
    }
    const by = dragged(d, e);
    const to = cancelled ? null : dropPlace(d, by.x, by.y);
    if (to === null) return draw(); // back to where they were
    // They stay where they were let go until the table answers; then they slide into place (or back).
    for (const c of d.cards) cards[c].classList.remove("fc-drag");
    act("move", { from: d.from, to, n: d.n });
  }
  layer.addEventListener("pointerup", (e) => drop(e, false));
  layer.addEventListener("pointercancel", (e) => drop(e, true));
  layer.addEventListener("lostpointercapture", (e) => drag && drop(e, true));

  return {
    update(v, events, i) {
      const first = !view;
      view = v;
      info = i;
      received = performance.now();
      box.classList.toggle("fc-north", north());
      seatPlates(root, info).classList.toggle("fc-north", north());
      // Cards that go home by themselves follow one after the other (D-385); a new deal is dealt out card by card.
      const plan = schedule(events);
      const delays = plan.delays;
      if (first) {
        if (v.moves === 0 && !v.over) {
          // from the middle of the top row, card by card
          for (let c = 0; c < 52; c++) (cards[c].style.transform = `translate(${1920 / 2 - W / 2}px, ${TOP}px)`), shown.delete(c);
          v.cols.forEach((col, ci) => col.forEach((card, ri) => delays.set(card, 60 + (ri * 8 + ci) * 18)));
          void layer.offsetWidth; // (so the cards slide from there)
        }
      }
      if (drag && (events ?? []).length) {
        // the table moved on under a card in the hand: let go of it
        drag = null;
        for (const el of box.querySelectorAll(".fc-target, .fc-over, .fc-drag")) el.classList.remove("fc-target", "fc-over", "fc-drag");
      }
      if (draw(delays) || first) endRun(); // (the cards lie elsewhere now: what was still to come of a run is over)
      if (plan.sounds.length || plan.home.length) {
        // The sounds, the count and the win are timed from when this update's slides start, the cards' own clock: the
        // browser starts them at a frame after the update, later the busier the board is (D-391).
        const r = run, now = performance.now();
        if (plan.home.length) (run.until = now + plan.end), (run.homeLeft += plan.home.length);
        if (plan.won !== null) (run.winLeft = true), (idleAt = Math.max(idleAt, now + plan.won));
        slidesStart().then((begin) => {
          if (run !== r) return; // (a later update ended the run: what was still to come is not played)
          const from = begin ?? now;
          const later = (at, f) => {
            const wait = from + at - performance.now();
            return wait > 0 ? r.timers.push(setTimeout(f, wait)) : f();
          };
          for (const s of plan.sounds) later(s.at, () => playSound(info, s.name, SOUNDS[s.name]));
          if (plan.home.length) {
            r.until = Math.max(r.until, from + plan.end);
            for (const h of plan.home) later(h.at, () => (r.homeLeft--, status()));
          }
          if (plan.won !== null) {
            idleAt = Math.max(idleAt, from + plan.won);
            later(plan.won, () => ((r.winLeft = false), status()));
          }
        });
      }
      status();
    },
    whenIdle() {
      const wait = idleAt - performance.now();
      return wait > 0 ? new Promise((r) => setTimeout(r, wait)) : Promise.resolve();
    },
    /**
     * The board's settings window during a game (the platform asks the game that runs here, D-326): the house rule,
     * and the deal's number to play a deal again. The number is typed on the board's number pad; another number ends
     * the game that is on, so the board asks first.
     */
    settings({ info, confirm, remember }) {
      const v = view;
      if (!v) return [];
      if (v.over || !info?.controlSeats?.includes(v.seat)) return [{ type: "text", label: "Deal number", value: `#${v.deal}` }];
      return [
        {
          type: "toggle",
          setting: "takeBack", // (the manifest's setting, changed while the game runs: the rules take it, the table keeps it)
          label: "Cards may be taken back from the foundations",
          hint: "A house rule: drag a foundation's top card to a column or a free cell. Kept for the next games.",
          value: v.takeBack,
          onChange: async (on) => {
            const r = await ctx.act(v.seat, "rule", { takeBack: !!on });
            if (r?.ok) remember?.({ takeBack: !!on });
          },
        },
        {
          type: "number",
          label: "Deal number",
          hint: "Enter a number to play that deal. The game that is on ends.",
          value: v.deal,
          min: 1,
          max: 999999,
          onChange: async (n) => {
            if (gone || n === view.deal) return;
            if (await confirm(`Play deal #${n}?`, `The game that is on (deal #${view.deal}) ends without a result.`, `Play deal #${n}`)) ctx.act(view.seat, "deal", { n });
          },
        },
      ];
    },
    destroy() {
      gone = true;
      clearTimeout(designRetry);
      stopStore?.();
      clearInterval(ticking);
      endRun();
      clearTimeout(confirm?.timer);
      box.remove();
    },
  };
}
