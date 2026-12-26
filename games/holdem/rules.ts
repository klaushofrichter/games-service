// Texas Hold'em on a night train (D-468), with fixed or free bets. Hole cards and the deck never leave the host except to their owner;
// the board shows shared cards, bets and the pot, and reveals hands only at showdown.
import { count, defineGame, list, mostAward, type GameAward, type GameContext, type GameEvent, type SeatInfo } from "../../packages/sdk/src/index.ts";
import { bestHand, compareScores, newDeck, RANKS, shuffle, type Card } from "../../packages/sdk/src/cards.ts";
import { think } from "./ai/agent.ts";
import { CHARACTER_IDS, type CharacterId } from "./ai/characters.ts";
import { FACES, pictureFor, portraitFor } from "./people.ts";
import { beside, inWords, why, withA } from "./words.ts";
import { blindAt, legLeft, legOf, legsFor, partsOf } from "./journey.ts";

export const STREETS = ["preflop", "flop", "turn", "river"] as const;

export interface Winner {
  seat: number;
  amount: number;
  hand: string | null;
  /** The hand in words ("pair of sevens"), and why it won ("beats Mia's pair of sixes"). */
  says?: string;
  why?: string;
  /** The five cards that won, for the board to light up. */
  best?: Card[];
  /** Has the best hand of all with others, who share with them; or a better hand than theirs had no part in this pot. */
  equal?: boolean;
  side?: boolean;
  /** What tells the hand from another winner's of the same name ("a ten"). */
  beside?: string;
}

/** One pot of a showdown, for the explanation: who paid what into it, who could win it, and who did. */
export interface Pot {
  amount: number;
  paid: Record<number, number>;
  /** What a player had to put in altogether to take part, and who was all in with exactly that. */
  upTo: number;
  allIn: number[];
  can: number[]; // did not fold and paid enough, the best hand first
  won: Record<number, number>;
  says: string;
  why: string;
}

export interface State {
  phase: "betting" | "handOver";
  street: number;
  hand: number;
  hands: number;
  smallBet: number; // the bet of this leg of the journey: it goes up at the stations
  baseBet: number; // the setting: the first leg's
  /** Free bets: any amount up to all one's points; else each bet has the leg's fixed size. */
  free: boolean;
  /** The phones show what a hand may become (a setting). */
  help: boolean;
  /** The journey's legs (1: the bets never go up). */
  legs: number;
  turnMs: number;
  nextMs: number;
  seats: number[]; // seated players, clockwise around the table (aroundTable), not by seat number
  names: Record<number, string>;
  stacks: Record<number, number>;
  dealer: number;
  deck: Card[];
  holes: Record<number, Card[]>;
  board: Card[];
  dealt: number[]; // players in this hand
  inHand: number[]; // dealt and not folded
  allIn: Record<number, boolean>;
  contrib: Record<number, number>; // put into the pot this hand
  roundBet: Record<number, number>; // put in on this street
  currentBet: number;
  bets: number; // bets and raises on this street (fixed bets: capped at 4)
  minRaise: number; // free bets: a raise goes up by at least this much
  needToAct: number[];
  /** Seats that may only call on this street: they had acted before a short all-in, which reopens no raising. */
  callOnly: number[];
  toAct: number | null;
  lastAction: { seat: number; action: string; amount: number } | null;
  result: { winners: Winner[]; shown: Record<number, Card[]>; byFold: boolean; back?: { seat: number; amount: number }; pots?: Pot[] } | null; // back: what nobody matched
  over: boolean;
  /** The result stays until somebody asks for the next hand (paused at the table, or the setting says wait). */
  held: boolean;
  /** A sign says which bets count from now on, before the first hand and at every station: nobody acts until it is gone. */
  sign: boolean;
  /** How long it stays (0: until somebody takes it away). */
  signMs: number;
  /** People who are ready to go on, while the sign or the result waits: with all of them it does. */
  ready: number[];
  /** The big blind's seat this hand. */
  bb: number;
  /** After the hand everybody's cards are shown, folded ones too (a setting). */
  reveal: boolean;
  /** What everybody saw this hand, in order: the AI players read it as people do, and the phones show it. */
  log: { seat: number; street: number; action: string; to: number; pot: number }[];
  /** What everybody could count so far (the Detective does). */
  habits: Record<number, Habits>;
  /** Seats that showed their cards of their own free will after the hand. */
  showed: number[];
  /** Each AI player's character, set as it sits down and kept for the whole game (D-468). */
  characters: Record<number, CharacterId>;
  /** Everybody's picture (people.ts), each used once: an AI player gets one as it sits down, a person may choose one. */
  faces: Record<number, string>;
  /** Counted during the game for the statistics window (D-140). */
  stats: Record<number, SeatStats>;
  /** Everybody's points before the first hand and after each one, in the order of `seats`: the journey's curves at the end. */
  trail: number[][];
  /** Who has no points left → after which hand: whoever lasted longer stands higher. */
  outAfter: Record<number, number>;
}

export interface SeatStats {
  peak: number; // most points held at once
  biggestPot: number; // the most won in one hand
  handsWon: number;
  raises: number; // bets and raises
  folds: number;
  allIns: number;
  bestHand: { score: number[]; name: string } | null; // the best hand shown at a showdown
  low: number; // fewest points after a hand
  rise: number; // the most points won back after being below the points they began with
  badLuck: { score: number[]; name: string } | null; // the best hand that won nothing
  river: number; // hands won with the last card: before it somebody else was ahead
  unasked: number; // hands won because everybody else folded
  called: number; // showdowns won by calling somebody else's last bet
}
export interface Habits {
  hands: number; // dealt in
  played: number; // of these, played on of their own will before the flop
  raised: number; // of these, raised before the flop
  turns: number; // decisions after the flop
  bets: number; // of these, a bet or a raise
  faced: number; // bets they had to answer, on any street
  gave: number; // of these, folded
  facedLate: number; // bets they had to answer after the flop
  gaveLate: number; // of these, folded
}
const noHabits = (): Habits => ({ hands: 0, played: 0, raised: 0, turns: 0, bets: 0, faced: 0, gave: 0, facedLate: 0, gaveLate: 0 });
const noStats = (points: number): SeatStats => ({ peak: points, biggestPot: 0, handsWon: 0, raises: 0, folds: 0, allIns: 0, bestHand: null, low: points, rise: 0, badLuck: null, river: 0, unasked: 0, called: 0 });

