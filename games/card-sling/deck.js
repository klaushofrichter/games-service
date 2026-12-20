// Card Sling phone: the platform's sling (D-189, /shared/sling.js). Push a card up and off the top of the phone to
// play it; where it leaves the top edge, more left or right, is where it lands on the pile (its `aim`, D-439). Draw a
// card brings one in at the top once the board has thrown it this way; so does a card dragged back from the pile on
// the board, in place of one of the hand, which leaves through the top.
import { useStyles } from "/shared/board-kit.js";
import { SLING_MS, slingDeck } from "/shared/sling.js";
import { cardFace } from "/games/card-sling/assets/cards.js";

const CW = 88, CH = 132;

export function mount(root, ctx) {
  useStyles("/games/card-sling/deck.css");
  root.innerHTML = `<div class="csd">
    <div class="csd-top"><div class="csd-hint">Push a card up and off the top to play it</div><div class="csd-arrow" aria-hidden="true">↑</div></div>
    <div class="csd-bar"><span class="csd-count"></span><button type="button" class="primary csd-draw">Draw a card</button></div>
    <div class="csd-hand"></div></div>`;
  const $ = (s) => root.querySelector(s);
  let view = null, pending = null, shown = "";
  const sling = slingDeck($(".csd"), ctx, {
    onSling: async (id, { aim }) => (await ctx.send("play", { id: Number(id), aim }))?.ok,
    speed: () => 1.5,
  });

  /** The card that goes to the pile in place of one taken back (D-439): it leaves through the top. */
  function leave(id) {
    const el = $(`[data-sling="${id}"]`);
    if (!el) return;
    const ghost = el.cloneNode(true);
    ghost.removeAttribute("data-sling");
    ghost.classList.add("csd-leaving");
    // In the game's area, not the hand: the hand is drawn anew right after.
    const box = $(".csd").getBoundingClientRect(), r = el.getBoundingClientRect();
    Object.assign(ghost.style, { left: `${r.left - box.left}px`, top: `${r.top - box.top}px`, bottom: "auto" });
    $(".csd").appendChild(ghost);
    ghost.animate([{ transform: "none" }, { transform: `translateY(${box.top - r.bottom - 10}px) rotate(6deg)` }], { duration: 420, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" }).finished.then(() => ghost.remove(), () => ghost.remove());
  }

  function render(entering = null) {
    const hand = view?.hand ?? [];
    const w = $(".csd-hand").clientWidth - 24;
    const step = hand.length > 1 ? Math.min(CW + 8, (w - CW) / (hand.length - 1)) : 0;
    const start = 12 + Math.max(0, (w - CW - step * (hand.length - 1)) / 2);
    const markup = hand
      .map((c, i) => `<div class="csd-card" data-sling="${c.id}" style="left:${start + i * step}px;z-index:${i + 1}">${cardFace(c, CW, CH)}</div>`)
      .join("");
    // Written only when it changed: a redraw for the lobby would cut short a card coming in (D-439).
    if (markup !== shown) $(".csd-hand").innerHTML = shown = markup;
    $(".csd-count").textContent = `${hand.length} cards · ${view?.played ?? 0} of ${view?.plays ?? 0} played`;
    $(".csd-draw").disabled = !view?.canDraw;
    if (entering !== null) {
      const el = $(`[data-sling="${entering}"]`);
      if (el) {
        el.classList.add("csd-arrive");
        sling.receive(el);
        setTimeout(() => el.classList.remove("csd-arrive"), (SLING_MS.receiveDelay + SLING_MS.receive) * 1.5 + 100);
      }
    }
  }
  // The hand changes while a card is under a finger: show it once the card is gone or back.
  const flush = () => {
    if (!pending) return;
    if (sling.busy()) return void setTimeout(flush, 60);
    const p = pending;
    pending = null;
    if (p.leaving !== null) leave(p.leaving);
    view = p.v;
    render(p.entering);
  };

  root.addEventListener("click", (e) => e.target.closest(".csd-draw") && ctx.send("draw"));

  return {
    update(v, events, info) {
      const before = new Set((pending?.v ?? view)?.hand.map((c) => c.id) ?? []);
      const drew = events.some((e) => e.name === "drew" && e.data.seat === info.seat);
      const took = events.find((e) => e.name === "took" && e.data.seat === info.seat);
      const entering = took ? took.data.card.id : drew ? (v.hand.find((c) => !before.has(c.id))?.id ?? null) : null;
      pending = { v, entering: entering ?? pending?.entering ?? null, leaving: took ? took.data.gave.id : (pending?.leaving ?? null) };
      flush();
    },
    destroy: () => sling.destroy(),
  };
}
