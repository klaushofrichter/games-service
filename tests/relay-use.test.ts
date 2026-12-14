// How much the relay is used (D-407): tables count their remote connections (direct or relayed, time, bytes) and
// report them with their heartbeats; the service adds them up by month and shows them on the console. Here: the
// classification from a connection's statistics, the counting (months, restarts, bad reports, older tables), the
// admin endpoint with the relay's state, and a real connection from a paired table to the count.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { RTCPeerConnection } from "werift";
import { startCloud } from "../apps/cloud/src/server.ts";
import { MAX_NEW_PER_MINUTE, MAX_REPORT, monthsBack, parseConn, RECENT_CONNECTIONS, relayFreeGbFromEnv, RelayUse, type RelayStore } from "../apps/cloud/src/relay-use.ts";
import { iceProvider } from "../apps/cloud/src/turn.ts";
import { pathOf } from "../apps/table-host/src/remote.ts";
import { pairTable, testHost, until } from "./helpers.ts";

const ADMIN = "admin-token-for-tests-123";
const MB = 1e6;
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const f of cleanup.splice(0).reverse()) await f();
});

/** A store in memory, as the service's: what was written last, and how often. */
function memoryStore() {
  const records = new Map<string, string>();
  let writes = 0;
  const store: RelayStore = {
    load: () => [...records].map(([key, v]) => ({ key, value: JSON.parse(v) })),
    save: (puts, deletes) => {
      writes++;
      for (const p of puts) records.set(p.key, JSON.stringify(p.value));
      for (const k of deletes) records.delete(k);
    },
  };
  return { store, records, writes: () => writes };
}
const conn = (id: number, o: Record<string, number> = {}) => ({ id, kind: 0, ms: 0, relayMs: 0, direct: 0, relayed: 0, relay: 0, ...o });
const names = new Map([["t1", "Den"], ["t2", "Hall"]]);

describe("a connection's path, from its statistics", () => {
  const cand = (id: string, type: string, candidateType: string) => ({ id, type, candidateType });
  const pair = (id: string, local: string, remote: string, o: Record<string, unknown> = {}) => ({ id, type: "candidate-pair", localCandidateId: local, remoteCandidateId: remote, state: "succeeded", nominated: false, bytesSent: 0, bytesReceived: 0, ...o });

  it("is direct when neither end of the pair in use is a relay", () => {
    const stats = [cand("l1", "local-candidate", "host"), cand("r1", "remote-candidate", "srflx"), pair("p1", "l1", "r1", { nominated: true, bytesSent: 700, bytesReceived: 300 }), { id: "t", type: "transport", selectedCandidatePairId: "p1" }];
    expect(pathOf(stats)).toEqual({ selected: "direct", direct: 1000, relayed: 0 });
  });

  it("is relayed when the table's own candidate is a relay's, and when the far end's is", () => {
    const own = [cand("l1", "local-candidate", "relay"), cand("r1", "remote-candidate", "host"), pair("p1", "l1", "r1", { bytesSent: 10, bytesReceived: 5 }), { id: "t", type: "transport", selectedCandidatePairId: "p1" }];
    expect(pathOf(own)).toEqual({ selected: "relay", direct: 0, relayed: 15 });
    const far = [cand("l1", "local-candidate", "srflx"), cand("r1", "remote-candidate", "relay"), pair("p1", "l1", "r1", { bytesSent: 10, bytesReceived: 5 }), { id: "t", type: "transport", selectedCandidatePairId: "p1" }];
    expect(pathOf(far)).toEqual({ selected: "relay", direct: 0, relayed: 15 });
  });

  it("counts each pair's bytes for its own kind of path when the connection moved from one to the other", () => {
    const stats = [
      cand("l1", "local-candidate", "host"), cand("l2", "local-candidate", "relay"), cand("r1", "remote-candidate", "host"),
      pair("p1", "l1", "r1", { bytesSent: 400, bytesReceived: 100 }),
      pair("p2", "l2", "r1", { nominated: true, bytesSent: 30, bytesReceived: 20 }),
      { id: "t", type: "transport", selectedCandidatePairId: "p2" },
    ];
    expect(pathOf(stats)).toEqual({ selected: "relay", direct: 500, relayed: 50 });
  });

  it("takes the nominated pair without a transport's choice, and none before a pair is in use", () => {
    const stats = [cand("l1", "local-candidate", "relay"), cand("r1", "remote-candidate", "host"), pair("p1", "l1", "r1", { nominated: true })];
    expect(pathOf(stats).selected).toBe("relay");
    expect(pathOf([cand("l1", "local-candidate", "host"), cand("r1", "remote-candidate", "host"), pair("p1", "l1", "r1", { state: "in-progress" })])).toEqual({ selected: null, direct: 0, relayed: 0 });
    expect(pathOf([])).toEqual({ selected: null, direct: 0, relayed: 0 });
  });
});

