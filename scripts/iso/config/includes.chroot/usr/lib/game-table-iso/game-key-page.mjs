// Private games with a game key (D-417): what the USB stick's computer page and the installed packages' page
// (scripts/package/games-page.ts, D-516) share. Plain JavaScript: the stick runs it as it is.
// The key is typed on the computer page, or on a phone on the same network through a short-lived page of its own.
// The work is the table's own starter's (scripts/package/launch.ts): `download-games --save-game-key --json` with the
// key in GAME_KEY (never on a command line, where other programs could see it), `installed-games --json`,
// `--forget-game-key`. The key is never logged, never written anywhere but where the starter saves it, and never shown
// again in full: only its first characters, as the starter says them ("gtk_AbC12…").
import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";

/** A game key as the console issues it (scripts/package/game-keys.ts GAME_KEY_RE): "gtk_" and base64url. */
export const GAME_KEY_RE = /^gtk_[A-Za-z0-9_-]{20,100}$/;
/** The key's start, as the starter and the console show it. */
export const keyPrefix = (key) => `${String(key).slice(0, 9)}…`;
/** A key as typed or pasted: spaces and line breaks around it (and inside, from a wrapped message) don't count. */
export const cleanKey = (text) => String(text ?? "").replace(/\s+/g, "");

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The starter's JSON on stdout (download-games, installed-games): one object; null when there is none. */
export function parseStarterJson(text) {
  const s = String(text ?? "");
  const i = s.indexOf("{");
  if (i < 0) return null;
  try {
    return JSON.parse(s.slice(i));
  } catch {
    return null;
  }
}

/** Runs the starter (its file, or { program, options }: what comes before the command, and after it); resolves with its exit code and stdout. `key` goes into GAME_KEY only. */
export function runStarter(starter, args, { key, env = process.env, timeoutMs = 300_000 } = {}) {
  return new Promise((done) => {
    const childEnv = { ...env };
    delete childEnv.GAME_KEY;
    if (key) childEnv.GAME_KEY = key;
    let out = "";
    let child;
    try {
      const { program: [file, ...first], options } = typeof starter === "string" ? { program: [starter], options: [] } : starter;
      child = spawn(file, [...first, ...args, ...options], { env: childEnv, stdio: ["ignore", "pipe", "ignore"] });
    } catch (e) {
      return done({ code: -1, out: "", error: e.message });
    }
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.on("error", (e) => (clearTimeout(timer), done({ code: -1, out, error: e.message })));
    child.on("close", (code) => (clearTimeout(timer), done({ code: code ?? -1, out })));
  });
}

/** The stick's clock (clock-sync, D-417): its state line, "" without one (not on the stick). */
export const clockState = (file = "/run/game-table-clock") => readFile(file, "utf8").then((s) => s.trim(), () => "");
/** Whether the clock is set from the network: synced by NTP, or set from the HTTP Date header. */
export const clockSet = (state) => /^(synced|set)\b/.test(state);

/**
 * Waits up to `ms` for the clock to be set from the network while the computer is online ("waiting (online…" ), so a
 * key's download doesn't meet certificates that look not yet valid. Offline, or not on the stick: no wait.
 */
