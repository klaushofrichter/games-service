// The screensaver's join QR code, waking on a phone, and the phones' time zone (D-420): the QR code is the lobby's
// (none without a network), a phone opening the join page or joining wakes the table's own board (never its
// heartbeat), a phone's time zone is validated, the USB stick's computer page takes the first phone's unless one was
// chosen there, and the table host never changes the computer's time zone itself.
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PhoneTimeZones, computerTimeZoneOf, timeZoneUrlOf, validTimeZone } from "../apps/table-host/src/time-zone.ts";
// @ts-expect-error: a plain ES module without types (the board's)
import { clockText, clockZone, saverQr } from "../apps/table-host/public/board/saver.js";
// @ts-expect-error: a plain ES module without types (it runs on the stick with the package's Node.js)
import { allowed, start, timeZones, validZone, zoneGroups, zoneLabel } from "../scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs";
import { Deck, sleep, testHost, until } from "./helpers.ts";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

let t: Awaited<ReturnType<typeof testHost>> | undefined;
const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of closing.splice(0)) await c();
  await t?.close();
  t = undefined;
});

const local = { joinUrl: "http://192.168.1.40:8080/j/4821", joinAnywhere: null, noSeat: null, developer: { boardDeck: false } };
const connected = { ...local, joinAnywhere: { url: "https://games.example/t/abc?k=K1" }, cloud: { status: "online" } };

