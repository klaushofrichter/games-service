// Automated lobby tests: drive the board control API and fake decks against a real Table Host.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fillAiOptions, newAiStart } from "../apps/table-host/src/table.ts";
import { Deck, sleep, testHost, until } from "./helpers.ts";
import { LogStore } from "../apps/table-host/src/logs.ts";
import { replay } from "../apps/table-host/src/runtime.ts";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const GAMES = join(import.meta.dirname, "../games");

let t: Awaited<ReturnType<typeof testHost>>;
beforeEach(async () => {
  t = await testHost();
});
afterEach(async () => {
  await t.close();
});

describe("access", () => {
  it("rejects board control calls without the table key", async () => {
    expect((await t.api("GET", "/state", undefined, "wrong")).status).toBe(401);
    expect((await t.api("GET", "/state")).status).toBe(200);
  });

  it("serves health and the deck page to anyone, the board only to the table PC", async () => {
    expect((await fetch(`${t.base}/health`)).status).toBe(200);
    expect((await fetch(`${t.base}/deck/`)).status).toBe(200);
    const board = await fetch(`${t.base}/board/`); // tests connect from loopback
    expect(board.status).toBe(200);
    expect(await board.text()).toContain("test-key");
  });
});

describe("joining", () => {
  it("issues one short join code of 4 digits that every player at the table can use (D-379)", async () => {
    const { token, url } = await t.ok("GET", "/join");
    expect(token).toMatch(/^\d{4}$/);
    expect(url).toContain(`/j/${token}`);
    for (const name of ["Ann", "Ben", "Cleo"]) await Deck.connect(t.base, { joinToken: token, name }).then((d) => t.decks.push(d));
    expect(t.host.table.state().players.map((p) => p.name)).toEqual(["Ann", "Ben", "Cleo"]);
    expect((await t.ok("GET", "/join")).token).toBe(token); // same QR code on the board all along
  });

  it("makes a new code on request; the old one stops working and players stay in", async () => {
    const { token } = await t.ok("GET", "/join");
    await Deck.connect(t.base, { joinToken: token, name: "Ann" }).then((d) => t.decks.push(d));
    const fresh = await t.ok("POST", "/join/new");
    expect(fresh.token).not.toBe(token);
    expect(t.host.table.state().joinUrl).toContain(fresh.token);
    await expect(Deck.connect(t.base, { joinToken: token, name: "Mallory" })).rejects.toThrow(/invalid or expired/);
    await Deck.connect(t.base, { joinToken: fresh.token, name: "Ben" }).then((d) => t.decks.push(d));
    expect(t.host.table.state().players.map((p) => p.name)).toEqual(["Ann", "Ben"]);
  });

  it("keeps the code while the table runs, even when everyone leaves, and makes a new one at every start", async () => {
    const { token } = await t.ok("GET", "/join");
    const a = await Deck.connect(t.base, { joinToken: token, name: "Ann" });
    await t.ok("DELETE", `/players/${a.playerId}`);
    expect((await t.ok("GET", "/join")).token).toBe(token);
    const other = await testHost(); // a restart of the table PC
    try {
      expect((await other.ok("GET", "/join")).token).not.toBe(token);
    } finally {
      await other.close();
    }
  });

  it("redirects the short join URL to the deck page", async () => {
    const res = await fetch(`${t.base}/j/0427`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/deck/?t=0427");
    // A link with a code of the old format (8 letters and digits, before D-379) still opens the deck, which then says
    // the code is no longer current and asks for the one the board shows.
    const old = await fetch(`${t.base}/j/abcd2345`, { redirect: "manual" });
    expect(old.headers.get("location")).toBe("/deck/?t=ABCD2345");
    expect((await fetch(`${t.base}/j/ABCD2345/seat`)).status).toBe(403);
  });

  it("seats players automatically in seat order and cleans up names", async () => {
    const a = await t.joinDeck("  Ann   Lee ");
    const b = await t.joinDeck("");
    const s = await t.ok("GET", "/state");
    expect(s.players.map((p: any) => [p.name, p.seat])).toEqual([
      ["Ann Lee", 0],
      ["Player 2", 1],
    ]);
    expect(a.lastState()).toBeDefined();
    expect(b.playerId).toMatch(/^p_/);
  });

  it("refuses a newcomer when every seat is taken, and says what would help (D-129)", async () => {
    await t.ok("POST", "/layout", { seats: 2 });
    await t.joinDeck("A");
    await t.joinDeck("B");
    expect((await t.ok("GET", "/state")).noSeat).toMatch(/no free seat\. Choose more seats on the board/i);
    await expect(t.joinDeck("C")).rejects.toThrow(/no free seat/i);
    const s = await t.ok("GET", "/state");
    expect(s.players.map((p: any) => p.seat)).toEqual([0, 1]);
    // More seats: room again.
    await t.ok("POST", "/layout", { seats: 4 });
    expect((await t.ok("GET", "/state")).noSeat).toBeNull();
    await t.joinDeck("C");
  });
});

describe("seats and orientation", () => {
  it("names AI players from a list of short names, marked (AI), never twice at one table", async () => {
    await t.ok("POST", "/layout", { seats: 8 });
    for (let i = 0; i < 8; i++) await t.ok("POST", "/ai", {});
    const names: string[] = (await t.ok("GET", "/state")).players.map((p: any) => p.name);
    expect(names).toHaveLength(8);
    expect(new Set(names).size).toBe(8);
    for (const n of names) expect(n).toMatch(/^[A-Z][a-z]{1,4} \(AI\)$/);
  });

  const ais = async () => (await t.ok("GET", "/state")).players.filter((p: any) => p.kind === "ai");

  it("removing an AI and adding another never repeats a name still at the table", async () => {
    await t.ok("POST", "/layout", { seats: 4 });
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/ai", {});
    // The old naming counted AI players, so removing "AI 1" and adding one made a second "AI 2".
    for (let i = 0; i < 40; i++) {
      const [first] = await ais();
      await t.ok("DELETE", `/players/${first.id}`);
      await t.ok("POST", "/ai", {});
      const names = (await ais()).map((p: any) => p.name);
      expect(names).toHaveLength(2);
      expect(new Set(names).size).toBe(2);
    }
  });

  it("a removed AI frees its seat and its name; re-adding fills the free seat", async () => {
    await t.ok("POST", "/layout", { seats: 4 });
    for (let i = 0; i < 4; i++) await t.ok("POST", "/ai", {});
    expect((await t.api("POST", "/ai", {})).status).toBe(409); // table full
    const gone = (await ais())[1];
    await t.ok("DELETE", `/players/${gone.id}`);
    expect((await ais()).map((p: any) => p.seat)).not.toContain(gone.seat);
    await t.ok("POST", "/ai", {});
    const now = await ais();
    expect(now).toHaveLength(4);
    expect(now.find((p: any) => p.seat === gone.seat)).toBeDefined();
    expect(new Set(now.map((p: any) => p.name)).size).toBe(4);
  });

  it("an AI never takes the name of a person at the table, and AI names don't collide with people", async () => {
    await t.ok("POST", "/layout", { seats: 8 });
    const human = await t.joinDeck("Mia");
    for (let i = 0; i < 7; i++) await t.ok("POST", "/ai", {});
    const s = await t.ok("GET", "/state");
    expect(s.players.find((p: any) => p.id === human.playerId).name).toBe("Mia");
    const names = s.players.map((p: any) => p.name);
    expect(new Set(names).size).toBe(8);
    expect(names.filter((n: string) => n.endsWith(" (AI)"))).toHaveLength(7);
  });

  it("adding an AI to a specific seat uses that seat, and a taken seat is refused", async () => {
    await t.ok("POST", "/layout", { seats: 4 });
    const id = (await t.ok("POST", "/ai", { seat: 2 })).playerId;
    expect((await ais()).find((p: any) => p.id === id).seat).toBe(2);
    expect((await t.api("POST", "/ai", { seat: 2 })).status).toBe(409);
  });

  it("over many add/remove cycles every name is from the list and names vary", async () => {
    await t.ok("POST", "/layout", { seats: 2 });
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const id = (await t.ok("POST", "/ai", {})).playerId;
      const p = (await ais()).find((x: any) => x.id === id);
      expect(p.name).toMatch(/^[A-Z][a-z]{1,4} \(AI\)$/);
      seen.add(p.name);
      await t.ok("DELETE", `/players/${id}`);
    }
    expect(seen.size).toBeGreaterThan(5); // random: 30 draws from 24 names
    expect(await ais()).toHaveLength(0);
  });

  it("moves players between seats and swaps when a seat is taken", async () => {
    const a = await t.joinDeck("A");
    const b = await t.joinDeck("B");
    await t.ok("POST", "/seats/move", { playerId: a.playerId, seat: 3 });
    await t.ok("POST", "/seats/move", { playerId: b.playerId, seat: 3 });
    const s = await t.ok("GET", "/state");
    const seatOf = (id: string) => s.players.find((p: any) => p.id === id).seat;
    expect(seatOf(b.playerId)).toBe(3);
    expect(seatOf(a.playerId)).toBe(1);
  });

  it("rotates the front edge without moving anyone's seat", async () => {
    const a = await t.joinDeck("A");
    expect((await t.ok("GET", "/state")).frontEdge).toBe("south");
    expect((await t.ok("POST", "/rotate", { degrees: 90 })).frontEdge).toBe("west");
    expect((await t.ok("POST", "/rotate", { degrees: 180 })).frontEdge).toBe("east");
    const s = await t.ok("POST", "/rotate", { degrees: 90 });
    expect(s.frontEdge).toBe("south");
    expect(s.players.find((p: any) => p.id === a.playerId).seat).toBe(0);
    expect((await t.api("POST", "/rotate", { degrees: 45 })).status).toBe(400);
  });

  it("facing east or west blocks no game: games draw the same whichever way the lobby faces (D-079)", async () => {
    for (const n of ["A", "B", "C", "D"]) await t.joinDeck(n);
    expect((await t.ok("POST", "/face", { edge: "east" })).frontEdge).toBe("east");
    expect((await t.ok("GET", "/games")).find((g: any) => g.id === "quartet").selectable).toBe(true);
    await t.ok("POST", "/game/select", { gameId: "quartet" }); // a north/south-only game, chosen while facing east
    expect((await t.ok("POST", "/face", { edge: "west" })).frontEdge).toBe("west");
    expect((await t.ok("POST", "/rotate", { degrees: 90 })).frontEdge).toBe("north"); // the old API still works
    expect((await t.api("POST", "/face", { edge: "up" })).status).toBe(400);
  });

  it("keeps the game's facing: the last north or south the table faced (D-151)", async () => {
    expect((await t.ok("GET", "/state")).gameFacing).toBe("south");
    expect((await t.ok("POST", "/face", { edge: "north" })).gameFacing).toBe("north");
    const s = await t.ok("POST", "/face", { edge: "east" });
    expect([s.frontEdge, s.gameFacing]).toEqual(["east", "north"]);
    expect((await t.ok("POST", "/rotate", { degrees: 90 })).gameFacing).toBe("south"); // east + 90 = south
  });

  it("a game played from all four edges faces wherever the table does, also during the game (D-227)", async () => {
    const m = t.host.table.games.get("roulette")!.manifest;
    m.facing = "any";
    try {
      await t.ok("POST", "/face", { edge: "north" });
      let s = await t.ok("POST", "/game/select", { gameId: "roulette" });
      expect(s.game.facing).toBe("any");
      s = await t.ok("POST", "/face", { edge: "east" });
      expect([s.frontEdge, s.gameFacing]).toEqual(["east", "east"]);
      const a = await t.joinDeck("Ann");
      await a.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      s = await t.ok("POST", "/face", { edge: "west" });
      expect([s.phase, s.gameFacing]).toEqual(["active", "west"]);
    } finally {
      m.facing = "north-south";
    }
    // A north/south game chosen next faces the last of the two again.
    await t.ok("POST", "/game/end");
    const s = await t.ok("POST", "/game/select", { gameId: "quartet" });
    expect([s.game.facing, s.gameFacing]).toEqual(["north-south", "north"]);
  });

  it("names the edge of every seat for each layout", async () => {
    expect((await t.ok("POST", "/layout", { seats: 8 })).seatEdges).toEqual(["south", "south", "south", "north", "north", "north", "east", "west"]);
    expect((await t.ok("POST", "/layout", { seats: 6 })).seatEdges).toEqual(["south", "south", "north", "north", "east", "west"]);
    expect((await t.ok("POST", "/layout", { seats: 2 })).seatEdges).toEqual(["south", "north"]);
  });

  it("refuses a smaller layout than the number of seated players", async () => {
    for (const n of ["A", "B", "C"]) await t.joinDeck(n);
    expect((await t.api("POST", "/layout", { seats: 2 })).status).toBe(409);
  });
});

