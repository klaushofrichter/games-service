// Deck UI: join with a name, lobby with Ready, and the game's own private deck view.
// A game package may ship deck.js exporting mount(root, ctx) -> { update(view, events, info), destroy() }.
import { OWN_TOUCH, SCROLL_SLACK, esc, claimServiceWorkerPage, gameStore, inkOn, noTapAfterDrag, openTableSocket, intentSender, playerColor, seatName, seatTitle } from "/shared/board-kit.js";
import { renderRules } from "/shared/markdown.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
// Through the game service (D-405) the QR code's key comes in the fragment, which is never sent (D-408).
const joinToken = params.get("t") ?? new URLSearchParams(location.hash.slice(1)).get("t");
// Remote players (phase 1c) load this page inside the cloud's invite page, which carries the socket
// over a WebRTC channel to the table; their name comes from that page, and no join code is needed.
const REMOTE = params.get("remote") === "1";
const remoteName = params.get("name") ?? "";
/**
 * A phone that joined through the game service with the board's QR code (D-405): a player at the table like any other
 * phone, with the same deck. Only the way differs: this page sits in the service's page (/t/…), which carries the
 * socket and the files over a WebRTC channel to the table, as for a remote player. The QR code's key is its code; the
 * board's 4 digits and Request to join are for the table's own network.
 */
const ANYWHERE = params.get("anywhere") === "1" && !REMOTE;
/** The page's requests and its socket go through the service's page. */
const BRIDGED = REMOTE || ANYWHERE;
if (BRIDGED) claimServiceWorkerPage();
// Played from the board (D-175, a developer setting): this page sits beside the board on the table PC and joins with
// the table key the board's page holds, instead of a join code; its session is kept apart from a phone's.
const BOARD = params.get("board") === "1" && !REMOTE && params.get("anywhere") !== "1";
/**
 * The deck beside the board scrolls for a finger (D-306). A phone scrolls by touch on its own; on the table's
 * touchscreen a finger may reach the browser as a mouse, which scrolls nothing. So a drag with anything but a touch
 * scrolls what is under it: the nearest list that scrolls, or the page. No wide bar here. A drag is not a tap; text
 * fields, sliders and what a game moves by touch itself (`touch-action: none`) keep their own.
 */
if (BOARD) {
  let drag = null;
  let dragged = false;
  const target = (n) => {
    for (; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.touchAction === "none") return null;
      if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement;
  };
  addEventListener("pointerdown", (e) => {
    dragged = false;
    drag = null;
    if (e.pointerType === "touch" || e.button > 0 || e.target.closest?.(OWN_TOUCH)) return;
    const el = target(e.target);
    if (el) drag = { el, id: e.pointerId, y: e.clientY, top: el.scrollTop };
  }, true);
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!e.buttons) return void (drag = null);
    const dy = e.clientY - drag.y;
    if (!dragged && Math.abs(dy) < SCROLL_SLACK) return;
    dragged = true;
    drag.el.scrollTop = drag.top - dy;
  }, true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => (drag = null), true);
  noTapAfterDrag(window, () => dragged && !(dragged = false));
}
const boardKey = () => { try { return window.parent !== window ? window.parent.TABLE_KEY : undefined; } catch { return undefined; } };
// Through the service every table shares one address, so the seat is kept under the table's name there (D-405).
const SESSION_KEY = REMOTE ? `gametable.remote.${params.get("inv") ?? ""}` : ANYWHERE ? `gametable.session.join.${params.get("scope") ?? ""}` : BOARD ? `gametable.board-deck.${location.host}` : `gametable.session.${location.host}`;

let ws = null;
let me = null; // playerId
let state = null;
let gameMsg = null; // last game.view message { seat, view, events, timers, now, receivedAt }
let banner = "";
let removed = false;
let removedReason = ""; // "left" (from this phone, D-158), "evicted", "replaced"
let myName = ""; // this deck's name in the last state, to take the seat back with when removed (D-222)
// Beside the board (D-175), "Take your seat back" reloads with the name to join under, without the name form (D-222).
const AGAIN_KEY = "gametable.board-deck.again";
let againName = "";
if (BOARD) {
  try {
    againName = sessionStorage.getItem(AGAIN_KEY) ?? "";
    sessionStorage.removeItem(AGAIN_KEY);
  } catch {}
}
let leftGame = false; // removed during a game
let replaced = false; // this player's deck opened in another window (D-133)
let seq = 0;
let retry = 0;
/** Why the name typed on the join form was refused (D-148): taken at this table, or not allowed. */
let joinError = "";
/** No free seat at the table (D-129): the reason, shown instead of the name form until a seat is free. */
let noSeat = null;
/** The table is played from its board (D-175): no phone joins at the table, and the page says so in place of a name (D-397). */
let boardOnly = false;
/** No seat is free, but one waits for a name (D-172, D-222): the form shows, and another name is refused in it. */
let seatHeld = false;
let suggested = ""; // "Player N" from the table (D-244)
/**
 * The name this phone's player gave themselves (D-307): kept in this phone's browser, and put into the name field
 * the next time instead of the table's "Player N", without a word. Only a name the player typed and the table took
 * is kept, never the table's proposal. A phone's own: not for a remote player's page (its invite page keeps the name)
 * and not for the deck beside the board, which is the table's computer.
 */
const NAME_KEY = "gametable.name";
const PROPOSED = /^Player \d+$/i;
const ownName = {
  get: () => { try { return REMOTE || BOARD ? "" : (localStorage.getItem(NAME_KEY) ?? ""); } catch { return ""; } },
  set: (v) => { try { if (!REMOTE && !BOARD && v && !PROPOSED.test(v)) localStorage.setItem(NAME_KEY, v); } catch {} },
};
let joinedAt = 0; // when Take a seat was tapped last
let keepName = false; // the player typed or changed their name: the one the table takes is kept
let seatTimer = null;
/** The code this page was opened with is not the table's current one (D-309): ask for the current one. */
let oldCode = false;
/** Why a code can't be tried now (too many wrong ones, D-379), shown under the code field. */
let codeNote = "";

/**
 * This phone's time zone (an IANA name such as America/Chicago), the only thing the table takes from it (D-420): the
 * USB stick sets its clock's zone from the first phone. "" where the browser doesn't say.
 */
function phoneTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}
/**
 * Ask the table whether a seat is free for this join code; look again every few seconds while there is none. The first
 * look says that the page was just opened (D-420): the board wakes from its screensaver; the looks again don't.
 */
async function checkSeat(opened = false) {
  try {
    const first = opened ? `?opened=1&tz=${encodeURIComponent(phoneTimeZone())}` : "";
    const r = await fetch(`/j/${encodeURIComponent(joinToken)}/seat${first}`, { cache: "no-store" });
    // A code that no longer works is not asked about again: the table counts every wrong code (D-379), so a phone
    // waiting for a seat that went on asking with an old one was locked out, and three such phones locked every
    // phone out (D-384).
    if ((r.status === 403 || r.status === 429) && !me) (clearInterval(seatTimer), (seatTimer = null));
    // An old code (the table restarted, or a new code was made): said at once, before the name is typed (D-241).
    // The page then asks for the code the board shows now (D-309).
    if (r.status === 403 && !me) {
      oldCode = true;
      return render();
    }
    // Too many wrong codes from this phone or at the table (D-379): the code field, with why, and Request to join.
    if (r.status === 429 && !me) {
      oldCode = true;
      codeNote = (await r.json().catch(() => ({}))).error ?? "";
      return render();
    }
    if (!r.ok) return;
    const b = await r.json();
    // A name to start with (D-244): "Player N", in the field while nothing is typed there; it can be changed.
    if (b.name) {
      suggested = b.name;
      const field = body.querySelector("#join input[name=name]");
      if (field && !field.value) field.value = suggested;
    }
    const was = noSeat;
    noSeat = b.free ? null : b.message;
    seatHeld = !!b.held;
    boardOnly = !b.free && !!b.boardDeck;
    if (noSeat) watchSeat();
    if (was !== noSeat && !me) render();
  } catch {
    // offline for a moment: keep what we know
  }
}
function watchSeat() {
  if (seatTimer || !joinToken || REMOTE) return;
  seatTimer = setInterval(() => (me || !noSeat ? (clearInterval(seatTimer), (seatTimer = null)) : checkSeat()), 4000);
}
const pending = new Map(); // seq -> resolve
/** What a tap is told while the phone has no connection to the table. */
const NO_TABLE = "No connection to the table just now. Trying again…";

