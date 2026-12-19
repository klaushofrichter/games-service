// D-396: the game's clock waits for the table's board. After an AI player's move the phones get it once the board has
// shown it (D-143); until then timers keep their time and game time stands still, so a turn timer starts when the next
// player's phone shows their turn, and the phone's countdown says the time really left.
import { afterEach, describe, expect, it } from "vitest";
import { defineGame } from "../packages/sdk/src/index.ts";
import { manifestSchema } from "../packages/protocol/src/index.ts";
import { GameRuntime, replay, type Clock } from "../apps/table-host/src/runtime.ts";
import { Deck, testHost, until } from "./helpers.ts";

/** A clock the test moves by hand; timers fire as it passes them. */
class TickClock implements Clock {
  t = 1_000_000;
  private q: { at: number; fn: () => void; id: number }[] = [];
  private n = 0;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = ++this.n;
    this.q.push({ at: this.t + ms, fn, id });
    return id;
  }
  clearTimeout(h: unknown) {
    this.q = this.q.filter((x) => x.id !== h);
  }
  tick(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.q[0];
      if (!next || next.at > end) break;
      this.q.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

// A turn game: each move gives the turn to the other seat with a 10 s turn timer; the timer passes the turn on.
type S = { turn: number; log: [string, number][] };
const def = defineGame<S>({
  setup: (ctx) => (ctx.setTimer("turn", 10_000), { turn: 0, log: [] }),
  onIntent: (s, seat, intent, ctx) => {
    if (seat !== s.turn) return { reject: "not your turn" };
    ctx.setTimer("turn", 10_000);
    return { state: { turn: 1 - seat, log: [...s.log, [`move${seat}`, ctx.now()]] } };
  },
  onTimer: (s, id, ctx) => (ctx.setTimer("turn", 10_000), { state: { turn: 1 - s.turn, log: [...s.log, [`timeout${s.turn}`, ctx.now()]] } }),
  view: (s) => s,
  boardView: (s) => s,
  isOver: () => null,
});
const manifest = manifestSchema.parse({
  id: "turn-test", name: "Turn test", version: "1.0.0", sdk: "^0.1", players: { min: 2, max: 2 }, turnModel: "sequential",
  seatLayouts: [2], edges: ["north", "south"],
});
const seats = [0, 1].map((seat) => ({ seat, playerId: `p${seat}`, name: `P${seat}`, kind: "human" as const }));

describe("the runtime's clock held for the board (D-396)", () => {
  it("keeps a turn timer's full time and leaves the hold out of game time; nothing is logged; replay is the same", () => {
    const clock = new TickClock();
    const rt = new GameRuntime(manifest, def, 1, {}, seats, clock);
    clock.tick(2000);
    expect(rt.holdForBoard()).toBe(true); // an AI player's move, held for the board
    rt.submit(0, { name: "move" }, "ai");
    expect(rt.timerDeadlines()).toEqual({}); // the next player's turn timer waits: no countdown yet
    clock.tick(15_000); // the board shows the move for 15 s: more than the turn's 10 s, and nothing runs out
    expect(rt.gameTime()).toBe(2000);
    expect((rt.state as S).turn).toBe(1);
    rt.releaseForBoard(); // the phone gets the turn
    expect(rt.timerDeadlines()).toEqual({ turn: clock.t + 10_000 });
    clock.tick(9_999);
    expect((rt.state as S).log).toEqual([["move0", 2000]]);
    clock.tick(1);
    expect((rt.state as S).log).toEqual([["move0", 2000], ["timeout1", 12_000]]); // 10 s of game time after the move
    expect(rt.log.map((r) => r.t)).toEqual(["start", "intent", "timer"]); // the hold is not a logged pause
    rt.finish("terminated", null);
    expect(replay(manifest, def, rt.log)).toBe((rt.log.at(-1) as { stateHash: string }).stateHash);
  });

  it("goes with a pause: either one keeps the clock still, a resume does not end the hold or the hold a pause", () => {
    const clock = new TickClock();
    const rt = new GameRuntime(manifest, def, 1, {}, seats, clock);
    rt.holdForBoard();
    rt.pause("player");
    clock.tick(5000);
    rt.releaseForBoard();
    expect(rt.timerDeadlines()).toEqual({}); // still paused
    rt.holdForBoard();
    rt.resume("player");
    expect(rt.timerDeadlines()).toEqual({}); // still held
    clock.tick(5000);
    rt.releaseForBoard();
    expect(rt.timerDeadlines()).toEqual({ turn: clock.t + 10_000 });
    expect(rt.gameTime()).toBe(0);
    expect(rt.log.map((r) => r.t)).toEqual(["start", "pause", "resume"]);
  });

  it("a timer waiting for the board can be skipped (the board's Next), not one in a pause", () => {
    const clock = new TickClock();
    const rt = new GameRuntime(manifest, def, 1, {}, seats, clock);
    rt.holdForBoard();
    expect(rt.skipTimer("turn")).toBe(true);
    expect((rt.state as S).log).toEqual([["timeout0", 0]]);
    rt.releaseForBoard();
    rt.pause("player");
    expect(rt.skipTimer("turn")).toBe(false);
  });
});

// ---------- on the table ----------

let t: Awaited<ReturnType<typeof testHost>> | null = null;
const open: Deck[] = [];
afterEach(async () => {
  for (const d of open.splice(0)) d.close();
  await t?.close();
  t = null;
});

type Host = Awaited<ReturnType<typeof testHost>>;
async function board(t: Host) {
  const b = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
  open.push(b);
  const seqs: number[] = [];
  b.ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    if (m.ch === "game" && m.type === "board" && m.payload.seq) seqs.push(m.payload.seq);
  });
  return { b, seqs, shown: () => b.send("game", "idle", { seq: seqs.at(-1) }) };
}

