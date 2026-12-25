// Hold'em's AI characters against each other (D-468): whole games by the game's own rules, each AI through its seat's view.
//   node scripts/holdem-sim.ts <games> [fixed|free] [players] [seed] [--json out.json] [--old]
// --old: every other seat plays as Hold'em's AI players did before (tight and loose), to see what the characters gain.
// Every game seats the characters anew by chance (a table of 8 has all of them). It prints, for each: points won or lost
// per 100 hands, in small bets of the leg; games won as a share of an even share (100 = as many as anybody); and how it
// plays: hands joined, raised before the flop, bets among its decisions after it, bets it folded to.
import { writeFileSync } from "node:fs";
import game, { type SeatView, type State } from "../games/holdem/rules.ts";
import { CHARACTER_IDS } from "../games/holdem/ai/characters.ts";
import { bestHand, rankOf, suitOf } from "../packages/sdk/src/cards.ts";
import { createRng } from "../packages/sdk/src/index.ts";

const [games = "200", betting = "fixed", players = "8", seed = "1"] = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--json");
const n = Number(players), from = Number(seed) * 1_000_003;
const zero = () => ({ games: 0, hands: 0, net: 0, sq: 0, wins: 0, played: 0, raised: 0, turns: 0, bets: 0, faced: 0, gave: 0, shoves: 0 });
const withOld = process.argv.includes("--old");
const sums: Record<string, ReturnType<typeof zero>> = Object.fromEntries([...CHARACTER_IDS, "old tight", "old loose"].map((c) => [c, zero()]));
let moves = 0, slowest = 0;
const t0 = performance.now();
for (let g = 0; g < Number(games); g++) {
  const rng = createRng(from + g) as unknown as { random(): number } | (() => number);
  const random = typeof rng === "function" ? rng : () => rng.random();
  const who: string[] = [...CHARACTER_IDS];
  for (let i = who.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [who[i], who[j]] = [who[j], who[i]]; }
  if (withOld) for (let i = g % 2; i < n; i += 2) who[i] = (i >> 1) % 2 ? "old tight" : "old loose";
  const seats = Array.from({ length: n }, (_, i) => ({ seat: i, playerId: `p${i}`, name: who[i], kind: "ai" as const, edge: "south" as const }));
  let timer: string | null = null;
  const ctx = { random, randomInt: (a: number, b: number) => a + Math.floor(random() * (b - a + 1)), setTimer: (id: string) => void (timer = id), clearTimer: () => void (timer = null), now: () => 0, seats } as never;
  let s = game.setup(ctx, { betting, stations: true, startPoints: 500, smallBet: 10, hands: 20, turnSeconds: 0, showdownSeconds: 8 }) as State;
  let hand = 0, before: Record<number, number> = {};
  const step = (r: { state: State } | { reject: string }) => { if ("reject" in r) throw new Error(r.reject); s = r.state; };
  seats.forEach((x) => step(game.onIntent(s, x.seat, { name: "sit", payload: { character: who[x.seat].startsWith("old") ? "cook" : who[x.seat] } }, ctx) as never));
  while (!s.over) {
    if (s.hand !== hand) { hand = s.hand; before = Object.fromEntries(s.seats.map((x) => [x, s.stacks[x] + (s.contrib[x] ?? 0)])); }
    if (s.phase === "handOver") {
      for (const x of s.dealt) { const c = sums[who[x]], d = (s.stacks[x] - before[x]) / s.smallBet; c.hands++; c.net += d; c.sq += d * d; }
      step(game.onTimer!(s, "next", ctx) as never);
      continue;
    }
    const seat = s.toAct!, t = performance.now();
    const v = game.view(s, seat), move = (who[seat].startsWith("old") ? old(v as SeatView, who[seat] === "old loose", random) : game.ai!(v, seat, ctx, {})) as { name: string; payload?: unknown };
    slowest = Math.max(slowest, performance.now() - t);
    moves++;
    const early = s.street === 0;
    step(game.onIntent(s, seat, move, ctx) as never);
    if (early && s.allIn[seat] && s.lastAction?.seat === seat) sums[who[seat]].shoves++;
  }
  const best = Math.max(...s.seats.map((x) => s.stacks[x])), top = s.seats.filter((x) => s.stacks[x] === best);
  for (const x of s.seats) {
    const c = sums[who[x]], h = s.habits[x];
    c.games++;
    if (top.includes(x)) c.wins += 1 / top.length;
    for (const k of ["played", "raised", "turns", "bets", "faced", "gave"] as const) c[k] += h[k];
  }
}
/** Hold'em's AI player until December 2026. */
function old(v: SeatView, loose: boolean, random: () => number): { name: string } {
  let q: number;
  const l = v.legal!;
  if (v.board.length) { const h = bestHand([...v.myCards, ...v.board]); q = [0.15 + h.score[1] / 60, 0.45, 0.65, 0.78, 0.85, 0.88, 0.93, 0.97, 1][h.score[0]]; }
  else {
    const [a, b] = v.myCards.map(rankOf).sort((x, y) => y - x);
    q = Math.min(1, (a === b ? 0.5 + a / 28 : (a + b) / 40) + (suitOf(v.myCards[0]) === suitOf(v.myCards[1]) ? 0.05 : 0) + (a - b === 1 ? 0.04 : 0));
  }
  q += (loose ? 0.1 : 0) + (random() - 0.5) * 0.1;
  if (l.raise !== null && (q > (loose ? 0.62 : 0.72) || (loose && random() < 0.08))) return { name: "raise" };
  if (l.check) return { name: "check" };
  return { name: q > (loose ? 0.3 : 0.42) || (l.call ?? 0) / Math.max(1, v.pot + (l.call ?? 0)) < 0.12 ? "call" : "fold" };
}

const pc = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(0)} %`;
const rows = Object.entries(sums).filter(([, c]) => c.hands).map(([id, c]) => {
  const mean = c.net / c.hands, sd = Math.sqrt(c.sq / c.hands - mean * mean);
  return { id, per100: mean * 100, pm: (196 * sd) / Math.sqrt(c.hands), index: (100 * c.wins * n) / c.games, ...c };
}).sort((a, b) => b.index - a.index);
console.log(`${games} games, ${n} players, ${betting} bets: ${moves} decisions, ${((performance.now() - t0) / moves).toFixed(1)} ms each, the slowest ${slowest.toFixed(0)} ms`);
console.table(Object.fromEntries(rows.map((r) => [r.id, { "wins (100 = even)": r.index.toFixed(0), "per 100 hands": `${r.per100.toFixed(0)} ± ${r.pm.toFixed(0)}`, joined: pc(r.played, r.hands), raised: pc(r.raised, r.hands), "bets after flop": pc(r.bets, r.turns), "folded to bets": pc(r.gave, r.faced), "all in before the flop": `${((100 * r.shoves) / r.hands).toFixed(1)} %` }])));
const out = process.argv.indexOf("--json");
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify({ games: Number(games), players: n, betting, rows }));