const storage = {
  get: () => { try { return localStorage.getItem(SESSION_KEY); } catch { return null; } },
  set: (v) => { try { localStorage.setItem(SESSION_KEY, v); } catch {} },
  clear: () => { try { localStorage.removeItem(SESSION_KEY); } catch {} },
};

function send(ch, type, payload) {
  const s = ++seq;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ v: 1, ch, type, seq: s, payload }));
  else return Promise.resolve({ ok: false, reason: NO_TABLE });
  return new Promise((resolve) => {
    pending.set(s, resolve);
    setTimeout(() => pending.delete(s) && resolve({ ok: false, reason: "no answer from the table" }), 5000);
  });
}

// A short message (a refused move, D-191) floats over the top of the screen for three seconds instead of pushing the
// page down: the game's status stays where it is.
const toastEl = document.createElement("div");
toastEl.className = "deck-toast"; // not .toast: that is the board's, at the bottom (shared theme)
toastEl.setAttribute("role", "status");
toastEl.setAttribute("aria-live", "polite");
document.body.appendChild(toastEl);
// A screen reader hears what matters, the turn and a wait, not every change of the page (D-490).
const sayEl = document.createElement("div");
sayEl.className = "sr-say";
sayEl.setAttribute("role", "status");
document.body.appendChild(sayEl);
let said = "";
function say(text) {
  if (text === said) return;
  sayEl.textContent = said = text;
}
let toastTimer = 0;
function toast(msg) {
  banner = msg;
  toastEl.textContent = msg;
  toastEl.classList.add("on");
  clearTimeout(toastTimer);
  // (It goes by itself whatever the banner says by then: the phone may have connected again meanwhile.)
  toastTimer = setTimeout(hideToast, 3000);
}
function hideToast() {
  clearTimeout(toastTimer);
  if (banner === toastEl.textContent) banner = "";
  toastEl.classList.remove("on");
}

function connect(hello) {
  const own = (ws = openTableSocket(BRIDGED));
  ws.onopen = () => send("system", "hello", hello);
  ws.onmessage = (ev) => {
    if (ws !== own) return; // an older socket's last words: this window has moved on to a newer one
    const m = JSON.parse(ev.data);
    if (m.ch === "system") {
      const resolve = m.seq !== undefined && pending.get(m.seq);
      if (resolve) {
        pending.delete(m.seq);
        resolve(m.type === "ack" || m.type === "welcome" ? { ok: true, payload: m.payload } : { ok: false, reason: m.payload?.reason ?? m.payload?.message });
      }
      if (m.type === "welcome") {
        game?.store?.reconnected(); // a game still shown may have missed changes to its data on the table (D-302)
        me = m.payload.playerId;
        if (REMOTE) try { localStorage.setItem(`gametable.remote.${params.get("inv") ?? ""}.player`, me); } catch {} // the remote board turns to this seat
        if (m.payload.sessionToken) storage.set(m.payload.sessionToken);
        retry = 0;
        banner = "";
        if (toastEl.textContent === NO_TABLE) hideToast(); // (not true any more)
        // Keep the join code out of the address bar and history. (Through the service this page is a frame: its
        // address is not shown, and it says which page carries it.)
        if (joinToken && !ANYWHERE) history.replaceState(null, "", "/deck/");
      } else if (m.type === "replaced") {
        replaced = true;
      } else if (m.type === "removed") {
        removed = true;
        removedReason = m.payload?.reason ?? "";
        leftGame = !!(state && (state.phase === "active" || state.phase === "paused"));
        storage.clear();
      } else if (m.type === "error" || m.type === "reject") {
        const msg = m.payload.message ?? m.payload.reason;
        if (m.payload.status === 403) {
          storage.clear();
          me = null;
          // The deck beside the board (D-175) takes a seat with the table key, not a QR code: a session saved from an
          // earlier run that the table no longer knows just goes, and the name form shows without a warning (D-218).
          banner = BOARD && hello.sessionToken ? "" : msg;
          // Through the service (D-405) a refused code is an old QR code: the page says so, with nothing to type.
          if (ANYWHERE && !hello.sessionToken && m.payload.code !== "board-deck") (oldCode = true), (banner = "");
          // Played from the board (switched on after this page asked, D-397): the page that says so, looking again.
          if (m.payload.code === "board-deck" && !BOARD && !REMOTE && joinToken) {
            banner = "";
            noSeat = msg;
            boardOnly = true;
            watchSeat();
          }
        } else if (!me && (m.payload.code === "name-taken" || m.payload.code === "name-invalid" || (m.payload.code === "no-seat" && seatHeld && !REMOTE))) {
          joinError = msg; // the form stays, with the reason under the name (D-148)
          const el = body.querySelector("#join-error");
          if (el) el.textContent = msg;
          if (m.payload.code === "no-seat") void checkSeat(); // the seat may not wait for anybody any more
        } else if (m.payload.code === "no-seat") {
          // Taken by someone else just now (D-129): say why, and look again. A remote player's invite page shows it.
          if (REMOTE) banner = msg;
          else {
            noSeat = msg;
            boardOnly = false;
            watchSeat();
          }
        } else if (!resolve) toast(msg);
      }
      // An answer that only settles a request changes nothing shown here: its caller acts on it, and the welcome is
      // followed at once by the lobby state, which renders. Errors, removals and replacements render below.
      if (resolve && (m.type === "ack" || m.type === "reject" || m.type === "welcome")) return;
    } else if (m.ch === "lobby" && m.type === "state") {
      const unready = state?.phase === "ready" && self() && self().seat !== null && !self().ready;
      state = m.payload;
      if (unready && state.phase === "active" && self()) toast("The game was started at the table"); // (D-499)
      if (!removed && self()) myName = self().name;
      // The name the player gave, as the table took it (trimmed, cut to its length).
      if (keepName && !removed && self()) (ownName.set(self().name), (keepName = false));
      if (state.phase !== "active" && state.phase !== "paused") gameMsg = null;
      phoneRests(!!state.boardResting);
    } else if (m.ch === "store" && m.type === "changed") {
      game?.store?.changed(m.payload); // the game's data on the table changed (D-302)
    } else if (m.ch === "game" && m.type === "timers") {
      // The game's clock went on after the board showed an AI player's move (D-396): the countdowns from now.
      if (!gameMsg) return;
      gameMsg = { ...gameMsg, timers: m.payload.timers ?? {}, now: m.payload.now, receivedAt: Date.now() };
    } else if (m.ch === "game" && m.type === "view") {
      gameMsg = { ...m.payload, receivedAt: Date.now() };
      // When it becomes this player's turn the game's tab comes to the front (D-123).
      const myTurn = !!m.payload.view?.myTurn;
      if (myTurn && !wasMyTurn) tab = "game";
      wasMyTurn = myTurn;
      if (navigator.vibrate && m.payload.view?.myTurn && !m.payload.events?.length) navigator.vibrate(60);
    }
    render();
  };
  ws.onclose = (ev) => {
    if (ws !== own) return; // an older socket closing (replaced by this window's newer one) changes nothing
    for (const r of pending.values()) r({ ok: false, reason: "connection lost" });
    pending.clear();
    if (removed || ev.code === 4003) return render();
    if (replaced || ev.code === 4009) return ((replaced = true), render());
    const token = storage.get();
    if (!token) return render();
    banner = "Reconnecting…";
    render();
    setTimeout(() => connect({ sessionToken: token }), Math.min(5000, 500 * 2 ** retry++));
  };
}

