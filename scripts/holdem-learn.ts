// Teaches Hold'em's usual player (games/holdem/ai/usual.ts) from the AI players' own games (D-468): they think, he learns
// what they usually do, they think again with what he learned. A few rounds are enough.
//   node scripts/holdem-learn.ts play <games> <fixed|free> <seed> <out.bin> [--with agent.ts]
//     the AI players' decisions, and those of simpler players who sit with them (and of another agent)
//   node scripts/holdem-learn.ts fit <fixed|free> <in.bin> ...                                  writes games/holdem/ai/learned.ts
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SeatView } from "../games/holdem/rules.ts";
import { NOBODY } from "../games/holdem/ai/characters.ts";
import { choose, EFFORT, weigh } from "../games/holdem/ai/agent.ts";
import { CALL, FOLD, MOVES } from "../games/holdem/ai/table.ts";
import { HIDDEN, INPUTS, NET } from "../games/holdem/ai/usual.ts";
import { FIXED, FREE } from "../games/holdem/ai/learned.ts";
import { createRng } from "../packages/sdk/src/index.ts";
import { PARTNERS, playGame, type Move, type Player } from "./holdem-play.ts";

const [what, ...args] = process.argv.slice(2), ROW = 1 + MOVES + INPUTS + MOVES;
if (what === "play") {
  const [games, betting, seed, out] = args, also = args.indexOf("--with"), chance = createRng(Number(seed) * 7919);
  type Play = Player["play"];
  const strangers: Play[] = [PARTNERS.casual, PARTNERS.casual, PARTNERS.old];
  if (also >= 0) strangers.push(((await import(resolve(args[also + 1]))) as { think: Play }).think);
  const rows: number[] = [];
  const watched = (teacher: Play | null): Play => (v, seat, random) => {
    // Moves of nearly the same worth are mixed more freely than at a table, so that he learns how close they are.
    const w = weigh(v, seat, random, NOBODY, teacher ? { ...EFFORT, work: 0 } : { ...EFFORT, temper: 0.1 });
    let move: Move, target: number[] = new Array(MOVES).fill(0);
    if (teacher) {
      move = teacher(v, seat, random);
      const to = move.payload?.to ?? 0;
      target[move.name === "fold" ? FOLD : move.name === "raise" ? w.table.kind(w.table.turn, to) : CALL] = 1;
    } else {
      for (const m of w.moves) target[m.move] = m.chance;
      move = choose(v, w.moves, random);
    }
    rows.push(w.seen.net, ...w.seen.legal, ...w.seen.inputs, ...target);
    return move;
  };
  for (let g = 0; g < Number(games); g++) {
    // Tables of every size, few and many points, so that the usual player knows them all.
    const n = 2 + Math.floor(chance() * 7), depth = [150, 300, 500, 500, 1000, 2000][Math.floor(chance() * 6)];
    // Tables of AI players only, and with some or many others.
    const guests = [0, 0.3, 0.6][g % 3];
    playGame(Array.from({ length: n }, (): Player => (chance() < guests ? { id: "guest", stranger: true, play: watched(strangers[Math.floor(chance() * strangers.length)]) } : { id: "ai", play: watched(null) })), Number(seed) * 1_000_003 + g, { betting, startPoints: depth });
  }
  writeFileSync(out, new Uint8Array(Float32Array.from(rows).buffer));
  console.log(`${rows.length / ROW} decisions`);
} else {
  const [betting, ...files] = args, w = Float64Array.from(betting === "free" ? FREE : FIXED), parts = new Map<number, Float32Array[]>();
  for (const f of files) {
    const b = readFileSync(f), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    for (let k = 0; k < all.length; k += ROW) { const p = all[k]; if (!parts.has(p)) parts.set(p, []); parts.get(p)!.push(all.subarray(k, k + ROW)); }
  }
  const chance = createRng(1), X = 1 + MOVES, Y = X + INPUTS;
  for (const [part, rows] of [...parts].sort((a, b) => a[0] - b[0])) {
    // The likeliest weights for these decisions, found step by step (Adam), and none larger than it has to be.
    const at = part * NET, outs = HIDDEN * INPUTS, m = new Float64Array(NET), q = new Float64Array(NET), g = new Float64Array(NET), h = new Float64Array(HIDDEN), ps = new Float64Array(MOVES), back = new Float64Array(HIDDEN);
    // From nothing, small weights by chance; else on from what is there.
    if (w.subarray(at, at + NET).every((v) => !v)) for (let k = 0; k < NET; k++) w[at + k] = (chance() - 0.5) * (k < outs ? 1 : 0.2);
    // One in ten decisions is kept aside, to see how well he does with what he has not learned from.
    const learn = rows.filter((_, k) => k % 10), aside = rows.filter((_, k) => k % 10 === 0);
    const guess = (r: Float32Array): number => {
      for (let k = 0; k < HIDDEN; k++) { let v = 0; for (let f = 0; f < INPUTS; f++) v += w[at + k * INPUTS + f] * r[X + f]; h[k] = v > 0 ? v : 0.1 * v; }
      let sum = 0;
      for (let mv = 0, o = at + outs; mv < MOVES; mv++) {
        if (mv === CALL) { sum += ps[mv] = 1; continue; }
        let v = w[o + HIDDEN];
        for (let k = 0; k < HIDDEN; k++) v += w[o + k] * h[k];
        o += HIDDEN + 1;
        // A move somebody made was possible, whatever the picture says.
        sum += ps[mv] = r[1 + mv] || r[Y + mv] ? Math.exp(Math.min(20, v)) : 0;
      }
      let off = 0;
      for (let mv = 0; mv < MOVES; mv++) { ps[mv] /= sum; if (r[Y + mv] > 0) off -= r[Y + mv] * Math.log(Math.max(1e-9, ps[mv])); }
      return off;
    };
    const total = Math.max(3000, Math.min(12000, learn.length / 5));
    for (let step = 1; step <= total; step++) {
      g.fill(0);
      for (let j = 0; j < 128; j++) {
        const r = learn[(chance() * learn.length) | 0];
        guess(r);
        back.fill(0);
        for (let mv = 0, o = outs; mv < MOVES; mv++) {
          if (mv === CALL) continue;
          const d = ps[mv] - r[Y + mv];
          if (ps[mv]) { for (let k = 0; k < HIDDEN; k++) (g[o + k] += d * h[k]), (back[k] += d * w[at + o + k]); g[o + HIDDEN] += d; }
          o += HIDDEN + 1;
        }
        for (let k = 0; k < HIDDEN; k++) { const d = back[k] * (h[k] > 0 ? 1 : 0.1); for (let f = 0; f < INPUTS; f++) g[k * INPUTS + f] += d * r[X + f]; }
      }
      const rate = 0.01 * (1 - step / total) + 0.0005;
      for (let k = 0; k < NET; k++) {
        const d = g[k] / 128 + 1e-4 * w[at + k];
        m[k] = 0.9 * m[k] + 0.1 * d; q[k] = 0.999 * q[k] + 0.001 * d * d;
        w[at + k] -= (rate * (m[k] / (1 - 0.9 ** step))) / (Math.sqrt(q[k] / (1 - 0.999 ** step)) + 1e-8);
      }
    }
    const mean = (all: Float32Array[]) => (all.reduce((x, r) => x + guess(r), 0) / Math.max(1, all.length)).toFixed(3);
    console.log(`${betting}, street ${part >> 1}${part % 2 ? ", a bet to answer" : ""}: ${rows.length} decisions, ${mean(learn)} off, ${mean(aside)} with others`);
  }
  const show = (all: ArrayLike<number>) => { const n = Array.from(all, (x) => Number(x.toFixed(2))), out: string[] = []; for (let k = 0; k < n.length; k += NET) out.push(`  ${n.slice(k, k + NET).join(",")},`); return `[\n${out.join("\n")}\n]`; };
  writeFileSync(new URL("../games/holdem/ai/learned.ts", import.meta.url), `// Written by scripts/holdem-learn.ts: what the usual player goes by (usual.ts), learned from the AI players' own games. One line
// for each street (four), without and with a bet to answer.
export const FIXED = ${show(betting === "free" ? FIXED : w)};
export const FREE = ${show(betting === "free" ? w : FREE)};
`);
}
