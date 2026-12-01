// Tables age out of the service (D-353): 180 days without contact for paired tables, 7 days for pairing requests,
// a warning in the console from 30 days before. The service's clock is a fake one here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { startCloud } from "../apps/cloud/src/server.ts";
import { DEFAULT_RETENTION, fate, removalAt, retentionFromEnv, serviceNumbersFromEnv } from "../apps/cloud/src/retention.ts";
import { testHost, until } from "./helpers.ts";

const ADMIN = "admin-token-for-tests-123";
const DAY = 86400_000;
let now = Date.UTC(2027, 0, 1, 12);
let cloud: Awaited<ReturnType<typeof startCloud>>;
let base: string;
const hosts: Awaited<ReturnType<typeof testHost>>[] = [];

const admin = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
};
const hello = async (body: Record<string, unknown>, token?: string) => {
  const r = await fetch(`${base}/api/tables/hello`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const heartbeat = (token: string) => fetch(`${base}/api/tables/heartbeat`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" });
const tables = async () => (await admin("GET", "/admin/api/tables")).body as any[];
const row = async (id: string) => (await tables()).find((t) => t.tableId === id);
let n = 0;
const tid = () => `t_retention_${String(++n).padStart(4, "0")}`;

/** A table paired with its pairing code and given its token; returns the token. */
async function paired(tableId: string, name = "Kitchen") {
  const code = (await hello({ tableId, name })).body.pairingCode;
  expect((await admin("POST", `/admin/api/tables/pair/${code}`)).status).toBe(200);
  const token = (await hello({ tableId, name })).body.tableToken as string;
  expect(token).toBeTruthy();
  expect((await heartbeat(token)).status).toBe(200);
  return token;
}

beforeEach(async () => {
  now = Date.UTC(2027, 0, 1, 12);
  cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology", githubApiUrl: "http://127.0.0.1:9", gameRepoRefreshMs: 0, housekeepingMs: 0, logRetentionDays: 3650, now: () => now });
  base = `http://127.0.0.1:${cloud.port}`;
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const h of hosts.splice(0)) await h.close();
  await cloud.close();
});

describe("table retention: the policy", () => {
  it("removes paired tables after 180 days without contact and pairing requests after 7, warning 30 days before", () => {
    const seen = Date.UTC(2027, 0, 1);
    const t = { status: "approved" as const, lastSeen: seen, createdAt: seen - 50 * DAY };
    expect(removalAt(t)).toBe(seen + 180 * DAY);
    expect(fate(t, seen + 149 * DAY)).toBe("keep");
    expect(fate(t, seen + 150 * DAY)).toBe("warn");
    expect(fate(t, seen + 180 * DAY - 1)).toBe("warn");
    expect(fate(t, seen + 180 * DAY)).toBe("remove");
    // A disconnected table ages the same way; one never seen since its approval counts from its first hello.
    expect(fate({ ...t, status: "revoked" }, seen + 180 * DAY)).toBe("remove");
    expect(removalAt({ ...t, lastSeen: null })).toBe(seen - 50 * DAY + 180 * DAY);
    // A pairing request counts from its first hello and is never warned about.
    const p = { status: "pending" as const, lastSeen: null, createdAt: seen };
    expect(fate(p, seen + 7 * DAY - 1)).toBe("keep");
    expect(fate(p, seen + 7 * DAY)).toBe("remove");
  });

  it("takes other periods from the environment, and refuses ones that make no sense", () => {
    expect(retentionFromEnv({})).toEqual(DEFAULT_RETENTION);
    expect(DEFAULT_RETENTION).toEqual({ days: 180, pendingDays: 7, warningDays: 30 });
    expect(retentionFromEnv({ TABLE_RETENTION_DAYS: "365", PAIRING_REQUEST_DAYS: "3", TABLE_WARNING_DAYS: "60" })).toEqual({ days: 365, pendingDays: 3, warningDays: 60 });
    expect(() => retentionFromEnv({ TABLE_RETENTION_DAYS: "half a year" })).toThrow(/TABLE_RETENTION_DAYS/);
    expect(() => retentionFromEnv({ TABLE_RETENTION_DAYS: "20" })).toThrow(/less than/);
  });

  it("checks LOG_RETENTION_DAYS as the console does, and GAME_REPO_FETCH_MS, at start (D-357)", () => {
    expect(serviceNumbersFromEnv({})).toEqual({ logRetentionDays: 90 });
    expect(serviceNumbersFromEnv({ LOG_RETENTION_DAYS: "", GAME_REPO_FETCH_MS: "" })).toEqual({ logRetentionDays: 90 }); // empty is unset, never 0
    expect(serviceNumbersFromEnv({ LOG_RETENTION_DAYS: "30", GAME_REPO_FETCH_MS: "4000" })).toEqual({ logRetentionDays: 30, gameRepoFetchMs: 4000 });
    for (const v of ["0", "-1", "3651", "abc", "7.5"]) expect(() => serviceNumbersFromEnv({ LOG_RETENTION_DAYS: v }), v).toThrow(/LOG_RETENTION_DAYS must be a whole number of days, 1–3650/);
    for (const v of ["0", "abc", "999", "600001"]) expect(() => serviceNumbersFromEnv({ GAME_REPO_FETCH_MS: v }), v).toThrow(/GAME_REPO_FETCH_MS/);
  });
});

describe("table retention: the housekeeping pass", () => {
  it("marks a table in the console from 30 days before, and removes it at 180 days, logging it", async () => {
    const id = tid();
    await paired(id);
    const seen = now;
    expect((await row(id)).removal).toBeNull();
    expect((await row(id)).removeAt).toBe(seen + 180 * DAY);
    now = seen + 151 * DAY;
    expect(cloud.housekeeping()).toEqual([]);
    expect((await row(id)).removal).toBe("warn");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    now = seen + 180 * DAY;
    expect(cloud.housekeeping()).toEqual([{ tableId: id, name: "Kitchen", status: "approved", lastSeen: seen, revokedCodes: [] }]);
    expect(log.mock.calls.flat().join("\n")).toContain(`removed table ${id} "Kitchen" (approved): last seen ${new Date(seen).toISOString()}`);
    expect(await row(id)).toBeUndefined();
    // The console states the policy.
    const s = (await admin("GET", "/admin/api/settings")).body;
    expect(s.tableRetention).toMatchObject({ days: 180, pendingDays: 7, warningDays: 30 });
    expect(s.tableRetention.policy).toContain("180 days");
  });

  it("removes a disconnected table too, from its last contact", async () => {
    const id = tid();
    await paired(id);
    expect((await admin("POST", `/admin/api/tables/${id}/revoke`)).status).toBe(200);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 180 * DAY;
    expect(cloud.housekeeping().map((t) => t.status)).toEqual(["revoked"]);
    expect(await row(id)).toBeUndefined();
  });

  it("keeps a table that checks in again in the meantime: its lastSeen moves", async () => {
    const id = tid();
    const token = await paired(id);
    now += 170 * DAY;
    expect((await row(id)).removal).toBe("warn");
    expect((await heartbeat(token)).status).toBe(200);
    expect((await row(id)).removal).toBeNull();
    now += 20 * DAY; // 190 days after the first contact, 20 after the last
    expect(cloud.housekeeping()).toEqual([]);
    expect((await row(id)).removeAt).toBe(now - 20 * DAY + 180 * DAY);
  });

  it("removes a pairing request nobody approved after 7 days, even one still asking", async () => {
    const id = tid();
    const first = (await hello({ tableId: id, name: "Hall" })).body.pairingCode;
    now += 6 * DAY;
    expect((await hello({ tableId: id, name: "Hall" })).body.pairingCode).toBe(first);
    expect(cloud.housekeeping()).toEqual([]);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += DAY;
    expect(cloud.housekeeping()).toMatchObject([{ tableId: id, status: "pending" }]);
    expect(await row(id)).toBeUndefined();
    // It asks again: a new request, with a new code, and no word about a removal (it was never paired).
    const again = (await hello({ tableId: id, name: "Hall" })).body;
    expect(again.status).toBe("pending");
    expect(again.removed).toBeUndefined();
  });

  it("keeps the removed table's game logs", async () => {
    const id = tid();
    const token = await paired(id);
    const put = await fetch(`${base}/api/tables/logs/log-retention-1?gameId=coin-flip`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: "zipdata" });
    expect(put.status).toBe(201);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 181 * DAY;
    expect(cloud.housekeeping()).toHaveLength(1);
    const logs = (await admin("GET", "/admin/api/logs")).body as any[];
    expect(logs.map((l) => l.id)).toContain("log-retention-1");
    expect((await fetch(`${base}/admin/api/logs/log-retention-1.zip`, { headers: { authorization: `Bearer ${ADMIN}` } })).status).toBe(200); // and its file
  });

  it("a removed table that comes back with a valid access code pairs again by itself", async () => {
    const created = (await admin("POST", "/admin/api/codes", { label: "Cabin", validity: "year" })).body;
    const id = tid();
    const first = await hello({ tableId: id, name: "Cabin", accessCode: created.code });
    expect(first.body.status).toBe("approved");
    const token = first.body.tableToken;
    expect((await heartbeat(token)).status).toBe(200);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 200 * DAY; // the one-year code is still valid
    expect(cloud.housekeeping()).toHaveLength(1);
    // The code is free again (valid until its own expiry), and the old token is gone.
    const code = ((await admin("GET", "/admin/api/codes")).body as any[]).find((c) => c.id === created.id);
    expect(code.state).toBe("active");
    expect(code.revokedAt).toBeNull();
    expect(code.table).toBeNull();
    expect((await heartbeat(token)).status).toBe(401);
    const back = await hello({ tableId: id, name: "Cabin", accessCode: created.code }, token);
    expect(back.body.status).toBe("approved");
    expect(back.body.tableToken).toBeTruthy();
    expect(back.body.tableToken).not.toBe(token);
    expect((await row(id)).code.id).toBe(created.id);
  });

  it("revokes the access code of a disconnected table it removes, so it can't pair itself again", async () => {
    const created = (await admin("POST", "/admin/api/codes", { label: "Garage", validity: "forever" })).body;
    const id = tid();
    const token = (await hello({ tableId: id, name: "Garage", accessCode: created.code })).body.tableToken;
    expect((await heartbeat(token)).status).toBe(200);
    expect((await admin("POST", `/admin/api/tables/${id}/revoke`)).status).toBe(200);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    now += 180 * DAY;
    expect(cloud.housekeeping()).toMatchObject([{ tableId: id, status: "revoked", revokedCodes: [created.id] }]);
    expect(log.mock.calls.flat().join("\n")).toContain(`removed table ${id} "Garage" (revoked)`);
    expect(log.mock.calls.flat().join("\n")).toContain(`its access code ${created.id} is revoked`);
    // The console shows it revoked, and why.
    const code = ((await admin("GET", "/admin/api/codes")).body as any[]).find((c) => c.id === created.id);
    expect(code).toMatchObject({ state: "revoked", revokedAt: now, revokedReason: "revoked when the disconnected table was removed after 180 days", table: null });
    // Back with that code: refused, so it asks to be paired, and its board says why.
    const back = await hello({ tableId: id, name: "Garage", accessCode: created.code });
    expect(back.status).toBe(202);
    expect(back.body).toMatchObject({ status: "pending", removed: { days: 180 }, code: { status: "revoked" } });
    expect(await row(id)).toMatchObject({ status: "pending" });
    // Nor does the code approve another table.
    expect((await hello({ tableId: tid(), name: "Other", accessCode: created.code })).body).toMatchObject({ status: "pending", code: { status: "revoked" } });
  });

  it("leaves a code an admin revoked as it was, and removes a disconnected table without a code all the same", async () => {
    const created = (await admin("POST", "/admin/api/codes", { label: "Shed", validity: "forever" })).body;
    const withCode = tid();
    expect((await hello({ tableId: withCode, name: "Shed", accessCode: created.code })).body.status).toBe("approved");
    expect((await admin("POST", `/admin/api/codes/${created.id}/revoke`)).status).toBe(200); // disconnects the table
    const revokedAt = now;
    const without = tid();
    await paired(without, "Porch");
    expect((await admin("POST", `/admin/api/tables/${without}/revoke`)).status).toBe(200);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 180 * DAY;
    const removed = cloud.housekeeping();
    expect(removed.map((t) => [t.tableId, t.status, t.revokedCodes])).toEqual([[withCode, "revoked", []], [without, "revoked", []]]);
    const code = ((await admin("GET", "/admin/api/codes")).body as any[]).find((c) => c.id === created.id);
    expect(code).toMatchObject({ state: "revoked", revokedAt, revokedReason: null });
  });

  it("a removed table whose code has run out shows a new pairing code and says why", async () => {
    const created = (await admin("POST", "/admin/api/codes", { label: "Attic", validity: "month" })).body;
    const id = tid();
    const token = (await hello({ tableId: id, name: "Attic", accessCode: created.code })).body.tableToken;
    expect((await heartbeat(token)).status).toBe(200);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 180 * DAY;
    expect(cloud.housekeeping()).toHaveLength(1);
    const back = await hello({ tableId: id, name: "Attic", accessCode: created.code });
    expect(back.status).toBe(202);
    expect(back.body).toMatchObject({ status: "pending", removed: { days: 180 }, code: { status: "expired" } });
    // Approved with its pairing code, it is an ordinary table again.
    expect((await admin("POST", `/admin/api/tables/pair/${back.body.pairingCode}`)).status).toBe(200);
    expect((await hello({ tableId: id, name: "Attic" })).body.status).toBe("approved");
  });

  it("remembers a removed table for a year, then forgets it", async () => {
    const id = tid();
    await paired(id);
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 180 * DAY;
    cloud.housekeeping();
    now += 364 * DAY;
    cloud.housekeeping();
    expect((await hello({ tableId: id, name: "Kitchen" })).body.removed).toEqual({ days: 180, removedAt: now - 364 * DAY });
    now += 8 * DAY; // the new pairing request goes after 7 days, and the memory of the removal after 365
    cloud.housekeeping();
    expect((await hello({ tableId: id, name: "Kitchen" })).body.removed).toBeUndefined();
  });
});

describe("table retention: across a restart", () => {
  it("the pass at start removes what aged while the service was down, from the lastSeen written at shutdown", async () => {
    await cloud.close();
    const dataDir = await mkdtemp(join(tmpdir(), "gametable-retention-cloud-"));
    const start = async () => {
      cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology", githubApiUrl: "http://127.0.0.1:9", gameRepoRefreshMs: 0, housekeepingMs: 0, dataDir, now: () => now });
      base = `http://127.0.0.1:${cloud.port}`;
    };
    await start();
    const quiet = tid();
    const busy = tid();
    await paired(quiet, "Attic");
    const token = await paired(busy, "Porch");
    now += 100 * DAY;
    expect((await heartbeat(token)).status).toBe(200); // moves lastSeen in memory only (D-348)
    await cloud.close(); // the snapshot at shutdown writes it
    now += 81 * DAY;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await start();
    expect((await tables()).map((t) => t.tableId)).toEqual([busy]);
    expect(log.mock.calls.flat().join("\n")).toContain(`removed table ${quiet} "Attic" (approved)`);
    // The removal is remembered across restarts too.
    await cloud.close();
    await start();
    expect((await hello({ tableId: quiet, name: "Attic" })).body.removed).toMatchObject({ days: 180 });
  });
});

describe("table retention: the table's side", () => {
  it("a table removed while it was off pairs again, and its board says why", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "gametable-retention-"));
    const a = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50, dataDir });
    hosts.push(a);
    const code = await until(() => a.host.table.cloud.pairingCode);
    expect((await admin("POST", `/admin/api/tables/pair/${code}`)).status).toBe(200);
    await until(() => a.host.table.cloud.status === "online");
    const id = a.host.table.tableId;
    await a.close();
    hosts.length = 0;
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 181 * DAY;
    expect(cloud.housekeeping().map((t) => t.tableId)).toEqual([id]);
    // The same PC starts again: its token is refused, so it says hello as a new table.
    const b = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50, dataDir });
    hosts.push(b);
    await until(() => b.host.table.cloud.status === "pending" && b.host.table.cloud.removed);
    expect(b.host.table.tableId).toBe(id);
    expect(b.host.table.cloud.removed).toEqual({ days: 180 });
    expect(b.host.table.cloud.pairingCode).toMatch(/^[A-Z0-9]{6}$/);
    expect((await admin("POST", `/admin/api/tables/pair/${b.host.table.cloud.pairingCode}`)).status).toBe(200);
    await until(() => b.host.table.cloud.status === "online");
    expect(b.host.table.cloud.removed).toBeUndefined();
  });

  it("a disconnected table removed while it was off is refused with its revoked code, and its board says why", async () => {
    const created = (await admin("POST", "/admin/api/codes", { label: "Loft", validity: "forever" })).body;
    const dataDir = await mkdtemp(join(tmpdir(), "gametable-retention-"));
    const a = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50, dataDir, accessCode: created.code });
    hosts.push(a);
    await until(() => a.host.table.cloud.status === "online");
    const id = a.host.table.tableId;
    expect((await admin("POST", `/admin/api/tables/${id}/revoke`)).status).toBe(200);
    await until(() => a.host.table.cloud.status === "revoked");
    await a.close();
    hosts.length = 0;
    vi.spyOn(console, "log").mockImplementation(() => {});
    now += 181 * DAY;
    expect(cloud.housekeeping()).toMatchObject([{ tableId: id, revokedCodes: [created.id] }]);
    const b = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50, dataDir, accessCode: created.code });
    hosts.push(b);
    await until(() => b.host.table.cloud.status === "pending" && b.host.table.cloud.removed && b.host.table.cloud.code?.status === "revoked");
    expect(b.host.table.cloud.removed).toEqual({ days: 180 });
    expect(b.host.table.cloud.pairingCode).toMatch(/^[A-Z0-9]{6}$/);
  });

  it("the board words it beside the pairing code", () => {
    const board = readFileSync(new URL("../apps/table-host/public/board/board.js", import.meta.url), "utf8");
    expect(board).toContain("This table was removed from the service after ${esc(c.removed.days)} days without contact. Pair it again");
  });
});