// ---------- layout: a header that re-renders freely, and a body the game module owns ----------

app.innerHTML = `<div id="top"></div><div id="table" class="table-tab" role="tabpanel" aria-labelledby="tab-table"></div><div id="body" role="tabpanel"></div>`;
const top = app.querySelector("#top");
const tablePanel = app.querySelector("#table");
// The header and the table tab are written only when their markup changes: every game message renders, and most leave
// them as they were.
const written = new WeakMap();
const put = (el, markup) => {
  if (written.get(el) === markup) return;
  written.set(el, markup);
  el.innerHTML = markup;
};
const body = app.querySelector("#body");

// During a game (D-123) the header is a slim tab bar: the player's own tab (colour, name, seat) opens what the header
// used to show plus everyone at the table, Rules and the terms; the game's tab holds the game's deck, which stays mounted
// while the other tab is open. Outside a game the deck has the full header as before.
let tab = "game";
let wasMyTurn = false;

function self() {
  return state?.players.find((p) => p.id === me);
}

function renderTop() {
  if (!me || !state || removed) return;
  const p = self();
  const inGame = !!(gameMsg && (state.phase === "active" || state.phase === "paused"));
  document.body.classList.toggle("in-game", inGame);
  const pause = state.phase === "paused" ? state.pause : null;
  const paused = !pause
    ? ""
    : pause.reason === "ai"
      ? `<div class="banner">Waiting for ${esc(pause.ai?.name ?? "an AI player")}, who is still thinking. The board can make it move now.</div>`
      : pause.reason === "exchange"
      ? `<div class="banner">The game holds: ${esc(pause.exchange?.name ?? "a player")} is being exchanged on the board. It goes on when that window is closed.</div>`
      : `<div class="banner">Waiting for ${esc((pause.players ?? []).map((w) => w.name).join(" and ") || "a player")} to come back. ${esc((pause.players ?? [])[0]?.text ?? "")}</div>`; // "player"
  const banners = paused;
  const plain = document.createElement("template");
  plain.innerHTML = paused;
  say(paused ? plain.content.textContent : inGame && gameMsg.view?.myTurn ? "It's your turn." : "");
  if (inGame) {
    const color = p?.seat == null ? null : colorOf(p.seat);
    put(top, `${banners}<div class="tabs" role="tablist" aria-label="Deck">
      <button type="button" role="tab" id="tab-table" data-tab="table" aria-selected="${tab === "table"}" aria-controls="table">
        ${color ? `<span class="pdot" style="background:${color}" aria-hidden="true"></span>` : ""}<span class="tab-name">${esc(p?.name ?? "")}</span>${p?.seat == null ? "" : `<span class="tab-seat">${esc(seatBadge(state.seatEdges, p.seat))}</span>`}</button>
      <button type="button" role="tab" id="tab-game" data-tab="game" aria-selected="${tab === "game"}" aria-controls="body">${esc(state.game?.name ?? "Game")}</button></div>`);
    body.setAttribute("aria-labelledby", "tab-game");
    put(tablePanel, tab === "table" ? `${whoHtml(p, true)}<div class="card list"><div class="eyebrow" style="margin-bottom:6px">At the table</div>${playersHtml()}</div>
      ${p?.seat != null ? leaveHtml(true) : ""}
      <div class="center"><a href="/deck/terms.html" data-terms class="faint">Terms of service</a></div>` : "");
  } else {
    tab = "game";
    put(tablePanel, "");
    put(top, `${banners}${whoHtml(p, false)}
    ${p?.seat != null ? "" : `<div class="card muted">No seat yet. You'll get one when a seat opens.</div>`}`);
  }
  tablePanel.hidden = !(inGame && tab === "table");
  body.style.display = inGame && tab === "table" ? "none" : "";
}

/**
 * The player's name, the Rules button and the seat badge: the header outside a game, the top of the own tab in one.
 * *Change name* (outside a game) has a row of its own under the name (D-156), so a 12-character name keeps its room
 * on a narrow deck, such as a remote player's deck window.
 */
function whoHtml(p, inGame) {
  const rules = state.game?.howToPlay ? `<button type="button" class="rules-btn" data-rules aria-haspopup="dialog">Rules</button>` : "";
  const rename = inGame || p?.kind !== "human" ? "" : `<button type="button" class="rules-btn" data-rename aria-haspopup="dialog">Change name</button>`;
  // Before a game is chosen, leaving sits beside Change name (D-245); with a game chosen the Ready screen has it.
  const leaveBtn = rename && !state.game && p?.seat != null ? `<button type="button" class="rules-btn" data-leave="table">Leave</button>` : "";
  // Outside a game both buttons go under the name; in a game Rules stays beside it (no Change name there).
  const below = rename ? `<div class="who-actions">${rename}${leaveBtn}${rules}</div>` : "";
  return `<div class="who"><div><div class="eyebrow">${esc(state.tableName)}${inGame ? ` · ${esc(state.game?.name)}` : ""}</div><h1>${esc(p?.name ?? "")}</h1></div>
      <div class="who-side">${below ? "" : rules}${p?.seat == null ? "" : seatBadgeHtml(p)}</div></div>${below}`;
}

function setTab(t) {
  if (tab === t) return;
  tab = t;
  renderTop();
  if (t === "game") window.scrollTo(0, 0);
}

// ---------- game rules (D-099): the chosen game's how-to-play.md in a modal, with this table's settings on top ----------

const rulesCache = new Map(); // url -> markdown
let rulesOpen = null; // the open modal element

for (const el of [top, tablePanel]) {
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-rules]")) void openRules();
    if (e.target.closest("[data-rename]")) openRename(e.target.closest("[data-rename]"));
    const lv = e.target.closest("[data-leave]");
    if (lv) void leave(lv.dataset.leave === "game");
    const t = e.target.closest("[data-tab]");
    if (t) setTab(t.dataset.tab);
    const terms = e.target.closest("a[data-terms]");
    if (terms) {
      e.preventDefault();
      void openTerms(terms);
    }
  });
}

/**
 * A sheet over the phone (D-099, D-108): a title, ✕ top right and a scrolling body; no Close button at the bottom (D-434),
 * the body has the room. Closed by ✕, the backdrop or Escape. Returns the body element, or null if a sheet is already open.
 */
function openSheet(eyebrow, title, label, back) {
  if (rulesOpen) return null;
  const modal = document.createElement("div");
  modal.className = "rules-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", label);
  modal.innerHTML = `<div class="rules-sheet"><div class="rules-head"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div>
      <button type="button" class="rules-close" data-close aria-label="Close">✕</button></div>
    <div class="rules-body"><p class="muted">Loading…</p></div></div>`;
  document.body.appendChild(modal);
  document.body.classList.add("modal-open");
  rulesOpen = modal;
  const close = () => {
    modal.remove();
    document.body.classList.remove("modal-open");
    document.removeEventListener("keydown", onKey);
    rulesOpen = null;
    back?.focus();
  };
  const onKey = (e) => e.key === "Escape" && close();
  document.addEventListener("keydown", onKey);
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
  });
  modal.querySelector(".rules-close").focus();
  return modal;
}

/**
 * Played from the board (D-367): the table's touchscreen has no keyboard of its own, and this deck sits in a frame beside
 * the board, so a name is typed on the board's name keyboard (D-148). A tap on the field opens it there (through
 * play.html); its "Use this name" fills the field and submits the form here, where a refusal shows as usual. `now` opens
 * it at once. A real keyboard still types into the field.
 */
function boardNameKeys(input, form, now = false) {
  input.inputMode = "none";
  const ask = () => window.parent.postMessage({ type: "gt-name-pad", name: input.value }, location.origin);
  input.addEventListener("click", ask);
  const onPad = (e) => {
    if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== "gt-name-pad-done") return;
    if (form.isConnected && (input.value = String(e.data.name ?? ""))) form.requestSubmit();
  };
  addEventListener("message", onPad);
  // Once the field is gone (saved, typed on a real keyboard, the sheet closed), the board's keyboard closes too.
  const gone = new MutationObserver(() => {
    if (form.isConnected) return;
    gone.disconnect();
    removeEventListener("message", onPad);
    window.parent.postMessage({ type: "gt-name-pad-close" }, location.origin);
  });
  gone.observe(document.body, { childList: true, subtree: true });
  if (now) ask();
}