describe("the screensaver's QR code (D-420)", () => {
  it("is the lobby's join QR code: the local one, or the service's on a connected table", () => {
    const qr = (s: Record<string, unknown>) => "/qr.svg?u=" + encodeURIComponent(((s.joinAnywhere as { url: string } | null)?.url ?? s.joinUrl) as string);
    expect(saverQr(local)).toEqual({ src: qr(local), anywhere: false });
    expect(saverQr(connected)).toEqual({ src: qr(connected), anywhere: true });
    // the lobby draws the same address (board.js qrKey)
    const js = read("apps/table-host/public/board/board.js");
    expect(js).toContain("const qrKey = () => encodeURIComponent(state.joinAnywhere?.url ?? state.joinUrl);");
    expect(js).toContain('<img src="/qr.svg?u=${qrKey()}"');
  });

  it("is not shown without a network, without a free seat, when played from the board, or on a remote board", () => {
    expect(saverQr({ ...local, noNetwork: true })).toBeNull();
    // a connected table's QR code goes through the service: it works without the local network, as in the lobby
    expect(saverQr({ ...connected, noNetwork: true })?.anywhere).toBe(true);
    expect(saverQr({ ...connected, noNetwork: true, cloud: { status: "offline" } })).toBeNull();
    expect(saverQr({ ...local, noSeat: "Every seat is taken" })).toBeNull();
    expect(saverQr({ ...local, developer: { boardDeck: true } })).toBeNull();
    expect(saverQr(local, { remote: true })).toBeNull();
    expect(saverQr(null)).toBeNull();
  });

  it("the screensaver draws it with the clock, which moves, and follows the state", () => {
    const js = read("apps/table-host/public/board/board.js");
    const show = js.slice(js.indexOf("function showSaver()"), js.indexOf("function tellResting("));
    expect(show).toContain('<div class="saver-join" hidden><img');
    expect(show).toContain("Scan to join");
    expect(show).toMatch(/const qr = saverQr\(state, \{ remote: REMOTE \}\)/);
    expect(show).toContain("clock.style.transform"); // the whole group (clock and QR code) drifts
    expect(read("apps/table-host/public/board/board.css")).toMatch(/#gt-saver \.saver-join img \{[^}]*filter: brightness\(\.62\)/);
  });

  it("the clock shows the zone in use: the computer's where its page set one, else the browser's", () => {
    const at = new Date("2026-12-17T01:01:00Z");
    expect(clockText(at, "UTC", "en-US")).toEqual({ time: "1:01 AM", date: "Thursday, December 17", zone: "UTC" });
    expect(clockText(at, "America/Chicago", "en-US")).toEqual({ time: "7:01 PM", date: "Wednesday, December 16", zone: "CST" });
    expect(clockZone({ timeZone: { name: "America/Chicago", source: "phone" } })).toBe("America/Chicago");
    expect(clockZone({ timeZone: { name: "Europe/Berlin", source: "manual" } })).toBe("Europe/Berlin");
    expect(clockZone({ timeZone: { name: "UTC", source: "none" } })).toBeUndefined();
    expect(clockZone({ timeZone: { name: "Not/AZone", source: "phone" } })).toBeUndefined();
    expect(clockZone({})).toBeUndefined();
  });
});

describe("a phone wakes the board (D-420)", () => {
  const wakes = (d: Deck) => d.messages.filter((m) => m.ch === "system" && m.type === "wake").length;

  it("when it opens the join page or joins; not when it asks again, reconnects, or has a wrong code", async () => {
    t = await testHost();
    const board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
    closing.push(() => board.close());
    const { token } = await t.ok("GET", "/join");
    // the page opened: one wake
    expect((await fetch(`${t.base}/j/${token}/seat?opened=1&tz=America%2FChicago`)).status).toBe(200);
    await until(() => wakes(board) === 1);
    await sleep(1100);
    // the page asking again (while no seat is free, every 4 s): nothing
    for (let i = 0; i < 3; i++) await fetch(`${t.base}/j/${token}/seat`);
    // a wrong code: nothing
    await fetch(`${t.base}/j/0000/seat?opened=1`);
    await sleep(300);
    expect(wakes(board)).toBe(1);
    // a phone joins: a wake
    const ann = await Deck.connect(t.base, { joinToken: token, name: "Ann", timeZone: "America/Chicago" } as never);
    closing.push(() => ann.close());
    await until(() => wakes(board) === 2);
    await sleep(1100);
    // the same phone reconnecting with its session (a heartbeat, a phone that slept): nothing
    const again = await Deck.connect(t.base, { sessionToken: ann.sessionToken });
    closing.push(() => again.close());
    await sleep(300);
    expect(wakes(board)).toBe(2);
    // never to a phone
    expect(wakes(ann) + wakes(again)).toBe(0);
  });

  it("the board treats a wake as a touch: it ends the screensaver, which comes back after the usual time", () => {
    const js = read("apps/table-host/public/board/board.js");
    expect(js).toMatch(/m\.ch === "system" && m\.type === "wake"\) return void \(!IN_PLAY && noteInput\(null\)\)/);
    const note = js.slice(js.indexOf("function noteInput(e)"), js.indexOf("function saverAfterText()"));
    expect(note).toContain("lastInput = Date.now();");
    expect(note).toContain("hideSaver();");
    expect(note).toContain("if (!saverTimer) scheduleSaver();");
  });

  it("the phone says its time zone only on the page's first look and when it joins", () => {
    const js = read("apps/table-host/public/deck/deck.js");
    expect(js).toContain("Intl.DateTimeFormat().resolvedOptions().timeZone");
    expect(js).toContain("void checkSeat(true);");
    expect(js).toMatch(/seatTimer = setInterval\(\(\) => \(me \|\| !noSeat \? \(clearInterval\(seatTimer\), \(seatTimer = null\)\) : checkSeat\(\)\), 4000\)/);
    expect(js).toContain("{ joinToken, name, timeZone: phoneTimeZone() }");
  });
});

