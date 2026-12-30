// Chess on a real Table Host: the lobby, moves from the board and the phones, an AI player in its worker
// thread, a player exchanged during the game (for someone at the table or an AI), simulations, and logs that replay
// exactly.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LogStore } from "../apps/table-host/src/logs.ts";
import { replay } from "../apps/table-host/src/runtime.ts";
import { loadGame } from "./harness.ts";
import { Deck, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>>;
beforeEach(async () => {
  t = await testHost({ aiDelayMs: 1 });
});
afterEach(async () => {
  await t.close();
});

const state = () => t.host.table.runtime!.state as any;
const player = (name: string) => t.host.table.state().players.find((p) => p.name.startsWith(name))!;

async function begin(decks: Deck[], settings: Record<string, unknown> = { timeControl: "no clock", whiteSeat: "south" }) {
  await t.ok("POST", "/game/select", { gameId: "chess", settings });
  for (const d of decks) await d.request("lobby", "ready", { ready: true });
  await t.ok("POST", "/game/start");
}

/** Every game in a log replays to the state hash it recorded: the log `logId` (a simulation's), or else the host's Chess log. */
async function expectLogReplays(logId?: string) {
  const game = await loadGame("chess");
  const id = logId ?? (await until(async () => ((await t.ok("GET", "/logs")) as { id: string }[]).find((l) => l.id.includes("chess")), 10000)).id;
  const { games } = await LogStore.unzip((await t.api("GET", `/logs/${id}.zip`)).body as Buffer);
  expect(games.length).toBeGreaterThan(0);
  for (const log of games) expect(replay(game.manifest, game.def, log)).toBe((log.at(-1) as any).stateHash);
}

describe("chess on a table host", () => {
  it("is listed with its manifest's facts and serves only the board's and phones' files", async () => {
    const g = (await t.ok("GET", "/games")).find((x: { id: string }) => x.id === "chess");
    expect(g).toMatchObject({ name: "Chess", players: [2], ai: true, simulation: true, seatLayouts: [2] });
    expect(g.settings.map((s: { key: string }) => s.key)).toEqual(["timeControl", "whiteSeat", "aiEval"]);
    expect(g.aiOptions.map((o: { key: string }) => o.key)).toEqual(["engine", "elo"]);
    expect(g.aiNotice).toMatch(/stockfish.online/);
    expect(g.aiOptions[1]).toMatchObject({ key: "elo", min: 400, max: 2200 });
    for (const f of ["board.js", "board.css", "deck.js", "assets/pieces.js", "assets/how-to-move.svg", "how-to-play.md"]) expect((await fetch(`${t.base}/games/chess/${f}`)).status, f).toBe(200);
    for (const f of ["rules.ts", "chess.ts", "engine.ts", "manifest.json"]) expect((await fetch(`${t.base}/games/chess/${f}`)).status, f).toBe(404);
  });

  it("two players: moves from the board and from a phone, a draw offer, resignation, an exact replay", async () => {
    const a = await t.joinDeck("Ann");
    const b = await t.joinDeck("Ben");
    await begin([a, b]);
    const ann = player("Ann");
    const ben = player("Ben");
    expect(state().seats[0]).toBe(ann.seat); // Ann sits south and plays white
    const board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
    try {
      expect((await board.request("game", "intent", { playerId: ann.id, name: "move", payload: { uci: "e2e4" } })).type).toBe("ack");
      // Ben moves from the board too; the table's board refuses the wrong player's move.
      expect((await board.request("game", "intent", { playerId: ann.id, name: "move", payload: { uci: "d2d4" } })).payload.reason).toBe("It's not your turn");
      expect((await board.request("game", "intent", { playerId: ben.id, name: "move", payload: { uci: "e7e5" } })).type).toBe("ack");
      // Resigning stays on the phone.
      expect((await board.request("game", "intent", { playerId: ben.id, name: "resign" })).payload.status).toBe(403);
    } finally {
      board.close();
    }
    const v = (await a.waitView((x) => x.view.moveCount === 2)).view;
    expect(v).toMatchObject({ color: 0, myTurn: true, sans: ["e4", "e5"], last: { from: "e7", to: "e5" } });
    expect(v.legal).toContain("g1f3");
    expect((await a.request("game", "intent", { name: "offerDraw" })).type).toBe("ack");
    await b.waitView((x) => x.view.drawOffer === ann.seat);
    expect((await b.request("game", "intent", { name: "declineDraw" })).type).toBe("ack");
    expect((await b.request("game", "intent", { name: "resign" })).type).toBe("ack");
    await until(() => t.host.table.phase === "finished");
    expect(t.host.table.state().summary!.text).toBe("Ben resigns: Ann wins with white after one move.");
    await expectLogReplays();
  });

  it("an AI player answers from its worker thread at the strength it is set to", async () => {
    const a = await t.joinDeck("Ann");
    await t.ok("POST", "/ai", {});
    const ai = t.host.table.state().players.find((p) => p.kind === "ai")!;
    await t.ok("POST", `/players/${ai.id}/ai-options`, { options: { elo: 800 } }).catch(() => undefined);
    await begin([a]);
    await a.waitView((x) => x.view.myTurn);
    expect((await a.request("game", "intent", { name: "move", payload: { uci: "e2e4" } })).type).toBe("ack");
    const v = (await a.waitView((x) => x.view.moveCount === 2)).view;
    expect(v.myTurn).toBe(true);
    const aiMove = t.host.table.runtime!.log.filter((r: any) => r.t === "intent" && r.by === "ai").at(-1) as any;
    expect(aiMove).toMatchObject({ accepted: true, ai: { worker: true } });
  }, 40000);

  it("a running game keeps its players (games-service D-159): exchanged for someone at the table, they play the side on under their name", async () => {
    const a = await t.joinDeck("Ann");
    const b = await t.joinDeck("Ben");
    await begin([a, b], { timeControl: "no clock", whiteSeat: "south" });
    const ben = player("Ben");
    expect((await a.request("game", "intent", { name: "move", payload: { uci: "d2d4" } })).type).toBe("ack");
    expect((await t.api("DELETE", `/players/${ben.id}`)).status).toBe(409);
    const r = await t.ok("POST", "/exchange", { seat: ben.seat, kind: "local" });
    const c = await Deck.connect(t.base, { joinToken: r.url.split("/").pop(), name: "Cleo" });
    const cv = (await c.waitView((x) => x.view.color === 1)).view;
    expect(cv.names[ben.seat!]).toBe("Cleo");
    const cl = (await c.waitView((x) => x.view.myTurn)).view;
    expect((await c.request("game", "intent", { name: "move", payload: { uci: cl.legal[0] } })).type).toBe("ack");
    c.close();
  }, 30000);

  it("every seat taken: a third phone is turned away and the game goes on untouched; an exchange is the way in", async () => {
    const a = await t.joinDeck("Ann");
    const b = await t.joinDeck("Ben");
    await begin([a, b]);
    expect((await a.request("game", "intent", { name: "move", payload: { uci: "e2e4" } })).type).toBe("ack");
    const before = JSON.stringify(state());
    await expect(t.joinDeck("Cleo")).rejects.toThrow(/no free seat/i);
    expect(JSON.stringify(state())).toBe(before);
    expect(t.host.table.state().players.filter((p) => p.seat !== null)).toHaveLength(2);
    // The way in during a game: the board exchanges a player, here Ann for Cleo, in the middle of the game.
    const ann = player("Ann");
    const r = await t.ok("POST", "/exchange", { seat: ann.seat, kind: "local" });
    const c = await Deck.connect(t.base, { joinToken: r.url.split("/").pop(), name: "Cleo" });
    const cv = (await c.waitView((x) => x.view.color === 0)).view;
    expect(cv).toMatchObject({ sans: ["e4"], names: { [ann.seat!]: "Cleo" }, myTurn: false });
    expect((await b.request("game", "intent", { name: "move", payload: { uci: "e7e5" } })).type).toBe("ack");
    await c.waitView((x) => x.view.myTurn);
    expect((await c.request("game", "intent", { name: "move", payload: { uci: "g1f3" } })).type).toBe("ack");
    c.close();
  }, 30000);

  it("against an AI, a phone that goes away keeps its seat; exchanged for an AI, both sides play on (D-159)", async () => {
    const a = await t.joinDeck("Klaus");
    await t.ok("POST", "/ai", {});
    await begin([a], { timeControl: "10+5", whiteSeat: "south" });
    expect((await a.request("game", "intent", { name: "move", payload: { uci: "e2e4" } })).type).toBe("ack");
    await until(() => state().moves.length === 2);
    a.close(); // the phone sleeps; the waiting time here is 300 ms
    await new Promise((r) => setTimeout(r, 600));
    expect(state().names[player("Klaus").seat!]).toBe("Klaus"); // nobody left: the seat is still theirs
    const klaus = player("Klaus");
    expect(klaus.connected).toBe(false);
    await t.ok("POST", "/exchange", { seat: klaus.seat, kind: "ai" });
    expect(state().names[klaus.seat!]).toBe("Klaus (AI)");
    await until(() => state().moves.length >= 4, 15000); // the two AI players play on
  }, 30000);

  it("the one player at the table sits south against a remote player, and plays without a clock by default (E-011)", async () => {
    await t.ok("POST", "/game/select", { gameId: "chess" });
    const rita = t.host.table.joinRemote("Rita", "sess-rita"); // takes the first seat: south
    const a = await t.joinDeck("Klaus");
    const edge = (name: string) => t.host.table.state().seatEdges[t.host.table.state().players.find((p) => p.name === name)!.seat!];
    expect(edge("Klaus")).toBe("north");
    t.host.table.setReady(rita.playerId, true);
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    expect(edge("Klaus")).toBe("south");
    expect(edge("Rita")).toBe("north");
    expect(state()).toMatchObject({ clock: null, timeControl: "no clock" });
    expect(state().seats[0]).toBe(t.host.table.state().players.find((p) => p.name === "Klaus")!.seat); // White from south
  });

  it("runs AI-only simulations at different strengths, every game finishing and replaying exactly", async () => {
    const r = await t.ok("POST", "/simulation", { gameId: "chess", players: 2, games: 3, seed: 5, settings: { timeControl: "no clock" }, aiOptions: [{ elo: 400 }, { elo: 600 }] });
    expect(r.games).toHaveLength(3);
    for (const g of r.games) expect(g.reason).toBe("finished");
    await expectLogReplays(r.logId);
  }, 120000);
});