export async function waitForClock(ms = 20_000, { file, sleep = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  for (let waited = 0; waited < ms; waited += 500) {
    const s = await clockState(file);
    if (!s || clockSet(s) || !s.startsWith("waiting (online")) return s;
    await sleep(500);
  }
  return clockState(file);
}

/** A certificate time error in the starter's answer (CERT_NOT_YET_VALID, CERT_HAS_EXPIRED): the clock is wrong. */
export const clockError = (message) => /CERT_NOT_YET_VALID|CERT_HAS_EXPIRED|clock seems wrong/.test(String(message ?? ""));

/**
 * The download: one at a time. `state()` says what the page shows: running since when, or the last result (status,
 * message, the games that came), and the key's start, never the key.
 */
export function downloads(starter, { env = process.env, now = Date.now, prepare = async () => {} } = {}) {
  let job = null;
  return {
    state: () => job,
    running: () => !!job?.running,
    /** Its answer has been read: the table starts again, or the key is forgotten. */
    clear: () => void (job?.running || (job = null)),
    start(key) {
      if (job?.running) return false;
      const k = cleanKey(key);
      if (!GAME_KEY_RE.test(k)) return false;
      job = { running: true, started: now(), key: keyPrefix(k) };
      const mine = job;
      void prepare()
        .catch(() => {})
        .then(() => runStarter(starter, ["download-games", "--save-game-key", "--json"], { key: k, env }))
        .then(({ code, out }) => {
        const j = parseStarterJson(out);
        const packages = (j?.packages ?? []).map((p) => ({ repository: p.repository, downloadedNow: !!p.downloadedNow, games: (p.games ?? []).map((g) => `${g.name ?? g.id} ${g.version ?? ""}`.trim()) }));
        Object.assign(mine, {
          running: false,
          finished: now(),
          exitCode: code,
          status: j?.status ?? "failed",
          // the starter's one line never holds the key; without JSON, say so plainly
          message: j?.message ?? "The download didn't finish (the starter gave no answer).",
          expiresAt: j?.key?.expiresAt ?? null,
          packages,
          changed: packages.some((p) => p.downloadedNow),
          // the starter keeps a key the service couldn't be asked about (it is tried again at the next start with the
          // internet); a refused one it doesn't keep
          saved: !!j?.key?.saved,
          clock: clockError(j?.message),
          clockAt: new Date(now()).toISOString().replace(/\.\d+Z$/, "Z"),
        });
      });
      return true;
    },
  };
}

/**
 * The phone's way in: one random token at a time, for `ttlMs` (5 minutes), for one key. `cancel()` ends it at once
 * (the computer page closed its QR code or went away).
 */
export function phoneTokens({ ttlMs = 5 * 60_000, now = Date.now, random = () => randomBytes(18).toString("base64url") } = {}) {
  let cur = null;
  const live = () => (cur && !cur.used && now() < cur.expires ? cur : null);
  return {
    create() {
      cur = { token: random(), expires: now() + ttlMs, used: false };
      return { token: cur.token, expires: cur.expires };
    },
    /** Whether `token` is the current one, unused and in time (compared in constant time). */
    valid(token) {
      const c = live();
      if (!c || typeof token !== "string") return false;
      const a = Buffer.from(token);
      const b = Buffer.from(c.token);
      return a.length === b.length && timingSafeEqual(a, b);
    },
    /** Takes the token: true once, for the valid one. */
    use(token) {
      if (!this.valid(token)) return false;
      cur.used = true;
      return true;
    },
    cancel: () => void (cur = null),
    active: () => (live() ? { expires: cur.expires } : null),
  };
}

/** At most `max` requests per address in `windowMs` (wrong tokens and keys count alike). */
export function rateLimit({ max = 12, windowMs = 60_000, now = Date.now } = {}) {
  const seen = new Map();
  return (ip) => {
    const t = now();
    const list = (seen.get(ip) ?? []).filter((x) => t - x < windowMs);
    list.push(t);
    seen.set(ip, list);
    if (seen.size > 1000) seen.clear();
    return list.length <= max;
  };
}

/** An address on this computer's own network (private, link-local or loopback; IPv4 or IPv6). */
export function isLan(ip) {
  const a = String(ip ?? "").replace(/^::ffff:/i, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) {
    const [p, q] = a.split(".").map(Number);
    return p === 10 || p === 127 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 169 && q === 254);
  }
  const l = a.toLowerCase();
  return l === "::1" || /^fe[89ab]/.test(l) || /^f[cd]/.test(l);
}

/** This computer's address for phones: the default route's interface, else the first private IPv4 address; or null. */
export async function lanAddress() {
  const viaRoute = await new Promise((done) => {
    const s = createSocket("udp4");
    s.on("error", () => (s.close(), done(null)));
    s.connect(53, "192.0.2.1", () => {
      let a = null;
      try {
        a = s.address().address;
      } catch {}
      s.close();
      done(a);
    });
  });
  const ok = (a) => !!a && isLan(a) && !a.startsWith("127.") && !a.startsWith("169.254.");
  if (ok(viaRoute)) return viaRoute;
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && ok(a.address)) return a.address;
  return null;
}

