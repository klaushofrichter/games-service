// FreeCell's pace on the board (D-385, D-387): when each card of an update moves, when its sound plays, and when the win
// is shown. The rules send every card that goes home by itself in one update; the board lets them go one after the
// other, HOME_PACE apart, so a deal that solves itself is seen card by card. Worked out here, without the page, so that
// tests can check it; board.js moves the cards and plays the sounds.

/** ms a card takes to slide to its place (board.css: `transition: transform 0.23s`). */
export const SLIDE = 230;
/** ms between two cards going home by themselves (D-387: twice as fast as the quarter second of D-385): each starts
 * when the one before is about halfway. */
export const HOME_PACE = 125;
/** ms after a card's slide is due to end that it has surely landed: a browser starts a slide at its next frame, not
 * when it is set (the win shows after this, never on a card still sliding). */
export const LANDED = 80;

/**
 * The schedule of an update's events, in ms from the update (on the board: from when its slides start, D-391):
 *  - `delays`: card → when it starts to move home (the first one HOME_PACE after the move that set them off);
 *  - `sounds`: [{ at, name }] in order: the move's tick at once, each card's home sound as it starts to move, the win's
 *    fanfare when the last card has landed;
 *  - `home`: [{ at, card }] when each card going home starts to move;
 *  - `won`: when the win is shown (the last card has landed, LANDED after its slide is due to end), or null without a
 *    win in this update;
 *  - `end`: when the last card of the update has landed (0: nothing moves home).
 */
export function schedule(events, pace = HOME_PACE, slide = SLIDE, landed = LANDED) {
  const delays = new Map();
  const sounds = [];
  const home = [];
  let moved = false;
  let won = false;
  for (const ev of events ?? []) {
    if (ev.name === "moved") (moved = true), sounds.push({ at: 0, name: "fc-move" });
    if (ev.name === "home") {
      const at = (home.length + 1) * pace;
      delays.set(ev.data.card, at);
      home.push({ at, card: ev.data.card });
      sounds.push({ at, name: "fc-home" });
    }
    if (ev.name === "won") won = true;
  }
  const end = home.length ? home[home.length - 1].at + slide : moved ? slide : 0;
  if (won) sounds.push({ at: end + landed, name: "fc-won" });
  return { delays, sounds, home, won: won ? end + landed : null, end };
}

/**
 * Which cards an update writes, and with what delay (D-387). `shown`: card → the place it was last given (null or
 * missing when not known, e.g. in the hand or before the first update); `next`: card → its place in this update;
 * `delays`: card → ms before it starts to move (from schedule()). Returns card → delay.
 *  - An update that moves a card (`moved`) ends whatever was still to come of a run: every card is given its place
 *    again, with this update's delay or none (a card still waiting goes at once).
 *  - An update that moves none (the table's state at the end of a game, a hint, a player's phone coming and going)
 *    leaves every card that has its place already as it is: a card still waiting for its turn keeps the delay it was
 *    given, so it starts when it was to. Writing it again would set its delay to none, and a browser that had not drawn
 *    a frame since the update that set it off would start every waiting card at once.
 */
export function writes(shown, next, delays, moved) {
  const out = new Map();
  for (const [card, place] of next) if (moved || shown.get(card) !== place) out.set(card, delays.get(card) ?? 0);
  return out;
}
