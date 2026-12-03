// Request to join and the shorter codes (D-379): a phone without the code asks the board, which answers Yes (the player
// is seated as with the code) or No; the local join code has 4 digits, so wrong codes lock out; invite codes are
// 8 letters (tests/service.test.ts, tests/store.test.ts for invites of the old format).
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { Deck, testHost } from "./helpers.ts";
import { Table } from "../apps/table-host/src/table.ts";
import { JoinRequests } from "../apps/table-host/src/join-requests.ts";
import { CodeGuard, isCodeGuess } from "../apps/table-host/src/code-guard.ts";
import { fakeRequest, fakeResponse } from "../apps/table-host/src/remote.ts";
import { closeReason } from "../apps/table-host/src/server.ts";
import { INVITE_ALPHABET } from "../packages/protocol/src/index.ts";

let t: Awaited<ReturnType<typeof testHost>>;
afterEach(async () => {
  Table.deckAfterYesMs = 30_000;
  await t?.close();
});

/** A phone's request to the table (no key, from 127.0.0.1: the table's own network). */
const phone = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${t.base}${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json()) as any };
};
const ask = (name: string) => phone("POST", "/join-requests", { name });
const status = (secret: string) => phone("GET", `/join-requests/${secret}`);
const check = (name?: string) => phone("GET", `/join-requests/check${name === undefined ? "" : `?name=${encodeURIComponent(name)}`}`);
const board = () => t.host.table.state().joinRequest;
const answer = (allow: boolean) => t.api("POST", `/join-requests/${board()!.id}`, { allow });
/** More phones at the table, each with an address of its own (the limits are per phone). */
const askFrom = (client: string, name: string) => t.host.table.requestToJoin(name, client);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("request to join: when it is offered (D-379)", () => {
  it("is open in the lobby with a free seat, with the name to start with", async () => {
    t = await testHost();
    expect((await check()).body).toEqual({ open: true, reason: null, name: "Player 1", nameError: null });
  });

  it("says why a name can't ask: empty, taken at the table (any case), an AI's, or asked with by another phone", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    expect((await check("")).body.nameError).toBe("Type your name first.");
    expect((await check("  aNN ")).body.nameError).toBe("ANN is already at this table; choose another name.");
    expect((await check("Robo (AI)")).body.nameError).toMatch(/for AI players/);
    expect((await check("Ben")).body.nameError).toBeNull();
    askFrom("10.0.0.7", "Ben");
    expect((await check("ben")).body.nameError).toBe("ben is asking to join already; choose another name.");
    // a name is cut to 12 characters as when joining (D-148)
    expect((await check("Maximilianus der Zweite")).body.nameError).toBeNull();
    expect((await ask("Ann")).body).toMatchObject({ code: "name-taken" });
  });

  it("is closed with the reason when every seat is taken, during a game, and while the table is played from its board", async () => {
    t = await testHost();
    await t.ok("POST", "/layout", { seats: 2 });
    const a = await t.joinDeck("Ann");
    const ai = await t.ok("POST", "/ai", {});
    expect((await check()).body).toMatchObject({ open: false, reason: expect.stringMatching(/no free seat/) });
    expect(await ask("Cleo")).toMatchObject({ status: 409, body: { code: "closed" } });
    await t.ok("DELETE", `/players/${ai.playerId}`);
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 20, roundSeconds: 0 } });
    await t.ok("POST", "/ai", {});
    await a.request("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    await t.ok("POST", "/layout", { seats: 4 }).catch(() => {}); // a running game keeps its seats
    expect((await check()).body).toMatchObject({ open: false, reason: "A game is running now; ask again after it." });
  });

  it("is never for remote players: refused over remote play, and the board's answer is not theirs to give", async () => {
    t = await testHost();
    const viaRemote = (method: string, path: string) =>
      new Promise<number>((resolve, reject) => {
        const res = fakeResponse((s) => resolve(s));
        t.host.gateway.handler(fakeRequest(method, path, method === "POST" ? JSON.stringify({ name: "Rita" }) : undefined, { session: "s1" }), res).catch(reject);
      });
    expect(await viaRemote("GET", "/join-requests/check")).toBe(403);
    expect(await viaRemote("POST", "/join-requests")).toBe(403);
    askFrom("10.0.0.7", "Ben");
    expect((await t.remoteApi("s1", "POST", `/join-requests/${board()!.id}`, { allow: true })).status).toBe(403);
    expect(board()).toMatchObject({ name: "Ben" }); // still asking
  });
});