describe("counting what tables report", () => {
  it("adds up connections, time and bytes by month, per table and over all tables, counting only what is new", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const { store } = memoryStore();
    const u = new RelayUse(store, () => now);
    expect(u.report("t1", { conns: [conn(1, { ms: 10_000, direct: 2 * MB }), conn(2, { kind: 2, ms: 10_000, relayMs: 8_000, relayed: 3 * MB, relay: 1 })] })).toEqual({ done: [] });
    now += 15_000;
    // The same connections 15 s later: only the difference counts. A report sent twice counts once.
    const second = { conns: [conn(1, { ms: 25_000, direct: 5 * MB }), conn(2, { kind: 2, ms: 25_000, relayMs: 23_000, direct: 1 * MB, relayed: 7 * MB, relay: 1 })] };
    u.report("t1", second);
    u.report("t1", second);
    u.report("t2", { conns: [conn(1, { kind: 1, ms: 60_000, relayMs: 60_000, relayed: 50 * MB, relay: 1 })] }); // another table's ids are its own
    const v = u.view(names);
    expect(v.month).toBe("2026-12");
    expect(v.months).toEqual([{ month: "2026-12", connections: 3, relayed: 2, ms: 110_000, relayMs: 83_000, bytesDirect: 6 * MB, bytesRelayed: 57 * MB, brokered: 0 }]);
    const t1 = v.tables.find((t) => t.tableId === "t1")!;
    expect(t1).toMatchObject({ name: "Den", reporting: true, open: 2, months: [{ month: "2026-12", connections: 2, relayed: 1, ms: 50_000, relayMs: 23_000, bytesDirect: 6 * MB, bytesRelayed: 7 * MB }] });
    // The latest connections, the one that began last first: with their kind as a word, and of the table its id and name.
    expect(v.recent.map((r) => [r.tableName, r.kind, r.relayed, r.endedAt])).toEqual([["Den", "player", false, null], ["Den", "phone", true, null], ["Hall", "watcher", true, null]]);
  });

  it("counts a connection as relayed once, in the month it first used the relay, also when it was direct before", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    u.report("t1", { conns: [conn(1, { ms: 5_000, direct: MB })] });
    now += 15_000;
    u.report("t1", { conns: [conn(1, { ms: 20_000, relayMs: 9_000, direct: MB, relayed: 2 * MB, relay: 1 })] });
    now += 15_000;
    u.report("t1", { conns: [conn(1, { ms: 35_000, relayMs: 24_000, direct: MB, relayed: 4 * MB, relay: 1 })] });
    expect(u.view(names).months[0]).toMatchObject({ connections: 1, relayed: 1, ms: 35_000, relayMs: 24_000, bytesDirect: MB, bytesRelayed: 4 * MB });
  });

  it("puts each part of a connection that runs over the end of a month into the month it was reported in", () => {
    let now = Date.UTC(2026, 11, 31, 23, 59, 50);
    const u = new RelayUse(memoryStore().store, () => now);
    u.report("t1", { conns: [conn(1, { ms: 30_000, relayMs: 30_000, relayed: 10 * MB, relay: 1 })] });
    now = Date.UTC(2027, 0, 1, 0, 0, 5);
    expect(u.report("t1", { conns: [conn(1, { ms: 45_000, relayMs: 45_000, relayed: 16 * MB, relay: 1, ended: 1_000 })] })).toEqual({ done: [1] });
    const v = u.view(names);
    expect(v.month).toBe("2027-01");
    expect(v.months).toEqual([
      { month: "2027-01", connections: 0, relayed: 0, ms: 15_000, relayMs: 15_000, bytesDirect: 0, bytesRelayed: 6 * MB, brokered: 0 },
      { month: "2026-12", connections: 1, relayed: 1, ms: 30_000, relayMs: 30_000, bytesDirect: 0, bytesRelayed: 10 * MB, brokered: 0 },
    ]);
    expect(v.recent).toEqual([expect.objectContaining({ tableId: "t1", kind: "player", relayed: true, ms: 45_000, bytesRelayed: 16 * MB, endedAt: now - 1_000, startedAt: Date.UTC(2026, 11, 31, 23, 59, 20) })]);
  });

  it("keeps the current month and the twelve before it, and shows the current one also when it is empty", () => {
    let now = Date.UTC(2026, 0, 15);
    const { store, records } = memoryStore();
    const u = new RelayUse(store, () => now);
    for (let i = 0; i < 15; i++) {
      now = Date.UTC(2026, i, 15);
      u.report("t1", { conns: [conn(100 + i, { ms: 1_000, ended: 0 })] });
    }
    now = Date.UTC(2027, 3, 2); // April 2027: nothing yet this month
    u.flush();
    const v = u.view(names);
    expect(v.months.map((m) => m.month)).toEqual(["2027-04", "2027-03", "2027-02", "2027-01", "2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2026-04"]);
    expect(v.months[0]!.connections).toBe(0);
    expect(Object.keys(JSON.parse(records.get("service")!).months).sort()[0]).toBe("2026-04");
    expect(Object.keys(JSON.parse(records.get("t:t1")!).months).sort()[0]).toBe("2026-04");
    expect(monthsBack(Date.UTC(2027, 0, 31, 23)).slice(0, 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("counts an ended connection once: acknowledged, and acknowledged again without counting when it is sent again", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    u.report("t1", { conns: [conn(7, { ms: 10_000, relayMs: 10_000, relayed: MB, relay: 1 })] });
    now += 15_000;
    const last = { conns: [conn(7, { ms: 20_000, relayMs: 20_000, relayed: 2 * MB, relay: 1, ended: 5_000 })] };
    expect(u.report("t1", last)).toEqual({ done: [7] });
    expect(u.report("t1", last)).toEqual({ done: [7] }); // the answer was lost: the table sends it again
    // One that began and ended between two heartbeats is counted whole.
    expect(u.report("t1", { conns: [conn(8, { ms: 3_000, direct: 500, ended: 2_000 })] })).toEqual({ done: [8] });
    // An id that ended does not come back as an open connection.
    u.report("t1", { conns: [conn(7, { ms: 90_000, relayMs: 90_000, relayed: 9 * MB, relay: 1 })] });
    expect(u.view(names).months[0]).toMatchObject({ connections: 2, relayed: 1, ms: 23_000, relayMs: 20_000, bytesDirect: 500, bytesRelayed: 2 * MB });
    expect(u.view(names).recent.map((r) => r.endedAt)).toEqual([now - 2_000, now - 5_000]);
  });

  it("does not count twice when the table restarts: its old connections end where they were last reported", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    u.report("t1", { conns: [conn(11, { ms: 600_000, relayMs: 600_000, relayed: 40 * MB, relay: 1 }), conn(12, { kind: 2, ms: 600_000, direct: MB })] });
    const before = now;
    now += 60_000;
    // The table restarted: its connections are gone, and the browsers that come back are new connections with new
    // ids, counted from zero. Nothing of the old ones is counted again.
    u.report("t1", { conns: [conn(21, { ms: 5_000, relayMs: 5_000, relayed: MB, relay: 1 })] });
    const v = u.view(names);
    expect(v.months[0]).toMatchObject({ connections: 3, relayed: 2, ms: 1_205_000, relayMs: 605_000, bytesDirect: MB, bytesRelayed: 41 * MB });
    expect(v.tables[0]!.open).toBe(1);
    expect(v.recent.filter((r) => r.endedAt !== null).map((r) => r.endedAt)).toEqual([before, before]);
    // A table that restarts and has no connection at all reports an empty list: the same.
    now += 15_000;
    u.report("t1", { conns: [] });
    expect(u.view(names).tables[0]!.open).toBe(0);
    expect(u.view(names).months[0]).toMatchObject({ connections: 3, bytesRelayed: 41 * MB });
  });

  it("does not count twice when the service restarts: it goes on from what it had counted of each open connection", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const { store, writes } = memoryStore();
    const u = new RelayUse(store, () => now);
    u.report("t1", { conns: [conn(1, { ms: 10_000, relayMs: 10_000, relayed: 5 * MB, relay: 1 })] }); // a new connection: written at once
    expect(writes()).toBe(1);
    now += 15_000;
    u.report("t1", { conns: [conn(1, { ms: 25_000, relayMs: 25_000, relayed: 9 * MB, relay: 1 })] }); // only bytes: with the next write
    expect(writes()).toBe(1);
    // The service stops without that write (a crash): the store has the first report's counts and what they count from.
    now += 15_000;
    const again = new RelayUse(store, () => now);
    again.report("t1", { conns: [conn(1, { ms: 40_000, relayMs: 40_000, relayed: 12 * MB, relay: 1 })] });
    expect(again.view(names).months[0]).toMatchObject({ connections: 1, relayed: 1, ms: 40_000, relayMs: 40_000, bytesRelayed: 12 * MB });
    // A clean stop writes first (the service does it before each snapshot and at shutdown): the same.
    again.flush();
    const third = new RelayUse(store, () => now);
    third.report("t1", { conns: [conn(1, { ms: 40_000, relayMs: 40_000, relayed: 12 * MB, relay: 1 })] });
    expect(third.view(names).months[0]).toMatchObject({ connections: 1, relayed: 1, ms: 40_000, bytesRelayed: 12 * MB });
    expect(third.view(names).tables[0]).toMatchObject({ reporting: true, open: 1 });
  });

  it("never lets a counter go back, and time never runs faster than the service's clock", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    u.report("t1", { conns: [conn(1, { ms: 10_000, relayMs: 10_000, direct: 8 * MB, relayed: 5 * MB, relay: 1 })] });
    now += 15_000;
    u.report("t1", { conns: [conn(1, { ms: 4_000, relayMs: 2_000, direct: MB, relayed: MB, relay: 1 })] }); // lower: nothing is taken back
    expect(u.view(names).months[0]).toMatchObject({ ms: 10_000, relayMs: 10_000, bytesDirect: 8 * MB, bytesRelayed: 5 * MB });
    // An hour's worth claimed 15 s later: only what the service's clock allows (with two minutes of slack).
    now += 15_000;
    u.report("t1", { conns: [conn(1, { ms: 3_600_000, relayMs: 3_600_000, direct: 8 * MB, relayed: 5 * MB, relay: 1 })] });
    expect(u.view(names).months[0]).toMatchObject({ ms: 160_000, relayMs: 160_000 });
  });

  it("refuses records that are not numbers in their range, and counts the good ones beside them", () => {
    expect(parseConn(conn(1, { ms: 1000, relayMs: 500, direct: 10, relayed: 20, relay: 1, ended: 0 }))).toEqual({ id: 1, kind: 0, ms: 1000, relayMs: 500, direct: 10, relayed: 20, relay: true, ended: 0 });
    const bad: unknown[] = [
      null, "text", 7, [conn(1)],
      conn(0), conn(-1), conn(1.5), conn(2 ** 53), { ...conn(1), id: "1" }, { ...conn(1), id: "<img src=x>" },
      conn(1, { kind: 3 }), conn(1, { kind: -1 }), { ...conn(1), kind: "phone" },
      conn(1, { ms: -1 }), conn(1, { ms: 41 * 86400_000 }), conn(1, { ms: Infinity }), conn(1, { ms: NaN }), { ...conn(1), ms: "10" },
      conn(1, { ms: 1000, relayMs: 1001, relay: 1 }), // more relayed time than time
      conn(1, { ms: 1000, relayed: 5 }), conn(1, { ms: 1000, relayMs: 5 }), // relayed bytes or time on a connection that never used the relay
      conn(1, { relay: 2 }), { ...conn(1), relay: true },
      conn(1, { direct: -5 }), conn(1, { direct: 1e14 }), conn(1, { relayed: 1.5, relay: 1 }),
      conn(1, { ms: 1000, direct: 20e9 }), // more than any connection carries in that time
      conn(1, { ended: -1 }), { ...conn(1), ended: null },
    ];
    for (const b of bad) expect(parseConn(b), JSON.stringify(b)).toBeNull();

    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    // A bad record among good ones; an ended bad one is acknowledged so the table stops sending it; a second record
    // with the same id is ignored.
    const r = u.report("t1", { conns: [conn(1, { ms: 1000, direct: 100 }), conn(2, { kind: 9 }), { ...conn(3, { ms: -4 }), ended: 10 }, conn(1, { ms: 99_000, direct: 9 * MB }), "junk"] });
    expect(r).toEqual({ done: [3] });
    expect(u.view(names).months[0]).toMatchObject({ connections: 1, ms: 1000, bytesDirect: 100 });
    // Not a report at all: nothing changes, and no open connection ends for it.
    for (const body of [null, 5, "x", {}, { conns: "all" }, { conns: Array.from({ length: MAX_REPORT + 1 }, (_, i) => conn(100 + i)) }]) expect(u.report("t1", body)).toEqual({ done: [] });
    expect(u.view(names).tables[0]).toMatchObject({ open: 1 });
    expect(u.view(names).months[0]).toMatchObject({ connections: 1 });
  });

  it("takes no more new connections from a table in a minute than a table can have, and the rest with later reports", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const u = new RelayUse(memoryStore().store, () => now);
    const ended = (from: number, n: number) => ({ conns: Array.from({ length: n }, (_, i) => conn(from + i, { ms: 1000, ended: 0 })) });
    expect(u.report("t1", ended(1, 50)).done).toHaveLength(50);
    expect(u.report("t1", ended(51, 50)).done).toHaveLength(MAX_NEW_PER_MINUTE - 50); // the others are not acknowledged
    expect(u.view(names).months[0]!.connections).toBe(MAX_NEW_PER_MINUTE);
    expect(u.report("t2", ended(1, 5)).done).toHaveLength(5); // per table
    now += 61_000;
    expect(u.report("t1", ended(61, 40)).done).toHaveLength(40); // sent again a minute later
    expect(u.view(names).months[0]!.connections).toBe(105);
    expect(u.view(names).recent).toHaveLength(RECENT_CONNECTIONS); // the list stays short
  });

  it("says of a table that reports nothing that there is no data from its version, and still counts what the service passed on", () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const { store } = memoryStore();
    const u = new RelayUse(store, () => now);
    expect(u.view(names).tables.map((t) => [t.tableId, t.reporting])).toEqual([["t1", null], ["t2", null]]); // not heard of yet
    u.silent("t1"); // a heartbeat without a report: an older table
    u.brokered("t1");
    u.brokered("t1");
    u.report("t2", { conns: [] });
    const v = u.view(names);
    expect(v.tables.find((t) => t.tableId === "t1")).toMatchObject({ reporting: false, reportedAt: null, months: [expect.objectContaining({ connections: 0, brokered: 2 })] });
    expect(v.tables.find((t) => t.tableId === "t2")).toMatchObject({ reporting: true, reportedAt: now });
    expect(v.months[0]).toMatchObject({ connections: 0, brokered: 2 });
    // After a restart of the service, before the tables' next heartbeats: what they did before stands.
    u.flush();
    const again = new RelayUse(store, () => now).view(names);
    expect(again.tables.map((t) => [t.tableId, t.reporting])).toEqual([["t1", null], ["t2", true]]);
  });

  it("removes a table's counts with the table and keeps them in the service's totals", () => {
    const now = Date.UTC(2026, 11, 14, 12);
    const { store, records } = memoryStore();
    const u = new RelayUse(store, () => now);
    u.report("t1", { conns: [conn(1, { ms: 1000, relayMs: 1000, relayed: MB, relay: 1, ended: 0 }), conn(2, { ms: 1000 })] });
    u.report("t2", { conns: [conn(1, { ms: 1000, ended: 0 })] });
    u.removeTable("t1");
    expect([...records.keys()].sort()).toEqual(["service", "t:t2"]);
    const v = u.view(new Map([["t2", "Hall"]]));
    expect(v.tables.map((t) => t.tableId)).toEqual(["t2"]);
    expect(v.months[0]).toMatchObject({ connections: 3, relayed: 1, bytesRelayed: MB });
    expect(v.recent.map((r) => r.tableId)).toEqual(["t2"]); // its connections leave the list too
    // Nothing a table told is stored but numbers: no names, no addresses.
    for (const [, text] of records) expect(text).toMatch(/^[\w":,{}\[\].-]*$/);
  });
});

