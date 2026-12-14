// How a deck sends its game's intents: quiet ones (D-403) one at a time per name, the newest waiting one winning, and a
// move never overtakes a quiet intent that is still waiting (D-408): a fitting turned and then placed is placed as turned.
import { describe, expect, it } from "vitest";
import { sleep } from "./helpers.ts";
// @ts-expect-error plain browser module without type declarations
import { QUIET_GAP_MS, intentSender } from "../apps/table-host/public/shared/board-kit.js";

function wire() {
  const sent: string[] = [];
  const sendIntent = (name: string, payload: unknown) => {
    sent.push(`${name}:${JSON.stringify(payload)}`);
    return new Promise((r) => setTimeout(() => r({ ok: true }), 5)); // the table's answer, a moment later
  };
  return { sent, send: intentSender(sendIntent, ["rotate", "select"]) };
}

describe("a deck's intents", () => {
  it("quiet ones go one at a time per name; a newer one waiting replaces the older, which resolves unsent", async () => {
    const { sent, send } = wire();
    const a = send("rotate", 1);
    const b = send("rotate", 2); // waits for the first's answer and the gap
    const c = send("rotate", 3); // replaces b
    expect(await b).toEqual({ ok: true, replaced: true });
    expect(await a).toEqual({ ok: true });
    expect(await c).toEqual({ ok: true });
    expect(sent).toEqual(["rotate:1", "rotate:3"]);
  });

  it("a move goes after the quiet intents still waiting, in the order the game sent them", async () => {
    const { sent, send } = wire();
    void send("rotate", 0);
    await sleep(10);
    void send("rotate", 90); // inside the gap: waits
    void send("select", "elbow"); // a name of its own: goes at once
    expect(await send("place", {})).toEqual({ ok: true });
    expect(sent).toEqual(["rotate:0", 'select:"elbow"', "rotate:90", "place:{}"]);
    // Nothing goes twice once the gap is over.
    await sleep(QUIET_GAP_MS + 30);
    expect(sent.length).toBe(4);
  });
});
