// Cloud service and the table's cloud link: pairing, heartbeat metrics, log upload and download, invites.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startCloud } from "../apps/cloud/src/server.ts";
import { pairTable, testHost, until } from "./helpers.ts";
import { SERVICE_NEED } from "../apps/table-host/src/table.ts";

const ADMIN = "admin-token-for-tests-123";
let cloud: Awaited<ReturnType<typeof startCloud>>;
let base: string;

const admin = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};

beforeEach(async () => {
  cloud = await startCloud({ port: 0, host: "127.0.0.1", adminToken: ADMIN, publicUrl: "https://games.skylar.technology" });
  base = `http://127.0.0.1:${cloud.port}`;
});
afterEach(async () => {
  await cloud.close();
});

describe("cloud service", () => {
  it("refuses a JSON body that is not an object with 400, without an error in the log (D-357)", async () => {
    const errors: unknown[] = [];
    const err = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    try {
      for (const body of ["null", "42", "[1]", '"text"']) {
        const hello = await fetch(`${base}/api/tables/hello`, { method: "POST", headers: { "content-type": "application/json" }, body });
        expect(hello.status, body).toBe(400);
        expect(await hello.json()).toEqual({ error: "the body must be a JSON object" });
        const raw = await fetch(`${base}/admin/api/settings`, { method: "PUT", headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body });
        expect(raw.status, body).toBe(400);
      }
      expect((await fetch(`${base}/api/tables/hello`, { method: "POST", body: "{bad" })).status).toBe(400);
    } finally {
      console.error = err;
    }
    expect(errors).toEqual([]);
  });

  it("serves the developer guide for game authors and language models, publicly (D-160)", async () => {
    const llms = await fetch(`${base}/llms.txt`);
    expect(llms.status).toBe(200);
    expect(llms.headers.get("content-type")).toMatch(/^text\/plain/);
    const text = await llms.text();
    expect(text).toMatch(/^# Game Table\n\n> /); // llmstxt.org: a title, then a one-paragraph summary
    expect(text).toContain("https://games.skylar.technology/docs/game-development.md");
    const guide = await (await fetch(`${base}/docs/game-development.md`)).text();
    expect(guide).toMatch(/^# Writing a game for Game Table/);
    // The local installation runbook, which llms.txt points to (D-174): no cloud service needed.
    expect(text).toContain("https://games.skylar.technology/docs/local-docker.md");
    const runbook = await fetch(`${base}/docs/local-docker.md`);
    expect(runbook.headers.get("content-type")).toMatch(/^text\/markdown/);
    const local = await runbook.text();
    expect(local).toMatch(/^# Runbook: Game Table on one machine with Docker/);
    expect(local).toMatch(/Games from a private repository/);
    expect((await fetch(`${base}/docs/cloud-state-reset.md`)).status).toBe(404); // the cluster runbooks stay unpublished
    const full = await (await fetch(`${base}/llms-full.txt`)).text();
    expect(full.startsWith(text) && full.includes(guide) && full.includes(local)).toBe(true);
    // Players who come and go during a game (D-589): found from llms.txt and in the one file, as Markdown and as a page.
    expect(text).toContain("https://games.skylar.technology/docs/players-come-and-go.md");
    const players = await (await fetch(`${base}/docs/players-come-and-go.md`)).text();
    expect(players).toMatch(/^# Players who come and go during a game/);
    expect(full).toContain(players);
    expect(await (await fetch(`${base}/docs/players-come-and-go`)).text()).toContain("<title>Players who come and go during a game · Game Table</title>");
    expect(await (await fetch(`${base}/docs/players-come-and-go`)).text()).toContain('<meta name="description" content="At a real table');
    // The install guides of the packages for one computer (D-257): served, linked from llms.txt and the website, each
    // with a section for an agent.
    const guides: string[] = [];
    for (const os of ["windows", "macos", "linux"]) {
      expect(text).toContain(`https://games.skylar.technology/docs/install/${os}.md`);
      const r = await fetch(`${base}/docs/install/${os}.md`);
      expect(r.status, os).toBe(200);
      expect(r.headers.get("content-type")).toMatch(/^text\/markdown/);
      const g = await r.text();
      expect(g).toMatch(/^# How to install Game Table on /);
      expect(g).toContain("## With an AI agent");
      expect(g).toContain("https://github.com/klaushofrichter/games-service/releases/");
      guides.push(g);
    }
    // The USB stick's guide (D-414, D-419): served too, since the Linux guide links it relatively, and the download
    // section's box links it here.
    const stick = await fetch(`${base}/docs/install/usb-stick.md`);
    expect((await fetch(`${base}/docs/install/write-usb-stick.md`)).status).toBe(200); // linked from it (D-484)
    expect(stick.status).toBe(200);
    expect(stick.headers.get("content-type")).toMatch(/^text\/markdown/);
    expect(await stick.text()).toMatch(/^# Game Table on a USB stick\n[\s\S]*## Write the stick/);
    expect((await fetch(`${base}/docs/install/other.md`)).status).toBe(404);
    const home = await (await fetch(`${base}/`)).text();
    for (const os of ["windows", "macos", "linux", "usb-stick"]) expect(home).toContain(`href="/docs/install/${os}"`);
    // The website's own pages of the guides, and downloads that start at once (D-513).
    for (const f of ["windows.exe", "macos.pkg", "linux.tar.gz"]) expect(home).toContain(`<a class="get" href="https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-${f}"`);
    const page = await fetch(`${base}/docs/install/windows`);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    const html = await page.text();
    expect(html).toContain("<title>How to install Game Table on Windows · Game Table</title>");
    expect(html).not.toMatch(/\{\{\w+\}\}/);
    expect((await fetch(`${base}/docs/install/other`)).status).toBe(404);
    expect(home).toContain('id="download-prompt"');
    // Only public repositories: no private game repository is named as a source.
    for (const t of [text, guide, local, ...guides]) expect(t).not.toMatch(/loopy-game|starforge-game|traders-game/);
    expect(await (await fetch(`${base}/`)).text()).toContain('href="/llms.txt"');
  });

  it("serves the terms of service, linked beside the version at the foot of the website (D-197)", async () => {
    const home = await (await fetch(`${base}/`)).text();
    expect(home).toMatch(/Version <(a|span) class="version"[^>]*>[^<]*<\/(a|span)> · <a class="terms" href="\/terms">Terms of service<\/a>/);
    const r = await fetch(`${base}/terms`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    const terms = await r.text();
    expect(terms).toContain("<h1>Terms of service</h1>");
    expect(terms).toContain('href="mailto:klaus@skylar.technology"');
    expect(terms).not.toContain("{{version}}");
    // The glossary is for the repository, not the website.
    expect((await fetch(`${base}/docs/glossary.md`)).status).toBe(404);
  });

  it("rejects admin calls without the admin token", async () => {
    expect((await fetch(`${base}/admin/api/tables`)).status).toBe(401);
  });

  it("serves the admin page publicly and its data only with the token", async () => {
    const page = await fetch(`${base}/admin`);
    expect(page.status).toBe(200);
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(await page.text()).toContain("Game Table Console");
    expect((await fetch(`${base}/admin/api/settings`)).status).toBe(401);
    expect((await admin("GET", "/admin/api/settings")).body).toMatchObject({ logRetentionDays: 90, tableRetention: { days: 180, pendingDays: 7, warningDays: 30 } });
  });

  it("pairs a table, receives heartbeats and uploaded logs, and serves them by token", async () => {
    const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50 });
    try {
      const pending = await until(() => (t.host.table.cloud.status === "pending" ? t.host.table.cloud : null));
      expect(pending.pairingCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      expect((await t.ok("GET", "/state")).cloud.status).toBe("pending");

      expect((await admin("POST", `/admin/api/tables/pair/${pending.pairingCode}`)).status).toBe(200);
      // A second approval (Enter and a click) says it is approved already; a malformed code says what a code is (D-340).
      const again = await admin("POST", `/admin/api/tables/pair/${pending.pairingCode}`);
      expect(again.status).toBe(200);
      expect(again.body).toMatchObject({ already: true, status: "approved" });
      const bad = await admin("POST", "/admin/api/tables/pair/");
      expect(bad.status).toBe(400);
      expect(bad.body.error).toMatch(/6 letters and digits/);
      await until(() => t.host.table.cloud.status === "online");

      // play a game; its log is uploaded
      const a = await t.joinDeck("A");
      await t.ok("POST", "/game/select", { gameId: "coin-flip", settings: { rounds: 1, roundSeconds: 0 } });
      await a.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      await a.request("game", "intent", { name: "guess", payload: "heads" });
      const logs = await until(async () => {
        const r = await admin("GET", "/admin/api/logs");
        return r.body.length ? r.body : null;
      });
      expect(logs[0]).toMatchObject({ gameId: "coin-flip", simulation: false });

      // heartbeat carries platform metrics
      await until(async () => (await admin("GET", "/admin/api/metrics")).body.gamesPlayed === 1);

      // admin download and token download without login
      expect((await admin("GET", `/admin/api/logs/${logs[0].id}.zip`)).body.subarray(0, 2).toString()).toBe("PK");
      const dl = (await admin("POST", "/admin/api/download-tokens", { gameId: "coin-flip", expiresInHours: 1 })).body;
      const local = dl.url.replace("https://games.skylar.technology", base);
      const list = await (await fetch(local)).json();
      expect(list.map((l: any) => l.id)).toEqual([logs[0].id]);
      expect((await fetch(`${local}/${logs[0].id}.zip`)).status).toBe(200);
      const other = (await admin("POST", "/admin/api/download-tokens", { gameId: "quartet" })).body;
      expect(await (await fetch(other.url.replace("https://games.skylar.technology", base))).json()).toEqual([]);

      // retention setting is synced to the table
      await admin("PUT", "/admin/api/settings", { logRetentionDays: 30 });
      await until(() => t.host.logs.retentionDays === 30);
    } finally {
      await t.close();
    }
  });

  it("issues short invite codes and resolves them", async () => {
    const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50 });
    try {
      await pairTable(t, base, ADMIN);
      const token = JSON.parse((await import("node:fs")).readFileSync(`${(t.host.logs.dir as string).replace(/\/logs$/, "")}/table.json`, "utf8")).tableToken;
      const inv = await (await fetch(`${base}/api/tables/invites`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" })).json();
      expect(inv.token).toMatch(/^[A-HJ-NP-Z]{8}$/); // 8 letters, no I or O (D-379)
      expect(inv.url).toBe(`https://games.skylar.technology/i/${inv.token}`);
      expect((await fetch(`${base}/i/${inv.token.toLowerCase()}`)).status).toBe(200);
      expect((await fetch(`${base}/i/ZZZZZZZZ`)).status).toBe(404);
    } finally {
      await t.close();
    }
  });

  it("drops a revoked table back to pairing; new games wait for the service while it is revoked or offline (D-432)", async () => {
    const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50 });
    try {
      const needs = async () => (await t.ok("GET", "/games")).find((g: any) => g.id === "coin-flip").needs;
      const pending = await until(() => (t.host.table.cloud.status === "pending" ? t.host.table.cloud : null));
      await t.joinDeck("A");
      expect(await needs()).not.toContain(SERVICE_NEED); // waiting for approval is not waiting for the connection
      const { body } = await admin("POST", `/admin/api/tables/pair/${pending.pairingCode}`);
      await until(() => t.host.table.cloud.status === "online");
      expect(await needs()).not.toContain(SERVICE_NEED);
      await admin("POST", `/admin/api/tables/${body.tableId}/revoke`);
      await until(() => t.host.table.cloud.status === "revoked");
      const g = (await t.ok("GET", "/games")).find((x: any) => x.id === "coin-flip");
      expect(g.selectable).toBe(true);
      expect(g.needs[0]).toBe(SERVICE_NEED);
      await admin("POST", `/admin/api/tables/${body.tableId}/reconnect`);
      await until(() => t.host.table.cloud.status === "online");
      expect(await needs()).not.toContain(SERVICE_NEED);
    } finally {
      await t.close();
    }
  });

  it("a table set up with the service waits for it before a new game when it can't reach it (D-432)", async () => {
    const t = await testHost({ cloudUrl: "http://127.0.0.1:9", cloudPollMs: 30, cloudHeartbeatMs: 50 });
    try {
      await until(() => t.host.table.cloud.status === "offline");
      await t.joinDeck("A");
      expect((await t.ok("GET", "/games")).find((g: any) => g.id === "coin-flip").needs[0]).toBe(SERVICE_NEED);
    } finally {
      await t.close();
    }
  });

  it("reconnects a disconnected table without pairing again (D-085)", async () => {
    const t = await testHost({ cloudUrl: base, cloudPollMs: 30, cloudHeartbeatMs: 50 });
    try {
      const pending = await until(() => (t.host.table.cloud.status === "pending" ? t.host.table.cloud : null));
      const { body } = await admin("POST", `/admin/api/tables/pair/${pending.pairingCode}`);
      await until(() => t.host.table.cloud.status === "online");
      // only a disconnected table can be reconnected
      expect((await admin("POST", `/admin/api/tables/${body.tableId}/reconnect`)).status).toBe(409);
      expect((await admin("POST", `/admin/api/tables/no-such-table/reconnect`)).status).toBe(404);
      await admin("POST", `/admin/api/tables/${body.tableId}/revoke`);
      await until(() => t.host.table.cloud.status === "revoked");
      const r = await admin("POST", `/admin/api/tables/${body.tableId}/reconnect`);
      expect(r.status).toBe(200);
      expect(r.body.status).toBe("approved");
      await until(() => t.host.table.cloud.status === "online");
      expect((await t.ok("GET", "/games")).find((g: any) => g.id === "coin-flip").selectable).toBe(true);
      // the same table, no second entry and no pairing code
      const tables = (await admin("GET", "/admin/api/tables")).body.filter((x: any) => x.tableId === body.tableId);
      expect(tables).toHaveLength(1);
      expect(tables[0].status).toBe("approved");
    } finally {
      await t.close();
    }
  });
});