const sum = (r: Record<number, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const betSize = (s: State) => (s.free ? s.smallBet : s.street < 2 ? s.smallBet : s.smallBet * 2);
export const pot = (s: State) => sum(s.contrib);

/**
 * The seats clockwise around the table, seen from above: seat numbers do not go around it (with six and eight seats the
 * short sides come last), and on each side they count the other way.
 */
export function aroundTable(seats: Pick<SeatInfo, "seat" | "edge">[]): number[] {
  const side = (x: Pick<SeatInfo, "edge">) => ["south", "west", "north", "east"].indexOf(x.edge ?? "south");
  return [...seats].sort((a, b) => side(a) - side(b) || b.seat - a.seat).map((x) => x.seat);
}

/** Next seat clockwise after `from` that satisfies `ok`. */
function nextSeat(s: State, from: number, ok: (seat: number) => boolean): number | null {
  const order = s.seats;
  const start = order.indexOf(from);
  for (let k = 1; k <= order.length; k++) {
    const seat = order[(start + k + order.length) % order.length];
    if (ok(seat)) return seat;
  }
  return null;
}

function pay(s: State, seat: number, amount: number): number {
  const paid = Math.min(amount, s.stacks[seat]);
  s.stacks[seat] -= paid;
  s.roundBet[seat] = (s.roundBet[seat] ?? 0) + paid;
  s.contrib[seat] = (s.contrib[seat] ?? 0) + paid;
  if (s.stacks[seat] === 0 && !s.allIn[seat]) {
    s.allIn[seat] = true;
    if (paid > 0 && s.stats[seat]) s.stats[seat].allIns++;
  }
  return paid;
}

const clone = (s: State): State => ({
  ...s,
  stacks: { ...s.stacks },
  holes: { ...s.holes },
  allIn: { ...s.allIn },
  contrib: { ...s.contrib },
  roundBet: { ...s.roundBet },
  board: [...s.board],
  deck: [...s.deck],
  dealt: [...s.dealt],
  inHand: [...s.inHand],
  needToAct: [...s.needToAct],
  callOnly: [...s.callOnly],
  log: [...s.log],
  habits: Object.fromEntries(Object.entries(s.habits).map(([k, v]) => [k, { ...v }])),
  showed: [...s.showed],
  trail: [...s.trail],
  outAfter: { ...s.outAfter },
  stats: Object.fromEntries(Object.entries(s.stats).map(([k, v]) => [k, { ...v }])),
});

function startHand(prev: State, ctx: GameContext): { state: State; events: GameEvent[] } {
  const s = clone(prev);
  const players = s.seats.filter((x) => s.stacks[x] > 0);
  if (players.length < 2 || s.hand >= s.hands) return { state: { ...s, over: true, phase: "handOver", toAct: null }, events: [{ name: "gameOver" }] };
  s.hand += 1;
  const legBefore = legOf(s.hand - 1, s.hands, s.legs), leg = legOf(s.hand, s.hands, s.legs);
  s.smallBet = blindAt(s.baseBet, leg);
  s.log = [];
  s.showed = [];
  s.dealer = s.hand === 1 ? players[0] : nextSeat(s, s.dealer, (x) => s.stacks[x] > 0)!;
  s.deck = shuffle(newDeck(), ctx.random);
  s.dealt = players;
  for (const x of players) if (s.habits[x]) s.habits[x].hands++;
  s.inHand = [...players];
  s.holes = {};
  s.board = [];
  s.allIn = {};
  s.contrib = {};
  s.roundBet = {};
  s.street = 0;
  s.result = null;
  s.held = false;
  s.sign = false;
  s.ready = [];
  s.toAct = null;
  s.lastAction = null;
  s.phase = "betting";
  // Deal two cards each, starting left of the dealer.
  let seat = s.dealer;
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < players.length; k++) {
      seat = nextSeat(s, seat, (x) => players.includes(x))!;
      (s.holes[seat] ??= []).push(s.deck.shift()!);
    }
  }
  const headsUp = players.length === 2;
  const sb = headsUp ? s.dealer : nextSeat(s, s.dealer, (x) => players.includes(x))!;
  const bb = nextSeat(s, sb, (x) => players.includes(x))!;
  pay(s, sb, Math.floor(s.smallBet / 2));
  pay(s, bb, s.smallBet);
  s.currentBet = s.smallBet;
  s.bets = 1;
  s.minRaise = s.smallBet;
  s.needToAct = players.filter((x) => !s.allIn[x]);
  s.callOnly = [];
  // Only one player can still act, everyone else all-in from the blinds: they only have to match the most anyone else
  // put in (a big blind all-in for less than the blind asks no more than it has), never what nobody can win.
  if (s.needToAct.length === 1) {
    const x = s.needToAct[0];
    const most = Math.max(0, ...players.filter((y) => y !== x).map((y) => s.roundBet[y] ?? 0));
    s.currentBet = Math.min(s.currentBet, Math.max(most, s.roundBet[x] ?? 0));
  }
  s.bb = bb;
  const station = s.hand > 1 && leg > legBefore, started = { name: "handStarted", data: { hand: s.hand, dealer: s.dealer, sb, bb, ...(station ? { station: leg } : {}) } };
  // The sign with the bets waits for a person; AI players alone go on.
  if ((station || s.hand === 1) && someone(ctx)) {
    s.sign = true;
    if (s.signMs > 0) ctx.setTimer("sign", s.signMs);
    return { state: s, events: [started] };
  }
  return begin(s, ctx, [started]);
}

/** The cards are dealt and the betting begins (`s` is this move's own copy). */
function begin(s: State, ctx: GameContext, events: GameEvent[]): { state: State; events: GameEvent[] } {
  s.sign = false;
  s.ready = [];
  events = [...events, { name: "dealt" }];
  // Blinds can put everyone (or all but one, already matched) all-in: deal the board and show down.
  const open = s.needToAct.filter((x) => (s.roundBet[x] ?? 0) < s.currentBet || s.needToAct.length > 1);
  if (!open.length) {
    const r = finishHand(s, ctx, false);
    return { state: r.state, events: [...events, ...r.events] };
  }
  s.toAct = nextSeat(s, s.bb, (x) => s.needToAct.includes(x));
  if (s.turnMs > 0) ctx.setTimer("turn", s.turnMs);
  return { state: s, events };
}

