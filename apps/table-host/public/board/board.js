// Board UI: lobby, seats around the edge, QR join, game surface and the lobby overlay.
// Talks to the Table Host through the board control API (same API the tests and local AI agents use).
import { renderRules } from "/shared/markdown.js";
import { ROT, W, H, SEAT_COLORS, audio, copyText, esc, gameStore, localFrame, seatName, seatPositions, touchScroll, claimServiceWorkerPage, openTableSocket } from "/shared/board-kit.js";
import { openViewer } from "/board/viewer.js";
import { hasStatistics, openStatistics, seatsByName, table as statsTable } from "/board/stats.js";
import { isPictureChoice, labelFor, pictureCards, pictureFace, sideways, turnButtons } from "/board/picture-choice.js";
import { createLobby } from "/board/lobby-view.js";
import { localQrOffered, localQrSrc, localQrWindow } from "/board/local-qr.js";
import { PICTURE_EVERY_MS, PICTURE_FADE_MS, SAVER_STYLES, WALLPAPERS, clockText, clockZone, driftBox, driftStep, nextWallpaper, saverQr, saverQrSize, saverStyle, screenPoint, wallpaperUrl } from "/board/saver.js";
import { groupHeads } from "/board/setting-groups.js";

const KEY = window.TABLE_KEY;
/** The local address's QR code over the lobby's QR code (D-409), open or not; drawn by joinPanel(). */
const localQr = localQrWindow({ onClose: () => render() });
// A remote player's copy of the board (phase 1c): it runs inside the cloud's invite page, which carries
// requests and the live socket over a WebRTC channel. No table key, no join code, no simulations.
const REMOTE = !!window.REMOTE_BOARD;
const REMOTE_INV = new URLSearchParams(location.search).get("inv") ?? "";
if (REMOTE) claimServiceWorkerPage();
const surface = document.getElementById("surface");
const seatsEl = document.getElementById("seats");
const seatMenu = document.getElementById("seat-menu");
const center = document.getElementById("center");
const lobbyBtn = document.getElementById("lobby-button");
const overlayRoot = document.getElementById("overlay-root");
// Every window says that it is one, and its title, to a screen reader (D-490); one that says so itself is left alone.
new MutationObserver((list) => {
  for (const o of list.flatMap((m) => [...m.addedNodes])) {
    if (!o.matches?.(".overlay, .dialog-backdrop") || o.querySelector('[role="dialog"], [role="alertdialog"]')) continue;
    o.setAttribute("role", "dialog");
    o.setAttribute("aria-modal", "true");
    const title = o.querySelector("h1, h2")?.textContent.trim();
    if (title) o.setAttribute("aria-label", title);
  }
}).observe(overlayRoot, { childList: true });
const gameLayer = document.getElementById("game-layer");
const pauseLayer = document.getElementById("pause-layer");
const awayLayer = document.getElementById("away-layer");
const cornersEl = document.getElementById("corners");
const settingsBtn = document.getElementById("settings-button");
const flipBtn = document.getElementById("flip-button");
const toolsBtn = document.getElementById("tools-button");
/** What this browser keeps for this screen (the pointer, the volume, the screensaver): null where it keeps nothing. */
function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
/** The lobby (D-509): the game in view with its poster over a ribbon of all games. It draws itself; this is what it asks. */
const lobby = createLobby({
  center,
  remote: REMOTE,
  get state() { return state; },
  get games() { return games; },
  render, drawCenter, viewOnly, toolbar, joinPanel, codeWarning, cloudNotice, remoteNote, withSettings, playersLabel, tileHint,
  sideways: () => center.classList.contains("sideways"),
  // (constants of further down, which are not there yet)
  placeMark: (g) => placeMark(g),
  roomTile: (g) => roomTile(g),
  reduceMotion: () => reduceMotion(),
});
// No context menu on the table's board (D-294): on a touchscreen, a long press or a two-finger tap (which the system
// may turn into a right click) opened the browser's menu over the game. A remote board is someone's own browser:
// its menu stays.
if (!REMOTE) document.addEventListener("contextmenu", (e) => e.preventDefault());
/** The board inside "Play from the board" (D-175, board/play.html), beside one player's deck. */
const IN_PLAY = new URLSearchParams(location.search).get("in") === "play" && window.parent !== window;
/**
 * The document Fullscreen applies to (D-184): inside "Play from the board" the whole page (board and deck), not just
 * the board's frame, which would cover the deck. The page is served by the table itself, so it is the same origin.
 */
const fsDoc = (() => {
  try {
    return IN_PLAY && window.parent.document ? window.parent.document : document;
  } catch {
    return document;
  }
})();
/**
 * The mouse pointer in fullscreen (D-296): on a touchscreen it only gets in the way, so a setting next to Fullscreen
 * hides it, in fullscreen only. Out of fullscreen (Esc leaves it) it always shows, so a screen without touch is never
 * left without a pointer; in fullscreen without the setting it shows as the usual arrow. Kept per screen in this
 * browser: it depends on whether that screen is touched.
 */
/**
 * A browser that shows nothing but the board fills the screen without the page having asked: `fullscreenElement`
 * stays empty (D-317). The table says so when it was started for it (`--kiosk`, D-324), and the display mode tells of
 * a browser's own full screen (F11, an installed app). The board is full screen in either case. (The size of the
 * window is no sign: it was one once, and a guess.)
 */
const kioskMedia = (() => {
  try {
    return (fsDoc.defaultView ?? window).matchMedia("(display-mode: fullscreen)");
  } catch {
    return null;
  }
})();
/** What this start asks of the table's own screen (D-319), once the table has said it; see applyStartOptions. */
let startOptions = null;
const browserFull = () => !fsDoc.fullscreenElement && (!!kioskMedia?.matches || startOptions?.kiosk === true);
const isFull = () => !!fsDoc.fullscreenElement || browserFull();
const POINTER_KEY = "gametable.hidePointer";
const keptHidePointer = () => stored(POINTER_KEY) === "1";
let hidePointer = keptHidePointer(); // off unless switched on, or the table was started with --pointer off (D-319)
function applyPointer() {
  const full = isFull();
  // The page fullscreen applies to too: inside Play from the board, the frame around the board and the deck, and
  // the deck itself (same origin); it is asked again when the deck's page loads.
  let deckDoc = null;
  try {
    const frame = fsDoc === document ? null : fsDoc.getElementById("deck");
    if (frame && !frame.dataset.gtPointer) {
      frame.dataset.gtPointer = "1";
      frame.addEventListener("load", applyPointer);
    }
    deckDoc = frame?.contentDocument?.head ? frame.contentDocument : null;
  } catch {}
  for (const doc of new Set([document, fsDoc, deckDoc])) {
    if (!doc) continue;
    if (!doc.getElementById("gt-pointer-style")) {
      const st = doc.createElement("style");
      st.id = "gt-pointer-style";
      st.textContent = "html.gt-pointer-hidden, html.gt-pointer-hidden * { cursor: none !important; } html.gt-pointer-full { cursor: default; }";
      doc.head.appendChild(st);
    }
    doc.documentElement.classList.toggle("gt-pointer-hidden", full && hidePointer);
    doc.documentElement.classList.toggle("gt-pointer-full", full && !hidePointer);
  }
}
function setHidePointer(on) {
  hidePointer = on;
  keep(POINTER_KEY, on ? "1" : "0");
  changedHere("pointer");
  applyPointer();
}
fsDoc.addEventListener("fullscreenchange", applyPointer);
kioskMedia?.addEventListener?.("change", applyPointer);
applyPointer();
/**
 * Fullscreen across Play from the board (D-299): switching it on or off moves the board to another page (board/play.html
 * and back), and a browser leaves fullscreen on every page change; it lets a page enter fullscreen only on a tap or key.
 * So the page that leaves in fullscreen notes it for this tab (`gametable.refullscreen`), and the new page shows "Tap to
 * return to fullscreen": the next tap or key anywhere, on the board or on the deck beside it, goes fullscreen again,
 * and does nothing else.
 */
const REFULL_KEY = "gametable.refullscreen";
function noteFullscreenForNextPage() {
  try {
    if (fsDoc.fullscreenElement) sessionStorage.setItem(REFULL_KEY, "1");
  } catch {}
}
(() => {
  let pending = false;
  try {
    pending = sessionStorage.getItem(REFULL_KEY) === "1";
  } catch {}
  if (!pending || !fsDoc.fullscreenEnabled || isFull()) return; // (a kiosk browser is full screen already: nothing to return to)
  const hint = document.createElement("button");
  hint.id = "fullscreen-hint";
  hint.textContent = "⛶ Tap to return to fullscreen";
  document.getElementById("surface").appendChild(hint);
  let swallowUntil = 0;
  const types = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "keydown", "touchstart", "touchend"];
  const done = () => {
    pending = false;
    hint.remove();
    try {
      sessionStorage.removeItem(REFULL_KEY);
    } catch {}
  };
  const onInput = (e) => {
    if (pending) {
      // A browser takes a mouse press or a key as the person's doing, but a finger only when it lifts: asked for on
      // the touch itself, fullscreen is refused. Until it is back, every tap is this one's: it does nothing else.
      // The hint goes when fullscreen has come (fullscreenchange, below); refused, it stays for the next tap.
      const go = e.type === "keydown" || (e.type === "pointerdown" && e.pointerType === "mouse") || (e.type === "pointerup" && e.pointerType !== "mouse");
      if (go) {
        fsDoc.documentElement.requestFullscreen().catch(done); // refused all the same: the board is not held up for it
        swallowUntil = Date.now() + 700; // the rest of this tap: the layout changes size under the finger
      }
    } else if (Date.now() >= swallowUntil) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const t of types) window.addEventListener(t, onInput, { capture: true, passive: false });
  // Back in fullscreen another way (a tap on the deck beside the board, or the settings): nothing left to do.
  fsDoc.addEventListener("fullscreenchange", () => fsDoc.fullscreenElement && pending && done());
})();
/**
 * Master volume of this screen (D-297): every sound the board page makes, the platform's effects and a game's own
 * Web Audio (some games connect straight to the speakers, FM-1 Synth's emulator too) or <audio>, goes through one
 * gain per audio context in front of the speakers, set by a slider in the settings. Kept per screen in this browser,
 * like the pointer: the table's speaker and a remote player's laptop want different levels. Sound effects On/Off
 * (D-092) stays the table's. While the screensaver shows, nothing is heard (D-564); the volume itself stays as it is set.
 */
const VOLUME_KEY = "gametable.volume";
const keptVolume = () => {
  const raw = stored(VOLUME_KEY);
  const v = Number(raw);
  return raw !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
};
let masterVolume = keptVolume();
let hushed = false; // the screensaver shows
const heardVolume = () => (hushed ? 0 : masterVolume);
const masterGains = new Map(); // a context's speakers -> the gain in front of them
if (typeof AudioNode === "function" && typeof AudioDestinationNode === "function") {
  const connect = AudioNode.prototype.connect;
  const disconnect = AudioNode.prototype.disconnect;
  const masterFor = (dest) => {
    let g = masterGains.get(dest);
    if (!g) {
      g = dest.context.createGain();
      g.gain.value = heardVolume();
      connect.call(g, dest);
      masterGains.set(dest, g);
      // A closed context (a game that was left) is forgotten: a table runs for days.
      dest.context.addEventListener?.("statechange", () => dest.context.state === "closed" && masterGains.delete(dest));
    }
    return g;
  };
  AudioNode.prototype.connect = function (dest, ...rest) {
    return connect.call(this, dest instanceof AudioDestinationNode ? masterFor(dest) : dest, ...rest);
  };
  AudioNode.prototype.disconnect = function (dest, ...rest) {
    if (dest === undefined) return disconnect.call(this);
    return disconnect.call(this, dest instanceof AudioDestinationNode ? masterFor(dest) : dest, ...rest);
  };
}
// <audio> and <video> a game plays: the volume the game gave it, times the master volume. A volume other than the one
// set here is the game's own again (it turned its music down), and is scaled in turn.
const mediaVolumes = new WeakMap(); // element -> { own: the game's volume, set: what it plays at }
function scaleMedia(el) {
  if (!(el instanceof HTMLMediaElement)) return;
  let v = mediaVolumes.get(el);
  if (!v || Math.abs(el.volume - v.set) > 1e-4) mediaVolumes.set(el, (v = { own: el.volume, set: el.volume }));
  v.set = v.own * heardVolume();
  if (el.volume !== v.set) el.volume = v.set;
}
document.addEventListener("play", (e) => scaleMedia(e.target), true);
document.addEventListener("volumechange", (e) => scaleMedia(e.target), true);
function setMasterVolume(v) {
  masterVolume = Math.min(1, Math.max(0, v));
  keep(VOLUME_KEY, String(masterVolume));
  changedHere("sound");
  applyMasterVolume();
}
function applyMasterVolume(fade = 0.02) {
  for (const g of masterGains.values()) g.gain.setTargetAtTime(heardVolume(), g.context.currentTime, fade);
  for (const m of document.querySelectorAll("audio, video")) scaleMedia(m);
}
/** Silent with the screensaver, fading as the board does; as loud as before as soon as somebody is there again (D-564). */
function hush(on) {
  if (hushed === on) return;
  hushed = on;
  applyMasterVolume(on ? 0.6 : 0.1);
}
const watchBtn = document.getElementById("watchers-button");
const serviceNote = document.getElementById("service-note");
const viewBtn = document.getElementById("view-button");
const resultBtn = document.getElementById("result-button");
const statsBtn = document.getElementById("stats-button");

let state = null;
let games = [];
let gameMsg = null; // last game.board message
let selectedPlayer = null;
let swapping = null; // the selected player's id while the next tap on a seat swaps (D-523)

// ---------- API ----------
/** A call to the table's API; a refusal shows its reason as a toast (except for the statuses in `quiet`) and throws. */
async function api(method, path, body, { quiet = [] } = {}) {
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers: { ...(KEY ? { "x-table-key": KEY } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (!quiet.includes(res.status)) toast(data.error ?? `Request failed (${res.status})`);
    throw new Error(data.error);
  }
  return data;
}
const act = (method, path, body) => api(method, path, body).catch(() => {});

/** A short message at the edge the board faces (D-525); a longer one, such as a refusal that says why (D-397), stays longer. */
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  placeToast(t);
  setTimeout(() => t.remove(), Math.max(3500, String(msg).length * 50));
}
/** Along the edge the board faces, to be read from there, like the windows; also when the board turns meanwhile (render). */
function placeToast(t) {
  const edge = state ? overlayEdge() : "south";
  if (t.dataset.edge === edge) return;
  t.dataset.edge = edge;
  const off = 24 + t.offsetHeight / 2; // its middle's way from that edge
  const [x, y] = { south: ["50%", `calc(100% - ${off}px)`], north: ["50%", `${off}px`], west: [`${off}px`, "50%"], east: [`calc(100% - ${off}px)`, "50%"] }[edge];
  Object.assign(t.style, { left: x, top: y, bottom: "auto", transform: `translate(-50%, -50%) rotate(${ROT[edge]}deg)` });
}

// Dialogs and overlays face the current front edge, like the rest of the board. The overlay root lies outside the
// turned surface, so on a remote board it is upright for its player already: there they face no edge (D-157).
const overlayEdge = () => (REMOTE ? "south" : viewEdge());
function faceFront(el) {
  if (!state) return el;
  el.style.transform = `rotate(${ROT[overlayEdge()]}deg)`;
  // Lying across the screen, a window's height is the screen's width (D-373): `faces-side` lets its CSS bound it so.
  el.classList.toggle("faces-side", sideways(overlayEdge()));
  return el;
}

/**
 * Set an element's markup only when it changed (kept in `dataset.html`): a layer redrawn on every lobby state keeps its
 * buttons (a tap that started on one is not lost) and its animations run on.
 */
function putHtml(el, html) {
  if (el.dataset.html === html) return;
  el.innerHTML = html;
  el.dataset.html = html;
}

/**
 * Fill an overlay that redraws on every lobby state. In a game of AI players that is several times a second: rebuilding
 * an unchanged panel reset its scroll position (Done scrolled out of reach) and could lose a tap that started on a
 * button that was replaced before the finger lifted. So it is rebuilt only when its content changes, and keeps its
 * scroll position when it is.
 *
 * A window drawn anew keeps its panel element (D-381): only what is inside it is replaced, and the panel takes the new
 * markup's attributes. Its wide bar stays in place with it (the same thumb, never out of the page) and a finger
 * dragging it or the thumb keeps going: a window that redraws while it opens (Advanced, when the platform's version
 * arrives) replaced the whole panel, which ended a drag that had started and left the thumb found a moment before out
 * of the page.
 */
const PANEL_OWN = ["touch-scroll", "scrolls", "faces-side"]; // classes the panel gets from touchScroll and faceFront
function setPanel(o, html) {
  if (o.dataset.html !== html) {
    const old = o.querySelector(":scope > .panel");
    const top = old?.scrollTop ?? 0;
    const t = document.createElement("template");
    t.innerHTML = html;
    const fresh = t.content.firstElementChild;
    if (old && o.childElementCount === 1 && t.content.childElementCount === 1 && fresh.classList.contains("panel")) {
      for (const a of [...old.attributes]) if (a.name !== "class" && a.name !== "style" && !fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
      for (const a of fresh.attributes) if (a.name !== "class" && a.name !== "style") old.setAttribute(a.name, a.value);
      const own = PANEL_OWN.filter((c) => old.classList.contains(c));
      old.className = fresh.className;
      old.classList.add(...own);
      const turn = old.style.transform; // (faceFront's)
      old.style.cssText = fresh.style.cssText;
      old.style.transform ||= turn;
      // Everything but the bar's rail goes (taking the rail out, even for a moment, would let go of a thumb in hand).
      for (const n of [...old.childNodes]) if (!n.classList?.contains("scroll-rail")) n.remove();
      old.append(...fresh.childNodes);
    } else o.innerHTML = html;
    o.dataset.html = html;
    const panel = o.querySelector(":scope > .panel");
    if (panel) {
      panel.scrollTop = top;
      touchScroll(panel); // a wide bar and the fingers themselves, for the table's touchscreen (D-306); drawn anew, so again
    }
  }
  const panel = o.querySelector(".panel");
  if (panel) faceFront(panel);
}

/**
 * Everything that scrolls in a window of the board scrolls for a finger (D-306): the wide bar and the fingers
 * themselves, also in windows that are not filled with setPanel and in the lists inside them. Looked for when a window
 * is drawn; `touchScroll` sets an element up once and only measures after that.
 */
const SCROLLERS = ".overlay > .panel:not(.stats-panel):not(.viewer-panel), .dialog-backdrop > .dialog.form, .viewer-panel .scroll, .viewer-panel .step, pre.raw, .live-trace, .summary-scroll";
let scrollersDue = 0;
function findScrollers() {
  cancelAnimationFrame(scrollersDue);
  scrollersDue = requestAnimationFrame(() => {
    for (const el of document.querySelectorAll(SCROLLERS)) if (!el.classList.contains("touch-scroll")) touchScroll(el); // (set up once; it looks after itself)
  });
}
new MutationObserver(findScrollers).observe(overlayRoot, { childList: true, subtree: true });

// Escape closes the topmost dialog or overlay, as a tap beside it does (each one decides what that means: a
// confirmation is cancelled, the settings close; their changes are already applied). Their own Escape handlers, where
// they have one, are not needed as well.
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape") return;
    const top = overlayRoot.lastElementChild;
    // With no window over the board, the local address's QR code over the lobby's QR code (D-409).
    if (!top) return void (localQr.isOpen() && (e.preventDefault(), closeLocalQr()));
    e.preventDefault();
    e.stopImmediatePropagation();
    top.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  },
  true,
);

/**
 * Quit the table from its own board (D-315): where the table's computer shows nothing but the board (a kiosk browser,
 * which a page cannot close), this is the way out. Asked first; then the table ends, and whatever started it closes
 * the browser. If the browser stays, the page says what happened.
 */
async function quitTable() {
  // On another screen (D-389) the table runs on the table's computer, and that is where it stops.
  const where = onScreen ? "on the table's computer, not only on this screen" : "on this computer";
  if (!(await confirmDialog("Quit the table?", state.phase === "active" || state.phase === "paused" ? `Game Table stops ${where}. The game that is on ends, and the phones lose the table.` : `Game Table stops ${where}, and the phones lose the table.`, "Quit the table"))) return;
  try {
    await api("POST", "/quit");
  } catch (err) {
    return toast(err.message || "The table could not be quit");
  }
  document.body.innerHTML = `<div id="quit-note" style="position:fixed;inset:0;display:grid;place-items:center;text-align:center;font:28px var(--text);color:var(--ink)"><div><div style="font:600 44px var(--display);margin-bottom:14px">Game Table has quit</div><div style="color:var(--ink-soft)">Start it again from its icon${onScreen ? " on the table's computer" : ""}. This window can be closed.</div></div></div>`;
}

function confirmDialog(title, text, okLabel = "Confirm") {
  return new Promise((resolve) => {
    const d = document.createElement("div");
    d.className = "dialog-backdrop";
    d.innerHTML = `<div class="dialog"><h2>${esc(title)}</h2><div class="muted">${esc(text)}</div>
      <div class="actions"><button data-x="no">Cancel</button><button class="primary" data-x="yes">${esc(okLabel)}</button></div></div>`;
    d.addEventListener("click", (e) => {
      const x = e.target.dataset?.x;
      if (x || e.target === d) {
        d.remove();
        resolve(x === "yes");
      }
    });
    faceFront(d.querySelector(".dialog"));
    overlayRoot.appendChild(d);
  });
}

/**
 * A message that must be acknowledged (D-146): only its OK button closes it, not a tap beside it. Escape, which the board
 * sends as a click on the backdrop (not a tap by a person), closes it too.
 */
