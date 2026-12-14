// Joining through the game service with the board's one QR code (D-405): the link /t/<reference>#<key>, the table's
// check of the key, what such a phone may and may not do, how its player counts, and the heartbeat that decides when
// the board warns. A werift peer plays the phone's page (apps/cloud/public/join.html), as in remote.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { RTCPeerConnection, type RTCDataChannel } from "werift";
import { startCloud } from "../apps/cloud/src/server.ts";
import { fakeRequest, fakeResponse } from "../apps/table-host/src/remote.ts";
import { Deck, pairTable, sleep, testHost, until } from "./helpers.ts";

const ADMIN = "admin-token-for-tests-123";
const SERVICE = "https://games.skylar.technology";
let cloud: Awaited<ReturnType<typeof startCloud>>;
let base: string;
/** The service's clock runs ahead by this: past the half minute after its start in which it asks phones to try again. */
let skew = 0;
const cleanup: (() => unknown)[] = [];

async function pairedHost(o: Parameters<typeof testHost>[0] = {}) {
  const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50, ...o });
  cleanup.push(() => t.close());
  await pairTable(t, base, ADMIN);
  await until(() => t.host.gateway && (t.host.cloud as any)?.socket?.readyState === WebSocket.OPEN);
  return t;
}
type Host = Awaited<ReturnType<typeof pairedHost>>;

