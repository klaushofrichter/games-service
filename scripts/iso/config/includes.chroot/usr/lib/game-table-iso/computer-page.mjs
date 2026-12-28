// Game Table's USB stick (D-414): the page of this computer that the board links to (Advanced › This computer,
// TABLE_COMPUTER_PAGE): choose a Wi-Fi network and type its password once (NetworkManager keeps it on the stick's memory
// partition), the keyboard's layout, power off and restart, and back to the board.
//   node computer-page.mjs --port 8090 --board http://localhost:8080/board/ [--progress FILE] [--drawn FILE]
// (--progress: the session's progress file of this start, for the starting page, D-442; --drawn: written once that page
// is drawn, for the cover over the browser, D-467.)
// Only on 127.0.0.1, for the board's own browser: requests must name this page as their host, and a form sent to it
// must come from it (Origin), so no other page, in this browser or on the network, can use it. No dependencies: the
// Node.js of the table's package runs it; NetworkManager does the work through nmcli (its polkit rule allows the
// user "table"), logind powers off.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bootStatus, statusJson } from "./boot-progress.mjs";
import { downloads, waitForClock, clockState, lanAddress, phoneServer, phoneTokens, runStarter, parseStarterJson, GAME_KEY_RE, cleanKey } from "./game-key-page.mjs";

/** The table's starter (the Linux package), for the private games (D-417). */
const STARTER_DEFAULT = "/opt/game-table/game-table";
/** The phone's page for a game key (D-417): on this port of the computer's network address, only while it is shown. */
const PHONE_PORT_DEFAULT = 8091;
/** The session restarts the table when this file is there and the table ends (D-417), instead of powering off. */
const restartFile = join(homedir(), ".local", "share", "game-table-iso", "restart-table");

/** QR codes from the table's own runtime (its qrcode package), or this checkout's when run from it (tests). */
function qrcode() {
  const require = createRequire(import.meta.url);
  const here = dirname(fileURLToPath(import.meta.url));
  return require(require.resolve("qrcode", { paths: ["/opt/game-table/runtime", join(here, "../../../../../../..")] }));
}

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

/**
 * Whether a request may use this page: its Host is this page, and a form comes from this page (CSRF, DNS rebinding).
 * One exception (D-420): the table host, on this computer, reports a phone's time zone (`/time-zone/report`) without
 * an Origin, as programs do; a browser always sends one with a POST, so no page can use it.
 */
export function allowed({ method, host, origin, path }, port) {
  const own = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!own.includes(String(host ?? "").toLowerCase())) return false;
  if (method === "GET" || method === "HEAD") return true;
  if (method === "POST" && path === "/time-zone/report" && origin === undefined) return true;
  return own.some((h) => origin === `http://${h}`);
}

// ---------- the time zone (D-420) ----------
/**
 * The stick starts in UTC (its clock is set from the network, never from the computer's hardware clock, D-417), so the
 * board's clock showed UTC. The first phone at the table that opens the join page or joins says its time zone (the
 * table host passes it here, TABLE_TIME_ZONE_URL); unless one was chosen on this page, that zone becomes the system's
 * (`timedatectl set-timezone`: /etc/localtime only; the hardware clock stays in UTC and is never written, /etc/adjtime
 * says UTC) and is kept on the stick's memory, so a restart starts in it. Later phones don't change it; this page can.
 */
const ZONEINFO = "/usr/share/zoneinfo";
const ZONE_AREAS = /^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//;
const zoneFile = join(homedir(), ".config", "game-table-iso", "time-zone");

/** Whether tzdata on this computer has `name` (where there is no tzdata, e.g. a test on another system: yes). */
const zoneOnDisk = (name) => !existsSync(ZONEINFO) || existsSync(join(ZONEINFO, name));

/**
 * `name` as a time zone this computer can use, or null: an IANA name of at most 64 characters, that Node.js knows (its
 * list, UTC, or an alias in one of tzdata's areas, like Asia/Kolkata) and that tzdata on this computer has.
 */