describe("game selection gating", () => {
  const avail = async (id: string) => (await t.ok("GET", "/games")).find((g: any) => g.id === id);

  it("lists installed games from their manifests", async () => {
    const games = await t.ok("GET", "/games");
    expect(games.map((g: any) => g.id)).toEqual(expect.arrayContaining(["coin-flip", "quartet", "roulette"]));
  });

  it("lists featured games first, then standard ones, then developer examples, then test games; by name in each (D-425)", async () => {
    const games = await t.ok("GET", "/games");
    expect(games.map((g: any) => g.id)).toEqual(["casino", "chess", "four-in-a-row", "freecell", "holdem", "pachisi", "roulette", "coin-flip", "card-sling", "lamps", "quartet"]);
    expect(games.map((g: any) => g.lobby)).toEqual(["standard", "standard", "standard", "standard", "standard", "standard", "standard", "example", "standard", "standard", "standard"]);
  });

  it("marks test games as such and no other game (D-437)", async () => {
    const games = await t.ok("GET", "/games");
    expect(games.filter((g: any) => g.test).map((g: any) => g.id)).toEqual(["card-sling", "lamps", "quartet"]);
    expect(games.filter((g: any) => "test" in g && !g.test)).toEqual([]);
  });

  it("a local preview is listed last, after test games, only on a table that shows previews; elsewhere it can't be chosen (D-426)", async () => {
    // Copies of Casino beside games/ (its rules import the SDK by relative path): an experiment and a standard game.
    const dir = await mkdtemp(join(GAMES, "../.test-games-"));
    try {
      for (const [id, extra] of [["trial", { name: "Aardvark Trial", lobby: "preview" }], ["plain", { name: "Plain", lobby: "standard" }]] as const) {
        await cp(join(GAMES, "casino"), join(dir, id), { recursive: true });
        const mf = join(dir, id, "manifest.json");
        await writeFile(mf, JSON.stringify({ ...JSON.parse(await readFile(mf, "utf8")), id, ...extra }));
      }
      await cp(join(GAMES, "quartet"), join(dir, "quartet"), { recursive: true });
      await t.close();
      t = await testHost({ gamesDir: dir, showTestGames: true, showPreviewGames: true });
      let games = await t.ok("GET", "/games");
      expect(games.map((g: any) => g.id)).toEqual(["plain", "quartet", "trial"]);
      expect(games.at(-1).lobby).toBe("preview");
      expect((await t.api("POST", "/game/select", { gameId: "trial" })).status).toBe(200);
      await t.close();
      t = await testHost({ gamesDir: dir, showTestGames: true }); // without SHOW_PREVIEW_GAMES: as every other table
      games = await t.ok("GET", "/games");
      expect(games.map((g: any) => g.id)).toEqual(["plain", "quartet"]);
      const r = await t.api("POST", "/game/select", { gameId: "trial" });
      expect(r.status).toBe(404);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("a game can be chosen before anyone joins; what it still needs is listed, and start waits for it", async () => {
    const g = await avail("roulette");
    expect(g.selectable).toBe(true);
    expect(g.needs).toEqual(["needs one more player", "needs at least one player at the table (or games without one: the board's tools button › Advanced › Developer settings)"]);
    await t.ok("POST", "/ai", {});
    const s = await t.ok("POST", "/game/select", { gameId: "roulette" });
    expect(s.phase).toBe("ready");
    expect(s.game.needs).toEqual(["needs at least one player at the table (or games without one: the board's tools button › Advanced › Developer settings)"]);
    expect((await t.api("POST", "/game/start")).body.error).toMatch(/at least one player at the table/);
  });

  it("an exact-count game without AI: chosen with 3 players, blocked by an AI seat, startable at exactly 4", async () => {
    for (const n of ["A", "B", "C"]) await t.joinDeck(n);
    expect((await avail("quartet")).selectable).toBe(true);
    expect((await avail("quartet")).needs).toEqual(["needs exactly four players, one more"]);
    await t.ok("POST", "/ai", {});
    const withAi = await avail("quartet");
    expect(withAi.selectable).toBe(false);
    expect(withAi.reasons.join()).toMatch(/no AI players/);
    const s = await t.ok("GET", "/state");
    await t.ok("DELETE", `/players/${s.players.find((p: any) => p.kind === "ai").id}`);
    await t.ok("POST", "/game/select", { gameId: "quartet" });
    expect((await t.ok("GET", "/state")).game.needs).toEqual(["needs exactly four players, one more"]);
    await t.joinDeck("D");
    expect((await t.ok("GET", "/state")).game.needs).toEqual([]);
  });

  it("explains why choosing was refused: more players seated than the game takes", async () => {
    await t.ok("POST", "/layout", { seats: 6 });
    for (const n of ["A", "B", "C", "D", "E"]) await t.joinDeck(n);
    expect((await avail("quartet")).selectable).toBe(false);
    const r = await t.api("POST", "/game/select", { gameId: "quartet" });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/Quartet takes exactly four players \(5 seated\)/);
    // The board can offer to free the seats (D-282): one too many.
    expect((await avail("quartet")).room).toEqual({ remove: 1, ai: false, max: 4 });
  });

  it("a solo game: one seat (layout 1), \"needs exactly one player\", no AI, and room to make when more sit (D-282)", async () => {
    // A copy of Quartet for one player, in the one-seat layout, beside games/ (its rules import the SDK by relative path).
    const dir = await mkdtemp(join(GAMES, "../.test-games-"));
    try {
      await cp(join(GAMES, "quartet"), join(dir, "solo"), { recursive: true });
      const mf = join(dir, "solo", "manifest.json");
      await writeFile(mf, JSON.stringify({ ...JSON.parse(await readFile(mf, "utf8")), id: "solo", name: "Solo", players: [1], seatLayouts: [1] }));
      await t.close();
      t = await testHost({ gamesDir: dir, showTestGames: true });
      const solo = async () => (await t.ok("GET", "/games")).find((g: any) => g.id === "solo");
      expect((await solo()).needs[0]).toBe("needs exactly one player");
      expect((await t.ok("GET", "/state")).layouts).toEqual([1]);
      await t.joinDeck("Ann");
      await t.joinDeck("Ben");
      let g = await solo();
      expect(g.selectable).toBe(false);
      expect(g.reasons[0]).toBe("takes exactly one player (2 seated)");
      expect(g.room).toEqual({ remove: 1, ai: false, max: 1 });
      const s = await t.ok("GET", "/state");
      await t.ok("DELETE", `/players/${s.players.find((p: any) => p.name === "Ben").id}`);
      g = await solo();
      expect(g.selectable).toBe(true);
      expect(g.room).toBeUndefined();
      const chosen = await t.ok("POST", "/game/select", { gameId: "solo" });
      expect(chosen.layout).toBe(1);
      expect(chosen.seatEdges).toEqual(["south"]);
      expect((await t.api("POST", "/ai", {})).status).toBe(409); // no AI players, and no free seat
      expect(chosen.game.needs).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("choosing a game switches the table to a seat layout the game supports, with room for its players", async () => {
    await t.ok("POST", "/layout", { seats: 8 });
    expect((await avail("pachisi")).selectable).toBe(true);
    const s = await t.ok("POST", "/game/select", { gameId: "pachisi" });
    expect(s.layout).toBe(4); // Pachisi: 2, 4 or 6 seats, at most 4 players
    expect(s.layouts).toEqual([2, 4, 6]);
    // a layout the game supports is kept
    await t.ok("POST", "/game/close");
    await t.ok("POST", "/layout", { seats: 6 });
    expect((await t.ok("POST", "/game/select", { gameId: "pachisi" })).layout).toBe(6);
  });

  it("players on an edge the chosen game does not use are moved to one it does", async () => {
    // No shipped game limits its edges any more (D-084), so test with a copy of Quartet that seats only north and
    // south. The copy sits beside games/ because a game's rules import the SDK by relative path.
    const dir = await mkdtemp(join(GAMES, "../.test-games-"));
    try {
      await cp(join(GAMES, "quartet"), join(dir, "quartet"), { recursive: true });
      const mf = join(dir, "quartet", "manifest.json");
      await writeFile(mf, JSON.stringify({ ...JSON.parse(await readFile(mf, "utf8")), edges: ["north", "south"] }));
      await t.close();
      t = await testHost({ gamesDir: dir, showTestGames: true });
      await t.ok("POST", "/layout", { seats: 8 });
      const a = await t.joinDeck("A");
      let s = await t.ok("GET", "/state");
      const east = s.seatEdges.indexOf("east");
      await t.ok("POST", "/seats/move", { playerId: a.playerId, seat: east });
      s = await t.ok("POST", "/game/select", { gameId: "quartet" });
      const edges = s.seatEdges as string[];
      expect(["north", "south"]).toContain(edges[s.players.find((p: any) => p.id === a.playerId).seat]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("with no game chosen the seat buttons offer every layout some visible game supports; with one, only its layouts", async () => {
    expect((await t.ok("GET", "/state")).layouts).toEqual([1, 2, 4, 6, 8]); // FreeCell is for one; the test games include 8
    await t.joinDeck("A");
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    expect((await t.ok("GET", "/state")).layouts).toEqual([2, 4, 6]);
    const r = await t.api("POST", "/layout", { seats: 8 });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/Roulette does not support 8 seats/);
  });

  it("a chosen game that is full takes no more newcomers, and refuses more AI players", async () => {
    await t.ok("POST", "/layout", { seats: 6 });
    for (const n of ["A", "B", "C"]) await t.joinDeck(n);
    await t.ok("POST", "/game/select", { gameId: "pachisi" }); // at most 4
    await t.ok("POST", "/ai", {});
    expect((await t.api("POST", "/ai", {})).body.error).toMatch(/Pachisi takes at most four players/);
    // D-129: a newcomer is refused with the reason, instead of joining without a seat.
    await expect(t.joinDeck("Late")).rejects.toThrow(/Pachisi takes at most four players/);
    const s = await t.ok("GET", "/state");
    expect(s.phase).toBe("ready"); // the choice stands
    expect(s.players).toHaveLength(4);
    expect(s.noSeat).toMatch(/Pachisi takes at most four players/);
  });

  it("validates settings against the manifest", async () => {
    await t.joinDeck("A");
    expect((await t.api("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 99 } })).status).toBe(400);
    const s = await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 2 } });
    expect(s.game.settings).toMatchObject({ rounds: 2, roundSeconds: 15 });
  });
});

describe("ready flow and play", () => {
  it("starts only when every human is ready", async () => {
    const a = await t.joinDeck("A");
    const b = await t.joinDeck("B");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
    expect((await a.request("lobby", "ready", { ready: true })).type).toBe("ack");
    const r = await t.api("POST", "/game/start");
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/waiting for B/);
    await b.request("lobby", "ready", { ready: true });
    expect((await t.ok("POST", "/game/start")).phase).toBe("active");
  });

  it("starts without waiting when the board says so, also without a phone that is away; the game's own needs stay (D-499)", async () => {
    const a = await t.joinDeck("A");
    const b = await t.joinDeck("B");
    const c = await t.joinDeck("C");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
    c.close();
    await until(async () => (await t.ok("GET", "/state")).players.some((p: { name: string; connected: boolean }) => p.name === "C" && !p.connected));
    expect((await t.api("POST", "/game/start", { force: "yes" })).status).toBe(409); // (only a plain true)
    const s = await t.ok("POST", "/game/start", { force: true });
    expect(s.phase).toBe("active");
    // Those who had not tapped Ready play like everyone; the one away keeps the seat, and the board offers the exchange at once.
    await a.waitView((v) => v.view.round === 1);
    expect((await b.request("game", "intent", { name: "guess", payload: "tails" })).type).toBe("ack");
    const after = await t.ok("GET", "/state");
    expect(after.players.map((p: { name: string }) => p.name).sort()).toEqual(["A", "B", "C"]);
    expect(after.away.map((x: { name: string }) => x.name)).toEqual(["C"]);
  });

  it("can't be forced without a game, or without what the game needs (D-499)", async () => {
    expect((await t.api("POST", "/game/start", { force: true })).body.error).toMatch(/select a game first/);
    await t.joinDeck("A");
    await t.ok("POST", "/game/select", { gameId: "pachisi", settings: {} });
    const r = await t.api("POST", "/game/start", { force: true });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/needs/);
  });

  it("plays coin flip: intents reach the game, views stay private, summary and log at the end", async () => {
    const a = await t.joinDeck("A");
    const b = await t.joinDeck("B");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 2, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await b.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await a.waitView((v) => v.view.round === 1);

    expect((await a.request("game", "intent", { name: "guess", payload: "heads" })).type).toBe("ack");
    expect((await a.request("game", "intent", { name: "guess", payload: "tails" })).payload.reason).toMatch(/already guessed/);
    expect((await a.request("game", "intent", { name: "guess", payload: "edge" })).type).toBe("reject");
    // B's view never shows A's guess
    const bView = await b.waitView((v) => v.view.round === 1);
    expect(JSON.stringify(bView)).not.toContain("heads");

    await b.request("game", "intent", { name: "guess", payload: "tails" });
    await a.waitView((v) => v.view.round === 2);
    await a.request("game", "intent", { name: "guess", payload: "heads" });
    await b.request("game", "intent", { name: "guess", payload: "heads" });

    const done = await a.waitState((s) => s.phase === "finished");
    expect(done.summary?.text).toMatch(/wins|Tie/);
    expect(done.summary?.highlights).toHaveProperty("flips");
    await until(async () => (await t.ok("GET", "/metrics")).gamesPlayed === 1);

    // the log replays to the same final state (it is written to disk just after the game ends)
    await until(async () => (await t.ok("GET", "/logs")).length === 1);
    const logs = await t.ok("GET", "/logs");
    expect(logs).toHaveLength(1);
    const zip = (await t.api("GET", `/logs/${logs[0].id}.zip`)).body as Buffer;
    const { meta, games } = await LogStore.unzip(zip);
    expect(meta).toMatchObject({ gameId: "coin-flip", simulation: false, format: "gametable-log/3" });
    const g = t.host.table.games.get("coin-flip")!;
    const end = games[0].at(-1) as any;
    expect(end.t).toBe("end");
    expect(replay(g.manifest, g.def, games[0])).toBe(end.stateHash);
  });

  it("lets an AI seat play by itself", async () => {
    const a = await t.joinDeck("A");
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    // the AI seat guesses on its own
    await until(async () => (await t.ok("GET", "/game/board")).view.seats.find((s: any) => s.seat === 1).hasGuessed);
    await a.request("game", "intent", { name: "guess", payload: "tails" });
    expect((await a.waitState((s) => s.phase === "finished")).summary).not.toBeNull();
  });

  it("refuses seat and layout changes while a game is running", async () => {
    const a = await t.joinDeck("A");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    expect((await t.api("POST", "/seats/move", { playerId: a.playerId, seat: 2 })).status).toBe(409);
    expect((await t.api("POST", "/layout", { seats: 6 })).status).toBe(409);
    expect((await t.api("POST", "/ai", {})).status).toBe(201); // Coin Flip takes players as it goes on (D-562); other games refuse (open-seats.test.ts)
  });

  it("seats a newcomer into a running game that allows dynamic players", async () => {
    const a = await t.joinDeck("A");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const b = await t.joinDeck("B");
    const v = await b.waitView((v) => v.seat === 1);
    expect(v.view.round).toBe(1);
    expect((await b.request("game", "intent", { name: "guess", payload: "heads" })).type).toBe("ack");
  });

  it("ends a running game from the lobby, then returns to idle", async () => {
    const a = await t.joinDeck("A");
    await t.ok("POST", "/game/select", { gameId: "coin-flip" });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await t.ok("POST", "/game/end");
    const s = await a.waitState((s) => s.phase === "finished");
    expect(s.summary?.text).toMatch(/ended from the lobby/);
    await until(async () => (await t.ok("GET", "/metrics")).gamesTerminated === 1);
    expect((await t.ok("POST", "/game/close")).phase).toBe("idle");
  });

  it("keeps every player in a running game: the board can't remove one (D-159)", async () => {
    const decks = [];
    for (const n of ["A", "B", "C", "D"]) decks.push(await t.joinDeck(n));
    await t.ok("POST", "/game/select", { gameId: "quartet" });
    for (const d of decks) await d.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const first = await decks[0].waitView((v) => v.view.myTurn === true);
    expect(first.seat).toBe(0);
    expect((await decks[1].request("game", "intent", { name: "pass" })).payload.reason).toMatch(/not your turn/);
    const r = await t.api("DELETE", `/players/${decks[2].playerId}`);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "in-game", error: /exchange them/ });
    expect((await t.ok("GET", "/state")).phase).toBe("active");
  });
});

describe("disconnects and eviction", () => {
  it("keeps the seat through a short disconnect and resumes with the session token", async () => {
    const a = await t.joinDeck("A");
    await t.joinDeck("B");
    a.close();
    let s = await until(async () => {
      const st = await t.ok("GET", "/state");
      return st.players.find((p: any) => p.id === a.playerId)?.connected === false && st;
    });
    expect(s.players.find((p: any) => p.id === a.playerId)).toMatchObject({ connected: false, seat: 0 });
    const again = await Deck.connect(t.base, { sessionToken: a.sessionToken });
    t.decks.push(again);
    expect(again.playerId).toBe(a.playerId);
    await sleep(400); // past the grace period
    s = await t.ok("GET", "/state");
    expect(s.players.find((p: any) => p.id === a.playerId)).toMatchObject({ connected: true, seat: 0 });
  });

  it("frees the seat once the grace period runs out", async () => {
    const a = await t.joinDeck("A");
    a.close();
    await until(async () => (await t.ok("GET", "/state")).players.length === 0); // after the grace period
    await expect(Deck.connect(t.base, { sessionToken: a.sessionToken })).rejects.toThrow(/session expired/);
  });

  it("evicts a deck: its socket is closed and its session revoked", async () => {
    const a = await t.joinDeck("A");
    const removed = a.next((m) => m.ch === "system" && m.type === "removed");
    await t.ok("DELETE", `/players/${a.playerId}`);
    expect((await removed).payload.reason).toBe("evicted");
    expect(await until(() => a.closeCode)).toBe(4001);
    await expect(Deck.connect(t.base, { sessionToken: a.sessionToken })).rejects.toThrow(/session expired/);
  });

  it("keeps a disconnected player's seat in a running game past the grace period (D-144, D-159)", async () => {
    const a = await t.joinDeck("A");
    const b = await t.joinDeck("B");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 2, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await b.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await a.request("game", "intent", { name: "guess", payload: "heads" });
    b.close();
    // past B's grace period B is still seated (away): the round waits for B's guess
    await new Promise((r) => setTimeout(r, 600));
    const s = await t.ok("GET", "/state");
    expect(s.players.find((p: any) => p.id === b.playerId)).toMatchObject({ connected: false });
    expect(s.phase).toBe("active");
  });
});

describe("AI-only simulation", () => {
  it("runs headless games and writes a replayable log zip", async () => {
    const r = await t.ok("POST", "/simulation", { gameId: "coin-flip", players: 4, games: 3, seed: 42, settings: { rounds: 5 } });
    expect(r.games).toHaveLength(3);
    expect(r.games.every((g: any) => g.reason === "finished")).toBe(true);
    const zip = (await t.api("GET", `/logs/${r.logId}.zip`)).body as Buffer;
    const { meta, games } = await LogStore.unzip(zip);
    expect(meta).toMatchObject({ simulation: true, games: 3 });
    expect(games).toHaveLength(3);
    const g = t.host.table.games.get("coin-flip")!;
    for (const log of games) expect(replay(g.manifest, g.def, log)).toBe((log.at(-1) as any).stateHash);
    expect((await t.ok("GET", "/metrics")).simulations).toBe(1);
  });

  it("is deterministic for a given seed", async () => {
    const one = await t.ok("POST", "/simulation", { gameId: "coin-flip", players: 3, games: 2, seed: 7 });
    const two = await t.ok("POST", "/simulation", { gameId: "coin-flip", players: 3, games: 2, seed: 7 });
    expect(two.games.map((g: any) => g.summary)).toEqual(one.games.map((g: any) => g.summary));
  });

  it("refuses games without AI or simulation support", async () => {
    const r = await t.api("POST", "/simulation", { gameId: "quartet", players: 4, games: 1, seed: 1 });
    expect(r.status).toBe(409);
  });
});

describe("regressions from review", () => {
  it("keeps the selected game's layout rules, and checks again at start", async () => {
    for (const n of ["A", "B"]) await t.joinDeck(n);
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    expect((await t.api("POST", "/layout", { seats: 8 })).status).toBe(409); // roulette does not support 8 seats
    const s = await t.ok("GET", "/state");
    expect(s.phase).toBe("ready");
    expect(s.game.id).toBe("roulette");
    expect((await t.api("POST", "/game/start")).status).toBe(409); // nobody tapped Ready
  });
});

describe("AI configuration", () => {
  it("stores per-seat AI options, checks them against the selected game, and passes them to the game", async () => {
    const a = await t.joinDeck("Ann");
    const { playerId: ai1 } = await t.ok("POST", "/ai", {});
    const { playerId: ai2 } = await t.ok("POST", "/ai", {});
    expect((await t.api("POST", `/players/${a.playerId}/ai-options`, { options: { character: "erratic" } })).status).toBe(400);
    // Before a game is chosen nothing checks the names, so the options must be small and plain (D-279).
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: { character: { deep: "x".repeat(1000) } } })).status).toBe(400);
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: { character: "y".repeat(61) } })).status).toBe(400);
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, 1])) })).status).toBe(400);
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: ["x"] })).status).toBe(400);
    expect((await t.ok("POST", `/players/${ai1}/ai-options`, { options: { character: "erratic" } })).players.find((p: any) => p.id === ai1).aiOptions).toEqual({ character: "erratic" });
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    const games = await t.ok("GET", "/games");
    expect(games.find((g: any) => g.id === "roulette").aiOptions[0]).toMatchObject({ key: "character", values: ["conservative", "aggressive", "erratic"] });
    expect(games.find((g: any) => g.id === "roulette").settings.map((s: any) => s.key)).toContain("bettingSeconds");
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: { character: "reckless" } })).body.error).toMatch(/one of/);
    expect((await t.api("POST", `/players/${ai1}/ai-options`, { options: { mood: "x" } })).body.error).toMatch(/no AI option mood/);
    const s = await t.ok("POST", `/players/${ai1}/ai-options`, { options: { character: "aggressive" } });
    expect(s.players.find((p: any) => p.id === ai1).aiOptions).toEqual({ character: "aggressive" });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const start = t.host.table.runtime!.log[0] as any;
    const seatOf = (id: string) => s.players.find((p: any) => p.id === id).seat;
    expect(start.aiOptions[seatOf(ai1)]).toEqual({ character: "aggressive" });
    expect(start.aiOptions[seatOf(ai2)]).toEqual({ character: "conservative" }); // manifest default
    // During the game the board may change how an AI in it plays (D-159): from its next move, noted in the log.
    expect((await t.ok("POST", `/players/${ai2}/ai-options`, { options: { character: "erratic" } })).players.find((p: any) => p.id === ai2).aiOptions).toEqual({ character: "erratic" });
    expect(t.host.table.runtime!.aiOptions(seatOf(ai2))).toEqual({ character: "erratic" });
    // The AIs keep playing meanwhile, so the note need not be the log's last entry (D-213).
    expect(t.host.table.runtime!.log.findLast((e: any) => e.t === "aiOptions")).toMatchObject({ t: "aiOptions", seat: seatOf(ai2), aiOptions: { character: "erratic" } });
  });

  it("an option marked random gives each AI player a random value, kept and shown, and changed as any (D-226)", async () => {
    const style = t.host.table.games.get("roulette")!.manifest.ai.options[0];
    style.random = true;
    try {
      const a = await t.joinDeck("Ann");
      // Added before the game is chosen: the choice picks it; added after: at once.
      const { playerId: early } = await t.ok("POST", "/ai", {});
      expect((await t.ok("GET", "/state")).players.find((p: any) => p.id === early).aiOptions).toBeUndefined();
      await t.ok("POST", "/game/select", { gameId: "roulette" });
      const { playerId: late } = await t.ok("POST", "/ai", {});
      const s = await t.ok("GET", "/state");
      const styleOf = (id: string) => s.players.find((p: any) => p.id === id).aiOptions?.character;
      for (const id of [early, late]) expect(style.values).toContain(styleOf(id));
      // Choosing the game again keeps what they have.
      const before = [styleOf(early), styleOf(late)];
      await t.ok("POST", "/game/select", { gameId: "roulette" });
      const again = await t.ok("GET", "/state");
      expect([early, late].map((id) => again.players.find((p: any) => p.id === id).aiOptions.character)).toEqual(before);
      // It is random: over many new AI players, more than one value comes up (with the table's rule for different
      // styles off; on, the next one could only get the value nobody has, D-237).
      await t.ok("POST", "/rules", { distinctAiStyles: false });
      const seen = new Set<string>();
      for (let k = 0; k < 24 && seen.size < 2; k++) {
        const { playerId } = await t.ok("POST", "/ai", {});
        seen.add((await t.ok("GET", "/state")).players.find((p: any) => p.id === playerId).aiOptions.character);
        await t.ok("DELETE", `/players/${playerId}`);
      }
      expect(seen.size).toBeGreaterThan(1);
      // The game gets the picked value; it can be changed as any option.
      await t.ok("POST", `/players/${late}/ai-options`, { options: { character: "erratic" } });
      await a.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      const seatOf = (id: string) => s.players.find((p: any) => p.id === id).seat;
      const start = t.host.table.runtime!.log[0] as any;
      expect(start.aiOptions[seatOf(early)]).toEqual({ character: before[0] });
      expect(start.aiOptions[seatOf(late)]).toEqual({ character: "erratic" });
    } finally {
      delete style.random;
    }
  });
});