function noticeDialog(title, text, okLabel = "OK") {
  return new Promise((resolve) => {
    const d = document.createElement("div");
    d.className = "dialog-backdrop notice";
    d.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true"><h2>${esc(title)}</h2><div class="muted">${esc(text)}</div>
      <div class="actions"><button class="primary" data-x="ok">${esc(okLabel)}</button></div></div>`;
    d.addEventListener("click", (e) => {
      if (e.target.dataset?.x === "ok" || (e.target === d && !e.isTrusted)) {
        d.remove();
        resolve();
      }
    });
    faceFront(d.querySelector(".dialog"));
    overlayRoot.appendChild(d);
    d.querySelector("[data-x=ok]").focus();
  });
}

/**
 * A local table, said once (D-251): without the Game Table service (CLOUD_URL empty, `local-table.sh --offline`) only
 * people here can join, by the QR code on this network; games from git checkouts on this computer (local-table.sh
 * --all-games or --extra) run those clones at their branches, not what GitHub has. The other games' repositories too
 * (D-289): those the service delivers (its configured repositories, as GitHub has them now) and those the packages'
 * starter downloaded, each with its branch, and the packages it installed with a game key (D-362: as released then, not
 * GitHub as it is now); those two as one number, with the list folded (D-551). Each game with its version, and games-service with the platform's: versions
 * people compare, not commits (D-290). The service's arrive a moment after the board starts, so an open notice fills
 * in as they come. Shown after the board starts, until dismissed; it comes back only when what it says
 * changes (another branch, the service back). Not on a remote board.
 */
const LOCAL_NOTICE_KEY = "gametable.localNotice";
let localNoticeShown = false;
let localNotice = null; // the open notice's body, refreshed with each state while it is open
let localNoticePlatform = null; // the platform's version for its own clone (GET /version), when it has one: not "dev"
function localNoticeBody() {
  const noService = state.cloud?.status === "disabled";
  const checkouts = state.checkouts ?? [];
  // Only the games the board lists (no test games), each with its version.
  const named = (id) => {
    const g = games.find((g) => g.id === id);
    return g ? `${esc(g.name)} <span class="version">${esc(g.version)}</span>` : esc(id);
  };
  const service = noService
    ? `<p><b>No Game Table service.</b> This table runs on its own: people here join by the QR code, on the same network.
        Remote players and watchers can't join.</p>`
    : "";
  const repoLine = (r) =>
    `<li><b>${esc(r.name)}</b>${r.platform && localNoticePlatform ? ` ${esc(localNoticePlatform)}` : ""}${r.branch ? ` · branch <code>${esc(r.branch)}</code>` : ""}${r.changed ? ", with changes not committed" : ""}<br><span class="faint">${r.games.map(named).join(", ")}</span></li>`;
  const clones = checkouts.length
    ? `<p><b>Games from the clones on this computer</b>, not from GitHub: each runs as its checkout is now.</p>
       <ul class="local-checkouts">${checkouts.map((c) => repoLine({ ...c, games: c.games.filter((id) => games.some((g) => g.id === id)) })).join("")}</ul>`
    : "";
  // The other games, by repository and how they came.
  const byRepo = (via) => {
    const repos = new Map();
    for (const g of games.filter((g) => g.via === via)) {
      const k = `${g.repo}@${g.branch ?? ""}@${g.commit ?? ""}`;
      if (!repos.has(k)) repos.set(k, { name: g.repo, branch: g.branch, commit: g.commit, games: [] });
      repos.get(k).games.push(g.id);
    }
    return [...repos.values()];
  };
  const served = byRepo("service");
  const fromService = noService
    ? ""
    : served.length
      ? `<p><b>Games from the Game Table service</b>: the repositories configured there, as GitHub has them now. A newer version
          comes to this table when the service has it.</p><ul class="local-checkouts">${served.map(repoLine).join("")}</ul>`
      : `<p><b>Other games come from the Game Table service</b>: the repositories configured there, as GitHub has them now.
          They show up here as they arrive.</p>`;
  // What the packages' starter brought (D-551): how many games are here and that they stay up to date, the list with the
  // versions on a tap. Not "downloaded when this table started": without the internet they are those from before, and
  // on the USB stick those that came with it. The built-in games are kept up to date the same way (D-502).
  const downloaded = byRepo("download"), packaged = byRepo("package");
  let own = "";
  if (downloaded.length || packaged.length) {
    const builtIn = games.filter((g) => !g.repo && !checkouts.some((c) => c.games.includes(g.id))).map((g) => g.id);
    const lines = [...(builtIn.length ? [{ name: "Built in", games: builtIn }] : []), ...downloaded, ...packaged.map((r) => ({ ...r, name: `${r.name} (game key)` }))]
      .map((r) => (r.branch === "production" ? { ...r, branch: "" } : r));
    const n = lines.reduce((sum, r) => sum + r.games.length, 0);
    own = `<p><b>${n} games are on this computer.</b> When the table starts with the internet, it looks for newer versions of them.</p>
      <details><summary>Games and versions</summary><ul class="local-checkouts">${lines.map(repoLine).join("")}</ul></details>`;
  }
  return `${service}${clones}${own}${fromService}`;
}
function showLocalNotice() {
  if (localNotice) return putHtml(localNotice, localNoticeBody());
  if (localNoticeShown || REMOTE || !state?.localTable) return;
  const noService = state.cloud?.status === "disabled";
  const checkouts = state.checkouts ?? [];
  // Packages installed with a game key (D-362) count too, by their commit (a new package is a change worth saying).
  const downloads = [...new Set(games.filter((g) => g.via === "download").map((g) => `${g.repo}@${g.branch ?? ""}`))].sort()
    .concat([...new Set(games.filter((g) => g.via === "package").map((g) => `package:${g.repo}@${g.branch ?? ""}@${g.commit ?? ""}`))].sort());
  if (!noService && !checkouts.length && !downloads.length) return;
  localNoticeShown = true;
  const key = JSON.stringify([noService, checkouts.map((c) => [c.name, c.branch, c.commit, c.changed]), ...(downloads.length ? [downloads] : [])]);
  try {
    if (localStorage.getItem(LOCAL_NOTICE_KEY) === key) return;
  } catch {}
  const d = document.createElement("div");
  d.className = "dialog-backdrop notice local-notice";
  d.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true"><h2>A local table</h2><div class="muted">${localNoticeBody()}</div>
    <div class="actions"><button class="primary" data-x="ok">Got it</button></div></div>`;
  localNotice = d.querySelector(".muted");
  localNotice.dataset.html = localNoticeBody();
  api("GET", "/version").then((v) => ((localNoticePlatform = v?.version && v.version !== "dev" ? v.version : null), localNotice && showLocalNotice())).catch(() => {});
  // "Got it" (or Escape, or a tap beside it) dismisses it for good, until what it says changes.
  d.addEventListener("click", (e) => {
    if (e.target.dataset?.x !== "ok" && e.target !== d) return;
    try {
      localStorage.setItem(LOCAL_NOTICE_KEY, key);
    } catch {}
    localNotice = null;
    d.remove();
  });
  faceFront(d.querySelector(".dialog"));
  overlayRoot.appendChild(d);
}

/**
 * Why a number typed into a form field is not allowed, in the field's own words, or null when it is (D-146). The table
 * checks again, but its refusal would come only after the form has closed.
 */
function numberProblem(f, raw) {
  const name = f.label ?? f.key;
  const lo = f.min !== undefined;
  const hi = f.max !== undefined;
  const range = lo && hi ? `from ${f.min} to ${f.max}` : lo ? `${f.min} or more` : hi ? `${f.max} or less` : "";
  const n = Number(raw);
  if (String(raw).trim() === "" || !Number.isFinite(n)) return `${name} needs a number${range ? `, ${range}` : ""}.`;
  if (f.type === "int" && !Number.isInteger(n)) return `${name} needs a whole number${range ? `, ${range}` : ""}.`;
  if ((lo && n < f.min) || (hi && n > f.max)) return `${name} can be ${range}. ${n} is too ${lo && n < f.min ? "low" : "high"}.`;
  return null;
}

/**
 * A setting that applies only with certain values of others (D-245): `when: { board: "random" }` (a value or a list of
 * them). Otherwise it is disabled and blank in forms, left out of the settings window, and keeps its default.
 */
function settingActive(f, values, fields = []) {
  if (!f.when) return true;
  return Object.entries(f.when).every(([k, want]) => {
    const v = values[k] ?? fields.find((x) => x.key === k)?.default;
    return [].concat(want).map(String).includes(String(v));
  });
}
/**
 * What a choice means (D-246): a setting's `hints` for its value, e.g. a board's description; "" without one. A number's
 * hints hold from their value up to the next one (D-524): Chess's "1200" also says what 1300 is like.
 */
const hintFor = (f, v) => {
  if (!f.hints) return "";
  if (f.type !== "int" && f.type !== "number") return f.hints[String(v)] || "";
  const from = Object.keys(f.hints).map(Number).filter((n) => n <= Number(v));
  return from.length ? f.hints[String(Math.max(...from))] : "";
};
// How a setting's value reads (D-248), `labelFor`, comes from picture-choice.js, which needs it for its cards.

/**
 * A pulldown that turns with its window (D-248). A native <select> opens its list upright on the screen, so on a board
 * facing another edge the list read sideways or upside down. The select stays (keyboards and tests use it), with a
 * cover over it: a tap opens the options as buttons under it, inside the window, and picking one changes the select as
 * a choice there would (input and change events).
 */
const pickWrap = (select) => `<span class="pick"><span class="pick-face">${select}<button type="button" class="pick-cover" tabindex="-1" aria-hidden="true"></button></span></span>`;
document.addEventListener("click", (e) => {
  const t = e.target;
  const cover = t.closest?.(".pick-cover");
  const opt = t.closest?.(".pick-menu button");
  for (const m of document.querySelectorAll(".pick-menu")) if (!m.contains(t) && m.parentElement !== cover?.closest(".pick")) m.remove();
  if (opt) {
    const pick = opt.closest(".pick");
    const sel = pick.querySelector("select");
    pick.querySelector(".pick-menu").remove();
    if (sel && sel.value !== opt.dataset.val) {
      sel.value = opt.dataset.val;
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return;
  }
  if (!cover) return;
  const pick = cover.closest(".pick");
  const open = pick.querySelector(".pick-menu");
  if (open) return void open.remove();
  const sel = pick.querySelector("select");
  if (!sel || sel.disabled) return;
  const m = document.createElement("span");
  m.className = "pick-menu";
  m.setAttribute("role", "listbox");
  m.innerHTML = [...sel.options].map((o) => `<button type="button" role="option" class="${o.selected ? "on" : ""}" aria-selected="${o.selected}" data-val="${esc(o.value)}">${esc(o.textContent)}</button>`).join("");
  pick.appendChild(m);
});
/**
 * The picture choice (D-373): a choice setting with `pictures` opens a window of its own instead of a pulldown. Cards
 * in a grid, each with the value's picture (from the game's assets), its name and a short detail; it scrolls for one or
 * two fingers with the wide bar (D-306) when they don't fit. A tap on a card picks it and closes the window; ✕, a tap
 * beside it or Escape close it without a change. It starts facing the edge the board's windows face and follows the
 * board as they do, until one of its four turn buttons turns it to read from another edge of the table; a remote
 * board's window is upright for its player already and has none. `valid()` says whether the choice can still be made
 * (the game not started, the setting still applying): when it can't, the window goes.
 */
const pictureFaceHtml = (f, v, game) => {
  const c = pictureFace(f, v, game);
  if (!c) return "";
  return `${c.image ? `<img class="pc-thumb" src="${esc(c.image)}" alt="" draggable="false">` : `<span class="pc-thumb none" aria-hidden="true"></span>`}<span class="pc-face-text"><span class="pc-face-name">${esc(c.label)}</span>${c.detail ? `<small class="pc-face-detail">${esc(c.detail)}</small>` : ""}</span><span class="chev" aria-hidden="true">›</span>`;
};
const pictureButton = (f, v, game, attr) => `<button type="button" class="pc-open" ${attr} aria-haspopup="dialog" aria-label="${esc(f.label ?? f.key)}: ${esc(labelFor(f, v))}. Tap to choose">${pictureFaceHtml(f, v, game)}</button>`;
function openPictureChoice(f, value, { game = null, onPick = () => {}, valid = () => true } = {}) {
  overlayRoot.querySelector(".overlay.picture-choice")?.remove();
  const o = document.createElement("div");
  o.className = "overlay picture-choice";
  const title = f.label ?? f.key;
  const cards = pictureCards(f, value, game);
  let edge = overlayEdge();
  let ownEdge = false; // turned by its own buttons: it no longer follows the board
  o.innerHTML = `<div class="pc-frame" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="pc-window"><div class="pc-head"><h2>${esc(title)}</h2><span class="faint pc-count">${cards.length} to choose from · tap one</span>
        <button type="button" class="pc-close" data-pc-close aria-label="Close without a change">✕</button></div>
        <div class="pc-scroll"><div class="pc-grid">${cards.map((c) => `<button type="button" class="pc-card ${c.on ? "on" : ""}" data-pc-value="${esc(c.value)}" aria-pressed="${c.on}">
          <span class="pc-pic">${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy" draggable="false">` : `<span class="pc-none" aria-hidden="true"></span>`}</span>
          <span class="pc-name">${esc(c.label)}</span>${c.detail ? `<span class="pc-detail">${esc(c.detail)}</span>` : ""}${c.on ? `<span class="pc-chosen">Chosen</span>` : ""}</button>`).join("")}</div></div></div>
      <div class="pc-turns"></div></div>`;
  const frame = o.querySelector(".pc-frame");
  const scroller = o.querySelector(".pc-scroll");
  const turn = (to) => {
    edge = to;
    frame.style.transform = `rotate(${ROT[edge]}deg)`;
    frame.classList.toggle("faces-side", sideways(edge));
    frame.dataset.edge = edge;
    o.querySelector(".pc-turns").innerHTML = REMOTE
      ? ""
      : turnButtons(edge).map((t) => `<button type="button" class="pc-turn ${t.pos} ${t.current ? "current" : ""}" data-pc-turn="${t.edge}" aria-label="Turn this window to the ${t.edge} side" aria-pressed="${t.current}"><span class="arrow" aria-hidden="true">➜</span><small>${t.edge[0].toUpperCase()}${t.edge.slice(1)}</small></button>`).join("");
  };
  const close = () => o.remove();
  // Called as the board draws (render): the board turned, or the choice can no longer be made.
  o.follow = () => {
    if (!valid()) return close();
    if (!ownEdge && overlayEdge() !== edge) turn(overlayEdge());
  };
  o.addEventListener("click", (e) => {
    if (e.target === o) return close();
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.pcClose !== undefined) return close();
    if (b.dataset.pcTurn) return ((ownEdge = true), turn(b.dataset.pcTurn));
    if (b.dataset.pcValue !== undefined) {
      close();
      if (valid()) onPick(b.dataset.pcValue);
    }
  });
  turn(edge);
  overlayRoot.appendChild(o);
  touchScroll(scroller);
  // The chosen card in sight, in the middle where it can be.
  const on = o.querySelector(".pc-card.on");
  if (on) {
    scroller.scrollTop = Math.max(0, on.offsetTop - (scroller.clientHeight - on.offsetHeight) / 2);
    on.focus({ preventScroll: true });
  }
  return o;
}

/** A fresh value for an int setting with `random: true` (D-245), e.g. a board's seed: from max(min, 1) to max. */
const randomFor = (f) => {
  const lo = Math.max(f.min ?? 1, 1);
  const hi = f.max ?? 999999;
  return lo + Math.floor(Math.random() * (hi - lo + 1));
};
/**
 * A field the board's pads fill (D-252): a number opens the number pad, text the board's keyboard, by a tap or Enter,
 * in any window (the one that chooses a game, an AI player's, the simulation). The field itself takes no typing: the
 * board is a touchscreen without a keyboard, and a real keyboard types into the pad. Its range, type and label ride on
 * data- attributes; a value picked fires input and change, as typing did.
 */
function padInput(f, v, off = false) {
  const text = f.type === "string";
  const attrs = text
    ? `data-textpad data-max="${esc(f.max ?? 48)}"`
    : `data-pad data-type="${f.type === "number" ? "number" : "int"}" ${f.min !== undefined ? `data-min="${esc(f.min)}"` : ""} ${f.max !== undefined ? `data-max="${esc(f.max)}"` : ""}`;
  return `<input type="text" readonly inputmode="none" autocomplete="off" ${attrs} data-label="${esc(f.label ?? f.key)}" name="${esc(f.key)}" value="${off ? "" : esc(v ?? "")}" ${off ? "disabled" : ""} aria-label="${esc(f.label ?? f.key)}: tap to type">`;
}
function openPadFor(el) {
  if (el.disabled) return;
  const set = (v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const num = (k) => (el.dataset[k] === undefined || el.dataset[k] === "" ? undefined : Number(el.dataset[k]));
  if (el.dataset.textpad !== undefined) return openNamePad(el.value, set, el.dataset.label, { max: num("max") ?? 48, text: true, saveLabel: "OK" });
  openNumberPad(el.dataset.label ?? "", el.value, { type: el.dataset.type, min: num("min"), max: num("max") }, set);
}
document.addEventListener("click", (e) => {
  const el = e.target.closest?.("input[data-pad], input[data-textpad]");
  if (el) openPadFor(el);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.matches?.("input[data-pad], input[data-textpad]")) return;
  e.preventDefault();
  openPadFor(e.target);
});

/** A whole number with a wide range (a seed): typed on the board's number pad, not stepped or typed in a field (D-245, D-250). */
const onPad = (f) => f.type === "int" && (f.max ?? Infinity) - (f.min ?? -Infinity) > 1000;
/** Digits an int field takes at most (D-245): those of its largest value, plus a minus sign when it may be negative. */
const intDigits = (f) => (f.max !== undefined ? String(Math.trunc(Math.abs(f.max))).length : 9) + ((f.min ?? 0) < 0 ? 1 : 0);
/** A whole number as typed: digits only (a leading minus where negatives are allowed), at most intDigits (D-245). */
const intTyped = (f, raw) => {
  const neg = (f.min ?? 0) < 0 && String(raw).trim().startsWith("-");
  return ((neg ? "-" : "") + String(raw).replace(/\D/g, "")).slice(0, intDigits(f));
};
/**
 * The settings to send when one changes (D-245): with it, any `random` setting that only now applies gets a fresh
 * value (choosing a random board draws a new seed).
 */
function settingPatch(key, value) {
  const fields = gameFields();
  const before = { ...(state.game?.settings ?? {}) };
  const after = { ...before, [key]: value };
  const patch = { [key]: value };
  for (const f of fields) if (f.random && f.when && settingActive(f, after, fields) && !settingActive(f, before, fields)) patch[f.key] = randomFor(f);
  return patch;
}

/**
 * A small form for manifest-described fields (game settings, AI options). Resolves with the values,
 * or null when cancelled.
 */
/** Plain text with its https:// links as links (opening a new tab), for a game's notes. */
const linkified = (text) => esc(text).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

/** A form for settings or options; `note`: a game's text under the fields (an AI engine's licence, D-224). */
/**
 * A game's description with its settings filled in (D-238): `{key}` names a setting and shows its value, as chosen or
 * the manifest's default ("first to {target} points"). `{key.hint}` shows what the chosen value means, its `hints`
 * text (D-249): in the window that chooses the game, a paragraph about the board chosen; on the tile (`hints: false`)
 * nothing. Anything else in braces stays as it is.
 */
function withSettings(text, fields = [], values = {}, { hints = true } = {}) {
  const out = String(text ?? "").replace(/\{(\w+)(\.hint)?\}/g, (m, key, hint) => {
    const f = fields.find((x) => x.key === key);
    if (!f) return m;
    const v = values[key] ?? f.default;
    if (hint) return hints ? hintFor(f, v) : "";
    return f.type === "bool" ? (v ? "on" : "off") : f.type === "enum" ? labelFor(f, v) : String(v);
  });
  return out.trim();
}
/** Settings whose meaning the description shows as `{key.hint}` (D-249): no second copy under the field. */
const hintsInText = (text) => new Set([...String(text ?? "").matchAll(/\{(\w+)\.hint\}/g)].map((m) => m[1]));

function formDialog(title, intro, fields, values = {}, { okLabel = "OK", note = "", game = null } = {}) {
  // Pictures of a picture choice (D-373) come from the game's assets: the game being chosen, else the chosen game's
  // (an AI player's options).
  const pictureGame = game ?? chosenGame();
  return new Promise((resolve) => {
    const d = document.createElement("div");
    d.className = `dialog-backdrop ${game ? "choosing" : ""}`;
    const now = { ...values };
    const inIntro = hintsInText(intro);
    // A heading where the fields change group (D-436): the game's setting groups, then "New AI players" (D-392).
    const heads = groupHeads(fields);
    const input = (f) => {
      let v = values[f.key] ?? f.default;
      // A picture choice (D-373): its value in a hidden field, and a button showing it that opens the window of cards.
      if (isPictureChoice(f)) {
        const on = settingActive(f, now, fields);
        return `<input type="hidden" name="${esc(f.key)}" value="${on ? esc(v ?? "") : ""}" ${on ? "" : "disabled"}>${pictureButton(f, v, pictureGame, `data-pictures="${esc(f.key)}"`)}`;
      }
      // A setting that doesn't apply now (D-245): disabled, at its default (a number blank), and hidden; it keeps its
      // kind (a pulldown, a switch), so that it is the right field once it applies (D-436). A random one that does
      // apply gets a fresh value.
      const off = !settingActive(f, now, fields);
      const dis = off ? "disabled" : "";
      if (off) v = f.default;
      // (A number: an AI option's `random` value, D-226, is drawn by the table or the exchange window, D-352.)
      else if (f.random && f.type !== "enum" && (v === undefined || v === f.default)) v = now[f.key] = randomFor(f);
      // Numbers on the number pad, text on the board's keyboard (D-250, D-252): the board has no keyboard of its own.
      if (f.type === "int" || f.type === "number" || f.type === "string") return padInput(f, v, off);
      if (f.type === "enum") return pickWrap(`<select name="${f.key}" ${dis}>${f.values.map((x) => `<option value="${esc(x)}" ${String(v) === x ? "selected" : ""}>${esc(labelFor(f, x))}</option>`).join("")}</select>`);
      if (f.type === "bool") return `<input type="checkbox" name="${f.key}" ${v ? "checked" : ""} ${dis}>`;
      return `<input type="text" name="${f.key}" value="${esc(v ?? "")}" ${dis}>`;
    };
    d.innerHTML = `<div class="dialog form"><h2>${esc(title)}</h2>${intro ? `<div class="muted form-intro">${esc(withSettings(intro, fields, values))}</div>` : ""}
      <div class="fields">${fields.map((f, i) => `${heads[i] ? `<div class="fields-group" data-group="${esc(heads[i].id)}"><div class="eyebrow">${esc(heads[i].title)}</div>${heads[i].note ? `<div class="faint">${esc(heads[i].note)}</div>` : ""}</div>` : ""}<label ${settingActive(f, now, fields) ? "" : "hidden"}><span>${esc(f.label ?? f.key)}</span>${input(f)}${f.hints && !inIntro.has(f.key) ? `<small class="field-hint" data-hint="${f.key}">${esc(hintFor(f, now[f.key] ?? f.default))}</small>` : ""}</label>`).join("") || `<div class="faint">${state?.game ? "Nothing to set for this game." : "Pick a game to choose how it plays."}</div>`}</div>
      ${note ? `<div class="faint form-note">${linkified(note)}</div>` : ""}
      <div class="actions"><button data-x="no">Cancel</button><button class="primary" data-x="yes">${esc(okLabel)}</button></div></div>`;
    // The description follows the settings while they change (D-238): "first to 8 points" as 8 is typed.
    const introEl = () => d.querySelector(".form-intro");
    const current = () => Object.fromEntries(fields.map((f) => {
      const el = d.querySelector(`[name="${f.key}"]`);
      return [f.key, f.type === "bool" ? el.checked : f.type === "int" || f.type === "number" ? (el.value === "" || el.disabled ? f.default : Number(el.value)) : el.value];
    }));
    // Only digits in a whole number (D-245): "e", ".", "-" and "--" were let through by number fields.
    const digitsOnly = (e) => {
      const f = fields.find((x) => x.key === e.target.name);
      if (f?.type !== "int") return;
      const v = intTyped(f, e.target.value);
      if (v !== e.target.value) e.target.value = v;
    };
    // Settings that apply only with others (D-245) follow them: hidden (D-248), disabled and blank, or back with a fresh
    // random value.
    const whens = () => {
      const vals = current();
      for (const f of fields) {
        if (!f.when) continue;
        const el = d.querySelector(`[name="${f.key}"]`);
        const on = settingActive(f, vals, fields);
        if (on === !el.disabled) continue;
        el.disabled = !on;
        el.closest("label").hidden = !on;
        // Back to its default either way (a switch by `checked`, D-436); a number is blank while it doesn't apply, and a
        // random one gets a fresh value when it comes to.
        if (f.type === "bool") el.checked = !!f.default;
        else if (f.type === "enum") el.value = String(f.default ?? "");
        else if (!on) el.value = "";
        else el.value = String(f.random ? randomFor(f) : f.default ?? "");
      }
    };
    // A choice's description follows the choice (D-246).
    const hints = () => {
      const vals = current();
      for (const el of d.querySelectorAll("[data-hint]")) el.textContent = hintFor(fields.find((f) => f.key === el.dataset.hint), vals[el.dataset.hint]);
    };
    // A picture choice's button shows the value chosen (D-373).
    const faces = () => {
      for (const b of d.querySelectorAll("[data-pictures]")) {
        const f = fields.find((x) => x.key === b.dataset.pictures);
        const v = d.querySelector(`[name="${f.key}"]`).value || f.default;
        const html = pictureFaceHtml(f, v, pictureGame);
        if (b.dataset.face !== html) (b.innerHTML = html), (b.dataset.face = html);
        b.setAttribute("aria-label", `${f.label ?? f.key}: ${labelFor(f, v)}. Tap to choose`);
      }
    };
    // A group's heading goes with its last field shown (D-436): a group whose settings all don't apply now has none.
    const headsShown = () => {
      for (const h of d.querySelectorAll(".fields-group")) {
        let shown = false;
        for (let el = h.nextElementSibling; el && !el.classList.contains("fields-group"); el = el.nextElementSibling) if (el.tagName === "LABEL" && !el.hidden) shown = true;
        h.hidden = !shown;
      }
    };
    headsShown();
    const follow = (e) => (e && digitsOnly(e), whens(), headsShown(), hints(), faces(), introEl() && (introEl().textContent = withSettings(intro, fields, current())));
    d.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-pictures]");
      if (!b) return;
      const f = fields.find((x) => x.key === b.dataset.pictures);
      const el = d.querySelector(`[name="${f.key}"]`);
      if (el.disabled) return;
      openPictureChoice(f, el.value, {
        game: pictureGame,
        valid: () => d.isConnected && !el.disabled,
        onPick: (v) => {
          if (el.value === v) return;
          el.value = v;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        },
      });
    });
    d.addEventListener("input", follow);
    d.addEventListener("change", follow);
    d.addEventListener("click", (e) => {
      const x = e.target.closest("button")?.dataset.x;
      if (!x && e.target !== d) return;
      let out = null;
      if (x === "yes") {
        // A number out of range says so in a message to acknowledge, and the form stays open on that field (D-146).
        for (const f of fields) {
          if (f.type !== "int" && f.type !== "number") continue;
          const el = d.querySelector(`[name="${f.key}"]`);
          if (el.disabled) continue; // doesn't apply now (D-245)
          const problem = numberProblem(f, el.value);
          if (problem) {
            noticeDialog("Check this setting", problem).then(() => {
              el.focus();
              el.select?.();
            });
            return;
          }
        }
        out = {};
        for (const f of fields) {
          const el = d.querySelector(`[name="${f.key}"]`);
          out[f.key] = el.disabled ? f.default : f.type === "bool" ? el.checked : f.type === "int" || f.type === "number" ? Number(el.value) : el.value;
        }
      }
      d.remove();
      resolve(out);
    });
    faceFront(d.querySelector(".dialog"));
    overlayRoot.appendChild(d);
  });
}

/** A choice's Random in the window that chooses a game (D-392); sent to the table as `{ random: true }`. */
const RANDOM_START = "(random)";
/** A character, or a choice the table draws by itself (D-524): an AI player's list offers Random, too, and it draws one at once. */
const drawable = (f) => f.type === "enum" && f.values?.length > 1 && (f.random || f.key === "character");
/** One of its values by chance: not the one the AI player has, and none another AI player at the table has while any is left. */
function drawn(f, p) {
  const taken = new Set(state.rules?.distinctAiStyles === false ? [] : state.players.filter((q) => q.kind === "ai" && q.seat !== null && q.id !== p.id).map((q) => String(q.aiOptions?.[f.key] ?? f.default)));
  const others = f.values.filter((v) => v !== String(p.aiOptions?.[f.key] ?? f.default)), free = others.filter((v) => !taken.has(v));
  const pool = free.length ? free : others;
  return pool[Math.floor(Math.random() * pool.length)];
}
/** An AI player's fields for the form, with Random where it is offered; `playedOut` puts a drawn value in its place. */
const withRandom = (fields) => fields.map((f) => (drawable(f) ? { ...f, random: false, values: [...f.values, RANDOM_START], labels: { ...(f.labels ?? {}), [RANDOM_START]: "Random" }, hints: { ...(f.hints ?? {}), [RANDOM_START]: "One of them by chance." } } : f));
const playedOut = (opts, fields, p) => Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, v === RANDOM_START ? drawn(fields.find((f) => f.key === k), p) : v]));
const NEW_AI = "newAi:";
const isRandomStart = (v) => !!v && typeof v === "object" && v.random === true;

/**
 * The group "New AI players" of the window that chooses a game (D-392): one field per AI option of the game, preset to
 * how the table starts new AI players of it (`newAiOptions`), a choice with Random as its first value. Their keys carry
 * NEW_AI, so that they never meet the game's settings. None for a game without AI players or AI options.
 */
function newAiFields(g) {
  if (!g?.ai || !g.aiOptions?.length) return { fields: [], values: {} };
  const distinct = state?.rules?.distinctAiStyles !== false;
  const values = {};
  const fields = g.aiOptions.map((o, i) => {
    const start = g.newAiOptions?.[o.key];
    const key = NEW_AI + o.key;
    const group = i ? undefined : { id: "new-ai", title: "New AI players", note: "How each AI player added from now on starts. AI players at the table follow, unless one was changed by hand; each one can still be changed in Settings." };
    const f = { ...o, key, group, random: false, when: undefined };
    if (o.type === "enum" && o.values?.length) {
      f.values = [RANDOM_START, ...o.values];
      f.labels = { ...(o.labels ?? {}), [RANDOM_START]: "Random" };
      f.hints = { ...(o.hints ?? {}), [RANDOM_START]: `A pick for each new AI player${distinct ? ", one no other AI player has while any are left" : ""}.` };
      f.default = isRandomStart(start) ? RANDOM_START : String(start ?? o.default);
    } else f.default = start ?? o.default;
    values[key] = f.default;
    return f;
  });
  return { fields, values };
}

async function chooseGame(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return;
  const ai = newAiFields(g);
  const out = await formDialog(g.name, g.description, [...(g.settings ?? []), ...ai.fields], ai.values, { okLabel: "Choose this game", game: g });
  if (!out) return;
  const settings = {};
  const newAiOptions = {};
  for (const [k, v] of Object.entries(out)) {
    if (!k.startsWith(NEW_AI)) settings[k] = v;
    else newAiOptions[k.slice(NEW_AI.length)] = v === RANDOM_START ? { random: true } : v;
  }
  act("POST", "/game/select", { gameId: id, settings, ...(ai.fields.length ? { newAiOptions } : {}) });
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const inWords = (n) => NUMBER_WORDS[n] ?? String(n);

/**
 * Free seats for a game the seated players keep from being chosen (D-282): more players than it takes, or AI players
 * in a game without them. The window lists who is seated; each can be removed (an AI player goes, a person at the table
 * leaves it, a remote player keeps watching the board, D-167). Once the players fit, "Choose" goes on as a tap on the
 * tile would.
 */
function makeRoom(id) {
  const d = document.createElement("div");
  d.className = "dialog-backdrop choosing";
  const close = () => {
    d.remove();
    state && render();
  };
  const draw = () => {
    const g = games.find((x) => x.id === id);
    if (!g) return close();
    const room = g.room;
    const seated = state.players.filter((p) => p.seat !== null);
    const p = g.players;
    const takes = p.length === 1 ? `exactly ${inWords(p[0])} ${p[0] === 1 ? "player" : "players"}` : `${inWords(p[0])} to ${inWords(p.at(-1))} players`;
    const todo = [];
    if (room?.remove) todo.push(`Remove ${inWords(room.remove)} ${room.remove === 1 ? "player" : "players"}.`);
    if (room?.ai) todo.push("It has no AI players, so the AI players go too.");
    const lead = `${esc(g.name)} is for ${takes}; ${inWords(seated.length)} ${seated.length === 1 ? "is" : "are"} seated.`;
    // Fewer than it takes, now that some have gone (D-519): the window says so and adds an AI player, instead of "fit now".
    const more = g.selectable ? (p.find((n) => n >= seated.length) ?? seated.length) - seated.length : 0;
    const what = todo.length ? ` ${esc(todo.join(" "))}` : more ? ` <b>${more === 1 ? "One more player is" : `${inWords(more)[0].toUpperCase()}${inWords(more).slice(1)} more players are`} needed</b>${g.ai ? ": add an AI player here, or let someone scan the code" : ": let someone scan the code"}.` : g.selectable ? " The players fit now." : ` ${esc(g.reasons[0] ?? "")}.`;
    const row = (p) => {
      const label = p.kind === "ai" ? "Remove" : p.location === "remote" ? "Make a watcher" : "Remove";
      const kept = state.developer?.protectedPlayer === p.id;
      return `<div class="row"><span class="chip player" style="--pc:${esc(p.color ?? "")}">${esc(p.name)}${p.location === "remote" ? " · remote" : ""}</span>
        <button data-out="${esc(p.id)}" ${kept ? 'disabled title="The last player at the table stays"' : ""}>${label}</button></div>`;
    };
    d.innerHTML = `<div class="dialog room"><h2>Make room for ${esc(g.name)}</h2><div class="muted">${lead}${what} A remote player you remove keeps watching the board.</div>
      <div class="list">${seated.map(row).join("")}</div>
      <div class="actions"><button data-x="no">Cancel</button>${more && g.ai ? `<button class="primary" data-x="ai">+ AI player</button>` : ""}<button class="${more && g.ai ? "" : "primary"}" data-x="choose" ${g.selectable ? "" : "disabled"}>Choose ${esc(g.name)}</button></div></div>`;
    faceFront(d.querySelector(".dialog"));
  };
  d.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === d || b?.dataset.x === "no") return close();
    if (b?.dataset.x === "choose") {
      d.remove();
      return chooseGame(id);
    }
    if (b?.dataset.x === "ai") {
      b.disabled = true;
      await act("POST", "/ai", {});
      await refreshGames();
      if (d.isConnected) draw();
    }
    if (b?.dataset.out) {
      // An AI player goes just like that; a person only when the board's question is answered (D-579).
      const who = state.players.find((x) => x.id === b.dataset.out);
      if (who && who.kind !== "ai" && !(await (who.location === "remote"
        ? confirmDialog(`Make ${who.name} a watcher?`, `${who.name} gives up the seat and keeps watching the board.`, "Make a watcher")
        : confirmDialog(`Remove ${who.name}?`, whyRemoved(who), "Remove")))) return;
      if (!d.isConnected) return;
      b.disabled = true;
      if (selectedPlayer === b.dataset.out) selectedPlayer = null;
      await act("DELETE", `/players/${b.dataset.out}`);
      await refreshGames();
      if (d.isConnected) draw();
    }
  });
  draw();
  overlayRoot.appendChild(d);
}

/**
 * The last player at the table can't be removed while a game is chosen or running (D-118), unless the developer
 * setting allows games without one: say so instead of asking. The table refuses it too.
 */
function cannotRemove(p) {
  if (!p || state.developer?.protectedPlayer !== p.id) return false;
  toast(`${p.name} is the last player at the table, and a game needs one. The developer setting under Advanced (hammer and wrench) allows games without.`);
  return true;
}

/**
 * How a new AI player would play (D-352): the table's starting values for the game's new AI players (D-392, else the
 * game's defaults), and for Random (or an option the game draws, `random`, D-226) a value drawn here, one no other AI
 * player at the table has while any is left when the table wants different styles (D-237), as the table draws it.
 */
function newAiOptions(g, exceptPlayerId) {
  const others = state.players.filter((q) => q.kind === "ai" && q.seat !== null && q.id !== exceptPlayerId);
  const out = {};
  for (const o of g?.aiOptions ?? []) {
    const start = g.newAiOptions?.[o.key] ?? (o.random ? { random: true } : o.default);
    if (!isRandomStart(start) || !o.values?.length) {
      out[o.key] = isRandomStart(start) ? o.default : start;
      continue;
    }
    const taken = new Set(state.rules?.distinctAiStyles === false ? [] : others.map((q) => String(q.aiOptions?.[o.key])));
    const free = o.values.filter((v) => !taken.has(v));
    const pool = free.length ? free : o.values;
    out[o.key] = pool[Math.floor(Math.random() * pool.length)];
  }
  return out;
}

/** How an AI player plays, from the settings: in a running game from its next move on (D-159, D-226). */
async function editAiOptions(playerId) {
  const p = state.players.find((x) => x.id === playerId);
  const g = chosenGame();
  if (!p || !g) return;
  const opts = await formDialog(`${p.name} · ${g.name}`, inRunningGame() ? "How this AI player plays from its next move on." : "How this AI player plays.", withRandom(g.aiOptions ?? []), p.aiOptions ?? {}, { okLabel: "Save", note: g.aiNotice });
  if (opts) act("POST", `/players/${p.id}/ai-options`, { options: playedOut(opts, g.aiOptions ?? [], p) });
}

// ---------- orientation ----------
// The table's board faces `frontEdge` (turned with the corner buttons, D-080). A remote player's copy instead
// turns the whole surface so their own seat is at the bottom of their screen, and faces text to it.
// Their deck (same origin) records which player they are.
/** The seat of this remote board's own player, or null (no player yet, no seat, or the table's own board). */
function remoteSeat() {
  if (!REMOTE || !state) return null;
  let id = null;
  try {
    id = localStorage.getItem(`gametable.remote.${REMOTE_INV}.player`);
  } catch {}
  const p = id && state.players.find((x) => x.id === id);
  return p && p.seat !== null ? p.seat : null;
}
function myEdge() {
  const seat = remoteSeat();
  return seat === null ? null : state.seatEdges[seat] ?? null;
}
/**
 * A remote player on an east or west seat sees the board turned a quarter so their seat is at the bottom, which leaves a
 * landscape screen mostly empty. They may choose the full width instead (D-101): the board upright, their seat on a
 * side. Their own choice, remembered on their device. North and south seats have no such choice (no upside-down view).
 */
const LANDSCAPE_KEY = `gametable.remote.${REMOTE_INV}.landscape`;
let landscape = stored(LANDSCAPE_KEY) === "1";
const sideSeat = (e) => e === "east" || e === "west";
/** The edge a remote player's view is turned to: their seat's, or upright (south) when they chose the full width. */
function remoteEdge() {
  const e = myEdge();
  return e && sideSeat(e) && landscape ? "south" : e;
}
/**
 * The edge this board's view is turned to. A remote board without its own seat (a watcher, or a remote player between
 * seats) stays upright (D-283): the table's turn and facing buttons are for the people at the table, not for it.
 */
const viewEdge = () => (REMOTE ? (remoteEdge() ?? "south") : state.frontEdge);

/**
 * Games use the board's full width (D-101): on the table's own board a game faces north or south only, whichever the
 * lobby faced last; the turn button flips between the two. Turning the lobby's menus east or west during a game
 * leaves the game as it was. Remote boards keep facing their player (or upright, as they chose).
 */
let lastFacing = "south";
function gameEdge() {
  if (REMOTE) return viewEdge();
  if (state.gameFacing) return state.gameFacing; // the table keeps it (D-151)
  if (state.frontEdge === "north" || state.frontEdge === "south") lastFacing = state.frontEdge;
  return lastFacing;
}

function renderViewButton() {
  const show = REMOTE && sideSeat(myEdge());
  viewBtn.hidden = !show;
  if (!show) return;
  viewBtn.textContent = landscape ? "⤾ Put my seat at the bottom" : "⤢ Use the full width";
  viewBtn.title = landscape ? "Turn the board so your seat is at the bottom" : "Show the board upright across the whole screen; your seat stays on the side";
}
viewBtn.addEventListener("click", () => {
  landscape = !landscape;
  keep(LANDSCAPE_KEY, landscape ? "1" : "0");
  fit();
  render();
});
if (REMOTE) window.addEventListener("storage", (e) => e.key?.startsWith("gametable.remote.") && state && (render(), game?.inst && gameMsg && game.inst.update(gameMsg.view, [], gameInfo())));

// ---------- scaling ----------
function fit() {
  const e = remoteEdge();
  const sideways = sideSeat(e);
  const s = sideways ? Math.min(window.innerWidth / H, window.innerHeight / W) : Math.min(window.innerWidth / W, window.innerHeight / H);
  surface.style.transform = `${e ? `rotate(${-ROT[e]}deg) ` : ""}scale(${s})`;
}
window.addEventListener("resize", fit);
// A board inside a frame (remote play) can start hidden at zero size; refit whenever the window changes.
if (window.ResizeObserver) new ResizeObserver(fit).observe(document.documentElement);
fit();