/** The people the table waits for: those who still play, or everybody if none of them does. */
function people(s: State, ctx: GameContext): number[] {
  const all = ctx.seats.filter((x) => x.kind === "human").map((x) => x.seat), playing = all.filter((x) => !isOut(s, x));
  return playing.length ? playing : all;
}
/** No points left and nothing in a pot: known as soon as the hand is over. */
const isOut = (s: State, seat: number) => s.stacks[seat] === 0 && !(s.phase === "betting" && s.dealt.includes(seat));
/** What waits goes on: the sign to the deal, the result to the next hand. */
function onward(s: State, ctx: GameContext) {
  ctx.clearTimer(s.sign ? "sign" : "next");
  return s.sign ? begin(clone(s), ctx, []) : startHand(s, ctx);
}
const someone = (ctx: GameContext) => ctx.seats.some((x) => x.kind === "human");

/**
 * What a player bet beyond what anybody else put in was never at stake: it goes back before the pot is shared out, and
 * counts neither as won nor as part of the pot (D-477).
 */
function giveBack(s: State): { seat: number; amount: number } | undefined {
  const [most, next] = Object.entries(s.contrib).map(([k, amount]) => ({ seat: Number(k), amount })).sort((a, b) => b.amount - a.amount);
  if (!most || !s.inHand.includes(most.seat)) return undefined;
  const amount = most.amount - (next?.amount ?? 0);
  if (amount <= 0) return undefined;
  s.contrib[most.seat] -= amount;
  s.stacks[most.seat] += amount;
  return { seat: most.seat, amount };
}

function awardPots(s: State): { winners: Winner[]; pots: Pot[] } {
  // Side pots: one layer per distinct contribution level.
  const levels = [...new Set(Object.values(s.contrib))].filter((x) => x > 0).sort((a, b) => a - b);
  const won: Record<number, number> = {};
  const hands: Record<number, ReturnType<typeof bestHand>> = {};
  for (const x of s.inHand) hands[x] = bestHand([...s.holes[x], ...s.board]);
  for (const x of s.inHand) {
    const st = s.stats[x];
    if (st && (!st.bestHand || compareScores(hands[x].score, st.bestHand.score) > 0)) st.bestHand = { score: hands[x].score, name: hands[x].name };
  }
  let prev = 0;
  let lastWinners: number[] = [];
  const pots: Pot[] = [], short = (x: number) => s.names[x].replace(/ \(AI\)$/, "");
  for (const level of levels) {
    let amount = 0;
    for (const c of Object.values(s.contrib)) amount += Math.max(0, Math.min(c, level) - prev);
    const eligible = s.inHand.filter((x) => (s.contrib[x] ?? 0) >= level);
    let winners = lastWinners;
    if (eligible.length) {
      const best = eligible.reduce((b, x) => (compareScores(hands[x].score, hands[b].score) > 0 ? x : b), eligible[0]);
      winners = eligible.filter((x) => compareScores(hands[x].score, hands[best].score) === 0);
    }
    // Split evenly; odd chips go to the first winner left of the dealer.
    const n = s.seats.length;
    const leftOfDealer = (x: number) => (s.seats.indexOf(x) - s.seats.indexOf(s.dealer) - 1 + 2 * n) % n;
    const ordered = [...winners].sort((a, b) => leftOfDealer(a) - leftOfDealer(b));
    const share = Math.floor(amount / winners.length);
    // The same players can win it as the layer before (or none): it belongs to that pot.
    let p = pots.at(-1);
    if (!p || (eligible.length && eligible.length !== p.can.length)) {
      const can = [...eligible].sort((x, y) => compareScores(hands[y].score, hands[x].score)), best = hands[can[0]], next = can.find((x) => compareScores(best.score, hands[x].score) > 0);
      pots.push((p = { amount: 0, paid: {}, upTo: level, allIn: [], can, won: {}, says: withA(inWords(best.score)), why: next === undefined ? "" : why(best, hands[next], short(next)) }));
    }
    p.amount += amount;
    if (eligible.length) (p.upTo = level), (p.allIn = eligible.filter((x) => s.allIn[x] && s.contrib[x] === level));
    for (const [k, c] of Object.entries(s.contrib)) if (c > prev) p.paid[Number(k)] = (p.paid[Number(k)] ?? 0) + Math.min(c, level) - prev;
    for (const [i, w] of ordered.entries()) {
      const gets = share + (i < amount - share * winners.length ? 1 : 0);
      won[w] = (won[w] ?? 0) + gets;
      p.won[w] = (p.won[w] ?? 0) + gets;
    }
    lastWinners = winners;
    prev = level;
  }
  for (const [seat, amount] of Object.entries(won)) s.stacks[Number(seat)] += amount;
  // The most first; why: against the best hand that is worse, whether it won a side pot or nothing.
  const byHand = [...s.inHand].sort((x, y) => compareScores(hands[y].score, hands[x].score));
  const top = s.inHand.filter((x) => s.inHand.every((y) => compareScores(hands[x].score, hands[y].score) >= 0));
  const winners = Object.entries(won).map(([k, amount]) => {
    const seat = Number(k), h = hands[seat], card = Object.keys(won).map((x) => beside(h, hands[Number(x)])).find(Boolean), equal = top.length > 1 && top.includes(seat), lost = byHand.find((x) => compareScores(h.score, hands[x].score) > 0);
    return { seat, amount, hand: h.name, best: h.cards, says: withA(inWords(h.score)), ...(card && { beside: card }), ...(equal && { equal }), ...(!top.includes(seat) && { side: true }), why: equal ? "equal hands share the pot" : lost !== undefined ? why(h, hands[lost], short(lost)) : "" };
  }).sort((x, y) => y.amount - x.amount);
  return { winners, pots };
}