describe("the table's rules (D-236, D-237)", () => {
  it("are on the state, checked, and locked during a game", async () => {
    expect((await t.ok("GET", "/state")).rules).toEqual({ awayToAi: 0, distinctAiStyles: true });
    expect((await t.ok("POST", "/rules", { awayToAi: 5 })).rules).toEqual({ awayToAi: 5, distinctAiStyles: true });
    expect((await t.ok("POST", "/rules", { distinctAiStyles: false })).rules).toEqual({ awayToAi: 5, distinctAiStyles: false });
    expect((await t.api("POST", "/rules", { awayToAi: 4 })).status).toBe(400);
    expect((await t.api("POST", "/rules", { distinctAiStyles: "yes" })).status).toBe(400);
    const a = await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "coin-flip" });
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    expect((await t.api("POST", "/rules", { awayToAi: 3 })).status).toBe(409);
    expect((await t.ok("GET", "/state")).rules.awayToAi).toBe(5);
  });

  it("gives AI players different random styles while there are some left (D-237)", async () => {
    const style = t.host.table.games.get("roulette")!.manifest.ai.options[0];
    style.random = true;
    try {
      await t.joinDeck("Ann");
      await t.ok("POST", "/game/select", { gameId: "roulette" });
      // Roulette has three styles: three AI players get all three, every time.
      for (let round = 0; round < 6; round++) {
        const ids: string[] = [];
        for (let k = 0; k < 3; k++) ids.push((await t.ok("POST", "/ai", {})).playerId);
        const s = await t.ok("GET", "/state");
        const styles = ids.map((id) => s.players.find((p: any) => p.id === id).aiOptions.character);
        expect(new Set(styles).size).toBe(3);
        for (const id of ids) await t.ok("DELETE", `/players/${id}`);
      }
      // With every value taken, a new one gets any of them; without other AI players, any too.
      const m = t.host.table.games.get("roulette")!.manifest;
      const taken = style.values!.map((v) => ({ character: v }));
      expect(style.values).toContain(fillAiOptions(m, {} as { aiOptions?: Record<string, unknown> }, newAiStart(m), taken).aiOptions!.character);
      const left = fillAiOptions(m, {} as { aiOptions?: Record<string, unknown> }, newAiStart(m), taken.slice(1)).aiOptions!.character;
      expect(left).toBe(style.values![0]);
    } finally {
      delete style.random;
    }
  });
});

