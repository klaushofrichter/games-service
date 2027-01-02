// Casino: European roulette for up to eight. Everybody bets at the same time; when all are ready (or somebody at the board
// has the wheel spun) the game's chance draws the number, the ball runs, and the bets are paid. Whoever has the most points
// after the last spin wins. The cloth, its bets and what they pay: assets/spots.js.
import { count, defineGame, list, mostAward, type GameAward, type GameContext, type GameEvent, type StepDescription, type StepInfo } from "../../packages/sdk/src/index.ts";
import { planOf, thoughtOf } from "./ai/agent.ts";
import { CLOSING_MS, SPIN_MS } from "./assets/table.js";
import { CHARACTERS, faceFor, FACES, suits, type CharacterId } from "./people.ts";
import { against, colorOf, pays, SPOTS } from "./spots.ts";

export interface Bet { seat: number; spot: string; amount: number }
/** What a finger did on the board, until the player says yes on the phone (Klaus): chips from the tray (`from` null), from one
 *  bet to another, or off the cloth (`to` null). Meanwhile everything stays as it was. */
export interface Ask { id: number; seat: number; from: string | null; to: string | null; amount: number }
interface Player {
  seat: number;
  name: string;
  kind: "human" | "ai";
  /** The picture, "<character>-m" or "-w": one that suits the name; people may choose another, and AI players take their character's. */
  face: string;
  points: number;
  /** What the house has lent; it is taken off at the end. */
  owed: number;
  done: boolean;
  /** What is done with their chips on the board counts at once, without a yes on the phone. */
  free: boolean;
  /** Plays at a board of their own, which nobody else touches. */
  remote: boolean;
  /** The bets of the round before, for "the same again". */
  before: { spot: string; amount: number }[];
  feats: Feats;
  /** An AI player: whether it looks at the table now, and what it is about to do, one step after the other. */
  awake: boolean;
  planned: boolean;
  steps: Step[];
}
/** What an AI player does with its hands: a chip onto the cloth, from one bet to another (`from`), or off it (`to` null). */
export interface Step { from?: string; to: string | null; amount: number }
interface Feats { staked: number; played: number; won: number; streak: number; best: number; biggest: number; hits: number; kinds: Record<string, number>; zero: number; red: number; black: number; out: number; loans: number; low: number; allIn: number }
/** One spin: its number, what it brought everybody, and (`gone`) what it brought players who have left since. */
export interface Round { n: number; net: Record<number, number>; gone?: number }
type Confirm = "auto" | "yes" | "no";
export interface State {
  phase: "bet" | "spin" | "pay" | "over";
  look: string;
  round: number;
  rounds: number;
  minBet: number;
  maxBet: number;
  betMs: number;
  payMs: number;
  start: number;
  credit: boolean;
  players: Player[];
  /** In the order they were placed, one line for each chip put down. */
  bets: Bet[];
  asks: Ask[];
  asked: number;
  /** Whether chips moved on the board need a yes on the phone: always, never, or (Klaus) only when more than one person sits at the table. */
  confirm: Confirm;
  /** The number that is coming, from which every board works out the ball's run. */
  spin: { n: number; seed: number } | null;
  /** What each bet that won brings, itself included. */
  paid: { seat: number; spot: string; back: number }[];
  log: Round[];
  /** The last spin, bet by bet, the largest win first. */
  bill: { round: number; n: number; seed: number; bets: { seat: number; spot: string; amount: number; back: number }[] } | null;
  /** Somebody reads what the spin brought: the next one waits until it is asked for. */
  held: boolean;
  /** The ball runs, and the last bets are taken until it slows down. */
  closing: boolean;
  /** How often an AI player has had second thoughts in this round, while people take their time. */
  minds: number;
}

/** So many questions wait on a phone at most. */
export const MOST_ASKS = 8;
const MIN = 10;
const LOOKS = ["velvet", "silver"];
const noFeats = (): Feats => ({ staked: 0, played: 0, won: 0, streak: 0, best: 0, biggest: 0, hits: 0, kinds: {}, zero: 0, red: 0, black: 0, out: 0, loans: 0, low: 1e9, allIn: 0 });
const mine = (s: State, seat: number) => s.bets.filter((b) => b.seat === seat);
const sum = (bets: { amount: number }[]) => bets.reduce((a, b) => a + b.amount, 0);
export const worth = (p: { points: number; owed: number }) => p.points - p.owed;
const copy = (s: State): State => structuredClone(s);

