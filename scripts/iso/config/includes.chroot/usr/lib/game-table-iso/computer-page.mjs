// Game Table's USB stick (D-414): the page of this computer that the board links to (Advanced › This computer,
// TABLE_COMPUTER_PAGE): choose a Wi-Fi network and type its password once (NetworkManager keeps it on the stick's memory
// partition), the keyboard's layout, power off and restart, and back to the board.
//   node computer-page.mjs --port 8090 --board http://localhost:8080/board/
// Only on 127.0.0.1, for the board's own browser: requests must name this page as their host, and a form sent to it
// must come from it (Origin), so no other page, in this browser or on the network, can use it. No dependencies: the
// Node.js of the table's package runs it; NetworkManager does the work through nmcli (its polkit rule allows the
// user "table"), logind powers off.
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** Keyboard layouts offered (X keyboard names); the first is the image's default. */
export const LAYOUTS = [
  ["us", "English (US)"],
  ["gb", "English (UK)"],
  ["de", "Deutsch"],
  ["ch", "Schweiz"],
  ["at", "Österreich"],
  ["fr", "Français"],
  ["be", "Belgique"],
  ["es", "Español"],
  ["it", "Italiano"],
  ["nl", "Nederlands"],
  ["dk", "Dansk"],
  ["se", "Svenska"],
  ["no", "Norsk"],
  ["fi", "Suomi"],
  ["pl", "Polski"],
  ["pt", "Português"],
  ["jp", "日本語"],
];

/** One line of `nmcli -t` output into its fields: ':' separates them, '\:' and '\\' are a field's own characters. */
export function splitTerse(line) {
  const out = [];
  let cur = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "\\" && i + 1 < line.length) cur += line[++i];
    else if (c === ":") (out.push(cur), (cur = ""));
    else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list` as networks: one per name (the strongest), hidden ones
 * (no name) left out, the one in use first, then by signal.
 */
export function parseWifiList(text) {
  const best = new Map();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [inUse, ssid, signal, security] = splitTerse(line);
    if (!ssid) continue;
    const n = { ssid, signal: Number(signal) || 0, secure: !!security && security !== "--", security: security === "--" ? "" : security, inUse: inUse === "*" };
    const had = best.get(ssid);
    if (!had || n.inUse || (!had.inUse && n.signal > had.signal)) best.set(ssid, n);
  }
  return [...best.values()].sort((a, b) => Number(b.inUse) - Number(a.inUse) || b.signal - a.signal || a.ssid.localeCompare(b.ssid));
}

/** `nmcli -t -f NAME,TYPE connection show` as the saved Wi-Fi networks' names. */
export function parseSavedWifi(text) {
  return text
    .split("\n")
    .map(splitTerse)
    .filter(([name, type]) => name && type === "802-11-wireless")
    .map(([name]) => name);
}

/** Whether a request may use this page: its Host is this page, and a form comes from this page (CSRF, DNS rebinding). */
export function allowed({ method, host, origin }, port) {
  const own = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!own.includes(String(host ?? "").toLowerCase())) return false;
  if (method === "GET" || method === "HEAD") return true;
  return own.some((h) => origin === `http://${h}`);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function run(cmd, args, timeout = 30000) {
  return new Promise((done) => {
    execFile(cmd, args, { timeout, encoding: "utf8", env: { ...process.env, LC_ALL: "C" } }, (err, stdout, stderr) => done({ ok: !err, out: stdout ?? "", err: (stderr || err?.message || "").trim() }));
  });
}

const keyboardFile = join(homedir(), ".config", "game-table-iso", "keyboard");

