// How the AI players think (D-468). They read only their seat's view, as a person would: their two cards, the board, the
// bets of this hand and what everybody could count so far. They deal the unknown cards many times, each opponent
// hands that fit that player's bets, and weigh what folding, calling and raising bring on average. All eight characters share
// this judgement; the character only leans it a little (characters.ts).
import type { SeatView } from "../rules.ts";
import { CHARACTERS, type Character } from "./characters.ts";
import { evaluate, toNumber } from "../assets/odds.js";

const DEALS = 500;

/** How good two cards are before the flop, 0 to 99 of 100 hands: row the higher rank with column the lower one if of one suit, else turned (two to ace). */
const START = [
  "43000506020103071422273860155109110908041017252944592528631816151213192840476726324676302423202132415671",
  "18314045843634353339455470173031515787434649505262742326344957629455615864697732314048566673966872737880",
  "37374842576775799780838589414851535566748187978588905353586565657782909198929363706571757679869293949895",
  "76818284828687889495969799",
].join("");
export function startStrength(a: number, b: number): number {
  const hi = Math.max(a >> 2, b >> 2), lo = Math.min(a >> 2, b >> 2), at = (a & 3) === (b & 3) ? hi * 13 + lo : lo * 13 + hi;
  return Number(START.slice(at * 2, at * 2 + 2)) / 100;
}

/** What a hand may still become: a flush or a straight one card away, as a gain in strength. */
function promise(cards: number[], n: number): number {
  const suits = [0, 0, 0, 0];
  let mask = 0;
  for (let i = 0; i < n; i++) suits[cards[i] & 3]++, (mask |= 1 << (cards[i] >> 2));
  let v = suits.includes(4) ? 0.22 : 0;
  const low = (mask << 1) | (mask >> 12 & 1); // the ace below the two
  let ways = 0;
  for (let hi = 4; hi <= 13; hi++) { const five = (low >> (hi - 4)) & 31; if (five !== 31 && [30, 29, 27, 23, 15].includes(five)) ways++; }
  return v + (ways > 1 ? 0.18 : ways ? 0.08 : 0);
}

const soft = (x: number) => 1 / (1 + Math.exp(-x));

