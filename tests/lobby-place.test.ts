// The lobby's order (D-425): a manifest's `lobby`, else the platform's defaults for showcase games, else standard.
import { describe, expect, it } from "vitest";
import { LOBBY_DEFAULTS, lobbyPlace, manifestSchema } from "../packages/protocol/src/index.ts";

const base = { id: "x", name: "X", version: "1", sdk: "^0.1", players: { min: 1, max: 2 }, turnModel: "sequential", seatLayouts: [2], edges: ["north", "south"] };

describe("lobbyPlace (D-425)", () => {
  it("takes the manifest's field, accepts only the three places, and keeps manifests without it valid", () => {
    expect(lobbyPlace(manifestSchema.parse({ ...base, lobby: "featured" }))).toBe("featured");
    expect(lobbyPlace(manifestSchema.parse({ ...base, lobby: "example" }))).toBe("example");
    expect(lobbyPlace(manifestSchema.parse(base))).toBe("standard");
    expect(() => manifestSchema.parse({ ...base, lobby: "top" })).toThrow();
  });

  it("features the showcase games until their manifests say otherwise", () => {
    expect(LOBBY_DEFAULTS).toMatchObject({ "copper-pipes": "featured", "nebula-express": "featured" });
    expect(lobbyPlace({ id: "copper-pipes" })).toBe("featured");
    expect(lobbyPlace({ id: "copper-pipes", lobby: "standard" })).toBe("standard");
  });
});
