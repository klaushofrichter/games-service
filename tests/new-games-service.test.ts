// D-432 (Klaus): a table set up with the game service starts new games only while it is connected to it; a running
// game finishes regardless (D-431), and a local table (no service) is unaffected. Waiting for an admin's approval
// (pending) does not stop new games.
import { afterEach, describe, expect, it } from "vitest";
import { testHost } from "./helpers.ts";
import { SERVICE_NEED } from "../apps/table-host/src/table.ts";

let t: Awaited<ReturnType<typeof testHost>>;
afterEach(async () => {
  await t?.close();
});

/** Ann joins and is ready for one round of Coin Flip; resolves with her deck. */
async function readyCoinFlip(host: typeof t) {
  const a = await host.joinDeck("Ann");
  await host.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
  await a.request("lobby", "ready", { ready: true });
  return a;
}

const coinFlip = async (host: typeof t) => (await host.ok("GET", "/games")).find((g: any) => g.id === "coin-flip");

describe("new games need the game service on a table set up with it (D-432)", () => {
  it("a local table starts new games without the service", async () => {
    t = await testHost();
    expect(t.host.table.cloud.status).toBe("disabled");
    expect(t.host.table.newGamesWait).toBe(false);
    await readyCoinFlip(t);
    expect((await coinFlip(t)).needs).not.toContain(SERVICE_NEED);
    await t.ok("POST", "/game/start");
    expect(t.host.table.phase).toBe("active");
  });

  for (const status of ["offline", "revoked", "disabled"] as const) {
    it(`a service table that is ${status === "disabled" ? "not connected yet" : status} lets a game be chosen but not started`, async () => {
      t = await testHost();
      t.host.table.usesService = true;
      t.host.table.setCloud({ status });
      await readyCoinFlip(t);
      const g = await coinFlip(t);
      expect(g.selectable).toBe(true); // chosen, players gathered; only the start waits
      expect(g.needs[0]).toBe(SERVICE_NEED);
      expect(t.host.table.state().game?.needs).toEqual([SERVICE_NEED]);
      const r = await t.api("POST", "/game/start");
      expect(r.status).toBe(409);
      expect(r.body.error).toBe(`Coin Flip ${SERVICE_NEED}`);
      expect(t.host.table.phase).toBe("ready"); // the selection stays
      // Back online: the same selection starts.
      t.host.table.setCloud({ status: "online" });
      expect(t.host.table.state().game?.needs).toEqual([]);
      await t.ok("POST", "/game/start");
      expect(t.host.table.phase).toBe("active");
    });
  }

  it("a service table waiting for an admin's approval (pending) starts new games", async () => {
    t = await testHost();
    t.host.table.usesService = true;
    t.host.table.setCloud({ status: "pending", pairingCode: "ABC123" });
    await readyCoinFlip(t);
    expect((await coinFlip(t)).needs).not.toContain(SERVICE_NEED);
    await t.ok("POST", "/game/start");
    expect(t.host.table.phase).toBe("active");
  });

  it("the games list changes when new games start waiting, so boards fetch it again", async () => {
    t = await testHost();
    t.host.table.usesService = true;
    t.host.table.setCloud({ status: "online" });
    const online = t.host.table.state().gamesKey;
    t.host.table.setCloud({ status: "offline" });
    expect(t.host.table.state().gamesKey).not.toBe(online);
  });

  it("a running game finishes without the service; the next one waits for it", async () => {
    t = await testHost();
    t.host.table.usesService = true;
    t.host.table.setCloud({ status: "online" });
    const a = await readyCoinFlip(t);
    await t.ok("POST", "/game/start");
    t.host.table.setCloud({ status: "offline" });
    expect(t.host.table.phase).toBe("active");
    expect((await a.request("game", "intent", { name: "guess", payload: "heads" })).type).toBe("ack");
    await a.waitState((x) => x.phase === "finished");
    // Play again: the game is chosen again, but it does not start until the service is back.
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    expect((await t.api("POST", "/game/start")).status).toBe(409);
    t.host.table.setCloud({ status: "online" });
    await t.ok("POST", "/game/start");
    expect(t.host.table.phase).toBe("active");
  });
});