export function think(v: SeatView, seat: number, random: () => number): { name: string; payload?: { to: number } } {
  const l = v.legal!, me = v.players.find((p) => p.seat === seat)!, who: Character = CHARACTERS[v.character!];
  const mine = v.myCards.map(toNumber), board = v.board.map(toNumber), street = [0, 3, 4, 5].indexOf(board.length), pot = v.pot;
  const others = v.players.filter((p) => p.seat !== seat && p.dealt && !p.folded);
  const known = new Set([...mine, ...board]), rest: number[] = [];
  for (let c = 0; c < 52; c++) if (!known.has(c)) rest.push(c);

  // How a hand stands on this board: the part of all hands it beats, and what it may become.
  const some: number[] = [];
  if (street > 0) {
    for (let k = 0; k < 150; k++) {
      const a = Math.floor(random() * rest.length), b = (a + 1 + Math.floor(random() * (rest.length - 1))) % rest.length;
      some.push(evaluate([rest[a], rest[b], ...board]));
    }
    some.sort((x, y) => x - y);
  }
  const hand = [0, 0, ...board];
  const standing = (a: number, b: number) => {
    if (!street) return startStrength(a, b);
    hand[0] = a; hand[1] = b;
    const x = evaluate(hand);
    let lo = 0, hi = some.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (some[mid] < x) lo = mid + 1; else hi = mid; }
    const s = lo / some.length;
    return street < 3 ? Math.min(1, s + promise(hand, hand.length) * (1 - s)) : s;
  };

  // What each opponent has said with their bets: how likely they would have come this far with a hand.
  const story = others.map((p) => {
    const did = v.log.filter((x) => x.seat === p.seat), h = p.habits;
    // A usual player; for one who counts, this player's own habits, the more of them seen the more they matter.
    const rate = (usual: number, n: number, of: number, sure: number) => (who.counts ? (usual * sure + n) / (sure + of) : usual);
    const joins = rate(0.42, h.played, h.hands, 10), lifts = rate(0.18, h.raised, h.hands, 10), bold = rate(0.33, h.bets, h.turns, 12), gives = rate(0.4, h.gave, h.faced, 14);
    const up = (x: { action: string }) => x.action === "raise" || x.action === "bet";
    // Before the flop: the more raises there were when they raised or called, and the more of their points it took, the
    // fewer hands do it.
    let part = 1, raises = 0;
    for (const x of v.log) {
      if (x.street > 0) break;
      if (x.seat === p.seat && x.action !== "check") {
        const dear = x.to > 0.3 * (p.stack + x.to) ? 0.45 : 1;
        part = Math.min(part, (up(x) ? lifts * [1, 0.4, 0.2, 0.15][Math.min(3, raises)] : joins * [1, 0.7, 0.3, 0.2][Math.min(3, raises)]) * dear);
      }
      if (up(x)) raises++;
    }
    const from = part < 1 ? 1 - part : 0;
    // The latest street counts most: the cards were nearly these.
    const later = did.filter((x) => x.street > 0), bets = later.filter(up).length, calls = later.filter((x) => x.action === "call").length;
    return { p, from, want: bets ? Math.max(0.2, 0.5 + 0.12 * Math.min(3, bets) - (bold - 0.33) * 0.9) : calls ? 0.35 + 0.08 * Math.min(3, calls) : 0, doubt: bets ? Math.min(0.5, Math.max(0.03, 0.18 + (bold - 0.33) * 0.6)) : 0.12, stiff: (gives - 0.4) * 0.8 };
  });
  const fits = (o: (typeof story)[number], a: number, b: number) => {
    let q = o.from ? 0.01 + 0.99 * soft((startStrength(a, b) - o.from) / (0.015 + 0.12 * (1 - o.from))) : 1;
    if (o.want && street) q *= o.doubt + (1 - o.doubt) * soft((standing(a, b) - o.want) / 0.07);
    return who.trust === 1 ? q : q ** who.trust;
  };

  // The unknown cards, dealt many times.
  const deals: { rank: number[]; stands: number[]; mine: number }[] = [];
  const full: number[] = new Array(7);
  for (let k = 0; k < DEALS; k++) {
    const left = [...rest];
    const draw = () => { const i = Math.floor(random() * left.length), c = left[i]; left[i] = left[left.length - 1]; left.pop(); return c; };
    const hands: [number, number][] = [];
    for (const o of story) {
      let a = 0, b = 0;
      for (let t = 0; t < 40; t++) {
        a = draw(); b = draw();
        if (t === 39 || random() < fits(o, a, b)) break;
        left.push(a, b);
      }
      hands.push([a, b]);
    }
    const all = [...board];
    while (all.length < 5) all.push(draw());
    for (let i = 0; i < 5; i++) full[i + 2] = all[i];
    const judge = (a: number, b: number) => ((full[0] = a), (full[1] = b), evaluate(full));
    deals.push({ mine: judge(mine[0], mine[1]), rank: hands.map(([a, b]) => judge(a, b)), stands: hands.map(([a, b]) => standing(a, b)) });
  }

  /** What it brings on average to have `to` before me on this street, the others answering it. */
  const worth = (to: number) => {
    let sum = 0, shares = 0;
    for (const d of deals) {
      let best = d.mine, ties = 1, won = true, more = 0, most = 0;
      story.forEach((o, j) => {
        const owes = Math.max(0, Math.min(to - o.p.bet, o.p.stack));
        if (owes > 0) {
          // They go along with a hand good enough for the price.
          const price = owes / (pot + (to - me.bet) + owes);
          // and a better one when it is about most of what they have.
          const all = owes > 3 * v.smallBet ? 0.3 * (owes / o.p.stack) : 0;
          if (d.stands[j] < Math.min(0.94, 0.1 + price * 1.15 + all + o.stiff)) return;
        }
        more += owes;
        most = Math.max(most, o.p.bet + owes);
        if (d.rank[j] > best) won = false;
        else if (d.rank[j] === best) ties++;
      });
      // Points nobody answers come back.
      const paid = Math.min(to, Math.max(most, me.bet)) - me.bet, share = won ? 1 / ties : 0;
      sum += share * (pot + paid + more) - paid;
      shares += share;
    }
    return { ev: sum / deals.length, share: shares / deals.length };
  };

  const big = v.smallBet, now = Math.min(v.currentBet, me.bet + me.stack), stay = worth(now), cost = now - me.bet;
  // Out of turn order it is harder to get all one's chances are worth; the last street has no more surprises.
  const last = story.every((o) => order(v, o.p.seat) < order(v, seat)), keeps = street === 3 ? 1 : last ? 1 : 0.94;
  const lean = (ev: number, k: number) => ev - (0.06 + who.fear) * k * (k / Math.max(1, me.stack)) + who.whim * pot * (random() * 2 - 1);
  const options: { name: string; to?: number; value: number; ev: number }[] = [];
  options.push(l.check
    ? { name: "check", ev: stay.ev, value: lean(stay.ev * keeps, 0) }
    : { name: "call", ev: stay.ev, value: lean((stay.ev + cost) * keeps - cost, cost) + (street ? 0 : who.join * big) });
  if (l.raise !== null) {
    const sizes = new Set<number>();
    if (l.free) {
      const { min, max } = l.free, base = v.currentBet, whole = pot + (base - me.bet), step = Math.max(1, Math.round(big / 2));
      for (const part of [0, 0.5, 0.75, 1]) sizes.add(Math.min(max, Math.max(min, Math.round((base + whole * part) / step) * step)));
      if (max < base + whole * 1.6) sizes.add(max);
    } else sizes.add(me.bet + l.raise);
    for (const to of sizes) {
      const w = worth(to), k = to - me.bet;
      options.push({ name: "raise", to, ev: w.ev, value: lean(w.ev, k) + who.push * pot + (street ? 0 : who.join * big) });
    }
  }
  if (l.fold) options.push({ name: "fold", ev: 0, value: 0 });
  options.sort((a, b) => b.value - a.value);
  let pick = options[0];
  // A very good hand kept quiet; a bluff that is nearly worth it.
  const quiet = options.find((o) => o.name === "check" || o.name === "call")!, loud = options.find((o) => o.name === "raise");
  if (pick.name === "raise" && street > 0 && street < 3 && stay.share > 0.8 && random() < who.trap) pick = quiet;
  else if (pick.name !== "raise" && loud && stay.share < 0.45 && loud.ev > pick.ev - 0.12 * pot && random() < who.bluff) pick = loud;
  return pick.name === "raise" && l.free ? { name: "raise", payload: { to: pick.to! } } : { name: pick.name };
}

/** The order after the flop: the dealer speaks last. */
function order(v: SeatView, seat: number): number {
  const seats = v.players.map((p) => p.seat), n = seats.length;
  return (seats.indexOf(seat) - seats.indexOf(v.dealer) - 1 + 2 * n) % n;
}