// ---------- seats ----------
// How an AI player plays in the chosen game (D-226): its option values ("trader", "own engine · 1200"), and with each
// label for a hover ("Character: Trader"). Null for a person, or a game without AI options.
function aiPlays(p) {
  const g = chosenGame();
  if (p?.kind !== "ai" || !g?.aiOptions?.length) return null;
  // As people read them: the manifest's labels, where it has some.
  const value = (o) => { const v = p.aiOptions?.[o.key] ?? o.default; return o.labels?.[v] ?? v; };
  return { text: g.aiOptions.map(value).join(" · "), full: g.aiOptions.map((o) => `${o.label ?? o.key}: ${value(o)}`).join(" · ") };
}

/** The lobby's seats (only in the lobby: they are hidden while a game runs). */
function renderSeats() {
  const pos = seatPositions(state.seatEdges);
  const allowed = state.game?.edges;
  // The seats stay the same elements while the lobby changes, so a tap under way is not lost (D-490).
  while (seatsEl.children.length > pos.length) seatsEl.lastElementChild.remove();
  while (seatsEl.children.length < pos.length) {
    const el = document.createElement("div");
    const seat = seatsEl.children.length;
    if (!REMOTE) {
      const tap = () => onSeatTap(seat, state.players.find((x) => x.seat === seat)); // seating stays with the table
      el.addEventListener("click", tap);
      el.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), tap()));
      el.setAttribute("role", "button");
      el.tabIndex = 0;
    }
    seatsEl.appendChild(el);
  }
  pos.forEach((p, seat) => {
    const pl = state.players.find((x) => x.seat === seat);
    const el = seatsEl.children[seat];
    el.className = "seat";
    if (pl) el.classList.add("taken");
    if (pl?.kind === "ai") el.classList.add("ai");
    if (pl && !pl.connected) el.classList.add("away");
    if (pl?.ready) el.classList.add("ready");
    if (pl && pl.id === selectedPlayer) el.classList.add("selected");
    else if (swapping && swapping === selectedPlayer) el.classList.add("target");
    if (allowed && !allowed.includes(p.edge)) el.classList.add("unused");
    el.style.setProperty("--pc", pl?.color ?? ""); // the player's colour: card border and name dot (D-106)
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.style.transform = `translate(-50%, -50%) rotate(${p.rot}deg)`;
    // An AI player's style or strength follows "Ready" on the same line (D-234).
    const plays = aiPlays(pl);
    const status = !pl
      ? "Open seat"
      : !pl.connected
        ? "Reconnecting…"
        : state.phase === "ready" // AI players are always ready, and show it like everyone else (D-089)
          ? `<span class="dot"></span>${pl.ready ? "Ready" : "Not ready"}${plays ? `<span class="ai-plays">${esc(plays.text)}</span>` : ""}`
          : pl.kind === "ai" ? `AI player${plays ? ` · ${esc(plays.text)}` : ""}` : pl.location === "remote" ? "Remote" : "";
    el.title = pl && state.phase === "ready" ? (plays?.full ?? "") : "";
    putHtml(el, `<div class="num">${esc(seatName(state.seatEdges, seat))}</div>
      <div class="name${pl && [...pl.name].length > 12 ? " long" : ""}">${pl ? `<span class="pdot" aria-hidden="true"></span>${esc(pl.name)}` : "—"}</div><div class="status">${status}</div>`);
  });
}

/**
 * The selected player's small window beside their seat plate, on its inner side (D-512): Remove, and for an AI player in
 * a chosen game how it plays (D-523), each choice sent as it is made. It lies over the lobby, which keeps its place, and
 * is turned as the lobby is, for whoever sets the table up.
 */
function renderSeatMenu() {
  const sel = lobbyPhase() && !REMOTE ? state.players.find((p) => p.id === selectedPlayer && p.seat !== null) : null;
  const at = sel && seatPositions(state.seatEdges)[sel.seat];
  seatMenu.hidden = !at;
  if (!at) return void putHtml(seatMenu, "");
  const swap = swapping === sel.id;
  const g = sel.kind === "ai" && !swap ? chosenGame() : null;
  const fields = (g?.aiOptions ?? []).filter((f) => settingActive(f, sel.aiOptions ?? {}, g.aiOptions));
  const field = (f) => {
    const v = sel.aiOptions?.[f.key] ?? f.default, hint = hintFor(f, v), label = esc(f.label ?? f.key);
    const input = isPictureChoice(f)
      ? pictureButton(f, v, g, `data-ai-pictures="${esc(f.key)}"`)
      : f.type === "enum"
        ? pickWrap(`<select name="${esc(f.key)}" aria-label="${label}">${f.values.map((x) => `<option value="${esc(x)}" ${String(v) === String(x) ? "selected" : ""}>${esc(labelFor(f, x))}</option>`).join("")}${drawable(f) ? `<option value="${RANDOM_START}">Random</option>` : ""}</select>`)
        : f.type === "bool"
          ? `<input type="checkbox" name="${esc(f.key)}" aria-label="${label}" ${v ? "checked" : ""}>`
          : padInput(f, v);
    return `<div class="seat-menu-field"><span class="seat-menu-label">${label}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ""}</div>`;
  };
  // Beside the name, or under the choices, where the name needs its line.
  const buttons = `<div class="seat-menu-buttons">${swap ? `<button data-swap="">Cancel</button>` : `<button data-swap="${esc(sel.id)}">Swap seats</button><button class="danger" data-remove="${esc(sel.id)}">Remove</button>`}</div>`;
  const had = document.activeElement?.closest?.("#seat-menu") ? document.activeElement.name : null;
  putHtml(seatMenu, `<i aria-hidden="true"></i><div class="seat-menu-box ${fields.length ? "plays" : ""}" role="group" aria-label="${esc(sel.name)}" data-player="${esc(sel.id)}">
    <div class="seat-menu-head"><span><i class="pdot" aria-hidden="true" style="--pc:${esc(sel.color ?? "")}"></i>${esc(sel.name)}</span>${fields.length ? "" : buttons}</div>
    ${swap ? `<div class="seat-menu-hint">Tap the other seat, taken or open.</div>` : ""}${fields.map(field).join("")}${fields.length && g.aiNotice ? `<div class="seat-menu-note">${linkified(g.aiNotice)}</div>` : ""}${fields.length ? buttons : ""}</div>`);
  if (had) seatMenu.querySelector(`[name="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  const box = seatMenu.querySelector(".seat-menu-box");
  if (box !== seatMenuSeen) {
    seatMenuSize.disconnect();
    seatMenuSize.observe((seatMenuSeen = box)); // a list opened in it makes it taller
  }
  placeSeatMenu(at);
}
/** The chosen game as the board knows it (its settings and its AI players' options); null without one. */
const chosenGame = () => games.find((x) => x.id === state?.game?.id) ?? null;
let seatMenuSeen = null;
const seatMenuSize = new ResizeObserver(() => {
  const p = state?.players.find((x) => x.id === selectedPlayer && x.seat !== null);
  if (p && !seatMenu.hidden) placeSeatMenu(seatPositions(state.seatEdges)[p.seat]);
});
/** Beside its plate and on the board; along the edge as little aside as keeps it off the other plates and the corners. */
function placeSeatMenu(at) {
  const box = seatMenu.querySelector(".seat-menu-box");
  const turned = Math.abs(ROT[viewEdge()]) === 90;
  const w = turned ? box.offsetHeight : box.offsetWidth, h = turned ? box.offsetWidth : box.offsetHeight;
  const away = 60 + 18; // half a seat plate and the gap
  const [dx, dy] = { south: [0, -1], north: [0, 1], west: [1, 0], east: [-1, 0] }[at.edge];
  const x = at.x + dx * (away + w / 2), y = at.y + dy * (away + h / 2);
  const others = [...seatsEl.children].map((e, seat) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: sideways(seatPositions(state.seatEdges)[seat]?.edge) ? e.offsetHeight : e.offsetWidth, h: sideways(seatPositions(state.seatEdges)[seat]?.edge) ? e.offsetWidth : e.offsetHeight }));
  for (const cx of [0, W]) for (const cy of [0, H]) others.push({ x: cx, y: cy, w: 250, h: 250 }); // the corner buttons
  const over = (px, py) => {
    let sum = 1000 * (Math.max(0, w / 2 + 8 - px) + Math.max(0, px + w / 2 + 8 - W) + Math.max(0, h / 2 + 8 - py) + Math.max(0, py + h / 2 + 8 - H));
    for (const o of others) sum += Math.max(0, (w + o.w) / 2 + 6 - Math.abs(px - o.x)) * Math.max(0, (h + o.h) / 2 + 6 - Math.abs(py - o.y));
    return sum;
  };
  let best = { cost: Infinity, by: 0 };
  // (The tip stays under the plate: at most that far aside.)
  const far = Math.max(0, (dx ? h : w) / 2 - 40);
  for (let k = 0; k <= far; k += 10) for (const by of k ? [k, -k] : [0]) {
    const cost = over(x + (dx ? 0 : by), y + (dx ? by : 0));
    if (cost < best.cost - 0.5) best = { cost, by };
  }
  seatMenu.dataset.edge = at.edge;
  seatMenu.style.width = `${w}px`;
  seatMenu.style.height = `${h}px`;
  seatMenu.style.left = `${x + (dx ? 0 : best.by) - w / 2}px`;
  seatMenu.style.top = `${y + (dx ? best.by : 0) - h / 2}px`;
  const tip = seatMenu.firstElementChild;
  tip.style.marginLeft = `${-10 - (dx ? 0 : best.by)}px`;
  tip.style.marginTop = `${-10 - (dx ? best.by : 0)}px`;
  box.style.transform = `translate(-50%, -50%) rotate(${ROT[viewEdge()]}deg)`;
}
/** A choice made in the small window goes to the table at once (D-523); one it refuses shows as it was. */
function sendAiOption(playerId, key, value) {
  api("POST", `/players/${playerId}/ai-options`, { options: { [key]: value } }).catch(() => {
    delete seatMenu.dataset.html;
    render();
  });
}
seatMenu.addEventListener("change", (e) => {
  const el = e.target, f = chosenGame()?.aiOptions?.find((x) => x.key === el.name);
  const id = el.closest(".seat-menu-box")?.dataset.player;
  const p = state.players.find((x) => x.id === id);
  if (f && p) sendAiOption(id, f.key, el.value === RANDOM_START ? drawn(f, p) : f.type === "bool" ? el.checked : f.type === "int" || f.type === "number" ? Number(el.value) : el.value);
});
seatMenu.addEventListener("click", (e) => {
  const s = e.target.closest("[data-swap]");
  if (s) return (swapping = s.dataset.swap || null), render();
  const b = e.target.closest("[data-ai-pictures]"), id = b?.closest(".seat-menu-box").dataset.player;
  const g = chosenGame(), f = b && g?.aiOptions?.find((x) => x.key === b.dataset.aiPictures);
  if (!f) return;
  openPictureChoice(f, state.players.find((p) => p.id === id)?.aiOptions?.[f.key] ?? f.default, { game: g, valid: () => selectedPlayer === id && lobbyPhase() && state.game?.id === g.id, onPick: (v) => sendAiOption(id, f.key, v) });
});

// A tap anywhere but a seat, the selected player's buttons or a window deselects the selected player (D-230).
document.addEventListener("click", (e) => {
  if (!selectedPlayer) return;
  // Only in the lobby: a selection left over from it never redraws a running game (D-230).
  if (!lobbyPhase()) return void (selectedPlayer = null);
  // (The way the tap went, not where its target is now: a list or a pad drawn anew by the tap has let go of it.)
  if (e.composedPath().some((n) => n.matches?.(".seat, #seat-menu, [data-remove], .overlay, .dialog-backdrop"))) return;
  selectedPlayer = swapping = null;
  render();
});

function onSeatTap(seat, pl) {
  // Another seat swaps only after "Swap seats" (D-523); else it shows its own player's window.
  const swap = swapping && swapping === selectedPlayer;
  swapping = null;
  if (swap && pl?.id !== selectedPlayer) {
    act("POST", "/seats/move", { playerId: selectedPlayer, seat });
    selectedPlayer = null;
    return render();
  }
  selectedPlayer = pl && pl.id !== selectedPlayer ? pl.id : null;
  render();
}

// ---------- corner buttons: which edge the lobby faces ----------
// Unobtrusive buttons in the board's corners turn the lobby and its menus toward one edge (D-080). Not during play
// (a game's own lobby button lives in a corner), and not on a remote player's copy: turning stays with the table.
const EDGE_ORDER = ["north", "east", "south", "west"];
const CORNERS = [
  { edge: "north", pos: "tl", arrow: 0 },
  { edge: "east", pos: "tr", arrow: 90 },
  { edge: "south", pos: "br", arrow: 180 },
  { edge: "west", pos: "bl", arrow: 270 },
];
/** A game played from all four edges (manifest `facing: "any"`, D-227): the corner arrows stay during the game. */
const anyFacing = () => state.game?.facing === "any";
function renderCorners(hide) {
  cornersEl.hidden = REMOTE || hide;
  if (cornersEl.hidden) return;
  const what = lobbyPhase() ? "lobby" : "game";
  putHtml(cornersEl, CORNERS.map(({ edge, pos, arrow }) =>
    `<button class="corner ${pos} ${state.frontEdge === edge ? "on" : ""}" data-face="${edge}" title="Face ${edge}" aria-label="Turn the ${what} to face ${edge}">
      <svg viewBox="0 0 24 24" width="22" height="22" style="transform:rotate(${arrow}deg)"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join(""));
}
cornersEl.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-face]");
  if (b && b.dataset.face !== state.frontEdge) act("POST", "/face", { edge: b.dataset.face });
});

// Browsers keep sound off until the page is touched: wake the audio on the first touch (D-092). A finger's pointerdown
// does not count as one (Chrome and Safari take its pointerup, a click or a key), so all of these do; until the sound
// runs, a board with sound on says so (D-195). The table PC's kiosk browser allows it from the start.
const soundHint = document.getElementById("sound-hint");
let soundShown = false;
function showSoundHint() {
  const c = soundShown && state?.display?.sound !== false ? audio() : null;
  soundHint.hidden = !c || c.state === "running";
}
function wakeAudio() {
  const c = audio();
  if (c && !c.onstatechange) c.onstatechange = showSoundHint;
  c?.resume().then(showSoundHint, () => {});
}
for (const t of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) window.addEventListener(t, wakeAudio, { capture: true });
wakeAudio();
// Not at once: a browser that allows sound resumes the audio a moment after the page loads.
setTimeout(() => {
  soundShown = true;
  showSoundHint();
}, 1500);

let lastPhase = null;
let holdFinal = false;
// Show result waits until the game's board has shown the end (D-134): a board still replaying moves (a slow or
// background window) keeps playing them first. The game's board says when through its optional whenIdle().
let finalSettled = true;
let finalToken = 0;
function settleFinal() {
  const token = ++finalToken;
  finalSettled = false;
  const inst = game?.inst;
  let idle;
  try {
    idle = inst && typeof inst.whenIdle === "function" ? Promise.resolve(inst.whenIdle()) : Promise.resolve();
  } catch {
    idle = Promise.resolve();
  }
  // No time limit (D-141): with AI players paced on this board it is never far behind, and a fixed limit showed the
  // button over a game still being replayed.
  idle.catch(() => {}).then(() => {
    if (token !== finalToken) return;
    finalSettled = true;
    if (state) render();
  });
}
/**
 * The statistics window (D-140): it faces the board's front edge; at the table it can be turned to any edge. Opened
 * from a game's last screen it is the way on (D-216): its Done leads to the results in the lobby, as Show result did;
 * its Back to game shows that last screen again, with Awards and Results still in the corner (D-233).
 */
function showStatistics(fromEnd = false) {
  if (!state?.summary || overlayRoot.querySelector(".overlay.statistics.of-game")) return;
  const onClose = fromEnd ? () => ((holdFinal = false), render()) : undefined;
  // Award holders in their players' colours, as the table has them now (D-239); render() recolours an open window.
  const colorOf = (seat) => state?.players?.find((p) => p.seat === seat)?.color ?? null;
  // Marked as the game's own: the Game Viewer's Awards and Results (same window) stays when a game starts (D-293).
  openStatistics({ summary: state.summary, gameName: state.game?.name, overlayRoot, edge: overlayEdge(), turnable: !REMOTE, onClose, backToGame: fromEnd, colorOf }).classList.add("of-game");
}
statsBtn.addEventListener("click", () => showStatistics(true));
resultBtn.addEventListener("click", () => {
  holdFinal = false;
  render();
});

// ---------- settings (D-088) ----------
// A gear beside the corner at the left end of the edge the board faces (as seen from that edge), turned to it.
// During a game it stays put (D-127): where it is when the game faces south, also when the game is turned to face north,
// so it never lands on the game's own displays; it moves to the other end of that edge if the game's Lobby button sits
// in that corner.
// Not on a remote player's copy: settings stay with the table.
const FRONT_CORNERS = { south: ["bl", "br"], west: ["tl", "bl"], north: ["tr", "tl"], east: ["br", "tr"] };
const LOBBY_CORNER = { "top-left": "tl", "top-right": "tr", "bottom-left": "bl", "bottom-right": "br" };
function placeSettings(playing) {
  settingsBtn.hidden = REMOTE;
  // D-127: fixed during a game, whichever way the game faces. A remote board faces its player throughout (D-157).
  const front = playing && !REMOTE ? "south" : viewEdge();
  let [corner, other] = FRONT_CORNERS[front];
  // The corner the game's Lobby button actually takes on this board (turned on a remote north board, D-157).
  if (playing && LOBBY_CORNER[cornerClass(state.game?.lobbyButton ?? "bottom-right").split(" ")[0]] === corner) corner = other;
  if (!REMOTE) {
    settingsBtn.className = `${corner} along-${front === "south" || front === "north" ? "x" : "y"}`;
    settingsBtn.querySelector("svg").style.transform = `rotate(${ROT[front]}deg)`;
    placeFlip(playing, front, corner);
  }
  placeServiceNote(corner, placeTools(playing, front, corner));
}

/**
 * Advanced (D-128): hammer and wrench, the next button along the edge from the gear, toward the middle (past the
 * turn-around button when that sits there). On a remote board, only with board control, and in the gear's place,
 * since a remote board has no gear: there it offers the game logs only.
 */
function placeTools(playing, front, gearCorner) {
  toolsBtn.hidden = viewOnly();
  if (toolsBtn.hidden) {
    const watchers = placeWatchers();
    placeAlong(watchBtn, REMOTE ? 102 : 172, front, gearCorner, watchers);
    return (REMOTE ? 102 : 172) + (watchers ? 70 : 0);
  }
  // The developer setting (D-118) marks it while it is on, so nobody forgets it.
  toolsBtn.classList.toggle("dev", !!(state.developer?.allowNoLocalPlayer || state.developer?.boardDeck) && !REMOTE);
  const flipInside = playing && !REMOTE && !anyFacing() && gearCorner !== FRONT_CORNERS[front][0]; // the turn button at 172 px
  const along = REMOTE ? 102 : flipInside ? 242 : 172;
  placeAlong(toolsBtn, along, front, gearCorner, true);
  const watchers = placeWatchers();
  placeAlong(watchBtn, along + 70, front, gearCorner, watchers);
  return along + (watchers ? 140 : 70); // where the next thing along the edge may go
}

/**
 * The game goes on without the game service (D-431); while the table has no connection to it, a note beside the
 * buttons along the south edge (from `along` px, the next free place), where the gear stays during a game (D-127), its
 * words turned to the way the game faces (north or south). Taps go through it. On the table's own board only, during a
 * game; the lobby says it beside the QR code (D-405).
 */
const SERVICE_NOTE = "No connection to the game service: phones can't join or come back from outside until it returns.";
function placeServiceNote(gearCorner, along) {
  const lost = state.cloud?.status === "offline" || state.cloud?.status === "revoked";
  serviceNote.hidden = REMOTE || !lost || !(state.phase === "active" || state.phase === "paused");
  if (serviceNote.hidden) return;
  if (serviceNote.textContent !== SERVICE_NOTE) serviceNote.textContent = SERVICE_NOTE;
  const st = serviceNote.style;
  st.left = st.right = "";
  st[gearCorner[1] === "l" ? "left" : "right"] = `${along}px`; // during a game the gear is at a south corner (D-127)
  st.transform = `rotate(${ROT[gameEdge()]}deg)`;
}

/** Put a round corner button `along` px from the gear's corner, along the edge the board faces, turned to it. */
function placeAlong(btn, along, front, gearCorner, shown) {
  if (!shown) return;
  const alongX = front === "south" || front === "north";
  const st = btn.style;
  st.left = st.right = st.top = st.bottom = "";
  if (alongX) {
    st[gearCorner[1] === "l" ? "left" : "right"] = `${along}px`;
    st[gearCorner[0] === "t" ? "top" : "bottom"] = "32px";
  } else {
    st[gearCorner[0] === "t" ? "top" : "bottom"] = `${along}px`;
    st[gearCorner[1] === "l" ? "left" : "right"] = "32px";
  }
  btn.firstElementChild.style.transform = `rotate(${ROT[front]}deg)`;
}

// ---------- remote watchers (D-168) ----------
const EYE = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>`;
/** The eye beside the tools, with how many watch, only while someone does; it opens the list (D-168). */
function placeWatchers() {
  const n = state.watchers?.length ?? 0;
  watchBtn.hidden = !n;
  if (!n) return false;
  const html = `<span class="inner">${EYE}<span class="n">${n}</span></span>`;
  putHtml(watchBtn, html);
  watchBtn.setAttribute("aria-label", `${n} watching`);
  return true;
}
/** Who may manage watchers here: the table's board, or a remote player's board with board control. */
const canManageWatchers = () => !REMOTE || (!!state.remote?.boardControl && !state.remote?.watching);
const lobbyPhase = () => !["active", "paused", "terminating"].includes(state.phase);
/** A watcher's row: the name, and Remove (and in the lobby "Let play") where this board may. */
function watcherRows() {
  return (state.watchers ?? [])
    .map((w) => `<div class="row"><span class="pname"><span class="eye-dot">${EYE}</span>${esc(w.name)}</span><span class="row-actions">${
      canManageWatchers()
        ? `${(lobbyPhase() || state.openSeats?.length) && !state.noSeat ? `<button data-watcher-play="${esc(w.id)}">Let play</button>` : ""}<button class="danger" data-watcher-remove="${esc(w.id)}">Remove</button>`
        : ""
    }</span></div>`)
    .join("");
}
const WATCHER_NOTE = "Watchers see the board, never a phone's private view. They leave by closing their window; a removed watcher can't come back with that invite.";
async function watcherAction(b) {
  const w = (state.watchers ?? []).find((x) => x.id === (b.dataset.watcherRemove ?? b.dataset.watcherPlay));
  if (!w) return false;
  if (b.dataset.watcherRemove) {
    if (await confirmDialog(`Remove ${w.name}?`, `${w.name} stops watching, and can't come back with this invite.`, "Remove")) act("DELETE", `/watchers/${w.id}`);
  } else act("POST", `/watchers/${w.id}/play`);
  return true;
}
/** The settings' Fullscreen row, also in a watcher's window (D-221): the whole page where it applies (D-184). */
function fullscreenRow() {
  // A kiosk browser is full screen by itself and has no way out of it for a page (D-317): said, not offered.
  return `<div class="row"><span>Fullscreen</span>${browserFull() ? `<span class="faint" data-fs-kiosk>on: this browser shows nothing but the board</span>` : fsDoc.fullscreenEnabled ? `<button data-fs class="${fsDoc.fullscreenElement ? "on" : ""}">${fsDoc.fullscreenElement ? "Leave fullscreen" : "Fullscreen"}</button>` : `<span class="faint">not available in this browser</span>`}</div>
    ${IN_PLAY ? "" : `<div class="row"><span>Screensaver <span class="faint">· after ${saverAfterText()} without input this window ${saverKind === "pictures" ? "shows the desktop pictures" : "goes dark"} with a clock and the join QR code; a touch, or a phone opening the join page, brings it back</span></span><button data-screensaver class="${saverOn ? "on" : ""}" role="switch" aria-checked="${saverOn}">${saverOn ? "On" : "Off"}</button></div>
      ${saverOn ? `<div class="row"><span>The screensaver shows <span class="faint">· ${saverKind === "pictures" ? "the desktop pictures, a new one every half hour, with the clock in the upper left" : "a dim clock on black"}</span></span><span class="seg saver-style">${SAVER_STYLES.map((k) => `<button data-saver-style="${k}" class="${saverKind === k ? "on" : ""}">${k === "pictures" ? "Pictures" : "Clock"}</button>`).join("")}</span></div>` : ""}`}
    ${fsDoc.fullscreenEnabled ? `<div class="row"><span>Hide the mouse pointer in fullscreen <span class="faint">· for a touchscreen${browserFull() ? "" : "; Esc leaves fullscreen and shows it again"}</span></span><button data-hide-pointer class="${hidePointer ? "on" : ""}" role="switch" aria-checked="${hidePointer}">${hidePointer ? "On" : "Off"}</button></div>` : ""}`;
}
function toggleFullscreen() {
  (fsDoc.fullscreenElement ? fsDoc.exitFullscreen() : fsDoc.documentElement.requestFullscreen()).catch(() => toast("Fullscreen was refused by the browser"));
}
/** The watcher this board belongs to (D-221): a remote board whose browser watches; null elsewhere. */
const watcherSelf = () => (REMOTE && state.remote?.watching ? (state.watchers ?? []).find((w) => w.id === state.remote.watcherId) ?? null : null);
/**
 * The eye's window: who watches, and Remove / Let play where this board may. A watcher's own board, which has no
 * settings, also gets their name to change and Fullscreen here (D-221), and is told how they could play: the table's
 * board does that.
 */
