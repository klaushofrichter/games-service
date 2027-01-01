// Private games on an installed table (D-516): a page of this computer, as the USB stick has one (D-417), for the game
// key: pasted or typed here, or sent from a phone by a one-time code. The board opens it in its own window (Settings, or
// Advanced › This computer) and it leads back. It answers on this computer only, for its own forms only; the phone's
// page answers on the network, only while its code is shown. The starter (launch.ts) runs it beside the table.
import { createServer } from "node:http";
import QRCode from "qrcode";
// (The part shared with the stick, at the same place in a package's runtime as in a checkout.)
// @ts-expect-error: a plain ES module without types (it runs on the stick, too)
import { back, esc, gamesControl, gamesPart, gamesSection, lanAddress, WATCH_SCRIPT } from "../iso/config/includes.chroot/usr/lib/game-table-iso/game-key-page.mjs";

/** Only this page's own address (no DNS rebinding), and forms only from this page (no CSRF). */
export function allowed(q: { method?: string; host?: string; origin?: string }, port: number): boolean {
  const own = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!own.includes(String(q.host ?? "").toLowerCase())) return false;
  return q.method === "GET" || (q.method === "POST" && own.some((h) => q.origin === `http://${h}`));
}

const STYLE = `:root{--bg:#14211b;--panel:#1d3027;--ink:#f3ead8;--soft:#c9bfa9;--accent:#d9a441;--line:#35503f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:20px/1.45 system-ui,sans-serif}
main{max-width:900px;margin:0 auto;padding:32px 20px 80px}h1{font-size:34px;margin:0}h2{display:none}
.top{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:22px}
a,button{font:inherit}button,.btn{background:var(--accent);color:#1b1408;border:0;border-radius:12px;padding:12px 22px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}
button.quiet,a.quiet-link{background:transparent;color:var(--ink);border:2px solid var(--line)}.faint{color:var(--soft);font-size:.85em}
.msg{background:var(--panel);border-left:6px solid var(--accent);padding:12px 16px;border-radius:8px;margin:16px 0}
.net{display:flex;gap:14px;align-items:center;flex-wrap:wrap;background:var(--panel);border:2px solid var(--line);border-radius:12px;padding:12px 14px;margin:14px 0}
.net.on{border-color:var(--accent)}.net .name{flex:1 1 260px;font-weight:600;overflow-wrap:anywhere}
input.pw{font:inherit;padding:10px 12px;border-radius:10px;border:2px solid var(--line);background:#0e1813;color:var(--ink);min-width:0;flex:1 1 220px}
ul{padding-left:22px;margin:6px 0}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}`;
const html = (body: string, script = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private games · Game Table</title><style>${STYLE}</style></head><body><main>${body}</main>${script ? `<script>${script}</script>` : ""}</body></html>`;

/** Shown while the table starts again: it opens the board as soon as that answers. */
const waitScript = (board: string) => `const look = async () => {
  const s = await fetch("/table").then((r) => r.json()).catch(() => ({}));
  if (s.up) return void (location.href = ${JSON.stringify(board)});
  if (s.failed) return void (document.querySelector("p").textContent = "The table did not start again. Close its window on this computer and start Game Table once more.");
  setTimeout(look, 700);
};
look();`;

export interface GamesPage { url: string; close: () => void }
/**
 * Start the page on a free port of this computer. `starter`: how to run the starter's commands (what comes
 * before the command, and after it); `restart`: start the table again with the games there are now, true once it answers.
 */
export async function gamesPage(o: { starter: { program: string[]; options: string[] }; board: string; restart: () => Promise<boolean>; env?: NodeJS.ProcessEnv }): Promise<GamesPage> {
  let table: { up: boolean; failed: boolean } = { up: true, failed: false };
  /** Begins at once and goes on by itself; the page asks /table how far it is. */
  const restartTable = async () => {
    if (!table.up && !table.failed) return true; // on its way already
    table = { up: false, failed: false };
    void o.restart().then((up) => (table = { up, failed: !up }), () => (table = { up: false, failed: true }));
    return true;
  };
  const place = "this computer";
  // An address set by hand (PUBLIC_URL: with a VPN the default route is the wrong one) is the phones' here as well.
  const address = async () => { try { return new URL(o.env?.PUBLIC_URL ?? "").hostname; } catch { return lanAddress(); } };
  const games = gamesControl({ address, starter: o.starter, env: o.env ?? process.env, phonePort: 0, restartTable, place, qrSvg: (url: string) => QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } }) });
  let port = 0;
  const server = createServer(async (req, res) => {
    const send = (code: number, type: string, text: string, headers = {}) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "same-origin", ...headers }), void res.end(text));
    const url = new URL(req.url ?? "/", "http://x");
    if (!allowed({ method: req.method, host: req.headers.host, origin: req.headers.origin }, port)) return send(403, "text/plain", "not from this page");
    try {
      const page = (body: string, script?: string) => send(200, "text/html; charset=utf-8", html(body, script));
      if (req.method === "GET") {
        if (url.pathname === "/status") return send(200, "application/json", JSON.stringify(games.watch()));
        if (url.pathname === "/table") return send(200, "application/json", JSON.stringify(table));
        if (url.pathname === "/restarting") return page(`<h1>The table starts again</h1><p class="faint">With the games there are now. The board opens by itself in a moment.</p>`, waitScript(o.board));
        if (url.pathname !== "/") return send(404, "text/plain", "not found");
        const message = url.searchParams.get("m") ?? "";
        const section = gamesSection(await games.state(), { confirm: url.searchParams.get("confirm") ?? "", place, keep: "The key and the games are kept on this computer." });
        return page(`<div class="top"><h1>Private games</h1><a class="btn" href="${esc(o.board)}">Back to the board</a></div>${message ? `<div class="msg">${esc(message)}</div>` : ""}${section}`, WATCH_SCRIPT);
      }
      let text = "";
      for await (const c of req) if ((text += c).length > 8192) return send(413, "text/plain", "too long");
      const go = (location: string) => send(303, "text/plain", "", { location });
      if (url.pathname === "/games/restart") return await restartTable(), games.restarted(), go("/restarting");
      const said: string | undefined = await games.post(url.pathname, Object.fromEntries(new URLSearchParams(text)));
      if (said === undefined) return send(404, "text/plain", "not found");
      return go(table.up ? back(said, gamesPart(url.pathname, said)) : "/restarting"); // (forgetting the key's games starts the table again)
    } catch (e) {
      console.error(`private games: ${req.method} ${url.pathname}: ${(e as Error).message}`);
      return send(500, "text/plain", "Something went wrong on this page. Go back and try again.");
    }
  });
  await new Promise<void>((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok));
  port = (server.address() as { port: number }).port;
  return { url: `http://localhost:${port}/`, close: () => (games.close(), server.close(), server.closeAllConnections()) };
}
