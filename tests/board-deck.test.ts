// Play from the board (D-175): a developer setting for one person who plays without a phone. The board's page shows
// their deck beside the board; that deck joins with the table key; nobody else joins at the table while it is on;
// remote players, watchers and AI players are as usual. Off again, that player stays as an ordinary one.
import { afterEach, describe, expect, it } from "vitest";
import { Deck, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>>;
afterEach(async () => t?.close());

const state = () => t.ok("GET", "/state");
const boardDeck = (on: boolean) => t.api("POST", "/developer", { boardDeck: on });
const fromBoard = (name: string, key = "test-key") => Deck.connect(t.base, { boardKey: key, name } as never);

describe("play from the board (D-175)", () => {
  it("one player at the table, from the board's deck; phones and exchanges for someone at the table are turned away", async () => {
    t = await testHost();
    expect((await state()).developer.boardDeck).toBe(false);
    // Without the setting, the board's deck is refused
    await expect(fromBoard("Dev")).rejects.toThrow(/switched off/);
    expect((await boardDeck(true)).status).toBe(200);
    expect((await state()).developer.boardDeck).toBe(true);
    // A wrong key is refused; with the key the deck takes a seat as the one person at the table
    await expect(fromBoard("Dev", "nope")).rejects.toThrow(/table key/);
    const dev = await fromBoard("Dev");
    expect((await state()).players.find((p: any) => p.id === dev.playerId)).toMatchObject({ name: "Dev", kind: "human", location: "local" });
    expect((await state()).players.find((p: any) => p.id === dev.playerId).seat).not.toBeNull();
    // A phone with the join code is turned away, so is a second name from the board
    const { token } = await t.ok("GET", "/join");
    await expect(Deck.connect(t.base, { joinToken: token, name: "Phone" })).rejects.toThrow(/played from its board/);
    await expect(fromBoard("Other")).rejects.toThrow(/Dev is at the table already/);
    // AI players as usual; a game starts with the board's player
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 3, roundSeconds: 0 } });
    await dev.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const aiSeat = (await state()).players.find((p: any) => p.kind === "ai").seat;
    // "Someone at the table" can't come in through an exchange; an AI exchange still works
    expect((await t.api("POST", "/exchange", { seat: aiSeat, kind: "local" })).status).toBe(409);
    const devSeat = (await state()).players.find((p: any) => p.id === dev.playerId).seat;
    expect((await t.api("POST", "/exchange", { seat: devSeat, kind: "ai" })).status).toBe(200);
  });

  it("the same name takes over: the board's player after a reload, or with its saved session gone", async () => {
    t = await testHost();
    expect((await boardDeck(true)).status).toBe(200);
    const first = await fromBoard("Klaus");
    // a reload of the board page: the deck comes back with its own session, the same player
    first.close();
    const again = await Deck.connect(t.base, { sessionToken: first.sessionToken });
    expect(again.playerId).toBe(first.playerId);
    // the deck's saved session lost (another browser, D-190): the name, in any case, takes the place over
    const removed = again.next((m) => m.ch === "system" && m.type === "removed");
    const board = await fromBoard("klaus");
    expect(board.playerId).toBe(first.playerId);
    expect((await removed).payload).toEqual({ reason: "board" });
    await expect(Deck.connect(t.base, { sessionToken: first.sessionToken })).rejects.toThrow(/play from the board/);
    expect((await state()).players.filter((p: any) => p.location === "local")).toHaveLength(1);
  });

  it("is refused while two people are at the table; off again, the player stays and phones join as before", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    const ben = await t.joinDeck("Ben");
    const r = await boardDeck(true);
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: "Ann and Ben are at the table with phones. Play from the board is for a single player at the table, the one on the board: remove them first.", code: "board-deck-local" });
    await t.ok("DELETE", `/players/${ben.playerId}`);
    await t.ok("DELETE", `/players/${(await state()).players.find((p: any) => p.name === "Ann").id}`);
    expect((await boardDeck(true)).status).toBe(200);
    const board = await fromBoard("Ann");
    expect((await boardDeck(false)).status).toBe(200);
    expect((await state()).players.find((p: any) => p.id === board.playerId)).toMatchObject({ name: "Ann", location: "local" });
    await expect(fromBoard("Ann")).rejects.toThrow(/switched off/);
    await expect(t.joinDeck("Cleo")).resolves.toBeTruthy();
    // the other developer setting is set on its own, as before
    expect((await t.api("POST", "/developer", { allowNoLocalPlayer: true })).status).toBe(200);
    expect((await state()).developer).toMatchObject({ allowNoLocalPlayer: true, boardDeck: false });
    expect((await t.api("POST", "/developer", {})).status).toBe(400);
  });

  it("is refused when every seat is taken and nobody at the table could move to the board (D-288)", async () => {
    t = await testHost();
    await t.ok("POST", "/layout", { seats: 2 });
    const ai1 = (await t.ok("POST", "/ai", {})).playerId;
    await t.ok("POST", "/ai", {});
    const r = await boardDeck(true);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("Game is full, first remove a player.");
    expect((await state()).developer.boardDeck).toBe(false);
    // A free seat again: switched on, and the deck beside the board takes it.
    await t.ok("DELETE", `/players/${ai1}`);
    expect((await boardDeck(true)).status).toBe(200);
    await expect(fromBoard("Ann")).resolves.toBeTruthy();
  });

  it("serves the board-and-deck page only on the table PC, with the table key", async () => {
    t = await testHost();
    const page = await (await fetch(`${t.base}/board/play.html`)).text();
    expect(page).toContain('window.TABLE_KEY = "test-key"');
    expect(page).toContain('src="/deck/?board=1"');
    expect(page).toContain('src="/board/?in=play"');
  });
});