/** The QR code's link, once the service has taken the table's reference, in its parts. */
async function link(t: Host) {
  const url = await until(() => t.host.table.state().joinAnywhere?.url);
  const m = url.match(/^(.*)\/t\/([A-Z2-9]+)#([A-Z2-9]+)$/)!;
  return { url, service: m[1], ref: m[2], key: m[3] };
}

/** The phone's page: signaling at the service with the QR code's reference, then requests and a socket over the channel. */
class Phone {
  pc = new RTCPeerConnection({ iceServers: [] });
  ch!: RTCDataChannel;
  session = "";
  scope = "";
  closed = false;
  private reqId = 0;
  private sid = 0;
  private pending = new Map<number, { parts: string[]; resolve: (r: { status: number; body: any }) => void }>();
  private sockets = new Map<number, { open: boolean; msgs: any[]; closed: boolean }>();

  static async open(ref: string, session?: string) {
    const p = new Phone();
    cleanup.push(() => p.pc.close());
    await p.signal(`join=${ref}${session ? `&session=${session}` : ""}`);
    return p;
  }

  private signal(query: string) {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${base.replace("http", "ws")}/api/remote/ws?${query}`);
      ws.on("error", reject);
      ws.on("unexpected-response", (_req, res) => reject(new Error(`signaling refused: ${res.statusCode}`)));
      ws.on("message", async (raw) => {
        const m = JSON.parse(String(raw));
        if (m.type === "hello") {
          this.session = m.session;
          this.scope = m.table;
          this.ch = this.pc.createDataChannel("gt");
          this.ch.onMessage.subscribe((d) => this.onFrame(String(d)));
          this.ch.stateChanged.subscribe((s) => (s === "open" ? (ws.close(), resolve()) : s === "closed" && (this.closed = true)));
          await this.pc.setLocalDescription(await this.pc.createOffer());
          await until(() => this.pc.iceGatheringState === "complete", 4000).catch(() => {});
          ws.send(JSON.stringify({ type: "offer", sdp: this.pc.localDescription!.sdp }));
        } else if (m.type === "answer") await this.pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
        else if (m.type === "error") reject(Object.assign(new Error(m.message), { code: m.code }));
      });
    });
  }

  private onFrame(raw: string) {
    const f = JSON.parse(raw);
    if (f.k === "ping") return void this.ch.send(JSON.stringify({ k: "pong" }));
    if (f.k === "res") {
      const p = this.pending.get(f.id)!;
      p.parts[f.part] = f.b64;
      if (p.parts.filter((x) => x !== undefined).length === f.parts) {
        this.pending.delete(f.id);
        const text = Buffer.from(p.parts.join(""), "base64").toString();
        let body: any = text;
        try { body = JSON.parse(text); } catch {}
        p.resolve({ status: f.status, body });
      }
    } else if (f.k === "ws") {
      const s = this.sockets.get(f.sid)!;
      if (f.op === "open") s.open = true;
      else if (f.op === "msg") s.msgs.push(JSON.parse(f.data));
      else if (f.op === "close") s.closed = true;
    }
  }

  request(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
    const id = ++this.reqId;
    return new Promise((resolve) => {
      this.pending.set(id, { parts: [], resolve });
      this.ch.send(JSON.stringify({ k: "req", id, method, path, body: body === undefined ? undefined : JSON.stringify(body) }));
    });
  }

  /** The deck's socket: hello, then what arrives. `answer` is the welcome or the error. */
  async socket(hello: object) {
    const sid = ++this.sid;
    const s = { open: false, msgs: [] as any[], closed: false };
    this.sockets.set(sid, s);
    this.ch.send(JSON.stringify({ k: "ws", sid, op: "open" }));
    await until(() => s.open);
    let seq = 1;
    const send = (ch: string, type: string, payload: unknown) => {
      const n = ++seq;
      this.ch.send(JSON.stringify({ k: "ws", sid, op: "msg", data: JSON.stringify({ v: 1, ch, type, seq: n, payload }) }));
      return until(() => s.msgs.find((m) => m.ch === "system" && m.seq === n));
    };
    this.ch.send(JSON.stringify({ k: "ws", sid, op: "msg", data: JSON.stringify({ v: 1, ch: "system", type: "hello", seq: 1, payload: hello }) }));
    const answer = await until(() => s.msgs.find((m) => m.ch === "system" && (m.type === "welcome" || m.type === "error")));
    return { s, send, answer, lastState: () => [...s.msgs].reverse().find((m) => m.ch === "lobby" && m.type === "state")?.payload };
  }
}

beforeEach(async () => {
  cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: SERVICE, iceServers: [], now: () => Date.now() + skew });
  base = `http://127.0.0.1:${cloud.port}`;
  skew = 60_000;
});
afterEach(async () => {
  skew = 0;
  vi.restoreAllMocks();
  for (const f of cleanup.splice(0).reverse()) await f();
  await cloud.close();
});

const humans = (t: Host) => t.host.table.state().players.filter((p) => p.kind === "human");

describe("a table without the service", () => {
  it("keeps its QR code and code as they were, and says it is local", async () => {
    const t = await testHost({ publicUrl: "http://192.168.1.60:8080" });
    cleanup.push(() => t.close());
    const st = t.host.table.state();
    expect(st.cloud.status).toBe("disabled");
    expect(st.joinAnywhere).toBeNull(); // the board shows "Local network only" for this
    expect(st.joinUrl).toMatch(/^http:\/\/192\.168\.1\.60:8080\/j\/\d{4}$/);
    expect(t.host.table.qrLink()).toBe(st.joinUrl);
    // The 4 digits seat a phone on the table's network, as ever.
    const d = await t.joinDeck("Ann");
    expect(t.host.table.player(d.playerId)?.location).toBe("local");
  });
});

// werift waits up to 5 s for its STUN probe (unreachable in CI), on both sides of every connection.
describe("joining through the game service", { timeout: 120_000 }, () => {
  it("puts the service's link into the QR code: a reference the service knows by its hash, a key it never gets", async () => {
    const t = await pairedHost({ publicUrl: "http://192.168.1.60:8080" });
    const l = await link(t);
    expect(l.service).toBe(SERVICE);
    expect(l.ref).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(l.key).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
    expect(t.host.table.qrLink()).toBe(l.url);
    // The address to type stays the table's own, with the 4 digits.
    expect(t.host.table.state().joinUrl).toMatch(/^http:\/\/192\.168\.1\.60:8080\/j\/\d{4}$/);
    // The page is the same for every reference: asking the address tells nothing.
    const page = await fetch(`${base}/t/${l.ref}`);
    expect(page.status).toBe(200);
    expect(await page.text()).not.toContain(l.key);
    expect((await fetch(`${base}/t/ABCDEFGHJK`)).status).toBe(200);
    // New code: a new reference and a new key; the old reference ends at the service at once.
    await t.ok("POST", "/join/new");
    const n = await link(t);
    expect(n.ref).not.toBe(l.ref);
    expect(n.key).not.toBe(l.key);
    await until(async () => (await Phone.open(l.ref).then(() => "in", (e) => e.code)) === "stale");
    expect(t.host.table.isJoinKey(l.key)).toBe(false);
  });

  it("seats a phone with the QR code's key as a player at the table: no remote place, no board, no API", async () => {
    const t = await pairedHost();
    const l = await link(t);
    const phone = await Phone.open(l.ref);
    expect(phone.scope).toMatch(/^[0-9a-f]{16}$/);
    // Its deck, the shared files and a game's files come over the channel; nothing else of the table does.
    for (const p of ["/deck/", "/deck/deck.js", "/shared/board-kit.js", "/games/coin-flip/deck.js"]) expect((await phone.request("GET", p)).status, p).toBe(200);
    for (const p of ["/board/", "/board/?remote=1", "/api/v1/state", "/api/v1/join", "/qr.svg", "/suggested-name", "/health"]) expect((await phone.request("GET", p)).status, p).toBe(404);
    // Request to join is for the table's own network (D-379): through the service the table takes none.
    expect((await phone.request("GET", "/join-requests/check")).status).toBe(404);
    expect((await phone.request("POST", "/join-requests", { name: "Mallory" })).status).toBe(404);
    expect(t.host.table.state().joinRequest).toBeNull();
    // The seat check with the key, as the page asks first; it names the table's own address for a phone on its network.
    const seat = await phone.request("GET", `/j/${l.key}/seat`);
    expect(seat.status).toBe(200);
    expect(seat.body).toMatchObject({ free: true, local: t.host.table.config.publicUrl });
    const deck = await phone.socket({ joinToken: l.key, name: "Ann" });
    expect(deck.answer.type).toBe("welcome");
    const ann = t.host.table.player(deck.answer.payload.playerId)!;
    expect(ann).toMatchObject({ name: "Ann", location: "local", connected: true });
    expect(ann.seat).not.toBeNull();
    const st = t.host.table.state();
    expect(st.remote.players).toBe(0);
    expect(st.watchers).toEqual([]);
    expect(t.host.table.presence()).toEqual({ remote: 0, remoteConnected: 0, watchers: 0 });
    expect((await t.ok("GET", "/connections")).remoteBoards).toBe(0);
    // What the phone is told of the lobby has no codes in it.
    expect(deck.lastState()).toMatchObject({ joinUrl: "", joinAnywhere: null });
    // A board is not for it.
    const board = await phone.socket({ role: "board" });
    expect(board.answer).toMatchObject({ type: "error", payload: { status: 403 } });
  });

  it("refuses the 4 digits, a wrong key and a hello without one, and ends that connection", async () => {
    const t = await pairedHost();
    const l = await link(t);
    const digits = t.host.table.currentJoin().token;
    const first = await Phone.open(l.ref);
    const r = await first.request("GET", `/j/${digits}/seat`);
    expect(r.status).toBe(403);
    expect(r.body.error).toContain("only on the table's own network");
    await until(() => t.host.gateway.count === 0); // a wrong code ends the connection
    for (const hello of [{ joinToken: digits, name: "Eve" }, { joinToken: "ABCDEFGHJKLMNPQR", name: "Eve" }]) {
      const phone = await Phone.open(l.ref);
      const s = await phone.socket(hello);
      expect(s.answer, JSON.stringify(hello)).toMatchObject({ type: "error", payload: { status: 403 } });
      await until(() => t.host.gateway.count === 0);
    }
    // No code at all, or the table key in place of one (the deck beside the board proves itself so): the same.
    const last = await Phone.open(l.ref);
    expect((await last.socket({ boardKey: "test-key", name: "Eve" })).answer).toMatchObject({ type: "error", payload: { status: 403 } });
    expect(humans(t)).toEqual([]);
    // On the table's own network the 4 digits still work, and so does the QR code's key (a phone handed over there).
    const local = await t.joinDeck("Ann");
    const handed = await Deck.connect(t.base, { joinToken: l.key, name: "Ben" });
    cleanup.push(() => handed.close());
    expect(humans(t).map((p) => [p.name, p.location])).toEqual([["Ann", "local"], ["Ben", "local"]]);
    expect(local.playerId).not.toBe(handed.playerId);
  });

  it("drops a phone that shows neither the key nor a session, and keeps one that did", async () => {
    const t = await pairedHost();
    const l = await link(t);
    const good = await Phone.open(l.ref);
    expect((await good.request("GET", `/j/${l.key}/seat`)).status).toBe(200);
    t.host.gateway.proveMs = 600;
    const idle = await Phone.open(l.ref);
    expect(t.host.gateway.count).toBe(2);
    expect((await idle.request("GET", "/deck/")).status).toBe(200); // files alone prove nothing
    await until(() => t.host.gateway.count === 1);
    await sleep(700);
    expect(t.host.gateway.count).toBe(1);
    expect((await good.request("GET", "/deck/")).status).toBe(200);
  });

  it("counts such a player as one at the table: the game starts with them, and they come back to their seat", async () => {
    const t = await pairedHost({ graceMs: 60_000 });
    const l = await link(t);
    const phone = await Phone.open(l.ref);
    const deck = await phone.socket({ joinToken: l.key, name: "Ann" });
    const { playerId, sessionToken } = deck.answer.payload;
    // A phone on the table's network at the same table: both kinds in one game.
    const dan = await t.joinDeck("Dan");
    await t.ok("POST", "/ai");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 30 } });
    // The game needs a player at the table (D-004): Ann would be enough.
    expect(t.host.table.protectedPlayer()).toBeNull(); // two people at the table
    await deck.send("lobby", "ready", { ready: true });
    await dan.send("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    expect(t.host.table.phase).toBe("active");
    await until(() => deck.s.msgs.find((m) => m.ch === "game" && m.type === "view"));
    // The phone goes (locked, the tunnel dropped): away, as any phone at the table; the seat waits (D-119).
    phone.pc.close();
    await until(() => !t.host.table.player(playerId)!.connected, 30_000);
    expect(t.host.table.player(playerId)!.seat).not.toBeNull();
    // Back through the service with its session there and its seat's session at the table.
    const again = await Phone.open(l.ref, phone.session);
    expect(again.session).toBe(phone.session);
    const back = await again.socket({ sessionToken });
    expect(back.answer).toMatchObject({ type: "welcome", payload: { playerId } });
    expect(t.host.table.player(playerId)).toMatchObject({ connected: true, location: "local" });
    await until(() => back.s.msgs.find((m) => m.ch === "game" && m.type === "view"));
    // Her move counts, and the round ends with both picks: the statistics have a move of hers.
    expect((await back.send("game", "intent", { name: "guess", payload: "heads" })).type).toBe("ack");
    await dan.intent("guess", "tails");
    await until(() => t.host.table.phase === "finished", 20_000);
    // After "New code" she is still in, and comes back once more with the old reference's session.
    await t.ok("POST", "/join/new");
    again.pc.close();
    const third = await until(() => Phone.open(l.ref, phone.session).catch(() => null), 10_000);
    expect((await third.socket({ sessionToken })).answer.type).toBe("welcome");
  });

  it("is refused while the table is played from its board, as a phone at the table is", async () => {
    const t = await pairedHost({ boardDeck: true });
    const l = await link(t);
    const phone = await Phone.open(l.ref);
    expect((await phone.request("GET", `/j/${l.key}/seat`)).body).toMatchObject({ free: false, boardDeck: true });
    const s = await phone.socket({ joinToken: l.key, name: "Ann" });
    expect(s.answer).toMatchObject({ type: "error", payload: { status: 403, code: "board-deck" } });
    expect(humans(t)).toEqual([]);
    // And the other way round (D-397): with such a phone at the table, Play from the board can't be switched on.
    const u = await pairedHost();
    const m = await link(u);
    const p2 = await Phone.open(m.ref);
    expect((await p2.socket({ joinToken: m.key, name: "Bea" })).answer.type).toBe("welcome");
    expect((await u.api("POST", "/developer", { boardDeck: true })).status).toBe(409);
    expect(u.host.table.boardDeck).toBe(false);
  });

  it("can be switched off for a table (JOIN_ANYWHERE=0): the QR code stays the table's own address", async () => {
    const t = await pairedHost({ joinAnywhere: false });
    await sleep(300); // some heartbeats
    const st = t.host.table.state();
    expect(st.cloud.status).toBe("online");
    expect(st.joinAnywhere).toBeNull();
    expect(t.host.table.qrLink()).toBe(st.joinUrl);
    expect(t.host.table.joinRef).toBeNull();
    // Whatever the service were to send, the table takes no phone that way.
    await expect(t.host.gateway.answer("s1", "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n", [], undefined, "invite")).rejects.toThrow();
    expect(t.host.table.serviceCodeOk((t.host.table as any).anywhere.key)).toBe(false);
  });

  it("a service on plain http takes no QR codes: phones can't run its page there", async () => {
    const plain = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "http://localhost:8081", iceServers: [] });
    cleanup.push(() => plain.close());
    const url = `http://127.0.0.1:${plain.port}`;
    const t = await testHost({ cloudUrl: url, cloudPollMs: 30, cloudHeartbeatMs: 50 });
    cleanup.push(() => t.close());
    await pairTable(t, url, ADMIN);
    await sleep(300);
    expect(t.host.table.state()).toMatchObject({ joinAnywhere: null, cloud: { status: "online" } });
    expect(t.host.table.qrLink()).toBe(t.host.table.state().joinUrl);
  });

  it("the table decides, not the service: a join connection without the key gets a deck page and nothing more", async () => {
    const t = await pairedHost();
    const l = await link(t);
    // As the data channel hands a request to the table, with what the service says about the connection.
    const ask = (path: string, method = "GET", body?: unknown) =>
      new Promise<{ status: number; body: any }>((resolve, reject) => {
        const res = fakeResponse((status, _type, data) => resolve({ status, body: (() => { try { return JSON.parse(data.toString()); } catch { return data.toString(); } })() }));
        t.host.gateway.handler(fakeRequest(method, path, body === undefined ? undefined : JSON.stringify(body), { session: "made-up", join: true }), res).catch(reject);
      });
    for (const p of ["/api/v1/state", "/board/", "/join-requests/check", "/qr.svg", "/board/screen?key=test-key"]) expect((await ask(p)).status, p).toBe(404);
    expect((await ask("/join-requests", "POST", { name: "Mallory" })).status).toBe(404);
    expect((await ask(`/j/${t.host.table.currentJoin().token}/seat`)).status).toBe(403);
    expect((await ask(`/j/${l.key}/seat`)).status).toBe(200);
    expect(t.host.table.state().joinRequest).toBeNull();
    expect(humans(t)).toEqual([]);
  });

  it("limits how often one address may ask the service, as for invites", async () => {
    const t = await pairedHost();
    const l = await link(t);
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) codes.push((await fetch(`${base}/t/${l.ref}`)).status);
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(20);
    expect(codes.at(-1)).toBe(429);
    await expect(Phone.open(l.ref)).rejects.toThrow(/429/);
  });
});