function openWatchers() {
  const o = document.createElement("div");
  o.className = "overlay watchers";
  const draw = () => {
    if (!(state.watchers ?? []).length) return close();
    const me = watcherSelf();
    const note = me
      ? "You see the board, never a player's private view. To play, ask the table: its board can let you take a free seat before a game, or exchange a player for you during one. To stop watching, close this window."
      : `${WATCHER_NOTE}${lobbyPhase() ? "" : " During a game, a watcher can take a seat through Settings › Players: tap a player's name."}`;
    setPanel(o, `<div class="panel watchers-panel"><h2>Watching</h2>
      ${me ? `<div class="group"><div class="row"><span>Your name: <b>${esc(me.name)}</b></span><button data-watcher-name>Change name</button></div>${fullscreenRow()}</div>` : ""}
      <div class="group player-colors">${watcherRows()}</div>
      <p class="faint" style="font-size:.75em">${note}</p>
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
  };
  const close = () => (unsub(), fsDoc.removeEventListener("fullscreenchange", draw), o.remove());
  const unsub = onState(draw);
  fsDoc.addEventListener("fullscreenchange", draw);
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return close();
    if (b?.dataset.fs !== undefined) return toggleFullscreen();
    if (b?.dataset.hidePointer !== undefined) return (setHidePointer(!hidePointer), draw());
    if (b?.dataset.screensaver !== undefined) return (setScreensaver(!saverOn), draw());
    if (b?.dataset.saverStyle) return (setSaverStyle(b.dataset.saverStyle), draw());
    if (b?.dataset.watcherName !== undefined) {
      const me = watcherSelf();
      return openNamePad(me?.name === "Guest" ? "" : (me?.name ?? ""), (n) => n && act("POST", "/watching/name", { name: n }), "Your name");
    }
    if (b) await watcherAction(b);
  });
  draw();
  overlayRoot.appendChild(o);
}
watchBtn.addEventListener("click", () => openWatchers());

/**
 * The turn button sits to the left of the gear (D-101), as seen from the south edge, and like the gear it does not move
 * or turn when the game is turned (D-127): in the corner itself when the gear is at the left end (the corner buttons are
 * hidden during a game), else one step toward the middle.
 */
function placeFlip(playing, front, gearCorner) {
  flipBtn.hidden = REMOTE || !playing || anyFacing(); // a game played from all sides has the corner arrows (D-227)
  if (flipBtn.hidden) return;
  const leftEnd = gearCorner === FRONT_CORNERS[front][0];
  const along = leftEnd ? 32 : 172; // the gear is 102 px from its corner; the button is 58 px wide, with a 12 px gap
  const st = flipBtn.style;
  st.left = st.right = st.top = st.bottom = "";
  st[gearCorner[1] === "l" ? "left" : "right"] = `${along}px`;
  st[gearCorner[0] === "t" ? "top" : "bottom"] = "32px";
  const label = `Turn the game to face ${gameEdge() === "south" ? "north" : "south"}`;
  flipBtn.title = label;
  flipBtn.setAttribute("aria-label", label);
}
flipBtn.addEventListener("click", () => act("POST", "/face", { edge: gameEdge() === "south" ? "north" : "south" }));
settingsBtn.addEventListener("click", () => openSettings());
toolsBtn.addEventListener("click", () => openAdvanced());

/**
 * The settings modal: the board's own settings (Fullscreen), then whatever the chosen game adds. A game adds
 * items with settings({ info, setPrefs, confirm, remember }): the running game's own (what `mount` returned, D-326),
 * which knows its view and can act, or else the function its board.js exports; each item is
 *   { type: "toggle", label, value, onChange(next) }   { type: "choice", label, value, options: [{ value, label }], onChange }
 *   { type: "swatches", label, value, options: ["#rrggbb", …], onChange }   { type: "button", label, onChange() }
 * setPrefs(patch) stores display choices for this game on the table; board and decks get them as info.prefs.
 * remember(patch) keeps settings of the game's manifest for its next game (D-325), for one the game lets change while
 * it runs; such an item names its setting (`setting: "key"`), and the locked row of that setting is left out.
 */
let settingsOverlay = null;
/**
 * A choice with up to this many options shows as a row of buttons; more become a pulldown (D-129b), since a row of
 * eight time controls ran out of the window.
 */
const SEG_MAX = 3;
const pulldown = (attr, options, label) =>
  pickWrap(`<select class="pulldown" ${attr} aria-label="${esc(label)}">${options.map((op) => `<option value="${esc(op.value)}" ${op.on ? "selected" : ""}>${esc(op.label)}</option>`).join("")}</select>`);
/** The chosen game's settings fields from its manifest (D-090), or none. */
const gameFields = () => chosenGame()?.settings ?? [];
/** Draw now, and once what was started (a promise, or nothing) has come to its end. */
function redrawAfter(started, draw) {
  draw();
  Promise.resolve(started).catch(() => {}).then(draw);
}
function openSettings() {
  if (settingsOverlay) return;
  const o = (settingsOverlay = document.createElement("div"));
  o.className = "overlay settings";
  let mod = null; // the chosen game's board module, for its settings()
  let modFor = null;
  let items = [];
  const setPrefs = (prefs) => act("POST", "/game/prefs", { prefs });
  const remember = (settings) => act("POST", "/game/settings/remember", { settings });
  const loadGame = () => {
    const g = state?.game;
    const key = g ? `${g.id}@${g.version}` : null;
    if (key === modFor) return;
    modFor = key;
    mod = null;
    if (g) import(`/games/${g.id}/board.js?v=${encodeURIComponent(g.version)}`).then((m) => modFor === key && ((mod = m), draw())).catch(() => {});
  };
  const control = (it, k) => {
    if (it.type === "toggle") return `<button data-item="${k}" class="${it.value ? "on" : ""}" role="switch" aria-checked="${!!it.value}">${it.value ? "On" : "Off"}</button>`;
    if (it.type === "button") return `<button data-item="${k}">${esc(it.action ?? it.label)}</button>`;
    if (it.type === "text") return `<span class="value">${esc(it.value ?? "")}</span>`; // shown only (D-244)
    if (it.type === "number") return `<button class="pad-value" data-item="${k}">${esc(it.value ?? "")}</button>`; // typed on the number pad (D-245)
    if (it.type === "swatches")
      return `<span class="swatches">${it.options.map((c, i) => `<button class="swatch ${c === it.value ? "on" : ""}" style="--c:${esc(c)}" data-item="${k}" data-val="${i}" aria-label="${esc(it.label)}: colour ${i + 1}"></button>`).join("")}</span>`;
    if (it.options.length > SEG_MAX) return pulldown(`data-item-select="${k}"`, it.options.map((op, i) => ({ value: String(i), label: op.label ?? op.value, on: op.value === it.value })), it.label);
    return `<span class="seg">${it.options.map((op, i) => `<button class="${op.value === it.value ? "on" : ""}" data-item="${k}" data-val="${i}">${esc(op.label ?? op.value)}</button>`).join("")}</span>`;
  };
  const draw = () => {
    if (!state) return;
    loadGame();
    try {
      // The game that runs on this board answers for itself (D-326); before one is mounted, its module does.
      const own = typeof game?.inst?.settings === "function" ? game.inst : mod;
      items = ((state.game && own?.settings?.({ info: gameInfo(), setPrefs, confirm: confirmDialog, remember })) || []).filter((it) => !it.developer); // those are in Advanced
    } catch (err) {
      console.error("game settings failed", err);
      items = [];
    }
    // The chosen game's own settings from its manifest (D-090): editable until it starts, then shown read-only.
    const fields = gameFields();
    const editable = state.phase === "ready";
    const cur = state.game?.settings ?? {};
    const setting = (f) => {
      const v = cur[f.key] ?? f.default;
      if (!editable) return `<span class="value">${esc(f.type === "bool" ? (v ? "On" : "Off") : f.type === "enum" ? labelFor(f, v) : v)}</span>`;
      // A whole number with a wide range (a seed) is typed on the board's number pad, not stepped (D-245).
      if (onPad(f)) return `<button class="pad-value" data-setting-pad="${esc(f.key)}">${esc(v)}</button>`;
      if (f.type === "int" || f.type === "number")
        return `<span class="stepper"><button data-setting="${esc(f.key)}" data-delta="-1" ${f.min !== undefined && v <= f.min ? "disabled" : ""} aria-label="Less">−</button>
          <span class="value">${esc(v)}</span><button data-setting="${esc(f.key)}" data-delta="1" ${f.max !== undefined && v >= f.max ? "disabled" : ""} aria-label="More">+</button></span>`;
      if (f.type === "bool") return `<button data-setting="${esc(f.key)}" data-toggle class="${v ? "on" : ""}" role="switch" aria-checked="${!!v}">${v ? "On" : "Off"}</button>`;
      // A picture choice (D-373): the value chosen, as a button that opens the window of cards.
      if (isPictureChoice(f)) return pictureButton(f, v, state.game, `data-setting-pictures="${esc(f.key)}"`);
      if (f.type === "enum")
        return f.values.length > SEG_MAX
          ? pulldown(`data-setting-select="${esc(f.key)}"`, f.values.map((x) => ({ value: x, label: labelFor(f, x), on: String(v) === x })), f.label ?? f.key)
          : `<span class="seg">${f.values.map((x) => `<button class="${String(v) === x ? "on" : ""}" data-setting="${esc(f.key)}" data-value="${esc(x)}">${esc(labelFor(f, x))}</button>`).join("")}</span>`;
      return `<span class="value">${esc(v)}</span>`;
    };
    // Player colours (D-106): a table setting for every seated player, used in the lobby and by every game. During a
    // game the name opens the player's exchange window (D-159, D-166); the colours stay right-aligned.
    const playerColors = () => {
      const seated = state.players.filter((p) => p.seat !== null).sort((a, b) => a.seat - b.seat);
      if (!seated.length) return "";
      const manage = seated.some(canExchange);
      const name = (p) => {
        const label = `<span class="pdot" style="background:${esc(p.color ?? "")}"></span>${esc(p.name)}`;
        return canExchange(p)
          ? `<button class="pname" data-exchange="${esc(p.id)}" aria-label="Exchange ${esc(p.name)}">${label}<span class="chev" aria-hidden="true">›</span></button>`
          : `<span class="pname">${label}</span>`;
      };
      // How each AI player plays in the chosen game (D-226), shown beside its name; a tap changes it (from its next move
      // on during a game).
      const aiStyle = (p) => {
        // The values on the row (labels can be long, e.g. "Strength (Elo, approximate)"); label and value on hover.
        const plays = aiPlays(p);
        if (!plays) return "";
        const { text, full } = plays;
        return !viewOnly()
          ? `<button class="ai-style" data-ai-options="${esc(p.id)}" title="${esc(full)}" aria-label="How ${esc(p.name)} plays: ${esc(full)}">${esc(text)}</button>`
          : `<span class="ai-style faint" title="${esc(full)}">${esc(text)}</span>`;
      };
      return `<div class="group player-colors"><div class="eyebrow">${inRunningGame() ? "Players" : "Player colours"}</div>
        ${manage ? `<div class="faint group-note">Tap a player's name to exchange them for someone at the table, a remote player or an AI player, or to change how an AI player plays${state.removable?.length ? " or remove it" : ""}.</div>` : ""}
        ${seated.map((p) => `<div class="row">${name(p)}${aiStyle(p)}<span class="swatches">${SEAT_COLORS.map((c, i) =>
          `<button class="swatch ${c === p.color ? "on" : ""}" style="--c:${c}" data-color-player="${esc(p.id)}" data-color="${c}" aria-label="${esc(p.name)}: colour ${i + 1}"></button>`).join("")}</span></div>`).join("")}
        <div class="faint" style="font-size:.7em;margin-top:6px">Picking a colour someone else has swaps the two.</div></div>`;
    };
    // (during a game, a setting the game itself lets change is the game's own item, not a locked row as well)
    const rows = fields.filter((f) => settingActive(f, cur, fields) && (editable || !items.some((it) => it.setting === f.key)));
    const heads = groupHeads(rows);
    const gameSettings = rows.length
      ? `<div class="group game-rules ${editable ? "" : "locked"}"><div class="eyebrow">${esc(state.game.name)} · game settings${editable ? "" : ` <span class="lock" aria-label="locked">🔒 locked during the game</span>`}</div>
          ${rows.map((f, i) => {
            // What the choice means (D-246); during a game the game's own items say what it means now (D-249), so the
            // locked row doesn't repeat it.
            const hint = editable ? hintFor(f, cur[f.key] ?? f.default) : "";
            // The game's setting groups (D-436): a heading where the group changes, a line above all but the first.
            const head = heads[i]
              ? `<div class="setting-group ${i ? "" : "first"}" data-group="${esc(heads[i].id)}"><div class="eyebrow">${esc(heads[i].title)}</div>${heads[i].note && editable ? `<div class="faint">${esc(heads[i].note)}</div>` : ""}</div>`
              : "";
            return `${head}<div class="row ${hint ? "with-hint" : ""}"><span>${esc(f.label ?? f.key)}${hint ? `<small class="row-hint">${esc(hint)}</small>` : ""}</span>${setting(f)}</div>`;
          }).join("")}
          ${editable ? "" : `<div class="faint" style="font-size:.7em;margin-top:6px">These can be changed before the game starts.</div>`}</div>`
      : "";
    // The table's rules for games with AI players (D-236, D-237): outside a game only, like the game settings.
    const rules = state.rules ?? { awayToAi: 0, distinctAiStyles: true };
    const rulesEditable = !inRunningGame() && !viewOnly();
    const awayText = (m) => (m ? `After ${m} minutes` : "Off");
    const tableRules = `<div class="group table-rules ${rulesEditable ? "" : "locked"}"><div class="eyebrow">Table rules${rulesEditable ? "" : ` <span class="lock" aria-label="locked">🔒 locked during the game</span>`}</div>
        <div class="row"><span title="A player of the running game whose phone or browser stays away this long gets an AI player in their seat, as Exchange › AI player would. Off: the seat waits, and the table decides.">A player away this long is replaced by an AI player</span>${rulesEditable
          ? `<span class="seg">${[0, 3, 5].map((m) => `<button class="${rules.awayToAi === m ? "on" : ""}" data-rule-away="${m}">${m ? `${m} min` : "Off"}</button>`).join("")}</span>`
          : `<span class="value">${awayText(rules.awayToAi)}</span>`}</div>
        <div class="row"><span title="A new AI player's character picked at random is one no other AI player at the table has, while there are some left. Characters chosen by hand stay as chosen.">AI players get different characters</span>${rulesEditable
          ? `<button data-rule-distinct class="${rules.distinctAiStyles ? "on" : ""}" role="switch" aria-checked="${rules.distinctAiStyles}">${rules.distinctAiStyles ? "On" : "Off"}</button>`
          : `<span class="value">${rules.distinctAiStyles ? "On" : "Off"}</span>`}</div>
        ${rulesEditable ? "" : `<div class="faint" style="font-size:.7em;margin-top:6px">These can be changed before the game starts.</div>`}</div>`;
    setPanel(o, `<div class="panel"><h2>${state.game ? `${esc(state.game.name)}: ` : ""}Settings</h2>
      <div class="group"><div class="eyebrow">Display</div>
        <div class="row"><span>Sound effects</span><button data-sound class="${state.display?.sound !== false ? "on" : ""}" role="switch" aria-checked="${state.display?.sound !== false}">${state.display?.sound !== false ? "On" : "Off"}</button></div>
        <div class="row volume-row"><span>Volume of this screen <span class="faint" data-volume-value></span></span><input type="range" data-volume min="0" max="100" step="1" aria-label="Master volume of this screen"></div>
        ${REMOTE ? "" : onScreen ? `<div class="row"><span>This screen shows the board in place of the table's computer</span><button data-screen-back>Back to the table's computer</button></div>` : IN_PLAY ? "" : `<div class="row"><span>Another screen on this LAN, such as an iPad or a TV, shows the board instead</span><button data-screen>Board on another screen…</button></div>`}
        ${fullscreenRow()}</div>
      <div class="group"><div class="eyebrow">Joining</div>
        ${state.developer?.boardDeck ? `<div class="row"><span class="faint">Played from the board (Developer settings): no phone joins at the table</span></div>` : `<div class="row"><span>The QR code and address for phones, to join or rejoin, also during a game</span><button data-join-code>Show join code…</button></div>`}
        <div class="row"><span>${remoteJoinText()}</span>${inviteButton("Invite remote player…")}</div></div>
      ${playerColors()}
      ${(state.watchers ?? []).length ? `<div class="group player-colors watchers-group"><div class="eyebrow">Watching</div>${watcherRows()}<div class="faint group-note">${WATCHER_NOTE}</div></div>` : ""}
      ${gameSettings}
      ${tableRules}
      ${privateGamesSetting()}
      ${items.length ? `<div class="group game-settings"><div class="eyebrow">${esc(state.game.name)}</div>${items.map((it, k) => {
        // A choice option's `hint` says what the chosen one means (D-246).
        const hint = it.type === "choice" ? it.options?.find((op) => op.value === it.value)?.hint ?? "" : it.hint ?? ""; // any item's `hint` (D-249)
        return `<div class="row ${hint ? "with-hint" : ""}"><span>${esc(it.label)}${hint ? `<small class="row-hint">${esc(hint)}</small>` : ""}</span>${control(it, k)}</div>`;
      }).join("")}</div>` : ""}
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
    // The slider's value is set here, not in the markup: a lobby message while it is dragged must not rebuild it.
    const vol = o.querySelector("input[data-volume]");
    if (vol && document.activeElement !== vol) vol.value = String(Math.round(masterVolume * 100));
    const shown = o.querySelector("[data-volume-value]");
    if (shown) shown.textContent = `· ${Math.round(masterVolume * 100)} %`;
  };
  const close = () => {
    unsub();
    unsubView();
    fsDoc.removeEventListener("fullscreenchange", draw);
    o.remove();
    settingsOverlay = null;
    overlayRoot.querySelector(".overlay.picture-choice")?.follow(); // a picture choice opened from here goes too (D-373)
  };
  draw();
  const unsub = onState(draw);
  // A game's own items show the game's view (Backgammon's Undo for both players): a change made here comes back as a
  // game update, not a lobby state, so redraw on those too (D-215).
  const unsubView = onGameView(draw);
  /** A game's own item was used: it shows its new value at once, and what came of it (a choice the table refused, D-517). */
  const used = (it, value) => redrawAfter(it.onChange?.(value), () => o.isConnected && draw());
  fsDoc.addEventListener("fullscreenchange", draw);
  o.addEventListener("input", (e) => {
    if (e.target.dataset?.volume === undefined) return;
    setMasterVolume(Number(e.target.value) / 100);
    const shown = o.querySelector("[data-volume-value]");
    if (shown) shown.textContent = `· ${e.target.value} %`;
  });
  // Choices with more options than fit as buttons are pulldowns (D-129b).
  o.addEventListener("change", (e) => {
    const sel = e.target.closest("select");
    if (!sel) return;
    if (sel.dataset.settingSelect) {
      const f = gameFields().find((x) => x.key === sel.dataset.settingSelect);
      if (f && sel.value !== String(state.game.settings?.[f.key] ?? f.default)) act("POST", "/game/settings", { settings: settingPatch(f.key, sel.value) });
    } else if (sel.dataset.itemSelect !== undefined) {
      const it = items[Number(sel.dataset.itemSelect)];
      if (it) used(it, it.options[Number(sel.value)].value);
    }
  });
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return close();
    if (!b) return;
    if (b.dataset.fs !== undefined) toggleFullscreen();
    if (b.dataset.hidePointer !== undefined) (setHidePointer(!hidePointer), draw());
    if (b.dataset.screensaver !== undefined) (setScreensaver(!saverOn), draw());
    if (b.dataset.saverStyle) (setSaverStyle(b.dataset.saverStyle), draw());
    if (b.dataset.sound !== undefined) return void act("POST", "/display", { sound: state.display?.sound === false });
    if (b.dataset.ruleAway !== undefined) return void act("POST", "/rules", { awayToAi: Number(b.dataset.ruleAway) });
    if (b.dataset.ruleDistinct !== undefined) return void act("POST", "/rules", { distinctAiStyles: !(state.rules?.distinctAiStyles ?? true) });
    if (b.dataset.gamesPage !== undefined) return void openGamesPage();
    if (b.dataset.joinCode !== undefined) return openJoinCode();
    if (b.dataset.screen !== undefined) return openScreenLink();
    if (b.dataset.screenBack !== undefined) return (close(), handBack());
    if (b.dataset.colorPlayer) return void act("POST", `/players/${encodeURIComponent(b.dataset.colorPlayer)}/color`, { color: b.dataset.color });
    if (b.dataset.watcherRemove || b.dataset.watcherPlay) return void watcherAction(b);
    if (b.dataset.invite !== undefined) return void openInvite(b.dataset.invite === "watch"); // D-169
    if (b.dataset.exchange) return void openExchange(b.dataset.exchange);
    if (b.dataset.aiOptions) return void editAiOptions(b.dataset.aiOptions);
    if (b.dataset.setting) {
      const f = gameFields().find((x) => x.key === b.dataset.setting);
      if (!f) return;
      const v = state.game.settings?.[f.key] ?? f.default;
      let next = v;
      if (b.dataset.delta) {
        const step = f.step ?? (f.type === "int" ? 1 : 0.5);
        next = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Number(v) + Number(b.dataset.delta) * step));
      } else if (b.dataset.toggle !== undefined) next = !v;
      else if (b.dataset.value !== undefined) next = b.dataset.value;
      if (next !== v) act("POST", "/game/settings", { settings: settingPatch(f.key, next) });
      return;
    }
    if (b.dataset.settingPictures) {
      const f = gameFields().find((x) => x.key === b.dataset.settingPictures);
      if (!f) return;
      const gameId = state.game?.id;
      // While the game can still be set up, the setting applies and this window is open; otherwise the window goes.
      const valid = () => settingsOverlay === o && state.phase === "ready" && state.game?.id === gameId && settingActive(f, state.game.settings ?? {}, gameFields());
      openPictureChoice(f, state.game.settings?.[f.key] ?? f.default, {
        game: state.game,
        valid,
        onPick: (v) => v !== String(state.game.settings?.[f.key] ?? f.default) && act("POST", "/game/settings", { settings: settingPatch(f.key, v) }),
      });
      return;
    }
    if (b.dataset.settingPad) {
      const f = gameFields().find((x) => x.key === b.dataset.settingPad);
      if (f) openNumberPad(f.label ?? f.key, state.game.settings?.[f.key] ?? f.default, f, (n) => act("POST", "/game/settings", { settings: { [f.key]: n } }));
      return;
    }
    const it = items[Number(b.dataset.item)];
    if (!it || b.dataset.item === undefined) return;
    if (it.type === "toggle") used(it, !it.value);
    else if (it.type === "button") used(it);
    else if (it.type === "number") openNumberPad(it.label, it.value ?? "", { min: it.min ?? 0, max: it.max }, (n) => used(it, n));
    else used(it, it.type === "swatches" ? it.options[Number(b.dataset.val)] : it.options[Number(b.dataset.val)].value);
  });
  overlayRoot.appendChild(o);
}

// ---------- the table's access code (D-113) ----------
// A copy of packages/protocol's CODE_ALPHABET (the board can't import the protocol package); tests/access-codes.test.ts
// checks that the two are the same.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_STATUS = { waiting: "checking…", accepted: "accepted", unknown: "not recognised", expired: "expired", revoked: "revoked", "in-use": "used by another table" };
const CODE_HELP = {
  none: "A code from the Game Table console approves this table at once, without a pairing code.",
  waiting: "Asking the service about this code…",
  accepted: "The service approved this table with this code.",
  unknown: "The service does not know this code. Check it, or ask an admin for a new one.",
  expired: "This code has run out. Ask an admin for a new one, or approve the table with its pairing code.",
  revoked: "This code was revoked. Ask an admin for a new one, or approve the table with its pairing code.",
  "in-use": "Another table already uses this code. An admin can release it in the console.",
};
const codeMask = (hint) => `${hint}••-••••`;
/**
 * "valid forever", "valid for 12 weeks", … "valid for 30 minutes"; null when the code has run out. Rounded down, with a
 * minute's slack so a new one-week code reads "7 days", not "6 days".
 */
function validityText(expiresAt, now = Date.now()) {
  if (expiresAt === null) return "valid forever";
  const ms = expiresAt - now;
  if (ms <= 0) return null;
  const x = ms + 60_000; // the slack, for hours and up; minutes are counted exactly
  const n = (unit) => Math.floor(x / unit);
  const say = (k, word) => `valid for ${k} ${word}${k === 1 ? "" : "s"}`;
  if (x >= 14 * 86400_000) return say(n(7 * 86400_000), "week");
  if (x >= 86400_000) return say(n(86400_000), "day");
  if (x >= 3600_000) return say(n(3600_000), "hour");
  return say(Math.max(1, Math.floor(ms / 60_000)), "minute");
}
/**
 * The lobby's warning when the table's access code runs out within 3 hours (D-220), in minutes; refreshed by
 * the board's tick. Past its validity the table keeps working until an admin disconnects it, so it says that too.
 * The table's own board only: a remote player can do nothing about it.
 */
function codeWarning(now = Date.now()) {
  const code = state?.cloud?.code;
  if (REMOTE || code?.status !== "accepted" || code.expiresAt == null) return "";
  const ms = code.expiresAt - now;
  if (ms > CODE_WARN_MS) return "";
  if (ms <= 0) return "Access code expired";
  const min = Math.ceil(ms / 60_000);
  return `Access code expires in ${min} minute${min === 1 ? "" : "s"}`;
}
const CODE_WARN_MS = 3 * 3600_000;

/**
 * The board's one tick for what counts down in minutes, every 30 s while the access code has an end: its validity in
 * Advanced, and the lobby's warning (D-220).
 */
const ticks = new Set();
const onTick = (fn) => (ticks.add(fn), () => ticks.delete(fn));
setInterval(() => state?.cloud?.code?.expiresAt && ticks.forEach((fn) => fn()), 30_000);
onTick(() => {
  const el = center.querySelector(".code-warning");
  if (el) el.textContent = codeWarning();
});

/** The badge after the masked code: the service's answer, or, once accepted, how long the code is valid. */
function codeBadge(code) {
  if (code.status === "accepted" && code.expiresAt !== undefined) {
    const text = validityText(code.expiresAt);
    // Past its validity the table keeps working (validity counts only for the first use); an admin may disconnect it.
    return text ? `<span class="code-status accepted" title="Accepted by the service">${esc(text)}</span>` : `<span class="code-status expired" title="Past its validity: the table keeps working until an admin disconnects it">expired</span>`;
  }
  return `<span class="code-status ${esc(code.status)}">${esc(CODE_STATUS[code.status] ?? code.status)}</span>`;
}

/**
 * The group for the table's access code, in Advanced (D-219): on the table's own board only, and only with the
 * service. Set up once, so it is out of the way of the settings people use while playing.
 */
function serviceSettings() {
  const c = state.cloud;
  if (REMOTE || !c || c.status === "disabled") return "";
  const code = c.code;
  const value = code ? `<span class="code-value"><span class="mono">${esc(codeMask(code.hint))}</span> ${codeBadge(code)}</span>` : `<span class="faint">none</span>`;
  const button = code?.source === "start" ? `<span class="faint">set at start</span>` : `<button data-access-code>${code ? "Change" : "Enter code"}</button>`;
  const pastValidity = code?.status === "accepted" && code.expiresAt != null && code.expiresAt <= Date.now();
  const help = pastValidity
    ? "This code's validity has ended. The table keeps working, but an admin may disconnect it; ask for a new code to be safe."
    : code?.source === "start" && code.status === "accepted"
      ? "Given when the table started (TABLE_CODE or --code); the service approved this table with it."
      : CODE_HELP[code?.status ?? "none"];
  return `<div class="group service"><div class="eyebrow">Game Table service</div>
    <div class="row"><span>Access code</span><span class="code-cell">${value}${button}</span></div>
    <div class="faint code-help" style="font-size:.7em;margin-top:6px">${esc(help)}</div></div>`;
}

/**
 * The board's pads for typing without a keyboard (D-250): a name (letters, digits by a switch, D-148), a whole number
 * (digits, D-245, e.g. a board's seed) and the access code. One shell for all of them: one pad of a kind at a time, it
 * faces the front edge and turns with the board while open (render()), a tap beside it or Escape cancels, and a real
 * keyboard types into it too: `onKey(e)` gets the keys pressed while it is open. A new pad (letters and digits for a
 * game's text setting) builds its keys in `o` the same way. Returns null while one of that kind is open.
 */
const keyPads = {};
function keyPad(kind, cls, onKey = null) {
  if (keyPads[kind]) return null;
  const o = document.createElement("div");
  o.className = `overlay key-pad ${cls}`;
  // Only while it is the topmost layer: a pad opened over a dialog takes the keys, the dialog behind doesn't.
  const keydown = (e) => onKey && overlayRoot.lastElementChild === o && onKey(e);
  const close = () => {
    document.removeEventListener("keydown", keydown, true);
    o.remove();
    delete keyPads[kind];
  };
  keyPads[kind] = { o, close };
  document.addEventListener("keydown", keydown, true);
  overlayRoot.appendChild(o);
  return { o, close };
}

/**
 * A keypad for the code: the board is a touchscreen without a keyboard. A keyboard works too, and so does pasting
 * (Ctrl/⌘+V or the Paste button), with or without the dash the console shows.
 */
function openCodePad() {
  const pad = keyPad("code", "code-pad", (e) => onKey(e));
  if (!pad) return;
  const { o } = pad;
  let typed = "";
  const fromBoard = state.cloud.code?.source === "board";
  const draw = () => {
    const slots = Array.from({ length: 8 }, (_, i) => `<span class="slot ${i === typed.length ? "next" : ""}">${esc(typed[i] ?? "")}</span>${i === 3 ? `<span class="dash">-</span>` : ""}`).join("");
    o.innerHTML = `<div class="panel"><h2>Access code</h2>
      <p class="faint" style="margin:0 0 14px;font-size:.8em">From the Game Table console. It approves this table without a pairing code.</p>
      <div class="slots" aria-live="polite" aria-label="Code typed so far">${slots}</div>
      <div class="keys">${[...CODE_ALPHABET].map((k) => `<button data-key="${k}" ${typed.length >= 8 ? "disabled" : ""}>${k}</button>`).join("")}
        <button class="third" data-paste>Paste</button><button class="third" data-back aria-label="Delete the last character" ${typed ? "" : "disabled"}>⌫</button><button class="third" data-clear ${typed ? "" : "disabled"}>Clear</button></div>
      <div class="actions">${fromBoard ? `<button class="danger" data-remove>Remove code</button>` : ""}<span style="flex:1"></span>
        <button data-cancel>Cancel</button><button class="primary" data-save ${typed.length === 8 ? "" : "disabled"}>Use this code</button></div></div>`;
    faceFront(o.querySelector(".panel"));
  };
  const close = () => {
    document.removeEventListener("paste", onPaste, true);
    pad.close();
  };
  const save = async (code) => {
    try {
      await api("POST", "/cloud/code", { code });
      close(); // the settings behind show the code and what the service says about it
    } catch {}
  };
  const press = (k) => {
    if (k === "back") typed = typed.slice(0, -1);
    else if (k === "clear") typed = "";
    else if (typed.length < 8 && CODE_ALPHABET.includes(k)) typed += k;
    draw();
  };
  /** Fill in a pasted code: upper case, spaces and dashes ignored; anything else means it is not a code. */
  const fill = (text) => {
    const s = String(text ?? "").toUpperCase().replace(/[\s-]/g, "");
    if (!s) return toast("The clipboard is empty");
    if (s.length > 8 || ![...s].every((c) => CODE_ALPHABET.includes(c))) return toast("That is not an access code (8 characters, like ABCD-EFGH)");
    typed = s;
    draw();
  };
  const onPaste = (e) => {
    e.preventDefault();
    fill(e.clipboardData?.getData("text"));
  };
  const pasteButton = async () => {
    try {
      fill(await navigator.clipboard.readText());
    } catch {
      toast("The browser did not allow reading the clipboard: press Ctrl+V (⌘V on a Mac), or type the code");
    }
  };
  const onKey = (e) => {
    // Shortcuts (Ctrl/⌘+V and the like) are not letters: let the browser handle them, and the paste event fills in.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && typed.length === 8) return void save(typed);
    if (e.key === "Backspace") return (e.preventDefault(), press("back"));
    const k = e.key.toUpperCase();
    if (k.length === 1 && CODE_ALPHABET.includes(k)) press(k);
  };
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.cancel !== undefined) return close();
    if (!b) return;
    if (b.dataset.key) press(b.dataset.key);
    else if (b.dataset.back !== undefined) press("back");
    else if (b.dataset.clear !== undefined) press("clear");
    else if (b.dataset.paste !== undefined) pasteButton();
    else if (b.dataset.save !== undefined) save(typed);
    else if (b.dataset.remove !== undefined) save("");
  });
  document.addEventListener("paste", onPaste, true);
  draw();
}

/**
 * The game's corner for Lobby, Show result and Statistics (its manifest's `lobbyButton`), as a class. On a remote board
 * turned to a north seat the surface stands on its head, so the corner is taken as its player sees it and the buttons
 * turn with them (D-157): "top-right" is their top right, with upright text, and the tools stay at their bottom left.
 * On the table's own board a game turned north (D-101) keeps the buttons in their corner, turned to read from the north
 * like the game (D-280).
 */
const CORNER_NAMES = ["top-left", "top-right", "bottom-right", "bottom-left"];
function cornerClass(name) {
  if (!REMOTE) return gameEdge() === "north" ? `${name} turned` : name;
  if (remoteEdge() !== "north") return name;
  return `${CORNER_NAMES[(CORNER_NAMES.indexOf(name) + 2) % 4]} turned`;
}

// ---------- center panel ----------
function render() {
  if (!state) return;
  const statsWindow = overlayRoot.querySelector(".overlay.statistics");
  statsWindow?.recolor?.(); // a colour changed while Awards and Results is open (D-239)
  if (!REMOTE) statsWindow?.follow?.(overlayEdge()); // and the board turned while it is open (D-349)
  // The pads turn with the board, also while open (D-245).
  for (const p of overlayRoot.querySelectorAll(".overlay.key-pad > .panel")) faceFront(p);
  for (const t of document.querySelectorAll(".toast")) placeToast(t); // (D-525)
  // Dialogs too (D-252): a pad opened from one turns with the board, and the window behind it must turn with it.
  for (const d of overlayRoot.querySelectorAll(".dialog-backdrop > .dialog")) faceFront(d);
  // And a picture choice's window (D-373), which also goes when its choice can no longer be made.
  for (const o of overlayRoot.querySelectorAll(".overlay.picture-choice")) o.follow?.();
  gameEdge(); // keeps the last north/south facing current, so a game starts facing the way the lobby last did
  if (lobbyPhase()) renderSeats(); // hidden while a game runs: no rebuild on every lobby message then
  renderSeatMenu();
  if (REMOTE) fit();
  renderViewButton();
  const front = viewEdge();
  center.style.transform = `rotate(${ROT[front]}deg)`;
  center.classList.toggle("sideways", front === "east" || front === "west");

  const playing = !lobbyPhase();
  // A game started from elsewhere (the board control API, another board): a window still choosing one closes, as Cancel
  // does (D-486).
  if (playing) for (const d of overlayRoot.querySelectorAll(".dialog-backdrop.choosing")) d.click();
  // So does every other question the lobby still asked, such as how an AI player plays (D-489).
  if (playing && lastPhase && !["active", "paused", "terminating"].includes(lastPhase)) for (const d of overlayRoot.querySelectorAll(".dialog-backdrop:not(.notice)")) d.click();
  // A game that ends by itself keeps its last screen until someone taps Show result (D-091); one ended from the
  // lobby goes straight to the result. This is per screen: each board (and remote board) moves on by itself.
  if (state.phase === "finished" && (lastPhase === "active" || lastPhase === "paused") && game) {
    holdFinal = true;
    settleFinal();
  }
  if (state.phase !== "finished") {
    holdFinal = false;
    finalSettled = true;
    finalToken++;
  }
  lastPhase = state.phase;
  const showingGame = playing || holdFinal;
  lobbyBtn.hidden = !playing;
  // Beside its corner when the corner arrows stay during the game (D-227), so both have room.
  const gameCorner = `${cornerClass(state.game?.lobbyButton ?? "bottom-right")}${!REMOTE && anyFacing() ? " beside" : ""}`;
  lobbyBtn.className = gameCorner;
  // The way on from a game's last screen (D-216): Awards and Results when the game has them (their window's Done leads
  // to the results), else Show result straight to the results.
  const atEnd = holdFinal && finalSettled;
  const stats = hasStatistics(state.summary);
  resultBtn.hidden = !atEnd || stats;
  resultBtn.className = `primary ${gameCorner}`;
  statsBtn.hidden = !atEnd || !stats;
  statsBtn.className = `primary ${gameCorner}`;
  if (state.phase !== "finished") overlayRoot.querySelector(".overlay.statistics.of-game")?.remove();

  renderPause();
  renderAway();
  renderCorners(showingGame && state.phase !== "paused" && !anyFacing());
  placeSettings(showingGame);
  seatsEl.hidden = showingGame;
  center.hidden = showingGame;
  gameLayer.hidden = !showingGame;
  localQr.sync(!showingGame && localQrOffered(state, { remote: REMOTE })); // closed while what it is for has gone
  if (showingGame) return void showGame();
  closeGame();
  const focus = localQrFocus();
  if (state.phase === "finished") renderFinished();
  else if (state.phase === "ready") renderReady();
  else lobby.drawLobby();
  restoreLocalQrFocus(focus);
}

