// The lobby's order (D-425): a manifest's `lobby`, else the platform's defaults for showcase games, else standard.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOBBY_DEFAULTS, lobbyPlace, manifestSchema } from "../packages/protocol/src/index.ts";

const base = { id: "x", name: "X", version: "1", sdk: "^0.1", players: { min: 1, max: 2 }, turnModel: "sequential", seatLayouts: [2], edges: ["north", "south"] };

describe("lobbyPlace (D-425)", () => {
  it("takes the manifest's field, accepts only the three places, and keeps manifests without it valid", () => {
    expect(lobbyPlace(manifestSchema.parse({ ...base, lobby: "featured" }))).toBe("featured");
    expect(lobbyPlace(manifestSchema.parse({ ...base, lobby: "example" }))).toBe("example");
    expect(lobbyPlace(manifestSchema.parse(base))).toBe("standard");
    expect(() => manifestSchema.parse({ ...base, lobby: "top" })).toThrow();
  });

  it("accepts \"preview\", an experiment for tables started with scripts/local-table.sh (D-426)", () => {
    expect(lobbyPlace(manifestSchema.parse({ ...base, lobby: "preview" }))).toBe("preview");
  });

  it("features the showcase games until their manifests say otherwise", () => {
    expect(LOBBY_DEFAULTS).toMatchObject({ "copper-pipes": "featured", "nebula-express": "featured" });
    expect(lobbyPlace({ id: "copper-pipes" })).toBe("featured");
    expect(lobbyPlace({ id: "copper-pipes", lobby: "standard" })).toBe("standard");
  });
});

describe("where local previews show (D-426)", () => {
  const read = (f: string) => readFileSync(join(import.meta.dirname, "..", f), "utf8");
  it("scripts/local-table.sh shows them unless SHOW_PREVIEW_GAMES says otherwise", () => {
    expect(read("scripts/local-table.sh")).toMatch(/^export SHOW_PREVIEW_GAMES="\$\{SHOW_PREVIEW_GAMES:-1\}"/m);
  });
  it("the table reads SHOW_PREVIEW_GAMES=1 only; the packages, Windows, Docker and the mini PC never turn it on", () => {
    expect(read("apps/table-host/src/main.ts")).toContain('showPreviewGames: env.SHOW_PREVIEW_GAMES === "1"');
    expect(read("scripts/package/launch.ts")).toContain('SHOW_PREVIEW_GAMES: "0"');
    expect(read("scripts/windows/game-table.ps1")).toContain('$env:SHOW_PREVIEW_GAMES = "0"');
    for (const f of ["deploy/local/docker-compose.yml", "deploy/table-pc/env.example", "scripts/iso/config/includes.chroot/usr/lib/game-table-iso/session"])
      expect(read(f), f).not.toMatch(/SHOW_PREVIEW_GAMES\W*1/);
  });
});