describe("the relay's state", () => {
  const TURN = { iceServers: [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }] };
  const answer = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("says what is set up: nothing, a TURN server from ICE_SERVERS, or Cloudflare's", () => {
    expect(iceProvider([{ urls: "stun:stun.l.google.com:19302" }], null).state()).toEqual({ kind: "none", state: "fixed", okAt: null, failedAt: null, error: null, until: null });
    expect(iceProvider([{ urls: "turn:turn.example:3478", username: "u", credential: "p" }], null).state().kind).toBe("ice-servers");
    expect(iceProvider([], { keyId: "k", apiToken: "t", fetch: answer(201, TURN) }, () => {}).state()).toMatchObject({ kind: "cloudflare", state: "unknown" });
  });

  it("follows Cloudflare's answers: ready, failing with the reason, the current credentials kept, ready again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 14, 12));
    let next = answer(401);
    const ice = iceProvider([], { keyId: "k", apiToken: "secret-token", fetch: ((...a: Parameters<typeof fetch>) => next(...a)) as typeof fetch }, () => {});
    await ice();
    expect(ice.state()).toEqual({ kind: "cloudflare", state: "failing", okAt: null, failedAt: Date.now(), error: "HTTP 401", until: null });
    vi.setSystemTime(Date.now() + 61_000);
    next = answer(201, TURN);
    await ice();
    const okAt = Date.now();
    expect(ice.state()).toEqual({ kind: "cloudflare", state: "ready", okAt, failedAt: okAt - 61_000, error: null, until: okAt + 86400_000 });
    // Half a day later the renewal fails: the credentials still hold for the other half.
    vi.setSystemTime(okAt + 13 * 3600_000);
    next = answer(500);
    await ice();
    expect(ice.state()).toMatchObject({ state: "keeping", error: "HTTP 500", until: okAt + 86400_000 });
    // They run out with Cloudflare still failing: STUN only.
    vi.setSystemTime(okAt + 25 * 3600_000);
    await ice();
    expect(ice.state()).toMatchObject({ state: "failing", error: "HTTP 500", until: null });
    expect(JSON.stringify(ice.state())).not.toContain("secret-token");
  });
});

