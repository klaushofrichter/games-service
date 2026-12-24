// AI players at the board's pace (D-141): with the table's board connected, an AI moves only once the board has
// shown everything sent so far, or the board stayed silent for the timeout. No board, or pacing off: no waiting.
import { afterEach, describe, expect, it } from "vitest";
import type { LogRecord } from "../apps/table-host/src/runtime.ts";
import { withStatistics } from "../apps/table-host/src/stats.ts";
import { Deck, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>> | null = null;
const open: Deck[] = [];
afterEach(async () => {
  for (const d of open.splice(0)) d.close();
  await t?.close();
  t = null;
});

const aiMoves = () => t!.host.table.runtime!.log.filter((r) => r.t === "intent" && r.by === "ai").length;

async function start(o: Record<string, unknown>) {
  t = await testHost({ allowNoLocalPlayer: true, ...o });
  await t.ok("POST", "/ai", {});
  await t.ok("POST", "/ai", {});
  await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
}

async function board(ack: boolean) {
  const b = await Deck.connect(t!.base, { role: "board", key: "test-key" } as never);
  open.push(b);
  if (ack)
    b.ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.ch === "game" && m.type === "board" && m.payload.seq) b.send("game", "idle", { seq: m.payload.seq });
    });
  return b;
}

describe("AI players at the board's pace", () => {
  it("wait for a board that has not shown the last move, until the timeout", async () => {
    await start({ boardPacing: true, boardPaceTimeoutMs: 600 });
    await board(false);
    await t!.ok("POST", "/game/start");
    await new Promise((r) => setTimeout(r, 300));
    expect(aiMoves()).toBe(0); // the board has not answered: nobody moves yet
    await until(() => aiMoves() > 0, 3000); // the board stayed silent: they go on after the timeout
  });

  it("go on as soon as the board has shown each move, and the game finishes", async () => {
    await start({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    await board(true);
    await t!.ok("POST", "/game/start");
    await until(() => t!.host.table.state().phase === "finished", 5000);
    expect(aiMoves()).toBe(6);
  });

  it("don't wait without a local board, or with pacing off", async () => {
    await start({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    await t!.ok("POST", "/game/start");
    await until(() => t!.host.table.state().phase === "finished", 5000);
    await t!.close();
    t = null;
    await start({ boardPacing: false, boardPaceTimeoutMs: 60_000 });
    await board(false);
    await t!.ok("POST", "/game/start");
    await until(() => t!.host.table.state().phase === "finished", 5000);
  });

  it("a board that goes away stops holding the game up", async () => {
    await start({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    const b = await board(false);
    await t!.ok("POST", "/game/start");
    await new Promise((r) => setTimeout(r, 200));
    expect(aiMoves()).toBe(0);
    b.close();
    await until(() => t!.host.table.state().phase === "finished", 5000);
  });

  it("a deck sees an AI player's move once the board has shown it; its own moves at once (D-143)", async () => {
    t = await testHost({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    const ann = await t.joinDeck("Ann");
    open.push(ann);
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
    const b = await board(false);
    const seqs: number[] = [];
    b.ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.ch === "game" && m.type === "board" && m.payload.seq) seqs.push(m.payload.seq);
    });
    await ann.request("lobby", "ready", { ready: true });
    await t!.ok("POST", "/game/start");
    const views = () => ann.messages.filter((m) => m.ch === "game" && m.type === "view").length;
    await until(() => views() > 0 && seqs.length > 0);
    const before = views();
    b.send("game", "idle", { seq: seqs.at(-1) }); // the board has shown the start: the AI guesses
    await until(() => aiMoves() === 1);
    await until(() => seqs.length >= 2);
    await new Promise((r) => setTimeout(r, 700));
    expect(views()).toBe(before); // the board has not shown the AI's guess yet: the phone doesn't have it either
    b.send("game", "idle", { seq: seqs.at(-1) });
    await until(() => views() === before + 1);
    // The log says when Ann's phone caught up with the board (D-395): her move's time starts there.
    const log = t!.host.table.runtime!.log;
    const aiGuess = log.findLast((r) => r.t === "intent" && r.by === "ai")!;
    const caughtUp = log.findLast((r): r is Extract<LogRecord, { t: "delivered" }> => r.t === "delivered")!;
    expect(caughtUp.at - aiGuess.at).toBeGreaterThanOrEqual(700);
    // Marked as shown on the board already, so a game's phone need not stage it again (D-157).
    expect(ann.messages.filter((m) => m.ch === "game" && m.type === "view").at(-1)!.payload.afterBoard).toBe(true);
    // Ann's own guess reaches her at once, whatever the board is doing.
    const r = await ann.request("game", "intent", { name: "guess", payload: "heads" });
    expect(r.type).toBe("ack");
    await until(() => views() === before + 2);
    expect(ann.messages.filter((m) => m.ch === "game" && m.type === "view").at(-1)!.payload.afterBoard).toBeUndefined();
    const annGuess = log.findLast((r): r is Extract<LogRecord, { t: "intent" }> => r.t === "intent" && r.by === "human")!;
    expect(caughtUp.seat).toBe(annGuess.seat);
    // Her guess took the time since her phone had the AI's, not the 0.7 s the board took to show it.
    const row = withStatistics({ text: "", highlights: {} }, log)!.play!.rows.find((r) => r[0] === "Ann")!;
    expect(parseFloat(String(row[2])) * 1000).toBeLessThan(annGuess.at - aiGuess.at - 500);
    // The live status (D-157): the board's progress, the AI players, what each phone is held back.
    const d = await t!.ok("GET", "/debug");
    expect(d.pacing).toMatchObject({ on: true, localBoard: true });
    expect(Array.isArray(d.ai) && Array.isArray(d.decks) && Array.isArray(d.trace)).toBe(true);
    expect(d.trace.some((x: { what: string }) => /^moves: guess/.test(x.what))).toBe(true);
  });

  it("the phones hear who won once the board has shown the end, and nothing of it before (D-461)", async () => {
    for (const how of ["shown", "silent", "gone"] as const) {
      t = await testHost({ boardPacing: true, boardPaceTimeoutMs: how === "silent" ? 300 : 60_000 });
      const ann = await t.joinDeck("Ann"), ben = await t.joinDeck("Ben");
      open.push(ann, ben);
      await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
      const b = await board(false);
      let seq = 0;
      b.ws.on("message", (raw) => { const m = JSON.parse(String(raw)); if (m.ch === "game" && m.type === "board" && m.payload.seq) seq = m.payload.seq; });
      for (const d of [ann, ben]) await d.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      const state = (d: Deck) => d.messages.filter((m) => m.ch === "lobby" && m.type === "state").at(-1)!.payload;
      await until(() => state(ann).phase === "active");
      await ann.request("game", "intent", { name: "guess", payload: "heads" });
      await ben.request("game", "intent", { name: "guess", payload: "tails" });
      await until(() => state(ann).phase === "finished" && state(ben).phase === "finished" && t!.host.table.runtime!.over !== null);
      expect(t.host.table.state().summary).not.toBeNull(); // the board has it
      expect([state(ann).summary, state(ben).summary, state(ann).resultPending]).toEqual([null, null, true]);
      expect(ann.messages.some((m) => m.ch === "game" && m.type === "view" && m.payload.over)).toBe(false);
      if (how === "shown") b.send("game", "idle", { seq });
      if (how === "gone") b.close();
      await until(() => !!state(ann).summary && !!state(ben).summary, 3000);
      expect(state(ann).resultPending).toBeUndefined();
      for (const d of open.splice(0)) d.close();
      await t.close();
      t = null;
    }
  });

  it("a game ended from the lobby tells the phones at once (D-461)", async () => {
    t = await testHost({ boardPacing: true, boardPaceTimeoutMs: 60_000 });
    const ann = await t.joinDeck("Ann");
    open.push(ann);
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
    await board(false);
    await ann.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await t.ok("POST", "/game/end");
    await until(() => !!ann.messages.filter((m) => m.ch === "lobby" && m.type === "state").at(-1)!.payload.summary, 3000);
  });
});