/** Change name (D-148): this player's own, between games; refused with the reason if it is taken at the table. */
function openRename(back) {
  const me_ = self();
  const modal = openSheet(state.tableName, "Change name", "Change name", back);
  if (!modal || !me_) return;
  modal.classList.add("top"); // the field in the top third, clear of a phone's keyboard (D-245)
  const bodyEl = modal.querySelector(".rules-body");
  bodyEl.innerHTML = `<form id="rename" style="display:flex;flex-direction:column;gap:12px">
    <input type="text" name="name" maxlength="12" autocomplete="nickname" value="${esc(me_.name)}">
    <div class="join-error" role="alert"></div>
    <button class="primary big" type="submit">Save</button>
    <div class="faint" style="font-size:.8em">Up to 12 characters; each name once at a table.</div></form>`;
  const input = bodyEl.querySelector("input");
  const form = bodyEl.querySelector("#rename");
  if (BOARD) boardNameKeys(input, form, true);
  input.focus();
  input.select();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await send("lobby", "rename", { name: input.value });
    if (r.ok) {
      // kept for the next time (D-307): at once as typed (the table's message with the new name may be here already),
      // then as the table has it with its next message
      ownName.set(input.value.trim().slice(0, 12));
      keepName = true;
      modal.querySelector("[data-close]").click();
    } else bodyEl.querySelector(".join-error").textContent = r.reason;
  });
}

async function fetchText(url) {
  let md = rulesCache.get(url);
  if (md === undefined) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    md = await r.text();
    rulesCache.set(url, md);
  }
  return md;
}

async function openRules() {
  const g = state?.game;
  if (!g?.howToPlay) return;
  const modal = openSheet("How to play", g.name, `How to play ${g.name}`, app.querySelector("[data-rules]"));
  if (!modal) return;
  const shown = (g.settingsShown ?? []).filter((s) => s.value !== undefined);
  const settings = shown.length
    ? `<div class="rules-settings"><div class="eyebrow">At this table</div><table>${shown
        // The game's setting groups (D-436): a short heading row where the group changes. A choice reads as its label,
        // a switch On or Off, in the text's own font; numbers stay in the mono font.
        .map((s, i) => `${s.group && s.group !== shown[i - 1]?.group ? `<tr class="group-head ${i ? "" : "first"}"><th colspan="2">${esc(s.group)}</th></tr>` : ""}<tr><td>${esc(s.label)}</td>${s.text !== undefined || typeof s.value === "boolean" ? `<td class="word">` : "<td>"}${esc(s.text ?? (typeof s.value === "boolean" ? (s.value ? "On" : "Off") : s.value))}</td></tr>`)
        .join("")}</table></div>`
    : "";
  try {
    const md = await fetchText(g.howToPlay);
    const base = g.howToPlay.replace(/[^/]*$/, ""); // "/games/<id>/": images come from the game's own assets/
    const { title, html } = renderRules(md, base);
    if (title) modal.querySelector(".rules-head h2").innerHTML = title;
    modal.querySelector(".rules-body").innerHTML = settings + `<div class="md">${html}</div>`;
    zoomPictures(modal.querySelector(".md"));
  } catch {
    modal.querySelector(".rules-body").innerHTML = settings + `<p class="muted">The rules could not be loaded. Try again in a moment.</p>`;
  }
}

/**
 * A picture in the rules, tapped, shows large over everything; a second tap anywhere closes it (D-372). Not a
 * picture inside a link (the link goes on). Escape closes it too.
 */
function zoomPictures(md) {
  md?.addEventListener("click", (e) => {
    const img = e.target.closest?.("img");
    if (!img || img.closest("a")) return;
    e.stopPropagation();
    const o = document.createElement("div");
    o.className = "rules-zoom";
    o.setAttribute("role", "dialog");
    o.setAttribute("aria-label", img.alt ? `${img.alt}, enlarged. Tap to close.` : "Picture, enlarged. Tap to close.");
    const big = document.createElement("img");
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    o.appendChild(big);
    const close = () => (o.remove(), removeEventListener("keydown", onKey, true));
    const onKey = (k) => k.key === "Escape" && (k.stopPropagation(), close());
    o.addEventListener("click", (c) => (c.stopPropagation(), close()));
    addEventListener("keydown", onKey, true);
    document.body.appendChild(o);
  });
}

// The terms of service in the same kind of sheet (D-108), not a page of their own: no "Back" that might go nowhere.
// The deck back in this window (D-133): reconnect with the saved session, which moves the deck away from the other one.
body.addEventListener("click", (e) => {
  if (!e.target.closest("[data-action=deck-here]")) return;
  if (ws && ws.readyState <= 1) return; // a second tap while this window's deck is already connecting or open
  const token = storage.get();
  replaced = false;
  if (!token) return render();
  retry = 0;
  connect({ sessionToken: token });
});
document.querySelector("footer a[data-terms]")?.addEventListener("click", (e) => {
  e.preventDefault();
  void openTerms(e.currentTarget);
});
async function openTerms(back) {
  const modal = openSheet("Game Table", "Terms of service", "Terms of service", back);
  if (!modal) return;
  try {
    const { html } = renderRules(await fetchText("/shared/terms.md"), "/shared/");
    modal.querySelector(".rules-body").innerHTML = `<div class="md">${html}</div>`;
  } catch {
    modal.querySelector(".rules-body").innerHTML = `<p class="muted">The terms could not be loaded. Try again in a moment.</p>`;
  }
}

/**
 * The seat badge in the player's colour (D-101), the same colour as the frame of their plate on the board (a game's
 * own colour from the board's settings (D-106), else the seat's), with near-black or white letters, whichever contrasts more.
 */
function seatBadgeHtml(p) {
  const color = colorOf(p.seat);
  const title = esc(seatTitle(state.seatEdges, p.seat));
  return `<div class="badge" style="background:${color};color:${inkOn(color)}" title="${title}, your colour" aria-label="${title}">${esc(seatBadge(state.seatEdges, p.seat))}</div>`;
}

/** A seated player's colour (D-106), as the board shows it. */
const colorOf = (seat) => playerColor({ players: state.players }, seat);

/** The seat as compass initials for the badge beside the name (D-093): "NE", "S". */
const seatBadge = (edges, seat) => seatName(edges, seat).replace(/(north|south|east|west)/g, (w) => w[0]).toUpperCase();

/** Out of the game's layout and its tabs, so that what the page says instead shows (D-158, D-489). */
function leaveGameView() {
  closeGame();
  put(top, "");
  tablePanel.hidden = true;
  put(tablePanel, "");
  body.style.display = "";
  document.body.classList.remove("in-game");
}