const ROUND_MS = 5000;

describe("on the table (D-396)", () => {
  it("a round timer set by an AI player's move starts when the phone gets it, and the phone's countdown is right", async () => {
    t = await testHost({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    const ann = await t.joinDeck("Ann");
    open.push(ann);
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: ROUND_MS / 1000 } });
    const { seqs, shown } = await board(t);
    await ann.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const rt = () => t!.host.table.runtime!;
    const views = () => ann.messages.filter((m) => m.ch === "game" && m.type === "view");
    await until(() => views().length > 0 && seqs.length > 0);
    // Ann guesses first; the AI player's guess then ends round 1 and sets round 2's timer.
    await ann.request("game", "intent", { name: "guess", payload: "heads" });
    await until(() => seqs.length >= 2);
    shown();
    await until(() => rt().log.some((r) => r.t === "intent" && r.by === "ai"));
    await until(() => seqs.at(-1) === t!.host.table.debugStatus().pacing.sent); // the board has the AI's guess
    const before = views().length;
    // The board shows the flip for 1.5 s: round 2's timer waits, and Ann's phone has nothing yet.
    await new Promise((r) => setTimeout(r, 1500));
    expect(rt().heldForBoard).toBe(true);
    expect(rt().timerDeadlines()).toEqual({});
    expect(views().length).toBe(before);
    // The deadline the table sets as the board reports the flip shown (the AI player guesses round 2 right after, and
    // the clock waits for the board again).
    let deadline = 0;
    t.host.table.prependOnceListener("boardShown", () => (deadline = rt().timerDeadlines().round ?? 0));
    shown();
    await until(() => views().length > before);
    const got = Date.now();
    const m = views().at(-1)!.payload;
    // The phone's countdown (remainingMs: deadline - now - time since it arrived) is the time the table really has left.
    const shownLeft = m.timers.round - m.now;
    const realLeft = deadline - got;
    expect(Math.abs(shownLeft - realLeft)).toBeLessThan(150);
    expect(realLeft).toBeGreaterThan(ROUND_MS - 300); // the 1.5 s on the board took nothing from round 2
  });

  it("a phone away does not stop the timer: it runs out and the game goes on (the table plays for nobody, the round ends)", async () => {
    t = await testHost({ boardPacing: false });
    const ann = await t.joinDeck("Ann");
    const ben = await t.joinDeck("Ben");
    open.push(ben);
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 1 } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await ben.request("game", "intent", { name: "guess", payload: "heads" });
    ann.close(); // Ann's phone goes away in her turn
    await until(() => t!.host.table.runtime!.log.some((r) => r.t === "timer" && r.id === "round"), 4000);
    expect(t.host.table.state().phase).toBe("active");
  });

  it("AI players without a board (or pacing off) never hold the clock: timers run as before", async () => {
    t = await testHost({ boardPacing: true, allowNoLocalPlayer: true });
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 2, roundSeconds: 30 } });
    const seen: boolean[] = [];
    const rt0 = () => t!.host.table.runtime;
    t.host.table.on("game", () => rt0() && seen.push(rt0()!.heldForBoard || !rt0()!.timerDeadlines().round));
    await t.ok("POST", "/game/start");
    await until(() => t!.host.table.state().phase === "finished", 5000);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.slice(0, -1).every((x) => x === false)).toBe(true); // every update but the last carried a running round
  });
});