function sitDown(s: { players: Player[] }, x: { seat: number; name: string; kind: "human" | "ai" }, points: number): Player {
  return { seat: x.seat, name: x.name, kind: x.kind, face: faceFor(x.name, x.seat, s.players.map((p) => p.face)), points, owed: 0, done: false, free: false, remote: false, before: [], feats: noFeats(), awake: false, planned: false, steps: [] };
}
function openBets(s: State, ctx: GameContext, events: GameEvent[]) {
  Object.assign(s, { phase: "bet", bets: [], asks: [], spin: null, paid: [], closing: false, held: false, minds: 0 });
  for (const p of s.players) {
    if (p.points < s.minBet && s.credit) {
      const loan = Math.max(s.minBet, Math.round(s.start / 2 / 10) * 10);
      p.points += loan; p.owed += loan; p.feats.loans++;
      events.push({ name: "loan", data: { seat: p.seat, amount: loan } });
    }
    p.done = p.points < s.minBet; // whoever has nothing to bet with is not waited for
  }
  if (s.betMs > CLOSING_MS) ctx.setTimer("roll", s.betMs - CLOSING_MS); else if (s.betMs) roll(s, ctx, events);
  for (const p of s.players) if (p.kind === "ai" && !p.done) think(s, p, ctx);
  wonder(s, ctx);
  events.push({ name: "open", data: { round: s.round } });
}
const nextRound = (s: State, ctx: GameContext, events: GameEvent[]) => { s.round++; openBets(s, ctx, events); };
/** AI players take their time, each in its own way (Klaus): from … to seconds until the first chip. */
const PACE: Record<CharacterId, [number, number]> = { roller: [2, 4], colours: [2, 5], system: [3, 6], lucky: [3, 8], cautious: [4, 9], numbers: [3, 7], sectors: [4, 8], follower: [6, 9.5] };
const waited = (s: State) => s.players.some((p) => p.kind === "human" && !p.done && p.points >= s.minBet);
function think(s: State, p: Player, ctx: GameContext) {
  Object.assign(p, { awake: false, planned: false, steps: [] });
  const [a, b] = PACE[p.face.split("-")[0] as CharacterId] ?? [3, 8], k = s.betMs ? Math.min(1, s.betMs / 15_000) : 1;
  ctx.setTimer(`ai${p.seat}`, s.closing ? ctx.randomInt(300, 1500) : ctx.randomInt(a * 1000 * k, b * 1000 * k));
}
/** While people take their time, now and then an AI player that was ready changes something (Klaus): often at first, then ever more seldom, and not all night. */
const MOST_MINDS = 40;
function wonder(s: State, ctx: GameContext) {
  if (s.minds < MOST_MINDS && s.players.some((p) => p.kind === "human") && s.players.some((p) => p.kind === "ai")) { const k = 1000 * (1 + s.minds / 12); ctx.setTimer("mind", ctx.randomInt(3 * k, 7 * k)); }
}
function rethink(s: State, ctx: GameContext) {
  if (s.closing || !waited(s)) return;
  const who = s.players.filter((p) => p.kind === "ai" && p.done && on(s, p.seat, null) > 0);
  if (who.length) { const p = who[ctx.randomInt(0, who.length - 1)]!; Object.assign(p, { done: false, planned: false, awake: true, steps: [] }); s.minds++; }
  wonder(s, ctx);
}
/** When the ball runs the AI players hurry. */
function hurry(s: State, ctx: GameContext) {
  for (const p of s.players) if (p.kind === "ai" && !p.done && !p.awake) ctx.setTimer(`ai${p.seat}`, ctx.randomInt(150, 900));
}
/** The ball sets out; for a few seconds more bets are taken. */
function roll(s: State, ctx: GameContext, events: GameEvent[]) {
  ctx.clearTimer("roll");
  s.closing = true;
  ctx.setTimer("bets", CLOSING_MS);
  events.push({ name: "closing" });
  hurry(s, ctx);
}
function closeBets(s: State, ctx: GameContext, events: GameEvent[]) {
  for (const t of ["bets", "roll", "mind"]) ctx.clearTimer(t);
  s.closing = false;
  s.phase = "spin";
  // Nothing goes any more: what nobody said yes to never was.
  if (s.asks.length) events.push({ name: "dropped", data: { seats: [...new Set(s.asks.map((a) => a.seat))], asks: s.asks } });
  s.asks = [];
  s.spin = { n: ctx.randomInt(0, 36), seed: ctx.randomInt(1, 2_000_000_000) };
  for (const p of s.players) { if (p.kind === "ai") ctx.clearTimer(`ai${p.seat}`); Object.assign(p, { done: true, awake: false, planned: false, steps: [] }); }
  ctx.setTimer("land", SPIN_MS);
  events.push({ name: "spin" });
}
/** The ball lies: every bet is paid or gone. */
function settle(s: State, ctx: GameContext, events: GameEvent[]) {
  const n = s.spin!.n, net: Record<number, number> = {};
  s.phase = "pay";
  s.paid = [];
  s.bill = { round: s.round, n, seed: s.spin!.seed, bets: [] };
  for (const p of s.players) {
    const spots = new Map<string, number>(), f = p.feats;
    for (const b of mine(s, p.seat)) spots.set(b.spot, (spots.get(b.spot) ?? 0) + b.amount);
    if (!spots.size) { f.out++; continue; }
    const staked = sum(mine(s, p.seat));
    let back = 0;
    for (const [spot, amount] of spots) {
      const at = SPOTS.get(spot)!;
      f.kinds[at.kind] = (f.kinds[at.kind] ?? 0) + 1;
      if (spot === "0") f.zero++;
      if (spot === "red") f.red++;
      if (spot === "black") f.black++;
      const b = at.n.includes(n) ? amount * (pays(spot) + 1) : 0;
      s.bill.bets.push({ seat: p.seat, spot, amount, back: b });
      if (!b) continue;
      back += b;
      if (at.kind === "number") f.hits++;
      s.paid.push({ seat: p.seat, spot, back: b });
    }
    if (p.points === 0) f.allIn++;
    p.points += back;
    p.before = [...spots].map(([spot, amount]) => ({ spot, amount }));
    net[p.seat] = back - staked;
    f.staked += staked; f.played++;
    f.streak = back > staked ? f.streak + 1 : 0;
    f.best = Math.max(f.best, f.streak);
    if (back > staked) f.won++;
    f.biggest = Math.max(f.biggest, back - staked);
    f.low = Math.min(f.low, worth(p));
  }
  s.bill.bets.sort((a, b) => b.back - b.amount - (a.back - a.amount));
  s.log.push({ n, net });
  events.push({ name: "landed", data: { n } });
  if (s.round >= s.rounds || !s.players.some((p) => p.points >= s.minBet || s.credit)) { s.phase = "over"; events.push({ name: "over" }); }
  else if (s.payMs) ctx.setTimer("next", s.payMs);
}
const CONFIRM: readonly unknown[] = ["auto", "yes", "no"];
/** Are players asked about what a finger does with their chips? */
const asking = (s: State) => s.confirm === "yes" || (s.confirm === "auto" && s.players.filter((p) => p.kind === "human" && !p.remote).length > 1);
/** Who won the evening: the most points, if that is more than there was at the start. Else nobody did, and the house wins (Klaus, D-584). */
const winnersOf = (s: State) => { const best = Math.max(...s.players.map(worth)); return best > s.start ? s.players.filter((p) => worth(p) === best) : []; };
/** What the house has won in the evening. */
const houseWon = (s: State) => 0 - sum(s.log.flatMap((r) => [...Object.values(r.net), r.gone ?? 0]).map((amount) => ({ amount })));
const ready = (s: State) => s.players.every((p) => p.done);

