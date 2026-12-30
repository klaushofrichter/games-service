// The lobby on the page (D-509; see lobby.js): the game in view with its poster, the ribbon of all games, and the
// briefing of the game that is up next. board.js hands it what it needs (`ctx`); a button with data-game or data-room
// is board.js's.
import { esc, localFrame } from "/shared/board-kit.js";
import {
  CARD_STRIDE, CARD_WIDTH, COPY_STEPS, DRAG_START, RIBBON_LEAD, PAGE_GAP, TOUR_EVERY_MS, TOUR_IDLE_MS, arrowTarget, blockedNote, cardPlace, gamePictures, glide, glideAt, goesRound, monogram,
  moodColor, releaseSpeed, restAt, restStart, reveal, rulesDigest, shortNeed, swipeGoes, tourNext,
} from "/board/lobby.js";

/** The game in view: its picture and its words. */
const HERO = `<div class="sc-art" aria-hidden="true"><img alt=""><img alt=""></div><div class="sc-copy"></div>`;
/** The lobby's parts; each is filled by itself and only when it changed, so the ribbon's pictures stay while the rest is drawn anew. */
const SKELETON = `<section class="main lobby">
    <div class="sc-head"></div>
    <div class="sc-stage"><div class="sc-hero">${HERO}<div class="sc-tour" aria-hidden="true"></div></div></div>
    <div class="sc-ribbon">
      <button class="sc-arrow prev" data-sc-move="-1" aria-label="Earlier games">‹</button>
      <div class="sc-view"><div class="sc-track"></div></div>
      <button class="sc-arrow next" data-sc-move="1" aria-label="More games">›</button>
    </div>
    <div class="sc-tools"></div>
  </section><div class="sc-join"></div>`;

/** Words of the rules for players as markup: escaped, with their `**bold**` kept. */
const withBold = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
const easeOut = (t) => 1 - (1 - t) ** 3;

