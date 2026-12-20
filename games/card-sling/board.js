// Card Sling board: the platform's sling (D-189, /shared/sling.js) with the simplest game around it. Cards come in
// at the player's edge of the board while they drag (the back, until the move is made), fly to the pile when played,
// and fly back to a seat when drawn. A card lands more to the player's left or right as it left their phone (its
// `aim`, D-439), and a person at the table may drag a card from the pile onto their own seat plate: it flies into the
// plate and back to their phone, and the card it replaces flies from their seat to the pile.
// A test game: the board shows it only with SHOW_TEST_GAMES=1.
import { localFrame, seatPlates, useStyles } from "/shared/board-kit.js";
import { slingBoard, SLING_MS } from "/shared/sling.js";
import { cardBack, cardFace } from "/games/card-sling/assets/cards.js";

const CW = 120, CH = 180;
const PILE = { x: 960, y: 520 };
const AIM_SPREAD = 300; // rules.ts: board px from the pile's middle to a card aimed all the way left or right
const DRAG_START = 8; // px a press may wander and still be a tap
const CATCH = 200; // board px around a seat plate's middle where a dragged card is caught

export function mount(root, ctx) {
  useStyles("/games/card-sling/board.css");
  root.innerHTML = `<div class="cs-root"><div class="cs-pile"></div><div class="cs-catch" hidden></div><div class="cs-count"></div></div>`;
  const box = root.querySelector(".cs-root");
  const $ = (s) => root.querySelector(s);
  let view = null, info = null, drag = null;
  const landing = new Set();
  const busy = new Set(); // animations still running, for whenIdle
  const dropped = new Map(); // card id -> where a drag let go of it (its flight back to the seat starts there)
  const sling = slingBoard(box, { render: (c, { back }) => (back ? cardBack(CW, CH) : cardFace(c, CW, CH)), size: { w: CW, h: CH }, speed: () => 1.5 });
  const track = (p) => (busy.add(p), p.finally(() => busy.delete(p)));

  /** Where a pile card lies: the pile's middle, `aim` along its player's edge (their left is −1), and its offset. */
  function spot(c) {
    const rot = ((info?.seatPositions?.[c.seat]?.rot ?? 0) * Math.PI) / 180;
    const along = (c.aim ?? 0) * AIM_SPREAD;
    return { x: PILE.x + along * Math.cos(rot) + c.dx, y: PILE.y + along * Math.sin(rot) + c.dy, angle: c.angle };
  }
  const place = (p, extra = 0) => `translate(${p.x - CW / 2}px,${p.y - CH / 2}px) rotate(${p.angle + extra}deg)`;

  function renderPile() {
    if (drag?.moved) return; // the dragged card stays under the finger; drawn again when it is let go
    $(".cs-pile").innerHTML = (view?.pile ?? [])
      .filter((c) => !landing.has(c.id))
      .map((c) => `<div data-card="${c.id}" style="transform:${place(spot(c))}">${cardFace(c, CW, CH)}</div>`)
      .join("");
  }

  // ---- Drag back (D-439): a card from the pile onto the player's own seat plate.
  const mine = () => (info?.controlSeats ?? []).filter((s) => view?.counts?.[s] !== undefined);
  /** The seat (one this board may act for) whose plate is under a board point. */
  function seatAt(p) {
    let best = null, bestD = CATCH;
    for (const s of mine()) {
      const at = info.seatPositions?.[s];
      const d = at && Math.hypot(p.x - at.x, p.y - at.y);
      if (at && d < bestD) (best = s), (bestD = d);
    }
    return best;
  }
  function showCatch(seat) {
    const el = $(".cs-catch"), at = seat !== null && info.seatPositions?.[seat];
    el.hidden = !at;
    if (at) el.style.transform = `translate(${at.x}px,${at.y}px) translate(-50%,-50%) rotate(${at.rot}deg)`;
  }

  $(".cs-pile").addEventListener("pointerdown", (e) => {
    if (drag || e.button > 0 || !mine().length || view?.played >= view?.plays) return;
    const el = e.target.closest("[data-card]");
    const c = el && view.pile.find((p) => p.id === Number(el.dataset.card));
    if (!c) return;
    e.preventDefault();
    $(".cs-pile").setPointerCapture?.(e.pointerId);
    drag = { el, card: c, pid: e.pointerId, sx: e.clientX, sy: e.clientY, from: spot(c), at: spot(c), frame: localFrame(box), moved: false, seat: null };
  });
  $(".cs-pile").addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag.frame(e.clientX - drag.sx, e.clientY - drag.sy);
    if (!drag.moved && Math.hypot(d.x, d.y) < DRAG_START) return;
    if (!drag.moved) {
      // (the pile may have been drawn anew since the press)
      if (!drag.el.isConnected) drag.el = $(`.cs-pile [data-card="${drag.card.id}"]`) ?? drag.el;
      drag.moved = true;
      drag.el.classList.add("cs-dragging");
    }
    drag.at = { x: drag.from.x + d.x, y: drag.from.y + d.y, angle: drag.from.angle };
    drag.el.style.transform = `${place(drag.at)} scale(1.08)`;
    drag.seat = seatAt(drag.at);
    showCatch(drag.seat);
  });
  async function letGo(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    showCatch(null);
    if (!d.moved) return void (drag = null);
    if (d.seat !== null) {
      dropped.set(d.card.id, d.at);
      d.el.style.visibility = "hidden"; // the flight takes it from here
      const r = await ctx.act(d.seat, "take", { id: d.card.id });
      drag = null;
      if (r?.ok) return void renderPile();
      dropped.delete(d.card.id);
      d.el.style.visibility = "";
    } else drag = null;
    // Not taken: back onto the pile.
    d.el.classList.remove("cs-dragging");
    d.el.classList.add("cs-return");
    d.el.style.transform = place(d.from);
    setTimeout(() => (d.el.classList.remove("cs-return"), renderPile()), 260);
  }
  $(".cs-pile").addEventListener("pointerup", letGo);
  $(".cs-pile").addEventListener("pointercancel", letGo);

  /** The taken card flies into the player's plate; the card it replaces flies from their seat onto the pile. */
  function tookBack({ seat, card, from, gave }) {
    const start = dropped.get(card.id) ?? spot(from);
    dropped.delete(card.id);
    landing.add(gave.id);
    box.classList.add("cs-taking");
    const k = 1.5;
    const into = track(sling.toSeat(seat, { item: card, from: start }));
    const out = new Promise((r) => setTimeout(r, SLING_MS.toSeat * k * 0.5)).then(() => sling.fly(seat, { item: gave, to: spot(gave) }));
    track(out.then(() => (landing.delete(gave.id), renderPile())));
    track(Promise.all([into, out]).then(() => box.classList.remove("cs-taking")));
  }

  return {
    update(v, events, i) {
      view = v;
      info = i;
      sling.info(i);
      seatPlates(box, i, (seat) => `${v.counts[seat] ?? 0} cards`);
      $(".cs-count").textContent = `${v.played} of ${v.plays} cards played`;
      box.classList.toggle("cs-can-take", mine().length > 0 && v.played < v.plays);
      for (const e of events) {
        if (e.name === "played") {
          const c = e.data.card;
          landing.add(c.id);
          track(sling.fly(e.data.seat, { id: c.id, item: c, to: spot(c) }).then(() => (landing.delete(c.id), renderPile())));
        } else if (e.name === "drew") sling.toSeat(e.data.seat, { from: { x: PILE.x, y: PILE.y, angle: 0 } });
        else if (e.name === "took") tookBack(e.data);
      }
      renderPile();
    },
    gesture: (seat, data) => sling.gesture(seat, data),
    whenIdle: () => Promise.all([...busy]).then(() => undefined),
    destroy: () => sling.destroy(),
  };
}
