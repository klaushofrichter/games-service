// Quiet intents (D-403): intents a game declares in `quietIntents` are not moves. The rules handle them like any
// intent, and they are logged and replayed exactly, but the statistics, the AI players, the board's pacing, the turn
// timers and the Game Viewer don't take them for moves; consecutive ones of the same name from one seat share a record.
import { afterEach, describe, expect, it } from "vitest";
import { defineGame, type GameDefinition } from "../packages/sdk/src/index.ts";
import { LOG_FORMAT, manifestSchema } from "../packages/protocol/src/index.ts";
import { QUIET_SETTLE_MS, replay, replayLog, stateHash, type LogRecord } from "../apps/table-host/src/runtime.ts";
import { withStatistics } from "../apps/table-host/src/stats.ts";
import { buildMoves, pageMoves } from "../apps/table-host/src/moves.ts";
import { countRecords } from "../apps/table-host/src/game-log.ts";
import { expectReplay, loadGame, start } from "./harness.ts";
import { Deck, sleep, testHost, until } from "./helpers.ts";

const intents = (rt: { log: LogRecord[] }) => rt.log.filter((r): r is Extract<LogRecord, { t: "intent" }> => r.t === "intent");

describe("quiet intents in the rules runtime", () => {
  it("are handled by the rules, logged with quiet: true, and a whole game with them replays exactly", async () => {
    const game = await loadGame("lamps");
    const { rt, state } = start(game, 3, { rounds: 2 });
    for (let round = 0; round < 2; round++) {
      for (const seat of [0, 1, 2]) {
        expect(rt.submit((seat + 1) % 3, { name: "light" }, "human").ok).toBe(true); // anyone, at any time
        expect(rt.submit(seat, { name: "pick", payload: { color: (seat + round) % 4 } }, "human").ok).toBe(true);
        expect(rt.submit(seat, { name: "place", payload: {} }, "human").ok).toBe(true);
      }
    }
    expect(rt.over).toBe(true);
    expect(state().row.map((r: { color: number }) => r.color)).toEqual([0, 1, 2, 1, 2, 3]);
    const quiet = intents(rt).filter((r) => r.quiet);
    expect(quiet.length).toBe(12);
    expect(quiet.every((r) => r.intent.name === "pick" || r.intent.name === "light")).toBe(true);
    expect(intents(rt).filter((r) => r.intent.name === "place").every((r) => !r.quiet)).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("a refused quiet intent changes nothing and is logged like a refused move, marked quiet", async () => {
    const game = await loadGame("lamps");
    const { rt } = start(game, 2);
    const before = stateHash(rt.state);
    expect(rt.submit(1, { name: "pick", payload: { color: 9 } }, "human")).toEqual({ ok: false, reason: "Pick one of the four colours" });
    expect(stateHash(rt.state)).toBe(before);
    expect(rt.log.at(-1)).toMatchObject({ t: "intent", accepted: false, quiet: true, reason: "Pick one of the four colours" });
  });

  it("the next quiet intent of the same name from the same seat takes the record's place; replay stays exact", async () => {
    const game = await loadGame("lamps");
    const { rt } = start(game, 2, { rounds: 1 });
    for (let k = 0; k < 200; k++) rt.submit(0, { name: "pick", payload: { color: k % 4 } }, "human"); // turning a fitting
    const picks = intents(rt).filter((r) => r.intent.name === "pick");
    expect(picks.length).toBe(1);
    expect(picks[0].intent.payload).toEqual({ color: 3 }); // the last one
    expect(rt.coalesced).toBe(199);
    expect(replayLog(game.manifest, game.def, rt.log).hash).toBe(stateHash(rt.state));
    // Another seat's pick in between keeps both; so does a move.
    rt.submit(1, { name: "pick", payload: { color: 1 } }, "human");
    rt.submit(0, { name: "pick", payload: { color: 2 } }, "human");
    expect(intents(rt).filter((r) => r.intent.name === "pick").map((r) => [r.seat, (r.intent.payload as { color: number }).color])).toEqual([[0, 3], [1, 1], [0, 2]]);
    rt.submit(0, { name: "place", payload: {} }, "human");
    rt.submit(1, { name: "place", payload: {} }, "human");
    expect(rt.over).toBe(true);
    expect(expectReplay(game, rt)).toBe(true);
  });

  it("is not coalesced when dropping the one before would change the state (a lamp switched on and off)", async () => {
    const game = await loadGame("lamps");
    const { rt } = start(game, 2);
    rt.submit(0, { name: "light" }, "human");
    rt.submit(0, { name: "light" }, "human");
    rt.submit(0, { name: "light" }, "human");
    expect(intents(rt).filter((r) => r.intent.name === "light").length).toBe(3);
    expect(rt.coalesced).toBe(0);
    expect(replayLog(game.manifest, game.def, rt.log).hash).toBe(stateHash(rt.state));
  });

  it("is never coalesced when it draws randomness or sets timers: each one is logged, and replay is exact", () => {
    const manifest = manifestSchema.parse({ id: "q", name: "Q", version: "1", sdk: "^0.1", players: { min: 1, max: 2 }, turnModel: "simultaneous", seatLayouts: [2], edges: ["north", "south"], quietIntents: ["roll", "tick"] });
    type S = { rolls: number[]; ticks: number };
    const def: GameDefinition<S> = defineGame<S>({
      setup: () => ({ rolls: [], ticks: 0 }),
      onIntent: (s, _seat, intent, ctx) => {
        if (intent.name === "roll") return { state: { ...s, rolls: [ctx.randomInt(1, 6)] } };
        if (intent.name === "tick") {
          ctx.setTimer("t", 1000);
          return { state: s };
        }
        return { reject: "no" };
      },
      onTimer: (s) => ({ state: { ...s, ticks: s.ticks + 1 } }),
      view: (s) => s,
      boardView: (s) => s,
      isOver: () => null,
    });
    const { rt } = start({ manifest, def }, 2);
    for (let k = 0; k < 5; k++) rt.submit(0, { name: "roll" }, "human");
    rt.submit(0, { name: "tick" }, "human");
    rt.submit(0, { name: "tick" }, "human");
    expect(intents(rt).length).toBe(7);
    expect(rt.coalesced).toBe(0);
    expect(replayLog(manifest, def, rt.log).hash).toBe(stateHash(rt.state));
  });

  it("a record that may still be replaced reaches the log on disk with the next record, or after QUIET_SETTLE_MS, in order", async () => {
    const game = await loadGame("lamps");
    const { rt, clock } = start(game, 2, { turnSeconds: 30 });
    const disk: LogRecord[] = [...rt.log];
    rt.onRecord((r) => disk.push(r));
    rt.submit(0, { name: "pick", payload: { color: 1 } }, "human");
    rt.submit(0, { name: "pick", payload: { color: 2 } }, "human");
    expect(disk.length).toBe(1); // only the start: the pick may still change
    expect(clock.advance()).toBe(true); // the settle timer comes first (1 s, the turn timer 30 s)
    expect(clock.now()).toBe(QUIET_SETTLE_MS);
    expect(disk.at(-1)).toMatchObject({ t: "intent", intent: { name: "pick", payload: { color: 2 } } });
    rt.submit(1, { name: "pick", payload: { color: 3 } }, "human");
    rt.submit(0, { name: "place", payload: {} }, "human"); // a move: the pick before it goes first
    expect(disk.slice(-2).map((r) => (r as { intent: { name: string } }).intent.name)).toEqual(["pick", "place"]);
    expect(disk).toEqual(rt.log);
  });

  it("don't restart or stop the turn timer; when it runs out the player's own selection is placed (Copper Pipes)", async () => {
    const game = await loadGame("lamps");
    const { rt, clock, state } = start(game, 2, { rounds: 1, turnSeconds: 10 });
    const deadline = rt.timerDeadlines().turn;
    rt.submit(1, { name: "light" }, "human");
    rt.submit(0, { name: "pick", payload: { color: 2 } }, "human");
    rt.submit(0, { name: "pick", payload: { color: 3 } }, "human");
    expect(rt.timerDeadlines().turn).toBe(deadline);
    while (clock.advance() && state().row.length === 0);
    expect(state().row[0]).toEqual({ seat: 0, color: 3, auto: "picked" });
    expect(clock.now()).toBe(10_000);
  });

  it("snapshots count moves and other inputs, not quiet intents", async () => {
    const game = await loadGame("lamps");
    const { GameRuntime, VirtualClock } = await import("../apps/table-host/src/runtime.ts");
    const { seats } = await import("./harness.ts");
    const rt = new GameRuntime(game.manifest, game.def, 1, { rounds: 2, turnSeconds: 0 }, seats(2), new VirtualClock(), { snapshotEvery: 2 });
    for (let k = 0; k < 6; k++) rt.submit(k % 2, { name: "light" }, "human");
    expect(rt.log.some((r) => r.t === "snapshot")).toBe(false);
    rt.submit(0, { name: "place", payload: { color: 1 } }, "human");
    rt.submit(1, { name: "place", payload: { color: 1 } }, "human");
    expect(rt.log.filter((r) => r.t === "snapshot").map((r) => (r as { inputs: number }).inputs)).toEqual([2]);
  });

  it("an AI player may send one: it is a step of its own, then the AI is asked again for its move", async () => {
    const game = await loadGame("lamps");
    const { rt } = start(game, 2, { rounds: 1 });
    const rng = () => 0.5;
    const first = rt.aiIntent(0, rng)!;
    expect(first.name).toBe("pick");
    rt.submit(0, first, "ai");
    const second = rt.aiIntent(0, rng)!;
    expect(second.name).toBe("place");
  });
});

describe("quiet intents are not moves", () => {
  const seat = (s: number, name: string) => ({ seat: s, playerId: `p${s}`, name, kind: "human" as const, edge: "south" as const });
  const start0: LogRecord = { t: "start", logFormat: LOG_FORMAT, at: 0, gameId: "lamps", version: "1", seed: 1, settings: {}, seats: [seat(0, "Ann"), seat(1, "Ben")], aiOptions: {}, simulation: false };
  const move = (at: number, s: number, name = "place", quiet = false): LogRecord => ({ t: "intent", at, gt: at, seat: s, by: "human", intent: { name, payload: {} }, accepted: true, ...(quiet ? { quiet: true as const } : {}) });

  it("in the statistics: not counted, and the next move's time runs from the step before them", () => {
    const log = [start0, move(1000, 0), move(2000, 1, "pick", true), move(3000, 1, "pick", true), move(9000, 1), move(9500, 0, "light", true), move(12000, 0)];
    const play = withStatistics({ text: "t", highlights: {} }, log)!.play!;
    // Ann: 1 s, then 3 s from Ben's move (her lamp at 9.5 s doesn't restart it); Ben: 8 s from Ann's move, not 6 s.
    expect(play.rows).toEqual([
      ["Ann", 2, "2.0 s", "3.0 s"],
      ["Ben", 1, "8.0 s", "8.0 s"],
    ]);
  });

  it("in the move list: rows of their own kind, unnumbered, left out of Moves only; counted apart in run.json", () => {
    const log = [start0, move(1000, 0, "pick", true), move(2000, 0), { ...move(2500, 1, "pick", true), accepted: false, reason: "no", events: undefined } as LogRecord, move(3000, 1)];
    const list = buildMoves(log);
    const rows = list.rows.filter((r) => r.kind === "move" || r.kind === "quiet");
    expect(rows.map((r) => [r.kind, r.n])).toEqual([["quiet", null], ["move", 1], ["quiet", null], ["move", 2]]);
    expect(list.moves).toBe(2);
    expect(pageMoves(list, { movesOnly: true }).rows.map((r) => r.n)).toEqual([1, 2]);
    expect(countRecords(log)).toEqual({ intents: 2, rejected: 0, timers: 0, errors: 0, quiet: 2 });
  });

  it("a game without quiet intents is unchanged: no flag in its log, no count, an empty list in the lobby", async () => {
    const game = await loadGame("coin-flip");
    expect(game.manifest.quietIntents).toEqual([]);
    const { rt } = start(game, 2, { rounds: 1, roundSeconds: 0 });
    rt.submit(0, { name: "guess", payload: "heads" }, "human");
    rt.submit(1, { name: "guess", payload: "tails" }, "human");
    expect(rt.over).toBe(true);
    expect(intents(rt).some((r) => "quiet" in r)).toBe(false);
    expect("quiet" in countRecords(rt.log)).toBe(false);
    expect(replay(game.manifest, game.def, rt.log)).toBe((rt.log.at(-1) as { stateHash: string }).stateHash);
  });
});

describe("quiet intents on the table", () => {
  let t: Awaited<ReturnType<typeof testHost>> | null = null;
  const open: Deck[] = [];
  afterEach(async () => {
    for (const d of open.splice(0)) d.close();
    await t?.close();
    t = null;
  });

  async function lamps(o: Record<string, unknown>, settings: Record<string, unknown> = {}) {
    t = await testHost(o);
    const ann = await t.joinDeck("Ann");
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "lamps", settings: { rounds: 1, ...settings } });
    await ann.request("lobby", "ready", { ready: true });
    expect(ann.lastState()?.game?.quietIntents).toEqual(["pick", "light"]);
    return ann;
  }
  const rt = () => t!.host.table.runtime!;
  const placed = () => (rt().state as { row: unknown[] }).row.length;

  it("an AI player's move is not put off by a player picking again and again", async () => {
    const ann = await lamps({ aiDelayMs: 150 });
    await t!.ok("POST", "/game/start");
    await ann.intent("place", { color: 1 }); // Ann places: the AI's turn
    const startedAt = Date.now();
    // Ann keeps picking every 40 ms: before, every change restarted the AI's pause and it never got to move.
    let picking = true;
    const spin = (async () => {
      for (let k = 0; picking; k++) {
        await ann.intent("pick", { color: k % 4 });
        await sleep(40);
      }
    })();
    await until(() => rt().over, 3000);
    picking = false;
    await spin;
    expect(Date.now() - startedAt).toBeLessThan(2000);
    // The AI picked (a quiet intent of its own), was asked again, and placed.
    const ai = intents(rt()).filter((r) => r.by === "ai").map((r) => [r.intent.name, !!r.quiet]);
    expect(ai).toEqual([["pick", true], ["place", false]]);
    // Ann's picks while the game ran left few records.
    expect(intents(rt()).filter((r) => r.by === "human" && r.intent.name === "pick").length).toBeLessThan(6);
  });

  it("an AI player's quiet intent asks that AI again and leaves the other AI players' moves alone (D-408)", async () => {
    t = await testHost({ aiDelayMs: 150 });
    const ann = await t.joinDeck("Ann");
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "lamps", settings: { rounds: 1 } });
    await ann.request("lobby", "ready", { ready: true });
    const table = t.host.table as unknown as { on: (e: string, l: (ev: { name: string; data: { seat: number } }[]) => void) => void; quietBy: string | null; cancelAiMove: (id: string, mv: { seat: number }) => void };
    // Both AI players are asked after the same pause; the first one's pick must not restart the other's move.
    let picker = -1;
    const disturbed: number[] = [];
    table.on("game", (events) => {
      const pick = events.find((e) => e.name === "picked");
      if (pick && table.quietBy === "ai") picker = pick.data.seat;
    });
    const cancel = table.cancelAiMove.bind(table);
    table.cancelAiMove = (id, mv) => {
      if (table.quietBy === "ai" && mv.seat !== picker) disturbed.push(mv.seat);
      cancel(id, mv);
    };
    await t.ok("POST", "/game/start");
    await ann.intent("place", { color: 1 });
    await until(() => rt().over, 5000);
    expect(disturbed).toEqual([]);
    // Each AI player picked (quiet), was asked again, and placed.
    for (const seat of new Set(intents(rt()).filter((r) => r.by === "ai").map((r) => r.seat)))
      expect(intents(rt()).filter((r) => r.by === "ai" && r.seat === seat).map((r) => r.intent.name)).toEqual(["pick", "place"]);
    expect(new Set(intents(rt()).filter((r) => r.by === "ai").map((r) => r.seat)).size).toBe(2);
  });

  it("board pacing: the board gets it at once without a number to wait for; a phone held for an AI's move gets it after that, and the clock stays held", async () => {
    const ann = await lamps({ boardPacing: true, boardPaceTimeoutMs: 60_000, aiDelayMs: 5 }, { rounds: 2, turnSeconds: 30 });
    const b = await Deck.connect(t!.base, { role: "board", key: "test-key" } as never);
    open.push(b);
    const boards: { seq: number; events: { name: string }[] }[] = [];
    b.ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m.ch === "game" && m.type === "board") boards.push({ seq: m.payload.seq, events: m.payload.events });
    });
    await t!.ok("POST", "/game/start");
    await until(() => boards.length > 0);
    b.send("game", "idle", { seq: boards.at(-1)!.seq });
    await ann.intent("place", { color: 0 }); // Ann's move: the AI's turn
    await until(() => boards.some((x) => x.seq && x.events.some((e) => e.name === "placed")));
    const views = () => ann.messages.filter((m) => m.ch === "game" && m.type === "view");
    b.send("game", "idle", { seq: boards.at(-1)!.seq }); // shown: the AI picks (quiet: at once) and places (held)
    await until(() => intents(rt()).some((r) => r.by === "ai" && r.intent.name === "place"));
    await sleep(150); // the AI's pick reached Ann's phone at once (nothing was held then)
    const aiPlace = boards.findLast((x) => x.events.some((e) => e.name === "placed"))!;
    const aiPick = boards.find((x) => x.events.some((e) => e.name === "picked"))!;
    expect(aiPick.seq).toBe(0); // a quiet change has no number: nobody waits for the board to show it
    expect(aiPlace.seq).toBeGreaterThan(0);
    expect(rt().heldForBoard).toBe(true); // the AI's move is on the board, not yet on Ann's phone
    const before = views().length;
    // Ann lights her lamp meanwhile: the board shows it at once ...
    expect((await ann.intent("light")).type).toBe("ack");
    await until(() => boards.at(-1)!.events.some((e) => e.name === "lamp"));
    expect(boards.at(-1)!.seq).toBe(0);
    await sleep(200);
    // ... her phone gets it only after the AI's move, which the board has not shown yet, and the clock stays held.
    expect(views().length).toBe(before);
    expect(rt().heldForBoard).toBe(true);
    const sent = (await t!.ok("GET", "/debug")).pacing.sent;
    b.send("game", "idle", { seq: aiPlace.seq });
    await until(() => views().length === before + 2);
    const [first, second] = views().slice(-2);
    expect(first.payload.events.map((e: { name: string }) => e.name)).toEqual(["placed"]);
    expect(first.payload.afterBoard).toBe(true);
    expect(second.payload.events.map((e: { name: string }) => e.name)).toEqual(["lamp"]);
    expect(rt().heldForBoard).toBe(false);
    expect((await t!.ok("GET", "/debug")).pacing.sent).toBe(sent);
  });

  it("have a rate limit of their own: a player turning fast never runs out of moves", async () => {
    const ann = await lamps({});
    await t!.ok("POST", "/game/start");
    const answers = await Promise.all(Array.from({ length: 60 }, (_, k) => ann.request("game", "intent", { name: "pick", payload: { color: k % 4 } })));
    const refused = answers.filter((a) => a.type === "reject" && a.payload.reason === "Too many moves at once").length;
    expect(refused).toBeGreaterThan(0);
    expect(refused).toBeLessThanOrEqual(25);
    // The moves' bucket is untouched: Ann's move goes through at once.
    expect((await ann.request("game", "intent", { name: "place", payload: {} })).type).toBe("ack");
  });

  it("the finished game's statistics count only the moves, and its log replays", async () => {
    const ann = await lamps({ aiDelayMs: 5 });
    await t!.ok("POST", "/game/start");
    for (let k = 0; k < 5; k++) await ann.intent("pick", { color: k % 4 });
    await ann.intent("light");
    await ann.intent("place", {});
    await until(() => t!.host.table.state().phase === "finished");
    const play = t!.host.table.state().summary!.play!;
    expect(play.rows.map((r) => [r[0], r[1]])).toEqual([
      ["Ann", 1],
      [expect.any(String), 1],
    ]);
    const log = t!.host.table.runtime!.log;
    expect(replay((await loadGame("lamps")).manifest, (await loadGame("lamps")).def, log)).toBe((log.at(-1) as { stateHash: string }).stateHash);
  });
});