describe("game display prefs (D-088)", () => {
  it("keeps display choices per game, shared in the state, merged key by key", async () => {
    expect((await t.api("POST", "/game/prefs", { prefs: { a: 1 } })).status).toBe(409); // no game chosen
    await t.ok("POST", "/game/select", { gameId: "pachisi" });
    let s = await t.ok("GET", "/state");
    expect(s.game.prefs).toEqual({});
    s = await t.ok("POST", "/game/prefs", { prefs: { colors: { p1: "#c38be8" }, log: false } });
    expect(s.game.prefs).toEqual({ colors: { p1: "#c38be8" }, log: false });
    s = await t.ok("POST", "/game/prefs", { prefs: { log: null, size: "large" } }); // null removes a key
    expect(s.game.prefs).toEqual({ colors: { p1: "#c38be8" }, size: "large" });
    // another game has its own; coming back to Pachisi brings its choices back
    await t.ok("POST", "/game/close");
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    expect((await t.ok("GET", "/state")).game.prefs).toEqual({});
    await t.ok("POST", "/game/close");
    expect((await t.ok("POST", "/game/select", { gameId: "pachisi" })).game.prefs.size).toBe("large");
  });

  it("refuses prefs that are not a small plain object", async () => {
    await t.ok("POST", "/game/select", { gameId: "pachisi" });
    expect((await t.api("POST", "/game/prefs", { prefs: [1, 2] })).status).toBe(400);
    expect((await t.api("POST", "/game/prefs", { prefs: "x" })).status).toBe(400);
    expect((await t.api("POST", "/game/prefs", { prefs: { "bad key!": 1 } })).status).toBe(400);
    expect((await t.api("POST", "/game/prefs", { prefs: { big: "x".repeat(5000) } })).status).toBe(413);
    expect((await t.ok("GET", "/state")).game.prefs).toEqual({}); // nothing half-applied
  });
});

