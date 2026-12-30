// The board on another screen (D-190) and handing it back (D-389). The screen is a client connecting from 127.0.0.2:
// another device on the table's network as far as the table can tell, not its own computer (127.0.0.1).
import { request } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { Deck, testHost, until } from "./helpers.ts";

type Host = Awaited<ReturnType<typeof testHost>>;
let t: Host;
const open: WebSocket[] = [];
const decks: Deck[] = [];
const SCREEN = "127.0.0.2";

/** A GET from `from` (127.0.0.1: the table's computer; 127.0.0.2: another device), with a cookie or a table key. */
function get(path: string, o: { from?: string; cookie?: string; key?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const req = request(`${t.base}${path}`, { localAddress: o.from ?? "127.0.0.1", headers: { ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.key ? { "x-table-key": o.key } : {}) } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** The screen's cookie, as the board's link gives it. */
async function screenCookie() {
  const r = await get("/board/screen?key=test-key", { from: SCREEN });
  expect(r.status).toBe(302);
  const set = String(r.headers["set-cookie"]);
  expect(set).toMatch(/SameSite=Lax/);
  return set.split(";")[0];
}

type Conn = { ws: WebSocket; messages: any[]; closeCode: number | null; answer: any };
/** A board connection from `from`; resolves with its answer to hello (welcome, elsewhere or error). */
async function board(hello: Record<string, unknown>, from = "127.0.0.1", cookie?: string): Promise<Conn> {
  const ws = new WebSocket(t.base.replace("http", "ws") + "/ws", { localAddress: from, headers: cookie ? { cookie } : {} });
  open.push(ws);
  const c: Conn = { ws, messages: [], closeCode: null, answer: null };
  ws.on("message", (raw) => c.messages.push(JSON.parse(String(raw))));
  ws.on("close", (code) => (c.closeCode = code));
  await new Promise((r, j) => (ws.once("open", r), ws.once("error", j)));
  ws.send(JSON.stringify({ v: 1, ch: "system", type: "hello", seq: 1, payload: { role: "board", key: "test-key", ...hello } }));
  c.answer = await until(() => c.messages.find((m) => m.ch === "system" && ["welcome", "elsewhere", "error"].includes(m.type)));
  return c;
}
const handBack = (c: Conn) => c.ws.send(JSON.stringify({ v: 1, ch: "system", type: "handback", seq: 7 }));
const home = async () => JSON.parse((await get("/api/v1/board/home", { key: "test-key" })).body);

beforeEach(async () => {
  t = await testHost();
});
afterEach(async () => {
  for (const ws of open.splice(0)) ws.close();
  for (const d of decks.splice(0)) d.close();
  await t.close();
});

describe("the board on another screen", () => {
  it("the link's cookie lets that device have the board and its QR code (SameSite=Lax: also opened from another app)", async () => {
    expect((await get("/board/", { from: SCREEN })).status).toBe(403);
    expect((await get("/qr.svg?screen", { from: SCREEN })).status).toBe(403);
    const cookie = await screenCookie();
    expect((await get("/board/", { from: SCREEN, cookie })).status).toBe(200);
    expect((await get("/qr.svg?screen", { from: SCREEN, cookie })).status).toBe(200);
    expect((await get("/qr.svg", { from: SCREEN, cookie })).status).toBe(200);
    expect((await get("/board/play.html", { from: SCREEN, cookie })).status).toBe(200);
  });

  it("a board on another screen is told so; the table's own computer is not", async () => {
    const cookie = await screenCookie();
    const own = await board({ tab: "a" });
    expect(own.answer.type).toBe("welcome");
    expect(own.answer.payload.screen).toBeUndefined();
    const screen = await board({ tab: "s", takeover: true }, SCREEN, cookie);
    expect(screen.answer.payload.screen).toBe(true);
    await until(() => own.closeCode === 4009);
    const replaced = own.messages.find((m) => m.type === "replaced");
    expect(replaced.payload).toEqual({ from: SCREEN, local: false });
  });

  it("a window opened on the table's computer while a screen has the board hears that it is a screen", async () => {
    const cookie = await screenCookie();
    await board({ tab: "s" }, SCREEN, cookie);
    const later = await board({ tab: "a" });
    expect(later.answer.type).toBe("elsewhere");
    expect(later.answer.payload.screen).toBe(true);
  });
});

describe("handing the board back (D-389)", () => {
  it("the screen hands it back; the window waiting on the table's computer learns it and takes the board", async () => {
    const cookie = await screenCookie();
    const own = await board({ tab: "a" });
    const screen = await board({ tab: "s", takeover: true }, SCREEN, cookie);
    await until(() => own.closeCode === 4009);
    expect(await home()).toEqual({ takeBack: false }); // the window waits (and is counted as waiting)
    handBack(screen);
    const back = await until(() => screen.messages.find((m) => m.type === "handedback"));
    expect(back.payload).toEqual({ waiting: true });
    await until(() => screen.closeCode === 4011);
    await until(async () => (await home()).takeBack === true);
    const again = await board({ tab: "a", takeover: true });
    expect(again.answer.type).toBe("welcome");
    expect(await home()).toEqual({ takeBack: false });
    // The screen keeps its cookie: the same link moves the board there again.
    const twice = await board({ tab: "s", takeover: true }, SCREEN, cookie);
    expect(twice.answer.payload.screen).toBe(true);
    await until(() => again.closeCode === 4009);
  });

  it("with no window waiting on the table's computer, the screen is told so", async () => {
    const cookie = await screenCookie();
    const screen = await board({ tab: "s" }, SCREEN, cookie);
    handBack(screen);
    const back = await until(() => screen.messages.find((m) => m.type === "handedback"));
    expect(back.payload).toEqual({ waiting: false });
  });

  it("only a board on another screen hands the board back", async () => {
    const own = await board({ tab: "a" });
    handBack(own);
    const err = await until(() => own.messages.find((m) => m.type === "error"));
    expect(err.payload.status).toBe(403);
    expect(own.closeCode).toBeNull();
    expect(await home()).toEqual({ takeBack: false });
    // A phone can't either.
    const ann = await t.joinDeck("Ann");
    decks.push(ann);
    const r = await ann.request("system", "handback");
    expect(r.type).toBe("error");
  });

  it("only the table's computer asks whether it is handed back: not another device, not a remote player", async () => {
    const cookie = await screenCookie();
    expect((await get("/api/v1/board/home", { from: SCREEN, cookie, key: "test-key" })).status).toBe(403);
    expect((await t.remoteApi("s1", "GET", "/board/home")).status).toBe(403);
    expect((await get("/api/v1/board/home")).status).toBe(401); // without the table key
  });
});

describe("nobody gets stuck between the table's computer and a screen (D-538)", () => {
  it("asked first, a screen keeps the board when no window waits on the table's computer; sure, it hands it back", async () => {
    const cookie = await screenCookie();
    const screen = await board({ tab: "s" }, SCREEN, cookie);
    const ask = (sure: boolean) => screen.ws.send(JSON.stringify({ v: 1, ch: "system", type: "handback", seq: 8, payload: { sure } }));
    ask(false);
    await until(() => screen.messages.find((m) => m.type === "nobodyhome"));
    expect(screen.closeCode).toBeNull();
    expect((await home()).takeBack).toBe(false);
    // (that question counts as a window waiting there for 5 s: asked first now, the board goes back at once)
    ask(false);
    expect((await until(() => screen.messages.find((m) => m.type === "handedback"))).payload).toEqual({ waiting: true });
    await until(() => screen.closeCode === 4011);
  });

  it("a screen that is gone without handing back is said to be gone after a while, and then the board is taken back", async () => {
    await t.close();
    t = await testHost({ screenGoneSayMs: 150, screenGoneTakeMs: 600 });
    const cookie = await screenCookie();
    const own = await board({ tab: "a" });
    const screen = await board({ tab: "s", takeover: true }, SCREEN, cookie);
    await until(() => own.closeCode === 4009);
    expect(await home()).toEqual({ takeBack: false });
    screen.ws.close();
    const said = await until(async () => ((await home()).gone ? await home() : null));
    expect(said).toMatchObject({ takeBack: false, gone: true });
    expect(said.takesIn).toBe(1);
    await until(async () => (await home()).takeBack === true);
    // Taken: nothing is gone any more. And a screen that comes back before that is not gone either.
    const again = await board({ tab: "a", takeover: true });
    expect(again.answer.type).toBe("welcome");
    expect(await home()).toEqual({ takeBack: false });
    const back = await board({ tab: "s", takeover: true }, SCREEN, cookie);
    back.ws.close();
    await until(async () => (await home()).gone === true);
    await board({ tab: "s", takeover: true }, SCREEN, cookie);
    expect(await home()).toEqual({ takeBack: false });
  });

  it("a window on a screen is told that it is not the table's computer, so it never waits for a hand-back", async () => {
    const cookie = await screenCookie();
    const first = await board({ tab: "s1" }, SCREEN, cookie);
    const second = await board({ tab: "s2", takeover: true }, "127.0.0.3", (await get("/board/screen?key=test-key", { from: "127.0.0.3" })).headers["set-cookie"]!.toString().split(";")[0]);
    expect(second.answer.type).toBe("welcome");
    const told = await until(() => first.messages.find((m) => m.type === "replaced"));
    expect(told.payload).toMatchObject({ from: "127.0.0.3", local: false, home: false });
    // The table's computer, replaced by a screen, is not told so: it waits.
    const own = await board({ tab: "a", takeover: true });
    await board({ tab: "s1", takeover: true }, SCREEN, cookie);
    expect((await until(() => own.messages.find((m) => m.type === "replaced"))).payload.home).toBeUndefined();
    // A screen that asks while another screen has the board hears it too.
    const third = await board({ tab: "s3" }, "127.0.0.3", cookie);
    expect(third.answer).toMatchObject({ type: "elsewhere", payload: { screen: true, home: false } });
  });
});