/** What everyone may see. The number that is coming is the boards' alone: the phones wait for the ball. */
function open(s: State) {
  const last = s.phase === "pay" || s.phase === "over" ? s.log.at(-1)! : null;
  return {
    phase: s.phase, look: s.look, round: s.round, rounds: s.rounds, minBet: s.minBet, maxBet: s.maxBet, credit: s.credit, start: s.start, confirm: s.confirm, asking: asking(s), closing: s.closing, wait: !s.payMs || s.held,
    players: s.players.map((p) => ({ seat: p.seat, name: p.name, kind: p.kind, face: p.face, points: p.points, owed: p.owed, done: p.done, free: p.free || !asking(s), trusts: p.free, remote: p.remote, evening: { staked: p.feats.staked, played: p.feats.played, won: p.feats.won, biggest: p.feats.biggest, streak: p.feats.best }, staked: s.phase === "bet" || s.phase === "spin" ? sum(mine(s, p.seat)) : 0, before: p.before })),
    bets: s.bets, asks: s.asks, paid: s.paid, last, bill: s.phase === "spin" ? null : s.bill, log: s.log, over: s.phase === "over", winners: s.phase === "over" ? winnersOf(s).map((p) => p.seat) : [], house: houseWon(s),
  };
}
const viewOf = (s: State, seat: number) => {
  const p = s.players.find((x) => x.seat === seat);
  return { ...open(s), seat, points: p?.points ?? 0, mine: mine(s, seat), before: p?.before ?? [], myTurn: s.phase === "bet" && !!p && !p.done && (p.kind === "human" || p.awake) };
};
export type View = ReturnType<typeof viewOf>;

