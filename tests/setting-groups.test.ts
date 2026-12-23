// Setting groups (D-436): a manifest's settings in groups with a heading each. The manifest is checked (a group starts
// once, its settings stay together, titles differ), every setting of a group gets the whole group, the board finds
// where headings go, and the phone's Rules sheet gets each setting's group title.
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { manifestSchema, resolveSettingGroups } from "../packages/protocol/src/index.ts";
import { groupHeads } from "../apps/table-host/public/board/setting-groups.js";
import { testHost } from "./helpers.ts";

const base = {
  id: "tiny",
  name: "Tiny",
  version: "1.0.0",
  sdk: "^0.1",
  players: { min: 1, max: 4 },
  turnModel: "sequential",
  seatLayouts: [2, 4],
  edges: ["north", "south"],
};
const bool = (key: string, group?: unknown) => ({ key, type: "bool", default: false, ...(group === undefined ? {} : { group }) });
const SOLO = { id: "solo", title: "Solo", note: "One player alone." };
const MULTI = { id: "multi", title: "Multiplayer" };
const parse = (settings: unknown[]) => manifestSchema.safeParse({ ...base, settings });
const messages = (settings: unknown[]) => {
  const r = parse(settings);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("setting groups in the manifest (D-436)", () => {
  it("gives every setting of a group the whole group; settings before the first group have none", () => {
    const m = manifestSchema.parse({
      ...base,
      settings: [bool("rules"), bool("layout", SOLO), bool("undo", "solo"), bool("claim", MULTI), bool("turn"), bool("auto", "multi"), bool("seed", { id: "general", title: "General" })],
    });
    expect(m.settings.map((s) => [s.key, s.group?.id])).toEqual([
      ["rules", undefined],
      ["layout", "solo"],
      ["undo", "solo"],
      ["claim", "multi"],
      ["turn", "multi"],
      ["auto", "multi"],
      ["seed", "general"],
    ]);
    expect(m.settings[2].group).toEqual(SOLO);
    expect(m.settings[0]).not.toHaveProperty("group");
  });

  it("reads its own result again unchanged, and a game without groups as before", () => {
    const once = manifestSchema.parse({ ...base, settings: [bool("a"), bool("b", SOLO), bool("c"), bool("d", MULTI)] });
    expect(manifestSchema.parse(once).settings).toEqual(once.settings);
    const plain = manifestSchema.parse({ ...base, settings: [bool("a"), bool("b")] });
    expect(plain.settings).toEqual([bool("a"), bool("b")]);
    expect(manifestSchema.parse({ ...base }).settings).toEqual([]);
  });

  it("lets a later setting repeat its group's object", () => {
    expect(messages([bool("a", SOLO), bool("b", { ...SOLO })])).toEqual([]);
  });

  it("refuses a group started twice, settings apart, an unknown id, a title twice, a changed object", () => {
    expect(messages([bool("a", SOLO), bool("b", MULTI), bool("c", "solo")])[0]).toMatch(/c: the settings of group "solo" must stay together/);
    expect(messages([bool("a", SOLO), bool("b", MULTI), bool("c", SOLO)])[0]).toMatch(/must stay together/);
    expect(messages([bool("a"), bool("b", "solo")])[0]).toMatch(/b: group "solo" is not started here/);
    expect(messages([bool("a", SOLO), bool("b", { id: "alone", title: "Solo" })])[0]).toMatch(/the title "Solo" is group "solo"'s already/);
    expect(messages([bool("a", SOLO), bool("b", { ...SOLO, title: "Alone" })])[0]).toMatch(/group "solo" is started once/);
  });

  it("refuses a group without a title, a long title or note, an id that is not a word", () => {
    for (const g of [{ id: "solo" }, { id: "solo", title: "" }, { id: "solo", title: "x".repeat(61) }, { id: "solo", title: "Solo", note: "x".repeat(301) }, { id: "so lo", title: "Solo" }, "", "1st"])
      expect(parse([bool("a", g)]).success, JSON.stringify(g)).toBe(false);
  });

  it("gives AI options no groups", () => {
    const m = manifestSchema.parse({ ...base, ai: { supported: true, options: [bool("level", SOLO)] } });
    expect(m.ai.options[0]).not.toHaveProperty("group");
  });

  it("resolves a list on its own", () => {
    expect(resolveSettingGroups([{ key: "a" }, { key: "b", group: SOLO }, { key: "c" }])).toEqual([{ key: "a" }, { key: "b", group: SOLO }, { key: "c", group: SOLO }]);
  });
});

describe("where the board draws headings (D-436)", () => {
  const solo = SOLO;
  const multi = MULTI;
  it("puts one above the first setting of each group, none for settings without one", () => {
    expect(groupHeads([{}, { group: solo }, { group: solo }, { group: multi }, { group: multi }])).toEqual([null, solo, null, multi, null]);
    expect(groupHeads([{}, {}])).toEqual([null, null]);
  });

  it("goes with the settings shown: a group cut to its later settings still has its heading", () => {
    expect(groupHeads([{ group: multi }])).toEqual([multi]);
  });

  it("keeps a field without a group in the one before (New AI players names its group on its first field, D-392)", () => {
    const ai = { id: "new-ai", title: "New AI players" };
    expect(groupHeads([{ group: solo }, { group: ai }, {}, {}])).toEqual([solo, ai, null, null]);
  });
});

describe("the phone's Rules sheet (D-436)", () => {
  let t: Awaited<ReturnType<typeof testHost>> | null = null;
  afterEach(async () => {
    await t?.close();
    t = null;
  });

  it("lists the settings at this table with their group's title", async () => {
    t = await testHost({ gamesDir: join(import.meta.dirname, "fixtures", "setting-groups"), showTestGames: true });
    await t.joinDeck("Ann");
    await t.ok("POST", "/game/select", { gameId: "lantern", settings: { layout: "dragon" } });
    const shown = (await t.ok("GET", "/state")).game.settingsShown;
    expect(shown.map((s: { label: string; group?: string }) => [s.label, s.group])).toEqual([
      ["Rules", undefined],
      ["Layout", "Solo"],
      ["The dragon's pearl", "Solo"],
      ["Time to claim a discard", "Multiplayer"],
      ["Time per turn", "Multiplayer"],
      ["Draw automatically", "Multiplayer"],
      ["Deal number", "General"],
    ]);
    expect(shown[0]).not.toHaveProperty("group");
    // Choices read as their labels; a switch and a number keep their value (the phone shows On/Off and the number).
    expect(shown.map((s: { text?: string }) => s.text)).toEqual(["Hong Kong", "Dragon", undefined, "5 seconds", "No limit", undefined, undefined]);
    expect(shown[3].value).toBe("5");
    expect(shown[5]).toEqual({ label: "Draw automatically", value: false, group: "Multiplayer" });
    // The games list carries the groups to the board.
    const lantern = (await t.ok("GET", "/games")).find((g: { id: string }) => g.id === "lantern");
    expect(lantern.settings[1].group).toEqual({ id: "solo", title: "Solo", note: "One player alone at the board." });
    await t.ok("POST", "/game/select", { gameId: "plain-lantern" });
    const plain = (await t.ok("GET", "/state")).game.settingsShown;
    expect(plain.some((s: object) => "group" in s)).toBe(false);
    // A setting that doesn't apply is left out, as on the board (D-449): the pearl belongs to the dragon.
    expect(plain.map((s: { label: string }) => s.label)).not.toContain("The dragon's pearl");
  });
});