function render() {
  if (replaced) {
    leaveGameView();
    body.innerHTML = `<div class="card center"><h1>Your deck is open in another window</h1><p class="muted">Each player has one deck at a time, so a move is never made twice.</p><button class="primary" type="button" data-action="deck-here">Use this window</button></div>`;
    return;
  }
  if (removed) {
    leaveGameView();
    // Why: left from this phone (D-158), the seat exchanged for someone else (D-159), or removed on the board.
    const [title, text] =
      removedReason === "board"
        ? ["You play from the board now", "Your place at the table continues on the board (a developer setting). Scan the QR code again once it is switched off."]
        : removedReason === "replaced"
        ? ["Your seat went to someone else", REMOTE ? "Another player took over your seat. You keep watching the board; the table can give you a seat again." : `Another player took over your seat in this game. Scan the QR code on the board to join again; if an AI player took it, join ${myName ? `as ${esc(myName)}` : "with the same name"} to get it back.`]
        : removedReason === "left" && leftGame
          ? ["You left the game", REMOTE ? "Ask the table for a new invite to play again." : "Scan the QR code on the board to join the next game."]
          : [removedReason === "evicted" ? "You were removed from the table" : "You left the table", REMOTE ? "Ask the table for a new invite to join again." : "Scan the QR code on the board to join again. During a game, the board shows it under Settings › Show join code."];
    // Beside the board (D-175) there is no QR code to scan: a button takes a seat again.
    // With the name this deck had, the seat an AI player took over comes back with it (D-222).
    body.innerHTML = `<div class="card center"><h1>${title}</h1><p class="muted">${BOARD ? (myName ? `You can take your seat back as ${esc(myName)} from here.` : "You can take a seat again from here.") : text}</p>${BOARD ? `<button class="primary big" type="button" data-board-again>${myName ? "Take your seat back" : "Take a seat again"}</button>` : ""}</div>`;
    body.querySelector("[data-board-again]")?.addEventListener("click", () => {
      try {
        if (myName) sessionStorage.setItem(AGAIN_KEY, myName);
      } catch {}
      location.reload();
    });
    return;
  }
  if (!me) {
    if (game) leaveGameView(); // the table no longer knows this deck
    return renderJoin();
  }
  if (!state) return void (body.innerHTML = `<p class="muted center">Connecting…</p>`);
  renderTop();
  const playing = state.phase === "active" || state.phase === "paused";
  if (playing && gameMsg) return void showGame();
  closeGame();
  if (playing) {
    body.innerHTML = `<div class="card muted">A game of ${esc(state.game?.name ?? "")} is running. You can play from the next game.</div>`;
    return;
  }
  body.innerHTML = renderLobby(self());
  body.querySelector("#ready")?.addEventListener("click", () => send("lobby", "ready", { ready: !self()?.ready }));
  body.querySelector("[data-leave]")?.addEventListener("click", () => void leave(false));
}

/**
 * No code, or one that is not current (D-309): say so kindly, and take the code the board shows now, typed here. The
 * phone's own camera scans the board's QR code in one step, so the page only says that; a page on the table's plain
 * address may not open the camera itself.
 */
function renderCode() {
  if (ANYWHERE) {
    // Through the game service (D-405) there is nothing to type: the 4 digits and Request to join work on the table's
    // own network only. The board's QR code brings the phone back.
    if (body.querySelector("#code-old")) return;
    body.innerHTML = `<div id="code-old" class="card center"><div class="eyebrow">Game Table</div><h1>This code is no longer current</h1>
      <p class="muted">The table restarted or made a new code since this one was shown. Scan the QR code the board shows now.</p>
      <p class="faint" style="font-size:.85em">During a game, the board shows it under Settings › Show join code.</p></div>`;
    return;
  }
  watchAsk();
  if (body.querySelector("#code")) return;
  // The code has 4 digits (D-379): the phone's number pad. Locked out after wrong codes, the reason shows instead.
  const stale = oldCode && !codeNote;
  body.innerHTML = `<div><div class="eyebrow">Game Table</div><h1>${stale ? "This code is no longer current" : "Join the table"}</h1></div>
    <form id="code" class="card" style="display:flex;flex-direction:column;gap:14px">
      <p class="muted" style="margin:0">${stale ? "The table restarted or made a new code since this one was shown. " : ""}Type the 4 digits the board shows now, at the end of the address under its QR code.</p>
      <input type="text" name="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="0000" aria-label="The 4 digits the board shows" style="letter-spacing:.3em;font-family:var(--mono);text-align:center;font-size:1.4em">
      <div id="code-error" class="join-error" role="alert">${esc(codeNote)}</div>
      <button class="primary big" type="submit">Join</button>
      <div class="ask-or" hidden>or</div>
      <button class="big" type="button" id="ask-join" hidden>Request to join</button>
      <div class="faint" style="font-size:.8em">Or scan the QR code on the board again with your camera. During a game, the board shows it under Settings › Show join code.</div>
    </form>`;
  if (askOpen) showAskButton(true);
  body.querySelector("#ask-join").addEventListener("click", (e) => openAsk(e.currentTarget));
  body.querySelector("#code").addEventListener("submit", async (e) => {
    e.preventDefault();
    const error = body.querySelector("#code-error");
    const code = String(new FormData(e.target).get("code") ?? "").replace(/\D/g, "");
    if (code.length !== 4) return void (error.textContent = "Type the 4 digits the board shows.");
    error.textContent = "";
    try {
      const r = await fetch(`/j/${encodeURIComponent(code)}/seat`, { cache: "no-store" });
      if (r.status === 403) return void (error.textContent = "That is not the board's current code. Check it and try again.");
      if (r.status === 429) return void (error.textContent = (await r.json().catch(() => ({}))).error ?? "Too many wrong codes; wait a few minutes.");
      if (!r.ok) throw new Error(String(r.status));
      location.href = `/j/${encodeURIComponent(code)}`; // as the QR code would: the page opens again with this code
    } catch {
      error.textContent = "The table did not answer. Try again in a moment.";
    }
  });
}

// ---------- request to join (D-379) ----------
/**
 * A phone without the code asks the board instead: *Request to join* under Join, only while the table is in the lobby
 * with a seat free for a new player (the page asks every few seconds, as for "no free seat"). Its sheet takes the
 * name (the kept or suggested one, D-307/D-244), checked with the table as it is typed; Request asks the board "Let
 * <name> join the board?". Yes: the table seats the player as the code would and hands this page the session, and the
 * deck opens as after a join. No, no answer in time, or the lobby closing: said, and OK goes back to the code screen.
 */
let askOpen = false;
let askTimer = null;
function watchAsk() {
  if (askTimer || BRIDGED || BOARD) return;
  void refreshAsk();
  askTimer = setInterval(() => (me || !body.querySelector("#code") ? (clearInterval(askTimer), (askTimer = null)) : refreshAsk()), 4000);
}
async function refreshAsk() {
  try {
    const r = await fetch("/join-requests/check", { cache: "no-store" });
    const b = r.ok ? await r.json() : { open: false };
    if (b.name) suggested = b.name;
    askOpen = !!b.open;
  } catch {
    // offline for a moment: keep what we know
  }
  showAskButton(askOpen);
}
function showAskButton(on) {
  for (const el of body.querySelectorAll("#ask-join, #code .ask-or")) el.hidden = !on;
}