// One local person, on the board (D-397): switching Play from the board on is refused while anyone is at the table with
// a phone; while it is on, every way a phone joins at the table is closed.
describe("play from the board: one person at the table, on the board (D-397)", () => {
  /** A phone's request to the table (no key, from 127.0.0.1: the table's own network). */
  const phone = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${t.base}${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: (await r.json()) as any };
  };
  const NO_PHONES = "This table is played from its board right now: its one player at the table plays on the board, without a phone, so phones can't join here. Remote players join with an invite.";
  /** What the table holds, to check that a refusal changed nothing. */
  const snapshot = async () => {
    const s = await state();
    return { developer: s.developer, players: s.players, exchange: s.exchange };
  };
  /** Every way a phone joins at the table, each refused with the reason (D-175, D-397). */
  async function phonesTurnedAway(name: string) {
    const before = await snapshot();
    const { token } = await t.ok("GET", "/join");
    // the join code's seat check, before a name is typed (the QR code, or the code typed on the phone)
    expect((await phone("GET", `/j/${token}/seat`)).body).toEqual({ free: false, message: NO_PHONES, boardDeck: true });
    // joining with the code anyway
    await expect(Deck.connect(t.base, { joinToken: token, name })).rejects.toThrow(NO_PHONES);
    // request to join (D-379): not offered, and refused when asked
    expect((await phone("GET", "/join-requests/check")).body).toMatchObject({ open: false, reason: NO_PHONES });
    expect(await phone("POST", "/join-requests", { name })).toMatchObject({ status: 409, body: { error: NO_PHONES, code: "closed" } });
    expect(await snapshot()).toEqual(before);
  }

  it("is refused with one person at the table with a phone, away or not; the setting stays off and nothing changes", async () => {
    t = await testHost();
    const ann = await t.joinDeck("Ann");
    const before = await snapshot();
    const r = await boardDeck(true);
    expect(r).toEqual({ status: 409, body: { error: "Ann is at the table with a phone. Play from the board is for a single player at the table, the one on the board: remove Ann first.", code: "board-deck-local" } });
    expect(await snapshot()).toEqual(before);
    // her phone goes away (locked, out of range): she is still at the table
    ann.close();
    await until(async () => (await state()).players.find((p: any) => p.name === "Ann")?.connected === false || undefined);
    expect((await boardDeck(true)).body.code).toBe("board-deck-local");
    expect((await state()).developer.boardDeck).toBe(false);
    // removed on the board, the table is free for the board's player
    await t.ok("DELETE", `/players/${ann.playerId}`);
    expect((await boardDeck(true)).status).toBe(200);
  });

  it("remote players and AI players don't stand in its way, nor a remote player on a phone", async () => {
    t = await testHost();
    // a remote player's deck may be a phone (their invite opened there): they are not at the table, so not in the way
    t.host.table.joinRemote("Rita", "sess-rita");
    await t.ok("POST", "/ai", {});
    expect((await boardDeck(true)).status).toBe(200);
    const dev = await fromBoard("Dev");
    const local = (await state()).players.filter((p: any) => p.kind === "human" && p.location === "local");
    expect(local.map((p: any) => p.id)).toEqual([dev.playerId]);
    // a second remote player joins as usual while it is on
    t.host.table.joinRemote("Rob", "sess-rob");
    const names = (await state()).players.map((p: any) => p.name);
    expect(names).toEqual(expect.arrayContaining(["Dev", "Rita", "Rob"]));
    expect(names).toHaveLength(4);
  });

  it("the board's own player from before is no phone: off and on again, they take their seat back on the board", async () => {
    t = await testHost();
    expect((await boardDeck(true)).status).toBe(200);
    const dev = await fromBoard("Dev");
    expect((await boardDeck(false)).status).toBe(200);
    // off: Dev stays at the table (D-175), with no phone; on again is allowed, and the board's deck is Dev again
    expect((await boardDeck(true)).status).toBe(200);
    dev.close();
    expect((await Deck.connect(t.base, { sessionToken: dev.sessionToken })).playerId).toBe(dev.playerId);
    // a phone that joined meanwhile is in the way, named alone
    expect((await boardDeck(false)).status).toBe(200);
    await t.joinDeck("Cleo");
    expect((await boardDeck(true)).body.error).toBe("Cleo is at the table with a phone. Play from the board is for a single player at the table, the one on the board: remove Cleo first.");
  });

  it("while on, no phone joins at the table: the join code, its QR code, request to join, an exchange", async () => {
    t = await testHost();
    // a request to join waiting for the board ends when the setting goes on, and the board's Yes can't seat it
    const asked = await phone("POST", "/join-requests", { name: "Ben" });
    expect(asked.status).toBe(201);
    const id = t.host.table.state().joinRequest!.id;
    expect((await boardDeck(true)).status).toBe(200);
    expect((await phone("GET", `/join-requests/${asked.body.request}`)).body).toMatchObject({ status: "ended", message: NO_PHONES });
    expect((await t.api("POST", `/join-requests/${id}`, { allow: true })).status).toBe(404);
    await phonesTurnedAway("Ben");
    // the board's own player sits down; phones are still turned away, and the board's add-seat controls add AI players only
    const dev = await fromBoard("Dev");
    await t.ok("POST", "/ai", {});
    await phonesTurnedAway("Cleo");
    // in a game: an exchange for someone at the table is refused, for an AI player it works
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 20, roundSeconds: 0 } });
    await dev.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const aiSeat = (await state()).players.find((p: any) => p.kind === "ai").seat;
    const before = await snapshot();
    expect(await t.api("POST", "/exchange", { seat: aiSeat, kind: "local" })).toMatchObject({ status: 409, body: { code: "board-deck" } });
    expect(await snapshot()).toEqual(before);
    const devSeat = (await state()).players.find((p: any) => p.id === dev.playerId).seat;
    expect((await t.api("POST", "/exchange", { seat: devSeat, kind: "ai" })).status).toBe(200);
  });

  it("an exchange's code for someone at the table stops working when the setting goes on", async () => {
    t = await testHost({ allowNoLocalPlayer: true });
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 20, roundSeconds: 0 } });
    await t.ok("POST", "/game/start");
    const aiSeat = (await state()).players.find((p: any) => p.kind === "ai").seat;
    const { url } = await t.ok("POST", "/exchange", { seat: aiSeat, kind: "local" });
    expect((await state()).exchange).toMatchObject({ kind: "local" });
    expect((await boardDeck(true)).status).toBe(200);
    expect((await state()).exchange).toBeNull();
    const code = url.split("/j/")[1];
    expect((await phone("GET", `/j/${code}/seat`)).status).toBe(403); // no exchange's code any more
    await expect(Deck.connect(t.base, { joinToken: code, name: "Cara" })).rejects.toThrow(NO_PHONES);
    expect((await state()).players.some((p: any) => p.name === "Cara")).toBe(false);
  });

  it("the board's player leaves: in the lobby the deck takes a new name, in a game the seat waits for the board, never a phone", async () => {
    t = await testHost();
    expect((await boardDeck(true)).status).toBe(200);
    const dev = await fromBoard("Dev");
    // in the lobby: Leave frees the seat; the board's deck seats someone new, phones are still turned away
    await dev.request("lobby", "leave");
    await until(async () => !(await state()).players.some((p: any) => p.name === "Dev") || undefined);
    await phonesTurnedAway("Ann");
    const eve = await fromBoard("Eve");
    // in a game: Leave keeps the seat waiting (D-158); her name on a phone doesn't bring her back, nor through an AI
    // player standing in (D-222); on the board's deck it does
    await t.ok("POST", "/ai", {});
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 20, roundSeconds: 0 } });
    await eve.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const seat = (await state()).players.find((p: any) => p.name === "Eve").seat;
    await eve.request("lobby", "leave");
    await until(async () => (await state()).away?.some((a: any) => a.left) || undefined);
    await phonesTurnedAway("Eve");
    expect((await t.api("POST", "/exchange", { seat, kind: "local" })).status).toBe(409);
    expect((await t.api("POST", "/exchange", { seat, kind: "ai" })).status).toBe(200);
    expect((await state()).players.find((p: any) => p.seat === seat).name).toBe("Eve (AI)");
    await phonesTurnedAway("Eve");
    const back = await fromBoard("Eve");
    const s = await state();
    expect(s.players.find((p: any) => p.id === back.playerId)).toMatchObject({ name: "Eve", seat, location: "local" });
    expect(s.players.filter((p: any) => p.kind === "human" && p.location === "local")).toHaveLength(1);
  });

  it("on from the start (BOARD_DECK=1) and kept from game to game: no phone joins, and the board's player stays", async () => {
    t = await testHost({ boardDeck: true });
    expect((await state()).developer.boardDeck).toBe(true);
    expect((await state()).players).toEqual([]);
    await phonesTurnedAway("Ann");
    const dev = await fromBoard("Dev");
    await t.ok("POST", "/ai", {});
    for (let game = 0; game < 2; game++) {
      await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
      await dev.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      await t.ok("POST", "/game/end");
      expect((await state()).developer.boardDeck).toBe(true);
      expect((await state()).players.find((p: any) => p.id === dev.playerId)).toMatchObject({ name: "Dev", location: "local" });
      await phonesTurnedAway("Ann");
    }
  });
});
