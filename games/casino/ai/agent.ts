// The AI players. Nobody can beat a wheel, so they don't play better or worse: each has a way to bet, for the company.
// They read only what everybody sees: the numbers that came, the chips on the cloth, their own points.
import { createRng } from "../../../packages/sdk/src/index.ts";
import { ORDER, RED, SPOTS } from "../spots.ts";
import type { CharacterId } from "../people.ts";
import type { View } from "../rules.ts";

const VALUES = [10, 50, 100, 500];
const near = (x: number) => [...VALUES].reverse().find((v) => v <= x) ?? 10;
const next = (n: number, by: number) => ORDER[(ORDER.indexOf(n) + by + 37) % 37]!;

/** What the player puts down in this round. The same for the same view, so that an answer asked for twice doesn't differ. */
export function betsOf(v: View, seat: number, who: CharacterId, salt: number): { spot: string; amount: number }[] {
  const rnd = createRng(salt + 1), pick = <T>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]!, num = () => Math.floor(rnd() * 37), P = v.points, unit = near(P / 25);
  const lost = v.log.slice().reverse().findIndex((r) => (r.net[seat] ?? 0) > 0), losses = lost < 0 ? v.log.filter((r) => r.net[seat] !== undefined).length : lost, last = v.log.at(-1);
  const plan = (): [string, number][] => {
    switch (who) {
      case "cautious": return rnd() < 0.5 ? [[pick(["dozen1", "dozen2", "dozen3", "column1", "column2", "column3"]), unit]] : [[pick(["even", "odd", "low", "high", "red", "black"]), unit], [pick(["dozen1", "dozen2", "dozen3"]), 10]];
      case "colours": { const c = last && (last.net[seat] ?? 0) > 0 ? (RED.has(last.n) ? "red" : "black") : pick(["red", "black"]); return [[c, near(P / 12)]]; }
      case "numbers": return Array.from({ length: 4 + Math.floor(rnd() * 3) }, () => [String(num()), near(P / 60)]);
      case "sectors": { const c = last && rnd() < 0.6 ? last.n : num(); return [-2, -1, 0, 1, 2].map((k) => [String(next(c, k)), near(P / 60)]); }
      case "system": return [[seat % 2 ? "odd" : "high", Math.min(20 * 2 ** Math.min(losses, 5), v.maxBet, Math.max(10, Math.floor(P / 2 / 10) * 10))]];
      case "roller": return rnd() < 0.6 ? [[pick(["red", "black", "odd", "even", "low", "high"]), near(P / 3)]] : [[String(num()), near(P / 10)], [pick(["dozen1", "dozen2", "dozen3"]), near(P / 4)]];
      case "follower": {
        const others = new Map<string, number>();
        for (const b of v.bets) if (b.seat !== seat) others.set(b.spot, (others.get(b.spot) ?? 0) + b.amount);
        const best = [...others].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2);
        return best.length ? best.map(([s]) => [s, near(P / 20)]) : [[pick(["red", "black"]), unit]];
      }
      case "lucky": { const a = (seat * 7 + 11) % 37, b = (seat * 5 + 3) % 37; return [[String(a), near(P / 40)], [String(b), near(P / 40)], ...(last && last.n !== a && last.n !== b ? [[String(last.n), 10] as [string, number]] : [])]; }
    }
  };
  // Together no more than there is, and no more than allowed on a spot.
  const out = new Map<string, number>();
  let left = P;
  for (const [spot, want] of plan()) {
    const amount = Math.min(want, left, v.maxBet - (out.get(spot) ?? 0));
    if (amount < v.minBet || !SPOTS.has(spot)) continue;
    out.set(spot, (out.get(spot) ?? 0) + amount);
    left -= amount;
  }
  return [...out].map(([spot, amount]) => ({ spot, amount }));
}