function finishHand(s: State, ctx: GameContext, byFold: boolean): { state: State; events: GameEvent[] } {
  ctx.clearTimer("turn");
  const back = giveBack(s);
  let winners: Winner[], pots: Pot[] | undefined;
  const shown: Record<number, Card[]> = {};
  if (byFold) {
    const w = s.inHand[0];
    const amount = pot(s);
    s.stacks[w] += amount;
    winners = [{ seat: w, amount, hand: null, why: "everybody else folded" }];
  } else {
    while (s.board.length < 5) s.board.push(s.deck.shift()!);
    ({ winners, pots } = awardPots(s));
    for (const x of s.inHand) shown[x] = s.holes[x];
  }
  s.result = { winners, shown, byFold, ...(back && { back }), ...(pots && { pots }) };
  tally(s, winners, byFold);
  for (const w of winners) {
    const st = s.stats[w.seat];
    if (!st) continue;
    st.handsWon++;
    st.biggestPot = Math.max(st.biggestPot, w.amount);
  }
  for (const x of s.seats) {
    const st = s.stats[x], has = s.stacks[x];
    if (has === 0 && s.dealt.includes(x)) s.outAfter[x] = s.hand;
    if (!st) continue;
    st.peak = Math.max(st.peak, has);
    st.low = Math.min(st.low, has);
    if (st.low < s.trail[0][s.seats.indexOf(x)]) st.rise = Math.max(st.rise, has - st.low);
  }
  s.trail.push(s.seats.map((x) => s.stacks[x]));
  s.ready = [];
  s.phase = "handOver";
  s.toAct = null;
  s.needToAct = [];
  // With a person at the table the result may wait for them; AI players alone go on.
  s.held = s.nextMs === 0 && someone(ctx);
  if (!s.held) ctx.setTimer("next", s.nextMs || 5000);
  return { state: s, events: [{ name: byFold ? "wonByFold" : "showdown", data: { winners, board: s.board } }] };
}

/** What the awards count at the end of a hand. */
function tally(s: State, winners: Winner[], byFold: boolean): void {
  const won = winners.map((w) => w.seat);
  if (byFold) { for (const x of won) if (s.stats[x]) s.stats[x].unasked++; return; }
  const best = (x: number, n: number) => bestHand([...s.holes[x], ...s.board.slice(0, n)]).score, ahead = (n: number) => s.inHand.filter((x) => s.inHand.every((y) => compareScores(best(x, n), best(y, n)) >= 0));
  // Side pots aside: who had the best hand of all, and who had it before the last card.
  const first = ahead(5), before = ahead(4), last = [...s.log].reverse().find((l) => l.action === "bet" || l.action === "raise");
  for (const x of s.inHand) {
    const st = s.stats[x];
    if (!st) continue;
    if (first.includes(x) && !before.includes(x)) st.river++;
    if (won.includes(x)) { if (last && last.seat !== x && s.inHand.includes(last.seat) && !won.includes(last.seat) && s.log.some((l) => l.seat === x && l.action === "call" && l.street === last.street)) st.called++; continue; }
    const h = bestHand([...s.holes[x], ...s.board]);
    if (!st.badLuck || compareScores(h.score, st.badLuck.score) > 0) st.badLuck = { score: h.score, name: h.name };
  }
}

/** After an action: end the hand, move to the next street, or pass the turn. */
function advance(s: State, ctx: GameContext, events: GameEvent[]): { state: State; events: GameEvent[] } {
  if (s.inHand.length === 1) {
    const r = finishHand(s, ctx, true);
    return { state: r.state, events: [...events, ...r.events] };
  }
  s.needToAct = s.needToAct.filter((x) => s.inHand.includes(x) && !s.allIn[x]);
  if (s.needToAct.length) {
    s.toAct = nextSeat(s, s.toAct ?? s.dealer, (x) => s.needToAct.includes(x));
    if (s.turnMs > 0) ctx.setTimer("turn", s.turnMs);
    return { state: s, events };
  }
  // Street complete.
  const canStillBet = s.inHand.filter((x) => !s.allIn[x]).length;
  if (s.street === 3 || canStillBet <= 1) {
    const r = finishHand(s, ctx, false);
    return { state: r.state, events: [...events, ...r.events] };
  }
  s.street += 1;
  s.board.push(...s.deck.splice(0, s.street === 1 ? 3 : 1));
  s.roundBet = {};
  s.currentBet = 0;
  s.bets = 0;
  s.minRaise = s.smallBet;
  s.needToAct = s.inHand.filter((x) => !s.allIn[x]);
  s.callOnly = [];
  s.toAct = nextSeat(s, s.dealer, (x) => s.needToAct.includes(x));
  if (s.turnMs > 0) ctx.setTimer("turn", s.turnMs);
  return { state: s, events: [...events, { name: "street", data: { street: STREETS[s.street], board: s.board } }] };
}

export function legalActions(s: State, seat: number) {
  if (s.phase !== "betting" || s.toAct !== seat) return null;
  const toCall = s.currentBet - (s.roundBet[seat] ?? 0);
  const stack = s.stacks[seat];
  // A raise needs somebody who can still answer it.
  const canRaise = (s.free || s.bets < 4) && stack > toCall && !s.callOnly.includes(seat) && s.inHand.some((x) => x !== seat && !s.allIn[x]);
  // Free bets: from the smallest raise to everything; `to` counts what lies before the player on this street.
  const mine = s.roundBet[seat] ?? 0, most = mine + stack;
  const least = Math.min(s.currentBet + s.minRaise, most);
  return {
    fold: toCall > 0,
    check: toCall === 0,
    call: toCall > 0 ? Math.min(toCall, stack) : null,
    raise: canRaise ? (s.free ? least - mine : Math.min(toCall + betSize(s), stack)) : null,
    free: canRaise && s.free ? { min: least, max: most } : null,
    raiseKind: s.currentBet === 0 ? "bet" : "raise",
  };
}