describe("the service", () => {
  const start = async (o: Partial<Parameters<typeof startCloud>[0]> = {}) => {
    const cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology", githubApiUrl: "http://127.0.0.1:9", gameRepoRefreshMs: 0, housekeepingMs: 0, ...o });
    cleanup.push(() => cloud.close());
    return { cloud, base: `http://127.0.0.1:${cloud.port}` };
  };
  const post = async (base: string, path: string, body: unknown, token?: string) => {
    const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const use = async (base: string) => (await (await fetch(`${base}/admin/api/relay-use`, { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as any;
  /** A table paired by hand, so that the test writes its heartbeats itself; returns its token. */
  const paired = async (base: string, tableId: string, name: string) => {
    const code = (await post(base, "/api/tables/hello", { tableId, name })).body.pairingCode;
    expect((await post(base, `/admin/api/tables/pair/${code}`, {}, ADMIN)).status).toBe(200);
    return (await post(base, "/api/tables/hello", { tableId, name })).body.tableToken as string;
  };

  it("shows the relay use to admins only", async () => {
    const { base } = await start();
    expect((await fetch(`${base}/admin/api/relay-use`)).status).toBe(401);
    expect((await fetch(`${base}/admin/api/relay-use`, { headers: { authorization: "Bearer wrong-token-000000" } })).status).toBe(401);
    const token = await paired(base, "t_relay_use_0001", "Den");
    expect((await fetch(`${base}/admin/api/relay-use`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(401); // a table is no admin
    const r = await fetch(`${base}/admin/api/relay-use`, { headers: { authorization: `Bearer ${ADMIN}` } });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    // And a report needs the table's token, like every heartbeat.
    expect((await post(base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { ms: 1000 })] } })).status).toBe(401);
    expect((await use(base)).months[0].connections).toBe(0);
  });

  it("counts what a table's heartbeats report and acknowledges the ended connections; an older table's say nothing", async () => {
    let now = Date.UTC(2026, 11, 14, 12);
    const { base } = await start({ now: () => now, relayFreeGb: 250 });
    const den = await paired(base, "t_relay_use_0001", "Den");
    const old = await paired(base, "t_relay_use_0002", "Attic");
    expect((await post(base, "/api/tables/heartbeat", { metrics: { gamesPlayed: 3 } }, old)).body.relay).toBeUndefined(); // as before
    const a = await post(base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { kind: 2, ms: 20_000, relayMs: 20_000, direct: 1000, relayed: 30 * MB, relay: 1 }), conn(2, { ms: 20_000, direct: 2 * MB })] } }, den);
    expect(a.body.relay).toEqual({ done: [] });
    now += 15_000;
    const b = await post(base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { kind: 2, ms: 35_000, relayMs: 35_000, direct: 1000, relayed: 45 * MB, relay: 1 }), conn(2, { ms: 30_000, direct: 3 * MB, ended: 5_000 }), conn(3, { kind: 9 })] } }, den);
    expect(b.body.relay).toEqual({ done: [2] });
    const v = await use(base);
    expect(v).toMatchObject({ freeGb: 250, month: "2026-12", relay: { kind: "none", state: "fixed" } });
    expect(v.months).toEqual([{ month: "2026-12", connections: 2, relayed: 1, ms: 65_000, relayMs: 35_000, bytesDirect: 3 * MB + 1000, bytesRelayed: 45 * MB, brokered: 0 }]);
    expect(v.tables.map((t: any) => [t.name, t.reporting, t.open, t.months[0].connections])).toEqual([["Den", true, 1, 2], ["Attic", false, 0, 0]]);
    expect(v.recent.map((r: any) => [r.tableName, r.kind, r.relayed, r.endedAt === null])).toEqual([["Den", "phone", true, true], ["Den", "player", false, false]]);
    // Nothing but numbers reaches the console from a table: text in a report is refused, the heartbeat itself is fine.
    const c = await post(base, "/api/tables/heartbeat", { relay: { conns: [{ ...conn(4), kind: "<script>alert(1)</script>" }], note: "<b>hi</b>" } }, den);
    expect(c.status).toBe(200);
    expect(JSON.stringify(await use(base))).not.toMatch(/script|<b>/);
    // A table deleted from the console takes its counts along; the service's totals keep them.
    await post(base, "/admin/api/tables/t_relay_use_0001/revoke", {}, ADMIN);
    expect((await fetch(`${base}/admin/api/tables/t_relay_use_0001`, { method: "DELETE", headers: { authorization: `Bearer ${ADMIN}` } })).status).toBe(200);
    const after = await use(base);
    expect(after.tables.map((t: any) => t.name)).toEqual(["Attic"]);
    expect(after.months[0]).toMatchObject({ connections: 2, bytesRelayed: 45 * MB });
    expect(after.recent).toEqual([]);
  });

  it("keeps the counts across a restart of the service, without counting an open connection twice", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "gt-relay-"));
    cleanup.push(() => rm(dataDir, { recursive: true, force: true }));
    let now = Date.UTC(2026, 11, 14, 12);
    const first = await start({ dataDir, now: () => now, relayFlushMs: 0 });
    const token = await paired(first.base, "t_relay_use_0001", "Den");
    await post(first.base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { ms: 20_000, relayMs: 20_000, relayed: 30 * MB, relay: 1 })] } }, token);
    now += 15_000;
    await post(first.base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { ms: 35_000, relayMs: 35_000, relayed: 45 * MB, relay: 1 })] } }, token);
    await first.cloud.close();
    cleanup.pop();
    now += 15_000;
    const second = await start({ dataDir, now: () => now, relayFlushMs: 0 });
    expect((await use(second.base)).months[0]).toMatchObject({ connections: 1, relayed: 1, ms: 35_000, bytesRelayed: 45 * MB });
    const r = await post(second.base, "/api/tables/heartbeat", { relay: { conns: [conn(1, { ms: 50_000, relayMs: 50_000, relayed: 60 * MB, relay: 1, ended: 0 })] } }, token);
    expect(r.body.relay).toEqual({ done: [1] });
    expect((await use(second.base)).months[0]).toMatchObject({ connections: 1, relayed: 1, ms: 50_000, relayMs: 50_000, bytesRelayed: 60 * MB });
  });

  it("shows whether Cloudflare's relay works right now, with the reason when it doesn't, and never the key", async () => {
    const calls: string[] = [];
    let status = 401;
    const fake = (async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ iceServers: [{ urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" }] }), { status });
    }) as unknown as typeof fetch;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    cleanup.push(() => (warn.mockRestore(), log.mockRestore()));
    const { base } = await start({ cloudflareTurn: { keyId: "key-id-1", apiToken: "cf-secret-token", fetch: fake } });
    const failing = await until(async () => ((await use(base)).relay.state === "failing" ? await use(base) : null));
    expect(failing.relay).toMatchObject({ kind: "cloudflare", state: "failing", error: "HTTP 401", until: null });
    expect(JSON.stringify(failing)).not.toMatch(/cf-secret-token|key-id-1/);
    expect(calls).toHaveLength(1); // asking for the state again within the minute asks Cloudflare no more
  });

  it("takes the allowance from RELAY_FREE_GB, 1000 GB when unset, and refuses to start with a wrong one", () => {
    expect(relayFreeGbFromEnv({})).toBe(1000);
    expect(relayFreeGbFromEnv({ RELAY_FREE_GB: "" })).toBe(1000);
    expect(relayFreeGbFromEnv({ RELAY_FREE_GB: "250" })).toBe(250);
    expect(relayFreeGbFromEnv({ RELAY_FREE_GB: "0.5" })).toBe(0.5);
    for (const v of ["0", "-1", "lots", "Infinity"]) expect(() => relayFreeGbFromEnv({ RELAY_FREE_GB: v }), v).toThrow(/RELAY_FREE_GB/);
  });

  it("counts a real connection: a table reports the browser it serves, direct, with its time and bytes, and its end", { timeout: 60_000 }, async () => {
    const { base } = await start({ iceServers: [] });
    const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 100 });
    cleanup.push(() => t.close());
    await pairTable(t, base, ADMIN);
    await until(() => t.host.gateway && (t.host.cloud as any)?.socket?.readyState === WebSocket.OPEN);
    const invite = await t.host.cloud!.createInvite();
    // The remote browser, as apps/cloud/public/remote.html does it: an offer through the service, then the channel.
    const pc = new RTCPeerConnection({ iceServers: [] });
    cleanup.push(() => pc.close());
    const ch = pc.createDataChannel("gt");
    const got: string[] = [];
    ch.onMessage.subscribe((d) => {
      const f = JSON.parse(String(d));
      if (f.k === "ping") ch.send(JSON.stringify({ k: "pong" }));
      else got.push(f.k);
    });
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${base.replace("http", "ws")}/api/remote/ws?invite=${invite.token}`);
      ws.on("error", reject);
      ch.stateChanged.subscribe((s) => s === "open" && (ws.close(), resolve()));
      ws.on("message", async (raw) => {
        const m = JSON.parse(String(raw));
        if (m.type === "hello") {
          await pc.setLocalDescription(await pc.createOffer());
          await until(() => pc.iceGatheringState === "complete", 4000).catch(() => {});
          ws.send(JSON.stringify({ type: "offer", sdp: pc.localDescription!.sdp }));
        } else if (m.type === "answer") await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
        else if (m.type === "error") reject(new Error(m.message));
      });
    });
    ch.send(JSON.stringify({ k: "req", id: 1, method: "GET", path: "/board/" }));
    await until(() => got.includes("res"));
    const open = await until(async () => {
      const v = await use(base);
      return v.months[0].connections === 1 && v.months[0].bytesDirect > 1000 ? v : null;
    });
    expect(open.months[0]).toMatchObject({ connections: 1, relayed: 0, relayMs: 0, bytesRelayed: 0, brokered: 1 });
    expect(open.tables[0]).toMatchObject({ reporting: true, open: 1 });
    expect(open.recent).toEqual([expect.objectContaining({ kind: "player", relayed: false, endedAt: null })]);
    // The browser goes: the table reports the end once, the service acknowledges it, and the table forgets it.
    pc.close();
    const ended = await until(async () => {
      const v = await use(base);
      return v.tables[0].open === 0 ? v : null;
    }, 30_000);
    expect(ended.months[0]).toMatchObject({ connections: 1, relayed: 0, bytesRelayed: 0 });
    expect(ended.months[0].ms).toBeGreaterThan(0);
    expect(ended.months[0].bytesDirect).toBeGreaterThanOrEqual(open.months[0].bytesDirect);
    expect(ended.recent).toEqual([expect.objectContaining({ kind: "player", relayed: false, endedAt: expect.any(Number) })]);
    await until(() => (t.host.gateway as any).endedConns.length === 0);
    expect(await t.host.gateway!.relayReport()).toEqual([]);
  });
});