function cloudNotice() {
  const c = state.cloud;
  // With an access code that the service did not accept, the board says why, beside the pairing code (D-113).
  const codeNote = c.code && c.code.status !== "accepted" && c.code.status !== "waiting" ? ` · access code <span style="white-space:nowrap">${esc(codeMask(c.code.hint))}</span>: ${esc(CODE_STATUS[c.code.status] ?? c.code.status)}` : "";
  const pairing = `pairing code <b>${esc(c.pairingCode ?? "…")}</b>${codeNote || (c.code ? "" : " · or enter an access code in Advanced")}`;
  // Removed by the service after so many days without contact (D-353): it is a new table there and pairs again.
  if (c.status === "pending" && c.removed)
    return `<div class="cloud">This table was removed from the service after ${esc(c.removed.days)} days without contact. Pair it again with ${pairing}</div>`;
  if (c.status === "pending") return `<div class="cloud">Waiting for an admin to approve this table · ${pairing}</div>`;
  // Lost for two heartbeats (D-405); the join panel says what it means for phones, beside the QR code.
  // A table set up with the service starts new games only while connected to it (D-432).
  if (c.status === "offline") return `<div class="cloud">No connection to the game service · new games start when it returns</div>`;
  if (c.status === "revoked")
    // New games wait for the service there too (D-432); a running game goes on (D-431).
    return c.code?.status === "revoked"
      ? `<div class="cloud">This table's access code was revoked, so it is disconnected. An admin can reconnect it in the console; new games start then.</div>`
      : `<div class="cloud">This table was disconnected by an admin. It reconnects by itself once an admin presses Reconnect in the console; new games start then.</div>`;
  return "";
}

// ---------- copying links (D-094) ----------
const COPY_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const DONE_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/**
 * A link that wraps between its parts (after "//", before the port, before each "/"), never inside the address or the
 * port number (review, 2026-11-02: an 800 px window broke the join address in the middle of its port).
 */
const breakable = (url) => esc(url).replace(/(\/\/)|(:\d+)|(\/)/g, (m, slashes, port) => (slashes ? `${m}<wbr>` : `<wbr>${m}`));
/** A link with a copy button beside it. */
const linkLine = (url) =>
  `<div class="url-line"><span class="url">${breakable(url)}</span><button type="button" class="copy" data-copy="${esc(url)}" title="Copy link" aria-label="Copy link">${COPY_ICON}</button></div>`;
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-copy]");
  if (!b) return;
  e.stopPropagation();
  if (!(await copyText(b.dataset.copy))) return toast("Copying is not available in this browser");
  b.innerHTML = DONE_ICON;
  b.classList.add("done");
  b.title = "Copied";
  setTimeout(() => {
    b.innerHTML = COPY_ICON;
    b.classList.remove("done");
    b.title = "Copy link";
  }, 1600);
}, true);

/** No free seat (D-129): + AI player and Invite are greyed out, with the reason as their tooltip. */
function fullAttr() {
  return state.noSeat ? `disabled title="${esc(state.noSeat)}"` : "";
}
/** The remote places (D-168): remote players and watchers together, at most `max`. */
function remotePlaces() {
  const watching = state.watchers?.length ?? 0;
  const used = (state.remote?.players ?? 0) + watching;
  const max = state.remote?.maxPlayers ?? 4;
  return { used, watching, max, full: used >= max };
}

/** Invite: a player while a seat is free, else a watcher (D-168); off when the remote places are taken. */
/** A local table (LOCAL_TABLE=1: the packages, scripts/local-table.sh) without a service has no invites at all. */
function noInvites() {
  return !!state.localTable && state.cloud?.status === "disabled";
}

function inviteButton(label) {
  // D-264: on a local table without the service the button is left out instead of greyed out; its notice says why.
  if (noInvites()) return "";
  if (state.cloud?.status !== "online")
    return `<button data-invite disabled title="Remote play needs the connection to the Game Table service">${label}</button>`;
  if (remotePlaces().full) return `<button data-invite disabled title="All remote places are taken (players and watchers)">${label}</button>`;
  // During a game a person comes in only through an exchange (D-159), so the lobby's invite is for watching.
  const why = closedToNewcomers() ? "During a game, a remote player comes in through an exchange" : state.noSeat;
  return why ? `<button data-invite="watch" title="${esc(why)}: invite someone to watch">Invite a watcher…</button>` : `<button data-invite>${label}</button>`;
}

/** Settings › Joining, the remote row (D-169): what an invite brings now, and how many remote places are taken. */
function remoteJoinText() {
  const r = remotePlaces();
  const used = `<span class="faint">${r.used} of ${r.max} remote places taken${r.watching ? ` (${r.watching} watching)` : ""}</span>`;
  if (noInvites()) return `Someone remote <span class="faint">· not on this table: it runs without the Game Table service</span>`;
  if (state.cloud?.status !== "online") return `Someone remote, with an invite link <span class="faint">· needs the Game Table service</span>`;
  const what = r.full
    ? "Someone remote, with an invite link"
    : closedToNewcomers()
      ? "Someone remote, as a watcher; tap a player's name below to give them a seat"
      : state.noSeat
        ? "Someone remote, as a watcher: every seat is taken"
        : "Someone remote, with an invite link (or to watch only)";
  return `${what} · ${used}`;
}

/**
 * How phones reach this table, said beside the QR code (D-405). On a table connected to the game service the QR code
 * is a link there and works on the Wi-Fi and from outside; the address under it (with the 4 digits) is the table's own
 * and works on its network only. While the connection to the service is lost the board warns, and the warning goes by
 * itself when it returns. A table without the service says that it is local: its QR code is its own address.
 */
const qrKey = () => encodeURIComponent(state.joinAnywhere?.url ?? state.joinUrl);
function joinNote() {
  if (!state.joinAnywhere) return `<div class="join-note local">Local network only: phones join on this Wi-Fi.</div>`;
  if (state.cloud?.status !== "online")
    return `<div class="join-note warn" role="status">No connection to the game service: phones can't join from outside. Restart as a local table to play on this Wi-Fi only.</div>`;
  return `<div class="join-note">Scan to join from anywhere. On this Wi-Fi also the address below, with its code.</div>`;
}

/**
 * The computer has no address on a network (D-415): no QR code (it would hold this computer's own 127.0.0.1, which no
 * phone reaches), but what to do; the QR code appears by itself once the computer is on a network. Not on a table
 * whose QR code goes through the game service while it is connected (that one works without the local network).
 */
const offNetwork = () => !!state.noNetwork && !(state.joinAnywhere && state.cloud?.status === "online");
function noNetworkNote() {
  const page = computerPageHere() && !ownGamesPage()
    ? `<p>Connect it under Advanced › This computer: <b>${esc(state.computerPage.label)}</b>.</p><button data-computer-page>${esc(state.computerPage.label)}…</button>`
    : `<p>Connect it to a Wi-Fi or a network cable.</p>`;
  return `<div class="eyebrow">Not on a network</div>
    <p><b>This computer is not on a network</b>, so phones can't join yet.</p>${page}
    <div class="faint" style="font-size:.7em;text-align:center">The QR code appears by itself once it is connected.</div>`;
}

function joinPanel() {
  if (REMOTE) return "";
  if (offNetwork() && !state.developer?.boardDeck) return `<aside class="join no-network" role="status">${joinAsk()}${noNetworkNote()}</aside>`;
  // Played from the board (D-175): no phone joins at the table, so no code to scan. The lobby has its own invite (D-240).
  if (state.developer?.boardDeck) return `<aside class="join board-deck"><div class="eyebrow">Single local player</div>
    <p class="faint">The deck beside the board is the one player at the table. Enable multiple local players and the local QR code in the Developer settings.</p></aside>`;
  const code = state.joinUrl.split("/").pop();
  // No free seat (D-129): the code still works for nobody, so the panel says so; a phone that scans it is told too.
  if (state.noSeat) return `<aside class="join full">
    <div class="eyebrow">No free seat</div>
    <img src="/qr.svg?u=${qrKey()}" alt="QR code to join this table, while no seat is free" class="dimmed">
    <div class="full-note">${esc(state.noSeat)}</div>
    ${state.joinAnywhere && state.cloud?.status !== "online" ? joinNote() : ""}
    <div class="offline-note">Connecting to the table… The code shows again once it answers.</div>
    <button data-new-code style="font-size:.7em">New code</button>
  </aside>`;
  const offered = localQrOffered(state, { remote: REMOTE });
  return `<aside class="join">${offered && localQr.isOpen() ? localQrPanel() : ""}${joinAsk()}
    <div class="eyebrow">${state.joinAnywhere ? "Scan to join" : "Scan to join locally"}</div>
    <div class="offline-note">Connecting to the table… The code shows again once it answers.</div>
    <img src="/qr.svg?u=${qrKey()}" alt="${state.joinAnywhere ? "QR code to join this table, on this Wi-Fi or from anywhere" : "QR code to join this table locally"}">
    ${joinNote()}
    <div>${offered ? localLinkLine(state.joinUrl) : linkLine(state.joinUrl)}<div class="code" style="text-align:center;margin-top:6px">${esc(code)}</div></div>
    <div class="faint" style="font-size:.7em;text-align:center">Everyone scans this same code</div>
    <button data-new-code style="font-size:.7em">New code</button>
  </aside>`;
}

/**
 * The local address's QR code (D-409). On a connected table the QR code is a link on the game service (D-405); the
 * address under it is the table's own, and tapping it opens a small window over the QR code with that address as a
 * QR code: the one a table without the service shows, `http://<address>:<port>/j/<4 digits>`, for phones on the
 * table's Wi-Fi. It lies in the join panel, so it turns with the lobby, as Request to join does. ✕, a tap on its QR
 * code, a tap beside it or Escape close it; it closes by itself after a minute (LOCAL_QR_MS), and when the table
 * loses the service (the address is no longer offered). A new code draws its QR code again.
 */
const QR_ICON = `<svg class="qr-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></g><g fill="currentColor"><rect x="5.5" y="5.5" width="2" height="2"/><rect x="16.5" y="5.5" width="2" height="2"/><rect x="5.5" y="16.5" width="2" height="2"/><rect x="14" y="14" width="3" height="3"/><rect x="18" y="18" width="3" height="3"/><rect x="18" y="14" width="3" height="2"/><rect x="14" y="18" width="2" height="3"/></g></svg>`;
/** The table's address as a button that opens its QR code, with the copy button beside it. */
const localLinkLine = (url, open = localQr.isOpen()) =>
  `<div class="url-line"><button type="button" class="url local-qr-open" data-local-qr aria-haspopup="dialog" aria-expanded="${open}" aria-label="Show the QR code of the table's local address, ${esc(url)}" title="Show this address as a QR code">${QR_ICON}<span>${breakable(url)}</span></button><button type="button" class="copy" data-copy="${esc(url)}" title="Copy link" aria-label="Copy link">${COPY_ICON}</button></div>`;
function localQrPanel(url = state.joinUrl, of = {}) {
  return `<div class="local-qr" role="dialog" aria-label="QR code of the table's local address">
      <button type="button" class="local-qr-x" data-local-qr-close aria-label="Close the local QR code" title="Close">✕</button>
      <div class="eyebrow">Scan to join locally</div>
      <img src="${localQrSrc(url, of)}" data-local-qr-close alt="QR code of the table's local address: ${esc(url)}">
      <div class="local-qr-text">
        <div class="local-qr-note">Local address: for phones on the same Wi-Fi as this table</div>
        <div class="url">${breakable(url)}</div>
      </div>
    </div>`;
}
/**
 * The same in a window that shows the code to join (D-585): Join the table, a free seat, an exchange. `draw` draws the
 * window `o` again; `link(url)` is the address, which can be tapped where the lobby's can, and `panel(url)` what lies
 * over the QR code meanwhile.
 */
function windowLocalQr(o, draw, of = {}) {
  const w = localQrWindow({ onClose: () => o.isConnected && draw() });
  const offered = () => {
    const yes = localQrOffered(state, { remote: REMOTE, seat: !!of.exchange });
    w.sync(yes); // closed when the address is not offered any more
    return yes;
  };
  o.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-local-qr]");
    if (!opener && (!w.isOpen() || (e.target.closest(".local-qr") && !e.target.closest("[data-local-qr-close]")))) return;
    if (opener && !w.isOpen()) w.open();
    else w.close();
    if (opener || e.target === o || e.target.closest("[data-local-qr-close]")) e.stopImmediatePropagation(); // (the window itself stays)
    draw();
    if (e.detail === 0) o.querySelector(w.isOpen() ? ".local-qr-x" : "[data-local-qr]")?.focus({ preventScroll: true });
  }, { capture: true });
  return { link: (url) => (offered() ? localLinkLine(url, w.isOpen()) : linkLine(url)), panel: (url) => (offered() && w.isOpen() ? localQrPanel(url, of) : "") };
}
function closeLocalQr() {
  if (localQr.close()) render();
}
// The address opens it; ✕, its QR code or a tap anywhere else closes it (a tap on the board does what it does as well).
document.addEventListener("click", (e) => {
  if (!e.target.closest) return;
  if (e.target.closest("[data-local-qr]")) {
    if (localQr.isOpen()) return closeLocalQr();
    localQr.open();
    render();
    // Keyboard users land on ✕; Escape or Enter there closes it and brings them back to the address.
    if (e.detail === 0) center.querySelector(".local-qr-x")?.focus({ preventScroll: true });
    return;
  }
  if (localQr.isOpen() && (e.target.closest("[data-local-qr-close]") || !e.target.closest(".local-qr"))) closeLocalQr();
});
/** Which of the window's controls has the keyboard's focus, so a redraw (every state message) keeps it there. */
function localQrFocus() {
  const a = document.activeElement;
  if (!a || !center.contains(a)) return null;
  return a.matches(".local-qr-x") ? ".local-qr-x" : a.matches("[data-local-qr]") ? "[data-local-qr]" : null;
}
function restoreLocalQrFocus(sel) {
  if (!sel) return;
  // ✕ gone (closed, by hand or by itself): back to the address that opened it.
  (center.querySelector(sel) ?? center.querySelector("[data-local-qr]"))?.focus({ preventScroll: true });
}

/**
 * Request to join (D-379): a phone without the code asks, and the board asks the people at the table over its QR code
 * "Let <name> join the board?". It lies in the join panel, so it faces the board's edge with the lobby and leaves the
 * rest of the lobby free. One request at a time; how many more wait shows below. Yes seats the player as the code
 * would; No declines. Only the table's own board: a remote board never gets the request.
 */
function joinAsk() {
  const r = state.joinRequest;
  if (!r || REMOTE) return "";
  return `<div class="join-ask" role="alertdialog" aria-label="Request to join" data-request="${esc(r.id)}">
      <div class="eyebrow">Request to join</div>
      <div class="join-ask-q">Let <b>${esc(r.name)}</b> join the board?</div>
      <div class="faint join-ask-more">${r.waiting ? `${r.waiting} more ${r.waiting === 1 ? "asks" : "ask"} after this one` : "Asked from a phone without the code"}</div>
      <div class="join-ask-actions"><button data-join-ask="no">No</button><button class="primary" data-join-ask="yes">Yes</button></div>
    </div>`;
}

/** Seat layout buttons: only the layouts that may be chosen now (the chosen game's, or any visible game's). */
function seatButtons() {
  const layouts = state.layouts?.length ? state.layouts : [2, 4, 6, 8];
  return `<span class="seg" title="Seats around the table">${layouts.map((n) => `<button data-layout="${n}" class="${state.layout === n ? "on" : ""}"${viewOnly() ? " disabled" : ""}>${n}</button>`).join("")}</span>`;
}

function toolbar() {
  // Left: the table's seat layout. Right: managing players (D-086).
  return `<div class="toolbar">
    ${seatButtons()}
    ${REMOTE ? "" : `<div class="right"><button data-add-ai ${fullAttr()}>+ AI player</button>${inviteButton("Invite remote player…")}</div>`}
  </div>`;
}

/** Draw the middle of the lobby, only when it changed: a tap or a swipe under way goes on (D-490). True if it did. */
let centerHtml = "";
function drawCenter(html) {
  if (html === centerHtml) return false;
  center.innerHTML = centerHtml = html;
  return true;
}

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A remote board that may not operate the table: a watcher, or board control switched off (D-167, D-170). */
/**
 * A remote board that may only watch: the table's board, or a remote board with board control, may operate the table.
 * The server sends `remote.boardControl` already decided (the table's switch, a player in that browser, and the game's
 * `remoteBoardControl` during a game), so this is the one place the board asks (D-277).
 */
function viewOnly() {
  return REMOTE && !state.remote?.boardControl;
}
// A remote board without board control (a watcher, or control switched off) shows the games, not as buttons (D-170).
// A game only the seated players keep from being chosen (D-282) stays tappable on the table's board: it offers to free
// the seats (makeRoom), then to choose the game.
const roomTile = (g) => !g.selectable && g.room && !REMOTE;
// The lobby's order (D-425) comes with the list: featured games first, with a brass mark, developer examples last.
// D-425; "preview" (D-426): an experiment, shown only on tables started with scripts/local-table.sh.
const PLACE_MARK = { featured: "Featured", example: "Developer example", preview: "Local Preview" };
// A test game (D-437) says so, whatever its place: a game for checking the platform, not for playing.
const placeMark = (g) => (g.test ? "Test game" : PLACE_MARK[g.lobby]);

/** What a choosable game still needs, or that it can start right away. */
function tileHint(g) {
  const n = g.needs ?? [];
  return n.length ? n[0][0].toUpperCase() + n[0].slice(1) : "Ready to play";
}

function remoteNote() {
  const r = state.remote;
  if (REMOTE && r?.watching) return ` · <span class="faint">watching — you are not a player at this table</span>`; // D-167
  if (REMOTE) return r && !r.boardControl ? ` · <span class="faint">view only — the table has switched off board control for remote players</span>` : "";
  return r?.players ? ` · ${r.players} remote` : "";
}

function playersLabel(p) {
  if (p.length === 1) return `${p[0]} player${p[0] === 1 ? "" : "s"}`; // "1 player" (D-282)
  const contiguous = p.every((n, i) => i === 0 || n === p[i - 1] + 1);
  return contiguous ? `${p[0]}–${p.at(-1)} players` : `${p.join(", ")} players`;
}

/** Who has not tapped Ready yet, or is away, in words; none: nobody. */
const unready = () => (state?.phase === "ready" ? state.players.filter((p) => p.kind === "human" && p.seat !== null && (!p.ready || !p.connected)) : []);
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const waitingWords = () => `Waiting for ${listed(unready().map((p) => p.name))}. Hold the button to start anyway.`;
/**
 * The grey Start game (D-499): a tap says who it waits for, a long press asks whether to start without waiting. The
 * press is on the frame round the button, since a disabled button gets none; the screen may be drawn anew meanwhile.
 */
const HOLD_MS = 600;
center.addEventListener("pointerdown", (e) => {
  const hold = e.button > 0 ? null : e.target.closest?.(".hold-start");
  if (!hold) return;
  const short = hold.hasAttribute("data-short"); // something the game needs is missing: pressed however long, it says so (D-519)
  const over = new AbortController(), { signal } = over;
  const timer = setTimeout(() => (over.abort(), void (short ? sayMissing() : forceStart())), HOLD_MS);
  const end = (tap) => (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    clearTimeout(timer);
    over.abort();
    if (tap && short) sayMissing();
    else if (tap && unready().length) toast(waitingWords());
  };
  window.addEventListener("pointerup", end(true), { signal });
  window.addEventListener("pointercancel", end(false), { signal });
});
/** Start was pressed, but the game needs something first: what it is, with an AI player to add where one would help. */
async function sayMissing() {
  const needs = state.game?.needs ?? [];
  if (!needs.length) return;
  const text = `${state.game.name} ${needs.join(", and ")}.`;
  const players = needs.some((n) => /\bmore\b/.test(n));
  if (!players || REMOTE || !chosenGame()?.ai) return toast(text);
  if (await confirmDialog("A player is missing", `${text} Add an AI player, or let someone scan the code.`, "+ AI player")) act("POST", "/ai", {});
}
async function forceStart() {
  const missing = unready(), away = missing.filter((p) => !p.connected).map((p) => p.name), here = missing.filter((p) => p.connected).map((p) => p.name);
  if (!missing.length) return;
  const words = [here.length && `${listed(here)} ${here.length > 1 ? "have" : "has"} not tapped Ready.`, away.length && `${listed(away)} ${away.length > 1 ? "are" : "is"} away: the seat waits, and the phone comes back into the game.`].filter(Boolean).join(" ");
  if (await confirmDialog("Start without waiting?", words, "Start anyway")) act("POST", "/game/start", { force: true });
}

/** The need of a new game on a table set up with the game service while it is not connected (table.ts, D-432). */
const SERVICE_NEED = "needs the connection to the game service";

function renderReady() {
  const humans = state.players.filter((p) => p.kind === "human" && p.seat !== null);
  const needs = state.game.needs ?? [];
  // AI players only (the developer setting, D-118): nobody needs to tap Ready.
  const all = needs.length === 0 && (humans.length > 0 || state.developer?.allowNoLocalPlayer) && humans.every((p) => p.ready && p.connected);
  // Only people hold it up, no need of the game itself: a long press starts it all the same (D-499).
  const held = !all && !REMOTE && needs.length === 0 && humans.length > 0;
  const seated = state.players.filter((p) => p.seat !== null).length;
  const g = chosenGame();
  const roomForAi = g?.ai && seated < Math.max(...state.game.players);
  drawCenter(`<section class="main waiting">
      <div><div class="eyebrow">Up next · ${playersLabel(state.game.players)} · ${seated} seated</div><h1>${esc(state.game.name)}</h1>
      <div class="sub">${needs.length ? `${esc(needs.map((n, i) => (i ? n : n[0].toUpperCase() + n.slice(1))).join(" · "))}.${needs.some((n) => n !== SERVICE_NEED) ? ` Scan the code to join${g?.ai ? " or add an AI player" : ""}.` : " <b>Start game</b> works once it returns."}` : !humans.length ? "AI players only (developer setting): <b>Start game</b> plays it on the board." : !state.players.some((p) => p.seat !== null && p.kind === "human" && p.location === "local") && state.developer?.allowNoLocalPlayer ? "No player at the table (developer setting). Everyone taps <b>Ready</b> on their phone." : "Everyone taps <b>Ready</b> on their phone."}</div>${lobby.readyHtml(state.game)}</div>
      ${REMOTE ? "" : `<div class="toolbar">${seatButtons()}${roomForAi ? `<div class="right"><button data-add-ai class="${needs.some((n) => n !== SERVICE_NEED) ? "primary" : ""}" ${fullAttr()}>+ AI player</button></div>` : ""}</div>`}
      <div class="toolbar">${viewOnly() ? "" : `${held ? `<span class="hold-start" title="${esc(waitingWords())}">` : needs.length ? `<span class="hold-start" data-short>` : ""}<button class="primary" data-start ${all ? "" : "disabled"}>Start game</button>${held || needs.length ? "</span>" : ""}<button data-close>Change game</button>`}
      ${!REMOTE && state.players.some((p) => p.kind === "ai") ? `<span class="faint" style="font-size:.7em">Tap an AI player to choose how it plays</span>` : ""}
      </div>
    </section>${joinPanel()}`);
}

/**
 * A game's statistics from its summary (D-091): the first column left-aligned, numbers centred; a player's name in
 * their colour, as everywhere else (D-253).
 */
function summaryTable(t, summary) {
  const html = statsTable(t, "summary-table", seatsByName(summary));
  return html.replace(/<span class="player-name" data-seat="(\d+)">/g, (m, seat) => {
    const c = state?.players?.find((p) => p.seat === Number(seat))?.color;
    return c ? `<span class="player-name" data-seat="${seat}" style="color:${esc(c)}">` : m;
  });
}

function renderFinished() {
  const s = state.summary;
  drawCenter(`<section class="main finished">
      <div class="summary"><div class="eyebrow">${esc(state.game?.name ?? "Game")} · finished</div>
      <div class="big">${esc(s?.text ?? "Game over")}</div>
      ${s?.table ? `<div class="summary-scroll">${summaryTable(s.table, s)}</div>` : ""}
      <div class="toolbar">${viewOnly() ? "" : `<button class="primary" data-again>Play again</button>`}${hasStatistics(s) ? `<button data-stats>Awards &amp; Results</button>` : ""}${viewOnly() ? "" : `<button data-close>Back to lobby</button>`}</div></div>
    </section>${joinPanel()}`);
  findScrollers(); // the results table (D-306)
}

// ---------- pause screen ----------
function renderPause() {
  const p = state.phase === "paused" ? state.pause : null;
  pauseLayer.hidden = !p;
  if (!p) return putHtml(pauseLayer, "");
  // A card near the seat for each reason; the game stays visible (a lost service pauses nothing, D-431).
  if (p.reason === "ai") return renderAiWait(p);
  if (p.reason === "exchange") return renderExchangeHold(p);
  if (p.reason === "player") return renderPlayerWait(p);
}

/**
 * Where a waiting card goes: from the seat a little toward the middle, so it covers the seat's corner of the game, not
 * the table's edge. `several` (D-588): cards at more than one seat stay straight before their seats, clear of each other.
 */
function nearSeat(seat, several = false) {
  const at = seatPositions(state.seatEdges)[seat] ?? { x: W / 2, y: H / 2 };
  if (several) return { x: Math.min(W - 216, Math.max(216, at.x)), y: at.y + (H / 2 - at.y) * 0.42 };
  return { x: at.x + (W / 2 - at.x) * 0.22, y: at.y + (H / 2 - at.y) * 0.42 };
}

/** A player's name on a card at their seat: the dot and the name in the player's colour (D-272). */
const whoLine = (color, name) =>
  `<span class="dot" style="background:${color ?? "var(--brass)"}"></span><span style="color:${color ?? "inherit"}">${esc(name)}</span>`;
/** The opening tag of a card near a seat, turned with the board (the AI-wait, player-wait and away cards). */
const seatCardOpen = (cls, attrs, seat, several = false) => {
  const { x, y } = nearSeat(seat, several);
  return `<div class="ai-wait-card${cls ? ` ${cls}` : ""}" ${attrs} style="left:${x}px;top:${y}px;transform:translate(-50%,-50%) rotate(${ROT[gameEdge()]}deg)">`;
};

/**
 * An AI player is out of time (D-112): the game is paused and the board stays visible. A card near the AI's seat, facing
 * the players, offers "Play now" (the game's quick move for it); otherwise the game goes on when the AI answers. Remote
 * boards show the button only when they have board control.
 */
function renderAiWait(p) {
  const who = state.players.find((x) => x.id === p.ai?.playerId);
  const control = !viewOnly();
  putHtml(pauseLayer, `${seatCardOpen("", `data-ai-wait="${esc(p.ai?.playerId ?? "")}"`, p.ai?.seat)}
    <div class="who">${whoLine(who?.color, p.ai?.name ?? "AI player")}</div>
    <div class="what"><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span> is still thinking</div>
    <p>The game is paused. ${control ? "Wait for it, or let it move now." : "It goes on as soon as the AI moves."}</p>
    ${control ? `<div class="row"><button class="primary" data-pause="play-now">Play now</button>${REMOTE ? "" : `<button class="danger" data-pause="end">End game</button>`}</div>` : ""}
  </div>`);
}

/**
 * The game can't go on without a player whose phone is away (D-119): paused, their seat held, the game visible. A card
 * near their seat says the game's reason; it goes on by itself when they are back, or the table ends the game.
 */
function renderPlayerWait(p) {
  const list = p.players ?? [];
  const first = list[0];
  const control = !viewOnly();
  const names = (of) => of.map((w) => w.name).join(", ");
  const who = list.map((w) => whoLine(state.players.find((x) => x.id === w.playerId)?.color, w.name)).join(" · ");
  const reasons = [...new Set(list.map((w) => w.text).filter(Boolean))];
  putHtml(pauseLayer, `${seatCardOpen("player-wait", `data-player-wait="${esc(list.map((w) => w.playerId).join(" "))}"`, first?.seat)}
    <div class="who">${who || "A player"}</div>
    <div class="what">${list.every((w) => w.left) ? "left the game" : `<span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span> ${list.some((w) => w.left) ? `${esc(names(list.filter((w) => w.left)))} left the game, connection lost for ${esc(names(list.filter((w) => !w.left)))}` : "connection lost"}`}</div>
    ${reasons.map((r) => `<p>${esc(r)}</p>`).join("")}
    <p>${list.every((w) => w.left) ? "The game is paused. They come back by scanning the join code with their name; or exchange them for another player, or end the game." : `The game is paused and goes on as soon as ${list.length > 1 ? "they are" : `${esc(first?.name ?? "they")} is`} back, or when they are exchanged.`}</p>
    ${control ? `<div class="row">${exchangeButtons(list)}<button class="danger" data-pause="end">End game</button></div>` : ""}
  </div>`);
}

/**
 * A board has its exchange window open (D-352): the game holds, its board visible. A card near the seat being exchanged
 * says so; the game goes on when that window is closed.
 */
function renderExchangeHold(p) {
  const x = p.exchange;
  const who = state.players.find((q) => q.seat === x?.seat);
  putHtml(pauseLayer, `${seatCardOpen("exchange-hold", `data-exchange-hold="${esc(String(x?.seat ?? ""))}"`, x?.seat)}
    <div class="who">${whoLine(who?.color, x?.name ?? who?.name ?? "A player")}</div>
    <div class="what"><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span> is being exchanged</div>
    <p>The game holds while the exchange window is open, and goes on when it is closed.</p>
  </div>`);
}

/** "Exchange …" for away players (D-144, D-159): opens the exchange dialog (an AI, someone at the table, a remote player). */
function exchangeButtons(list) {
  if (viewOnly()) return "";
  return list.map((w) => `<button data-exchange-away="${esc(w.playerId)}">Exchange ${esc(w.name)}…</button>`).join("");
}

const inRunningGame = () => state.phase === "active" || state.phase === "paused";
/** A running game nobody new comes into but through an exchange: it has no seat to take (D-562). */
const closedToNewcomers = () => inRunningGame() && !state.openSeats?.length;
/** Who may be exchanged here (D-159): a seated player of the running game; a remote board only with board control. */
const canExchange = (p) => inRunningGame() && p.seat !== null && (!REMOTE || !!state.remote?.boardControl);
/** This board connection's id from the table's welcome (D-357): the table's own board names it when it holds the game. */
let boardConn = "";
/** The open exchange windows' close functions: a board replaced or shown elsewhere closes them (D-357). */
const exchangeClosers = new Set();

/**
 * Exchange a seat's player during a game (D-159). The seat keeps its cards and score; another player plays it from now
 * on: an AI player at once, or a person who joins with a QR code (at the table) or an invite (remote). The window stays
 * open until the new player has taken the seat, or it is cancelled. For an AI player: how it plays, instead.
 */