describe("changing game settings before the start (D-090)", () => {
  it("changes only the keys given, keeps everyone's Ready, and is closed once the game runs", async () => {
    const a = await t.joinDeck("A");
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
    a.send("lobby", "ready", { ready: true });
    await until(async () => (await t.ok("GET", "/state")).players.every((p: any) => p.ready));
    let s = await t.ok("POST", "/game/settings", { settings: { rounds: 7 } });
    expect(s.game.settings).toEqual({ rounds: 7, roundSeconds: 0 });
    expect(s.players.every((p: any) => p.ready)).toBe(true);
    expect((await t.api("POST", "/game/settings", { settings: { rounds: 99 } })).status).toBe(400); // max 20
    expect((await t.api("POST", "/game/settings", { settings: [1] })).status).toBe(400);
    expect((await t.ok("GET", "/state")).game.settings.rounds).toBe(7);
    await t.ok("POST", "/game/start");
    expect((await t.api("POST", "/game/settings", { settings: { rounds: 2 } })).status).toBe(409);
  });

  it("is refused with no game chosen", async () => {
    expect((await t.api("POST", "/game/settings", { settings: { rounds: 2 } })).status).toBe(409);
  });
});

describe("sound effects setting (D-092)", () => {
  it("is on by default, switches with POST /display, and refuses anything but true or false", async () => {
    expect((await t.ok("GET", "/state")).display).toEqual({ sound: true });
    expect((await t.ok("POST", "/display", { sound: false })).display.sound).toBe(false);
    expect((await t.api("POST", "/display", { sound: "no" })).status).toBe(400);
    expect((await t.api("POST", "/display", {})).status).toBe(400);
    expect((await t.ok("POST", "/display", { sound: true })).display.sound).toBe(true);
  });
});

