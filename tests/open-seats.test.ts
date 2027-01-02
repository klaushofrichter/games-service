// People and AI players who come in while a game runs (D-562): only into a game that takes them, onto the seat the board offers.
import { describe, expect, it } from "vitest";
import { testHost } from "./helpers.ts";


describe("free seats of a running game", () => {
  it("are offered in Casino: an AI player with its character, then a phone, each on the seat that was asked for", async () => {
    const t = await testHost();
    try {
      const ann = await t.joinDeck("Ann");
      await t.ok("POST", "/game/select", { gameId: "casino" });
      expect((await t.ok("GET", "/state")).openSeats).toEqual([]);
      await t.ok("POST", "/game/start", { force: true, evenNotReady: true });
      const own = (await t.ok("GET", "/state")).players[0].seat;
      expect((await t.ok("GET", "/state")).openSeats).toEqual([0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== own));
      const { playerId } = await t.ok("POST", "/ai", { seat: 5, aiOptions: { character: "roller" } });
      let s = await t.ok("GET", "/state");
      expect(s.players.find((p: any) => p.id === playerId)).toMatchObject({ seat: 5, kind: "ai", aiOptions: { character: "roller" } });
      await t.ok("POST", "/open-seat", { seat: 6 });
      const cleo = await t.joinDeck("Cleo");
      await cleo.waitView((m: any) => m.view?.players?.length === 3);
      s = await t.ok("GET", "/state");
      expect(s.players.find((p: any) => p.name === "Cleo").seat).toBe(6);
      expect(s.openSeats).toHaveLength(5);
      expect((await cleo.request("game", "intent", { name: "bet", payload: { bets: [{ spot: "red", amount: 50 }] } })).type).toBe("ack");
      for (const [path, body] of [["/ai", { seat: 6 }], ["/open-seat", { seat: 6 }], ["/ai", { seat: 7, aiOptions: { character: "cheat" } }]] as const) expect((await t.api("POST", path, body)).status).toBeGreaterThanOrEqual(400);
      expect((await t.ok("GET", "/state")).players).toHaveLength(3);
    } finally { await t.close(); }
  });
  it("come from AI players that are taken out, where the game allows it, and never from people (D-586)", async () => {
    const t = await testHost();
    try {
      const ann = await t.joinDeck("Ann");
      await t.ok("POST", "/ai", {});
      await t.ok("POST", "/game/select", { gameId: "casino" });
      expect((await t.ok("GET", "/state")).removable).toEqual([]);
      await t.ok("POST", "/game/start", { force: true, evenNotReady: true });
      const s = await t.ok("GET", "/state"), ai = s.players.find((p: any) => p.kind === "ai"), human = s.players.find((p: any) => p.kind === "human");
      expect(s.removable).toEqual([ai.id]);
      await t.ok("POST", "/exchange", { seat: ai.seat, kind: "local" });
      expect((await t.api("DELETE", `/players/${human.id}`)).status).toBe(409);
      await t.ok("DELETE", `/players/${ai.id}`);
      await ann.waitView((m: any) => m.view?.players?.length === 1);
      const after = await t.ok("GET", "/state");
      expect(after).toMatchObject({ phase: "active", exchange: null, removable: [] });
      expect(after.players.map((p: any) => p.name)).toEqual(["Ann"]);
      expect(after.openSeats).toContain(ai.seat);
      expect(t.host.table.runtime!.log.findLast((r: any) => r.t === "seatLeft")).toMatchObject({ seat: { seat: ai.seat, name: ai.name } });
      const { playerId } = await t.ok("POST", "/ai", { seat: ai.seat });
      expect((await t.ok("GET", "/state")).removable).toEqual([playerId]);
    } finally { await t.close(); }
  });
  it("don't come about in a game that doesn't allow it, though people may join it", async () => {
    const t = await testHost();
    try {
      await t.joinDeck("Ann");
      const { playerId } = await t.ok("POST", "/ai", {});
      await t.ok("POST", "/game/select", { gameId: "roulette" });
      await t.ok("POST", "/game/start", { force: true, evenNotReady: true });
      const s = await t.ok("GET", "/state");
      expect(s.openSeats.length).toBeGreaterThan(0);
      expect(s.removable).toEqual([]);
      expect((await t.api("DELETE", `/players/${playerId}`)).status).toBe(409);
    } finally { await t.close(); }
  });
  it("are none in a game with fixed players", async () => {
    const t = await testHost();
    try {
      await t.joinDeck("Ann"); await t.joinDeck("Ben");
      await t.ok("POST", "/layout", { seats: 4 });
      await t.ok("POST", "/game/select", { gameId: "pachisi" });
      await t.ok("POST", "/game/start", { force: true, evenNotReady: true });
      expect((await t.ok("GET", "/state")).openSeats).toEqual([]);
      expect((await t.api("POST", "/ai", {})).status).toBe(409);
    } finally { await t.close(); }
  });
});