function act(prev: State, seat: number, action: string, ctx: GameContext, to?: unknown) {
  const legal = legalActions(prev, seat);
  if (!legal) return { reject: prev.phase !== "betting" ? "wait for the next hand" : `it is ${prev.names[prev.toAct!]}'s turn` };
  const s = clone(prev);
  const toCall = s.currentBet - (s.roundBet[seat] ?? 0);
  let amount = 0;
  switch (action) {
    case "fold":
      if (!legal.fold) return { reject: "nothing to call, you can check" };
      s.inHand = s.inHand.filter((x) => x !== seat);
      if (s.stats[seat]) s.stats[seat].folds++;
      break;
    case "check":
      if (!legal.check) return { reject: `${toCall} to call` };
      break;
    case "call":
      if (legal.call === null) return { reject: "nothing to call" };
      amount = pay(s, seat, toCall);
      break;
    case "raise":
    case "bet": {
      if (legal.raise === null) return { reject: !s.free && s.bets >= 4 ? "betting is capped this round" : s.callOnly.includes(seat) ? "a short all-in reopens no raising: call or fold" : "not enough points to raise" };
      let put = toCall + betSize(s);
      if (legal.free) {
        // Without an amount it is the smallest one.
        const want = to === undefined ? legal.free.min : to;
        if (typeof want !== "number" || !Number.isInteger(want)) return { reject: "choose a whole number of points" };
        if (want < legal.free.min) return { reject: `at least ${legal.free.min}` };
        if (want > legal.free.max) return { reject: `you have ${s.stacks[seat]}` };
        put = want - (s.roundBet[seat] ?? 0);
      }
      amount = pay(s, seat, put);
      if (s.stats[seat]) s.stats[seat].raises++;
      const now = s.roundBet[seat];
      if (now > s.currentBet) {
        const increase = now - s.currentBet;
        s.currentBet = now;
        // Free bets: only a full raise opens the betting again. Fixed ones: half a bet is enough.
        if (s.free ? increase >= prev.minRaise : increase * 2 >= betSize(s)) {
          s.minRaise = Math.max(s.minRaise, increase);
          // A full raise (or an all-in of at least half a bet): it counts toward the cap and
          // everyone else still in the hand must answer it.
          s.bets += 1;
          s.needToAct = s.inHand.filter((x) => x !== seat && !s.allIn[x]);
          s.callOnly = [];
        } else {
          // A short all-in is treated as a call: players who already acted only have to match it, and may not
          // raise again on it (those still to act keep their options).
          const acted = s.inHand.filter((x) => x !== seat && !s.allIn[x] && !prev.needToAct.includes(x));
          s.callOnly = [...new Set([...s.callOnly, ...acted])];
          s.needToAct = s.inHand.filter((x) => x !== seat && !s.allIn[x] && (s.roundBet[x] ?? 0) < now);
        }
      }
      break;
    }
    default:
      return { reject: `unknown action ${action}` };
  }
  s.needToAct = s.needToAct.filter((x) => x !== seat);
  s.toAct = seat;
  s.lastAction = { seat, action: action === "raise" && prev.currentBet === 0 ? "bet" : action === "bet" && prev.currentBet > 0 ? "raise" : action, amount };
  const h = s.habits[seat];
  if (h && toCall > 0) h.faced++, action === "fold" && h.gave++;
  if (h && toCall > 0 && s.street > 0) h.facedLate++, action === "fold" && h.gaveLate++;
  if (h && s.street > 0) h.turns++, (action === "bet" || action === "raise") && h.bets++;
  if (s.street === 0 && h) {
    const did = (what: (a: string) => boolean) => s.log.some((l) => l.seat === seat && what(l.action));
    const plays = (a: string) => a === "call" || a === "bet" || a === "raise", raises = (a: string) => a === "bet" || a === "raise";
    if (plays(s.lastAction.action) && !did(plays)) h.played++;
    if (raises(s.lastAction.action) && !did(raises)) h.raised++;
  }
  s.log.push({ seat, street: s.street, action: s.lastAction.action, to: s.roundBet[seat] ?? 0, pot: pot(prev) });
  return advance(s, ctx, [{ name: "action", data: s.lastAction }]);
}

