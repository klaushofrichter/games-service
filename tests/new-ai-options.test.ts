// D-392: the window that chooses a game sets how the table's new AI players of that game start (`newAiOptions` on
// `POST /game/select`): per AI option a value or Random. Kept per game with the table's game data; a new AI player, an
// exchange to an AI player and an away player's replacement start with it; AI players at the table follow a change
// unless their option was changed by hand.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sleep, testHost, until } from "./helpers.ts";

const DUEL = join(import.meta.dirname, "fixtures", "local-seat"); // Duel: engine (random, 2 values), strength (5 values)
const SEATS = join(import.meta.dirname, "fixtures", "seat-games"); // Partners: behaviour idle or play
let t: Awaited<ReturnType<typeof testHost>> | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const host = () => t!;
const state = () => host().ok("GET", "/state");
const optionsOf = async (id: string) => (await state()).players.find((p: any) => p.id === id).aiOptions;
const gameEntry = async (id: string) => (await host().ok("GET", "/games")).find((g: any) => g.id === id);
const addAi = async () => (await host().ok("POST", "/ai", {})).playerId as string;

describe("how new AI players start (D-392)", () => {
  it("the games list says it per game: the manifest's random or default until the table chooses", async () => {
    t = await testHost({ gamesDir: DUEL, showTestGames: true });
    expect((await gameEntry("duel")).newAiOptions).toEqual({ engine: { random: true }, strength: "1600" });
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { strength: { random: true }, engine: "online engine" } });
    expect((await gameEntry("duel")).newAiOptions).toEqual({ engine: "online engine", strength: { random: true } });
    // Only what was given changes; the rest stays as the table had it.
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { strength: "800" } });
    expect((await gameEntry("duel")).newAiOptions).toEqual({ engine: "online engine", strength: "800" });
  });

  it("refuses what the game does not have, and changes nothing then", async () => {
    t = await testHost({ gamesDir: DUEL, showTestGames: true });
    for (const bad of [{ engine: "steam engine" }, { mood: "x" }, { strength: { random: false } }, { strength: { random: true, also: 1 } }, ["800"], "800"]) {
      const r = await t.api("POST", "/game/select", { gameId: "duel", newAiOptions: bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await state()).phase).toBe("idle");
    expect((await gameEntry("duel")).newAiOptions).toEqual({ engine: { random: true }, strength: "1600" });
    await t.close();
    // Random only for a choice: a number takes a number in range.
    t = await testHost();
    expect((await gameEntry("coin-flip")).newAiOptions).toEqual({}); // no AI options: nothing to show
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    const fixture = t.host.table.games.get("roulette")!.manifest;
    fixture.ai.options.push({ key: "speed", type: "int", min: 1, max: 5, default: 2, label: "Speed" });
    try {
      expect((await t.api("POST", "/game/select", { gameId: "roulette", newAiOptions: { speed: { random: true } } })).status).toBe(400);
      expect((await t.api("POST", "/game/select", { gameId: "roulette", newAiOptions: { speed: 9 } })).status).toBe(400);
      await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { speed: 4 } });
      expect(await optionsOf(await addAi())).toMatchObject({ speed: 4 });
    } finally {
      fixture.ai.options.pop();
    }
  });

  it("are kept per game with the table's game data, also after the table was started anew", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "gametable-newai-"));
    t = await testHost({ dataDir });
    await t.ok("POST", "/game/select", { gameId: "pachisi", newAiOptions: { level: "beginner" } });
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: "erratic" } });
    expect((await t.ok("GET", "/game-data/pachisi")).newAiOptions).toEqual({ level: "beginner" });
    await t.host.table.data.flush();
    await t.close();

    t = await testHost({ dataDir });
    expect((await gameEntry("pachisi")).newAiOptions).toEqual({ level: "beginner" });
    expect((await gameEntry("holdem")).newAiOptions).toEqual({ character: { random: true } }); // a game the table never set: its default
    expect((await gameEntry("roulette")).newAiOptions).toEqual({ character: "erratic" });
    await t.ok("POST", "/game/select", { gameId: "roulette" }); // chosen without them (Play again): they stay
    expect(await optionsOf(await addAi())).toEqual({ character: "erratic" });
  });

  it("a new AI player gets them, and the game gets them at its start", async () => {
    t = await testHost();
    const ann = await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: "aggressive" } });
    const ai = await addAi();
    expect(await optionsOf(ai)).toEqual({ character: "aggressive" });
    await ann.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const seat = (await state()).players.find((p: any) => p.id === ai).seat;
    expect((t.host.table.runtime!.log[0] as any).aiOptions[seat]).toEqual({ character: "aggressive" });
  });

  it("Random draws for each new AI player, different ones while any are left with the table rule (D-237)", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: { random: true } } });
    for (let round = 0; round < 5; round++) {
      const ids = [await addAi(), await addAi(), await addAi()];
      const styles = await Promise.all(ids.map(async (id) => (await optionsOf(id)).character));
      expect(new Set(styles).size).toBe(3);
      for (const id of ids) await t.ok("DELETE", `/players/${id}`);
    }
    // With the rule off it is a draw from all of them: over many AI players, more than one comes up.
    await t.ok("POST", "/rules", { distinctAiStyles: false });
    const seen = new Set<string>();
    for (let k = 0; k < 24 && seen.size < 2; k++) {
      const id = await addAi();
      seen.add((await optionsOf(id)).character);
      await t.ok("DELETE", `/players/${id}`);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it("AI players with the starting values follow a change; one changed by hand keeps its value", async () => {
    t = await testHost({ gamesDir: DUEL, showTestGames: true });
    await t.ok("POST", "/game/select", { gameId: "duel" });
    const [a, b] = [await addAi(), await addAi()];
    const engines = [(await optionsOf(a)).engine, (await optionsOf(b)).engine];
    expect(new Set(engines).size).toBe(2); // the manifest's random, different (D-226, D-237)
    // The AI player's own window sends every option: only what differs counts as chosen by hand.
    await t.ok("POST", `/players/${a}/ai-options`, { options: { engine: engines[0], strength: "1600" } });
    await t.ok("POST", `/players/${b}/ai-options`, { options: { engine: engines[1], strength: "800" } });
    // Choosing the game again with the same starting values changes nothing (D-226).
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { engine: { random: true }, strength: "1600" } });
    expect([await optionsOf(a), await optionsOf(b)]).toEqual([{ engine: engines[0], strength: "1600" }, { engine: engines[1], strength: "800" }]);
    // A new strength: a follows, b keeps its own.
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { strength: "2400" } });
    expect(await optionsOf(a)).toEqual({ engine: engines[0], strength: "2400" });
    expect(await optionsOf(b)).toEqual({ engine: engines[1], strength: "800" });
    // A fixed engine: both follow (neither engine was changed by hand).
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { engine: "online engine" } });
    expect([(await optionsOf(a)).engine, (await optionsOf(b)).engine]).toEqual(["online engine", "online engine"]);
    // Random again: a new draw for each, different again.
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { engine: { random: true } } });
    expect(new Set([(await optionsOf(a)).engine, (await optionsOf(b)).engine]).size).toBe(2);
    // b's engine changed by hand stays from now on.
    const other = (await optionsOf(b)).engine === "own engine" ? "online engine" : "own engine";
    await t.ok("POST", `/players/${b}/ai-options`, { options: { engine: other } });
    await t.ok("POST", "/game/select", { gameId: "duel", newAiOptions: { engine: other === "own engine" ? "online engine" : "own engine" } });
    expect((await optionsOf(b)).engine).toBe(other);
    expect((await optionsOf(a)).engine).not.toBe(other);
  });

  it("AI players coming from another game take this game's starting values; values chosen by hand stay", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: "erratic" } });
    const [a, b] = [await addAi(), await addAi()];
    await t.ok("POST", `/players/${b}/ai-options`, { options: { character: "aggressive" } });
    await t.ok("POST", "/game/select", { gameId: "pachisi", newAiOptions: { level: "beginner" } });
    expect(await optionsOf(a)).toEqual({ level: "beginner" });
    expect(await optionsOf(b)).toEqual({ character: "aggressive", level: "beginner" });
    await t.ok("POST", "/game/select", { gameId: "roulette" });
    expect(await optionsOf(a)).toEqual({ character: "erratic" });
    expect(await optionsOf(b)).toEqual({ character: "aggressive" });
  });

  it("an exchange to an AI player starts with them; a value the window changed counts as chosen by hand", async () => {
    t = await testHost();
    const ann = await t.joinDeck("Ann");
    const ben = await t.joinDeck("Ben");
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: "erratic" }, settings: { bettingSeconds: 5, rounds: 3 } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const seats = (await state()).players;
    const annSeat = seats.find((p: any) => p.id === ann.playerId).seat;
    const benSeat = seats.find((p: any) => p.id === ben.playerId).seat;
    const plain = await t.ok("POST", "/exchange", { seat: annSeat, kind: "ai" });
    expect(plain.state.players.find((p: any) => p.id === plain.playerId).aiOptions).toEqual({ character: "erratic" });
    const chosen = await t.ok("POST", "/exchange", { seat: benSeat, kind: "ai", aiOptions: { character: "conservative" } });
    expect(chosen.state.players.find((p: any) => p.id === chosen.playerId).aiOptions).toEqual({ character: "conservative" });
    await t.ok("POST", "/game/end");
    await until(async () => ((await state()).phase === "finished" ? true : null));
    await t.ok("POST", "/game/select", { gameId: "roulette", newAiOptions: { character: "aggressive" } });
    expect(await optionsOf(plain.playerId)).toEqual({ character: "aggressive" });
    expect(await optionsOf(chosen.playerId)).toEqual({ character: "conservative" });
  });

  it("an away player replaced by an AI player gets them too", async () => {
    t = await testHost({ gamesDir: SEATS, showTestGames: true, awayToAiMinuteMs: 100 }); // a "minute" of 100 ms
    await t.ok("POST", "/rules", { awayToAi: 3 });
    const ann = await t.joinDeck("Ann");
    const ben = await t.joinDeck("Ben");
    await t.ok("POST", "/game/select", { gameId: "partners", settings: { mode: "free", target: 1000 }, newAiOptions: { behaviour: "play" } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const seat = (await state()).players.find((p: any) => p.id === ann.playerId).seat;
    ann.close();
    await sleep(100);
    const changed = await until(async () => t!.host.table.runtime?.log.find((r: any) => r.t === "seatChanged" && r.seat.kind === "ai") ?? null);
    expect(changed).toMatchObject({ seat: { seat, kind: "ai" }, aiOptions: { behaviour: "play" } });
  });

  it("simulations keep the game's defaults unless given", async () => {
    t = await testHost();
    await t.ok("POST", "/game/select", { gameId: "pachisi", newAiOptions: { level: "beginner" } });
    await t.ok("POST", "/game/close").catch(() => undefined);
    const r = await t.ok("POST", "/simulation", { gameId: "pachisi", players: 2, games: 1, settings: { tokens: 1 } });
    expect(r.games[0].aiOptions[0]).toEqual({ level: "average" });
  });
});