describe("the phones' time zone in the table host (D-420)", () => {
  it("only an IANA name this Node.js knows counts", () => {
    for (const ok of ["America/Chicago", "Europe/Berlin", "UTC", "Etc/UTC", "Asia/Kolkata", "America/Argentina/Buenos_Aires", "Asia/Calcutta"]) expect(validTimeZone(ok)).toBe(ok);
    for (const bad of [undefined, null, 5, "", "Mars/Olympus", "America/Nowhere", "../../etc/passwd", "America/Chicago; rm -rf /", "a".repeat(80), "/etc/localtime", "America//Chicago"]) expect(validTimeZone(bad)).toBeNull();
    expect(computerTimeZoneOf({ timeZone: "America/Chicago", source: "phone" })).toEqual({ name: "America/Chicago", source: "phone" });
    expect(computerTimeZoneOf({ timeZone: "UTC", source: "anything" })).toEqual({ name: "UTC", source: "none" });
    expect(computerTimeZoneOf({ timeZone: "bad zone" })).toBeNull();
  });

  it("TABLE_TIME_ZONE_URL is a page on this computer only", () => {
    expect(timeZoneUrlOf(undefined)).toBeUndefined();
    expect(timeZoneUrlOf("http://127.0.0.1:8090/time-zone")).toBe("http://127.0.0.1:8090/time-zone");
    for (const bad of ["https://example.com/tz", "http://192.168.1.2:8090/time-zone", "http://u:p@127.0.0.1/x", "nonsense"]) expect(() => timeZoneUrlOf(bad)).toThrow();
  });

  it("without a page of the computer, a phone's zone is only logged (once), and the computer's zone is left alone", async () => {
    const lines: string[] = [];
    const tzBefore = process.env.TZ;
    const zoneBefore = Intl.DateTimeFormat().resolvedOptions().timeZone;
    t = await testHost({ log: (l) => lines.push(l) });
    const { token } = await t.ok("GET", "/join");
    await fetch(`${t.base}/j/${token}/seat?opened=1&tz=Pacific%2FAuckland`);
    await fetch(`${t.base}/j/${token}/seat?opened=1&tz=Pacific%2FAuckland`);
    await fetch(`${t.base}/j/${token}/seat?opened=1&tz=not-a-zone`);
    await until(() => lines.some((l) => l.includes("Pacific/Auckland")));
    await sleep(100);
    expect(lines.filter((l) => l.includes("Pacific/Auckland"))).toHaveLength(1);
    expect(lines.join("\n")).not.toContain("not-a-zone");
    expect((await t.ok("GET", "/state")).timeZone).toBeUndefined();
    expect(process.env.TZ).toBe(tzBefore);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zoneBefore);
  });

  it("the table host has no code that changes the computer's time zone", () => {
    for (const f of readdirSync(join(root, "apps/table-host/src")).filter((n) => n.endsWith(".ts"))) {
      const src = read(`apps/table-host/src/${f}`);
      expect(src, f).not.toMatch(/timedatectl|\/etc\/localtime|zoneinfo|process\.env\.TZ\s*=|hwclock/);
    }
  });

  it("with the stick's computer page: the phone's zone goes there, and the board learns the computer's (not remote boards)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tz-"));
    let system = "UTC";
    const set: string[] = [];
    const zones = timeZones({ file: join(dir, "time-zone"), setZone: async (z: string) => (set.push(z), (system = z), { ok: true }), systemZone: async () => system, log: () => {} });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const page = start(port, "http://localhost:8080/board/", { starter: "/bin/false", phonePort: port + 1, zones });
    closing.push(() => new Promise((ok) => page.close(ok)));
    await until(() => fetch(`http://127.0.0.1:${port}/time-zone`).then((r) => r.ok, () => false));
    t = await testHost({ timeZoneUrl: `http://127.0.0.1:${port}/time-zone`, timeZonePollMs: 50, log: () => {} });
    await until(async () => (await t!.ok("GET", "/state")).timeZone?.source === "none");
    const { token } = await t.ok("GET", "/join");
    await fetch(`${t.base}/j/${token}/seat?opened=1&tz=America%2FChicago`);
    const s = await until(async () => {
      const st = await t!.ok("GET", "/state");
      return st.timeZone?.source === "phone" ? st : null;
    });
    expect(s.timeZone).toEqual({ name: "America/Chicago", source: "phone" });
    expect(set).toEqual(["America/Chicago"]);
    // a second phone with another zone changes nothing
    const bo = await Deck.connect(t.base, { joinToken: token, name: "Bo", timeZone: "Europe/Berlin" } as never);
    closing.push(() => bo.close());
    await sleep(200);
    expect(set).toEqual(["America/Chicago"]);
    // remote boards never see it
    expect((await t.remoteApi("s1", "GET", "/state")).body.timeZone).toBeUndefined();
  });
});