export default defineGame<State>({
  setup(ctx, settings) {
    const seats = aroundTable(ctx.seats);
    const start = Number(settings.startPoints ?? 500);
    const s = {
      phase: "betting",
      street: 0,
      hand: 0,
      hands: Number(settings.hands ?? 20),
      smallBet: Number(settings.smallBet ?? 10),
      baseBet: Number(settings.smallBet ?? 10),
      free: settings.betting === "free",
      help: settings.help !== false,
      legs: settings.stations === false ? 1 : legsFor(Number(settings.hands ?? 20)),
      turnMs: Number(settings.turnSeconds ?? 30) * 1000,
      nextMs: Number(settings.showdownSeconds ?? 8) * 1000,
      signMs: Number(settings.signSeconds ?? 0) * 1000,
      sign: false,
      ready: [],
      bb: seats[0],
      reveal: settings.showFolded === true,
      seats,
      names: Object.fromEntries(ctx.seats.map((x) => [x.seat, x.name])),
      stacks: Object.fromEntries(seats.map((x) => [x, start])),
      dealer: seats[seats.length - 1],
      deck: [],
      holes: {},
      board: [],
      dealt: [],
      inHand: [],
      allIn: {},
      contrib: {},
      roundBet: {},
      currentBet: 0,
      bets: 0,
      minRaise: 0,
      needToAct: [],
      callOnly: [],
      toAct: null,
      lastAction: null,
      result: null,
      over: false,
      held: false,
      log: [],
      habits: Object.fromEntries(seats.map((x) => [x, noHabits()])),
      showed: [],
      characters: {},
      faces: {},
      stats: Object.fromEntries(seats.map((x) => [x, noStats(start)])),
      trail: [seats.map(() => start)],
      outAfter: {},
    } as State;
    // Every person begins with a picture of their own; they may choose another one, or their first letter.
    for (const x of ctx.seats) if (x.kind === "human") s.faces[x.seat] = portraitFor(Object.values(s.faces), ctx.random, x.name);
    return startHand(s, ctx).state;
  },

  onIntent(s, seat, intent, ctx) {
    if (s.over) return { reject: "the game is over" };
    if (!s.seats.includes(seat)) return { reject: "you are not at this table" };
    const p = (intent.payload ?? {}) as Record<string, unknown>;
    // Not moves (quietIntents): who sits here, a look at one's cards, and cards shown after the hand.
    if (intent.name === "sit") {
      // An AI player says which character it is, once: a change in the settings waits for the next game.
      if (ctx.seats.find((x) => x.seat === seat)?.kind !== "ai") return { reject: "only an AI player has a character" };
      if (s.characters[seat]) return { reject: "you sit here already" };
      if (!CHARACTER_IDS.includes(p.character as CharacterId)) return { reject: "nobody of that name is on the train" };
      const face = pictureFor(p.character as CharacterId, s.names[seat], seat, Object.values(s.faces));
      return { state: { ...s, characters: { ...s.characters, [seat]: p.character as CharacterId }, faces: { ...s.faces, [seat]: face } } };
    }
    if (intent.name === "face") {
      if (s.characters[seat]) return { reject: "an AI player keeps its picture" };
      if (p.face !== null && !FACES.includes(p.face as string)) return { reject: "there is no such picture" };
      const { [seat]: _old, ...others } = s.faces;
      const holder = Object.entries(others).find(([, f]) => f === p.face)?.[0];
      if (holder !== undefined) {
        // An AI player gives its picture up to a person and takes another one; people keep theirs.
        const x = Number(holder), who = s.characters[x];
        if (!who) return { reject: "somebody else has this picture" };
        others[x] = pictureFor(who, s.names[x], x, Object.values(others));
      }
      return { state: { ...s, faces: p.face === null ? others : { ...others, [seat]: p.face as string } } };
    }
    // "go" (the sign) and "next" (the result): one person is ready, on their phone or their own remote board; it goes on when
    // all are. "onward": a tap on the table's board, for everybody.
    if (intent.name === "go" || intent.name === "next" || intent.name === "onward") {
      if (intent.name === "go" ? !s.sign : intent.name === "next" ? s.phase !== "handOver" : !s.sign && s.phase !== "handOver") return { reject: intent.name === "go" ? "the hand has begun already" : "the hand is not over yet" };
      if (intent.name === "onward") return onward(s, ctx);
      if (s.ready.includes(seat)) return { reject: "you are ready already" };
      const ready = [...s.ready, seat];
      return people(s, ctx).every((x) => ready.includes(x)) ? onward(s, ctx) : { state: { ...s, ready } };
    }
    if (intent.name === "pause") {
      if (s.phase !== "handOver") return { reject: "the hand is not over yet" };
      ctx.clearTimer("next");
      return { state: { ...s, held: true } };
    }
    if (intent.name === "rule") {
      // Some settings may change while the game runs (the board's settings): how long a decision, a result and the sign may
      // take, and whether folded cards are shown.
      const whole = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
      if (p.turnSeconds !== undefined) {
        if (!whole(p.turnSeconds, 120)) return { reject: "0 to 120 seconds" };
        const turnMs = (p.turnSeconds as number) * 1000;
        if (s.toAct !== null) turnMs ? ctx.setTimer("turn", turnMs) : ctx.clearTimer("turn");
        return { state: { ...s, turnMs } };
      }
      if (p.signSeconds !== undefined) {
        if (!whole(p.signSeconds, 120)) return { reject: "0 to 120 seconds" };
        const signMs = (p.signSeconds as number) * 1000;
        if (s.sign) signMs ? ctx.setTimer("sign", signMs) : ctx.clearTimer("sign");
        return { state: { ...s, signMs } };
      }
      if (p.showFolded !== undefined) return typeof p.showFolded === "boolean" ? { state: { ...s, reveal: p.showFolded } } : { reject: "yes or no" };
      if (!whole(p.showdownSeconds, 60)) return { reject: "0 to 60 seconds" };
      return { state: { ...s, nextMs: (p.showdownSeconds as number) * 1000 } };
    }
    if (intent.name === "peek") {
      if (!s.inHand.includes(seat) || s.phase !== "betting" || s.sign) return { reject: "no cards to look at" };
      return { state: s, events: [{ name: "peek", data: { seat } }] };
    }
    if (intent.name === "show") {
      if (s.phase !== "handOver" || !s.result) return { reject: "you can show your cards when the hand is over" };
      if (!s.holes[seat]) return { reject: "you had no cards" };
      if (s.result.shown[seat] || s.reveal) return { reject: "everybody sees your cards already" };
      return { state: { ...s, showed: [...s.showed, seat], result: { ...s.result, shown: { ...s.result.shown, [seat]: s.holes[seat] } } }, events: [{ name: "shown", data: { seat } }] };
    }
    return act(s, seat, intent.name, ctx, p.to);
  },

  onTimer(s, id, ctx) {
    if (s.over) return { state: s };
    if (id === "next" && s.phase === "handOver") return startHand(s, ctx);
    if (id === "sign" && s.sign) return begin(clone(s), ctx, []);
    if (id === "turn" && s.phase === "betting" && s.toAct !== null) {
      const legal = legalActions(s, s.toAct)!;
      const r = act(s, s.toAct, legal.check ? "check" : "fold", ctx);
      return "reject" in r ? { state: s } : r;
    }
    return { state: s };
  },

  // Another player took over the seat (D-159): the seat's chips and cards stay, the name changes.
  // Their portrait goes with them; a new AI player says who it is.
  onSeatChanged(prev, seat, ctx) {
    // Nobody is left who could ask for the next hand, or take the sign away.
    if (!prev.over && !ctx.seats.some((x) => x.kind === "human" && x.seat !== seat.seat) && seat.kind === "ai") {
      if (prev.phase === "handOver" && prev.held) ctx.setTimer("next", 5000);
      if (prev.sign && !prev.signMs) ctx.setTimer("sign", 5000);
    }
    // Everybody still here was only waiting for the one who left.
    const left = people(prev, ctx).filter((x) => x !== seat.seat || seat.kind === "human"), ready = prev.ready.filter((x) => x !== seat.seat);
    if (!prev.over && ready.length && left.every((x) => ready.includes(x))) ctx.setTimer(prev.sign ? "sign" : "next", 500);
    const { [seat.seat]: _c, ...characters } = prev.characters;
    const { [seat.seat]: _f, ...faces } = prev.faces;
    if (seat.kind === "human") faces[seat.seat] = portraitFor(Object.values(faces), ctx.random, seat.name);
    const habits = { ...prev.habits, [seat.seat]: noHabits() };
    return { state: { ...prev, names: { ...prev.names, [seat.seat]: seat.name }, characters, faces, habits, ready } };
  },

  view(s, seat) {
    return {
      ...publicView(s),
      myCards: s.sign ? [] : s.holes[seat] ?? [],
      myTurn: s.toAct === seat && s.phase === "betting",
      legal: legalActions(s, seat),
      character: s.characters[seat] ?? null,
      strength: !s.sign && s.holes[seat] && s.inHand.includes(seat) ? bestHandName(s.holes[seat], s.board) : null,
      help: s.help,
    };
  },

  boardView(s) {
    return publicView(s);
  },

  isOver(s) {
    if (!s.over) return null;
    const ranked = [...s.seats].sort((a, b) => s.stacks[b] - s.stacks[a] || (s.outAfter[b] ?? 0) - (s.outAfter[a] ?? 0));
    const best = s.stacks[ranked[0]];
    const winners = ranked.filter((x) => s.stacks[x] === best).map((x) => s.names[x]);
    return {
      text: winners.length === 1 ? `${winners[0]} wins with ${count(best, "point")} after ${count(s.hand, "hand")}.` : `${list(winners)} tie with ${count(best, "point")}.`,
      highlights: { winners, hands: s.hand, stacks: Object.fromEntries(s.seats.map((k) => [s.names[k], s.stacks[k]])), journey: endingOf(s) },
      table: {
        columns: ["Player", "Points", "Peak", "Hands won", "Biggest pot", "Bets & raises", "Folds", "Best hand"],
        rows: ranked.map((x) => {
          const st = s.stats[x] ?? noStats(0);
          return [s.names[x], s.stacks[x], st.peak, st.handsWon, st.biggestPot, st.raises, st.folds, st.bestHand?.name ?? "–"];
        }),
      },
      awards: awardsOf(s),
    };
  },

  ai(view, seat, ctx, options) {
    const v = view as SeatView;
    if (!v.character) {
      const own = options.character as CharacterId;
      return { name: "sit", payload: { character: CHARACTER_IDS.includes(own) ? own : CHARACTER_IDS[seat % CHARACTER_IDS.length] } };
    }
    if (!v.myTurn || !v.legal) return null;
    return think(v, seat, () => ctx.random());
  },

  describe({ intent, events }) {
    const e = events?.find((x) => x.name === "action")?.data as State["lastAction"] | undefined;
    if (!e) return intent?.name === "sit" ? { text: `sits down: ${(intent.payload as { character: string }).character}` } : null;
    return { text: e.amount ? `${e.action} ${e.amount}` : e.action };
  },
});