/** What a player has on a spot, or (null) altogether. */
const on = (s: State, seat: number, spot: string | null) => sum(mine(s, seat).filter((b) => spot === null || b.spot === spot));
const asksOf = (s: State, seat: number) => s.asks.filter((a) => a.seat === seat);
/** A question that waits already about the same way: more chips join it. */
const sameAsk = (s: State, seat: number, from: string | null, to: string | null) => asksOf(s, seat).find((a) => a.from === from && a.to === to);
/** What of a bet has not been moved by a finger already. */
const still = (s: State, seat: number, spot: string) => on(s, seat, spot) - sum(asksOf(s, seat).filter((a) => a.from === spot));
/** Where a player has bets, or has moved chips that wait for a yes; chips that would leave their place wholly don't count there. */
const placed = (s: State, seat: number, from: string | null = null, amount = 0) => new Set([...mine(s, seat).filter((b) => on(s, seat, b.spot) > (b.spot === from ? amount : 0)).map((b) => b.spot), ...asksOf(s, seat).flatMap((a) => (a.to ? [a.to] : []))]);
/** Why a finger can't do that, or null. The chips it moves are not yet among the asks. */
function cant(s: State, p: Player, a: { from: string | null; to: string | null; amount: number }): string | null {
  if (!Number.isInteger(a.amount) || a.amount < s.minBet) return `The smallest bet is ${s.minBet}.`;
  if ([a.from, a.to].some((x) => x !== null && !SPOTS.has(x)) || a.from === a.to) return "There is no such bet.";
  if (a.from === null && a.amount > p.points - sum(asksOf(s, p.seat).filter((x) => x.from === null))) return "There are not that many points left.";
  if (a.from !== null && a.amount > still(s, p.seat, a.from)) return "Those chips are not there any more.";
  if (a.to !== null && still(s, p.seat, a.to) + sum(asksOf(s, p.seat).filter((x) => x.to === a.to)) + a.amount > s.maxBet) return `No more than ${s.maxBet} on one spot.`;
  return a.to === null ? null : against(placed(s, p.seat, a.from, a.amount), a.to);
}
/** The player said yes, or needs not be asked. */
function carryOut(s: State, p: Player, a: { from: string | null; to: string | null; amount: number }) {
  if (a.from === null) p.points -= a.amount;
  else {
    let n = a.amount;
    for (const b of mine(s, p.seat).filter((x) => x.spot === a.from).reverse()) { const k = Math.min(n, b.amount); b.amount -= k; n -= k; if (!n) break; }
    s.bets = s.bets.filter((b) => b.amount > 0);
  }
  if (a.to === null) p.points += a.amount;
  else s.bets.push({ seat: p.seat, spot: a.to, amount: a.amount });
}
/** The player changed their bets on the phone: what a finger had moved of chips that are gone now is forgotten. */
function prune(s: State, p: Player) {
  for (const a of asksOf(s, p.seat).reverse()) if ((a.from !== null && still(s, p.seat, a.from) < 0) || (a.from === null && sum(asksOf(s, p.seat).filter((x) => x.from === null)) > p.points)) s.asks = s.asks.filter((x) => x !== a);
}

/** Puts chips down for a player; the reason if that can't be. */
function put(s: State, p: Player, bets: unknown): string | null {
  if (!Array.isArray(bets) || !bets.length || bets.length > 40) return "Put a chip on the cloth.";
  for (const b of bets as { spot?: unknown; amount?: unknown }[]) {
    const at = typeof b?.spot === "string" ? SPOTS.get(b.spot) : undefined, amount = b?.amount;
    if (!at) return "There is no such bet.";
    if (!Number.isInteger(amount) || (amount as number) < s.minBet) return `The smallest bet is ${s.minBet}.`;
    if ((amount as number) > p.points) return "You don’t have that many points left.";
    if (sum(mine(s, p.seat).filter((x) => x.spot === at.id)) + (amount as number) > s.maxBet) return `No more than ${s.maxBet} on one spot.`;
    const why = against(placed(s, p.seat), at.id);
    if (why) return why;
    p.points -= amount as number;
    s.bets.push({ seat: p.seat, spot: at.id, amount: amount as number });
  }
  return null;
}