function openExchange(playerId) {
  if (exchangeClosers.size) return; // a second tap: the window is open
  const first = state.players.find((x) => x.id === playerId);
  if (!first || first.seat === null) return;
  const seat = first.seat;
  const o = document.createElement("div");
  o.className = "overlay exchange";
  const qr = windowLocalQr(o, () => draw(), { exchange: true });
  let waiting = false; // an exchange for a person is open
  let error = "";
  // While this window is open the game holds (D-352): the table holds it for this window's id, renewed every 15 s (the
  // table lets go after a minute without, or when this board goes), and lets go when the window closes.
  const holdId = `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  // One after another, so a window closed at once can't have its "closed" overtaken by its "open".
  let holding = Promise.resolve();
  // The connection's id is read at each call: after a reconnect the renewal holds for the new connection (D-357).
  const hold = (open) => (holding = holding.then(() => api("POST", "/exchange/hold", { id: holdId, seat, open, ...(REMOTE ? {} : { board: boardConn }) }, { quiet: [400, 403, 404, 409] }).catch(() => {})));
  hold(true);
  const renew = setInterval(() => hold(true), 15_000);
  // A reload or a closed tab: let go at once (a board that just goes is let go when its connection drops).
  const unload = () => {
    try {
      fetch("/api/v1/exchange/hold", { method: "POST", keepalive: true, headers: { ...(KEY ? { "x-table-key": KEY } : {}), "content-type": "application/json" }, body: JSON.stringify({ id: holdId, open: false, ...(REMOTE ? {} : { board: boardConn }) }) });
    } catch {}
  };
  window.addEventListener("pagehide", unload);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    exchangeClosers.delete(close);
    clearInterval(renew);
    window.removeEventListener("pagehide", unload);
    hold(false);
    unsub();
    o.remove();
  };
  exchangeClosers.add(close);
  const draw = () => {
    // A remote board that can no longer act (its player exchanged or gone, board control off) closes it too (D-357).
    if (!state || !inRunningGame() || (REMOTE && !state.remote?.boardControl)) return close();
    const now = state.players.find((q) => q.seat === seat);
    const x = state.exchange && state.exchange.seat === seat ? state.exchange : null;
    if (waiting && !x) {
      // Taken (someone else is in the seat now) or cancelled elsewhere.
      if (now && now.id !== playerId) {
        toast(`${now.name} took over ${first.name}'s seat`);
        return close();
      }
      waiting = false;
    }
    if (x) waiting = true;
    const g = chosenGame();
    const cur = now ?? first;
    const dot = `<span class="pdot" style="background:${esc(cur.color ?? "")}"></span>`;
    const head = `<h2>${dot}Exchange ${esc(cur.name)}</h2>`;
    if (!waiting) {
      const online = state.cloud?.status === "online";
      // A new remote player needs a remote place (D-171); a remote player's own may free up (the table decides).
      const room = !remotePlaces().full || cur.location === "remote";
      const choices = [
        REMOTE || state.developer?.boardDeck ? "" : `<button class="choice" data-ex="local"><b>Someone at the table</b><span>A QR code to scan with their phone</span></button>`,
        `<button class="choice" data-ex="remote" ${online && room ? "" : "disabled"}><b>A remote player</b><span>${!online ? "Needs the connection to the Game Table service" : room ? "An invite link to send" : "All remote places are taken (players and watchers)"}</span></button>`,
        ...(state.watchers ?? []).map((w) => `<button class="choice" data-ex="watcher" data-watcher="${esc(w.id)}"><b>${esc(w.name)}, watching</b><span>Takes the seat from their own window</span></button>`),
        g?.ai && cur.kind !== "ai"
          ? `<button class="choice" data-ex="ai"><b>An AI player</b><span>${g.aiOptions?.length ? `Choose how it plays (${esc(g.aiOptions.map((f) => (f.label ?? f.key).toLowerCase()).join(", "))}); it takes over at once` : "Takes over at once"}${state.developer?.protectedPlayer === cur.id && !REMOTE ? `. ${esc(cur.name)} is the last player at the table, so this also switches on the developer setting “Games without a player at the table”` : ""}</span></button>`
          : "",
        cur.kind === "ai" && (g?.aiOptions?.length ?? 0) ? `<button class="choice" data-ex="ai-options"><b>How ${esc(cur.name)} plays</b><span>${esc(aiPlays(cur)?.full ?? "Change this AI player's settings")}</span></button>` : "",
        // Only where the game allows it, and only an AI player (D-586): people leave on their phone.
        state.removable?.includes(cur.id) ? `<button class="choice" data-ex="remove"><b>Remove ${esc(cur.name)}</b><span>Leaves the game; the seat is free from now on</span></button>` : "",
      ].join("");
      setPanel(o, `<div class="panel exchange-panel">${head}
        <p class="muted">The seat keeps its cards and score; from now on another player plays it.${cur.kind === "human" && cur.connected ? ` ${esc(cur.name)}'s phone is connected: ${esc(cur.name)} loses the seat.` : ""}</p>
        <p class="muted exchange-held">The game holds while this window is open.</p>
        <div class="choices">${choices}</div>
        ${error ? `<p class="exchange-error">${esc(error)}</p>` : ""}
        <div class="actions settings-actions"><button class="primary" data-close-overlay>Cancel</button></div></div>`);
    } else {
      const local = x.kind === "local";
      if (x.watcher)
        return setPanel(o, `<div class="panel exchange-panel">${head}
        <p class="muted">${esc(x.watcher.name)}'s window opens a deck; ${esc(x.watcher.name)} takes over ${esc(cur.name)}'s seat from there.</p>
        <p class="exchange-wait"><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span> Waiting for ${esc(x.watcher.name)}…</p>
        <div class="actions settings-actions"><button data-ex-cancel>Cancel</button></div></div>`);
      setPanel(o, `<div class="panel exchange-panel">${head}
        ${local ? `<div class="join-big">${qr.panel(x.url)}<img src="/qr.svg?exchange=1&s=${x.since}" alt="QR code to take over this seat">${qr.link(x.url)}</div>
          <p class="muted">Scan this with the new player's phone. They type their name and take over ${esc(cur.name)}'s seat.</p>`
          : `${x.url ? `<div class="join-big"><img src="/qr.svg?exchange=1&s=${x.since}" alt="QR code of the invite">${linkLine(x.url)}</div>` : ""}
          <p class="muted">Send this invite to the remote player, or let them scan the code. When they open it, they take over ${esc(cur.name)}'s seat.</p>`}
        <p class="exchange-wait"><span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span> Waiting for the new player to join…</p>
        <p class="muted exchange-held">The game holds while this window is open. Close it to play on: the seat still waits for the new player.</p>
        <div class="actions settings-actions"><button data-ex-cancel>Cancel the exchange</button><button class="primary" data-close-overlay>Close</button></div></div>`);
    }
  };
  const unsub = onState(draw);
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === o && !waiting) return close();
    if (!b) return;
    if (b.dataset.closeOverlay !== undefined) return close();
    if (b.dataset.exCancel !== undefined) {
      await api("DELETE", "/exchange").catch(() => {});
      return close();
    }
    const kind = b.dataset.ex;
    if (!kind) return;
    const cur = state.players.find((q) => q.seat === seat) ?? first;
    const g = chosenGame();
    const aiFields = g?.aiOptions ?? [];
    if (kind === "remove") {
      const gone = await api("DELETE", `/players/${cur.id}`).then(() => true, (err) => ((error = err?.message ?? "That did not work"), false));
      if (!gone) return void draw();
      toast(`${cur.name} left the game`);
      return close();
    }
    // An AI player's seat: the same choices, preset to how it plays now (D-352); it plays so from its next move.
    if (kind === "ai-options") {
      const opts = await formDialog(`${cur.name} · ${g?.name ?? ""}`, "How this AI player plays from its next move on.", aiFields, { ...newAiOptions(g, cur.id), ...(cur.aiOptions ?? {}) }, { okLabel: "Save", note: g?.aiNotice });
      if (!opts || closed) return;
      const r = await api("POST", "/exchange", { seat, kind: "ai", aiOptions: opts }).catch((err) => ((error = err?.message ?? "That did not work"), null));
      if (r) return close();
      return void draw();
    }
    // The last player at the table (D-223): without one, the next game starts only with the developer setting "Games
    // without a player at the table", so the board says so, and switches it on with the exchange.
    const last = kind !== "local" && state.developer?.protectedPlayer === cur.id;
    if (last) {
      const what = kind === "ai" ? "an AI player" : kind === "watcher" ? "a watcher" : "a remote player";
      const then = REMOTE
        ? "Without a player at the table, the next game can start only once the table's board allows games without one (the tools button › Advanced › Developer settings)."
        : "Without a player at the table, the next game needs the developer setting “Games without a player at the table”, so it is switched on now (Developer settings).";
      if (!(kind === "ai" && aiFields.length) && !(await confirmDialog(`Exchange ${cur.name}, the last player at the table, for ${what}?`, `${kind === "ai" ? `An AI player takes over ${cur.name}'s seat for the rest of this game. ` : ""}${then}`, "Exchange"))) return;
    } else if (kind === "ai" && !aiFields.length && !(await confirmDialog(`Exchange ${cur.name} for an AI player?`, `An AI player takes over ${cur.name}'s seat for the rest of this game.`, "Exchange"))) return;
    // A game with AI options (D-352): the confirmation is where the incoming AI player's character or level is chosen,
    // preset as for a new AI player.
    let aiOptions;
    if (kind === "ai" && aiFields.length) {
      const lastNote = last ? ` ${REMOTE ? "Without a player at the table, the next game can start only once the table's board allows games without one." : "Without a player at the table, the next game needs the developer setting “Games without a player at the table”, so it is switched on now."}` : "";
      aiOptions = await formDialog(`Exchange ${cur.name} for an AI player`, `An AI player takes over ${cur.name}'s seat for the rest of this game. How it plays:${lastNote}`, aiFields, newAiOptions(g, cur.id), { okLabel: "Exchange", note: g?.aiNotice });
      if (!aiOptions || closed) return;
    }
    error = "";
    const r = await api("POST", "/exchange", { seat, kind, ...(aiOptions ? { aiOptions } : {}), ...(kind === "watcher" ? { watcher: b.dataset.watcher } : {}), ...(last && !REMOTE ? { allowNoLocalPlayer: true } : {}) }).catch((err) => ((error = err?.message ?? "That did not work"), null));
    if (r && kind === "ai") {
      toast(`An AI player took over ${cur.name}'s seat`);
      return close();
    }
    if (r) waiting = true;
    draw();
  });
  draw();
  overlayRoot.appendChild(o);
}

/**
 * A free seat of a running game that takes players as it goes on (D-562): somebody at the table scans the join code, a
 * remote player gets an invite, a watcher takes it from their window, or an AI player sits down. The game goes on meanwhile.
 */
let freeSeatOpen = null;
function openFreeSeat(seat) {
  if (freeSeatOpen || !state?.openSeats?.includes(seat)) return;
  const o = document.createElement("div");
  o.className = "overlay exchange free-seat";
  const qr = windowLocalQr(o, () => draw());
  let scan = false, error = "";
  const here = new Set(state.players.map((p) => p.id));
  const close = () => {
    if (freeSeatOpen !== close) return;
    freeSeatOpen = null;
    if (!REMOTE) api("POST", "/open-seat", { seat: null }, { quiet: [409] }).catch(() => {});
    unsub();
    o.remove();
  };
  const draw = () => {
    if (!state || !inRunningGame() || (REMOTE && !state.remote?.boardControl)) return close();
    const came = state.players.find((p) => p.seat === seat);
    if (came) {
      if (!here.has(came.id)) toast(`${came.name} joins the game`);
      return close();
    }
    if (!state.openSeats?.includes(seat)) return close();
    const g = chosenGame(), online = state.cloud?.status === "online", full = remotePlaces().full;
    if (scan)
      return setPanel(o, `<div class="panel exchange-panel"><h2>Join the game</h2>
        <div class="join-big">${qr.panel(state.joinUrl)}<img src="/qr.svg?u=${qrKey()}" alt="QR code to join this table">${joinNote()}<div>${qr.link(state.joinUrl)}<div class="code" style="text-align:center;margin-top:6px">${esc(state.joinUrl.split("/").pop())}</div></div></div>
        <p class="muted">Scan this with the new player's phone. They type their name and play from this seat.</p>
        <div class="actions settings-actions"><button data-back>Back</button><button class="primary" data-close-overlay>Close</button></div></div>`);
    const choice = (id, title, text, off = false) => `<button class="choice" data-in="${id}" ${off ? "disabled" : ""}><b>${title}</b><span>${text}</span></button>`;
    setPanel(o, `<div class="panel exchange-panel"><h2>A free seat</h2>
      <p class="muted">Who comes in plays along from now on. The game goes on meanwhile.</p>
      <div class="choices">${[
        REMOTE || state.developer?.boardDeck ? "" : choice("local", "Someone at the table", "A QR code to scan with their phone"),
        REMOTE || noInvites() ? "" : choice("remote", "A remote player", !online ? "Needs the connection to the Game Table service" : full ? "All remote places are taken (players and watchers)" : "An invite link to send", !online || full),
        ...(REMOTE ? [] : (state.watchers ?? []).map((w) => choice(`watcher:${esc(w.id)}`, `${esc(w.name)}, watching`, "Takes the seat from their own window"))),
        g?.ai && !REMOTE ? choice("ai", "An AI player", g.aiOptions?.length ? `Choose how it plays (${esc(g.aiOptions.map((f) => (f.label ?? f.key).toLowerCase()).join(", "))})` : "Sits down at once") : "",
      ].join("")}</div>
      ${error ? `<p class="exchange-error">${esc(error)}</p>` : ""}
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Cancel</button></div></div>`);
  };
  const unsub = onState(draw);
  freeSeatOpen = close;
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if ((e.target === o && !scan) || b?.dataset.closeOverlay !== undefined) return close();
    if (b?.dataset.back !== undefined) return (scan = false), draw();
    const what = b?.dataset.in;
    if (!what) return;
    const ask = (path, body) => api("POST", path, body).catch((err) => ((error = err?.message ?? "That did not work"), null));
    error = "";
    if (what === "local") { if (await ask("/open-seat", { seat })) scan = true; return draw(); }
    if (what === "remote") { if (!(await ask("/open-seat", { seat }))) return draw(); close(); await api("POST", "/open-seat", { seat }, { quiet: [409] }).catch(() => {}); return openInvite(); }
    if (what.startsWith("watcher:")) { if (await ask("/open-seat", { seat })) await ask(`/watchers/${what.slice(8)}/play`, {}); return draw(); }
    const g = chosenGame(), fields = g?.aiOptions ?? [];
    let aiOptions;
    if (fields.length) {
      aiOptions = await formDialog("An AI player sits down", "How it plays:", fields, newAiOptions(g), { okLabel: "Sit down", note: g?.aiNotice });
      if (!aiOptions || freeSeatOpen !== close) return;
    }
    await ask("/ai", { seat, ...(aiOptions ? { aiOptions } : {}) });
    draw();
  });
  draw();
  overlayRoot.appendChild(o);
}

/**
 * Players away during a game whose seat waits for them (D-144): a card at each of their seats says whether they left the
 * game or only lost the connection (D-588), and offers to exchange them (D-159). The game is not paused; it waits by itself when it is their move.
 */
function renderAway() {
  const list = state.phase === "active" && !viewOnly() ? (state.away ?? []) : [];
  awayLayer.hidden = !list.length;
  const html = list
    .map((w) => {
      const who = state.players.find((x) => x.id === w.playerId);
      return `${seatCardOpen(`away-card${list.length > 1 ? " several" : ""}`, `data-away="${esc(w.playerId)}"`, w.seat, list.length > 1)}
    <div class="who">${whoLine(who?.color, w.name)}</div>
    <div class="what">${w.left ? "left the game" : "connection lost"}</div>
    <p>${w.left ? "The seat waits: they can come back with the join code and their name. Or exchange them for another player." : "The phone is locked, closed or out of range. The seat waits for it. Or exchange them for another player."}</p>
    ${exchangeButtons([w]) ? `<div class="row">${exchangeButtons([w])}</div>` : ""}
  </div>`;
    })
    .join("");
  putHtml(awayLayer, html);
}

for (const layer of [pauseLayer, awayLayer])
  layer.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-exchange-away]");
    if (b) openExchange(b.dataset.exchangeAway);
  });

pauseLayer.addEventListener("click", async (e) => {
  const a = e.target.closest("button[data-pause]")?.dataset.pause;
  if (a === "play-now") act("POST", "/game/play-now");
  if (a === "end" && (await confirmDialog("End this game?", "The game stops for everyone and the result is recorded as ended.", "End game"))) act("POST", "/game/end");
});

// ---------- game surface: the game's own board.js ----------
// A game package may ship board.js exporting mount(root, ctx) -> { update(view, events, info), destroy() }.
let game = null; // { key, inst, loading }

/**
 * Seats the board may move for by touch (D-102): on the table's board every human sitting at the table; on a remote
 * board only its own player. A game uses it to decide which tokens answer a tap; the table checks again.
 */
function controlSeats() {
  if (!state) return [];
  if (REMOTE) {
    const seat = remoteSeat();
    return seat === null ? [] : [seat];
  }
  return state.players.filter((p) => p.kind === "human" && p.location === "local" && p.seat !== null).map((p) => p.seat);
}

/**
 * Send an intent for the player in `seat`, made by touching the board. Resolves { ok, reason }; a rejection toasts,
 * unless `quiet`: then the game says why, where it belongs (Casino: in the player's name field, D-565).
 */
function boardAct(seat, name, payload, { quiet = false } = {}) {
  const p = state?.players.find((x) => x.seat === seat);
  if (!p) return Promise.resolve({ ok: false, reason: "nobody sits there" });
  return wsSend("game", "intent", { playerId: p.id, name, payload }).then((r) => {
    if (!r.ok && r.reason && !quiet) toast(r.reason);
    return r;
  });
}

/**
 * Fire one of the game's skippable timers now (D-136), e.g. Hold'em's "Next hand". Resolves { ok, reason }. A timer that
 * fired meanwhile (a second tap, the wait ran out) answers 409 and is not worth a toast.
 */
async function skipTimer(id) {
  return api("POST", "/game/skip-timer", { id }, { quiet: [409] }).then(
    () => ({ ok: true }),
    (e) => {
      if (e instanceof TypeError) toast("Could not skip"); // the table did not answer (api() toasts refusals)
      return { ok: false, reason: e.message || undefined };
    },
  );
}

function gameInfo() {
  return {
    controlSeats: controlSeats(),
    // Whether this board may use the game's table controls (Next hand, D-136): always on the table's board, on a
    // remote board only while the table gives remote players board control.
    boardControl: !REMOTE || !!state.remote?.boardControl,
    // A remote player's or watcher's own board, not the table's (D-487).
    remote: REMOTE,
    players: state.players,
    seatColors: state.seatColors ?? {}, // always empty since D-159 (no seat loses its player); kept for the game UI contract
    seatEdges: state.seatEdges,
    seatPositions: seatPositions(state.seatEdges),
    frontEdge: gameEdge(),
    rotation: ROT[gameEdge()],
    settings: state.game?.settings ?? {},
    prefs: state.game?.prefs ?? {},
    sound: state.display?.sound !== false, // sound effects on (D-092)
    timers: gameMsg?.timers ?? {},
    now: gameMsg?.now ?? Date.now(),
    receivedAt: gameMsg?.receivedAt ?? Date.now(),
    over: gameMsg?.over ?? false,
    // AI players thinking for more than a moment (D-112): { playerId, seat, since, deadline } in host time.
    aiThinking: state.aiThinking ?? [],
    // Free seats of a game that takes players as it goes on (D-562), if this board may offer them: ctx.invite(seat).
    openSeats: !REMOTE || state.remote?.boardControl ? (state.openSeats ?? []) : [],
  };
}

const ran = new Map(); // game → the version whose files this page has
async function showGame() {
  const key = `${state.game.id}@${state.game.version}`;
  // Another version of a game this page has shown (D-490, as on the phones, D-470): files the two share stay in the
  // page, and old and new would mix. The page starts anew and shows the game.
  if ((ran.get(state.game.id) ?? state.game.version) !== state.game.version && !REMOTE) {
    noteFullscreenForNextPage();
    return void location.reload();
  }
  ran.set(state.game.id, state.game.version);
  if (!game || game.key !== key) {
    closeGame();
    game = { key, inst: null, loading: true };
    const mine = game;
    let mod;
    try {
      mod = await import(`/games/${state.game.id}/board.js?v=${encodeURIComponent(state.game.version)}`);
    } catch {
      mod = { mount: genericBoard };
    }
    if (game !== mine) return; // a newer game replaced this one while loading
    mine.loading = false;
    // What the game keeps on the table between games (D-302), if its manifest says `storage`.
    mine.store = state.game.storage ? gameStore((type, payload) => wsSend("store", type, payload), state.game.id) : null;
    mine.inst = mod.mount(gameLayer, { gameId: state.game.id, assetUrl: (p) => `/games/${state.game.id}/assets/${p}`, act: boardAct, skipTimer, invite: openFreeSeat, store: mine.store?.store });
  }
  if (game.inst && gameMsg) {
    game.inst.update(gameMsg.view, [], gameInfo());
    reportIdle(gameMsg.seq);
  }
}

function closeGame() {
  if (!game) return;
  try {
    game.inst?.destroy?.();
  } catch {}
  game = null;
  gameMsg = null;
  gameLayer.innerHTML = "";
}

/** Fallback for games without their own board UI: show the public view as JSON. */
function genericBoard(root) {
  const pre = document.createElement("pre");
  pre.className = "raw";
  pre.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);max-width:1200px";
  root.appendChild(pre);
  return { update: (view) => (pre.textContent = JSON.stringify(view, null, 2)) };
}

// ---------- events ----------
const REMOVE_PHONE = "Their phone is disconnected and must scan the QR code again to rejoin.";
const whyRemoved = (p) => (p.kind === "ai" ? "The AI player leaves its seat." : p.connected ? REMOVE_PHONE : "Their phone is offline; the seat is freed now instead of after the waiting time.");
/** Remove a player from the lobby once the board asked (`why`: what it means for them); not the last one at the table. */
async function removePlayer(p, why) {
  if (cannotRemove(p) || !(await confirmDialog(`Remove ${p.name}?`, why, "Remove"))) return;
  if (selectedPlayer === p.id) selectedPlayer = null;
  act("DELETE", `/players/${p.id}`);
}

const onLobbyButton = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.game) chooseGame(d.game);
  else if (d.room) makeRoom(d.room);
  else if (d.layout) act("POST", "/layout", { seats: Number(d.layout) });
  else if ("addAi" in d) act("POST", "/ai", {});
  else if (d.remove) {
    const p = state.players.find((x) => x.id === d.remove);
    if (p) removePlayer(p, whyRemoved(p));
  } else if ("start" in d) act("POST", "/game/start");
  else if ("close" in d) act("POST", "/game/close");
  else if ("stats" in d) showStatistics();
  else if ("again" in d) act("POST", "/game/select", { gameId: state.game.id, settings: state.game.settings });
  else if ("invite" in d) openInvite(d.invite === "watch");
  else if (d.joinAsk) {
    // Answer the request shown (D-379); a refusal (the name was taken meanwhile, the seats filled) shows as a toast.
    const id = b.closest("[data-request]")?.dataset.request;
    if (id) api("POST", `/join-requests/${id}`, { allow: d.joinAsk === "yes" }, { quiet: [404] }).catch(() => {});
  }
  else if ("computerPage" in d && computerPageHere()) location.href = state.computerPage.url;
  else if ("newCode" in d && (await confirmDialog("New join code?", "The current QR code stops working. Players already at the table stay in.", "New code"))) act("POST", "/join/new");
};
center.addEventListener("click", onLobbyButton);
seatMenu.addEventListener("click", onLobbyButton);

lobbyBtn.addEventListener("click", openLobbyOverlay);

/**
 * The terms of service in a window on the board (D-108), over whatever is open, facing the lobby's edge; closed by ✕,
 * Close, the backdrop or Escape. Not a new tab: a remote board lives in a frame, and a tab's "Back" went nowhere.
 */
async function openTerms() {
  const o = document.createElement("div");
  o.className = "overlay terms";
  o.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="Terms of service">
    <div class="terms-head"><h2>Terms of service</h2><button class="terms-close" data-close-terms aria-label="Close">✕</button></div>
    <div class="md"><p class="muted">Loading…</p></div>
    <div class="actions" style="display:flex;justify-content:flex-end;margin-top:20px"><button class="primary" data-close-terms>Close</button></div></div>`;
  faceFront(o.querySelector(".panel"));
  overlayRoot.appendChild(o);
  // Escape is the board-wide handler's: a click on this overlay.
  o.addEventListener("click", (e) => {
    if (e.target === o || e.target.closest("[data-close-terms]")) o.remove();
  });
  try {
    const r = await fetch("/shared/terms.md");
    if (!r.ok) throw new Error(String(r.status));
    const { html } = renderRules(await r.text(), "/shared/");
    o.querySelector(".md").innerHTML = html;
  } catch {
    o.querySelector(".md").innerHTML = `<p class="muted">The terms could not be loaded. Try again in a moment.</p>`;
  }
}

function openLobbyOverlay() {
  const o = document.createElement("div");
  o.className = "overlay";
  const draw = () => {
    // The way it faces first (D-457): whoever can't read the window turns it before anything else.
    setPanel(o, `<div class="panel"><h2>Lobby</h2>
      ${REMOTE ? "" : `<div class="group"><div class="eyebrow">View</div><div class="row"><span>Lobby and menus face</span>
        <span class="seg">${EDGE_ORDER.map((e) => `<button data-face="${e}" class="${state.frontEdge === e ? "on" : ""}">${e[0].toUpperCase() + e.slice(1)}</button>`).join("")}</span></div></div>`}
      <div class="group player-colors"><div class="eyebrow">Players</div>${state.players
        .map((p) => `<div class="row"><span>${p.seat === null || !p.color ? "" : `<span class="pdot" aria-hidden="true" style="background:${esc(p.color)}"></span>`}${esc(p.name)} <span class="faint">· ${p.seat === null ? "no seat" : `${esc(seatName(state.seatEdges, p.seat))} seat`}${p.connected ? "" : " · reconnecting"}</span></span>
          ${canExchange(p) ? `<button data-exchange="${p.id}">Exchange…</button>` : REMOTE ? "" : `<button class="danger" data-remove="${p.id}">Remove</button>`}</div>`)
        .join("") || `<div class="faint">Nobody yet</div>`}</div>
      <div class="group">${REMOTE ? "" : `<div class="row"><span>Remote players${state.remote?.players ? ` · ${state.remote.players} joined` : ""}${state.watchers?.length ? ` · ${state.watchers.length} watching` : ""}</span>${inviteButton("Invite…")}</div>`}
        <div class="row"><span>Terms of service</span><button data-terms>Open</button></div></div>
      <div class="actions" style="display:flex;justify-content:space-between;margin-top:20px">
        ${viewOnly() ? "<span></span>" : `<button class="danger" data-end>End game</button>`}<button class="primary" data-close-overlay>Back to game</button></div></div>`);
  };
  draw();
  // The game ended meanwhile (its last move, End game elsewhere): the overlay goes, its buttons no longer apply.
  const unsub = onState(() => (inRunningGame() ? draw() : (unsub(), o.remove())));
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return (unsub(), o.remove());
    if (!b) return;
    if (b.dataset.face) act("POST", "/face", { edge: b.dataset.face });
    if (b.dataset.invite !== undefined) openInvite(b.dataset.invite === "watch");
    if (b.dataset.terms !== undefined) openTerms();
    if (b.dataset.exchange) return void openExchange(b.dataset.exchange); // a running game keeps its players (D-159)
    if (b.dataset.remove) {
      const p = state.players.find((x) => x.id === b.dataset.remove);
      if (cannotRemove(p)) return;
      if (await confirmDialog(`Remove ${p?.name}?`, "They are not playing in this game, which goes on as it is.", "Remove")) act("DELETE", `/players/${b.dataset.remove}`);
    }
    if (b.dataset.end !== undefined && (await confirmDialog("End this game?", "The game stops for everyone and the result is recorded as ended.", "End game"))) {
      await act("POST", "/game/end");
      unsub();
      o.remove();
    }
  });
  overlayRoot.appendChild(o);
}

// ---------- the join code, from the settings (D-130) ----------
/**
 * The QR code, address and code for phones, whenever the lobby's QR panel is not on the screen (during a game): a
 * phone that lost its seat or its session rejoins with it. Follows a new code and the free seats (D-129).
 */
function openJoinCode() {
  const o = document.createElement("div");
  o.className = "overlay join-code";
  const qr = windowLocalQr(o, () => draw());
  const draw = () => {
    if (!state) return;
    const code = state.joinUrl.split("/").pop();
    if (offNetwork()) return setPanel(o, `<div class="panel"><h2>Join the table</h2><div class="join-big no-network">${noNetworkNote()}</div>
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
    setPanel(o, `<div class="panel"><h2>Join the table</h2>
      <div class="join-big">${qr.panel(state.joinUrl)}
        <img src="/qr.svg?u=${qrKey()}" alt="QR code to join this table" class="${state.noSeat ? "dimmed" : ""}">
        ${joinNote()}
        <div>${qr.link(state.joinUrl)}<div class="code" style="text-align:center;margin-top:6px">${esc(code)}</div></div>
        ${state.noSeat ? `<div class="full-note">${esc(state.noSeat)}</div>` : `<div class="faint" style="font-size:.75em;text-align:center">Scan with the phone's camera to join, or to rejoin after the phone lost its seat.</div>`}
        <div class="offline-note">Connecting to the table… The code shows again once it answers.</div>
      </div>
      <div class="actions settings-actions"><button data-new-code-here>New code</button><button class="primary" data-close-overlay>Done</button></div></div>`);
  };
  draw();
  const unsub = onState(draw);
  const close = () => (unsub(), o.remove());
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return close();
    if (b?.dataset.computerPage !== undefined && computerPageHere()) return void (location.href = state.computerPage.url);
    if (b?.dataset.newCodeHere !== undefined && (await confirmDialog("New join code?", "The current QR code stops working. Players already at the table stay in.", "New code"))) act("POST", "/join/new");
  });
  overlayRoot.appendChild(o);
}

/**
 * The board on another screen (D-190): a QR code and link with the table key. Opened on an iPad, a TV or another
 * computer on the same network, it remembers that browser and moves the board there; this window then offers to take
 * it back. Only on the table's own board (remote boards have no key).
 */
function openScreenLink() {
  const o = document.createElement("div");
  o.className = "overlay join-code";
  const link = `${new URL(state.joinUrl).origin}/board/screen?key=${encodeURIComponent(KEY)}`;
  setPanel(o, `<div class="panel"><h2>The board on another screen</h2>
    <div class="join-big">
      <img src="/qr.svg?screen" alt="QR code that opens the board on another screen">
      <div>${linkLine(link)}</div>
      <div class="faint" style="font-size:.75em;text-align:center;max-width:520px">Scan it with the iPad's camera, or open the link in its browser. The screen must be on this LAN. It shows the board from then on, also after a restart; this window offers to take the board back.<br><b>The link lets a screen run the table:</b> show it only on screens you own.</div>
    </div>
    <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
  const close = () => o.remove();
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) close();
  });
  overlayRoot.appendChild(o);
}

// ---------- Advanced (D-128) ----------
/**
 * The versions running on this table (D-182), at the bottom of Advanced, also on remote boards: the platform (its
 * release, "dev" outside a release build, and protocol) and every game the lobby offers, with games added from a
 * game repository marked.
 */
