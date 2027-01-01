// The remote players' service worker (apps/cloud/public/remote-sw.js): which requests it sends to the table. The
// website's own pages opened in the window stay the website's (D-346); any other page under the table's paths opened
// there, such as the deck's Terms in a new tab during remote play, goes to the table (D-357).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(import.meta.dirname, "..", "apps", "cloud", "public", "remote-sw.js"), "utf8");

/** The worker's fetch handler, in a sandbox: whether it answers a request itself (to send it to the table). */
function worker() {
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f), location: { origin: "https://games.example" }, clients: { get: async () => null, matchAll: async () => [] } };
  runInNewContext(source, { self, URL, Map, Response, MessageChannel, TextEncoder, setTimeout, clearTimeout });
  return (path: string, navigate: boolean) => {
    let routed = false;
    handlers.fetch({
      request: { url: `https://games.example${path}`, mode: navigate ? "navigate" : "cors", destination: navigate ? "document" : "", method: "GET" },
      respondWith: (p: Promise<unknown>) => ((routed = true), p.catch(() => {})),
    });
    return routed;
  };
}

describe("the remote service worker", () => {
  const routes = worker();
  it("leaves the website's own pages alone when opened in the window (D-346)", () => {
    for (const p of ["/games", "/games/", "/games/skat", "/games/ge150-pro/", "/games/holdem/faq"]) expect(routes(p, true), p).toBe(false);
    for (const p of ["/", "/terms", "/site/x.css"]) expect(routes(p, true), p).toBe(false);
  });

  it("sends the table's pages opened in the window to the table, such as the deck's Terms in a new tab (D-357)", () => {
    for (const p of ["/deck/terms.html", "/deck/", "/board/", "/games/skat/board.js"]) expect(routes(p, true), p).toBe(true);
  });

  it("sends the frames' requests to the table, also under /games", () => {
    for (const p of ["/games/skat/board.js", "/games/skat/assets/a.png", "/api/v1/state", "/qr.svg", "/games/skat"]) expect(routes(p, false), p).toBe(true);
  });
});
