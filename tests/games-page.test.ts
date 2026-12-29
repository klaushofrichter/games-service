// The installed table's page for the game key (D-516): who may use it. What it does is in tests/game-key-page.test.ts (the
// part it shares with the USB stick) and scripts/e2e/game_key_page.py (the starter, the board and a phone).
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { computerPageOf } from "../apps/table-host/src/table.ts";
import { allowed, gamesPage, type GamesPage } from "../scripts/package/games-page.ts";

let page: GamesPage | null = null;
afterEach(() => page?.close());

describe("the page for the game key on an installed table (D-516)", () => {
  it("answers this computer's own address only, and takes forms only from itself", () => {
    expect(allowed({ method: "GET", host: "localhost:5000" }, 5000)).toBe(true);
    expect(allowed({ method: "GET", host: "evil.example:5000" }, 5000)).toBe(false);
    expect(allowed({ method: "POST", host: "localhost:5000", origin: "http://localhost:5000" }, 5000)).toBe(true);
    for (const origin of [undefined, "null", "http://localhost:8080", "https://evil.example"]) expect(allowed({ method: "POST", host: "localhost:5000", origin }, 5000)).toBe(false);
  });
  it("starts the table again once, however often it is asked, and says when it is back", async () => {
    let starts = 0, back = (_: boolean) => {};
    page = await gamesPage({ starter: { program: ["/bin/true"], options: [] }, board: "http://localhost:8080/board/", restart: () => (starts++, new Promise((ok) => (back = ok))) });
    const origin = page.url.slice(0, -1), tap = () => fetch(`${page!.url}games/restart`, { method: "POST", headers: { origin }, redirect: "manual" });
    expect((await tap()).headers.get("location")).toBe("/restarting");
    await tap();
    expect(starts).toBe(1);
    const table = async () => (await fetch(`${page!.url}table`)).json();
    expect(await table()).toEqual({ up: false, failed: false });
    back(true);
    await new Promise((ok) => setTimeout(ok, 20));
    expect(await table()).toEqual({ up: true, failed: false });
  });
  it("is in every package, and told to the board as the private games' page", () => {
    const build = readFileSync(new URL("../scripts/package/build.ts", import.meta.url), "utf8");
    for (const f of ["scripts/package/games-page.ts", "game-key-page.mjs"]) expect(build).toContain(f);
    expect(computerPageOf("http://localhost:5000/", "Private games", true)).toEqual({ url: "http://localhost:5000/", label: "Private games", games: true });
    expect(computerPageOf("http://localhost:5000/", "Wi-Fi")).toEqual({ url: "http://localhost:5000/", label: "Wi-Fi" });
  });
});
