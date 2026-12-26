// The places on the way (D-468): all of them made up. A journey of n legs calls at n + 1 of them, the first and the last always.
export const PLACES = ["Port Larkspur", "Moss Bridge", "Silverfir", "Aurora Pass", "Kingsmoor", "Lantern Bay", "Sunrise Terminus"];
/** The place where leg `leg` (0 …) begins; `leg === legs` is the end of the line. */
export const placeAt = (leg, legs) => PLACES[Math.round((Math.min(leg, legs) * (PLACES.length - 1)) / Math.max(1, legs))];
/** What passes the windows, from dusk to sunrise. */
export const SCENES = ["dusk", "snow", "city", "sunrise"];
export const sceneAt = (leg, legs) => (legs < 2 ? "snow" : SCENES[Math.min(3, Math.round((leg * 3) / (legs - 1)))]);

/** The next rise of the bets in a few words ("20 in 3 hands"), or "" if they stay as they are. */
export function upIn(v) {
  const j = v.journey;
  return j.leg + 1 >= j.legs ? "" : j.left ? `${j.next} in ${j.left + 1} hands` : `${j.next} from the next hand`;
}
/** The bets of this part of the journey, in a sentence. */
export const betsNow = (v) => `Blinds ${Math.floor(v.smallBet / 2)} and ${v.smallBet}. ${v.free ? `Bet ${v.smallBet} or more, up to all your points.` : `Bets and raises: ${v.smallBet}, and ${2 * v.smallBet} on the turn and river.`}`;
/** And what comes after it. */
export function betsNext(v) {
  const j = v.journey, hands = (n) => (n === 1 ? "hand" : `${n} hands`);
  if (j.legs < 2) return `The same for all ${hands(v.hands)}.`;
  return j.leg + 1 < j.legs ? `After ${j.left ? hands(j.left + 1) : "this hand"} we reach ${placeAt(j.leg + 1, j.legs)}: the bet goes up to ${j.next}.` : `For the last ${hands(j.left + 1)}.`;
}

/** The whole journey in a sentence, and its parts for a list: { hands, place, bet, now, done }. */
export function journeyOf(v) {
  const { leg, legs, parts = [] } = v.journey, long = parts.map((p) => p.to - p.from + 1), n = legs - 1;
  const every = long.every((x) => x === long[0]) ? `, one after every ${long[0] === 1 ? "hand" : `${long[0]} hands`}` : "";
  return {
    says: n < 1 ? "" : `${v.hands} hands with ${n === 1 ? "one station" : `${n} stations`}${n === 1 ? ` after ${long[0]} hands` : every}.`,
    parts: n < 1 ? [] : parts.map((p, k) => ({ hands: p.from === p.to ? `Hand ${p.from}` : `Hands ${p.from}–${p.to}`, place: placeAt(k, legs), bet: p.bet, now: k === leg, done: k < leg })),
  };
}
