// The AI players. Nobody can beat a wheel, so they don't play better or worse: each has a way to bet, for the company.
// They read only what everybody sees: the numbers that came, the chips on the cloth, their own points.
import { createRng } from "../../../packages/sdk/src/index.ts";
import { against, ORDER, pays, RED, SPOTS } from "../spots.ts";
import type { CharacterId } from "../people.ts";
import { VALUES } from "../assets/table.js";
import type { Step, View } from "../rules.ts";

const near = (x: number) => [...VALUES].reverse().find((v) => v <= x) ?? 10;
const next = (n: number, by: number) => ORDER[(ORDER.indexOf(n) + by + 37) % 37]!;

/** Who goes for the win on the last spin, and how: the first of these that would overtake the leader. The others stay as they are. */
type Pick = <T>(l: readonly T[]) => T;
const DOZENS = ["dozen1", "dozen2", "dozen3"], COLUMNS = ["column1", "column2", "column3"], EVENS = ["red", "black", "odd", "even", "low", "high"];
const FINISH: Partial<Record<CharacterId, (pick: Pick, seat: number) => string[][]>> = {
  colours: (pick) => [[pick(["red", "black"])], [pick(DOZENS)], line(pick), [String(pick(ORDER))]],
  roller: (pick) => [[pick(EVENS)], [pick([...DOZENS, ...COLUMNS])], [String(pick(ORDER))]],
  system: (pick) => { const l = pick([DOZENS, COLUMNS]), out = pick(l); return [l.filter((x) => x !== out), [pick(["odd", "high"])], [pick(l)], line(pick), [String(pick(ORDER))]]; },
  follower: (pick) => [line(pick), [String(pick(ORDER))]],
  lucky: (_, seat) => [luckyOf(seat).map(String), [String(luckyOf(seat)[0])]],
};
/** The lucky numbers of whoever sits there. */
function luckyOf(seat: number): [number, number] { return [(seat * 7 + 11) % 37, (seat * 5 + 3) % 37]; }
/** One bet on six numbers. */
function line(pick: Pick): string[] { const n = pick([1, 7, 13, 19, 25, 31]); return [`${n}-${n + 5}`]; }
/** The last spin: enough to be first if it comes, no more; whoever leads puts down as little as can be. Null: play as ever. */
function finish(v: View, seat: number, who: CharacterId, pick: Pick): [string, number][] | null {
  const ways = FINISH[who], me = v.players.find((p) => p.seat === seat), others = v.players.filter((p) => p.seat !== seat);
  if (!ways || !me || !others.length || v.round < v.rounds) return null;
  const all = ways(pick, seat), behind = Math.max(...others.map((p) => p.points - p.owed + p.staked)) - (me.points - me.owed);
  if (behind < 0) return [[all.at(-2)![0]!, v.minBet]];
  for (const spots of all) {
    const each = Math.ceil((behind + 1) / (pays(spots[0]!) + 1 - spots.length) / 10) * 10;
    if (each >= v.minBet && each <= v.maxBet && each * spots.length <= me.points) return spots.map((s) => [s, each]);
  }
  return null;
}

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
      case "lucky": { const [a, b] = luckyOf(seat); return [[String(a), near(P / 40)], [String(b), near(P / 40)], ...(last && last.n !== a && last.n !== b ? [[String(last.n), 10] as [string, number]] : [])]; }
    }
  };
  // Together no more than there is, and no more than allowed on a spot.
  const out = new Map<string, number>();
  let left = P;
  for (const [spot, want] of finish(v, seat, who, pick) ?? plan()) {
    const amount = Math.min(want, left, v.maxBet - (out.get(spot) ?? 0));
    if (amount < v.minBet || !SPOTS.has(spot) || against(new Set(out.keys()), spot)) continue;
    out.set(spot, (out.get(spot) ?? 0) + amount);
    left -= amount;
  }
  return [...out].map(([spot, amount]) => ({ spot, amount }));
}

/** How often somebody changes their mind just after the chips are down (Klaus): a system is a system. */
const MOODS: Record<CharacterId, number> = { cautious: 0.3, colours: 0.25, numbers: 0.4, sectors: 0.3, system: 0, roller: 0.3, follower: 0.5, lucky: 0.5 };
/** One second thought about these bets: another field of the same kind; or, with several, one less. Null: they stay. */
function second(bets: { spot: string; amount: number }[], rnd: () => number): Step | null {
  if (!bets.length) return null;
  const b = bets[Math.floor(rnd() * bets.length)]!, kind = SPOTS.get(b.spot)!.kind, held = new Set(bets.map((x) => x.spot)), rest = new Set([...held].filter((x) => x !== b.spot));
  if (bets.length > 1 && rnd() < 0.3) return { from: b.spot, to: null, amount: b.amount };
  const others = [...SPOTS.values()].filter((s) => s.kind === kind && !held.has(s.id) && !against(rest, s.id));
  return others.length ? { from: b.spot, to: others[Math.floor(rnd() * others.length)]!.id, amount: b.amount } : null;
}
/** (On the last spin those who go for the win mean what they bet.) */
const firm = (v: View, who: CharacterId) => who === "system" || (v.round >= v.rounds && !!FINISH[who]);
/** What the player does in this round, chip by chip: its bets, and now and then second thoughts. */
export function planOf(v: View, seat: number, who: CharacterId, salt: number): Step[] {
  const rnd = createRng(salt * 3 + 7), bets = betsOf(v, seat, who, salt), steps: Step[] = bets.map((b) => ({ to: b.spot, amount: b.amount }));
  const x = !firm(v, who) && rnd() < MOODS[who] ? second(bets, rnd) : null;
  return x ? [...steps, x] : steps;
}
/** Its chips lie, and somebody else still takes their time: it moves one, takes one back, or puts down another. */
export function thoughtOf(v: View, seat: number, who: CharacterId, salt: number): Step[] {
  if (firm(v, who)) return [];
  const rnd = createRng(salt * 5 + 11), lies = new Map<string, number>();
  for (const b of v.mine) lies.set(b.spot, (lies.get(b.spot) ?? 0) + b.amount);
  const bets = [...lies].map(([spot, amount]) => ({ spot, amount }));
  if (bets.length < 5 && rnd() < 0.35) {
    const more = betsOf(v, seat, who, salt).find((b) => !lies.has(b.spot) && !against(new Set(lies.keys()), b.spot));
    if (more) return [{ to: more.spot, amount: more.amount }];
  }
  const x = second(bets, rnd);
  return x ? [x] : [];
}