describe("the stick's time zone (D-420)", () => {
  const fake = (file: string) => {
    let system = "Etc/UTC"; // Debian's own default
    const set: string[] = [];
    const zones = timeZones({ file, setZone: async (z: string) => (set.push(z), (system = z), { ok: true }), systemZone: async () => system, log: () => {} });
    return { zones, set, system: () => system };
  };

  it("the first phone wins; later phones don't change it; a choice by hand wins; back to the phones; kept across a start", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "tz-")), "time-zone");
    const a = fake(file);
    expect(await a.zones.state()).toEqual({ timeZone: "Etc/UTC", source: "none" });
    expect(await a.zones.report("not/a zone")).toBe(false);
    expect(await a.zones.report("America/Chicago")).toBe(true);
    expect(await a.zones.state()).toEqual({ timeZone: "America/Chicago", source: "phone" });
    expect(await a.zones.report("Europe/Berlin")).toBe(false);
    expect(a.set).toEqual(["America/Chicago"]);
    // chosen by hand
    expect(await a.zones.choose("Asia/Tokyo")).toBe(true);
    expect(await a.zones.report("America/Denver")).toBe(false);
    expect(await a.zones.state()).toEqual({ timeZone: "Asia/Tokyo", source: "manual" });
    // back to the phones: the latest phone's zone at this start
    expect(await a.zones.automatic()).toBe(true);
    expect(await a.zones.state()).toEqual({ timeZone: "America/Denver", source: "phone" });
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ timeZone: "America/Denver", source: "phone" });
    // the next start (the system in UTC again: /etc isn't kept, the choice is)
    const b = fake(file);
    expect(await b.zones.restore()).toEqual({ timeZone: "America/Denver", source: "phone" });
    expect(b.set).toEqual(["America/Denver"]);
    // back to the phones with no phone at this start: UTC until one says its zone, nothing kept
    expect(await b.zones.automatic()).toBe(true);
    expect(await b.zones.state()).toEqual({ timeZone: "UTC", source: "none" });
    expect(await b.zones.report("Europe/Berlin")).toBe(true);
  });

  it("validates zones against tzdata too, and offers them by area", () => {
    expect(validZone("America/Chicago", () => true)).toBe("America/Chicago");
    expect(validZone("America/Chicago", () => false)).toBeNull();
    expect(validZone("../../etc/shadow", () => true)).toBeNull();
    expect(validZone("Mars/Base", () => true)).toBeNull();
    expect(zoneLabel("America/Chicago")).toBe("Central Time (America/Chicago)");
    const groups = zoneGroups(() => true) as [string, [string, string][]][];
    expect(groups[0][0]).toBe("UTC");
    expect(groups.map(([a]) => a)).toEqual(expect.arrayContaining(["America", "Europe", "Asia", "Africa", "Australia", "Pacific"]));
    expect(groups.find(([a]) => a === "America")![1].some(([n, l]) => n === "America/Chicago" && l.startsWith("Chicago · Central Time"))).toBe(true);
  });

  it("the page shows the zone and where it came from, and changes it by hand", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "tz-")), "time-zone");
    const f = fake(file);
    const port = 20000 + Math.floor(Math.random() * 20000);
    const page = start(port, "http://localhost:8080/board/", { starter: "/bin/false", phonePort: port + 1, zones: f.zones });
    closing.push(() => new Promise((ok) => page.close(ok)));
    const base = `http://127.0.0.1:${port}`;
    await until(() => fetch(`${base}/time-zone`).then((r) => r.ok, () => false));
    expect(await (await fetch(`${base}/`)).text()).toContain("Not set: UTC</b>. The first phone that opens the join page");
    // the table host reports (no Origin, as a program); a browser page elsewhere can't
    expect((await fetch(`${base}/time-zone/report`, { method: "POST", headers: { origin: "http://localhost:8080" }, body: JSON.stringify({ timeZone: "Europe/Paris" }) })).status).toBe(403);
    const r = await fetch(`${base}/time-zone/report`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ timeZone: "America/Chicago" }) });
    expect(await r.json()).toEqual({ timeZone: "America/Chicago", source: "phone" });
    expect(await (await fetch(`${base}/`)).text()).toContain("<b>Central Time (America/Chicago)</b>, from a phone at this table.");
    const chosen = await fetch(`${base}/time-zone`, { method: "POST", headers: { origin: base }, body: new URLSearchParams({ zone: "Europe/Berlin" }), redirect: "manual" });
    expect(chosen.status).toBe(303);
    const html = await (await fetch(`${base}/`)).text();
    expect(html).toContain("<b>Central European Time (Europe/Berlin)</b>, set here.");
    expect(html).toContain("Use the phones' time zone");
    expect((await fetch(`${base}/time-zone`, { method: "POST", headers: { origin: base }, body: new URLSearchParams({ zone: "Nowhere/Land" }) })).status).toBe(400);
    await fetch(`${base}/time-zone`, { method: "POST", headers: { origin: base }, body: new URLSearchParams({ zone: "auto" }), redirect: "manual" });
    expect(await (await fetch(`${base}/time-zone`)).json()).toEqual({ timeZone: "America/Chicago", source: "phone" });
  });

  it("only the table host's report goes without an Origin; every other form needs the page's own", () => {
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: undefined, path: "/time-zone/report" }, 8090)).toBe(true);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: "http://evil.example", path: "/time-zone/report" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "evil.example", origin: undefined, path: "/time-zone/report" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: undefined, path: "/time-zone" }, 8090)).toBe(false);
    expect(allowed({ method: "POST", host: "127.0.0.1:8090", origin: undefined, path: "/power" }, 8090)).toBe(false);
  });

  it("the stick lets the board's user set the time zone only, never the time, the RTC's mode or NTP", () => {
    const rules = read("scripts/iso/config/includes.chroot/etc/polkit-1/rules.d/50-game-table.rules");
    expect(rules).toContain('action.id === "org.freedesktop.timedate1.set-timezone") return polkit.Result.YES');
    expect(rules).toMatch(/set-time" \|\| [^\n]*set-local-rtc" \|\| [^\n]*set-ntp"\) return polkit\.Result\.NO/);
    expect(rules.indexOf("set-local-rtc")).toBeLessThan(rules.indexOf('subject.user !== "table"'));
    expect(read("scripts/iso/config/includes.chroot/etc/adjtime")).toMatch(/^UTC$/m); // timedated then never writes the RTC
    const session = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session");
    expect(session).toContain("export TABLE_TIME_ZONE_URL=http://127.0.0.1:8090/time-zone");
    const page = read("scripts/iso/config/includes.chroot/usr/lib/game-table-iso/computer-page.mjs");
    expect(page).toContain('run("timedatectl", ["set-timezone", name]');
    expect(page).not.toMatch(/set-local-rtc|set-time"|hwclock --systohc|--systohc/);
  });
});