export function validZone(name, onDisk = zoneOnDisk) {
  if (typeof name !== "string" || name.length > 64 || !/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/.test(name)) return null;
  const known = name === "UTC" || name === "Etc/UTC" || Intl.supportedValuesOf("timeZone").includes(name);
  if (!known) {
    if (!ZONE_AREAS.test(name)) return null;
    try {
      new Intl.DateTimeFormat("en", { timeZone: name });
    } catch {
      return null;
    }
  }
  return onDisk(name) ? name : null;
}

/** "Central Time (America/Chicago)": the zone's general name in English, and its IANA name. */
export function zoneLabel(name) {
  let long = "";
  try {
    long = new Intl.DateTimeFormat("en-US", { timeZone: name, timeZoneName: "longGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {}
  return long && long !== name ? `${long} (${name})` : name;
}

/**
 * The zones' names: tzdata's own list on this computer (zone.tab, one or more per country, else zone1970.tab: today's names, Asia/Kolkata), else
 * Node.js's (whose names are ICU's, some of them old ones, Asia/Calcutta).
 */
function zoneNames() {
  for (const tab of ["zone.tab", "zone1970.tab"]) {
    try {
      const names = readFileSync(join(ZONEINFO, tab), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t")[2]).filter(Boolean);
      if (names.length) return [...new Set(names)].sort();
    } catch {}
  }
  return Intl.supportedValuesOf("timeZone");
}

/** The zones the page offers, by area (America, Europe, …; UTC first): [area, [[name, "Chicago · Central Time, GMT-6"], …]]. */
let groupsCache = null;
export function zoneGroups(onDisk = zoneOnDisk) {
  if (groupsCache && onDisk === zoneOnDisk) return groupsCache;
  const groups = new Map([["UTC", [["UTC", "UTC · Coordinated Universal Time"]]]]);
  const now = new Date();
  for (const name of zoneNames()) {
    if (!ZONE_AREAS.test(name) || !onDisk(name)) continue;
    const area = name.split("/")[0];
    let part;
    try {
      new Intl.DateTimeFormat("en", { timeZone: name });
      part = (o) => new Intl.DateTimeFormat("en-US", { timeZone: name, ...o }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
    } catch {
      continue; // a name this Node.js doesn't know can't be shown with its time
    }
    const city = name.slice(area.length + 1).replaceAll("_", " ").replaceAll("/", " · ");
    if (!groups.has(area)) groups.set(area, []);
    groups.get(area).push([name, `${city} · ${part({ timeZoneName: "longGeneric" })}, ${part({ timeZoneName: "shortOffset" })}`]);
  }
  const out = [...groups.entries()];
  if (onDisk === zoneOnDisk) groupsCache = out;
  return out;
}

/** The system's time zone now (timedatectl; else /etc/timezone), or "UTC". */
async function systemZoneDefault() {
  const r = await run("timedatectl", ["show", "-p", "Timezone", "--value"], 10000);
  const z = r.ok ? r.out.trim() : (await readFile("/etc/timezone", "utf8").catch(() => "")).trim();
  return z || "UTC";
}

/** Sets the system's time zone: /etc/localtime through timedated (polkit allows only this to the user "table"). */
async function setSystemZoneDefault(name) {
  const r = await run("timedatectl", ["set-timezone", name], 20000);
  return r.ok ? { ok: true } : { ok: false, err: r.err };
}

/**
 * The stick's time zone (D-420): what is kept (`file`: {"timeZone", "source": "phone" | "manual"}), the first phone's
 * zone taken when none is kept, a zone chosen by hand, and back to the phones'. `setZone` changes the system's zone.
 */
export function timeZones({ file = zoneFile, setZone = setSystemZoneDefault, systemZone = systemZoneDefault, onDisk = zoneOnDisk, log = (l) => console.log(l) } = {}) {
  let lastPhone = null; // the latest phone's zone at this start, for "Use the phones' time zone"
  const kept = async () => {
    try {
      const v = JSON.parse(await readFile(file, "utf8"));
      const name = validZone(v?.timeZone, onDisk);
      return name && (v.source === "phone" || v.source === "manual") ? { timeZone: name, source: v.source } : null;
    } catch {
      return null;
    }
  };
  const keep = async (timeZone, source) => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ timeZone, source, at: new Date().toISOString() }) + "\n");
  };
  const use = async (timeZone, source) => {
    const r = await setZone(timeZone);
    if (!r.ok) {
      log(`time zone: ${timeZone} could not be set: ${r.err}`);
      return false;
    }
    if (source) await keep(timeZone, source);
    else await rm(file, { force: true });
    log(`time zone: ${timeZone}, ${source === "phone" ? "from a phone at the table" : source === "manual" ? "chosen on this page" : "not set"}`);
    return true;
  };
  return {
    /** What the table host and the page show: the zone in use and where it came from ("none": not set). */
    async state() {
      const k = await kept();
      return k ?? { timeZone: await systemZone(), source: "none" };
    },
    /** At the start: the kept zone is the system's again (/etc is not kept on the stick, the choice is). */
    async restore() {
      const k = await kept();
      if (k && (await systemZone()) !== k.timeZone) await use(k.timeZone, k.source);
      return k;
    },
    /** A phone at the table said its zone: taken only when none is kept. */
    async report(zone) {
      const name = validZone(zone, onDisk);
      if (!name) return false;
      lastPhone = name;
      if (await kept()) return false;
      return await use(name, "phone");
    },
    /** Chosen on this page: kept until changed here, whatever phones say. */
    async choose(zone) {
      const name = validZone(zone, onDisk);
      return name ? await use(name, "manual") : false;
    },
    /** Back to the phones: the latest phone's zone at this start, or UTC until the next phone says one. */
    async automatic() {
      return lastPhone ? await use(lastPhone, "phone") : await use("UTC", null);
    },
  };
}

async function jsonBody(req) {
  let s = "";
  for await (const c of req) {
    s += c;
    if (s.length > 4096) throw new Error("too long");
  }
  return JSON.parse(s || "{}");
}

/** The page's Time zone part (D-420): the zone in use and where it came from, a choice by area, back to the phones. */
function timeZoneSection(tz) {
  const where = tz.source === "phone" ? ", from a phone at this table" : tz.source === "manual" ? ", set here" : "";
  const now = tz.source === "none" ? `<b>Not set: ${esc(tz.timeZone === "Etc/UTC" ? "UTC" : tz.timeZone)}</b>. The first phone that opens the join page (or joins) sets it.` : `<b>${esc(zoneLabel(tz.timeZone))}</b>${where}.`;
  const groups = zoneGroups();
  const area = tz.timeZone === "UTC" || tz.timeZone === "Etc/UTC" ? "UTC" : tz.timeZone.split("/")[0];
  return `<h2 id="time-zone">Time zone</h2>
<p data-time-zone="${esc(tz.timeZone)}" data-source="${esc(tz.source)}">${now}</p>
<p class="faint">For the board's clock. Only the time zone is taken from a phone, and it stays on this computer. Later phones don't change it; a choice here wins. The computer's own (hardware) clock is never changed.</p>
<form method="post" action="/time-zone" class="row" id="tz-form">
<select id="tz-area" aria-label="Area" style="flex:0 1 220px">${groups.map(([a]) => `<option${a === area ? " selected" : ""}>${esc(a)}</option>`).join("")}</select>
<select name="zone" id="tz-zone" aria-label="Time zone" style="flex:1 1 320px">${groups.map(([a, zones]) => `<optgroup label="${esc(a)}">${zones.map(([n, l]) => `<option value="${esc(n)}"${n === tz.timeZone ? " selected" : ""}>${esc(l)}</option>`).join("")}</optgroup>`).join("")}</select>
<button>Use</button></form>
${tz.source === "manual" ? `<form method="post" action="/time-zone" style="margin-top:10px"><input type="hidden" name="zone" value="auto"><button class="quiet">Use the phones' time zone</button></form>` : ""}`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function run(cmd, args, timeout = 30000) {
  return new Promise((done) => {
    execFile(cmd, args, { timeout, encoding: "utf8", env: { ...process.env, LC_ALL: "C" } }, (err, stdout, stderr) => done({ ok: !err, out: stdout ?? "", err: (stderr || err?.message || "").trim() }));
  });
}

const keyboardFile = join(homedir(), ".config", "game-table-iso", "keyboard");

/** `wpctl get-volume` ("Volume: 0.90 [MUTED]") as { volume: 0…1.5, muted }, or null (no sound output). */
export function parseVolume(text) {
  const m = String(text ?? "").match(/Volume:\s*([\d.]+)(\s*\[MUTED\])?/);
  return m ? { volume: Number(m[1]), muted: !!m[2] } : null;
}

/** `brightnessctl -m -c backlight` ("intel_backlight,backlight,120,47%,255") as { device, percent }, or null. */
export function parseBrightness(text) {
  const [device, cls, , pct] = String(text ?? "").trim().split("\n")[0].split(",");
  return device && cls === "backlight" && /^\d+%$/.test(pct ?? "") ? { device, percent: Number(pct.slice(0, -1)) } : null;
}

/** A short tone as a WAV file (16-bit mono), for the page's test sound: 660 Hz, 0.6 s, faded in and out. */
export function wavTone(freq = 660, ms = 600, rate = 48000) {
  const n = Math.round((rate * ms) / 1000);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  const fade = Math.round(rate * 0.03);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / fade, (n - i) / fade);
    b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 0.6 * env * 32767), 44 + i * 2);
  }
  return b;
}

