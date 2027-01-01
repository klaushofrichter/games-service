// A game everybody plays at once, with AI players and timers, on a Table Host. It is Roulette (tests/games, D-570); the
// game's own tests are in minor-games.
import { describe, expect, it } from "vitest";
import { sleep, testHost } from "./helpers.ts";

describe("everybody at once, through the table host", () => {
  it("lets six AI players bet at the same time, not one after another (D-150)", async () => {
    // With one second's pause before each AI move, six AIs in a row (a bet and Done each) would need about 12 s;
    // at the same time they are done in about 2, well inside the 5 s to bet.
    const t = await testHost({ aiDelayMs: 1000, allowNoLocalPlayer: true });
    try {
      await t.ok("POST", "/layout", { seats: 6 });
      for (let k = 0; k < 6; k++) await t.ok("POST", "/ai", {});
      await t.ok("POST", "/game/select", { gameId: "roulette", settings: { rounds: 1, bettingSeconds: 5, resultSeconds: 2 } });
      await t.ok("POST", "/game/start");
      const t0 = Date.now();
      let board: any;
      for (;;) {
        board = await t.ok("GET", "/game/board");
        if (board.view.phase === "result" || Date.now() - t0 > 8000) break;
        await sleep(100);
      }
      expect(board.view.phase).toBe("result");
      const staked = Object.values(board.view.last.results as Record<string, { staked: number }>).map((x) => x.staked);
      expect(staked).toHaveLength(6);
      expect(staked.every((x) => x > 0)).toBe(true);
      expect(Date.now() - t0).toBeLessThan(4500); // everyone said Done before the timer ran out
    } finally {
      await t.close();
    }
  });

  it("AI players keep playing after a timer moves the game on", async () => {
    const t = await testHost();
    try {
      const a = await t.joinDeck("Ann");
      await t.ok("POST", "/ai", {});
      await t.ok("POST", "/game/select", { gameId: "roulette", settings: { rounds: 2, bettingSeconds: 5, resultSeconds: 2 } });
      await a.request("lobby", "ready", { ready: true });
      await t.ok("POST", "/game/start");
      await a.waitView((v) => v.view.phase === "betting");
      await a.request("game", "intent", { name: "done" });
      await a.waitView((v) => v.view.round === 2 && v.view.phase === "betting", );
      await a.request("game", "intent", { name: "done" });
      // round 2 was opened by the result timer; the AI must still act for the wheel to spin early
      const r2 = await a.waitView((v) => v.view.round === 2 && v.view.phase === "result");
      expect(r2.view.last.round).toBe(2);
    } finally {
      await t.close();
    }
  });
});