describe("request to join: the answer (D-379)", () => {
  it("Yes seats the player as the join code would; the phone takes its session and its deck opens", async () => {
    t = await testHost();
    await t.joinDeck("Ann");
    const r = await ask("  Cleo  ");
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ request: expect.stringMatching(/^[a-f0-9]{32}$/), status: "waiting", position: 0, name: "Cleo" });
    expect(board()).toMatchObject({ name: "Cleo", waiting: 0, expiresAt: expect.any(Number) });
    // The table's own board sees the request in the lobby state; the phone's lobby state has it too (it is local).
    expect((await t.ok("GET", "/state")).joinRequest).toMatchObject({ name: "Cleo" });

    const a = await answer(true);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ status: "accepted", state: { joinRequest: null } });
    const cleo = t.host.table.state().players.find((p) => p.name === "Cleo")!;
    expect(cleo).toMatchObject({ kind: "human", location: "local", seat: 1 });

    const s = await status(r.body.request);
    expect(s.body).toEqual({ status: "accepted", sessionToken: expect.any(String), name: "Cleo" });
    const deck = await Deck.connect(t.base, { sessionToken: s.body.sessionToken });
    t.decks.push(deck);
    expect(deck.answer).toBe("welcome");
    expect(deck.playerId).toBe(cleo.id);
    expect(t.host.table.state().players.map((p) => p.name)).toEqual(["Ann", "Cleo"]);
  });

  it("No tells the phone it was declined, and the board asks nothing more", async () => {
    t = await testHost();
    const r = await ask("Cleo");
    expect((await answer(false)).body).toMatchObject({ status: "declined" });
    expect((await status(r.body.request)).body).toEqual({ status: "declined", message: "Your request was declined." });
    expect(board()).toBeNull();
    expect(t.host.table.state().players).toHaveLength(0);
    expect((await t.api("POST", `/join-requests/${"0".repeat(16)}`, { allow: true })).status).toBe(404);
  });

  it("ends unanswered after its time, and the phone hears so", async () => {
    t = await testHost({ joinRequestTtlMs: 300 });
    const states: (unknown | null)[] = [];
    t.host.table.on("state", (s) => states.push(s.joinRequest));
    const r = await ask("Cleo");
    expect(board()).not.toBeNull();
    await wait(450);
    expect(board()).toBeNull();
    expect(states.at(-1)).toBeNull(); // the board was told, without anything else changing
    expect((await status(r.body.request)).body).toEqual({ status: "expired", message: "Nobody answered on the board in time." });
  });

  it("the phone can take its request back", async () => {
    t = await testHost();
    const r = await ask("Cleo");
    await phone("DELETE", `/join-requests/${r.body.request}`);
    expect(board()).toBeNull();
    expect((await status(r.body.request)).body.status).toBe("cancelled");
    expect((await status("f".repeat(32))).status).toBe(404); // a request the table does not know
  });

  it("ends when a game starts, and when the last seat goes to someone else", async () => {
    t = await testHost();
    await t.ok("POST", "/layout", { seats: 2 });
    const a = await t.joinDeck("Ann");
    const cleo = askFrom("10.0.0.7", "Cleo");
    await t.joinDeck("Ben"); // with the code: the last seat
    expect(board()).toBeNull();
    expect(t.host.table.joinRequestStatus(cleo.request)).toEqual({ status: "ended", message: expect.stringMatching(/no free seat/) });

    await t.ok("POST", "/layout", { seats: 4 });
    const dora = askFrom("10.0.0.8", "Dora");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 20, roundSeconds: 0 } });
    await a.request("lobby", "ready", { ready: true });
    await t.decks[1].request("lobby", "ready", { ready: true });
    expect(board()).toMatchObject({ name: "Dora" }); // choosing a game is still the lobby
    await t.ok("POST", "/game/start");
    expect(t.host.table.joinRequestStatus(dora.request)).toEqual({ status: "ended", message: "A game is running now; ask again after it." });
  });

  it("Yes for a name someone took meanwhile seats nobody and tells the phone why", async () => {
    t = await testHost();
    const cleo = askFrom("10.0.0.7", "Cleo");
    await t.joinDeck("cleo");
    const a = await answer(true);
    expect(a.status).toBe(409);
    expect(t.host.table.joinRequestStatus(cleo.request)).toEqual({ status: "ended", message: "Cleo is already at this table; choose another name." });
    expect(t.host.table.state().players).toHaveLength(1);
  });

  it("a phone seated by Yes that never connects goes as an away phone would", async () => {
    Table.deckAfterYesMs = 100;
    t = await testHost({ graceMs: 100 });
    await ask("Cleo");
    await answer(true);
    expect(t.host.table.state().players).toMatchObject([{ name: "Cleo", connected: true }]);
    await wait(150);
    expect(t.host.table.state().players).toMatchObject([{ name: "Cleo", connected: false }]);
    await wait(200);
    expect(t.host.table.state().players).toHaveLength(0);
  });
});