function versionsGroup(platform) {
  const list = [...games].sort((a, b) => a.name.localeCompare(b.name));
  // During a game, the game being played first, with where it runs from (D-272): a local checkout (scripts/local-table.sh,
  // D-251) with its folder, branch and commit, or a game repository the table got it from, or the platform itself.
  const now = state?.game && inRunningGame() ? state.game : null;
  let playing = "";
  if (now) {
    const g = games.find((x) => x.id === now.id);
    const co = (state.checkouts ?? []).find((c) => c.games.includes(now.id));
    const from = co
      ? `Local: ${esc(co.path ?? co.name)} <span class="faint">· ${esc(co.branch)} ${esc(co.commit)}${co.changed ? ", with changes not committed" : ""}</span>`
      : g?.extra ? (g.repo ? `from ${esc(g.repo)}${g.private ? " (private)" : ""}` : "from a game repository") : "built in";
    playing = `<span>This game</span><span class="v">${esc(g?.name ?? now.name ?? now.id)} ${esc(now.version ?? g?.version ?? "")} <span class="faint">· ${from}</span></span>`;
  }
  return `<div class="group versions"><div class="eyebrow">Versions</div>
    <div class="vlist">${playing}<span>Platform</span><span class="v">${platform ? `${esc(platform.version)} <span class="faint">· protocol ${esc(String(platform.protocol))}</span>` : `<span class="faint">…</span>`}</span>
      ${list.map((g) => `<span data-game="${esc(g.id)}">${esc(g.name)}${g.extra ? ` <span class="faint">(${esc(g.repo ?? "added")})</span>` : ""}</span><span class="v">${esc(g.version)}</span>`).join("")}</div></div>`;
}

/**
 * A page of the table's computer (D-414, TABLE_COMPUTER_PAGE), such as the USB stick's Wi-Fi page: only on the board
 * the computer itself shows (its address is on that computer), never on a remote board or another screen.
 */
function computerPageHere() {
  return !!state?.computerPage?.url && !REMOTE && !onScreen;
}

/**
 * Private games with a game key on this computer (D-417), from the starter's summary: the key's first characters and
 * expiry (never the key) and the games that came with it; without a key, where one comes from. Read-only: the key is
 * set with the starter's commands, or on the USB stick's computer page (its button, above this row). The table's own
 * board only (the state of a remote board has no privateGames).
 */
const PRIVATE_GAMES_GUIDE = "https://games.skylar.technology/docs/install/private-games";
function privateGamesRow() {
  const pg = state?.privateGames;
  if (!pg || REMOTE) return "";
  const games = pg.packages.flatMap((p) => p.games.map((g) => `${g.name} ${g.version}`.trim()));
  const where = ownGamesPage() ? "enter it here, or send it from a phone" : computerPageHere() ? `set it on this computer's page: <b>${esc(state.computerPage.label)}</b>` : `set it with the starter: <span class="mono">game-table download-games --game-key … --save-game-key</span>`;
  const text = pg.key
    ? `Game key <b>${esc(pg.key.prefix)}…</b>${pg.key.expiresAt ? `, downloads until ${esc(pg.key.expiresAt.slice(0, 10))}` : ""}${games.length ? ` · ${esc(games.join(", "))}` : " · no games downloaded with it yet"}`
    : games.length
      ? `No game key saved; installed with one before: ${esc(games.join(", "))}`
      : `No game key: private games need one (<a href="${PRIVATE_GAMES_GUIDE}" target="_blank" rel="noopener">how to get one</a>); ${where}`;
  // The page of an installed table is about these only (D-516), so its button stands here; the stick's has more on it.
  return `<div class="row" data-private-games><span>Private games <span class="faint">· ${text}</span></span>${ownGamesPage() ? gamesPageButton() : ""}</div>`;
}
/** Whether this computer's page is the installed packages' page for the game key (scripts/package/games-page.ts). */
const ownGamesPage = () => computerPageHere() && !!state.computerPage.games;
const gamesPageButton = () => `<button data-games-page>${state.privateGames?.key ? "Game key…" : "Enter a game key…"}</button>`;
const openGamesPage = () => (location.href = new URL("#games", state.computerPage.url).href);
/** Settings › Private games (D-516): the way to enter a game key on this computer, also from a phone. */
function privateGamesSetting() {
  if (!computerPageHere() || !state.privateGames) return "";
  const { key, packages } = state.privateGames;
  const n = packages.reduce((sum, p) => sum + p.games.length, 0);
  const text = key || n ? `${n} ${n === 1 ? "game" : "games"} on this computer${key?.expiresAt ? `; the key downloads new versions until ${esc(key.expiresAt.slice(0, 10))}` : ""}` : "With a game key; paste it here or send it from a phone";
  return `<div class="group"><div class="eyebrow">Private games</div><div class="row"><span>${text}</span>${gamesPageButton()}</div></div>`;
}

/**
 * Tools that are not part of playing: AI-only simulations, the game logs and the developer setting, behind the
 * hammer-and-wrench button beside the gear. A remote board with board control gets the game logs only.
 */
function openAdvanced() {
  const o = document.createElement("div");
  o.className = "overlay advanced";
  let platform = null;
  /** What the running game offers for looking inside it: the items of its `settings()` marked `developer`, switches and buttons (D-459). */
  let gameTools = [];
  const readGameTools = () => {
    try {
      const all = !REMOTE && state.game ? game?.inst?.settings?.({ info: gameInfo(), setPrefs: (prefs) => act("POST", "/game/prefs", { prefs }), confirm: confirmDialog, remember: (settings) => act("POST", "/game/settings/remember", { settings }) }) : null;
      gameTools = (all ?? []).filter((it) => it.developer && (it.type === "toggle" || it.type === "button"));
    } catch (err) {
      console.error("game settings failed", err);
      gameTools = [];
    }
  };
  const draw = () => {
    if (!state) return;
    readGameTools();
    const dev = !!state.developer?.allowNoLocalPlayer;
    setPanel(o, `<div class="panel"><h2>Advanced</h2>
      <p class="muted" style="font-size:.8em;margin-top:-6px">For testing and finding problems; not needed to play.</p>
      ${REMOTE ? "" : `<div class="group"><div class="eyebrow">Simulation</div>
        <div class="row"><span>Games of AI players only, without the board, for testing and AI training</span><button data-adv="sim">Simulation…</button></div></div>`}
      <div class="group"><div class="eyebrow">Game logs</div>
        <div class="row"><span>Finished games on this table, move by move</span><button data-adv="logs">Game logs…</button></div></div>
      ${REMOTE ? "" : `<div class="group"><div class="eyebrow">Game data</div>
        <div class="row"><span>What games keep on this table between games, such as favourites: export, import, delete</span><button data-adv="data">Game data…</button></div></div>`}
      ${REMOTE ? "" : `<div class="group developer"><div class="eyebrow">Developer settings</div>
        <div class="row"><span>Games without a player at the table</span><button data-adv="no-local" data-dev-no-local class="${dev ? "on" : ""}" role="switch" aria-checked="${dev}">${dev ? "On" : "Off"}</button></div>
        <div class="faint" style="font-size:.7em;margin-top:6px">For testing: games with remote and AI players only, or AI players only. Off again when the table restarts.</div>
        <div class="row" style="margin-top:10px"><span>Play from the board: one player's deck beside the board, no phone</span><button data-adv="board-deck" class="${state.developer?.boardDeck ? "on" : ""}" role="switch" aria-checked="${!!state.developer?.boardDeck}">${state.developer?.boardDeck ? "On" : "Off"}</button></div>
        <div class="faint" style="font-size:.7em;margin-top:6px">For developing games without a phone: the board shows one player's deck, like a remote player's page, and nobody else joins at the table (the QR code goes); remote and AI players as usual. Only while nobody is at the table with a phone. Off again when the table restarts; that player stays.</div>
        <div class="row" style="margin-top:10px"><span>What holds the game up right now: AI players, the board, the phones</span><button data-adv="live">Live status…</button></div>
        ${gameTools.map((it, k) => `<div class="row" style="margin-top:10px"><span>${esc(state.game.name)}: ${esc(it.label)}</span><button data-game-tool="${k}"${it.type === "toggle" ? ` class="${it.value ? "on" : ""}" role="switch" aria-checked="${!!it.value}"` : ""}>${it.type === "toggle" ? (it.value ? "On" : "Off") : esc(it.action ?? it.label)}</button></div>
        ${it.hint ? `<div class="faint" style="font-size:.7em;margin-top:6px">${esc(it.hint)}</div>` : ""}`).join("")}</div>`}
      ${(state.canQuit || computerPageHere() || state.privateGames) && !REMOTE ? `<div class="group"><div class="eyebrow">${onScreen ? "The table's computer" : "This computer"}</div>
        ${privateGamesRow()}
        ${computerPageHere() && !ownGamesPage() ? `<div class="row"><span>${esc(state.computerPage.label)} <span class="faint">· a page of this computer, in this window; it leads back to the board</span></span><button data-adv="computer">Open…</button></div>` : ""}
        ${state.canQuit ? `<div class="row"><span>Quit the table <span class="faint">· stops Game Table on ${onScreen ? "the table's computer (this screen only shows its board)" : "this computer"}; a game that is on ends</span></span><button data-adv="quit">Quit the table…</button></div>` : ""}</div>` : ""}
      ${serviceSettings()}
      ${versionsGroup(platform)}
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
  };
  draw();
  const unsub = onState(draw);
  const unsubTick = onTick(draw); // the access code's "valid for …" counts down while Advanced is open
  api("GET", "/version").then((v) => ((platform = v), draw())).catch(() => {});
  const close = () => (unsub(), unsubTick(), o.remove());
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return close();
    const tool = b?.dataset.gameTool !== undefined && gameTools[Number(b.dataset.gameTool)];
    if (tool) return void redrawAfter(tool.type === "toggle" ? tool.onChange?.(!tool.value) : tool.onChange?.(), () => o.isConnected && draw());
    const a = b?.dataset.adv;
    if (a === "sim") return (close(), openSimulation());
    if (a === "logs") return (close(), openGameLogs());
    if (a === "live") return (close(), openLiveStatus());
    if (a === "quit") return (close(), quitTable());
    if (b?.dataset.gamesPage !== undefined && computerPageHere()) return void openGamesPage();
    if (a === "computer" && computerPageHere()) return void (location.href = state.computerPage.url);
    if (a === "data") return (close(), openGameData());
    if (b?.dataset.accessCode !== undefined) return openCodePad();
    if (a === "no-local") act("POST", "/developer", { allowNoLocalPlayer: !state.developer?.allowNoLocalPlayer });
    if (a === "board-deck") act("POST", "/developer", { boardDeck: !state.developer?.boardDeck });
  });
  overlayRoot.appendChild(o);
}

// ---------- game data (D-302) ----------
/** "2026-11-17-153012": the date and time in a file's name, so that every export is its own file. */
function fileStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
/**
 * What games keep on this table between games (favourites and the like, and their display choices): one row per game
 * that keeps something, with Export (a JSON file in the browser's downloads, named with the date and time), Delete,
 * and Import of such a file, which replaces that game's data after asking. On the table's own board only; a game that
 * is running keeps its data as it is.
 */
let onGameDataReset = null; // the open Game data window's reload
let freshSocket = false; // the socket to the table has just opened; its first lobby state has not come yet
function openGameData() {
  const o = document.createElement("div");
  o.className = "overlay game-data";
  let list = null;
  const size = (b) => (b < 1024 ? `${b} bytes` : `${(b / 1024).toFixed(1)} KB`);
  const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  const what = (g) => [g.entries ? `${g.entries} ${g.entries === 1 ? "entry" : "entries"}` : "", g.prefs ? "display choices" : ""].filter(Boolean).join(" and ");
  const draw = () => {
    setPanel(o, `<div class="panel"><h2>Game data</h2>
      <p class="muted" style="font-size:.8em;margin-top:-6px">What games keep on this table between games, such as favourites. It stays on this computer; an export is a file in this browser's downloads.</p>
      <div class="group game-data-list">${
        list === null
          ? `<div class="faint">Loading…</div>`
          : list.length
            ? list.map((g) => `<div class="row" data-game="${esc(g.gameId)}"><span><b>${esc(g.gameName)}</b>${g.installed ? "" : ` <span class="faint">· not installed</span>`}${g.running ? ` <span class="faint">· in use by the running game</span>` : ""}
                <small class="row-hint">${esc(what(g))} · ${esc(size(g.bytes))} · changed ${esc(when(g.updatedAt))}</small></span>
                <span class="seg"><button data-export="${esc(g.gameId)}">Export</button><button data-delete="${esc(g.gameId)}" ${g.running ? "disabled" : ""}>Delete</button></span></div>`).join("")
            : `<div class="faint">No game keeps anything on this table yet.</div>`
      }</div>
      <div class="group"><div class="row"><span>Bring back an exported file: it replaces what the table keeps for that game</span><button data-import>Import…</button></div>
        <input type="file" accept="application/json,.json" hidden></div>
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`);
  };
  const load = () => api("GET", "/game-data").then((r) => ((list = r.games), draw())).catch(() => {});
  draw();
  load();
  // Again when a game starts or ends (it holds its data), and after an import or a delete, also from elsewhere; not on
  // every lobby message, which come several a second in a game of AI players.
  let shownFor = `${state?.phase}|${state?.game?.id}`;
  const unsub = onState(() => {
    const now = `${state?.phase}|${state?.game?.id}`;
    if (now !== shownFor) ((shownFor = now), load());
  });
  onGameDataReset = load;
  const close = () => (unsub(), (onGameDataReset = null), o.remove());
  const nameOf = (id) => list?.find((g) => g.gameId === id)?.gameName ?? id;
  o.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) return close();
    if (!b) return;
    if (b.dataset.import !== undefined) return o.querySelector("input[type=file]").click();
    if (b.dataset.export) {
      const file = await api("GET", `/game-data/${b.dataset.export}`).catch(() => null);
      if (!file) return;
      const name = `gametable-${b.dataset.export}-${fileStamp()}.json`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return toast(`Exported to the downloads: ${name}`);
    }
    if (b.dataset.delete) {
      if (!(await confirmDialog(`Delete the data of ${nameOf(b.dataset.delete)}?`, "Everything this table keeps for the game goes: its entries, such as favourites, and its display choices. Export it first to keep a copy.", "Delete"))) return;
      await api("DELETE", `/game-data/${b.dataset.delete}`).then((r) => ((list = r.games), draw(), toast(`Deleted the data of ${nameOf(b.dataset.delete)}`))).catch(() => {});
    }
  });
  o.addEventListener("change", async (e) => {
    const input = e.target.closest("input[type=file]");
    const picked = input?.files?.[0];
    if (!picked) return;
    input.value = ""; // the same file can be chosen again
    let file;
    try {
      if (picked.size > 1024 * 1024) throw new Error("too large");
      file = JSON.parse(await picked.text());
    } catch {
      return toast("This is not a game data file");
    }
    const seen = await api("POST", "/game-data/inspect", { file }).catch(() => null);
    if (!seen) return;
    const has = what(seen) || "nothing";
    const text = `The file holds ${has}, last changed ${when(seen.updatedAt)}. ${seen.now ? `It replaces what this table keeps for the game now (${what(seen.now) || "nothing"}).` : "This table keeps nothing for the game yet."}${seen.installed ? "" : " The game is not installed on this table."}`;
    if (!(await confirmDialog(`Import the data of ${seen.gameName}?`, text, "Import"))) return;
    await api("POST", "/game-data/import", { file }).then((r) => ((list = r.games), draw(), toast(`Imported the data of ${seen.gameName}`))).catch(() => {});
  });
  overlayRoot.appendChild(o);
}

// ---------- live status (D-157) ----------
/**
 * What holds a game up, refreshed twice a second: each AI player's move in the making (pause before acting, waiting for
 * the board, thinking), how far the board has shown the game, what each phone is still held back (D-143), and the AI
 * players' recent answers. For finding problems; the table's own board only.
 */
function openLiveStatus() {
  const o = document.createElement("div");
  o.className = "overlay live-status";
  const s = (ms) => (ms === null || ms === undefined ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
  // Each AI answer at its clock time (D-272): the list stays still between answers, instead of every line's
  // "… s ago" changing at each redraw while nothing happens.
  const clock = (at) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  let last = "";
  const draw = (d) => {
    if (!d) return;
    const p = d.pacing;
    const behind = p.sent - p.shown;
    const html = `<div class="panel"><h2>Live status</h2>
      <p class="muted" style="font-size:.8em;margin-top:-6px">Game ${esc(d.phase)}${d.pause ? ` · paused (${esc(d.pause)})` : ""}</p>
      <div class="group"><div class="eyebrow">Board</div>
        <div class="row"><span>${p.on ? (p.localBoard ? "AI players and phones follow this board" : "No board at the table: nothing waits") : "Pacing off (BOARD_PACING=0)"}</span><span>${behind > 0 ? `<b>${behind} message${behind > 1 ? "s" : ""} still to show</b>, the last sent ${s(p.sentMsAgo)} ago` : "has shown everything"}</span></div></div>
      <div class="group"><div class="eyebrow">AI players</div>
        ${d.ai.length ? d.ai.map((a) => `<div class="row"><span>${esc(a.name)}</span><span>${esc(a.state)} · ${s(a.ms)}</span></div>`).join("") : `<div class="row"><span>No AI player is asked right now</span></div>`}</div>
      <div class="group"><div class="eyebrow">Phones held back until the board shows the AI moves</div>
        ${d.decks.length ? d.decks.map((x) => `<div class="row"><span>${esc(x.player)}</span><span>${x.held} message${x.held > 1 ? "s" : ""}, the oldest ${s(x.oldestMsAgo)}</span></div>`).join("") : `<div class="row"><span>None: every phone has the latest</span></div>`}</div>
      <div class="group"><div class="eyebrow">Recent AI answers</div>
        <div class="live-trace">${d.trace.length ? d.trace.slice().reverse().map((t) => `<div>${clock(d.now - t.msAgo)} · ${esc(t.name)}: ${esc(t.what)}</div>`).join("") : "none yet"}</div></div>
      <div class="actions settings-actions"><button class="primary" data-close-overlay>Done</button></div></div>`;
    // Polled twice a second, but redrawn only when something changed, keeping where the answers were scrolled to.
    if (html === last) return;
    last = html;
    const top = o.querySelector(".live-trace")?.scrollTop ?? 0;
    setPanel(o, html);
    const t = o.querySelector(".live-trace");
    if (t) t.scrollTop = top;
  };
  let stop = false;
  const poll = async () => {
    if (stop) return;
    draw(await api("GET", "/debug").catch(() => null));
    setTimeout(poll, 500);
  };
  poll();
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.closeOverlay !== undefined) (stop = true), o.remove();
  });
  overlayRoot.appendChild(o);
}

// ---------- the Game Viewer (D-120) ----------
/** Finished games, move by move: from Advanced (D-128), also on remote boards with board control. */
function openGameLogs() {
  openViewer({
    api,
    overlayRoot,
    toast,
    face: (el) => (faceFront(el), overlayEdge() === "east" || overlayEdge() === "west"),
    openStats: (summary, gameName) => openStatistics({ summary, gameName, overlayRoot, edge: overlayEdge(), turnable: !REMOTE }),
  });
}

function openSimulation() {
  const sims = games.filter((g) => g.simulation);
  if (!sims.length) return toast("No installed game supports AI-only simulation");
  const o = document.createElement("div");
  o.className = "overlay";
  o.innerHTML = `<div class="panel"><h2>AI simulation</h2>
    <p class="muted" style="font-size:.85em">Runs games with AI players only, without the board, and stores a replayable log for AI training.</p>
    <div class="group" style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
      <label>Game<select name="game" style="font:inherit;padding:8px;border-radius:10px;background:var(--felt-deep);color:var(--ink)">${sims.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></label>
      <label>AI players${padInput({ key: "players", type: "int", min: 1, max: 8, label: "AI players" }, 4)}</label>
      <label>Games${padInput({ key: "games", type: "int", min: 1, max: 1000, label: "Games" }, 10)}</label>
      <label>Seed${padInput({ key: "seed", type: "int", min: 0, max: 999999, label: "Seed" }, Math.floor(Math.random() * 1e6))}</label>
    </div><div class="out muted" style="font-size:.85em"></div>
    <div class="actions" style="display:flex;justify-content:flex-end;gap:12px"><button data-x="close">Close</button><button class="primary" data-x="run">Run…</button></div></div>`;
  faceFront(o.querySelector(".panel"));
  o.addEventListener("click", async (e) => {
    const x = e.target.closest("button")?.dataset.x;
    if (x === "close" || e.target === o) return o.remove();
    if (x !== "run") return;
    const val = (n) => o.querySelector(`[name=${n}]`).value;
    const body = { gameId: val("game"), players: Number(val("players")), games: Number(val("games")), seed: Number(val("seed")) };
    if (!(await confirmDialog("Start simulation?", `${body.games} game(s) of ${body.players} AI players. This may take a moment.`, "Start"))) return;
    const out = o.querySelector(".out");
    out.textContent = "Running…";
    try {
      const r = await api("POST", "/simulation", body);
      // How the games ended (D-116): a run of stalled games must not look like a good one.
      const ends = Object.entries(r.endReasons ?? {}).map(([k, n]) => `${n} ${k === "terminated" ? "stopped" : k}`).join(", ");
      out.innerHTML = `Done: ${r.games.length} game(s)${ends ? ` (${esc(ends)})` : ""}. Log <code>${esc(r.logId)}</code> saved${state?.cloud?.status === "online" ? " and queued for upload to the service" : ""}.`
        + (r.verified === false ? `<br><span style="color:var(--ruby, #e07a6b)">Some games did not replay to the same end: the log says which.</span>` : "")
        + (r.games.some((g) => g.reason !== "finished") ? `<br>Games that did not finish: ${esc(r.games.map((g, i) => (g.reason === "finished" ? null : `${i + 1}: ${g.summary?.text ?? g.reason}`)).filter(Boolean).slice(0, 3).join("; "))}` : "");
    } catch {
      out.textContent = "";
    }
  });
  overlayRoot.appendChild(o);
}

// ---------- typing a name on the board (D-155) ----------
/** At most this many characters (code points: an emoji or an accented letter counts once), the table's MAX_NAME. */
const MAX_NAME = 12;
/** A name as the table keeps it (D-148 trimName): control and invisible characters dropped, spaces tidied, cut. */
function cleanName(raw, trim = true) {
  let n = String(raw ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, "").replace(/\s+/g, " ");
  if (trim) n = n.trimStart();
  n = Array.from(n).slice(0, MAX_NAME).join("");
  return trim ? n.trim() : n;
}
const NAME_ROWS = [[..."QWERTYUIOP"], [..."ASDFGHJKL"], [..."ZXCVBNM"], [..."ÄÖÜÉÈÀÇÑÅØ"]];
/**
 * A keyboard for a name: the board is a touchscreen without one (D-148). Letters (the first of each word capitalised,
 * ⇧ for the other case), common accented letters, digits by a switch, space and delete. A real keyboard, an input
 * method for any script, and pasting work in the field too. Calls done(name) with the cleaned name ("" for none).
 */
function openNamePad(initial, done, title = "Player's name", opts = {}) {
  // A game's text setting uses the same keyboard (D-252): its own length, kept as typed (no name rules), "OK".
  const limit = opts.max ?? MAX_NAME;
  const clean = opts.text
    ? (raw, trim = true) => {
        const t = Array.from(String(raw ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f]/g, "")).slice(0, limit).join("");
        return trim ? t.trim() : t;
      }
    : cleanName;
  const pad = keyPad("name", "name-pad");
  if (!pad) return;
  const { o } = pad;
  let shift = false;
  let digits = false;
  o.innerHTML = `<div class="panel"><h2>${esc(title)}</h2>
    <div class="name-field"><input maxlength="${Math.max(limit, 48)}" autocomplete="off" spellcheck="false" aria-label="${esc(title)}"><span class="count"></span></div>
    <div class="keys"></div>
    <div class="actions"><button data-clear>Clear</button><span style="flex:1"></span><button data-cancel>Cancel</button><button class="primary" data-save>${esc(opts.saveLabel ?? "Use this name")}</button></div></div>`;
  const input = o.querySelector("input");
  input.value = clean(initial);
  const length = () => Array.from(input.value).length;
  const capital = () => shift !== (input.value === "" || input.value.endsWith(" "));
  const drawKeys = () => {
    const up = capital();
    const full = length() >= limit;
    const rows = digits ? [[..."1234567890"], [..."-'.&!?"]] : NAME_ROWS.map((r) => (up ? r : r.map((c) => c.toLowerCase())));
    const key = (k, cls = "") => `<button class="${cls}" data-key="${esc(k)}" ${full ? "disabled" : ""}>${k === " " ? "space" : esc(k)}</button>`;
    o.querySelector(".keys").innerHTML =
      rows.map((r) => `<div class="row">${r.map((k) => key(k)).join("")}</div>`).join("") +
      `<div class="row"><button class="wide" data-shift aria-pressed="${shift}" ${digits ? "disabled" : ""}>⇧</button>` +
      `<button class="wide" data-digits>${digits ? "ABC" : "123"}</button>${digits ? "" : key("ß")}${key(" ", "space")}` +
      `<button class="wide" data-back aria-label="Delete the last character" ${input.value ? "" : "disabled"}>⌫</button></div>`;
    o.querySelector(".count").textContent = `${length()}/${limit}`;
  };
  const set = (v) => {
    input.value = clean(v, false);
    input.setSelectionRange(input.value.length, input.value.length); // keys type at the end
    shift = false;
    drawKeys();
  };
  // Keys don't take the focus from the field, so a real keyboard can carry on where the keys left off.
  o.addEventListener("mousedown", (e) => e.target.closest(".keys button") && e.preventDefault());
  const close = pad.close;
  const save = () => (done(clean(input.value)), close());
  input.addEventListener("input", () => {
    const v = clean(input.value, false);
    if (v !== input.value) input.value = v;
    drawKeys();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) save();
  });
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.cancel !== undefined) return close();
    if (!b) return;
    if (b.dataset.key !== undefined) set(input.value + b.dataset.key);
    else if (b.dataset.back !== undefined) set(Array.from(input.value).slice(0, -1).join(""));
    else if (b.dataset.clear !== undefined) set("");
    else if (b.dataset.shift !== undefined) ((shift = !shift), drawKeys());
    else if (b.dataset.digits !== undefined) ((digits = !digits), drawKeys());
    else if (b.dataset.save !== undefined) save();
  });
  drawKeys();
  faceFront(o.querySelector(".panel"));
}

/**
 * The board's number pad (D-245): digits, Clear and Enter, for a whole number such as a board's seed, without a
 * keyboard. Turns with the board, also while it is open. `f` gives min and max, and with them the most digits it takes
 * (intDigits); Enter answers with a number in range. A keyboard works too (D-250): digits, Backspace or Delete, Enter.
 */
function openNumberPad(title, initial, f, done) {
  const pad = keyPad("number", "name-pad number-pad", (e) => onKey(e));
  if (!pad) return;
  const { o } = pad;
  const decimal = f.type === "number"; // a number with a fraction (D-252): a decimal point
  const negative = (f.min ?? 0) < 0;
  let value = String(initial ?? "").replace(decimal ? /[^\d.-]/g : /[^\d-]/g, "");
  if (!negative) value = value.replace(/-/g, "");
  const max = decimal ? 12 : intDigits(f);
  const digits = () => value.replace(/[^\d]/g, "").length;
  const ok = () => value !== "" && value !== "-" && Number.isFinite(Number(value)) && Number(value) >= (f.min ?? (negative ? -Infinity : 0)) && (f.max === undefined || Number(value) <= f.max);
  const draw = () => {
    o.innerHTML = `<div class="panel"><h2>${esc(title)}</h2>
      <div class="name-field"><input readonly value="${esc(value)}" aria-label="${esc(title)}"><span class="count">${f.max !== undefined ? `${f.min ?? 0} to ${f.max}` : ""}</span></div>
      <div class="keys">${[[..."123"], [..."456"], [..."789"]].map((r) => `<div class="row">${r.map((k) => `<button data-key="${k}" ${digits() >= max ? "disabled" : ""}>${k}</button>`).join("")}</div>`).join("")}
        <div class="row"><button data-clear>Clear</button><button data-key="0" ${digits() >= max ? "disabled" : ""}>0</button><button data-back aria-label="Delete the last digit" ${value ? "" : "disabled"}>⌫</button></div>
        ${negative || decimal ? `<div class="row">${negative ? `<button data-key="-" aria-label="Minus">−</button>` : ""}${decimal ? `<button data-key="." aria-label="Decimal point" ${value.includes(".") ? "disabled" : ""}>.</button>` : ""}</div>` : ""}</div>
      <div class="actions"><span style="flex:1"></span><button data-cancel>Cancel</button><button class="primary" data-enter ${ok() ? "" : "disabled"}>Enter</button></div></div>`;
    faceFront(o.querySelector(".panel"));
  };
  const close = pad.close;
  const press = (k) => {
    if (k === "enter") return void (ok() && (done(Number(value)), close()));
    if (k === "back") value = value.slice(0, -1);
    else if (k === "clear") value = "";
    else if (k === "-") value = value.startsWith("-") ? value.slice(1) : "-" + value; // the sign, wherever typed
    else if (k === ".") value.includes(".") || (value = (value === "" || value === "-" ? value + "0" : value) + ".");
    else if (digits() < max) value = (value === "0" ? "" : value === "-0" ? "-" : value) + k;
    draw();
  };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = /^[0-9]$/.test(e.key) || (e.key === "-" && negative) || (e.key === "." && decimal) ? e.key : { Backspace: "back", Delete: "back", Enter: "enter" }[e.key];
    if (!k) return;
    e.preventDefault();
    e.stopPropagation(); // Enter here is not also Enter on the field that opened the pad
    press(k);
  };
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.cancel !== undefined) return close();
    if (!b || b.disabled) return;
    if (b.dataset.key !== undefined) press(b.dataset.key);
    else if (b.dataset.back !== undefined) press("back");
    else if (b.dataset.clear !== undefined) press("clear");
    else if (b.dataset.enter !== undefined) press("enter");
  });
  draw();
}

// ---------- remote invites (phase 1c) ----------
async function openInvite(watch = false) {
  const title = watch ? "Invite a watcher" : "Invite a remote player";
  const o = document.createElement("div");
  o.className = "overlay";
  o.innerHTML = `<div class="panel"><h2>${title}</h2><div class="muted">Creating an invite…</div></div>`;
  faceFront(o.querySelector(".panel"));
  overlayRoot.appendChild(o);
  const close = () => (unsub?.(), o.remove());
  let unsub = null;
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (e.target === o || b?.dataset.x === "close") return close();
    if (b?.dataset.x === "another") return (close(), openInvite(watch));
  });
  o.addEventListener("change", (e) => {
    if (e.target.name === "control") act("POST", "/remote", { boardControl: e.target.checked });
    // Watch only (D-168): a new invite of the other kind; the one shown stays valid until it expires.
    if (e.target.name === "watch") (close(), openInvite(e.target.checked));
  });
  let inv;
  try {
    inv = await api("POST", "/invites", { watch });
  } catch {
    return close();
  }
  if (!o.isConnected) return; // closed while the invite was being made
  let qr = "";
  const until = new Date(inv.expiresAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
  // An optional name for the player (D-155): it travels in the link (?name=) and fills in their name field, which they
  // can still change. Cut to MAX_NAME characters like every name (D-148).
  let guest = watch ? "" : state.suggestedName ?? ""; // a player's name to start with (D-244); they can change it
  const link = () => {
    const u = new URL(inv.url);
    if (guest) u.searchParams.set("name", guest);
    return u.toString();
  };
  const loadQr = async () => {
    try {
      const r = await fetch(`/api/v1/qr?text=${encodeURIComponent(link())}`, { headers: { "x-table-key": KEY } });
      if (r.ok) qr = await r.text();
    } catch {}
  };
  await loadQr(); // with the name it starts with, if any (without one, the link is the invite's own)
  if (!o.isConnected) return; // closed meanwhile: no listener for a window that is gone
  o.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.x === "name") openNamePad(guest, async (n) => ((guest = n), await loadQr(), draw()));
    if (b?.dataset.x === "noname") (async () => ((guest = ""), await loadQr(), draw()))();
  });
  const draw = () => {
    const r = state.remote ?? { boardControl: true };
    // The invited player has joined (D-164): the link is used up, so the dialog closes by itself.
    const joined = r.joined?.find((j) => j.invite === inv.token);
    if (joined) {
      keyPads.name?.close();
      close();
      return toast(watch ? `${joined.name} is watching` : `${joined.name} joined through the invite`);
    }
    o.innerHTML = `<div class="panel invite"><h2>${title}</h2>
      <div class="muted">Send this link by email or chat. It works once, for one ${watch ? "watcher" : "player"}, until ${esc(until)}.${watch ? " A watcher sees the board, takes no seat and has no deck." : ""}</div>
      <label class="invite-control invite-watch"><input type="checkbox" name="watch" ${watch ? "checked" : ""}> Watch only: the board, without a seat</label>
      <div class="invite-name"><span>${watch ? "Watcher's" : "Player's"} name <span class="faint">(optional, they can change it)</span></span>
        <button data-x="name" class="name-value ${guest ? "" : "empty"}">${guest ? esc(guest) : "Add a name…"}</button>
        ${guest ? `<button data-x="noname" aria-label="Remove the name">✕</button>` : ""}</div>
      <div class="invite-body"><div class="qr">${qr}</div>
        <div>${linkLine(link())}<div class="code">${esc(inv.token)}</div>
        <div class="faint" style="margin-top:10px">${remotePlaces().used} of ${remotePlaces().max} remote places in use (players and watchers)</div></div></div>
      ${watch ? "" : `<label class="invite-control"><input type="checkbox" name="control" ${r.boardControl ? "checked" : ""}>
        Remote players can use the board controls (pick games, start, end)</label>`}
      <div class="actions" style="display:flex;justify-content:flex-end;gap:12px;margin-top:16px">
        <button data-x="another">Another invite</button><button class="primary" data-x="close">Done</button></div></div>`;
    faceFront(o.querySelector(".panel"));
  };
  draw();
  unsub = onState(draw);
}

// ---------- live connection ----------
const stateListeners = new Set();
function onState(fn) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}
/** Called after the game's board got a new view (the settings window, D-215) or what the game keeps changed (D-517). */
const gameViewListeners = new Set();
function onGameView(fn) {
  gameViewListeners.add(fn);
  return () => gameViewListeners.delete(fn);
}

// ---------- screensaver ----------
/**
 * The screensaver (D-298): after an hour without input the board's window fades to black and a large, dim clock
 * drifts slowly across it; the next touch, click, key or mouse movement brings the board back, and that input does
 * nothing else. A move in the game (a phone's turn, an AI player's) counts as input too, so a game played on the
 * phones is never hidden. Light on the screen and the graphics: once dark, the board underneath is not painted at all
 * (`visibility: hidden`), and the clock moves a few pixels once a second instead of animating. On by default, kept per
 * screen in this browser (Settings › Display). Not inside Play from the board, whose deck is input the board can't see.
 *
 * D-420: under the clock, small, the lobby's join QR code with "Scan to join" (saver.js: the same code, none without a
 * network), drifting with the clock; a phone that opens the join page or joins wakes the board as a touch would (the
 * table sends "wake"), and the screensaver comes back after the usual time. The date line ends with the time zone's
 * short name: the computer's zone where its page says one (the USB stick), else this browser's.
 *
 * D-435: or the desktop pictures (Settings › Display › The screensaver shows: Clock | Pictures, kept per screen in
 * this browser, the clock to begin with): a picture at random, a new one every half hour that fades in over five
 * seconds on top of the last (never black between), and a smaller clock, white with a dark outline, in the facing
 * player's upper left, wandering a little there (with reduced motion: a small jump once a minute instead). The QR
 * code goes with it. Still light on power: nothing moves but the clock's few pixels a second and the fade.
 */
const SAVER_KEY = "gametable.screensaver";
const SAVER_STYLE_KEY = "gametable.screensaverStyle";
let saverKind = saverStyle(stored(SAVER_STYLE_KEY));
const SAVER_HOUR_MS = 60 * 60 * 1000;
let SAVER_AFTER_MS = SAVER_HOUR_MS; // an hour, or what the table was started with (--screensaver, D-319)
const keptSaver = () => stored(SAVER_KEY) !== "0";
let saverOn = keptSaver();
let lastInput = Date.now();
let saverTimer = null;
let saverEl = null; // the black layer while it shows
let saverTick = null;
let pictureTimer = null; // the next picture (D-435)
const shownPictures = []; // the pictures shown last, newest last: the next is another (nextWallpaper)
let swallowUntil = 0; // the rest of the input that woke the board: its pointerup and click
function scheduleSaver() {
  clearTimeout(saverTimer);
  saverTimer = null;
  if (!saverOn || IN_PLAY || saverEl) return;
  saverTimer = setTimeout(() => {
    saverTimer = null; // fired: the next input after the screensaver starts the hour anew
    if (Date.now() - lastInput >= SAVER_AFTER_MS) showSaver();
    else scheduleSaver();
  }, Math.max(1000, lastInput + SAVER_AFTER_MS - Date.now()));
}
function showSaver() {
  hush(true);
  saverEl = document.createElement("div");
  saverEl.id = "gt-saver";
  if (saverKind === "pictures") return showPictureSaver();
  saverEl.innerHTML = `<div class="clock"><div class="time"></div><div class="date"><span class="day"></span> <span class="zone"></span></div>
    <div class="saver-join" hidden><img alt="QR code to join this table"><div class="scan">Scan to join</div></div></div>`;
  document.body.appendChild(saverEl);
  const clock = saverEl.firstElementChild;
  const fill = saverClockFiller(clock);
  const rot = state ? ROT[overlayEdge()] : 0;
  let pos = { x: window.innerWidth / 2, y: window.innerHeight / 2, vx: 2, vy: 1.5 };
  const tick = () => {
    fill();
    // Drift, turning back at the window's edges; a quarter turn swaps the clock's width and height.
    const side = Math.abs(rot) === 90;
    const hw = (side ? clock.offsetHeight : clock.offsetWidth) / 2;
    const hh = (side ? clock.offsetWidth : clock.offsetHeight) / 2;
    const maxX = Math.max(hw, window.innerWidth - hw);
    const maxY = Math.max(hh, window.innerHeight - hh);
    pos = driftStep(pos, { x0: hw, y0: hh, x1: maxX, y1: maxY });
    clock.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px) translate(-50%, -50%) rotate(${rot}deg)`;
  };
  tick();
  saverTick = setInterval(tick, 1000);
  saverEl.getBoundingClientRect(); // start the fade from transparent
  saverEl.classList.add("on");
  tellResting(true);
  // Once black, stop painting the board underneath (its animations, a game's canvas).
  saverEl.addEventListener("transitionend", () => saverEl && document.documentElement.classList.add("gt-saver-dark"), { once: true });
}
/**
 * The clock's words and the QR code (D-420), as both screensavers show them, drawn only when they change (the lobby's
 * QR code as it is now: a new code, a network that came or went). The filler returns whether the words changed.
 */
function saverClockFiller(clock) {
  const join = clock.querySelector(".saver-join");
  let shown = "";
  let qrShown = "";
  return () => {
    const c = clockText(new Date(), clockZone(state));
    const text = `${c.time}|${c.date}|${c.zone}`;
    const changed = text !== shown;
    if (changed) {
      shown = text;
      clock.querySelector(".time").textContent = c.time;
      clock.querySelector(".day").textContent = c.date;
      clock.querySelector(".zone").textContent = c.zone ? `· ${c.zone}` : "";
    }
    const qr = saverQr(state, { remote: REMOTE });
    if ((qr?.src ?? "") !== qrShown) {
      qrShown = qr?.src ?? "";
      join.hidden = !qr;
      if (qr) join.firstElementChild.src = qr.src;
    }
    return changed;
  };
}
/**
 * The screensaver with the desktop pictures (D-435). Two pictures on top of each other: the new one is loaded and
 * decoded behind the scenes, then fades in over the one showing, which goes only once it is covered. The window fades
 * in once the first picture is ready, so the board turns into the picture, not into black first.
 */
function showPictureSaver() {
  const el = saverEl;
  el.className = "pictures";
  el.innerHTML = `<img class="wp" alt="" decoding="async"><img class="wp" alt="" decoding="async">
    <div class="clock"><div class="time"></div><div class="date"><span class="day"></span> <span class="zone"></span></div>
    <div class="saver-join" hidden><img alt="QR code to join this table"><div class="scan">Scan to join</div></div></div>`;
  document.body.appendChild(el);
  const clock = el.querySelector(".clock");
  const layers = [...el.querySelectorAll("img.wp")];
  const fill = saverClockFiller(clock);
  const rot = state ? ROT[overlayEdge()] : 0;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pos = null;
  // The clock's centre wanders in a box in the facing player's upper left, as wide and high as the QR code (D-447).
  const qrImg = el.querySelector(".saver-join img");
  const box = () => {
    const side = Math.abs(rot) === 90;
    const w = side ? window.innerHeight : window.innerWidth;
    const h = side ? window.innerWidth : window.innerHeight;
    return driftBox(w, h, clock.offsetWidth, clock.offsetHeight, qrImg?.offsetWidth || saverQrSize(window.innerHeight));
  };
  const anywhere = (b) => ({ x: b.x0 + Math.random() * (b.x1 - b.x0), y: b.y0 + Math.random() * (b.y1 - b.y0) });
  const tick = () => {
    const changed = fill();
    const b = box();
    if (!pos) pos = { ...anywhere(b), vx: Math.random() < 0.5 ? 0.5 : -0.5, vy: Math.random() < 0.5 ? 0.35 : -0.35 };
    else if (!still) pos = driftStep(pos, b);
    else if (changed) pos = { ...pos, ...anywhere(b) }; // reduced motion: a small jump as the minute turns
    pos.x = Math.min(b.x1, Math.max(b.x0, pos.x));
    pos.y = Math.min(b.y1, Math.max(b.y0, pos.y));
    const p = screenPoint(pos.x, pos.y, rot, window.innerWidth, window.innerHeight);
    clock.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%) rotate(${rot}deg)`;
  };
  // Shows `name` on the layer underneath, on top of the other once it is decoded; a picture that can't be loaded is
  // skipped (the one showing stays, or black).
  let front = -1;
  const show = (name, done) => {
    const next = layers[front === 0 ? 1 : 0];
    next.src = wallpaperUrl(name);
    next.dataset.name = name;
    next.decode().catch(() => {}).finally(() => {
      if (saverEl !== el) return;
      if (next.naturalWidth) {
        const old = front >= 0 ? layers[front] : null;
        // The first picture comes with the window's own fade; each later one fades in over the last.
        next.style.transition = old ? "" : "none";
        next.classList.add("top", "shown");
        old?.classList.remove("top");
        front = layers.indexOf(next);
        // Once covered, the old one goes (unseen, under the new one).
        if (old) next.addEventListener("transitionend", function gone(e) {
          if (e.target !== next || e.propertyName !== "opacity") return;
          next.removeEventListener("transitionend", gone);
          if (next.classList.contains("top")) old.classList.remove("shown");
        });
        el.dataset.picture = name;
      }
      done?.();
    });
  };
  const pick = () => {
    const name = nextWallpaper(WALLPAPERS, shownPictures);
    shownPictures.push(name);
    if (shownPictures.length > WALLPAPERS.length) shownPictures.shift();
    return name;
  };
  const again = () => {
    pictureTimer = setTimeout(() => {
      if (saverEl !== el) return;
      show(pick());
      again();
    }, PICTURE_EVERY_MS);
  };
  el.style.setProperty("--gt-fade", `${PICTURE_FADE_MS}ms`);
  tick();
  saverTick = setInterval(tick, 1000);
  show(pick(), () => {
    if (saverEl !== el) return;
    el.getBoundingClientRect(); // start the fade from transparent
    el.classList.add("on");
    // Once covered, stop painting the board underneath (its animations, a game's canvas).
    el.addEventListener("transitionend", function dark(e) {
      if (e.target !== el) return;
      el.removeEventListener("transitionend", dark);
      if (saverEl === el) document.documentElement.classList.add("gt-saver-dark");
    });
  });
  again();
  tellResting(true);
}
/** The phones at the table rest with the board (D-328); a remote board is someone's own screen and says nothing. */
function tellResting(on) {
  if (!REMOTE) act("POST", "/board/resting", { on }).catch(() => {});
}
function hideSaver() {
  hush(false);
  if (saverEl) tellResting(false);
  clearInterval(saverTick);
  clearTimeout(pictureTimer);
  saverEl?.remove();
  saverEl = null;
  document.documentElement.classList.remove("gt-saver-dark");
}
function noteInput(e) {
  lastInput = Date.now();
  if (saverEl) {
    hideSaver();
    // The input that wakes the board is only that: it presses no button and moves no piece. A mouse wakes it as it
    // moves to the button, so the press that follows right away is part of waking too.
    if (e) {
      swallowUntil = Date.now() + 700;
      if (e.type !== "pointermove") e.preventDefault();
      e.stopImmediatePropagation();
    }
  } else if (e && swallowUntil > Date.now() && e.type !== "pointermove") {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (!saverTimer) scheduleSaver();
}
function saverAfterText() {
  const min = Math.round(SAVER_AFTER_MS / 60000);
  return min === 60 ? "an hour" : min === 1 ? "a minute" : min % 60 === 0 ? `${min / 60} hours` : `${min} minutes`;
}
function setSaverStyle(kind) {
  saverKind = saverStyle(kind);
  keep(SAVER_STYLE_KEY, saverKind);
}
function setScreensaver(on) {
  saverOn = on;
  keep(SAVER_KEY, on ? "1" : "0");
  changedHere("screensaver");
  lastInput = Date.now();
  scheduleSaver();
}
// A board that was reloaded (or started anew) while the table thought it rested: it rests no more (D-328).
if (!IN_PLAY && !REMOTE) onState(() => state?.boardResting && !saverEl && tellResting(false));
// Played from the board (D-367): the deck beside the board asks for its player's name on the board's keyboard; the
// name goes back to the deck (through play.html), which saves it. Cancel sends nothing.
if (IN_PLAY) {
  let forDeck = null; // the name keyboard the deck asked for: only that one closes when the deck's field goes
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    if (e.data?.type === "gt-name-pad-close") return forDeck && keyPads.name === forDeck && forDeck.close();
    if (e.data?.type !== "gt-name-pad" || keyPads.name) return;
    openNamePad(String(e.data.name ?? ""), (name) => window.parent.postMessage({ type: "gt-name-pad-done", name }, location.origin), "Your name");
    forDeck = keyPads.name ?? null;
  });
}
if (!IN_PLAY) {
  for (const type of ["pointerdown", "pointermove", "pointerup", "mousedown", "mouseup", "click", "keydown", "wheel", "touchstart", "touchend"]) {
    window.addEventListener(type, (e) => {
      // A release or click doesn't wake the board on its own; it ends an input that did, or is swallowed after one.
      if (/^(pointerup|mouse|click|touchend)/.test(type) && !saverEl && swallowUntil <= Date.now()) return;
      noteInput(e);
    }, { capture: true, passive: false });
  }
  onGameView(() => noteInput(null));
  scheduleSaver();
}

// ---------- this start's options for the table's screen ----------
/**
 * The table can be started with --screensaver, --pointer and --sound (D-319): for the table's own screen, and for
 * that start only. They win over what this browser keeps and are not written to it; the settings show them as they
 * are. A setting changed on the board is kept as before, and wins for the rest of that start (a reload included);
 * the next start begins with its options again.
 */
const START_KEY = "gametable.changedThisStart";
function changedThisStart() {
  try {
    const kept = JSON.parse(stored(START_KEY) ?? "null");
    if (kept && startOptions && kept.start === startOptions.start) return kept;
  } catch {}
  return { start: startOptions?.start, changed: [] };
}
function changedHere(what) {
  if (!startOptions || startOptions[what] === undefined) return;
  const kept = changedThisStart();
  if (!kept.changed.includes(what)) kept.changed.push(what);
  keep(START_KEY, JSON.stringify(kept));
}
/**
 * The screen's settings a start can set, each once: `kept` puts back what this browser keeps, `start` takes the
 * start's value (`changed`: the setting was changed on the board during this start, which then holds), `apply` shows it.
 */
const screenSettings = {
  pointer: {
    kept: () => (hidePointer = keptHidePointer()),
    start: (shown, changed) => changed || (hidePointer = !shown),
    apply: applyPointer,
  },
  sound: {
    kept: () => (masterVolume = keptVolume()),
    start: (percent, changed) => changed || (masterVolume = Math.min(1, Math.max(0, percent / 100))),
    apply: applyMasterVolume,
  },
  screensaver: {
    kept: () => ((saverOn = keptSaver()), (SAVER_AFTER_MS = SAVER_HOUR_MS)),
    start: (minutes, changed) => {
      if (minutes > 0) SAVER_AFTER_MS = minutes * 60 * 1000; // (switched on again on the board: after these minutes)
      if (!changed) saverOn = minutes > 0;
    },
    apply: () => ((lastInput = Date.now()), scheduleSaver()),
  },
};
function applyStartOptions() {
  // Not on another screen (D-389): a start's options are for the table's own screen, not an iPad's or a TV's.
  const s = (!REMOTE && !onScreen && state?.screen) || null;
  if ((s?.start ?? null) === (startOptions?.start ?? null)) return;
  const before = startOptions;
  startOptions = s;
  const changed = changedThisStart().changed;
  for (const [name, setting] of Object.entries(screenSettings)) {
    const told = s && s[name] !== undefined && s[name] !== null;
    if (!told && (!before || before[name] === undefined)) continue; // neither this start nor the one before says anything
    // The table was started anew while this page stayed open (a kiosk browser): the start before holds no longer.
    if (before) setting.kept();
    if (told) setting.start(s[name], changed.includes(name));
    setting.apply();
  }
  if ((s?.kiosk === true) !== (before?.kiosk === true)) applyPointer(); // (full screen or not)
}
onState(applyStartOptions);

/** The lobby state's gamesKey the games list was last fetched for (D-347). */
let gamesKey = null;
/** Fetch the games list; true when it came. */
async function refreshGames() {
  const list = await api("GET", "/games").catch(() => null);
  if (list) games = list;
  return !!list;
}

// Requests on the socket that expect an answer (a board intent, D-102): seq -> resolve.
let ws = null;
let wsSeq = 0;
const wsPending = new Map();
function wsSend(ch, type, payload) {
  if (ws?.readyState !== 1) return Promise.resolve({ ok: false, reason: "not connected to the table" });
  const seq = ++wsSeq;
  ws.send(JSON.stringify({ v: 1, ch, type, seq, payload }));
  return new Promise((resolve) => {
    wsPending.set(seq, resolve);
    setTimeout(() => wsPending.delete(seq) && resolve({ ok: false, reason: "no answer from the table" }), 5000);
  });
}

// ---------- one board window at the table (D-132) ----------
// This tab's id, kept across reloads (sessionStorage), so a reload or a dropped connection gets the board back at once.
const TAB = (() => {
  try {
    let t = sessionStorage.getItem("gametable.board.tab");
    if (!t) sessionStorage.setItem("gametable.board.tab", (t = Math.random().toString(36).slice(2, 12)));
    return t;
  } catch {
    return "";
  }
})();
let elsewhere = null; // why this window does not show the table: "elsewhere" (another window has it), "replaced" or "back"
/** This board is on another screen (D-190), not the table's computer: the table says so in its welcome (D-389). */
let onScreen = false;
// Opened with the board's link for another screen (D-190): this screen takes the board over at once.
let takeover = location.hash === "#screen";
if (takeover) history.replaceState(null, "", location.pathname + location.search);
const elsewhereLayer = document.createElement("div");
elsewhereLayer.id = "elsewhere-layer";
elsewhereLayer.hidden = true;
document.body.appendChild(elsewhereLayer);
/** Where the table's computer shows its board: said on a screen that has to send somebody there (D-538). */
const HOME_ADDRESS = `http://localhost:${location.port || 80}/board/`;
let noticeInfo = {}; // what the notice shown was told
function renderElsewhere(why, info = {}) {
  elsewhere = why;
  noticeInfo = info;
  elsewhereLayer.hidden = !why;
  // A window on the table's computer whose board went to another screen waits for it to come back (D-389).
  // Only there (`home: false`: this window is itself on another screen, D-538).
  waitForHandBack(!REMOTE && info.home !== false && ((why === "replaced" && info.from && !info.local) || (why === "elsewhere" && info.screen === true)));
  if (!why) return void (elsewhereLayer.innerHTML = "");
  // The board is shown elsewhere: its exchange windows close and stop renewing their holds (D-357).
  for (const close of [...exchangeClosers]) close();
  const playing = info.phase === "active" || info.phase === "paused";
  // Where it went (D-190): another screen on the network, or back to the table's own computer.
  const screen = why === "replaced" && info.from && !info.local;
  const home = why === "replaced" && info.local && !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  // The screen that had the board is gone without handing it back (D-538): said, with what happens next.
  const gone = info.gone === true && (screen || (why === "elsewhere" && info.screen === true));
  const soon = !info.takesIn ? "" : info.takesIn > 90 ? `in about ${Math.round(info.takesIn / 60)} minutes` : info.takesIn > 20 ? "in about a minute" : "in a moment";
  const title = gone ? "The other screen is not connected any more" : why === "back" ? "The board went back to the table's computer" : screen ? "The board moved to another screen" : home ? "The board moved back to the table's computer" : why === "replaced" ? "The board moved to another window" : "The board is open in another window";
  const text = gone
    ? `Its browser was closed, or it sleeps. The board comes back here by itself${soon ? ` ${soon}` : ""}, or now with the button.`
    : why === "back"
      ? info.waiting
        ? "The table's computer shows it again. This screen can take it again at any time."
        : `No board window is open on the table's computer right now. To show the board there, start Game Table there again, or open ${HOME_ADDRESS} in its browser. Or take it again here.`
      : screen
      ? `It shows on the screen at ${esc(info.from)} now, opened with the board's link. Only one screen shows the board at a time, so that a game is never shown twice.`
      : why === "replaced"
      ? "Another window took over the table. Only one window shows the board, so that a game is never shown twice."
      : playing
        ? `A game${info.game ? ` of ${esc(info.game)}` : ""} is running there. Only one window shows the board at a time.`
        : "Only one window shows the board at a time.";
  elsewhereLayer.innerHTML = `<div class="panel"><h2>${title}</h2><p>${text}</p><div class="row">
    <button class="primary" type="button" data-elsewhere="here">Show the board here</button>
    <button type="button" data-elsewhere="leave">${why === "elsewhere" ? "Keep the other window" : "Leave it there"}</button></div>
    <p class="note" hidden>You can close this window.</p></div>`;
}
/**
 * The board handed back (D-389): while another screen has the board, a window on the table's computer asks the table
 * every 2 s whether the screen gave it back, and then takes it over by itself (the table's computer may be a kiosk that
 * nobody touches). Only there: the table answers no other device, and then this stops.
 */
let handBackTimer = null;
function waitForHandBack(on) {
  clearInterval(handBackTimer);
  handBackTimer = null;
  if (!on) return;
  const ask = async () => {
    let r;
    try {
      r = await fetch("/api/v1/board/home", { headers: { "x-table-key": KEY } });
    } catch {
      return; // the table is away for a moment: ask again
    }
    if (r.status === 403 || r.status === 401) return waitForHandBack(false);
    const a = await r.json().catch(() => ({}));
    if (!handBackTimer) return;
    // The screen is gone without a word (D-538): the notice says so, and how soon the board comes back here.
    if (!a.takeBack && (a.gone === true) !== (noticeInfo.gone === true) && elsewhere) {
      return void renderElsewhere(elsewhere, { ...noticeInfo, gone: a.gone === true, takesIn: a.takesIn }); // (asks on from there)
    }
    if (!a.takeBack) return;
    takeover = true;
    renderElsewhere(null);
    if (ws && ws.readyState <= 1) ws.close();
    else connect();
  };
  handBackTimer = setInterval(ask, 2000);
  ask(); // at once too: the table then knows a window waits here
}
/** On another screen (D-389): give the board back to the table's computer. The table answers "handedback" and closes. */
function handBack(sure = false) {
  // Asked first (D-538): with no window waiting on the table's computer, the table answers "nobodyhome" and this
  // screen asks its person before the board goes where nobody shows it.
  if (ws?.readyState === 1) ws.send(JSON.stringify({ v: 1, ch: "system", type: "handback", payload: { sure }, seq: ++wsSeq }));
}
async function nobodyHome() {
  const yes = await confirmDialog("Hand the board back?", `No board window is open on the table's computer right now, so the board would show nowhere. To open one there, start Game Table there again, or open ${HOME_ADDRESS} in its browser.`, "Hand back anyway");
  if (yes) handBack(true);
}
elsewhereLayer.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-elsewhere]");
  if (!b) return;
  if (b.dataset.elsewhere === "leave") {
    elsewhereLayer.querySelector(".row").hidden = true;
    elsewhereLayer.querySelector(".note").hidden = false;
    window.close(); // works only for windows a script opened; otherwise the note stays
    return;
  }
  takeover = true;
  renderElsewhere(null);
  if (ws && ws.readyState <= 1) ws.close();
  else connect();
});

