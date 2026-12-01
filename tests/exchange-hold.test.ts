// D-352: the exchange window chooses how an incoming AI player plays (`POST /exchange` with `aiOptions`), and while an
// exchange window is open the running game holds (`POST /exchange/hold`): no moves, no AI moves, timers stopped; it goes
// on when the window closes, its board goes, or its lease runs out.
import { afterEach, describe, expect, it } from "vitest";
import { Table } from "../apps/table-host/src/table.ts";
import { replay } from "../apps/table-host/src/runtime.ts";
import { Deck, sleep, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>>;
const holdMs = Table.EXCHANGE_HOLD_MS;
afterEach(async () => {
  Table.EXCHANGE_HOLD_MS = holdMs;
  await t?.close();
});

const state = () => t.ok("GET", "/state");
/** The table's own board: its exchange windows hold the game, naming its connection (D-357). */
let board: Deck;
const hold = (body: Record<string, unknown>, by = board) => t.ok("POST", "/exchange/hold", { board: by.welcome.board, ...body });
const connectBoard = (o: Record<string, unknown> = {}) => Deck.connect(t.base, { role: "board", key: "test-key", ...o } as never);

/** Roulette with Ann and an AI player (Roulette's AI options: a play style, `conservative` by default). */
async function roulette() {
  t = await testHost();
  board = await connectBoard();
  const ann = await t.joinDeck("Ann");
  const { playerId: aiId } = await t.ok("POST", "/ai", {});
  await t.ok("POST", "/game/select", { gameId: "roulette", settings: { bettingSeconds: 5, rounds: 3 } });
  await ann.request("lobby", "ready", { ready: true });
  await t.ok("POST", "/game/start");
  await ann.waitView((v) => v.view.phase === "betting");
  const s = await state();
  return { ann, annSeat: s.players.find((p: any) => p.id === ann.playerId).seat as number, aiId: aiId as string, aiSeat: s.players.find((p: any) => p.id === aiId).seat as number };
}

describe("the incoming AI player's options (D-352)", () => {
  it("an exchange for an AI player takes the chosen options; invalid ones are refused and change nothing", async () => {
    const { annSeat, ann } = await roulette();
    const before = await state();
    for (const aiOptions of [{ style: "reckless" }, { speed: 3 }, "aggressive", { style: "x".repeat(80) }]) {
      const r = await t.api("POST", "/exchange", { seat: annSeat, kind: "ai", aiOptions });
      expect(r.status, JSON.stringify(aiOptions)).toBe(400);
    }
    expect((await t.api("POST", "/exchange", { seat: annSeat, kind: "local", aiOptions: { style: "aggressive" } })).status).toBe(400);
    const after = await state();
    expect(after.players.map((p: any) => p.id)).toEqual(before.players.map((p: any) => p.id)); // nobody was exchanged
    expect(after.exchange).toBeNull();
    const r = await t.ok("POST", "/exchange", { seat: annSeat, kind: "ai", aiOptions: { style: "aggressive" } });
    const ai = r.state.players.find((p: any) => p.id === r.playerId);
    expect(ai).toMatchObject({ kind: "ai", seat: annSeat, name: "Ann (AI)", aiOptions: { style: "aggressive" } });
    // (Found, not taken last: the new AI player may already have moved.)
    expect(t.host.table.runtime!.log.findLast((r: any) => r.t === "seatChanged")).toMatchObject({ t: "seatChanged", seat: { seat: annSeat, kind: "ai" }, aiOptions: { style: "aggressive" } });
    ann.close();
  });

  it("without aiOptions, the incoming AI player gets the defaults or a drawn style, as before", async () => {
    const { annSeat } = await roulette();
    const r = await t.ok("POST", "/exchange", { seat: annSeat, kind: "ai" });
    expect(["conservative", "aggressive", "erratic"]).toContain(r.state.players.find((p: any) => p.id === r.playerId).aiOptions.style);
  });

  it("for a seat an AI player has, aiOptions change its options; without them it is still refused", async () => {
    const { aiId, aiSeat } = await roulette();
    expect((await t.api("POST", "/exchange", { seat: aiSeat, kind: "ai" })).status).toBe(409);
    const r = await t.ok("POST", "/exchange", { seat: aiSeat, kind: "ai", aiOptions: { style: "erratic" } });
    expect(r.playerId).toBe(aiId); // the same AI player, playing differently from its next move
    expect(r.state.players.find((p: any) => p.id === aiId).aiOptions).toMatchObject({ style: "erratic" });
    expect(t.host.table.runtime!.log.findLast((r: any) => r.t === "aiOptions")).toMatchObject({ t: "aiOptions", seat: aiSeat, aiOptions: { style: "erratic" } });
    expect((await t.api("POST", "/exchange", { seat: aiSeat, kind: "ai", aiOptions: { style: "nope" } })).status).toBe(400);
  });
});

describe("the game holds while an exchange window is open (D-352)", () => {
  it("holds: no moves, no AI moves, timers stopped; closing the window resumes with the time left", async () => {
    const { ann, annSeat } = await roulette();
    const log = t.host.table.runtime!.log;
    await hold({ id: "w1", seat: annSeat });
    const s = await ann.waitState((x) => x.phase === "paused");
    expect(s.pause).toMatchObject({ reason: "exchange", exchange: { seat: annSeat, name: "Ann" } });
    expect(log.at(-1)).toMatchObject({ t: "pause", reason: "exchange" });
    expect(t.host.table.runtime!.timerDeadlines()).toEqual({});
    expect((await ann.request("game", "intent", { name: "placeBet", payload: { type: "red", amount: 10 } })).payload.message).toMatch(/paused/);
    expect((await t.api("POST", "/game/resume")).status).toBe(409); // only closing the window resumes it
    const n = log.length;
    await sleep(300); // an AI player would have bet by now (aiDelayMs 5)
    expect(log.length).toBe(n);
    // A second window (another board) holds too; the game goes on only when both are closed.
    await hold({ id: "w2", seat: annSeat });
    await hold({ id: "w1", open: false });
    expect((await state()).phase).toBe("paused");
    await hold({ id: "w2", open: false });
    const back = await ann.waitState((x) => x.phase === "active");
    expect(back.pause).toBeNull();
    expect(log.findLast((r: any) => r.t === "resume")).toMatchObject({ t: "resume", reason: "exchange" });
    const v = await ann.waitView((x) => x.timers?.betting !== undefined);
    expect(v.timers.betting - v.now).toBeGreaterThan(3000); // the betting time left was kept
    // The AI players move again.
    await until(() => (log.slice(n).some((r: any) => r.t === "intent" && r.by === "ai") ? true : null));
    expect((await ann.request("game", "intent", { name: "placeBet", payload: { type: "red", amount: 10 } })).type).toBe("ack");
  });

  it("an exchange made in the held window goes through, and the game goes on when it closes; the log replays", async () => {
    const { annSeat } = await roulette();
    await hold({ id: "w1", seat: annSeat });
    await sleep(50);
    const r = await t.ok("POST", "/exchange", { seat: annSeat, kind: "ai", aiOptions: { style: "aggressive" } });
    expect(r.state.phase).toBe("paused"); // still held: the window is open
    await hold({ id: "w1", open: false });
    expect((await state()).phase).toBe("active");
    await t.ok("POST", "/game/end");
    const rt = t.host.table.runtime!;
    await until(() => (rt.over ? true : null));
    const end = rt.log.at(-1) as { t: string; stateHash: string };
    expect(end.t).toBe("end");
    expect(replay(rt.manifest, rt.def, rt.log)).toBe(end.stateHash);
  });

  it("is released when the board that opened it disconnects", async () => {
    const { ann, annSeat } = await roulette();
    await hold({ id: "w1", seat: annSeat });
    await ann.waitState((x) => x.phase === "paused" && x.pause?.reason === "exchange");
    board.close();
    await ann.waitState((x) => x.phase === "active");
  });

  it("is released when its lease runs out (a board gone without a word), and renewing keeps it", async () => {
    Table.EXCHANGE_HOLD_MS = 250;
    const { ann, annSeat } = await roulette();
    await hold({ id: "w1", seat: annSeat });
    for (let i = 0; i < 4; i++) {
      await sleep(120);
      await hold({ id: "w1", seat: annSeat }); // the open window renews it
    }
    expect((await state()).phase).toBe("paused");
    await ann.waitState((x) => x.phase === "active");
  });

  it("a pause that came while held (the service lost) takes over when the window closes; a hold needs a running game", async () => {
    t = await testHost();
    board = await connectBoard();
    expect((await t.api("POST", "/exchange/hold", { id: "w1", seat: 0, board: board.welcome.board })).status).toBe(409); // no game
    expect((await t.api("POST", "/exchange/hold", { seat: 0, board: board.welcome.board })).status).toBe(400); // no id
    board.close();
    await t.close();
    const { ann, annSeat } = await roulette();
    await hold({ id: "w1", seat: annSeat });
    t.host.table.setCloud({ status: "online" });
    t.host.table.setCloud({ status: "offline" }); // the service goes while held: the hold stays the reason shown
    expect((await state()).pause.reason).toBe("exchange");
    await hold({ id: "w1", open: false });
    expect((await state()).pause.reason).toBe("cloud"); // closing the window: the cloud pause takes over
    t.host.table.setCloud({ status: "online" });
    await ann.waitState((x) => x.phase === "active");
  });

  it("ends with the game", async () => {
    const { annSeat } = await roulette();
    await hold({ id: "w1", seat: annSeat });
    await t.ok("POST", "/game/end");
    await until(async () => ((await state()).phase === "finished" ? true : null));
    expect(t.host.table.exchangeHeld).toBe(false);
  });
});

describe("a hold belongs to the board whose window holds (D-357)", () => {
  it("the table's board names its connection; a replaced board's holds end, and it can't hold again", async () => {
    const { ann, annSeat } = await roulette();
    expect(board.welcome.board).toMatch(/^[\w-]{8,}$/);
    const r = await t.api("POST", "/exchange/hold", { id: "w0", seat: annSeat }); // no board named
    expect(r).toMatchObject({ status: 409, body: { code: "board-replaced" } });
    await hold({ id: "w1", seat: annSeat });
    await ann.waitState((x) => x.pause?.reason === "exchange");
    // Another window takes the board over (D-132, D-190): the old one's window holds no more.
    const other = await connectBoard({ takeover: true });
    expect(other.welcome.board).not.toBe(board.welcome.board);
    await ann.waitState((x) => x.phase === "active");
    expect(t.host.table.exchangeHeld).toBe(false);
    // The old board's renewal every 15 s is refused and holds nothing.
    expect((await t.api("POST", "/exchange/hold", { id: "w1", seat: annSeat, board: board.welcome.board })).status).toBe(409);
    expect(t.host.table.exchangeHeld).toBe(false);
    // The new board holds as before.
    await hold({ id: "w2", seat: annSeat }, other);
    expect((await state()).phase).toBe("paused");
    await hold({ id: "w2", open: false }, other);
    expect((await state()).phase).toBe("active");
    other.close();
  });

  it("one board can neither close nor renew another board's window", async () => {
    const { ann, annSeat } = await roulette();
    t.host.table.joinRemote("Rita", "sess-rita"); // a remote player (unseated) whose board has control
    await hold({ id: "w1", seat: annSeat });
    await ann.waitState((x) => x.pause?.reason === "exchange");
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "w1", open: false })).status).toBe(200);
    expect(t.host.table.exchangeHeld).toBe(true); // not Rita's window
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "w1", seat: annSeat })).status).toBe(409);
    await hold({ id: "w1", open: false });
    expect(t.host.table.exchangeHeld).toBe(false);
  });
});

