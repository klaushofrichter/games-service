// The table follows the computer's address on its network (D-415): an address that appears, changes or goes reaches
// the board's QR code and local address without a restart; without any address the board shows no 127.0.0.1 QR code.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { usable, watchLan } from "../apps/table-host/src/lan.ts";
import { Deck, testHost, until } from "./helpers.ts";

let t: Awaited<ReturnType<typeof testHost>> | undefined;
let board: Deck | undefined;
afterEach(async () => {
  board?.close();
  board = undefined;
  await t?.close();
  t = undefined;
});

describe("the computer's address (D-415)", () => {
  it("only an address phones can reach counts", () => {
    for (const a of ["192.168.1.40", "10.0.2.15", "172.20.1.2"]) expect(usable(a)).toBe(true);
    for (const a of [null, undefined, "", "127.0.0.1", "0.0.0.0", "169.254.3.4", "fe80::1"]) expect(usable(a)).toBe(false);
  });

  it("watchLan reports each change once: an address appears, changes, goes", async () => {
    let now: string | null = null;
    const seen: (string | null)[] = [];
    const stop = watchLan(async () => now, (a) => seen.push(a), 10);
    await until(() => seen.length === 1);
    now = "192.168.1.40";
    await until(() => seen.length === 2);
    now = "10.0.0.7";
    await until(() => seen.length === 3);
    now = null;
    await until(() => seen.length === 4);
    await new Promise((ok) => setTimeout(ok, 50));
    stop();
    expect(seen).toEqual([null, "192.168.1.40", "10.0.0.7", null]);
  });
});

describe("the board follows the address (D-415)", () => {
  it("no network at the start: no usable QR code, then the Wi-Fi's address on the board without a restart", async () => {
    let now: string | null = null;
    t = await testHost({ lanAddress: async () => now, lanPollMs: 20 });
    const s0 = await t.ok("GET", "/state");
    expect(s0.noNetwork).toBe(true);
    board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
    await board.waitState((s) => s.noNetwork === true);

    now = "192.168.1.40";
    const s1 = await board.waitState((s) => s.joinUrl.startsWith("http://192.168.1.40:"));
    expect(s1.noNetwork).toBeUndefined();
    expect(s1.joinUrl).toMatch(/^http:\/\/192\.168\.1\.40:\d+\/j\/\w+$/);
    // the QR code the board loads holds that address (the join code stays the same)
    const code = s0.joinUrl.split("/").pop();
    expect(s1.joinUrl.split("/").pop()).toBe(code);

    now = "10.0.0.7"; // another network
    await board.waitState((s) => s.joinUrl.startsWith("http://10.0.0.7:"));
    now = null; // the network goes
    const s3 = await board.waitState((s) => s.noNetwork === true);
    expect(s3.joinUrl).toMatch(/^http:\/\/127\.0\.0\.1:/);
  });

  it("PUBLIC_URL as given is kept: never followed", async () => {
    let asked = 0;
    t = await testHost({ publicUrl: "http://table.example:8080", lanAddress: async () => (asked++, "192.168.1.40"), lanPollMs: 10 });
    await new Promise((ok) => setTimeout(ok, 60));
    const s = await t.ok("GET", "/state");
    expect(s.joinUrl.startsWith("http://table.example:8080/j/")).toBe(true);
    expect(s.noNetwork).toBeUndefined();
    expect(asked).toBe(0);
  });

  it("the board draws no QR code without a network: it says so, and offers the computer's page where there is one", () => {
    const js = readFileSync(join(import.meta.dirname, "..", "apps", "table-host", "public", "board", "board.js"), "utf8");
    const panel = js.slice(js.indexOf("function joinPanel()"), js.indexOf("function joinPanel()") + 1500);
    expect(panel).toMatch(/if \(offNetwork\(\)[^\n]*return `<aside class="join no-network"[^`]*\$\{noNetworkNote\(\)\}/);
    expect(panel.indexOf("offNetwork()")).toBeLessThan(panel.indexOf("qr.svg"));
    const note = js.slice(js.indexOf("function noNetworkNote()"), js.indexOf("function joinPanel()"));
    expect(note).toContain("This computer is not on a network");
    expect(note).toContain("Advanced › This computer");
    expect(note).not.toContain("qr.svg");
    // and the join window during a game
    const big = js.slice(js.indexOf("function openJoinCode()"), js.indexOf("function openJoinCode()") + 900);
    expect(big).toMatch(/if \(offNetwork\(\)\) return setPanel/);
  });
});