/** The next thing an AI player does, or it is ready. A step that can't be any more is left out. */
function act(s: State, p: Player, ctx: GameContext, events: GameEvent[]) {
  const x = p.steps.shift();
  if (x) {
    const a = { from: x.from ?? null, to: x.to, amount: x.from ? Math.min(x.amount, on(s, p.seat, x.from)) : x.amount };
    if (!cant(s, p, a)) carryOut(s, p, a);
  }
  // A moment to think before it changes something, less between chips, and a last look before it is ready.
  if (p.steps.length || x) {
    const slow = !!p.steps[0]?.from;
    return ctx.setTimer(`ai${p.seat}`, s.closing || (!waited(s) && s.players.some((q) => q.kind === "human")) ? ctx.randomInt(150, 450) : slow ? ctx.randomInt(1500, 3500) : ctx.randomInt(400, 1100));
  }
  p.done = true;
  // (Only AI players at the table: they have the wheel spun when all of them are done.)
  if (ready(s) && !s.closing) roll(s, ctx, events);
}

function describe({ intent, timer, accepted, reason, events, after }: StepInfo<State>): StepDescription | null {
  if (intent && !accepted) return { text: `Refused: ${reason}` };
  const landed = events.find((e) => e.name === "landed")?.data as { n: number } | undefined, round = after.round;
  if (landed) return { text: `The ball lies on ${landed.n}, ${colorOf(landed.n)}`, columns: { round, number: landed.n }, steps: after.players.filter((p) => after.log.at(-1)!.net[p.seat] !== undefined).map((p) => { const x = after.log.at(-1)!.net[p.seat]!; return { seat: p.seat, text: `${p.name}: ${x > 0 ? "+" : ""}${x}`, auto: true }; }) };
  if (timer === "next") return { text: `Spin ${round} opens`, columns: { round } };
  if (!intent) return null;
  const p = intent.payload as { bets?: Bet[]; character?: string; face?: string; look?: string; on?: boolean } | null;
  const said: Record<string, string> = { undo: "takes a bet back", again: "bets the same again", clear: "takes all bets back", take: "takes a bet back", plan: "thinks about its bets", spin: "has the wheel spun", next: "goes on to the next spin", hold: "reads what the spin brought", confirm: "changes when the phones are asked", sit: `sits down: ${p?.character}`, face: `chooses a picture: ${p?.face}`, look: `changes the look: ${p?.look}`, trust: p?.on ? "lets the board count at once" : "wants to be asked about the board", put: "puts a chip on the cloth, on the board", move: "moves chips on the board", yes: "says yes to the board", no: "says no to the board" };
  if (intent.name === "bet") return { text: `bets ${list((p?.bets ?? []).map((b) => `${b.amount} on ${SPOTS.get(b.spot)?.name}`))}`, columns: { round, bet: sum(p?.bets ?? []) } };
  return { text: said[intent.name] ?? intent.name, columns: { round } };
}