describe("a remote board lets go of its hold without board control (D-357)", () => {
  /** Roulette with Ann at the table and Rita, a remote player with board control. */
  async function withRita() {
    t = await testHost();
    board = await connectBoard();
    const ann = await t.joinDeck("Ann");
    const rita = t.host.table.joinRemote("Rita", "sess-rita");
    await t.ok("POST", "/game/select", { gameId: "roulette", settings: { bettingSeconds: 5, rounds: 3 } });
    t.host.table.setReady(rita.playerId, true);
    await ann.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await ann.waitView((v) => v.view.phase === "betting");
    const s = await state();
    return { ann, ritaId: rita.playerId, ritaSeat: s.players.find((p: any) => p.id === rita.playerId).seat as number };
  }

  it("Rita exchanges her own seat for an AI player: her window's close is taken, and the game goes on", async () => {
    const { ann, ritaSeat } = await withRita();
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", seat: ritaSeat })).status).toBe(200);
    await ann.waitState((x) => x.pause?.reason === "exchange");
    expect((await t.remoteApi("sess-rita", "POST", "/exchange", { seat: ritaSeat, kind: "ai" })).status).toBe(200);
    expect(t.host.table.remoteControlAllowed("sess-rita")).toBe(false); // no player of hers any more
    const r = await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", open: false });
    expect(r.status).toBe(200);
    await ann.waitState((x) => x.phase === "active");
    expect(t.host.table.exchangeHeld).toBe(false);
    // Anything else still needs board control, and opening a hold too.
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r2", seat: 0 })).status).toBe(403);
    expect((await t.remoteApi("sess-rita", "POST", "/exchange", { seat: 0, kind: "ai" })).status).toBe(403);
  });

  it("switching board control off lets go of a remote board's hold at once; the table's own board's stays", async () => {
    const { ann, ritaSeat } = await withRita();
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", seat: ritaSeat })).status).toBe(200);
    await ann.waitState((x) => x.pause?.reason === "exchange");
    await t.ok("POST", "/remote", { boardControl: false });
    await ann.waitState((x) => x.phase === "active");
    await hold({ id: "w1", seat: ritaSeat });
    expect((await state()).phase).toBe("paused");
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", open: false })).status).toBe(200);
    expect(t.host.table.exchangeHeld).toBe(true);
  });

  it("a remote player who leaves from the phone: their board's hold ends", async () => {
    const { ann, ritaId, ritaSeat } = await withRita();
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", seat: ritaSeat })).status).toBe(200);
    await ann.waitState((x) => x.pause?.reason === "exchange");
    t.host.table.leave(ritaId);
    await ann.waitState((x) => x.phase === "active");
    expect((await t.remoteApi("sess-rita", "POST", "/exchange/hold", { id: "r1", open: false })).status).toBe(200);
  });
});
