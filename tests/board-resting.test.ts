// The phones at the table rest with the board (D-328): the table's own board says when its screensaver starts and
// ends, and the lobby state carries it to the phones (the browser check `scripts/e2e/screensaver.py` follows a phone).
// D-443: a touch that wakes a resting phone at the table wakes the table's own board too.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Deck, sleep, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>> | undefined;
afterEach(async () => { await t?.close(); t = undefined; });

describe("the board resting", () => {
  it("is told by the table's own board, and reaches the phones with the lobby state", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    expect((await t.ok("GET", "/state")).boardResting).toBeUndefined();
    await t.ok("POST", "/board/resting", { on: true });
    expect((await t.ok("GET", "/state")).boardResting).toBe(true);
    await t.ok("POST", "/board/resting", { on: false });
    expect((await t.ok("GET", "/state")).boardResting).toBeUndefined();
    // without the table key: refused
    expect((await t.api("POST", "/board/resting", { on: true }, "wrong")).status).toBe(401);
  });

  it("ends when the table's last own board goes", async () => {
    t = await testHost();
    t.host.table.setLocalBoard(true);
    await t.ok("POST", "/board/resting", { on: true });
    t.host.table.setLocalBoard(false);
    expect((await t.ok("GET", "/state")).boardResting).toBeUndefined();
  });
});

describe("a touch on a resting phone wakes the board (D-443)", () => {
  const wakes = (d: Deck) => d.messages.filter((m) => m.ch === "system" && m.type === "wake").length;

  it("wakes the table's own board, only while it rests, and moves nothing", async () => {
    t = await testHost();
    const board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
    t.decks.push(board);
    const ann = await t.joinDeck("Ann");
    await sleep(1100); // (Ann's join woke the board already, D-420; at most one wake a second)
    const before = wakes(board);
    const rev = (await t.ok("GET", "/state")).stateRev;
    // the board is awake: a phone's "woke" does nothing
    expect((await ann.request("system", "woke")).type).toBe("ack");
    await sleep(300);
    expect(wakes(board)).toBe(before);
    // the board rests: the phone's touch wakes it
    await t.ok("POST", "/board/resting", { on: true });
    expect((await ann.request("system", "woke")).type).toBe("ack");
    await until(() => wakes(board) === before + 1);
    // not to a phone, and not a move: the lobby state is as it was but for the resting itself
    expect(wakes(ann)).toBe(0);
    expect(t.host.table.state().stateRev).toBe(rev + 1);
    // the board, woken, says it rests no more (board.js hideSaver), and every phone wakes with it
    await t.ok("POST", "/board/resting", { on: false });
    await until(() => ann.lastState()?.boardResting === undefined);
  });

  it("only from a person's phone at the table: not a remote player, an AI player or the deck beside the board", async () => {
    t = await testHost();
    const table = t.host.table;
    const ann = await t.joinDeck("Ann");
    const rita = table.joinRemote("Rita", "sess-rita");
    const ai = table.addAi();
    await t.ok("POST", "/board/resting", { on: true });
    expect(table.phoneWakesBoard(ann.playerId)).toBe(true);
    expect(table.phoneWakesBoard(rita.playerId)).toBe(false);
    expect(table.phoneWakesBoard("nobody")).toBe(false);
    expect(table.phoneWakesBoard(ai)).toBe(false);
    await t.ok("POST", "/board/resting", { on: false });
    expect(table.phoneWakesBoard(ann.playerId)).toBe(false);
  });

  it("not from the deck beside the board (Play from the board)", async () => {
    t = await testHost({ boardDeck: true });
    const { playerId } = t.host.table.joinFromBoard("Bo");
    await t.ok("POST", "/board/resting", { on: true });
    expect(t.host.table.phoneWakesBoard(playerId)).toBe(false);
  });

  it("the phone says it woke when a touch ends its rest, and the board takes the wake as a touch", () => {
    const deck = readFileSync(join(import.meta.dirname, "../apps/table-host/public/deck/deck.js"), "utf8");
    const input = deck.slice(deck.indexOf("function phoneInput(e)"), deck.indexOf("if (!REMOTE && !BOARD) {", deck.indexOf("function phoneInput(e)")));
    expect(input).toMatch(/if \(restEl\) \{\s*hideRest\(\);\s*send\("system", "woke", \{\}\);/);
    const board = readFileSync(join(import.meta.dirname, "../apps/table-host/public/board/board.js"), "utf8");
    expect(board).toMatch(/m\.ch === "system" && m\.type === "wake"\) return void \(!IN_PLAY && noteInput\(null\)\)/);
  });
});