function openAsk(back) {
  if (rulesOpen) return;
  const modal = document.createElement("div");
  modal.className = "rules-modal top ask-sheet"; // the field at the top, clear of a phone's keyboard (D-245)
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Request to join");
  modal.innerHTML = `<div class="rules-sheet"><div class="rules-head"><div><div class="eyebrow">Game Table</div><h2>Request to join</h2></div>
      <button type="button" class="rules-close" data-close aria-label="Cancel">✕</button></div>
    <div class="rules-body"></div></div>`;
  document.body.appendChild(modal);
  document.body.classList.add("modal-open");
  rulesOpen = modal;
  const bodyEl = modal.querySelector(".rules-body");
  let secret = null; // the request, once made
  let poll = null;
  let checkSeq = 0;
  let checkTimer = null;
  let closed = false; // Cancel came while the request was on its way: it is taken back once it arrives (D-384)
  /** The sheet goes, and with it what it does on its own: its checks, its asking, its keys. */
  const dismiss = () => {
    closed = true;
    secret = null;
    clearInterval(poll);
    clearTimeout(checkTimer);
    modal.remove();
    document.body.classList.remove("modal-open");
    document.removeEventListener("keydown", onKey);
    rulesOpen = null;
  };
  const close = () => {
    if (secret) void fetch(`/join-requests/${secret}`, { method: "DELETE" }).catch(() => {}); // taken back
    dismiss();
    back?.isConnected && back.focus();
    void refreshAsk();
  };
  const onKey = (e) => e.key === "Escape" && close();
  document.addEventListener("keydown", onKey);
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
  });

  // 1. The name, checked with the table as it is typed: Request only for a name the table would take.
  bodyEl.innerHTML = `<form id="ask" style="display:flex;flex-direction:column;gap:12px">
      <p class="muted" style="margin:0">The board asks the people at the table to let you in.</p>
      <input type="text" name="name" maxlength="12" autocomplete="nickname" placeholder="Your name" aria-label="Your name" value="${esc(ownName.get() || suggested)}">
      <div id="ask-error" class="join-error" role="alert"></div>
      <div class="ask-actions"><button type="button" class="big" data-close>Cancel</button><button type="submit" class="primary big" disabled>Request</button></div>
      <div class="faint" style="font-size:.8em">Up to 12 characters; each name once at a table.</div></form>`;
  const form = bodyEl.querySelector("#ask");
  const input = form.querySelector("input");
  const submit = form.querySelector("button[type=submit]");
  const error = form.querySelector("#ask-error");
  const check = async () => {
    const mine = ++checkSeq;
    const name = input.value;
    if (!name.trim()) {
      submit.disabled = true;
      error.textContent = "Type your name first.";
      return;
    }
    try {
      const r = await fetch(`/join-requests/check?name=${encodeURIComponent(name)}`, { cache: "no-store" });
      const b = await r.json();
      if (mine !== checkSeq) return; // a later keystroke asked again
      const why = !r.ok ? b.error : !b.open ? b.reason : b.nameError;
      submit.disabled = !!why;
      error.textContent = why ?? "";
    } catch {
      if (mine !== checkSeq) return;
      submit.disabled = true;
      error.textContent = "The table did not answer. Try again in a moment.";
    }
  };
  input.addEventListener("input", () => {
    submit.disabled = true; // until the table says the new name is free
    checkSeq++; // an answer still on its way is about the name as it was
    clearTimeout(checkTimer);
    checkTimer = setTimeout(check, 250);
  });
  void check();
  input.focus();
  input.select();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    checkSeq++; // a check still on its way must not overwrite the request's answer
    clearTimeout(checkTimer);
    const name = input.value;
    try {
      const r = await fetch("/join-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, timeZone: phoneTimeZone() }), cache: "no-store" });
      const b = await r.json();
      if (closed) return void (r.status === 201 && fetch(`/join-requests/${b.request}`, { method: "DELETE" }).catch(() => {}));
      if (r.status !== 201) {
        error.textContent = b.error ?? "The table did not take the request.";
        submit.disabled = false;
        return;
      }
      secret = b.request;
      waiting(b.name, b.position);
      poll = setInterval(follow, 1500);
    } catch {
      if (closed) return;
      error.textContent = "The table did not answer. Try again in a moment.";
      submit.disabled = false;
    }
  });

  // 2. Waiting for the board's answer.
  const waiting = (name, position) => {
    const place = position > 0 ? `${position} ${position === 1 ? "phone asks" : "phones ask"} before you; the board answers them first.` : "Someone at the board answers Yes or No.";
    const html = `<div id="ask-wait" style="display:flex;flex-direction:column;gap:12px">
      <div class="muted">Asking the board:</div><div class="ask-question">Let ${esc(name)} join the board?</div>
      <div class="muted" id="ask-place">${esc(place)}</div>
      <button type="button" class="big" data-close>Cancel request</button></div>`;
    if (bodyEl.dataset.html !== html) bodyEl.innerHTML = bodyEl.dataset.html = html;
  };
  const follow = async () => {
    if (!secret) return;
    let r;
    try {
      r = await fetch(`/join-requests/${secret}`, { cache: "no-store" });
    } catch {
      return; // offline for a moment: ask again
    }
    if (!secret) return;
    const b = await r.json().catch(() => ({}));
    if (r.status === 404) return done("The request ended", b.error ?? "The table no longer knows this request.");
    if (!r.ok) return;
    if (b.status === "waiting") return waiting(b.name, b.position);
    if (b.status === "accepted") return seated(b);
    if (b.status === "declined") return done("Your request was declined", "Ask someone at the table for the code, or scan the QR code on the board.", "ask-declined");
    if (b.status === "expired") return done("Nobody answered", b.message);
    return done("You can't join this way now", b.message);
  };
  // 3a. Yes: the session is this phone's, as after a join with the code; the deck opens.
  const seated = (b) => {
    dismiss();
    storage.set(b.sessionToken);
    keepName = b.name !== suggested; // kept on this phone, unless it is the table's proposal (D-307)
    clearInterval(askTimer);
    askTimer = null;
    banner = "";
    body.innerHTML = `<p class="muted center">Taking your seat…</p>`;
    connect({ sessionToken: b.sessionToken });
  };
  // 3b. No, no answer, or the lobby closed: said, and OK goes back to the code screen.
  const done = (title, text, id = "ask-done") => {
    secret = null;
    clearInterval(poll);
    bodyEl.dataset.html = "";
    bodyEl.innerHTML = `<div id="${id}" class="ask-done" style="display:flex;flex-direction:column;gap:12px">
      <div class="ask-question">${esc(title)}</div><div class="muted">${esc(text)}</div>
      <button type="button" class="primary big" data-close>OK</button></div>`;
    bodyEl.querySelector("button").focus();
  };
}

function renderJoin() {
  put(top, banner ? `<div class="banner" role="alert">${esc(banner)}</div>` : "");
  const saved = storage.get();
  if (BOARD && againName && !ws) {
    connect({ boardKey: boardKey(), name: againName });
    joinError = "";
    againName = "";
    body.innerHTML = `<p class="muted center">Taking your seat back…</p>`;
    return;
  }
  if (saved && !ws) {
    connect({ sessionToken: saved });
    body.innerHTML = `<p class="muted center">Reconnecting…</p>`;
    return;
  }
  if (REMOTE) {
    if (!ws || ws.readyState > 1) {
      if (!banner) connect({ name: remoteName });
      body.innerHTML = banner ? `<div class="card center"><h1>Could not join</h1><p class="muted">${esc(banner)}</p></div>` : `<p class="muted center">Taking a seat…</p>`;
    }
    return;
  }
  if ((!joinToken || oldCode) && !BOARD) return renderCode();
  if (noSeat) {
    // No free seat (D-129): instead of the name form, why not and what would help; the page looks again by itself.
    if (body.querySelector("#no-seat")?.dataset.msg === noSeat) return;
    body.innerHTML = `<div id="no-seat" class="card center"><div class="eyebrow">Game Table</div><h1>${boardOnly ? "Played from the board" : "No free seat"}</h1>
      <p class="muted">${esc(noSeat)}</p><p class="faint" style="font-size:.85em">This page checks again by itself.</p></div>`;
    body.querySelector("#no-seat").dataset.msg = noSeat;
    return;
  }
  if (body.querySelector("#join")) return;
  body.innerHTML = `<div><div class="eyebrow">Game Table</div><h1>What should we call you?</h1></div>
    <form id="join" class="card" style="display:flex;flex-direction:column;gap:14px">
      <input type="text" name="name" maxlength="12" autocomplete="nickname" placeholder="Your name" value="${esc(ownName.get() || suggested)}" autofocus>
      <div id="join-error" class="join-error" role="alert">${esc(joinError)}</div>
      <button class="primary big" type="submit">Take a seat</button>
      <div class="faint" style="font-size:.8em">No account needed. Up to 12 characters; each name once at a table.</div>
    </form>`;
  if (BOARD) {
    if (!suggested) fetchSuggested();
    boardNameKeys(body.querySelector("#join input[name=name]"), body.querySelector("#join"));
  }
  body.querySelector("#join").addEventListener("submit", (e) => {
    e.preventDefault();
    // A second tap while the first one's answer is on its way (D-483): two joins would take the name from oneself.
    if (ws && ws.readyState <= 1 && Date.now() - joinedAt < 8000) return;
    joinedAt = Date.now();
    ws?.close();
    banner = "";
    joinError = "";
    body.querySelector("#join-error").textContent = "";
    const name = new FormData(e.target).get("name");
    // A name the player chose is kept on this phone once the table has taken it; the table's proposal never is.
    keepName = String(name ?? "").trim() !== "" && name !== suggested;
    connect(BOARD ? { boardKey: boardKey(), name } : { joinToken, name, timeZone: phoneTimeZone() });
  });
}