export default defineGame<State>({
  setup(ctx, settings) {
    const num = (k: string, d: number) => Number(settings[k] ?? d), start = num("startPoints", 1000);
    const s: State = {
      phase: "bet", look: LOOKS.includes(String(settings.look)) ? String(settings.look) : "velvet", round: 1, rounds: num("rounds", 10), minBet: MIN, maxBet: num("maxBet", 500),
      betMs: num("bettingSeconds", 0) * 1000, payMs: num("resultSeconds", 6) * 1000, start, credit: settings.credit !== false, players: [], bets: [], asks: [], asked: 0, confirm: CONFIRM.includes(settings.confirm) ? (settings.confirm as Confirm) : "auto", spin: null, paid: [], log: [], bill: null, held: false, minds: 0, closing: false,
    };
    for (const x of ctx.seats) s.players.push(sitDown(s, x, start));
    openBets(s, ctx, []);
    return s;
  },

  onIntent(state, seat, intent, ctx) {
    const s = copy(state), p = s.players.find((x) => x.seat === seat), events: GameEvent[] = [], data = (intent.payload ?? {}) as Record<string, unknown>;
    if (!p) return { reject: "You don’t sit at this table." };
    // What is no move: who one is, the look, the lock.
    if (intent.name === "sit") {
      const c = data.character as CharacterId;
      if (p.kind !== "ai" || !CHARACTERS.includes(c)) return { reject: "There is no such character." };
      p.face = faceFor(p.name, p.seat, s.players.filter((x) => x !== p).map((x) => x.face), c);
      return { state: s };
    }
    if (intent.name === "face") {
      if (!FACES.includes(data.face as string)) return { reject: "There is no such picture." };
      const other = s.players.find((x) => x !== p && x.face === data.face);
      if (other) return { reject: `${other.name} has that picture.` };
      p.face = data.face as string;
      return { state: s };
    }
    if (intent.name === "look") return LOOKS.includes(data.look as string) ? { state: { ...s, look: data.look as string } } : { reject: "There is no such look." };
    if (intent.name === "trust") { p.free = data.on === true; if (data.remote === true) p.remote = true; return { state: s }; }
    if (intent.name === "confirm") return CONFIRM.includes(data.mode) ? { state: { ...s, confirm: data.mode as Confirm } } : { reject: "There is no such choice." };

    if (s.phase === "over") return { reject: "The evening is over." };
    if (intent.name === "hold") {
      if (s.phase !== "pay") return { reject: "There is nothing to hold." };
      ctx.clearTimer("next");
      return { state: { ...s, held: true } };
    }
    if (intent.name === "next") {
      if (s.phase !== "pay") return { reject: "The next spin comes after this one." };
      ctx.clearTimer("next");
      nextRound(s, ctx, events);
      return { state: s, events };
    }
    if (s.phase !== "bet") return { reject: s.phase === "spin" ? "No more bets: the ball is running." : "Wait for the next spin." };
    if (intent.name === "spin") {
      // On the wheel, in a tray or on a phone, by anybody: the ball sets out, and everybody has the same last moment (Klaus).
      // (Two at the same moment: the ball runs once.)
      if (!s.closing) roll(s, ctx, events);
      return { state: s, events };
    }
    // ---------- by a finger on the board: a proposal, until the player's phone says yes ----------
    if (["put", "move", "yes", "no"].includes(intent.name) && p.done) return { reject: `${p.name} has no points to bet with.` };
    if (intent.name === "put" || (intent.name === "move" && data.ask === undefined)) {
      const spot = (x: unknown) => (typeof x === "string" ? x : null), from = intent.name === "put" ? null : (spot(data.from) ?? "?"), a = { from, to: spot(data.to), amount: data.amount === undefined && from ? still(s, seat, from) : (data.amount as number) };
      const why = cant(s, p, a);
      if (why) return { reject: why };
      if (p.free || !asking(s)) carryOut(s, p, a);
      else {
        const same = sameAsk(s, seat, a.from, a.to);
        if (!same && asksOf(s, seat).length >= MOST_ASKS) return { reject: `First say yes on the phone: ${MOST_ASKS} are waiting.` };
        if (same) same.amount += a.amount; else s.asks.push({ id: ++s.asked, seat, ...a });
        events.push({ name: "asked", data: { seat } });
      }
      return { state: s, events };
    }
    if (intent.name === "move") {
      // Chips that wait for a yes go on to another place; back where they were, or into the tray, and there is nothing to ask.
      const a = asksOf(s, seat).find((x) => x.id === data.ask), to = typeof data.to === "string" ? data.to : null;
      if (!a) return { reject: "Those chips are not there any more." };
      s.asks = s.asks.filter((x) => x !== a);
      if (to === a.from) return { state: s };
      const why = cant(s, p, { ...a, to });
      if (why) return { reject: why };
      const same = sameAsk(s, seat, a.from, to);
      if (same) same.amount += a.amount; else s.asks.push({ ...a, to });
      return { state: s };
    }
    if (intent.name === "yes" || intent.name === "no") {
      const some = asksOf(s, seat).filter((a) => data.ask === undefined || a.id === data.ask);
      if (!some.length) return { reject: "There is nothing to say yes or no to any more." };
      s.asks = s.asks.filter((a) => !some.includes(a));
      if (intent.name === "yes") for (const a of some) carryOut(s, p, a);
      if (data.spin === true && !s.closing) roll(s, ctx, events);
      return { state: s, events };
    }
    if (intent.name === "plan") {
      // An AI player has made up its mind; the steps follow one after the other, so that they can be watched.
      if (p.kind !== "ai" || !Array.isArray(data.steps) || data.steps.length > 40) return { reject: "That is no plan." };
      p.steps = (data.steps as Step[]).map((x) => ({ ...(typeof x?.from === "string" ? { from: x.from } : {}), to: typeof x?.to === "string" ? x.to : null, amount: Number(x?.amount) || 0 }));
      Object.assign(p, { awake: false, planned: true });
      act(s, p, ctx, events);
      return { state: s, events };
    }
    if (intent.name === "bet") {
      if (p.done) return { reject: "You have no points to bet with." };
      const why = put(s, p, data.bets);
      if (why) return { reject: why };
      prune(s, p);
      return { state: s, events };
    }
    if (intent.name === "take") {
      // Off one field, wherever it lies: as at a real table, until no more bets are taken.
      const n = typeof data.spot === "string" ? on(s, seat, data.spot) : 0;
      if (!n) return { reject: "You have no chips there." };
      if (p.done) return { reject: "You have no points to bet with." };
      s.bets = s.bets.filter((b) => b.seat !== seat || b.spot !== data.spot);
      p.points += n;
      prune(s, p);
      return { state: s, events };
    }
    if (intent.name === "again") {
      if (p.done) return { reject: "You have no points to bet with." };
      if (!p.before.length) return { reject: "You had no bets in the last round." };
      const why = put(s, p, p.before);
      prune(s, p);
      return why ? { reject: why } : { state: s, events };
    }
    if (intent.name === "undo" || intent.name === "clear") {
      const own = mine(s, seat);
      if (!own.length) return { reject: "You have no chips on the cloth." };
      if (p.done) return { reject: "You have no points to bet with." };
      const gone = intent.name === "undo" ? [own.at(-1)!] : own;
      s.bets = s.bets.filter((b) => !gone.includes(b));
      p.points += sum(gone);
      prune(s, p);
      return { state: s, events };
    }
    return { reject: "Casino doesn’t know that move." };
  },

  onTimer(state, id, ctx) {
    const s = copy(state), events: GameEvent[] = [];
    const ai = id.startsWith("ai") ? s.players.find((p) => p.seat === Number(id.slice(2)) && p.kind === "ai") : undefined;
    if (ai && s.phase === "bet" && !ai.done) { if (ai.planned) act(s, ai, ctx, events); else ai.awake = true; }
    else if (id === "roll" && s.phase === "bet") roll(s, ctx, events);
    else if (id === "mind" && s.phase === "bet") rethink(s, ctx);
    else if (id === "bets" && s.phase === "bet") closeBets(s, ctx, events);
    else if (id === "land" && s.phase === "spin") settle(s, ctx, events);
    else if (id === "next" && s.phase === "pay") nextRound(s, ctx, events);
    else return { reject: "nothing to do" };
    return { state: s, events };
  },

  onSeatJoined(state, info, ctx) {
    if (state.players.some((p) => p.seat === info.seat)) return { state };
    const s = copy(state), p = sitDown(s, info, s.start);
    p.done = s.phase !== "bet";
    if (p.kind === "ai" && !p.done) think(s, p, ctx);
    s.players = [...s.players, p].sort((a, b) => a.seat - b.seat);
    return { state: s, events: [{ name: "joined", data: { seat: info.seat, name: info.name } }] };
  },
  /** An AI player goes, with the chips it has on the cloth. Its spins are forgotten, too: somebody else may sit down there. */
  onSeatLeft(state, info, ctx) {
    const s = copy(state), seat = info.seat, events: GameEvent[] = [{ name: "left", data: { seat, name: info.name } }], others = <T extends { seat: number }>(x: T[]) => x.filter((y) => y.seat !== seat);
    ctx.clearTimer(`ai${seat}`);
    Object.assign(s, { players: others(s.players), bets: others(s.bets), asks: others(s.asks), paid: others(s.paid) });
    if (s.bill) s.bill.bets = others(s.bill.bets);
    for (const r of s.log) { if (r.net[seat]) r.gone = (r.gone ?? 0) + r.net[seat]; delete r.net[seat]; } // (the house keeps its count)
    // (The others were ready, and waited for this one.)
    if (s.phase === "bet" && ready(s) && !s.closing) roll(s, ctx, events);
    return { state: s, events };
  },
  onSeatChanged(state, info, ctx) {
    const s = copy(state), p = s.players.find((x) => x.seat === info.seat);
    if (p) Object.assign(p, { name: info.name, kind: info.kind, free: false, remote: false });
    // An AI player that was ready makes way for a person: they may still bet in this round.
    if (p && s.phase === "bet" && p.kind === "human") p.done = p.points + sum(mine(s, p.seat)) < s.minBet;
    if (p && s.phase === "bet" && !p.done) { ctx.clearTimer(`ai${p.seat}`); Object.assign(p, { awake: false, planned: false, steps: [] }); if (p.kind === "ai") think(s, p, ctx); }
    return { state: s };
  },

  view: viewOf,
  boardView: (s) => ({ ...open(s), spin: s.spin }),

  isOver(s) {
    if (s.phase !== "over") return null;
    const rank = [...s.players].sort((a, b) => worth(b) - worth(a)), best = worth(rank[0]!), winners = winnersOf(s), house = houseWon(s);
    const top = (id: string, icon: string, title: string, blurb: string, of: (f: Feats, p: Player) => number, say: (n: number) => string) => mostAward({ id, icon, title, blurb }, s.players.map((p) => ({ seat: p.seat, score: of(p.feats, p) })), say);
    const bets = (n: number) => count(n, "bet"), kind = (...k: string[]) => (f: Feats) => k.reduce((a, x) => a + (f.kinds[x] ?? 0), 0);
    const ns = s.log.map((r) => r.n), red = ns.filter((n) => colorOf(n) === "red").length, black = ns.filter((n) => colorOf(n) === "black").length;
    return {
      text: `${!winners.length ? (house > 0 ? `Nobody leaves the table ahead: the house wins ${count(house, "point")}.` : "Nobody won tonight, and the house came out even.") : winners.length === 1 ? `${winners[0]!.name} leaves the table with ${count(best, "point")}.` : `${list(winners.map((p) => p.name))} leave the table with ${count(best, "point")} each.`} The wheel: ${red} red, ${black} black${ns.length - red - black ? `, ${ns.length - red - black} zero` : ""}.`,
      highlights: { winners: winners.map((p) => p.seat), points: Object.fromEntries(s.players.map((p) => [p.seat, worth(p)])), faces: Object.fromEntries(s.players.map((p) => [p.seat, p.face])), look: s.look, spins: ns },
      table: { columns: ["Player", "Points", "Won or lost", "Bet in all", "Spins won", "Best spin", "From the house"], rows: rank.map((p) => [p.name, worth(p), `${worth(p) > s.start ? "+" : ""}${worth(p) - s.start}`, p.feats.staked, `${p.feats.won} of ${p.feats.played}`, p.feats.biggest ? `+${p.feats.biggest}` : "–", p.owed || "–"]) },
      awards: [
        top("jackpot", "💰", "Jackpot", "Won the most on a single spin.", (f) => f.biggest, (n) => `+${n}`),
        top("roller", "💎", "High Roller", "Put the most points on the cloth.", (f) => f.staked, (n) => count(n, "point")),
        top("bullseye", "🎯", "Bullseye", "Hit a single number most often.", (f) => f.hits, (n) => count(n, "hit")),
        top("streak", "🔥", "Hot Streak", "Won the most spins in a row.", (f) => f.best, (n) => `${n} in a row`),
        top("charm", "🍀", "Lucky Charm", "Came out ahead on the most spins.", (f) => f.won, (n) => count(n, "spin")),
        top("comeback", "🎢", "Comeback", "Climbed highest from the lowest point.", (f, p) => (f.low < 1e9 ? worth(p) - f.low : 0), (n) => `+${n}`),
        top("numbers", "🔢", "Number Cruncher", "Bet on single numbers most often.", kind("number"), bets),
        top("fence", "🪡", "On the Line", "Put the most chips between numbers.", kind("split", "street", "corner", "line"), bets),
        top("dozens", "🥚", "By the Dozen", "Liked dozens and columns best.", kind("dozen", "column"), bets),
        top("safe", "🛋️", "Easy Chair", "Took the even chances most often.", kind("even"), bets),
        top("red", "🌹", "Seeing Red", "Bet on red most often.", (f) => f.red, bets),
        top("black", "🎩", "Black Tie", "Bet on black most often.", (f) => f.black, bets),
        top("zero", "🕳️", "Zero Hero", "Trusted the zero most often.", (f) => f.zero, bets),
        top("allin", "🃏", "All In", "Put everything on the cloth most often.", (f) => f.allIn, (n) => count(n, "time")),
        top("loan", "🏦", "Friend of the House", "Borrowed from the house most often.", (f) => f.loans, (n) => count(n, "loan")),
        top("wall", "🪴", "Wallflower", "Sat out the most spins.", (f) => f.out, (n) => count(n, "spin")),
      ].filter((a): a is GameAward => a !== null),
    };
  },

  ai(view, seat, ctx, options) {
    const v = view as View, me = v.players.find((p) => p.seat === seat), who = CHARACTERS.includes(options.character as CharacterId) ? (options.character as CharacterId) : "cautious";
    if (!me) return null;
    // A picture of its character (the first or the second one), once; when others have those, it keeps what it got.
    const own = `${who}-${suits(me.name, seat)}`;
    if (!me.face.startsWith(own) && FACES.some((f) => f.startsWith(own) && !v.players.some((p) => p.face === f))) return { name: "sit", payload: { character: who } };
    if (!v.myTurn) return null;
    const salt = v.round * 101 + seat * 17 + Math.floor(ctx.random() * 1e6);
    return { name: "plan", payload: { steps: v.mine.length ? thoughtOf(v, seat, who, salt) : planOf(v, seat, who, salt) } };
  },
  describe,
});