async function status() {
  const dev = await run("nmcli", ["-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device"]);
  const devices = dev.out.split("\n").filter(Boolean).map(splitTerse).map(([device, type, state, connection]) => ({ device, type, state, connection }));
  const wifiDevice = devices.find((d) => d.type === "wifi");
  const addr = await run("hostname", ["-I"]);
  const list = wifiDevice ? parseWifiList((await run("nmcli", ["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "auto"])).out) : [];
  const saved = parseSavedWifi((await run("nmcli", ["-t", "-f", "NAME,TYPE", "connection", "show"])).out);
  const layout = (await readFile(keyboardFile, "utf8").catch(() => "")).trim() || LAYOUTS[0][0];
  // The memory partition (make-persistence's last word at this start), and whether live-boot uses one now.
  const memoryLog = (await readFile("/run/game-table-persistence.log", "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
  const mounts = await readFile("/proc/mounts", "utf8").catch(() => "");
  const memory = { on: /\/run\/live\/persistence\//.test(mounts), last: memoryLog.at(-1) ?? "" };
  return { memory, devices: devices.filter((d) => d.type === "ethernet" || d.type === "wifi"), wifiDevice, list, saved, addresses: addr.out.trim().split(/\s+/).filter((a) => a && !a.includes(":")), layout };
}

function page(s, board, message) {
  const conn = s.devices.map((d) => `<li><b>${d.type === "wifi" ? "Wi-Fi" : "Ethernet"}</b> (${esc(d.device)}): ${esc(d.state)}${d.connection && d.connection !== "--" ? `, ${esc(d.connection)}` : ""}</li>`).join("") || "<li>No network adapter found.</li>";
  const nets = !s.wifiDevice
    ? `<p class="faint">This computer has no Wi-Fi adapter that works with this stick. Ethernet works with a cable, nothing to set.</p>`
    : s.list.length
      ? s.list
          .map(
            (n) => `<form method="post" action="/connect" class="net${n.inUse ? " on" : ""}">
        <input type="hidden" name="ssid" value="${esc(n.ssid)}">
        <div class="name">${esc(n.ssid)} <span class="faint">${n.signal}%${n.secure ? " · 🔒" : " · open"}${n.inUse ? " · connected" : ""}${s.saved.includes(n.ssid) ? " · saved" : ""}</span></div>
        ${n.inUse ? "" : `${n.secure && !s.saved.includes(n.ssid) ? `<input class="pw" name="password" type="password" autocomplete="off" placeholder="Password" minlength="8" required>` : ""}<button>Connect</button>`}
      </form>`,
          )
          .join("")
      : `<p class="faint">No Wi-Fi networks found yet. <a href="/">Look again</a></p>`;
  const saved = s.saved.length
    ? `<h2>Saved networks</h2>${s.saved.map((n) => `<form method="post" action="/forget" class="net"><input type="hidden" name="name" value="${esc(n)}"><div class="name">${esc(n)}</div><button class="quiet">Forget</button></form>`).join("")}`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>This computer · Game Table</title>
<style>
:root{--bg:#14211b;--panel:#1d3027;--ink:#f3ead8;--soft:#c9bfa9;--accent:#d9a441;--line:#35503f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:20px/1.4 system-ui,sans-serif}
main{max-width:980px;margin:0 auto;padding:24px 16px 360px}h1{font-size:34px;margin:0 0 4px}h2{font-size:24px;margin:28px 0 8px}
.top{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
a,button{font:inherit}button,.btn{background:var(--accent);color:#1b1408;border:0;border-radius:12px;padding:12px 22px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}
button.quiet{background:transparent;color:var(--ink);border:2px solid var(--line)}
.faint{color:var(--soft);font-size:.85em}.msg{background:var(--panel);border-left:6px solid var(--accent);padding:12px 16px;border-radius:8px;margin:16px 0}
.net{display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:var(--panel);border:2px solid var(--line);border-radius:12px;padding:12px 14px;margin:8px 0}
.net.on{border-color:var(--accent)}.net .name{flex:1 1 260px;font-weight:600;overflow-wrap:anywhere}
input.pw,select{font:inherit;padding:10px 12px;border-radius:10px;border:2px solid var(--line);background:#0e1813;color:var(--ink);min-width:0;flex:1 1 220px}
ul{padding-left:22px;margin:6px 0}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
#osk{position:fixed;left:0;right:0;bottom:0;background:#0b130f;border-top:2px solid var(--line);padding:8px;display:none;touch-action:manipulation}
#osk.open{display:block}#osk .r{display:flex;gap:6px;justify-content:center;margin:6px 0}
#osk button{flex:1 1 0;max-width:72px;padding:14px 0;border-radius:10px;background:var(--panel);color:var(--ink);font-weight:500}
#osk button.wide{max-width:160px;flex:2 1 0}#osk button.on{background:var(--accent);color:#1b1408}
</style></head><body><main>
<div class="top"><div><h1>This computer</h1><div class="faint">Game Table on a USB stick</div></div><a class="btn" href="${esc(board)}">Back to the board</a></div>
${message ? `<div class="msg">${esc(message)}</div>` : ""}
<h2>Network</h2><ul>${conn}</ul>${s.addresses.length ? `<div class="faint">Address: ${s.addresses.map(esc).join(", ")}</div>` : ""}
<h2>Wi-Fi</h2><p class="faint">Choose a network and type its password once: it is kept on the stick and used at every start. Phones must be on the same network to join.</p>
${nets}
${saved}
<h2>Memory</h2><p>${s.memory.on ? "On: the table's data and the Wi-Fi networks are kept on the stick." : "Off: nothing is kept after power off."}</p>${s.memory.last ? `<div class="faint">${esc(s.memory.last)}</div>` : ""}
<h2>Keyboard</h2><form method="post" action="/keyboard" class="row"><select name="layout">${LAYOUTS.map(([id, name]) => `<option value="${id}"${id === s.layout ? " selected" : ""}>${esc(name)}</option>`).join("")}</select><button>Use</button></form>
<h2>Power</h2><p class="faint">Power off, then take the stick out: the computer is as it was. Its own disks were never used.</p>
<div class="row"><form method="post" action="/power"><input type="hidden" name="do" value="off"><button>Power off</button></form>
<form method="post" action="/power"><input type="hidden" name="do" value="restart"><button class="quiet">Restart</button></form></div>
</main>
<div id="osk" aria-hidden="true"></div>
<script>
// An on-screen keyboard for the password, for a touch screen without a keyboard.
(() => {
  const rows = { a: ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"], s: ["!@#$%^&*()", "-_=+[]{};:", "'\\"\\\\|,.<>/", "?~\`"] };
  const osk = document.getElementById("osk");
  let field = null, shift = false, sym = false;
  const draw = () => {
    const set = sym ? rows.s : rows.a;
    osk.innerHTML = set.map((r) => '<div class="r">' + [...r].map((c) => '<button type="button" data-k="' + c.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") + '">' + (shift && !sym ? c.toUpperCase() : c).replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</button>").join("") + "</div>").join("") +
      '<div class="r"><button type="button" class="wide' + (shift ? " on" : "") + '" data-x="shift">⇧ Shift</button><button type="button" class="wide' + (sym ? " on" : "") + '" data-x="sym">#+=</button><button type="button" class="wide" data-x="space">Space</button><button type="button" class="wide" data-x="back">⌫</button><button type="button" class="wide" data-x="show">Show</button><button type="button" class="wide" data-x="done">Done</button></div>';
  };
  document.addEventListener("focusin", (e) => {
    if (e.target.matches("input.pw")) (field = e.target), draw(), osk.classList.add("open"), field.scrollIntoView({ block: "center" });
  });
  osk.addEventListener("pointerdown", (e) => e.preventDefault()); // the field keeps its focus
  osk.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !field) return;
    if (b.dataset.k !== undefined) field.value += shift && !sym ? b.dataset.k.toUpperCase() : b.dataset.k;
    const x = b.dataset.x;
    if (x === "shift") shift = !shift;
    if (x === "sym") sym = !sym;
    if (x === "space") field.value += " ";
    if (x === "back") field.value = field.value.slice(0, -1);
    if (x === "show") field.type = field.type === "password" ? "text" : "password";
    if (x === "done") return osk.classList.remove("open"), field.form.requestSubmit();
    if (b.dataset.k !== undefined && shift) shift = false;
    draw();
  });
})();
</script></body></html>`;
}

/**
 * The kiosk browser's first page while the table starts (the session opens it at once): it asks the table every half
 * second and goes to the board as soon as the table answers. Nothing to load but itself.
 */
export function startingPage(board) {
  const health = new URL("/health", board).toString();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Game Table is starting</title>
<style>html,body{margin:0;height:100%;background:#0f1a15;color:#f3ead8;font:26px/1.4 system-ui,sans-serif}
body{display:grid;place-items:center;text-align:center}h1{font-size:46px;margin:0 0 10px;font-weight:600}
.faint{color:#c9bfa9;font-size:.8em}.dots::after{content:"";animation:d 1.5s steps(4) infinite}
@keyframes d{0%{content:""}25%{content:"."}50%{content:".."}75%{content:"..."}}</style></head>
<body><div><h1>Game Table is starting<span class="dots"></span></h1>
<div class="faint">The board appears by itself in a moment. <span id="s"></span></div></div>
<script>
const t0 = Date.now();
const go = () => (location.href = ${JSON.stringify(board)});
async function look() {
  try {
    await fetch(${JSON.stringify(health)}, { mode: "no-cors", cache: "no-store" }); // any answer: the table is up
    return go();
  } catch {}
  document.getElementById("s").textContent = Math.round((Date.now() - t0) / 1000) + " s";
  setTimeout(look, 500);
}
look();
</script></body></html>`;
}

async function body(req) {
  let s = "";
  for await (const c of req) {
    s += c;
    if (s.length > 8192) throw new Error("too long");
  }
  return Object.fromEntries(new URLSearchParams(s));
}

export function start(port, board) {
  const server = createServer(async (req, res) => {
    const send = (code, type, text, headers = {}) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY", ...headers }), res.end(text));
    if (!allowed({ method: req.method, host: req.headers.host, origin: req.headers.origin }, port)) return send(403, "text/plain", "not from this page");
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (req.method === "GET" && url.pathname === "/starting") return send(200, "text/html; charset=utf-8", startingPage(board));
      if (req.method === "GET" && url.pathname === "/") return send(200, "text/html; charset=utf-8", page(await status(), board, url.searchParams.get("m") ?? ""));
      if (req.method !== "POST") return send(404, "text/plain", "not found");
      const f = await body(req);
      let m = "";
      if (url.pathname === "/connect") {
        const ssid = String(f.ssid ?? "").slice(0, 64);
        const args = ["--wait", "40", "device", "wifi", "connect", ssid];
        if (f.password) args.push("password", String(f.password).slice(0, 128));
        const r = await run("nmcli", args, 60000);
        m = r.ok ? `Connected to ${ssid}. It is saved for the next starts.` : `Could not connect to ${ssid}: ${r.err.replace(/^Error: /, "")}`;
        // a network that refused the password isn't kept as a saved one
        if (!r.ok && f.password) await run("nmcli", ["connection", "delete", "id", ssid]);
      } else if (url.pathname === "/forget") {
        const r = await run("nmcli", ["connection", "delete", "id", String(f.name ?? "")]);
        m = r.ok ? `Forgot ${f.name}.` : `Could not forget ${f.name}: ${r.err}`;
      } else if (url.pathname === "/keyboard") {
        const id = LAYOUTS.find(([l]) => l === f.layout)?.[0];
        if (!id) return send(400, "text/plain", "unknown layout");
        const r = await run("setxkbmap", [id]);
        await mkdir(dirname(keyboardFile), { recursive: true });
        await writeFile(keyboardFile, id + "\n");
        m = r.ok ? `The keyboard is ${LAYOUTS.find(([l]) => l === id)[1]} now, also at the next starts.` : `Saved for the next start (${r.err}).`;
      } else if (url.pathname === "/power") {
        const what = f.do === "restart" ? "reboot" : "poweroff";
        send(200, "text/html; charset=utf-8", `<!doctype html><meta charset="utf-8"><body style="background:#14211b;color:#f3ead8;font:28px system-ui;display:grid;place-items:center;height:100vh;margin:0">${what === "reboot" ? "Restarting…" : "Powering off… Take the stick out when the computer is off."}</body>`);
        setTimeout(() => run("systemctl", [what]), 500);
        return;
      } else return send(404, "text/plain", "not found");
      return send(303, "text/plain", "", { location: `/?m=${encodeURIComponent(m)}` });
    } catch (e) {
      // (in this page's log only: the answer says nothing about the program)
      console.error(`computer page: ${req.method} ${url.pathname}: ${e?.message ?? e}`);
      return send(500, "text/plain", "Something went wrong on this page. Go back and try again.");
    }
  });
  server.listen(port, "127.0.0.1");
  return server;
}

if (import.meta.main) {
  const arg = (n, d) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : d;
  };
  start(Number(arg("port", "8090")), arg("board", "http://localhost:8080/board/"));
  console.log(`computer page on http://127.0.0.1:${arg("port", "8090")}/`);
}