/** "Leave the game" (D-158): on the Ready screen and the result (leaves the table, D-278) and on the own tab during a game. */
function leaveHtml(inGame) {
  return `<div class="leave-row"><button type="button" class="big leave-btn" data-leave="${inGame ? "game" : "table"}">Leave the game</button></div>`;
}

/** A yes/no question in a sheet (D-158); resolves true for the confirming button. */
function confirmSheet(title, text, yes) {
  return new Promise((resolve) => {
    const modal = openSheet(state.tableName, title, title);
    if (!modal) return resolve(false);
    modal.querySelector(".rules-body").innerHTML = `<p>${esc(text)}</p>`;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "big";
    closeBtn.dataset.close = "";
    closeBtn.textContent = "Stay";
    modal.querySelector(".rules-sheet").append(closeBtn);
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "big leave-confirm";
    ok.textContent = yes;
    closeBtn.before(ok);
    let answer = false;
    ok.addEventListener("click", () => {
      answer = true;
      closeBtn.click();
    });
    new MutationObserver((_, obs) => {
      if (!modal.isConnected) (obs.disconnect(), resolve(answer));
    }).observe(document.body, { childList: true });
  });
}

async function leave(inGame) {
  // A remote player keeps watching the board after leaving (D-168, D-170); the table can let them play again.
  const text = REMOTE
    ? inGame
      ? "You leave this game and keep watching the board. Your seat waits there; the table can hand it to someone else, or back to you."
      : "You leave the table and keep watching the board. The table can let you play again; close the window to leave altogether."
    : inGame
      ? "You leave this game. Your seat waits on the board: scan the QR code again with your name to come back to it, or the table hands it to someone else."
      : "You leave the table. To play again, scan the QR code on the board.";
  if (await confirmSheet("Leave the game?", text, "Leave the game")) send("lobby", "leave", {});
}

/** "south" → "South", "southwest" → "Southwest": a seat's place at the table, as the list shows it (D-254). */
const placeName = (edges, seat) => {
  const n = seatName(edges, seat);
  return n ? n[0].toUpperCase() + n.slice(1) : "";
};

/**
 * Everyone at the table with their colour and place (D-104, D-254): a dot and the name in that player's colour, the
 * colour of their plate on the board (no seat, no colour); one's own name in bold; the place as "South".
 */
function playersHtml() {
  return state.players
    .map((x) => {
      const c = x.seat == null ? "" : colorOf(x.seat);
      return `<div class="row"><span class="${x.id === me ? "me" : ""}"${c ? ` style="color:${c}"` : ""}><span class="pdot${x.seat == null ? " none" : ""}"${c ? ` style="background:${c}"` : ""} aria-hidden="true"></span>${esc(x.name)}</span>
      <span class="muted">${x.seat == null ? "No seat" : esc(placeName(state.seatEdges, x.seat))}${state.phase === "ready" ? (x.ready ? " · ready" : " · not ready") : ""}${x.connected ? "" : " · away"}</span></div>`;
    })
    .join("");
}

/** Why the chosen game can't start however ready everyone is, as the board says it (D-519). */
function needsHtml() {
  const needs = state.game?.needs ?? [];
  if (!needs.length) return "";
  const players = needs.some((n) => /\bplayers?\b/.test(n));
  return `<div class="ready-needs"><b>It can't start yet:</b> it ${esc(needs.join(", and "))}.${players ? " Someone scans the code on the board, or an AI player is added there." : ""}</div>`;
}

function renderLobby(p) {
  let action = `<div class="card muted">Choose a game on the board.</div>`;
  if (state.phase === "ready" && state.game) {
    action = p?.seat == null
      ? `<div class="card muted">${esc(state.game.name)} is about to start. You're not seated for this one.</div>`
      : `<div class="card"><div class="eyebrow">Up next</div><div class="display" style="font-size:1.5em;margin:4px 0 14px">${esc(state.game.name)}</div>
         <div class="ready-status ${p.ready ? "ok" : ""}"><span class="dot"></span>${p.ready ? "You are ready" : "You are not ready yet"}</div>
         ${needsHtml()}
         <button class="${p.ready ? "" : "primary"} big" id="ready">${p.ready ? "Switch to not ready" : "Switch to ready"}</button></div>`;
  } else if (state.phase === "finished" && state.resultPending) {
    // The board still shows the last moves (D-461): the result comes when it has.
    action = `<div class="card"><div class="eyebrow">The end</div><div class="display" style="font-size:1.3em;margin-top:6px">Watch the last moves on the board</div></div>`;
  } else if (state.phase === "finished" && state.summary) {
    const t = state.summary.table;
    action = `${ownResult()}<div class="card"><div class="eyebrow">Result</div><div class="display" style="font-size:1.3em;margin-top:6px">${esc(state.summary.text)}</div>
      ${t ? `<div class="summary-scroll"><table class="summary-table"><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table></div>` : ""}</div>`;
  }
  // Before a game and on its result (D-278): leaving frees the seat for the next game.
  const leaveRow = ((state.phase === "ready" && state.game) || state.phase === "finished") && p?.seat != null ? leaveHtml(false) : "";
  return `${action}<div class="card list"><div class="eyebrow" style="margin-bottom:6px">At the table</div>${playersHtml()}</div>${leaveRow}`;
}

/**
 * What a game shows a player about the end, above the result (D-470): its deck.js may export `result(summary, ctx)`, which
 * returns markup or "". Kept from the game that was just played; a page loaded after the end fetches it.
 */
const results = new Map(); // "game@version" → its result(), or null
function ownResult() {
  const g = state.game, key = g && `${g.id}@${g.version}`;
  if (!g) return "";
  if (!results.has(key)) {
    results.set(key, null);
    import(`/games/${g.id}/deck.js?v=${encodeURIComponent(g.version)}`).then((m) => { results.set(key, m.result ?? null); if (m.result) render(); }).catch(() => {});
  }
  try {
    const p = self(), seat = p?.seat ?? null;
    return results.get(key)?.(state.summary, { seat, name: p?.name ?? "", color: colorOf, prefs: g.prefs ?? {}, assetUrl: (x) => `/games/${g.id}/assets/${x}` }) ?? "";
  } catch (e) {
    console.error(e);
    return "";
  }
}

// ---------- the game's own deck UI ----------
let game = null; // { key, inst }

/**
 * How this player sees the game's board (D-151): `viewEdge`, the table edge they look from (their seat's at the table;
 * on a remote player's own board, the edge at the bottom of their screen, D-059/D-101), and `boardEdge`, the edge the
 * game faces on that board (the table's facing, or the remote board's own). With them a game can turn a map on the
 * phone the way the player sees the board: a direction on the phone is the same direction on the table.
 */
function boardView() {
  const seat = self()?.seat ?? null;
  const own = seat === null ? null : (state.seatEdges?.[seat] ?? null);
  if (REMOTE) {
    let landscape = false;
    try {
      landscape = localStorage.getItem(`gametable.remote.${params.get("inv") ?? ""}.landscape`) === "1";
    } catch {}
    const edge = own && (own === "east" || own === "west") && landscape ? "south" : (own ?? state.frontEdge ?? "south");
    return { viewEdge: edge, boardEdge: edge };
  }
  return { viewEdge: own ?? "south", boardEdge: state.gameFacing ?? "south" };
}

function info() {
  return {
    seat: gameMsg?.seat,
    me: self(),
    seatEdges: state.seatEdges ?? [],
    ...boardView(),
    players: state.players,
    seatColors: state.seatColors ?? {}, // always empty since D-159 (no seat loses its player); kept for the game UI contract
    settings: state.game?.settings ?? {},
    prefs: state.game?.prefs ?? {},
    timers: gameMsg?.timers ?? {},
    now: gameMsg?.now ?? Date.now(),
    receivedAt: gameMsg?.receivedAt ?? Date.now(),
    over: gameMsg?.over ?? false,
    // The board has shown these moves already (D-143, D-157): a game that stages moves on the phone can skip that.
    shownOnBoard: !!gameMsg?.afterBoard,
    // AI players thinking for more than a moment (D-112): { playerId, seat, since, deadline } in host time.
    aiThinking: state.aiThinking ?? [],
  };
}