/**
 * Tell the table when this board has shown game message `seq` (D-141): its game's whenIdle (D-134), or at once for a
 * game without one or while none is shown. AI players wait for it, so the board never falls behind the game.
 * Remote boards don't pace the game.
 */
let idleToken = 0;
function reportIdle(seq) {
  // Not while the game's board still loads (D-489): showGame reports once it shows the game.
  if (REMOTE || !seq || game?.loading) return;
  const token = ++idleToken;
  let idle;
  try {
    idle = game?.inst && typeof game.inst.whenIdle === "function" ? Promise.resolve(game.inst.whenIdle()) : Promise.resolve();
  } catch {
    idle = Promise.resolve();
  }
  idle.catch(() => {}).then(() => {
    if (token === idleToken && ws?.readyState === 1) ws.send(JSON.stringify({ v: 1, ch: "game", type: "idle", payload: { seq } }));
  });
}

/** A message to the invite page that holds this remote board (same origin), D-168. */
let lastTold = "";
function tellPage(msg) {
  const k = JSON.stringify(msg);
  if (k === lastTold || window.parent === window) return;
  lastTold = k;
  try {
    window.parent.postMessage(msg, location.origin);
  } catch {}
}

function connect() {
  const own = (ws = openTableSocket(REMOTE));
  ws.onopen = () => {
    freshSocket = true;
    // A remote board names its browser's person (from the invite page), for the watchers list (D-168).
    const hello = REMOTE ? { role: "board", name: new URLSearchParams(location.search).get("name") ?? "" } : { role: "board", key: KEY, tab: TAB, ...(takeover ? { takeover: true } : {}) };
    takeover = false;
    ws.send(JSON.stringify({ v: 1, ch: "system", type: "hello", payload: hello }));
  };
  ws.onmessage = async (ev) => {
    if (ws !== own) return; // an older connection still closing changes nothing (D-489)
    const m = JSON.parse(ev.data);
    // A removed watcher (D-168): the invite page closes the connection and says so.
    if (REMOTE && m.ch === "system" && m.type === "removed") {
      elsewhere = "removed";
      tellPage({ type: "gt-removed", message: m.payload?.message ?? "" });
      return;
    }
    if (m.ch === "system" && m.type === "welcome") {
      boardConn = typeof m.payload?.board === "string" ? m.payload.board : "";
      onScreen = m.payload?.screen === true;
      return;
    }
    if (m.ch === "system" && m.type === "handedback") return void renderElsewhere("back", m.payload ?? {});
    if (m.ch === "system" && m.type === "nobodyhome") return void nobodyHome();
    // A phone at the table opened the join page or joined (D-420): as a touch, it ends the screensaver.
    if (m.ch === "system" && m.type === "wake") return void (!IN_PLAY && noteInput(null));
    if (m.ch === "system" && (m.type === "elsewhere" || m.type === "replaced")) {
      renderElsewhere(m.type, m.payload ?? {});
      if (m.type === "elsewhere") ws.close();
      return;
    }
    const answer = m.ch === "system" && m.seq !== undefined && wsPending.get(m.seq);
    if (answer) {
      wsPending.delete(m.seq);
      answer(m.type === "ack" ? { ok: true, payload: m.payload } : { ok: false, reason: m.payload?.reason ?? m.payload?.message });
      return;
    }
    // The game's data on the table changed (D-302): from a phone, or the Game data window.
    if (m.ch === "store" && m.type === "changed") {
      if (m.payload?.reset) onGameDataReset?.();
      game?.store?.changed(m.payload);
      for (const fn of gameViewListeners) fn(); // a choice the game keeps there may stand in the settings (D-517)
      return;
    }
    if (m.ch === "lobby" && m.type === "state") {
      if (freshSocket) {
        // Connected (again), and let in: a game still shown may have missed changes to its data on the table (D-302).
        freshSocket = false;
        game?.store?.reconnected();
      }
      state = m.payload;
      document.body.classList.remove("offline");
      if (selectedPlayer && !state.players.some((p) => p.id === selectedPlayer)) selectedPlayer = null;
      // The games list serves the lobby and its dialogs, so it isn't fetched again while a game runs. A board opened
      // during a game still needs it once: without it, the exchange dialog offered no AI player (D-272). In the lobby
      // it is fetched only when the state says it may have changed (gamesKey, D-347).
      const key = state.gamesKey;
      const lobby = state.phase !== "active" && state.phase !== "paused" && state.phase !== "terminating";
      if (!games.length || (lobby && (key === undefined || key !== gamesKey))) {
        if ((await refreshGames()) && key !== undefined) gamesKey = key;
      }
      render();
      showSoundHint();
      showLocalNotice();
      stateListeners.forEach((f) => f());
      // The invite page shows the deck only to a player or to one let in to play; else it is a watcher's (D-168).
      if (REMOTE) tellPage({ type: "gt-seat", mayJoin: state.remote?.mayJoin !== false, watching: !!state.remote?.watching });
      // Play from the board (D-175): the board moves into the page that shows the deck beside it, and back when it is
      // switched off (that page listens).
      else if (IN_PLAY) tellPage({ type: "gt-board-deck", on: !!state.developer?.boardDeck });
      else if (state.developer?.boardDeck && window.parent === window) (noteFullscreenForNextPage(), location.replace("/board/play.html"));
    } else if (m.ch === "game" && m.type === "gesture") {
      // A phone's live sling gesture (D-189), for the game's board to show at once.
      game?.inst?.gesture?.(m.payload.seat, m.payload.data);
    } else if (m.ch === "game" && m.type === "timers") {
      // The game's clock went on after the board showed an AI player's move (D-396): the countdowns from now.
      if (!gameMsg) return;
      gameMsg = { ...gameMsg, timers: m.payload.timers ?? {}, now: m.payload.now, receivedAt: Date.now() };
      if (game?.inst && state) game.inst.update(gameMsg.view, [], gameInfo());
    } else if (m.ch === "game" && m.type === "board") {
      gameMsg = { ...m.payload, receivedAt: Date.now() };
      if (game?.inst && state) game.inst.update(gameMsg.view, gameMsg.events ?? [], gameInfo());
      else if (state && inRunningGame()) showGame();
      for (const fn of gameViewListeners) fn();
      reportIdle(gameMsg.seq);
    }
  };
  ws.onclose = () => {
    if (ws !== own) return;
    // Without the table, a QR code on screen may be one it no longer takes (a new code at every start): hidden until
    // the table answers again (D-241).
    document.body.classList.add("offline");
    for (const r of wsPending.values()) r({ ok: false, reason: "connection lost" });
    wsPending.clear();
    // A window without the table waits for "Show the board here"; that button reconnects (D-132).
    if (!elsewhere) setTimeout(connect, takeover ? 0 : 1000);
  };
}
connect();