function bestHandName(cards: Card[], board: Card[]) {
  if (!board.length) return cards[0][0] === cards[1][0] ? inWords([1, RANKS.indexOf(cards[0][0]) + 2]) : null;
  return inWords(bestHand([...cards, ...board]).score);
}

/** A shown hand in words; fewer than three shared cards make no hand of five yet. */
function told(cards: Card[], board: Card[]): { says: string; best: Card[]; score: number[] } {
  if (board.length < 3) return { says: cards[0][0] === cards[1][0] ? inWords([1, RANKS.indexOf(cards[0][0]) + 2]) : "", best: [], score: [0] };
  const h = bestHand([...cards, ...board]);
  return { says: inWords(h.score), best: h.cards, score: h.score };
}

/** Where a player stands (1: the most points); points in a pot still count as the player's until the hand is over. */
function placeOf(s: State, seat: number): number {
  const has = (x: number) => s.stacks[x] + (s.phase === "betting" ? s.contrib[x] ?? 0 : 0);
  // Among those who are out, whoever lasted longer.
  return 1 + s.seats.filter((x) => has(x) > has(seat) || (isOut(s, x) && isOut(s, seat) && (s.outAfter[x] ?? 0) > (s.outAfter[seat] ?? 0))).length;
}

/** The blinds of this hand whose players have not acted yet: seat → which one. */
function unanswered(s: State): Record<number, "small" | "big"> {
  if (s.phase !== "betting" || s.street > 0) return {};
  const others = s.dealt.filter((x) => x !== s.bb), sb = s.dealt.length === 2 ? s.dealer : nextSeat(s, s.dealer, (x) => others.includes(x))!;
  return Object.fromEntries(([[sb, "small"], [s.bb, "big"]] as const).filter(([x]) => !s.log.some((l) => l.seat === x)));
}

/** The cards nobody has seen when the hand is over, if the table shows them. */
const unshown = (s: State): Record<number, Card[]> => (s.result && s.reveal ? Object.fromEntries(s.dealt.filter((x) => !s.result!.shown[x]).map((x) => [x, s.holes[x]])) : {});

function publicView(s: State) {
  return {
    phase: s.phase,
    street: STREETS[s.street],
    hand: s.hand,
    hands: s.hands,
    smallBet: s.smallBet,
    dealer: s.dealer,
    // Who paid a blind and has not acted since.
    blinds: unanswered(s),
    board: s.board,
    pot: pot(s),
    toAct: s.toAct,
    currentBet: s.currentBet,
    players: s.seats.map((seat) => ({
      seat,
      name: s.names[seat],
      stack: s.stacks[seat],
      place: placeOf(s, seat),
      out: isOut(s, seat),
      bet: s.roundBet[seat] ?? 0,
      dealt: s.dealt.includes(seat),
      folded: s.dealt.includes(seat) && !s.inHand.includes(seat),
      allIn: !!s.allIn[seat],
      character: s.characters[seat] ?? null,
      face: s.faces[seat] ?? null,
      habits: s.habits[seat],
    })),
    lastAction: s.lastAction,
    log: s.log,
    free: s.free,
    // What everybody at the table can see that the player to act may do: the board lets them bet with their chips.
    may: s.toAct === null ? null : legalActions(s, s.toAct),
    journey: { leg: legOf(s.hand, s.hands, s.legs), legs: s.legs, left: legLeft(s.hand, s.hands, s.legs), next: blindAt(s.baseBet, legOf(s.hand, s.hands, s.legs) + 1), parts: partsOf(s.hands, s.legs, s.baseBet) },
    result: s.result,
    held: s.held,
    sign: s.sign,
    ready: s.ready,
    signSeconds: s.signMs / 1000,
    showFolded: s.reveal,
    // Cards that were not shown at the end of the hand (folded, or the winner's when all others folded), for everybody to see.
    rest: unshown(s),
    turnSeconds: s.turnMs / 1000,
    showdownSeconds: s.nextMs / 1000,
    // A closer look: the hands that were shown, the best first, each with its words and the five cards that make it; then the folded ones.
    showing: s.result ? s.seats.filter((x) => s.result!.shown[x]).map((x) => ({ seat: x, cards: s.result!.shown[x], ...told(s.result!.shown[x], s.board) })).sort((a, b) => compareScores(b.score, a.score)).concat(Object.entries(unshown(s)).map(([x, cards]) => ({ seat: Number(x), cards, ...told(cards, s.board) })).sort((a, b) => Number(s.inHand.includes(b.seat)) - Number(s.inHand.includes(a.seat)) || compareScores(b.score, a.score))).map((h) => ({ ...h, folded: !s.inHand.includes(h.seat) })) : [],
    over: s.over,
    // The end of the journey: how everybody's points went, hand by hand, and what is worth telling.
    ending: s.over ? { trail: s.trail, highlights: highlightsOf(s) } : null,
  };
}