const phoneHtml = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${esc(title)} · Game Table</title>
<style>body{margin:0;background:#14211b;color:#f3ead8;font:18px/1.45 system-ui,sans-serif}main{max-width:560px;margin:0 auto;padding:24px 16px}
h1{font-size:26px;margin:0 0 12px}input{width:100%;box-sizing:border-box;font:16px ui-monospace,monospace;padding:12px;border-radius:10px;border:2px solid #35503f;background:#0e1813;color:#f3ead8}
button{margin-top:14px;background:#d9a441;color:#1b1408;border:0;border-radius:12px;padding:12px 22px;font:600 18px system-ui;width:100%}.faint{color:#c9bfa9;font-size:.85em}</style></head>
<body><main>${body}</main></body></html>`;

/**
 * The phone's page, on this computer's network address, only while a token is live: GET /k/<token> shows one field,
 * POST /k/<token> takes one key in the gtk_ format and starts the download. Nothing else; never the key in an answer.
 * Returns { open(port), close() } (open: the port, a free one for 0): the computer page opens it with a token and closes it when the token ends.
 */
export function phoneServer({ tokens, dl, limit = rateLimit(), onUsed = () => {} }) {
  let server = null;
  const handler = async (req, res) => {
    const send = (code, title, body) => (res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" }), res.end(phoneHtml(title, body)));
    const ip = req.socket.remoteAddress;
    if (!isLan(ip)) return send(403, "Not here", "<h1>Only on this table's network</h1>");
    if (!limit(ip)) return send(429, "Slow down", "<h1>Too many tries</h1><p>Wait a minute, then open the link from the computer again.</p>");
    const m = (req.url ?? "").match(/^\/k\/([A-Za-z0-9_-]{16,64})$/);
    if (!m) return send(404, "Not found", "<h1>Not found</h1>");
    if (!tokens.valid(m[1])) return send(410, "Link expired", "<h1>This link has expired</h1><p>Open <b>Private games</b> on the table's computer and scan the new code.</p>");
    if (req.method === "GET") {
      return send(200, "Game key", `<h1>Game key for this table</h1><form method="post" autocomplete="off">
        <input name="key" type="password" placeholder="gtk_…" autocapitalize="off" autocorrect="off" spellcheck="false" required>
        <button>Send it to the table</button></form>
        <p class="faint">Paste the key you got for Game Table (it starts with gtk_). The table downloads the private games it covers and keeps the key. This page works once, for a few minutes.</p>`);
    }
    if (req.method !== "POST") return send(405, "Not allowed", "<h1>Not allowed</h1>");
    let body = "";
    for await (const c of req) {
      body += c;
      if (body.length > 2048) return send(413, "Too long", "<h1>That is too long for a game key</h1>");
    }
    const key = cleanKey(new URLSearchParams(body).get("key"));
    if (!GAME_KEY_RE.test(key)) return send(400, "Not a game key", `<h1>That is not a game key</h1><p>A game key starts with gtk_ and is about 47 characters long.</p><p><a href="" style="color:#d9a441">Try again</a></p>`);
    if (dl.running()) return send(409, "Busy", "<h1>The table is downloading already</h1><p>Wait until it has finished, then try again.</p>");
    if (!tokens.use(m[1])) return send(410, "Link expired", "<h1>This link has expired</h1>");
    dl.start(key);
    onUsed();
    return send(200, "Sent", `<h1>Sent: ${esc(keyPrefix(key))}</h1><p>The table downloads the private games now: see its screen. This page can be closed.</p>`);
  };
  return {
    open(port) {
      if (server) return Promise.resolve(server.address().port);
      server = createServer((req, res) => void handler(req, res).catch(() => res.end()));
      return new Promise((ok, fail) => server.once("error", fail).listen(port, "0.0.0.0", () => ok(server.address().port)));
    },
    close() {
      server?.close();
      server?.closeAllConnections?.();
      server = null;
    },
    isOpen: () => !!server,
  };
}

/** "Hold'em 1.2, Skat 3.4" for the games of installed packages (installed-games --json). */
const gameNames = (packages) => (packages ?? []).flatMap((p) => (p.games ?? []).map((x) => `${x.name ?? x.id} ${x.version ?? ""}`.trim()));

/**
 * The private games' part of the page (D-417): the key, the download, the phone's code, what is installed. `g` is
 * gamesControl's `state()`; `keep` says where the key and the games are kept, `place` names the computer.
 */
export function gamesSection(g, { confirm = "", said = "", keep, place }) {
  const inst = g.installed;
  const keyLine = inst?.savedKey
    ? `A game key is saved: <b>${esc(inst.key?.prefix ?? "gtk_")}…</b>${inst.key?.expiresAt ? `, it may download until ${esc(String(inst.key.expiresAt).slice(0, 10))}` : ""}.`
    : "No game key is saved.";
  const pk = (inst?.packages ?? []).map((p) => `<li><b>${esc(p.repository.split("/").pop())}</b>: ${esc((p.games ?? []).map((x) => `${x.name ?? x.id} ${x.version ?? ""}`.trim()).join(", ") || "no games")}</li>`).join("");
  const job = g.job;
  let jobHtml = "";
  if (job?.running) jobHtml = `<div class="msg" data-running>Downloading the private games for ${esc(job.key)} … <span class="faint">(this takes a moment)</span></div>`;
  else if (job) {
    const games = job.packages.filter((p) => p.downloadedNow).map((p) => `<li>${esc(p.games.join(", ") || p.repository)}</li>`).join("");
    const clockNote = job.clock
      ? `<p><b>This computer's clock is wrong</b> (it said ${esc(job.clockAt ?? "")}), so secure connections failed. It sets itself from the internet within a minute of being online: then press <b>Download</b> again.</p>`
      : "";
    const keptNote = job.status === "unreachable" && job.saved ? `<p class="faint">The key is saved: the next start with the internet tries again by itself, or press Download again.</p>` : "";
    jobHtml = `<div class="msg">${clockNote}${esc(job.message)}${keptNote}${games ? `<ul>${games}</ul>` : ""}
      ${job.exitCode === 0 ? `<form method="post" action="/games/restart" class="row" style="margin-top:10px"><button>Restart the table with the games</button><span class="faint">A game that is on ends.</span></form>` : ""}</div>`;
  }
  const phone = g.phone
    ? `<div class="net on" id="phone"><div style="flex:0 0 220px;background:#fff;padding:8px;border-radius:10px">${g.phoneQr}</div>
        <div class="name">Scan this with a phone on the same Wi-Fi, and paste the key there.<div class="faint">${esc(g.phoneUrl)}<br>It works once, for ${Math.max(1, Math.round((g.phone.expires - Date.now()) / 60000))} more minutes, and only while this page shows it.</div>
        <form method="post" action="/phone-key/cancel" style="margin-top:10px"><button class="quiet">Close</button></form></div></div>`
    : "";
  const names = gameNames(inst?.packages);
  const ask = confirm === "forget" && !job?.running
    ? `<div class="msg" id="confirm"><b>${names.length ? `Forget the key and remove its ${names.length} ${names.length === 1 ? "game" : "games"} from ${place}?` : "Forget the key?"}</b>
        ${names.length ? `<ul>${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><div class="faint">Only the games that came with a game key are removed; the others stay. The table restarts without them (a game that is on ends).</div>` : ""}
        <div class="row" style="margin-top:10px"><form method="post" action="/games/forget"><button>${names.length ? "Forget the key and remove the games" : "Forget the key"}</button></form><a class="btn quiet-link" href="/#games">Keep them</a></div></div>`
    : "";
  return `<h2 id="games" data-drawn="${esc(g.drawn)}">Private games</h2>${said ? `<div class="msg">${esc(said)}</div>` : ""}
<p class="faint">A game key (it starts with gtk_) downloads the private games it covers from games.skylar.technology, without a GitHub account. ${keep}</p>
<p class="faint">A game key comes from whoever runs the Game Table service: for games.skylar.technology, ask Klaus, who makes one in the console under <i>Game keys</i>.</p>
<p>${keyLine}</p>${pk ? `<ul>${pk}</ul>` : ""}
${ask}${jobHtml}${phone}
${job?.running ? "" : `<form method="post" action="/games/download" class="net"><input class="pw" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="gtk_…" required><button>Download</button></form>
<div class="row">${g.phone ? "" : `<form method="post" action="/phone-key"><button class="quiet">Type it on a phone…</button></form>`}${(inst?.savedKey || inst?.packages?.length) && confirm !== "forget" ? `<form method="get" action="/#confirm"><input type="hidden" name="confirm" value="forget"><button class="quiet">Forget the key…</button></form>` : ""}</div>`}`;
}

/** Where a form of the private games leads back to (D-575): the phone's code when it was asked for and is shown, else this part. */
export const gamesPart = (path, said) => (path === "/phone-key" && !said ? "phone" : "games");
/** The page again after a form, at one of its parts, with what there is to say. */
export const back = (said, part) => `/?m=${encodeURIComponent(said)}&at=${part}#${part}`;

/**
 * What a page with the private games does (D-417): the download, the phone's one-time page, forgetting the key.
 * `restartTable` starts the table again (false: it can't), `place` names the computer in the answers, `qrSvg` draws a code, `address`
 * says where phones find this computer.
 */
export function gamesControl({ starter, env = process.env, prepare, phonePort, restartTable, place, qrSvg, address = lanAddress }) {
  const tokens = phoneTokens(), dl = downloads(starter, { env, prepare });
  let phoneLink = null, expireTimer = null;
  const close = () => {
    tokens.cancel();
    phone.close();
    phoneLink = null;
    clearTimeout(expireTimer);
  };
  const phone = phoneServer({ tokens, dl, onUsed: () => setTimeout(close, 3000) });
  const installedGames = async () => parseStarterJson((await runStarter(starter, ["installed-games", "--json"], { env, timeoutMs: 30_000 })).out);
  return {
    close,
    restarted: dl.clear,
    /** What the page shows. */
    async state() {
      const installed = await installedGames(), active = tokens.active(), phoneUrl = active && phoneLink ? phoneLink : null;
      const phoneQr = phoneUrl ? await qrSvg(phoneUrl).catch(() => "") : "";
      return { installed, job: dl.state(), phone: active, phoneUrl, phoneQr, drawn: JSON.stringify(this.watch()) };
    },
    /** What the page watches while a download runs or the phone's code is shown (never the key). */
    watch() {
      const j = dl.state();
      return { job: j ? { running: j.running, finished: j.finished ?? null } : null, phone: !!tokens.active() };
    },
    /** One of the page's forms: what to tell, or undefined for a path that isn't one of these. */
    async post(path, f) {
      if (path === "/games/download") {
        const key = cleanKey(f.key);
        if (!GAME_KEY_RE.test(key)) return "That is not a game key: a game key starts with gtk_ and is about 47 characters long.";
        return dl.start(key) ? "" : "A download is running already.";
      }
      if (path === "/games/forget") {
        // The key and the games that came with a game key (the starter's --remove-games: only those), then the table
        // starts again without them.
        if (dl.running()) return "A download is running: wait until it has finished.";
        const before = gameNames((await installedGames())?.packages);
        const r = await runStarter(starter, ["--forget-game-key", "--remove-games"], { env, timeoutMs: 60_000 });
        if (r.code !== 0) return "The key could not be forgotten.";
        dl.clear();
        if (!before.length) return "The game key is forgotten.";
        await restartTable();
        return `The game key is forgotten, and its ${before.length} ${before.length === 1 ? "game is" : "games are"} removed from ${place}: ${before.join(", ")}. The table restarts without them.`;
      }
      if (path === "/phone-key") {
        const ip = await address();
        if (!ip) return "This computer is not on a network: connect it to the Wi-Fi first, then the phone can reach it.";
        const t = tokens.create();
        try {
          phoneLink = `http://${ip}:${await phone.open(phonePort)}/k/${t.token}`;
          clearTimeout(expireTimer);
          expireTimer = setTimeout(close, t.expires - Date.now());
          return "";
        } catch {
          close();
          return "The phone's page could not be opened.";
        }
      }
      if (path === "/phone-key/cancel") return close(), "";
      return undefined;
    },
  };
}

/** The page's script: look for a change while a download runs or the phone's code is shown; leaving the page ends the code. */
export const WATCH_SCRIPT = `(() => {
  let leaving = false;
  const watch = document.querySelector("[data-running]") || document.getElementById("phone");
  if (watch) {
    const last = document.getElementById("games").dataset.drawn; // what the page was made from: an answer that came before the first look counts too
    const look = async () => {
      try {
        const v = await (await fetch("/status", { cache: "no-store" })).text();
        if (v !== last) return ((leaving = true), location.reload());
      } catch {}
      setTimeout(look, 1500);
    };
    look();
  }
  document.addEventListener("submit", () => (leaving = true));
  addEventListener("pagehide", () => {
    if (!leaving && document.getElementById("phone")) navigator.sendBeacon("/phone-key/cancel");
  });
})();`;