describe("PhoneTimeZones (D-420)", () => {
  it("passes each zone to the page once, in order, and reports the page's answer", async () => {
    const calls: string[] = [];
    let answer = { timeZone: "UTC", source: "none" };
    const seen: unknown[] = [];
    const z = new PhoneTimeZones({
      url: "http://127.0.0.1:1/time-zone",
      onZone: (v) => seen.push(v),
      fetch: (async (url: string, init: RequestInit) => {
        calls.push(`${init.method} ${url} ${init.body ?? ""}`);
        if (init.method === "POST" && answer.source === "none") answer = { timeZone: JSON.parse(String(init.body)).timeZone, source: "phone" };
        return new Response(JSON.stringify(answer));
      }) as unknown as typeof fetch,
    });
    await z.report("America/Chicago");
    await z.report("America/Chicago");
    await z.report("bogus");
    await z.report("Europe/Berlin");
    expect(calls).toEqual([`POST http://127.0.0.1:1/time-zone/report {"timeZone":"America/Chicago"}`, `POST http://127.0.0.1:1/time-zone/report {"timeZone":"Europe/Berlin"}`]);
    expect(z.zone).toEqual({ name: "America/Chicago", source: "phone" });
    expect(seen).toEqual([{ name: "America/Chicago", source: "phone" }]);
  });
});