async function status(ctx) {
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
  const installed = parseStarterJson((await runStarter(ctx.starter, ["installed-games", "--json"], { timeoutMs: 30_000 })).out);
  const phone = ctx.tokens.active();
  const phoneUrl = phone && ctx.phoneLink ? ctx.phoneLink : null;
  const phoneQr = phoneUrl ? await qrcode().toString(phoneUrl, { type: "svg", margin: 1, color: { dark: "#000000", light: "#ffffff" } }).catch(() => "") : "";
  const clock = await clockState();
  const sound = parseVolume((await run("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"])).out);
  const brightness = parseBrightness((await run("brightnessctl", ["-m", "-c", "backlight"])).out);
  const about = (await run("/usr/lib/game-table-iso/about", [], 15000)).out.split("\n").filter((l) => l.includes(": "));
  const timeZone = await ctx.zones.state();
  return { timeZone, sound, brightness, about, clock, memory, devices: devices.filter((d) => d.type === "ethernet" || d.type === "wifi"), wifiDevice, list, saved, addresses: addr.out.trim().split(/\s+/).filter((a) => a && !a.includes(":")), layout, games: { installed, job: ctx.dl.state(), phone, phoneUrl, phoneQr } };
}

/** The private games' part of the page (D-417): the key, the download, the phone's code, what is installed. */
/** "Hold'em 1.2, Skat 3.4" for the games of installed packages (installed-games --json). */
const gameNames = (packages) => (packages ?? []).flatMap((p) => (p.games ?? []).map((x) => `${x.name ?? x.id} ${x.version ?? ""}`.trim()));