describe("sound stays a board setting (D-092)", () => {
  it("a game's prefs cannot change it, and it is the same whichever game is chosen", async () => {
    await t.ok("POST", "/game/select", { gameId: "coin-flip" });
    const s = await t.ok("POST", "/game/prefs", { prefs: { sound: false, display: { sound: false } } });
    expect(s.display.sound).toBe(true); // a game's own value, not the board's
    await t.ok("POST", "/display", { sound: false });
    await t.ok("POST", "/game/close");
    expect((await t.ok("POST", "/game/select", { gameId: "pachisi" })).display.sound).toBe(false);
  });
});

describe("the games list's key (D-347)", () => {
  it("changes when the games list may change, and stays when only other things change", async () => {
    const key = async () => (await t.ok("GET", "/state")).gamesKey as string;
    const list = async () => JSON.stringify((await t.ok("GET", "/games")) as unknown);
    const k0 = await key();
    const l0 = await list();
    await t.ok("POST", "/display", { sound: false }); // nothing the games list depends on
    expect(await key()).toBe(k0);
    expect(await list()).toBe(l0);
    await t.ok("POST", "/ai", {}); // a seated AI player: counts and "has no AI players" change
    const k1 = await key();
    expect(k1).not.toBe(k0);
    expect(await list()).not.toBe(l0);
    await t.ok("POST", "/developer", { allowNoLocalPlayer: true }); // the needs change
    expect(await key()).not.toBe(k1);
  });

  it("changes when a game's data is imported or deleted: how its new AI players start comes with it", async () => {
    const key = async () => (await t.ok("GET", "/state")).gamesKey as string;
    const start = async () => ((await t.ok("GET", "/games")) as any[]).find((g) => g.id === "pachisi").newAiOptions;
    const was = await start();
    await t.ok("POST", "/game/select", { gameId: "pachisi", newAiOptions: { level: "beginner" } });
    await t.ok("POST", "/game/close");
    const file = await t.ok("GET", "/game-data/pachisi");
    const k0 = await key();
    await t.ok("DELETE", "/game-data/pachisi");
    expect(await start()).toEqual(was);
    const k1 = await key();
    expect(k1).not.toBe(k0);
    await t.ok("POST", "/game-data/import", { file });
    expect(await start()).toMatchObject({ level: "beginner" });
    expect(await key()).not.toBe(k1);
  });
});