/** For the phones at the end: everybody's place, picture and points, and the way there. */
const endingOf = (s: State) => ({ players: s.seats.map((seat) => ({ seat, name: s.names[seat], face: s.faces[seat] ?? null, stack: s.stacks[seat], place: placeOf(s, seat), out: isOut(s, seat) })), trail: s.trail, parts: partsOf(s.hands, s.legs, s.baseBet) });

/** The best hand shown, and the biggest pot. */
/** The name of a hand's kind, and of the best one of all. */
const kindOf = (h: { name: string; score: number[] }) => (h.score[0] === 8 && h.score[1] === 14 ? "Royal flush" : h.name);
function highlightsOf(s: State): { what: string; value: string; seats: number[] }[] {
  const out: { what: string; value: string; seats: number[] }[] = [], best = s.seats.filter((x) => s.stats[x]?.bestHand).sort((a, b) => compareScores(s.stats[b].bestHand!.score, s.stats[a].bestHand!.score));
  if (best.length) out.push({ what: "Best hand", value: kindOf(s.stats[best[0]].bestHand!).toLowerCase(), seats: best.filter((x) => compareScores(s.stats[x].bestHand!.score, s.stats[best[0]].bestHand!.score) === 0) });
  const most = Math.max(0, ...s.seats.map((x) => s.stats[x]?.biggestPot ?? 0));
  if (most) out.push({ what: "Biggest pot", value: String(most), seats: s.seats.filter((x) => s.stats[x]?.biggestPot === most) });
  return out;
}

export type SeatView = ReturnType<typeof publicView> & { myCards: Card[]; myTurn: boolean; legal: ReturnType<typeof legalActions>; character: CharacterId | null };

/** The statistics window's awards (D-140): who stood out; an award nobody or everybody would get is left out. */
function awardsOf(s: State): GameAward[] {
  const by = (f: (st: SeatStats) => number) => s.seats.map((seat) => ({ seat, score: f(s.stats[seat] ?? noStats(0)) }));
  const shown = s.seats.filter((x) => s.stats[x]?.bestHand);
  let best: GameAward | null = null;
  if (shown.length >= 1) {
    const top = shown.reduce((b, x) => (compareScores(s.stats[x].bestHand!.score, s.stats[b].bestHand!.score) > 0 ? x : b), shown[0]);
    const holders = shown.filter((x) => compareScores(s.stats[x].bestHand!.score, s.stats[top].bestHand!.score) === 0);
    if (holders.length < s.seats.length) best = { id: "best-of-all", icon: "🃏", title: "Best of All", blurb: "Showed the best hand of the game.", seats: holders, value: kindOf(s.stats[top].bestHand!) };
  }
  // The strongest hand that won nothing: from two pair up, or it was no bad luck.
  const beaten = s.seats.filter((x) => (s.stats[x]?.badLuck?.score[0] ?? 0) >= 2).sort((a, b) => compareScores(s.stats[b].badLuck!.score, s.stats[a].badLuck!.score)), worst = beaten[0] === undefined ? null : s.stats[beaten[0]].badLuck!;
  const unlucky: GameAward | null = worst && { id: "bad-luck", icon: "☂️", title: "Bad Luck", blurb: "Lost with the strongest hand.", seats: beaten.filter((x) => compareScores(s.stats[x].badLuck!.score, worst.score) === 0), value: worst.name };
  return [
    best,
    mostAward({ id: "rich", icon: "💰", title: "Rich", blurb: "Held the most points at any one time." }, by((st) => st.peak), (n) => `${n} points at the peak`),
    mostAward({ id: "best-pot", icon: "🏺", title: "The Best Pot", blurb: "Won the biggest pot of the game." }, by((st) => st.biggestPot), (n) => `${n} points`),
    mostAward({ id: "shark", icon: "🦈", title: "The Shark", blurb: "Won the most hands." }, by((st) => st.handsWon), (n) => count(n, "hand")),
    mostAward({ id: "firestarter", icon: "🔥", title: "Firestarter", blurb: "Bet and raised the most." }, by((st) => st.raises), (n) => count(n, "bet or raise", "bets and raises")),
    mostAward({ id: "careful", icon: "🐢", title: "Careful", blurb: "Folded the most." }, by((st) => st.folds), (n) => count(n, "fold")),
    mostAward({ id: "all-in", icon: "🎲", title: "All In", blurb: "Went all in the most." }, by((st) => st.allIns), (n) => count(n, "time")),
    mostAward({ id: "comeback", icon: "🎢", title: "The Comeback", blurb: "Climbed the furthest after a low." }, by((st) => st.rise), (n) => `${n} points won back`),
    unlucky,
    mostAward({ id: "river", icon: "🌊", title: "Saved by the River", blurb: "Won with the last card most often." }, by((st) => st.river), (n) => count(n, "hand")),
    mostAward({ id: "unasked", icon: "🤫", title: "No Questions Asked", blurb: "Won the most because all others folded." }, by((st) => st.unasked), (n) => count(n, "hand")),
    mostAward({ id: "doubter", icon: "🧐", title: "The Doubter", blurb: "Called the last bet, and was right." }, by((st) => st.called), (n) => count(n, "time")),
  ].filter((a): a is GameAward => a !== null);
}