describe("request to join: one at a time, and the limits (D-379)", () => {
  it("asks one request at a time; the others wait behind it, in order, and their phones know their place", async () => {
    t = await testHost();
    const b = askFrom("10.0.0.2", "Ben");
    const c = askFrom("10.0.0.3", "Cleo");
    const d = askFrom("10.0.0.4", "Dora");
    expect(board()).toMatchObject({ name: "Ben", waiting: 2 });
    expect(t.host.table.joinRequestStatus(d.request)).toMatchObject({ status: "waiting", position: 2 });
    await answer(false);
    expect(board()).toMatchObject({ name: "Cleo", waiting: 1 });
    expect(t.host.table.joinRequestStatus(d.request)).toMatchObject({ position: 1 });
    await answer(true);
    expect(board()).toMatchObject({ name: "Dora", waiting: 0 });
    await answer(true);
    expect(board()).toBeNull();
    expect(t.host.table.state().players.map((p) => p.name)).toEqual(["Cleo", "Dora"]);
    expect(t.host.table.joinRequestStatus(b.request).status).toBe("declined");
    expect(t.host.table.joinRequestStatus(c.request).status).toBe("accepted");
  });

  it("holds at most five requests at once", async () => {
    t = await testHost();
    for (let i = 1; i <= 5; i++) askFrom(`10.0.0.${i}`, `P${i}`);
    expect(() => askFrom("10.0.0.6", "P6")).toThrow(/Several people are asking to join already/);
    expect(board()).toMatchObject({ name: "P1", waiting: 4 });
  });

  it("a phone asks at most once in 10 seconds over HTTP, and a new request replaces its own earlier one", async () => {
    t = await testHost();
    expect((await ask("Cleo")).status).toBe(201);
    const again = await ask("Cleo");
    expect(again).toMatchObject({ status: 429, body: { code: "too-many", error: "Wait a few seconds before asking again." } });
    expect(board()).toMatchObject({ name: "Cleo", waiting: 0 });
  });

  it("per phone: once in 10 s, 4 a minute; a phone's earlier request ends with its new one", () => {
    let now = 1_000_000;
    const q = new JoinRequests(() => {}, {}, () => now);
    const first = q.add("Ann", "a");
    expect(q.refusal("a")).toBe("Wait a few seconds before asking again.");
    expect(q.refusal("b")).toBeNull();
    now += 10_000;
    expect(q.refusal("a")).toBeNull();
    const second = q.add("Ann", "a");
    expect(q.answer(first.secret)).toMatchObject({ status: "cancelled" });
    expect(q.boardView()).toMatchObject({ id: second.id, waiting: 0 });
    now += 10_000;
    q.add("Ann", "a");
    now += 10_000;
    q.add("Ann", "a");
    now += 10_000;
    expect(q.refusal("a")).toBe("This phone asked several times already; wait a minute.");
    now += 21_000; // the first of the four is more than a minute ago
    expect(q.refusal("a")).toBeNull();
    q.close();
  });
});

