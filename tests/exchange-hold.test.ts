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

/** Roulette with Ann and an AI player (Roulette's AI options: a play style, `conservative` by default). */
async function roulette() {
  t = await testHost();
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
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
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
    await t.ok("POST", "/exchange/hold", { id: "w2", seat: annSeat });
    await t.ok("POST", "/exchange/hold", { id: "w1", open: false });
    expect((await state()).phase).toBe("paused");
    await t.ok("POST", "/exchange/hold", { id: "w2", open: false });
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
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
    await sleep(50);
    const r = await t.ok("POST", "/exchange", { seat: annSeat, kind: "ai", aiOptions: { style: "aggressive" } });
    expect(r.state.phase).toBe("paused"); // still held: the window is open
    await t.ok("POST", "/exchange/hold", { id: "w1", open: false });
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
    const board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
    await ann.waitState((x) => x.phase === "paused" && x.pause?.reason === "exchange");
    board.close();
    await ann.waitState((x) => x.phase === "active");
  });

  it("is released when its lease runs out (a board gone without a word), and renewing keeps it", async () => {
    Table.EXCHANGE_HOLD_MS = 250;
    const { ann, annSeat } = await roulette();
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
    for (let i = 0; i < 4; i++) {
      await sleep(120);
      await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat }); // the open window renews it
    }
    expect((await state()).phase).toBe("paused");
    await ann.waitState((x) => x.phase === "active");
  });

  it("a pause that came while held (the service lost) takes over when the window closes; a hold needs a running game", async () => {
    t = await testHost();
    expect((await t.api("POST", "/exchange/hold", { id: "w1", seat: 0 })).status).toBe(409); // no game
    expect((await t.api("POST", "/exchange/hold", { seat: 0 })).status).toBe(400); // no id
    await t.close();
    const { ann, annSeat } = await roulette();
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
    t.host.table.setCloud({ status: "online" });
    t.host.table.setCloud({ status: "offline" }); // the service goes while held: the hold stays the reason shown
    expect((await state()).pause.reason).toBe("exchange");
    await t.ok("POST", "/exchange/hold", { id: "w1", open: false });
    expect((await state()).pause.reason).toBe("cloud"); // closing the window: the cloud pause takes over
    t.host.table.setCloud({ status: "online" });
    await ann.waitState((x) => x.phase === "active");
  });

  it("ends with the game", async () => {
    const { annSeat } = await roulette();
    await t.ok("POST", "/exchange/hold", { id: "w1", seat: annSeat });
    await t.ok("POST", "/game/end");
    await until(async () => ((await state()).phase === "finished" ? true : null));
    expect(t.host.table.exchangeHeld).toBe(false);
  });
});