export function createLobby(ctx) {
  const { center } = ctx;
  const root = document.documentElement;

  let focusId = null; // the game in view
  let parts = null; // the skeleton's elements, while it is in the page
  let cards = []; // the ribbon's cards, in the games' order: { id, el, html }
  let x = -RIBBON_LEAD; // where the ribbon is (px along its track)
  let round = false; // whether it goes round
  let wasStill = false; // it stood still when last placed (few games): once it goes round it starts at its lead
  let anim = 0; // the ribbon moving by itself: its animation frame
  let drag = null; // a finger on the ribbon
  let swipe = null; // a finger on the game in view, or that game on its way: { …, stage, beside: the next one's frame }
  let swallowClick = false;
  let lastInput = performance.now();
  let tour = { on: false, at: 0, steps: 0 };

  // ---------- what the games say and show ----------
  const digests = new Map(); // a game's rules address → what they say (null while they are read; nothing when they can't be)
  const NO_DIGEST = rulesDigest("");
  const digestOf = (g) => (g?.howToPlay && digests.get(g.howToPlay)) || NO_DIGEST;
  function readRules() {
    for (const g of ctx.games) {
      if (!g.howToPlay || digests.has(g.howToPlay)) continue;
      digests.set(g.howToPlay, null);
      fetch(g.howToPlay)
        .then((r) => (r.ok ? r.text() : ""))
        .catch(() => "")
        .then((text) => {
          digests.set(g.howToPlay, rulesDigest(text));
          later();
        });
    }
  }
  /** One redraw for everything that arrived meanwhile (rules read, colours taken). */
  let pending = 0;
  function later() {
    if (pending) return;
    pending = setTimeout(() => ((pending = 0), redraw()), 60);
  }
  const picturesOf = (g) => gamePictures(g, digestOf(g));
  /** The picture for the way the lobby faces, and whether it fills the frame behind the words. */
  const artOf = (p) => (ctx.sideways() && p.square ? { url: p.square, full: true } : { url: p.wide, full: false });

  /** A picture's own colour, taken once it has loaded: the glow behind the game in view. */
  const moods = new Map();
  function takeMood(img, key, hue) {
    if (moods.has(key)) return;
    try {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 9;
      const g2 = c.getContext("2d", { willReadFrequently: true });
      g2.drawImage(img, 0, 0, 16, 9);
      moods.set(key, moodColor(g2.getImageData(0, 0, 16, 9).data, hue));
    } catch {
      moods.set(key, "");
    }
    later();
  }
  const moodKey = (p) => `${p.wide}|${p.house ? p.hue : 0}`;

  // ---------- drawing ----------
  const put = (el, html) => {
    if (el.__html === html) return false;
    el.innerHTML = el.__html = html;
    return true;
  };
  const shown = () => !center.hidden && !!center.querySelector(":scope > .main.lobby");
  /** Draw anew what the lobby has on the page: the lobby, or the screen of the game that is up next (board.js's). */
  const redraw = () => (shown() ? drawLobby() : !center.hidden && center.querySelector(":scope > .main.waiting .sc-ready-art") ? ctx.render() : undefined);
  const focused = () => ctx.games.find((g) => g.id === focusId) ?? ctx.games[0] ?? null;
  const placeClass = (g) => `${g.lobby && g.lobby !== "standard" ? g.lobby : ""} ${g.test ? "test-game" : ""} ${g.private ? "private" : ""} ${g.selectable ? "" : ctx.roomTile(g) ? "room" : "blocked"}`;

  function drawLobby() {
    const { state, games } = ctx;
    const fresh = ctx.drawCenter(SKELETON);
    if (fresh) {
      const q = (s) => center.querySelector(s);
      parts = { head: q(".sc-head"), stage: q(".sc-stage"), hero: q(".sc-hero"), art: q(".sc-art"), copy: q(".sc-copy"), view: q(".sc-view"), track: q(".sc-track"), ribbon: q(".sc-ribbon"), tools: q(".sc-tools"), join: q(".sc-join") };
      cards = [];
      swipe = null;
    }
    const g = focused();
    focusId = g?.id ?? null;
    const humans = state.players.filter((p) => p.kind === "human").length;
    put(parts.head, `<div class="title-row"><div class="sc-heading"><span class="eyebrow">${esc(state.tableName)}</span><h1>Pick a game</h1>
        <span class="sub">${games.length} games · ${humans ? `${humans} at the table${ctx.remote ? "" : " · tap a seat, then another to move a player"}` : ctx.remote ? "waiting for players" : "scan the code to take a seat"}${ctx.remoteNote()}</span></div>
        <span class="code-warning">${ctx.codeWarning()}</span></div>${ctx.cloudNotice()}`);
    drawHero(g);
    drawRibbon(games);
    // Back in the lobby (after a game, or from the game that was up next): the game in view is in sight on the ribbon.
    if (fresh && round && !drag) {
      const c = cards.find((k) => k.id === focusId);
      if (c) ((x = restAt(reveal(c.at, x, viewWidth()), cards.length)), place());
    }
    put(parts.tools, ctx.toolbar());
    put(parts.join, ctx.joinPanel());
    readRules();
  }

  /** The game in view; `into`: the frame beside it, for the game a swipe leads to. */
  function drawHero(g, into = null) {
    const { hero, copy, art: frame } = into ?? parts;
    if (into) hero.className = `sc-hero beside ${placeClass(g)}`;
    else hero.className = `sc-hero ${g ? placeClass(g) : ""}${tour.on ? ` touring${tour.steps % 2 ? " again" : ""}` : ""}`;
    if (!g) return void put(copy, ""); // the games list has not come yet
    const d = digestOf(g);
    const mark = ctx.placeMark(g);
    const room = ctx.roomTile(g);
    const desc = ctx.withSettings(g.description, g.settings, {}, { hints: false });
    const repo = g.extra ? `<span class="repo">${esc(g.repo ?? "added")}${g.private ? " · private" : ""}</span>` : "";
    const status = g.selectable
      ? `<span class="chip sc-status ${g.needs?.length ? "wait" : "ok"}">${esc(shortNeed(ctx.tileHint(g)))}</span>`
      : `<span class="chip sc-status no">${esc(blockedNote(g))}</span>`;
    const cta = ctx.viewOnly() ? "" : g.selectable
      ? `<button class="primary" data-game="${esc(g.id)}">Choose this game…</button>`
      : room
        ? `<button class="primary" data-room="${esc(g.id)}">Make room for it…</button>`
        : `<button class="primary" disabled>Choose this game…</button>`;
    put(copy, `<div class="sc-marks">${mark ? `<span class="place eyebrow">${esc(mark)}</span>` : ""}${repo}</div>
      <h2 class="sc-title${[...g.name].length > 16 ? " long" : ""}">${esc(g.name)}</h2>
      ${g.poster?.tagline || d.goal ? `<p class="sc-goal">${esc(g.poster?.tagline ?? d.goal)}</p>` : ""}
      ${desc ? `<p class="sc-desc">${esc(desc)}</p>` : ""}
      <div class="sc-facts"><span class="chip">${esc(ctx.playersLabel(g.players))}</span>${g.ai ? `<span class="chip">AI players</span>` : ""}${status}</div>
      <div class="sc-cta">${cta}</div>`);
    const p = picturesOf(g);
    const art = artOf(p);
    hero.classList.toggle("full", art.full);
    fitCopy(copy);
    showArt(frame, art.url, p);
    if (!into) center.style.setProperty("--sc-mood", moods.get(moodKey(p)) || "");
  }

  /** As many lines of the words as the frame has room for (a selected player's buttons or a notice make it lower). */
  function fitCopy(el = parts?.copy) {
    if (!el) return;
    const last = el.lastElementChild;
    if (!last) return;
    const room = el.clientHeight - parseFloat(getComputedStyle(el).paddingBottom); // (what flows over doesn't count the space below)
    for (const [desc, goal] of COPY_STEPS) {
      el.style.setProperty("--desc", desc);
      el.style.setProperty("--goal", goal);
      el.classList.toggle("no-desc", !desc);
      el.classList.toggle("no-goal", !goal);
      if (last.offsetTop + last.offsetHeight <= room + 1) return;
    }
  }
  document.fonts?.ready.then(() => fitCopy());
  /** A picture in a frame of two layers: the new one fades in over the one before, once it is ready to be drawn. */
  function showArt(box, url, p) {
    const key = `${url}|${p.house ? p.hue : ""}`;
    if (box.__key === key) return;
    box.__key = key;
    const [a, b] = box.children;
    const old = a.classList.contains("on") ? a : b.classList.contains("on") ? b : null;
    const next = old === a ? b : a;
    next.className = p.house ? "house" : "";
    next.style.filter = p.house && p.hue ? `hue-rotate(${p.hue}deg)` : "";
    const show = () => {
      if (box.__key !== key) return;
      next.classList.add("on");
      old?.classList.remove("on");
      if (next.naturalWidth) takeMood(next, moodKey(p), p.house ? p.hue : 0);
    };
    next.src = url;
    (next.decode ? next.decode() : Promise.reject()).then(show, () => (next.complete ? show() : (next.onload = next.onerror = show)));
  }

  const cardHtml = (g) => {
    const p = picturesOf(g);
    const mark = ctx.placeMark(g);
    return `<button class="tile sc-card ${placeClass(g)}${p.house ? " house" : ""}" data-tile="${esc(g.id)}">
        <span class="sc-thumb"><img alt="" loading="lazy" decoding="async" draggable="false" src="${esc(p.card)}"${p.house && p.hue ? ` style="filter:hue-rotate(${p.hue}deg)"` : ""}>${p.house ? `<span class="sc-mono">${esc(monogram(g.name))}</span>` : ""}</span>
        ${mark ? `<span class="sc-flag">${esc(mark)}</span>` : ""}
        <span class="sc-name">${esc(g.name)}</span><span class="sc-dot ${g.selectable ? (g.needs?.length ? "wait" : "ok") : "no"}" aria-hidden="true"></span></button>`;
  };

  function drawRibbon(games) {
    const same = cards.length === games.length && cards.every((c, i) => c.id === games[i].id);
    if (!same) {
      const html = games.map(cardHtml);
      parts.track.innerHTML = html.join("");
      cards = games.map((g, i) => ({ id: g.id, el: parts.track.children[i], html: html[i] }));
    } else {
      games.forEach((g, i) => {
        const html = cardHtml(g);
        const c = cards[i];
        if (c.html === html) return;
        c.el.insertAdjacentHTML("afterend", html);
        const el = c.el.nextElementSibling;
        c.el.remove();
        (c.el = el), (c.html = html);
      });
    }
    for (const c of cards) {
      c.el.classList.toggle("on", c.id === focusId);
      c.el.setAttribute("aria-pressed", String(c.id === focusId));
    }
    place(true);
  }

  // ---------- the ribbon's place ----------
  const viewWidth = () => parts.view.clientWidth;
  /** Put the track and its cards where `x` says; `all`: every card anew (after a redraw). */
  function place(all = false) {
    if (!parts) return;
    const n = cards.length;
    const view = viewWidth();
    round = goesRound(n, view);
    if (!round) x = restStart(n, view);
    else if (wasStill) x = -RIBBON_LEAD;
    wasStill = !round;
    parts.ribbon.classList.toggle("still", !round);
    parts.track.style.transform = `translate3d(${-x}px,0,0)`;
    cards.forEach((c, i) => {
      const at = round ? cardPlace(i, n, x) : i * CARD_STRIDE;
      if (!all && c.at === at) return;
      c.at = at;
      c.el.style.left = `${at}px`;
    });
  }
  const moveTo = (to) => ((x = to), place());
  function stop() {
    if (!anim) return false;
    cancelAnimationFrame(anim);
    anim = 0;
    return true;
  }
  /** At rest: the numbers small again (a ribbon that went round many times), and no layer kept for moving. */
  function rest() {
    anim = 0;
    parts?.track.classList.remove("moving");
    if (round) moveTo(restAt(x, cards.length));
  }
  /** Move the ribbon by itself: `at(t)` says where it is after t of `ms`. */
  function run(at, ms) {
    stop();
    if (!parts || !(ms > 0) || ctx.reduceMotion()) return void (moveTo(at(ms)), rest());
    parts.track.classList.add("moving");
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(ms, now - t0);
      moveTo(at(t));
      if (t < ms) anim = requestAnimationFrame(step);
      else rest();
    };
    anim = requestAnimationFrame(step);
  }
  const slideTo = (to, ms = 320) => {
    const from = x;
    if (to !== from) run((t) => from + (to - from) * easeOut(t / ms), ms);
  };
  /** Bring a game's card into sight, the shorter way round. */
  function bringIntoView(id, ms) {
    const c = cards.find((k) => k.id === id);
    if (!c || !round) return;
    const view = viewWidth();
    const length = cards.length * CARD_STRIDE;
    const ways = [c.at, c.at - length, c.at + length].map((at) => reveal(at, x, view, CARD_WIDTH));
    slideTo(ways.reduce((best, to) => (Math.abs(to - x) < Math.abs(best - x) ? to : best)), ms);
  }

  function focus(id, { byTour = false } = {}) {
    if (!ctx.games.some((g) => g.id === id)) return;
    focusId = id;
    tour = { on: byTour, at: performance.now(), steps: tour.steps + 1 };
    redraw();
    bringIntoView(id, byTour ? 700 : 320);
  }

  // ---------- touch ----------
  // The ribbon follows the finger along the lobby's own left and right, however the board is turned (D-295), and runs out when let go. The first movement decides: along the ribbon it is a drag, else it
  // never becomes one. A drag is not a tap: the card under the finger is not chosen.
  const input = () => {
    lastInput = performance.now();
    if (tour.on) ((tour.on = false), parts?.hero.classList.remove("touring"));
  };
  for (const type of ["pointerdown", "pointermove", "keydown", "wheel"]) addEventListener(type, input, { capture: true, passive: true });
  addEventListener("pointerdown", () => (swallowClick = false), true);
  center.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || drag || !parts || !e.target.closest?.(".sc-view")) return;
    const stopped = stop();
    if (stopped) rest();
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: x, moving: false, dead: !round, stopped, samples: [], frame: null };
  });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id || drag.dead || !parts) return;
    drag.frame ??= localFrame(parts.view);
    const d = drag.frame(e.clientX - drag.sx, e.clientY - drag.sy);
    if (!drag.moving) {
      if (Math.hypot(d.x, d.y) <= DRAG_START) return;
      if (Math.abs(d.x) <= Math.abs(d.y) * 1.2) return void (drag.dead = true);
      drag.moving = true;
      parts.track.classList.add("moving");
    }
    drag.samples.push({ t: e.timeStamp, x: d.x });
    if (drag.samples.length > 12) drag.samples.shift();
    moveTo(drag.x0 - d.x);
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moving, dead, stopped, samples } = drag;
    drag = null;
    if (!moving && !(dead && round) && !stopped) return; // a tap
    swallowClick = true; // the click that follows the lifted finger
    setTimeout(() => (swallowClick = false), 400);
    if (!moving) return;
    const from = x;
    const { distance, ms } = e.type === "pointercancel" ? { distance: 0, ms: 0 } : glide(-releaseSpeed(samples, e.timeStamp));
    if (ms) run((t) => from + glideAt(distance, t), ms);
    else rest();
  };
  addEventListener("pointerup", endDrag);
  addEventListener("pointercancel", endDrag);

  // The game in view follows the finger too, with the next or the one before beside it (D-512): let go a quarter of the
  // way or with a flick, that game comes into view; else it goes back. Its buttons are pressed as ever.
  const swiped = (s, dx) => {
    const way = Math.sign(dx);
    if (way && way !== s.way) {
      s.beside?.hero.remove();
      s.way = way;
      const n = ctx.games.length;
      s.to = ctx.games[(ctx.games.findIndex((g) => g.id === focusId) - way + n) % n];
      const hero = document.createElement("div");
      hero.innerHTML = HERO;
      s.stage.append(hero);
      s.beside = { hero, art: hero.children[0], copy: hero.children[1] };
      drawHero(s.to, s.beside);
    }
    s.dx = dx;
    s.hero.style.transform = `translate3d(${dx}px,0,0)`;
    if (s.beside) s.beside.hero.style.transform = `translate3d(${dx - s.way * s.width}px,0,0)`;
  };
  /** The swipe is over: the game it led to is in view (`goes`), or still the one from before. */
  const endSwipe = (s, goes) => {
    cancelAnimationFrame(s.frame);
    if (swipe === s) swipe = null;
    if (!s.stage.isConnected) return;
    s.hero.style.transform = "";
    if (goes) {
      // Its picture is loaded: it takes its place at once, and the frame beside goes when that is drawn.
      focus(s.to.id);
      s.beside.hero.style.transform = "";
    }
    const done = () => {
      s.beside?.hero.remove();
      if (!swipe) s.stage.classList.remove("swiping");
    };
    if (goes) setTimeout(done, 120);
    else done();
  };
  const settleSwipe = (s, goes) => {
    const from = s.dx, to = goes ? s.way * s.width : 0;
    const ms = ctx.reduceMotion() ? 0 : 120 + 200 * Math.abs(to - from) / s.width;
    const t0 = performance.now();
    s.goes = goes;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, now - t0) / ms);
      if (!(t < 1)) return endSwipe(s, goes);
      swiped(s, from + (to - from) * easeOut(t));
      s.frame = requestAnimationFrame(step);
    };
    if (ms) s.frame = requestAnimationFrame(step);
    else endSwipe(s, goes);
  };
  center.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || !parts || !e.target.closest?.(".sc-stage")) return;
    if (swipe && swipe.goes === undefined) return; // a second finger
    if (swipe) endSwipe(swipe, swipe.goes); // still on its way: there at once
    if (ctx.games.length < 2) return;
    swipe = { id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, way: 0, moving: false, dead: false, goes: undefined, samples: [], stage: parts.stage, hero: parts.hero, width: parts.stage.clientWidth + PAGE_GAP, toLocal: null, beside: null };
  });
  addEventListener("pointermove", (e) => {
    const s = swipe;
    if (!s || e.pointerId !== s.id || s.dead || s.goes !== undefined) return;
    s.toLocal ??= localFrame(s.stage);
    const d = s.toLocal(e.clientX - s.sx, e.clientY - s.sy);
    if (!s.moving) {
      if (Math.hypot(d.x, d.y) <= DRAG_START) return;
      if (Math.abs(d.x) <= Math.abs(d.y) * 1.2) return void (s.dead = true);
      s.moving = true;
      s.stage.classList.add("swiping");
    }
    s.samples.push({ t: e.timeStamp, x: d.x });
    if (s.samples.length > 12) s.samples.shift();
    swiped(s, Math.max(-s.width, Math.min(s.width, d.x)));
  });
  const letGo = (e) => {
    const s = swipe;
    if (!s || e.pointerId !== s.id || s.goes !== undefined) return;
    if (!s.moving && !s.dead) return void (swipe = null); // a tap
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 400);
    if (!s.moving) return void (swipe = null);
    settleSwipe(s, e.type !== "pointercancel" && s.dx !== 0 && swipeGoes(s.dx, releaseSpeed(s.samples, e.timeStamp), s.width));
  };
  addEventListener("pointerup", letGo);
  addEventListener("pointercancel", letGo);

  center.addEventListener("click", (e) => {
    if (swallowClick) return void (e.stopImmediatePropagation(), e.preventDefault(), (swallowClick = false));
    const b = e.target.closest?.("button");
    if (!b || !parts) return;
    if (b.dataset.scMove) return void slideTo(arrowTarget(x, Number(b.dataset.scMove), viewWidth()), 380);
    const id = b.dataset.tile;
    if (!id) return;
    // A tap on the card of the game in view goes on as its button does; any other card comes into view.
    if (id !== focusId) return void focus(id);
    parts.copy.querySelector("[data-game], [data-room]")?.click();
  }, true);

  // A wheel or two fingers on a trackpad (a table tried on a desk) move the ribbon too.
  let wheelRest = 0;
  center.addEventListener("wheel", (e) => {
    if (!parts || !round || drag || !e.target.closest?.(".sc-view")) return;
    stop();
    const d = localFrame(parts.view)(e.deltaX, e.deltaY);
    moveTo(x + (Math.abs(d.x) > Math.abs(d.y) ? d.x : d.y));
    clearTimeout(wheelRest);
    wheelRest = setTimeout(rest, 200);
  }, { passive: true });

  // Two fingers sideways over the big picture move it as a finger on the screen does (D-547): a quarter of the way
  // brings the next game, less goes back once they rest. One game for one move: what still arrives after that (a
  // trackpad runs on by itself) does nothing until the fingers have been still for a moment.
  let twoFingers = null, still = 0;
  center.addEventListener("wheel", (e) => {
    if (!parts || !e.target.closest?.(".sc-stage")) return;
    const d = localFrame(parts.stage)(e.deltaX, e.deltaY);
    if (!twoFingers) {
      if (swipe || ctx.games.length < 2 || Math.abs(d.x) <= Math.abs(d.y) * 1.2) return;
      twoFingers = swipe = { id: -1, dx: 0, way: 0, moving: true, dead: false, goes: undefined, stage: parts.stage, hero: parts.hero, width: parts.stage.clientWidth + PAGE_GAP, beside: null };
      swipe.stage.classList.add("swiping");
    }
    const s = twoFingers;
    clearTimeout(still);
    still = setTimeout(() => {
      twoFingers = null;
      if (swipe === s && s.goes === undefined) settleSwipe(s, false);
    }, 160);
    if (swipe !== s || s.goes !== undefined) return;
    swiped(s, Math.max(-s.width, Math.min(s.width, s.dx - d.x)));
    if (Math.abs(s.dx) > s.width / 4) settleSwipe(s, true);
  }, { passive: true });

  // ---------- the tour ----------
  // Nobody at the board for a while: the lobby shows its games one after another, until someone touches it. Not with
  // reduced motion, not under a window or the screensaver, and not on a page nobody sees.
  setInterval(() => {
    if (!shown() || ctx.reduceMotion() || document.hidden || drag || swipe || anim) return;
    if (document.querySelector("#overlay-root > *, #gt-saver")) return void (lastInput = performance.now());
    const now = performance.now();
    if (now - lastInput < TOUR_IDLE_MS || (tour.on && now - tour.at < TOUR_EVERY_MS)) return;
    const next = tourNext(ctx.games.findIndex((g) => g.id === focusId), ctx.games);
    if (next >= 0) focus(ctx.games[next].id, { byTour: true });
  }, 1000);
  root.style.setProperty("--sc-tour-ms", `${TOUR_EVERY_MS}ms`);

  // ---------- the game that is up next ----------
  /**
   * What the lobby adds to the screen of the chosen game (board.js draws it): its picture and "In short" from its
   * rules for players, to read while the others get ready.
   */
  function readyHtml(game) {
    const g = ctx.games.find((k) => k.id === game?.id);
    if (!g) return "";
    readRules();
    focusId = g.id; // back in the lobby, the game that was chosen is the one in view
    const d = digestOf(g);
    const p = picturesOf(g);
    const art = artOf(p);
    center.style.setProperty("--sc-mood", moods.get(moodKey(p)) || "");
    return `<div class="sc-ready-art${p.house ? " house" : ""}${art.full ? " full" : ""}" aria-hidden="true"><img alt="" decoding="sync" src="${esc(art.url)}"${p.house && p.hue ? ` style="filter:hue-rotate(${p.hue}deg)"` : ""}></div>
      ${d.inShort.length ? `<div class="sc-short"><div class="eyebrow">In short</div><ul>${d.inShort.slice(0, 5).map((s) => `<li>${withBold(s)}</li>`).join("")}</ul></div>` : d.goal ? `<div class="sc-short"><p>${esc(d.goal)}</p></div>` : ""}`;
  }
  return { drawLobby, readyHtml };
}