describe("codes (D-379)", () => {
  it("the local join code and an exchange's are 4 digits, uniform over 0000-9999, and never the same", async () => {
    t = await testHost();
    const seen = new Map<string, number>();
    let last = "";
    for (let i = 0; i < 300; i++) {
      const { token, url } = await t.ok("POST", "/join/new");
      expect(token).toMatch(/^\d{4}$/);
      expect(url).toMatch(new RegExp(`/j/${token}$`));
      expect(token).not.toBe(last);
      last = token;
      seen.set(token[0], (seen.get(token[0]) ?? 0) + 1);
    }
    expect(seen.size).toBeGreaterThanOrEqual(8); // leading digits from all over 0-9, zeros kept
  });

  it("invite codes use 8 of 24 letters: A to Z without I and O", () => {
    expect(INVITE_ALPHABET).toBe("ABCDEFGHJKLMNPQRSTUVWXYZ");
  });

  it("counts only codes that could be right (4 digits)", () => {
    expect(["0000", "4821"].every(isCodeGuess)).toBe(true);
    expect(["", "123", "12345", "ABCD", "ABCD2345", "12a4"].some(isCodeGuess)).toBe(false);
  });

  it("locks a phone out after 10 wrong codes in 10 minutes, for 10 minutes; all phones together after 30", () => {
    let now = 0;
    const g = new CodeGuard({}, () => now);
    for (let i = 0; i < 9; i++) g.wrong("a");
    expect(g.locked("a")).toBeNull();
    g.wrong("a");
    expect(g.locked("a")).toBe("Too many wrong codes from this phone. Try again in 10 minutes, or ask the board with Request to join.");
    expect(g.locked("b")).toBeNull();
    now += 9 * 60_000 + 1;
    expect(g.locked("a")).toMatch(/Try again in 1 minute,/);
    now += 60_000;
    expect(g.locked("a")).toBeNull();
    // older wrong codes fall out of the window
    const h = new CodeGuard({}, () => now);
    for (let i = 0; i < 9; i++) h.wrong("c");
    now += 10 * 60_000 + 1;
    h.wrong("c");
    expect(h.locked("c")).toBeNull();
    // 30 from many phones pause every code check
    for (let i = 0; i < 29; i++) h.wrong(`p${i}`);
    expect(h.locked("fresh")).toMatch(/^Too many wrong codes at this table. Codes work again in 10 minutes/);
    now += 10 * 60_000;
    expect(h.locked("fresh")).toBeNull();
  });

  it("refuses even the right code while a phone is locked out, by the seat check and by hello; asking still works", async () => {
    t = await testHost({ codeGuess: { perClient: 3 } });
    const { token } = await t.ok("GET", "/join");
    const wrong = String((Number(token) + 1) % 10_000).padStart(4, "0");
    expect((await fetch(`${t.base}/j/ABCD2345/seat`)).status).toBe(403); // an old-format code does not count
    for (let i = 0; i < 3; i++) expect((await fetch(`${t.base}/j/${wrong}/seat`)).status).toBe(403);
    const locked = await fetch(`${t.base}/j/${token}/seat`);
    expect(locked.status).toBe(429);
    expect((await locked.json()).error).toMatch(/Too many wrong codes from this phone/);
    const ws = new WebSocket(t.base.replace("http", "ws") + "/ws");
    await new Promise((r) => ws.once("open", r));
    const reply = new Promise<any>((r) => ws.once("message", (m) => r(JSON.parse(String(m)))));
    ws.send(JSON.stringify({ v: 1, ch: "system", type: "hello", seq: 1, payload: { joinToken: token, name: "Mallory" } }));
    expect((await reply).payload).toMatchObject({ status: 429, code: "code-locked" });
    ws.close();
    expect(t.host.table.state().players).toHaveLength(0);
    expect((await ask("Cleo")).status).toBe(201);
  });

  it("pauses every code check after too many wrong codes at the table, also for a hello", async () => {
    t = await testHost({ codeGuess: { perClient: 100, global: 2 } });
    const { token } = await t.ok("GET", "/join");
    const wrong = String((Number(token) + 1) % 10_000).padStart(4, "0");
    for (let i = 0; i < 2; i++) expect((await fetch(`${t.base}/j/${wrong}/seat`)).status).toBe(403);
    await expect(Deck.connect(t.base, { joinToken: token, name: "Ann" })).rejects.toThrow(/^Too many wrong codes at this table/);
    expect((await fetch(`${t.base}/j/${token}/seat`)).status).toBe(429);
  });

  it("cuts a refusal to the 123 bytes a WebSocket close reason holds", () => {
    expect(closeReason("short")).toBe("short");
    const long = "ä".repeat(100);
    expect(Buffer.byteLength(closeReason(long))).toBeLessThanOrEqual(123);
    expect(closeReason(long)).toBe("ä".repeat(61));
  });

  it("counts wrong codes in a hello too", async () => {
    t = await testHost({ codeGuess: { perClient: 2 } });
    const { token } = await t.ok("GET", "/join");
    const wrong = String((Number(token) + 1) % 10_000).padStart(4, "0");
    for (let i = 0; i < 2; i++) await expect(Deck.connect(t.base, { joinToken: wrong, name: "Mallory" })).rejects.toThrow(/invalid or expired/);
    await expect(Deck.connect(t.base, { joinToken: token, name: "Mallory" })).rejects.toThrow(/Too many wrong codes/);
  });
});
