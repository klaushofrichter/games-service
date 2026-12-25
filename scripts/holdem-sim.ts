// Hold'em's AI players at play (D-468): whole games by the game's own rules, each AI through its seat's view.
//   node scripts/holdem-sim.ts <games> [fixed|free] [players] [seed]
//     The characters against each other. Every game seats them anew by chance (a table of 8 has all of them).
//   … --against <who>   Every other seat is somebody else, whom ours take for a person: "old" (Hold'em's AI until December
//     2026), "caller" (always calls), "raiser" (raises two times in three, never folds), "rock" (plays only very good hands),
//     "casual" (loose and easy to read, as many people are), "random" (any move), "usual" (the usual player of
//     ai/usual.ts, who does not think ahead), or another agent.ts, such as a copy from before a change. Each game is played
//     twice with the same cards and the seats swapped, which takes out much of the luck; <games> counts such pairs.
//   … --only yes        With --against: a single seat is somebody else, and the rest are ours.
//   … --ours <agent.ts> Another agent on our side too, to measure it the same way.
//   … --kin yes         The others sit there as AI players, not as strangers.
//   … --as <character>  All of ours are this one character.
//   … --points <n>      Points at the start (500: fifty big blinds).
//   … --json <file>     The numbers as JSON too.
// It prints, for each: games won as a share of an even share (100 = as many as anybody); points won or lost per 100 hands,
// in small bets of the leg (free bets: big blinds), each with its 95 % interval; and how it plays: hands joined, raised
// before the flop, bets among its decisions after it, bets it folded to.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { think } from "../games/holdem/ai/agent.ts";
import { CHARACTER_IDS } from "../games/holdem/ai/characters.ts";
import { createRng } from "../packages/sdk/src/index.ts";
import { PARTNERS, playGame, type Player } from "./holdem-play.ts";

const flags = new Map<string, string>(), plain: string[] = [];
for (let a = process.argv.slice(2); a.length; ) { const x = a.shift()!; if (x.startsWith("--")) flags.set(x.slice(2), a.shift() ?? ""); else plain.push(x); }
const [games = "200", betting = "fixed", players = "8", seed = "1"] = plain;
const n = Number(players), from = Number(seed) * 1_000_003, against = flags.get("against"), rules = { betting, startPoints: Number(flags.get("points") ?? 500) };

const zero = () => ({ rounds: 0, hands: 0, net: 0, wins: 0, seats: 0, played: 0, raised: 0, turns: 0, bets: 0, faced: 0, gave: 0, shoves: 0, dealt: 0, each: [] as { net: number; hands: number; wins: number; seats: number }[] });
const sums: Record<string, ReturnType<typeof zero>> = {};
let moves = 0, ms = 0, slowest = 0;
const agent = async (path: string) => ((await import(resolve(path))) as { think: typeof think }).think;
const ours = flags.has("ours") ? await agent(flags.get("ours")!) : think;
const mine = (character: string): Player => ({ id: character, character, play: ours });
const other = !against ? null : PARTNERS[against] ?? (await agent(against));
for (let g = 0; g < Number(games); g++) {
  const chance = createRng(from + g + 77), who: string[] = [...CHARACTER_IDS];
  for (let i = who.length - 1; i > 0; i--) { const j = Math.floor(chance() * (i + 1)); [who[i], who[j]] = [who[j], who[i]]; }
  const one = Math.floor(chance() * n), round: Record<string, { net: number; hands: number; wins: number; seats: number }> = {};
  for (const half of against ? [0, 1] : [0]) {
    // With somebody else at the table each seat is ours in one half and theirs in the other; a single one changes places with nobody.
    const theirs = (i: number) => !!against && (flags.has("only") ? i === (one + half * (n >> 1)) % n : i % 2 === half);
    const table = who.slice(0, n).map((c, i): Player => (theirs(i) ? { id: "them", character: c, stranger: !flags.has("kin"), play: other! } : { ...mine(flags.get("as") ?? c), ...(against ? { id: "us" } : {}) }));
    const o = playGame(table, from + g, rules);
    moves += o.moves; ms += o.ms; slowest = Math.max(slowest, o.slowest);
    table.forEach((p, x) => {
      const c = (sums[p.id] ??= zero()), r = (round[p.id] ??= { net: 0, hands: 0, wins: 0, seats: 0 }), h = o.habits[x];
      r.net += o.net[x]; r.hands += o.hands[x]; r.wins += o.win[x]; r.seats++;
      c.shoves += o.shoves[x]; c.dealt += h.hands;
      for (const k of ["played", "raised", "turns", "bets", "faced", "gave"] as const) c[k] += h[k];
    });
  }
  for (const [id, r] of Object.entries(round)) sums[id].each.push(r);
}

const pc = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(0)} %`;
/** A ratio over rounds and its 95 % interval; hands of one game (and its twin) hang together, so games count, not hands. */
const ratio = (each: { [k: string]: number }[], a: string, b: string) => {
  const top = each.reduce((x, r) => x + r[a], 0), bottom = each.reduce((x, r) => x + r[b], 0), mean = top / bottom;
  return { mean, pm: (1.96 * Math.sqrt(each.reduce((x, r) => x + (r[a] - mean * r[b]) ** 2, 0) * (each.length / Math.max(1, each.length - 1)))) / bottom };
};
const rows = Object.entries(sums).map(([id, { each, ...c }]) => {
  const net = ratio(each, "net", "hands"), win = ratio(each, "wins", "seats");
  return { id, per100: net.mean * 100, pm: net.pm * 100, index: win.mean * n * 100, indexPm: win.pm * n * 100, ...c };
}).sort((a, b) => b.index - a.index);
console.log(`${games} ${against ? `pairs of games against ${against}${flags.has("only") ? " (one seat)" : ""}` : "games"}, ${n} players, ${betting} bets: ${moves} decisions, ${(ms / moves).toFixed(1)} ms each, the slowest ${slowest.toFixed(0)} ms`);
console.table(Object.fromEntries(rows.map((r) => [r.id, { "wins (100 = even)": `${r.index.toFixed(0)} ± ${r.indexPm.toFixed(0)}`, "per 100 hands": `${r.per100.toFixed(1)} ± ${r.pm.toFixed(1)}`, joined: pc(r.played, r.dealt), raised: pc(r.raised, r.dealt), "bets after flop": pc(r.bets, r.turns), "folded to bets": pc(r.gave, r.faced), "all in before the flop": `${((100 * r.shoves) / r.dealt).toFixed(1)} %` }])));
const out = flags.get("json");
if (out) writeFileSync(out, JSON.stringify({ games: Number(games), players: n, betting, against: against ?? null, ms: ms / moves, slowest, rows }));
