// D-431 (superseding D-015's and D-049's pause): a running game goes on when the table loses the service, or the
// service disconnects it; nothing of it pauses, and its AI players go on playing. A savable game can be saved and
// ended from the running game (`POST /game/save`).
import { afterEach, describe, expect, it } from "vitest";
import { pairTable, testHost, until } from "./helpers.ts";
import { startCloud } from "../apps/cloud/src/server.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { replay } from "../apps/table-host/src/runtime.ts";

let t: Awaited<ReturnType<typeof testHost>>;
afterEach(async () => {
  await t?.close();
});

async function startRoulette(host: typeof t, ai = false) {
  const a = await host.joinDeck("Ann");
  if (ai) await host.ok("POST", "/ai", {});
  await host.ok("POST", "/game/select", { gameId: "roulette", settings: { bettingSeconds: 5, rounds: 2 } });
  await a.request("lobby", "ready", { ready: true });
  await host.ok("POST", "/game/start");
  await a.waitView((v) => v.view.phase === "betting");
  return a;
}

describe("a running game without the service (D-431)", () => {
  it("goes on when the connection is lost: timers run, moves are taken, AI players play, nothing is logged as a pause", async () => {
    t = await testHost();
    t.host.table.setCloud({ status: "online" });
    const a = await startRoulette(t, true);
    t.host.table.setCloud({ status: "offline" });
    expect(t.host.table.state()).toMatchObject({ phase: "active", pause: null });
    expect(t.host.table.runtime!.timerDeadlines()).not.toEqual({});
    expect((await a.request("game", "intent", { name: "placeBet", payload: { type: "red", amount: 10 } })).type).toBe("ack");
    // The AI player bets too (aiDelayMs is short in tests): the AI was not stopped.
    await until(() => t.host.table.runtime!.log.some((r) => r.t === "intent" && r.by === "ai"));
    t.host.table.setCloud({ status: "online" });
    expect(t.host.table.state()).toMatchObject({ phase: "active", pause: null });
    expect(t.host.table.runtime!.log.some((r) => r.t === "pause" || r.t === "resume")).toBe(false);
  });

  it("goes on when an admin disconnects the table (revoked)", async () => {
    t = await testHost();
    t.host.table.setCloud({ status: "online" });
    const a = await startRoulette(t);
    t.host.table.setCloud({ status: "revoked" });
    expect(t.host.table.phase).toBe("active");
    expect((await a.request("game", "intent", { name: "placeBet", payload: { type: "red", amount: 10 } })).type).toBe("ack");
  });

  it("has no Continue: the pause window of a lost service is gone", async () => {
    t = await testHost();
    await startRoulette(t);
    expect((await t.api("POST", "/game/resume")).status).toBe(404);
  });

  it("saves a savable game and exits; the save replays to the saved position", async () => {
    t = await testHost();
    const a = await t.joinDeck("Ann");
    const b = await t.joinDeck("Ben");
    await t.ok("POST", "/game/select", { gameId: "pachisi", settings: { turnSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await b.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    for (let i = 0; i < 6; i++) {
      const board = (await t.ok("GET", "/game/board")).view;
      const d = board.turn === 0 ? a : b;
      if (board.phase === "roll") await d.request("game", "intent", { name: "roll" });
      else await d.request("game", "intent", { name: "move", payload: { token: board.players.find((p: any) => p.seat === board.turn).tokens.findIndex((x: number) => x !== 44) } });
    }
    const stateHash = (await import("../apps/table-host/src/runtime.ts")).stateHash(t.host.table.runtime!.state);
    const r = await t.ok("POST", "/game/save");
    expect(r.saveId).toMatch(/pachisi-save/);
    const done = await a.waitState((x) => x.phase === "finished");
    expect(done.summary?.text).toMatch(/saved/);
    const saves = await t.ok("GET", "/saves");
    expect(saves[0]).toMatchObject({ id: r.saveId, gameId: "pachisi" });
    const save = JSON.parse(await readFile(join(t.host.logs.dir, "..", "saves", `${r.saveId}.json`), "utf8"));
    const g = t.host.table.games.get("pachisi")!;
    expect(replay(g.manifest, g.def, save.log)).toBe(stateHash);
  });

  it("refuses to save games that do not support it", async () => {
    t = await testHost();
    await startRoulette(t);
    expect((await t.api("POST", "/game/save")).body.error).toMatch(/cannot be saved/);
  });

  it("goes on when the real cloud service goes away", async () => {
    const ADMIN = "admin-token-for-tests-123";
    const cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://example.test" });
    const base = `http://127.0.0.1:${cloud.port}`;
    t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 60 });
    await pairTable(t, base, ADMIN);
    const a = await startRoulette(t);
    await cloud.close();
    await a.waitState((x) => x.cloud.status === "offline");
    expect(t.host.table.phase).toBe("active");
    expect((await a.request("game", "intent", { name: "placeBet", payload: { type: "red", amount: 10 } })).type).toBe("ack");
  });
});