const ran = new Map(); // game → the version whose files this page has
async function showGame() {
  const key = `${state.game.id}@${state.game.version}`;
  // Another version of a game this page has shown before (D-470): its styles and the files it shares with the old one stay
  // in the page, and old and new would mix. The page starts anew; the session keeps the seat.
  if ((ran.get(state.game.id) ?? state.game.version) !== state.game.version && !BRIDGED) return void location.reload();
  ran.set(state.game.id, state.game.version);
  if (!game || game.key !== key) {
    closeGame();
    game = { key, inst: null };
    const mine = game;
    body.innerHTML = "";
    let mod;
    try {
      mod = await import(`/games/${state.game.id}/deck.js?v=${encodeURIComponent(state.game.version)}`);
    } catch {
      mod = { mount: genericDeck };
    }
    results.set(key, mod.result ?? null);
    if (game !== mine) return;
    // What the game keeps on the table between games (D-302), if its manifest says `storage`.
    mine.store = state.game.storage ? gameStore((type, payload) => send("store", type, payload), state.game.id) : null;
    // A rejected intent shows its reason here, so games need not toast it themselves.
    const sendIntent = (name, payload) =>
      send("game", "intent", { name, payload }).then((r) => {
        if (!r.ok) toast(r.reason);
        return r;
      });
    // Quiet intents (D-403) one at a time per name, the newest winning; a move goes after the ones still waiting.
    const gameSend = intentSender(sendIntent, state.game.quietIntents);
    mine.inst = mod.mount(body, {
      gameId: state.game.id,
      store: mine.store?.store,
      seat: gameMsg.seat,
      send: gameSend,
      // A live gesture for the boards (the sling, D-189): fire and forget, no answer, not logged.
      gesture: (data) => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ v: 1, ch: "game", type: "gesture", payload: data }));
      },
      toast,
      vibrate: (ms = 40) => navigator.vibrate?.(ms),
      assetUrl: (p) => `/games/${state.game.id}/assets/${p}`,
    });
  }
  // A message's events go to the game once; a redraw for anything else (the lobby, the tabs) passes none, as on the
  // board, so nothing animates twice.
  if (!game.inst) return;
  const events = gameMsg.delivered ? [] : (gameMsg.events ?? []);
  gameMsg.delivered = true;
  game.inst.update(gameMsg.view, events, info());
}

// A remote player switching their board between turned and full width (D-101) changes how they see it: tell the game.
addEventListener("storage", (e) => {
  if (REMOTE && e.key?.endsWith(".landscape") && gameMsg) game?.inst?.update(gameMsg.view, [], info());
});

function closeGame() {
  if (!game) return;
  try {
    game.inst?.destroy?.();
  } catch {}
  game = null;
  body.innerHTML = "";
}

/** Fallback for games without their own deck UI. */
function genericDeck(root) {
  const pre = document.createElement("pre");
  const card = document.createElement("div");
  card.className = "card";
  card.appendChild(pre);
  root.appendChild(card);
  return { update: (view) => (pre.textContent = JSON.stringify(view, null, 2)) };
}

render();
// Joining by QR code (D-129): is there a seat? Asked before the name form, so nobody types a name for nothing.
if (joinToken && !REMOTE && !storage.get()) void checkSeat(true);
/** The deck beside the board (D-175) starts with a name too (D-245): "Player N", as a phone that scans the code. */
function fetchSuggested() {
  fetch("/suggested-name", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => {
      if (!b?.name) return;
      suggested = b.name;
      const field = body.querySelector("#join input[name=name]");
      if (field && !field.value) field.value = suggested;
    })
    .catch(() => {});
}

// ---------- resting with the board (D-328) ----------
/**
 * While the table's own board shows its screensaver, a phone at the table rests too: black, with a dim clock drifting
 * slowly across it and a line saying that the board rests. A touch brings this phone back (and does nothing else) and
 * wakes the board too (D-443: the phone says "woke", the table tells its own board, which wakes as if touched); when
 * the board wakes, every phone does. Should the board stay dark (it didn't hear), this phone rests again after a minute
 * without a touch here. A remote player's phone and the deck beside the board (it is on the board's own screen) don't
 * rest.
 */
const PHONE_REST_AFTER_MS = 60 * 1000;
let boardResting = false;
let restEl = null;
let restTick = 0;
let restTimer = 0;
let restSwallowUntil = 0;
function phoneRests(on) {
  if (REMOTE || BOARD) return;
  if (on === boardResting) return;
  boardResting = on;
  clearTimeout(restTimer);
  if (on) showRest();
  else hideRest();
}
function showRest() {
  if (restEl) return;
  restEl = document.createElement("div");
  restEl.id = "phone-rest";
  restEl.innerHTML = `<div class="clock"><div class="time"></div><div class="date"></div><div class="why">The board is resting. Touch this phone or the board to wake them.</div></div>`;
  document.body.appendChild(restEl);
  const clock = restEl.firstElementChild;
  const pos = { x: innerWidth / 2, y: innerHeight / 2, vx: 1.2, vy: 1.6 };
  let shown = "";
  const tick = () => {
    const now = new Date();
    const text = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (text !== shown) {
      shown = text;
      clock.querySelector(".time").textContent = text;
      clock.querySelector(".date").textContent = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    }
    // Drift, turning back at the screen's edges (a few pixels a second: light on the battery).
    const hw = clock.offsetWidth / 2, hh = clock.offsetHeight / 2;
    const maxX = Math.max(hw, innerWidth - hw), maxY = Math.max(hh, innerHeight - hh);
    pos.x += pos.vx;
    pos.y += pos.vy;
    if (pos.x <= hw || pos.x >= maxX) pos.vx = -pos.vx;
    if (pos.y <= hh || pos.y >= maxY) pos.vy = -pos.vy;
    pos.x = Math.min(maxX, Math.max(hw, pos.x));
    pos.y = Math.min(maxY, Math.max(hh, pos.y));
    clock.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px) translate(-50%, -50%)`;
  };
  tick();
  restTick = setInterval(tick, 1000);
  restEl.getBoundingClientRect(); // fade in from transparent
  restEl.classList.add("on");
}
function hideRest() {
  clearInterval(restTick);
  restEl?.remove();
  restEl = null;
}
/** Any touch or key on this phone: it wakes, and rests again after a minute without one while the board still rests. */
function phoneInput(e) {
  if (!boardResting) return;
  if (restEl) {
    hideRest();
    send("system", "woke", {}); // the board wakes too (D-443)
    // The touch that wakes the phone is only that: it presses nothing under it.
    restSwallowUntil = Date.now() + 700;
    e.preventDefault();
    e.stopImmediatePropagation();
  } else if (restSwallowUntil > Date.now() && e.type !== "pointermove") {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  clearTimeout(restTimer);
  restTimer = setTimeout(() => boardResting && showRest(), PHONE_REST_AFTER_MS);
}
if (!REMOTE && !BOARD) {
  for (const type of ["pointerdown", "pointerup", "click", "keydown", "touchstart", "touchend", "wheel"]) {
    window.addEventListener(type, (e) => {
      // A release or click doesn't wake the phone on its own; it ends a touch that did, or is swallowed after one.
      if (/^(pointerup|click|touchend)/.test(type) && !restEl && restSwallowUntil <= Date.now()) return;
      phoneInput(e);
    }, { capture: true, passive: false });
  }
  addEventListener("scroll", () => boardResting && !restEl && phoneInput({ type: "scroll", preventDefault() {}, stopImmediatePropagation() {} }), { passive: true, capture: true });
}