describe("the heartbeat to the service (D-405)", { timeout: 30_000 }, () => {
  /** Fail the table's next `n` heartbeats, as a network that swallows them would. */
  function missBeats() {
    const real = globalThis.fetch;
    const m = { left: 0, missed: 0 };
    vi.spyOn(globalThis, "fetch").mockImplementation((input: any, init?: any) => {
      if (String(input).endsWith("/api/tables/heartbeat") && m.left > 0) {
        m.left--;
        m.missed++;
        return Promise.reject(new TypeError("fetch failed"));
      }
      return real(input, init);
    });
    return m;
  }

  it("one missed beat changes nothing; two in a row are a lost connection, and the first good one brings it back", async () => {
    const t = await pairedHost();
    await link(t);
    const seen: string[] = [];
    t.host.table.on("state", (s) => seen.at(-1) !== s.cloud.status && seen.push(s.cloud.status));
    const m = missBeats();
    m.left = 1;
    await until(() => m.missed === 1);
    await sleep(250); // several good beats follow
    expect(seen).toEqual([]);
    expect(t.host.table.cloud.status).toBe("online");
    m.left = 2;
    await until(() => t.host.table.cloud.status === "offline");
    expect(m.missed).toBe(3);
    // The QR code stays the service's while the connection is lost: the board warns beside it.
    expect(t.host.table.state().joinAnywhere?.url).toContain("/t/");
    await until(() => t.host.table.cloud.status === "online");
    expect(seen).toEqual(["offline", "online"]);
  });

  it("pauses a running game only at the second missed beat (D-015)", async () => {
    const t = await pairedHost();
    const ann = await t.joinDeck("Ann");
    await t.ok("POST", "/ai");
    await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 30 } });
    await ann.send("lobby", "ready", { ready: true });
    await t.ok("POST", "/game/start");
    const m = missBeats();
    m.left = 1;
    await until(() => m.missed === 1);
    await sleep(200);
    expect(t.host.table.phase).toBe("active");
    m.left = 2;
    await until(() => t.host.table.phase === "paused");
    expect(t.host.table.pause?.reason).toBe("cloud");
    await until(() => t.host.table.phase === "active");
  });
});
