// FreeCell's pace on the board (D-385): when each card of an update moves, when its sound plays, and when the win is
// shown. The rules send every card that goes home by itself in one update; the board lets them go one after the other,
// HOME_PACE apart, so a deal that solves itself is seen card by card. Worked out here, without the page, so that tests
// can check it; board.js moves the cards and plays the sounds.

/** ms a card takes to slide to its place (board.css: `transition: transform 0.23s`). */
export const SLIDE = 230;
/** ms between two cards going home by themselves: each starts when the one before has (almost) landed. */
export const HOME_PACE = 250;
/** ms after a card's slide is due to end that it has surely landed: a browser starts a slide at its next frame, not
 * when it is set (the win shows after this, never on a card still sliding). */
export const LANDED = 80;

/**
 * The schedule of an update's events, in ms from the update:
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