function gamesSection(s, confirm) {
  const g = s.games;
  const inst = g.installed;
  const keyLine = inst?.savedKey
    ? `A game key is saved: <b>${esc(inst.key?.prefix ?? "gtk_")}…</b>${inst.key?.expiresAt ? `, it may download until ${esc(String(inst.key.expiresAt).slice(0, 10))}` : ""}.`
    : "No game key is saved.";
  const where = s.memory.on ? "The key and the games are kept on the stick." : "<b>Without memory</b> the key and the games last until power off.";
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
    ? `<div class="msg" id="confirm"><b>${names.length ? `Forget the key and remove its ${names.length} ${names.length === 1 ? "game" : "games"} from this stick?` : "Forget the key?"}</b>
        ${names.length ? `<ul>${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><div class="faint">Only the games that came with a game key are removed; the others stay. The table restarts without them (a game that is on ends).</div>` : ""}
        <div class="row" style="margin-top:10px"><form method="post" action="/games/forget"><button>${names.length ? "Forget the key and remove the games" : "Forget the key"}</button></form><a class="btn quiet-link" href="/#games">Keep them</a></div></div>`
    : "";
  return `<h2 id="games">Private games</h2>
<p class="faint">A game key (it starts with gtk_) downloads the private games it covers from games.skylar.technology, without a GitHub account. ${where}</p>
<p class="faint">A game key comes from whoever runs the Game Table service: for games.skylar.technology, ask Klaus, who makes one in the console under <i>Game keys</i>.</p>
<p>${keyLine}</p>${pk ? `<ul>${pk}</ul>` : ""}
${ask}${jobHtml}${phone}
${job?.running ? "" : `<form method="post" action="/games/download" class="net"><input class="pw" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="gtk_…" required><button>Download</button></form>
<div class="row">${g.phone ? "" : `<form method="post" action="/phone-key"><button class="quiet">Type it on a phone…</button></form>`}${(inst?.savedKey || inst?.packages?.length) && confirm !== "forget" ? `<form method="get" action="/"><input type="hidden" name="confirm" value="forget"><button class="quiet">Forget the key…</button></form>` : ""}</div>`}`;
}

function page(s, board, message, confirm = "") {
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
.faint{color:var(--soft);font-size:.85em}a.quiet-link{background:transparent;color:var(--ink);border:2px solid var(--line)}.msg{background:var(--panel);border-left:6px solid var(--accent);padding:12px 16px;border-radius:8px;margin:16px 0}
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
${s.clock ? `<div class="faint">Clock: ${esc(s.clock)}. It is set from the internet; the computer's own (hardware) clock is never changed.</div>` : ""}
<h2>Wi-Fi</h2><p class="faint">Choose a network and type its password once: it is kept on the stick and used at every start. Phones must be on the same network to join.</p>
${nets}
${saved}
${timeZoneSection(s.timeZone)}
${gamesSection(s, confirm)}
<h2>Memory</h2><p>${s.memory.on ? "On: the table's data and the Wi-Fi networks are kept on the stick." : "Off: nothing is kept after power off."}</p>${s.memory.last ? `<div class="faint">${esc(s.memory.last)}</div>` : ""}
<h2>Sound</h2>${s.sound
    ? `<form method="post" action="/sound" class="row"><input type="range" name="volume" min="0" max="100" step="5" value="${Math.round(s.sound.volume * 100)}" style="flex:1 1 260px" onchange="this.form.requestSubmit()"><span class="faint">${Math.round(s.sound.volume * 100)} %${s.sound.muted ? ", muted" : ""}</span></form>
<div class="row" style="margin-top:8px"><form method="post" action="/sound"><input type="hidden" name="mute" value="${s.sound.muted ? "off" : "on"}"><button class="quiet">${s.sound.muted ? "Unmute" : "Mute"}</button></form><form method="post" action="/sound/test"><button class="quiet">Test sound</button></form></div>
<p class="faint">The laptop's volume keys do the same. A game's own volume comes on top of this.</p>`
    : `<p class="faint">No sound output found on this computer.</p>`}
${s.brightness ? `<h2>Screen brightness</h2><form method="post" action="/brightness" class="row"><input type="range" name="percent" min="5" max="100" step="5" value="${s.brightness.percent}" style="flex:1 1 260px" onchange="this.form.requestSubmit()"><span class="faint">${s.brightness.percent} %</span></form>` : ""}
<h2>Keyboard</h2><form method="post" action="/keyboard" class="row"><select name="layout">${LAYOUTS.map(([id, name]) => `<option value="${id}"${id === s.layout ? " selected" : ""}>${esc(name)}</option>`).join("")}</select><button>Use</button></form>
<details style="margin-top:28px"><summary style="font-size:24px;font-weight:600;cursor:pointer">About this computer</summary>
<p class="faint">For finding problems with this computer's hardware: a photo of this list helps.</p>
<ul>${(s.about ?? []).map((l) => { const i = l.indexOf(": "); return `<li><b>${esc(l.slice(0, i))}</b>: ${esc(l.slice(i + 2)) || "–"}</li>`; }).join("")}</ul></details>
<h2>Power</h2><p class="faint">Power off, then take the stick out: the computer is as it was. Its own disks were never used.</p>
<div class="row"><form method="post" action="/power"><input type="hidden" name="do" value="off"><button>Power off</button></form>
<form method="post" action="/power"><input type="hidden" name="do" value="restart"><button class="quiet">Restart</button></form></div>
${s.memory.on ? "" : `<p class="msg"><b>This stick has no memory</b>: a restart or power off forgets the Wi-Fi, the game key and the games (see Memory above).</p>`}
</main>
<div id="osk" aria-hidden="true"></div>
<script>
// While a download runs or the phone's code is shown, look for a change and show it; leaving the page ends the code.
(() => {
  let leaving = false;
  const watch = document.querySelector("[data-running]") || document.getElementById("phone");
  if (watch) {
    let last = null;
    const look = async () => {
      try {
        const v = await (await fetch("/status", { cache: "no-store" })).text();
        if (last !== null && v !== last) return ((leaving = true), location.reload());
        last = v;
      } catch {}
      setTimeout(look, 1500);
    };
    look();
  }
  document.addEventListener("submit", () => (leaving = true));
  addEventListener("pagehide", () => {
    if (!leaving && document.getElementById("phone")) navigator.sendBeacon("/phone-key/cancel");
  });
})();
// The time zone (D-420): the area's zones only, in the second list (the full list, grouped, without the script).
(() => {
  const area = document.getElementById("tz-area"), zone = document.getElementById("tz-zone");
  if (!area || !zone) return;
  const groups = [...zone.querySelectorAll("optgroup")].map((g) => [g.label, [...g.children].map((o) => [o.value, o.textContent, o.selected])]);
  const show = (pick) => {
    const g = groups.find(([a]) => a === area.value) ?? groups[0];
    zone.innerHTML = "";
    for (const [v, t, sel] of g[1]) zone.add(new Option(t, v, false, pick ? sel : false));
  };
  area.addEventListener("change", () => show(false));
  show(true);
})();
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
 * The kiosk browser's first page while the table starts (D-442): `starting.html` beside this file, which the session
 * opens from the stick itself (file://), so it shows before this page answers; here too, at /starting.
 */
export const STARTING_FILE = join(dirname(fileURLToPath(import.meta.url)), "starting.html");

/** The session's progress file of this start (D-442), as the starting page shows it: JSON for its fetch. */
export async function bootStatusJson(progressFile, publicRepos) {
  const text = progressFile ? await readFile(progressFile, "utf8").catch(() => "") : "";
  return statusJson(bootStatus(text, publicRepos));
}

async function body(req) {
  let s = "";
  for await (const c of req) {
    s += c;
    if (s.length > 8192) throw new Error("too long");
  }
  return Object.fromEntries(new URLSearchParams(s));
}

/** Ends the table so that the session starts it again (D-417): the file tells the session, the signal ends the starter. */
async function restartTableDefault(file) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, new Date().toISOString() + "\n");
  return (await run("pkill", ["-TERM", "-f", "launch.ts --kiosk"])).ok;
}
/** Until the table of before has stopped (its /health is silent), at most `ms`: else the starting page would open the old board. */
async function stopped(board, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((ok) => setTimeout(ok, 250))) {
    try {
      await fetch(new URL("/health", board), { signal: AbortSignal.timeout(1000) });
    } catch {
      return;
    }
  }
}

export function start(port, board, { starter = STARTER_DEFAULT, phonePort = PHONE_PORT_DEFAULT, env = process.env, restartTable = () => restartTableDefault(restartFile), zones = timeZones(), progress = null, drawn = null, publicRepos = String(env.GAME_TABLE_PUBLIC_REPOS ?? "").split(/[\s,]+/).filter(Boolean) } = {}) {
  let statusAsked = false;
  const tokens = phoneTokens();
  // Before a key's download, the clock set from the network (D-417), for at most 20 s.
  const dl = downloads(starter, { env, prepare: () => waitForClock(20_000) });
  let expireTimer = null;
  const ctx = { starter, tokens, dl, phoneLink: null, zones };
  const closePhone = () => {
    tokens.cancel();
    phone.close();
    ctx.phoneLink = null;
    clearTimeout(expireTimer);
  };
  const phone = phoneServer({ tokens, dl, onUsed: () => setTimeout(closePhone, 3000) });
  const server = createServer(async (req, res) => {
    const send = (code, type, text, headers = {}) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-frame-options": "DENY", ...headers }), res.end(text));
    const url = new URL(req.url ?? "/", "http://x");
    if (!allowed({ method: req.method, host: req.headers.host, origin: req.headers.origin, path: url.pathname }, port)) return send(403, "text/plain", "not from this page");
    try {
      // The time zone (D-420): the table host asks which zone the computer uses, and reports a phone's.
      if (req.method === "GET" && url.pathname === "/time-zone") return send(200, "application/json", JSON.stringify(await zones.state()));
      if (req.method === "POST" && url.pathname === "/time-zone/report") {
        await zones.report((await jsonBody(req))?.timeZone);
        return send(200, "application/json", JSON.stringify(await zones.state()));
      }
      if (req.method === "GET" && url.pathname === "/starting") return send(200, "text/html; charset=utf-8", await readFile(STARTING_FILE, "utf8"));
      // The start's progress for the starting page (D-442); its first request is logged: the page is on the screen.
      // The page is a file (its origin "null"), so this one answer allows any origin: it holds only the start's steps.
      if (req.method === "GET" && url.pathname === "/boot-status.json") {
        if (!statusAsked) (statusAsked = true), console.log("starting page: on the screen, asking for the start's progress");
        if (drawn && url.searchParams.has("drawn")) await writeFile(drawn, `${(Number(url.searchParams.get("drawn")) || 0) / 1000} s\n`).catch((e) => console.log(`starting page: ${e.message}`));
        return send(200, "application/json", await bootStatusJson(progress, publicRepos), { "access-control-allow-origin": "*" });
      }
      if (req.method === "GET" && url.pathname === "/") return send(200, "text/html; charset=utf-8", page(await status(ctx), board, url.searchParams.get("m") ?? "", url.searchParams.get("confirm") ?? ""));
      // What the page watches while a download runs or the phone's code is shown (never the key).
      if (req.method === "GET" && url.pathname === "/status") {
        const j = dl.state();
        return send(200, "application/json", JSON.stringify({ job: j ? { running: j.running, finished: j.finished ?? null } : null, phone: !!tokens.active() }));
      }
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
      } else if (url.pathname === "/sound") {
        // (D-418) The board's sound output: a volume 0–100 %, or mute on/off.
        const sink = "@DEFAULT_AUDIO_SINK@";
        if (f.mute === "on" || f.mute === "off") await run("wpctl", ["set-mute", sink, f.mute === "on" ? "1" : "0"]);
        else {
          const v = Math.max(0, Math.min(100, Math.round(Number(f.volume))));
          if (!Number.isFinite(v)) return send(400, "text/plain", "volume 0 to 100");
          await run("wpctl", ["set-mute", sink, "0"]);
          await run("wpctl", ["set-volume", sink, (v / 100).toFixed(2)]);
        }
        const now = parseVolume((await run("wpctl", ["get-volume", sink])).out);
        m = now ? `Sound: ${Math.round(now.volume * 100)} %${now.muted ? ", muted" : ""}.` : "No sound output found.";
      } else if (url.pathname === "/sound/test") {
        const file = join(tmpdir(), "game-table-test-sound.wav");
        await writeFile(file, wavTone());
        const r = await run("pw-play", [file], 10000);
        m = r.ok ? "A test sound played: if you heard nothing, turn the sound up (or check the computer's speakers)." : "The test sound could not play: no sound output found.";
      } else if (url.pathname === "/brightness") {
        const p = Math.max(5, Math.min(100, Math.round(Number(f.percent))));
        if (!Number.isFinite(p)) return send(400, "text/plain", "percent 5 to 100");
        const r = await run("brightnessctl", ["-q", "-c", "backlight", "set", `${p}%`]);
        m = r.ok ? `Screen brightness: ${p} %.` : "The brightness could not be set on this computer.";
      } else if (url.pathname === "/time-zone") {
        if (f.zone === "auto") m = (await zones.automatic()) ? `The time zone comes from the phones again: ${zoneLabel((await zones.state()).timeZone)}.` : "The time zone could not be changed.";
        else if (!validZone(f.zone)) return send(400, "text/plain", "unknown time zone");
        else m = (await zones.choose(f.zone)) ? `The time zone is ${zoneLabel(f.zone)} now, also at the next starts.` : "The time zone could not be changed.";
      } else if (url.pathname === "/games/download") {
        const key = cleanKey(f.key);
        if (!GAME_KEY_RE.test(key)) m = "That is not a game key: a game key starts with gtk_ and is about 47 characters long.";
        else if (!dl.start(key)) m = "A download is running already.";
      } else if (url.pathname === "/games/forget") {
        // (D-417) The key and the games that came with a game key (the starter's --remove-games: only those), then
        // the table starts again without them.
        if (dl.running()) m = "A download is running: wait until it has finished.";
        else {
          const before = gameNames(parseStarterJson((await runStarter(starter, ["installed-games", "--json"], { env, timeoutMs: 30_000 })).out)?.packages);
          const r = await runStarter(starter, ["--forget-game-key", "--remove-games"], { env, timeoutMs: 60_000 });
          if (r.code !== 0) m = "The key could not be forgotten.";
          else if (!before.length) m = "The game key is forgotten.";
          else {
            await restartTable();
            m = `The game key is forgotten, and its ${before.length} ${before.length === 1 ? "game is" : "games are"} removed from this stick: ${before.join(", ")}. The table restarts without them.`;
          }
        }
      } else if (url.pathname === "/games/restart") {
        // The session sees the file and starts the table again (with the new games) instead of powering off.
        // Then this page gives way to the starting page, which shows how far it is and opens the board (D-506).
        if ((await restartTable()) !== false) {
          await stopped(board);
          return send(303, "text/plain", "", { location: `/starting?${new URLSearchParams({ board, status: `http://127.0.0.1:${port}/boot-status.json` })}` });
        }
        m = "The table could not be restarted. Restart the computer with the button at the end of this page.";
      } else if (url.pathname === "/phone-key") {
        const ip = await lanAddress();
        if (!ip) m = "This computer is not on a network: connect it to the Wi-Fi first, then the phone can reach it.";
        else {
          const t = tokens.create();
          try {
            await phone.open(phonePort);
            ctx.phoneLink = `http://${ip}:${phonePort}/k/${t.token}`;
            clearTimeout(expireTimer);
            expireTimer = setTimeout(closePhone, t.expires - Date.now());
          } catch {
            closePhone();
            m = "The phone's page could not be opened.";
          }
        }
      } else if (url.pathname === "/phone-key/cancel") {
        closePhone();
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
  // The kept time zone is the system's again before the page answers, so the board's browser starts in it (D-420).
  zones.restore().catch((e) => console.error(`time zone: ${e?.message ?? e}`)).finally(() => server.listen(port, "127.0.0.1"));
  server.on("close", closePhone);
  return server;
}

if (import.meta.main) {
  const arg = (n, d) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : d;
  };
  start(Number(arg("port", "8090")), arg("board", "http://localhost:8080/board/"), { starter: arg("starter", STARTER_DEFAULT), phonePort: Number(arg("phone-port", String(PHONE_PORT_DEFAULT))), progress: arg("progress", null), drawn: arg("drawn", null) });
  console.log(`computer page on http://127.0.0.1:${arg("port", "8090")}/`);
  try {
    qrcode();
    console.log("QR codes for the phone's game key page: ok");
  } catch (e) {
    console.error(`no QR codes for the phone's game key page: ${e.message}`);
  }
}
