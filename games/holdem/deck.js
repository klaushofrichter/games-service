// Hold'em on the phone (D-468). Your two cards lie face down: a tap turns them over, the next one back; a finger that only
// lies on them, or pushes them, shows nothing. Push them off the top to fold, or to show them when the hand is over.
// Your chips lie on the buttons: tap the button, or push the chips over the edge onto the table. Two knocks on the
// table are a check. What a hand is, and may become, is worked out here from your own cards and the shared ones.
import { esc, playerColor, remainingMs, useStyles } from "/shared/board-kit.js";
import { slingDeck } from "/shared/sling.js";
import { CARDS, suit } from "/games/holdem/assets/cards.js";
import { CAST, nth, STYLES, PEOPLE, pile, portrait } from "/games/holdem/assets/table.js";
import { betsNext, betsNow, journeyOf, placeAt, upIn } from "/games/holdem/assets/journey.js";
import { explained, puzzling } from "/games/holdem/assets/explain.js";
import { bestFive, chances, gather, highFirst, KINDS, lineUp, RANKS, SUITS, toNumber } from "/games/holdem/assets/odds.js";

import { curves, headline, mood, pictured } from "/games/holdem/assets/finale.js";

// The styles of the version this file belongs to (D-470): never an older one that a phone still has.
const VERSION = new URL(import.meta.url).search;
const recall = (k) => { try { return localStorage.getItem(`holdem-${k}`); } catch { return null; } };
const keep = (k, v) => { try { v === null ? localStorage.removeItem(`holdem-${k}`) : localStorage.setItem(`holdem-${k}`, v); } catch {} };
const HAND = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 40V20a4 4 0 0 1 8 0v-7a4 4 0 0 1 8 0v8a4 4 0 0 1 8 0v11c0 6-5 10-11 10H20z" stroke-linejoin="round" stroke-width="3"/></svg>`;

const WHO = `<svg viewBox="0 0 48 34" aria-hidden="true"><circle cx="24" cy="10" r="7"/><path d="M11 33c0-9 5-13 13-13s13 4 13 13z"/><circle cx="8" cy="13" r="5"/><circle cx="40" cy="13" r="5"/><path d="M0 31c0-7 3-10 8-10l3 1c-3 3-4 6-4 9zM48 31c0-7-3-10-8-10l-3 1c3 3 4 6 4 9z"/></svg>`;

export function mount(root, ctx) {
  for (const f of ["/shared/cards.css", "/games/holdem/assets/table.css", "/games/holdem/deck.css"]) useStyles(f + (f.startsWith("/games/") ? VERSION : ""));
  const url = ctx.assetUrl ?? ((p) => `/games/holdem/assets/${p}`);
  root.innerHTML = `<div class="hed">
    <header class="hed-top"><button type="button" class="hed-me" aria-label="Your picture"></button><div class="hed-facts"><div class="he-head"></div><div class="he-status" role="status"></div></div><button type="button" class="hed-who" aria-label="Players">${WHO}</button><div class="hed-points he-stack"></div></header>
    <div class="hed-strip"><div class="he-board"></div></div>
    <div class="hed-mid"><div class="hed-row"><div class="he-pot"></div><div class="hed-sort" role="group" aria-label="Order of the cards"><small>Sort</small><button type="button" data-sort="best">Best hand</button><button type="button" data-sort="value">Value</button><button type="button" data-sort="suit">Suit</button></div></div>
      <div class="hed-help none"></div><div class="he-result" hidden></div></div>
    <div class="hed-sign" hidden></div>
    <div class="hed-mine"><div class="hed-tip"></div><div class="hed-hold"><div class="he-mine" data-sling="cards"></div></div></div>
    <div class="hed-amount none"><button type="button" data-step="-1" aria-label="Less">−</button><div class="hed-quick"></div><button type="button" data-step="1" aria-label="More">+</button></div>
    <div class="hed-foot"><div class="he-actions" hidden><button type="button" class="he-fold" data-a="fold"><span class="hed-chips">${HAND}</span><span class="t">Fold</span></button><button type="button" class="he-call"><span class="hed-chips"></span><span class="t"></span></button><button type="button" class="he-raise"><span class="hed-chips"></span><span class="t"></span></button></div><div class="hed-then" hidden></div></div>
    <div class="hed-sheet" hidden></div></div>`;
  const box = root.querySelector(".hed"), $ = (s) => box.querySelector(s);
  let view = null, info = null, gone = false, open = false, sort = ["value", "suit"].find((x) => x === recall("sort")) ?? "best", to = null, sending = false, tour = 0;
  const me = () => view.players.find((p) => p.seat === info.seat);
  const design = () => info?.prefs?.cards;
  const C = (c, cls = "") => CARDS.card(c, { cls, design: design() });
  // The sign and a result wait until everybody who is here and still plays is ready, or somebody taps the table's board.
  const missing = () => {
    const people = (info.players ?? []).filter((p) => p.kind === "human" && p.seat !== null), out = (p) => view.players.find((x) => x.seat === p.seat)?.out, playing = people.filter((p) => !out(p));
    return (playing.length ? playing : people).filter((p) => p.connected !== false && p.seat !== info.seat && !view.ready.includes(p.seat)).map((p) => p.name);
  };
  const isReady = () => view.ready.includes(info.seat);
  const waits = () => { const m = missing(); return m.length === 1 ? `Waiting for ${m[0]}` : m.length ? `Waiting for ${m.length} others` : "Ready"; };
  /** Who they are, when it is more than one: the list gets shorter as they tap. */
  const names = () => { const m = isReady() ? missing() : []; return m.length > 1 ? `<p class="hed-missing">${esc(m.join(", "))}</p>` : ""; };
  const written = new WeakMap(), set = (el, m) => { if (written.get(el) !== m) (written.set(el, m), (el.innerHTML = m)); };
  /** One's own cards may be seen on this screen now. */
  const seen = () => open || !!view?.result?.shown?.[info.seat];

  async function send(name, payload) {
    if (sending) return false;
    sending = true;
    const r = await ctx.send(name, payload);
    sending = false;
    return r.ok;
  }

  // ---------- over the edge, onto the table ----------
  let down = { x: 0, y: 0, t: 0 }, moved = false;
  const amount = (id) => (id === "call" ? view.legal?.call ?? 0 : view.legal ? (view.legal.free ? to - me().bet : view.legal.raise) ?? 0 : 0);
  // Why something can't go is told to who pushed it, not to who only taps the cards to turn them over.
  const sling = slingDeck(box, Object.assign(Object.create(ctx), { toast: (text) => moved && ctx.toast?.(text) }), {
    reveal: "drag",
    // Only that they are cards, never which.
    item: (id) => (id === "cards" ? { k: "cards" } : { k: "chips", n: amount(id) }),
    line: () => $(".hed-strip").getBoundingClientRect().bottom,
    canSling: (id) => {
      if (!view) return false;
      if (id === "cards") {
        if (view.phase === "handOver") return view.result?.shown?.[info.seat] || view.showFolded ? "Everybody sees your cards already" : view.myCards.length ? true : "You had no cards";
        if (!view.myTurn) return "Wait for your turn";
        return view.legal?.fold ? true : "Nothing to pay: you can check";
      }
      return view.myTurn ? true : "Wait for your turn";
    },
    onSling: async (id) => {
      const was = view, ok = await (id === "cards" ? send(view.phase === "handOver" ? "show" : "fold") : id === "call" ? send("call") : raise());
      // A view that came in while it was on its way is drawn once the sling is free.
      if (ok) setTimeout(() => view !== was && draw());
      return ok;
    },
  });
  /**
   * On their way up the two cards come together, as they will lie on the board: the right one on the left one, a little turned
   * (`--near`, 0 to 1). It follows them, whoever moves them: the finger, the button, or the way back.
   */
  let nearing = 0;
  function near() {
    if (nearing) return;
    const el = $(".he-mine"), top = box.getBoundingClientRect().top, from = el.getBoundingClientRect().top, able = !view?.myTurn || view.legal?.fold !== false;
    const step = () => {
      const k = Math.max(0, Math.min(1, (from - el.getBoundingClientRect().top) / Math.max(1, from - top)));
      el.style.setProperty("--near", gone || !sling.busy() ? 0 : (able ? k : Math.min(0.35, k * 0.5)).toFixed(3));
      nearing = !gone && sling.busy() ? requestAnimationFrame(step) : 0;
    };
    nearing = requestAnimationFrame(step);
  }
  /** A button moves what it stands for up onto the table, as a finger would; without that it only says it. */
  async function push(id, otherwise) {
    if (id === "cards" && open) { open = false; drawCards(); drawHelp(); drawStrip(); await new Promise((done) => setTimeout(done, 260)); }
    const going = sling.push(id);
    if (id === "cards") near();
    if ((await going) === undefined) otherwise();
  }
  const raise = () => send(view.legal.raiseKind, view.legal.free ? { to } : undefined);

  // ---------- fingers ----------
  let told = 0, knock = 0;
  box.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    moved = false;
    if (view && e.target.closest(".he-mine")) near();
  });
  box.addEventListener("pointermove", (e) => {
    if (moved || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 14) return;
    moved = true;
    // Pushed away, they lie face down at once: nobody else sees them. The next hand's are as one likes them.
    if (view && open && e.target.closest(".he-mine")) (open = false), remember(), drawCards(), drawHelp(), drawStrip();
  });
  box.addEventListener("pointerup", (e) => {
    const quick = !moved && e.timeStamp - down.t < 500;
    if (!view || !quick) return;
    if (e.target.closest(".he-mine")) return turnOver();
    if (e.target.closest(".hed-strip") && !e.target.closest("button") && view.legal?.check) {
      if (e.timeStamp - knock < 450) { knock = 0; ctx.vibrate?.([20, 60, 20]); send("check"); } else (knock = e.timeStamp), ctx.vibrate?.(15);
    }
  });
  /** Open cards stay open for this hand, also when the page is loaded again; the next hand's always lie face down. */
  const thisHand = () => `${view.hand} ${view.myCards.join("")}`;
  const remember = () => keep("open", open ? thisHand() : null);
  function turnOver() {
    if (!view.myCards.length) return;
    open = !open; remember(); drawCards(); drawHelp(); drawStrip();
    // The table sees that somebody looks, as it would.
    if (open && view.phase === "betting" && !me()?.folded && Date.now() - told > 2500) (told = Date.now()), ctx.send("peek");
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled || !view) return;
    if (b.dataset.after === "look") { if (!view.held) ctx.send("pause"); return look(); }
    if (b.dataset.after === "next") return void send("next");
    if ("go" in b.dataset) return void send("go");
    if (b.dataset.sort) { sort = b.dataset.sort; keep("sort", sort); return drawStrip(), drawCards(); }
    if (b.classList.contains("hed-me")) return sheet(true);
    if (b.classList.contains("hed-who")) return people(true);
    if (b.dataset.step || b.dataset.to) return aim(b.dataset.to ? Number(b.dataset.to) : to + Number(b.dataset.step) * grain());
    if (moved || !b.closest(".he-actions")) return;
    ctx.vibrate?.(20);
    if (b.classList.contains("he-raise")) push("raise", raise);
    else if (b.dataset.a === "check") send("check");
    else push(b.dataset.a === "fold" ? "cards" : "call", () => send(b.dataset.a));
  });
  // Held down, − and + go on by themselves.
  let hold = 0;
  const release = () => { clearInterval(hold); hold = 0; };
  $(".hed-amount").addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-step]"); if (!b) return; release(); let n = 0; hold = setInterval(() => ++n > 4 && aim(to + Number(b.dataset.step) * grain() * (n > 20 ? 5 : 1)), 90); });
  for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, release);
  const grain = () => Math.max(1, view.smallBet); // a big blind, as usual
  function aim(n) {
    const f = view.legal?.free;
    if (!f) return;
    // In whole steps, but the smallest and everything are always there.
    n = n >= f.max ? f.max : n <= f.min ? f.min : Math.min(f.max, Math.max(f.min, Math.round(n / grain()) * grain()));
    to = n;
    drawActions();
  }

  // ---------- drawing ----------
  // High to low, from left to right; "best" puts the five that make the hand first (lineUp).
  const order = { value: highFirst, suit: (a, b) => "shcd".indexOf(a[1]) - "shcd".indexOf(b[1]) || highFirst(a, b) };
  const inOrder = (cards) => { if (sort !== "best") return [...cards].sort(order[sort]); const { five, rest } = lineUp(cards); return [...five, ...rest]; };
  const best = () => {
    if (!view.myCards.length || view.board.length < 3 || me()?.folded) return null;
    const all = [...view.myCards, ...view.board], five = new Set(bestFive(all.map(toNumber)));
    return new Set(all.filter((c) => five.has(toNumber(c))));
  };
  function drawStrip() {
    const el = $(".he-board"), mine = seen() ? best() : null, all = seen() && view.board.length > 0 && view.myCards.length && !me()?.folded;
    el.classList.toggle("seven", !!all);
    const cls = (c) => `${view.myCards.includes(c) ? "own " : ""}${mine ? (mine.has(c) ? "best" : "off") : ""}`;
    set(el, all ? inOrder([...view.myCards, ...view.board]).map((c) => C(c, cls(c))).join("") : Array.from({ length: 5 }, (_, k) => (view.board[k] ? C(view.board[k], cls(view.board[k])) : C(null))).join(""));
    for (const b of box.querySelectorAll("[data-sort]")) b.classList.toggle("on", b.dataset.sort === sort), b.setAttribute("aria-pressed", b.dataset.sort === sort);
    // While the cards lie face down the order may be chosen, but is not seen.
    $(".hed-sort").classList.toggle("later", !seen());
    // As on the board: without the bets of this round, which still lie before the players.
    const pot = view.players.reduce((n, p) => n - p.bet, view.pot);
    set($(".he-pot"), view.phase === "handOver" ? "" : `${pile(pot, 2, 4)}<span>Pot ${pot}</span>`);
  }
  function drawCards() {
    const el = $(".he-mine"), p = me(), cards = inOrder(view.myCards);
    if (!sling.busy()) set(el, cards.map((c) => `<div class="hed-card">${CARDS.card("back", { cls: "cover", design: design(), back: info.prefs?.back })}${C(c, "flap")}</div>`).join(""));
    el.classList.toggle("open", open || !!view.result?.shown?.[info.seat]);
    el.classList.toggle("gone", !!p?.folded && view.phase === "betting");
    const shown = view.result?.shown?.[info.seat];
    $(".hed-tip").textContent = !view.myCards.length ? (p?.stack ? "" : "You are out of points") : view.phase === "handOver" ? (shown || view.showFolded ? "" : "Push your cards up to show them") : p?.folded ? "" : tour < 3 && !open ? "Tap: turn over" : view.legal?.fold && tour < 5 ? "Push them up to fold" : "";
  }
  let where = "";
  let known = { key: "", c: null };
  function drawHelp() {
    const el = $(".hed-help"), p = me();
    // Its place stays, whatever it says: one's cards below never move.
    const none = !view.help || view.phase !== "betting" || !view.myCards.length || !!p?.folded;
    el.classList.toggle("none", none);
    if (none) return;
    if (!seen()) return set(el, `<h4>Your hand</h4><div>Tap your cards to see what they are, and what they may become.</div>`);
    const key = `${view.myCards}|${view.board}`;
    if (known.key !== key) known = { key, c: chances(view.myCards.map(toNumber), view.board.map(toNumber)) };
    const c = known.c, says = view.strength ?? "high cards";
    // The three likeliest hands better than what one has.
    const may = c.kinds.map((x, k) => ({ x, k })).filter((o) => o.k > c.now && o.x >= 0.005).sort((a, b) => b.x - a.x).slice(0, 3);
    const outs = c.outs, few = gather(outs, [...view.myCards, ...view.board].map(toNumber)), R = (r) => (RANKS[r] === "T" ? "10" : RANKS[r]), red = (s) => (s === 1 || s === 2 ? "r" : ""), part = (x) => (x < 0.01 ? "<1" : Math.round(x * 100));
    set(el, `<h4><span>${esc(says[0].toUpperCase() + says.slice(1))}</span>${c.beats === null ? "" : `<small>beats ${part(c.beats)} % of hands</small>`}</h4>
      ${may.length ? `<div class="hed-may">${may.map((o) => `<span>${KINDS[o.k].replace(" of a kind", "")} <b>${part(o.x)} %</b><i style="--p:${Math.round(o.x * 100)}%"></i></span>`).join("")}</div>` : view.board.length === 5 ? `<div>All cards are out.</div>` : ""}
      ${outs.length ? `<div class="hed-outs">${outs.length} ${outs.length === 1 ? "card helps" : "cards help"} next:${few.suits.length + few.ranks.length ? " any" : ""}${few.suits.map((s) => `<u class="${red(s)}">${suit(SUITS[s])}</u>`).join("")}${few.ranks.map((r) => `<u>${R(r)}</u>`).join("")}${few.cards.map((n) => `<u class="${red(n & 3)}">${R(n >> 2)}${suit(SUITS[n & 3])}</u>`).join("")}</div>` : ""}`);
  }
  function drawActions() {
    const l = view.legal, el = $(".he-actions");
    el.hidden = !l;
    $(".hed-amount").hidden = !view.free;
    $(".hed-amount").classList.toggle("none", !l?.free || l.free.min >= l.free.max);
    if (!l) return;
    const put = (b, sel, id, text, n, off) => { const c = b.querySelector(".hed-chips"); if (!off && id) c.dataset.sling = id; else delete c.dataset.sling; if (!sling.busy()) set(c, n === null ? HAND : pile(n, 2, 5)); b.querySelector(".t").textContent = text; b.disabled = !!off; };
    $(".he-fold").disabled = !l.fold;
    const call = $(".he-call"), up = $(".he-raise"), free = l.free, all = (n) => n >= me().stack;
    call.dataset.a = l.check ? "check" : "call";
    put(call, "", l.check ? null : "call", l.check ? "Check" : `${all(l.call) ? "All in" : "Call"} ${l.call}`, l.check ? null : l.call);
    if (free) to = to === null ? free.min : Math.min(free.max, Math.max(free.min, to));
    const n = l.raise === null ? 0 : free ? to - me().bet : l.raise, word = l.raiseKind === "bet" ? "Bet" : free ? "Raise to" : "Raise";
    put(up, "", "raise", l.raise === null ? (view.free ? "No raise" : "Capped") : all(n) ? `All in ${free && l.raiseKind !== "bet" ? to : n}` : `${word} ${free ? to : n}`, n, l.raise === null);
    if (free) {
      const whole = view.pot + (view.currentBet - me().bet), near = (k) => Math.min(free.max, Math.max(free.min, Math.round((view.currentBet + whole * k) / grain()) * grain()));
      set($(".hed-quick"), [["Min", free.min], ...(view.street === "preflop" ? [[`3 × ${view.currentBet}`, Math.min(free.max, Math.max(free.min, 3 * view.currentBet))]] : [["½ pot", near(0.5)]]), ["Pot", near(1)], ["All in", free.max]].map(([t, x]) => `<button type="button" data-to="${x}" class="${x === to ? "on" : ""}">${t}</button>`).join(""));
    }
  }
  function drawResult() {
    const el = $(".he-result"), r = view.phase === "handOver" ? view.result : null;
    el.hidden = !r;
    if (!r) return;
    const name = (seat) => (seat === info.seat ? "You" : view.players.find((p) => p.seat === seat)?.name ?? "?");
    set(el, r.winners.map((w) => `<div style="--seat:${playerColor(info, w.seat)}"><h3><b>${esc(name(w.seat))}</b> ${w.seat === info.seat ? "win" : "wins"} ${w.side ? "the side pot of " : ""}${w.amount}</h3><p>${w.says ? `with ${esc(w.says)}${w.why ? `: ${esc(w.why)}` : ""}` : esc(w.why ?? "")}</p>${w.best && r.winners.length === 1 ? `<div class="won">${lineUp(w.best).five.map((c) => C(c)).join("")}</div>` : ""}</div>`).join("") + (r.back && !r.byFold ? `<p>${r.back.amount} back to ${r.back.seat === info.seat ? "you" : esc(name(r.back.seat))}: nobody matched them</p>` : ""));
  }
  /** After the hand: where the buttons to play with are otherwise. */
  function drawThen() {
    const el = $(".hed-then"), r = view.phase === "handOver" && view.result && !view.over;
    el.hidden = !r;
    if (!r) return;
    const next = watching() ? "" : `<button type="button" class="primary" data-after="next" ${isReady() ? "disabled" : ""}>${isReady() ? esc(waits()) : view.hand >= view.hands ? "Finish" : "Next hand"}</button>`;
    set(el, `<div class="hed-after"><button type="button" data-after="look" ${view.showing.length ? "" : "disabled"}>All hands</button>${next}</div>${watching() ? `<p class="hed-missing">You are out of points. You can go on watching.</p>` : names()}`);
  }
  /** Out of points while other people still play: nobody waits for them, and they have nothing to tap. */
  const watching = () => !!me()?.out && view.players.some((p) => !p.out && info.players?.some((x) => x.seat === p.seat && x.kind === "human"));
  /** The bets that count from now on, as on the board's sign; anybody may go on. */
  function drawSign() {
    const el = $(".hed-sign"), { leg, legs } = view.journey;
    el.hidden = !view.sign;
    box.classList.toggle("signed", !!view.sign);
    if (!view.sign) return;
    const way = journeyOf(view);
    set(el, `<small>${view.hand > 1 ? `Station: ${esc(placeAt(leg, legs))}` : "All aboard"}</small><h3>${view.hand > 1 ? `The bets go up to ${view.smallBet}` : `The first bet is ${view.smallBet}`}</h3><p>${esc(betsNow(view))}</p>${way.parts.length ? `<p>${esc(way.says)}</p><ol>${way.parts.map((p) => `<li class="${p.now ? "now" : p.done ? "done" : ""}"><span>${p.hands}</span><span>${esc(p.place)}</span><b>${p.bet}</b></li>`).join("")}</ol>` : `<p>${esc(betsNext(view))}</p>`}${watching() ? `<p class="hed-missing">You are out of points. You can go on watching.</p>` : `<button type="button" class="primary" data-go ${isReady() ? "disabled" : ""}>${isReady() ? esc(waits()) : "Continue"}</button>${names()}`}`);
  }
  /** Every hand that was shown, the best first, or pot by pot who won and why (D-480); the table waits meanwhile. */
  function look(why = false) {
    const el = $(".hed-sheet"), won = new Set(view.result.winners.map((w) => w.seat));
    listed = false;
    el.hidden = false;
    el.dataset.look = "";
    const other = puzzling(view.result) ? `<button type="button" data-explain="${why ? "" : "why"}">${why ? "All hands" : "Explanation"}</button>` : "", name = (x) => view.players.find((p) => p.seat === x)?.name.replace(/ \(AI\)$/, "") ?? "?";
    el.innerHTML = `<div class="hed-title"><h3>${why ? "Who won what, and why" : "All hands"}</h3>${other}</div>${why ? `<div class="hed-why">${explained(view.result, (x) => `<b style="color:${playerColor(info, x)}">${esc(name(x))}</b>`)}</div>` : `<ul class="hed-all">${view.showing.map((h) => { const { five, rest } = lineUp([...h.cards, ...view.board]), own = (c) => (h.cards.includes(c) ? "own" : ""); return `<li class="${won.has(h.seat) ? "won" : h.folded ? "folded" : ""}" style="--seat:${playerColor(info, h.seat)}"><div class="two">${lineUp(h.cards).rest.map((c) => C(c)).join("")}</div><div><b>${esc(h.seat === info.seat ? "You" : view.players.find((p) => p.seat === h.seat)?.name ?? "?")}</b><small>${esc([h.says, h.folded ? "folded" : ""].filter(Boolean).join(" · "))}</small></div><div class="five">${view.board.length ? five.map((c) => C(c, own(c))).join("") + rest.map((c) => C(c, `${own(c)}${five.length ? " off" : ""}`)).join("") : ""}</div></li>`; }).join("")}</ul>`}<div class="hed-after"><button type="button" data-close>Close</button><button type="button" class="primary" data-after="next" ${isReady() ? "disabled" : ""}>${isReady() ? esc(waits()) : view.hand >= view.hands ? "Finish" : "Next hand"}</button></div><div class="hed-still">${names()}</div>`;
  }
  function draw() {
    if (gone || !view) return;
    const p = me(), up = upIn(view);
    // What was pushed over the edge left hidden; the same place holds the next hand.
    if (!sling.busy()) for (const el of box.querySelectorAll(".sling-drag")) (el.classList.remove("sling-drag", "sling-armed"), (el.style.transform = el.style.visibility = ""));
    box.style.setProperty("--seat", playerColor(info, info.seat));
    set($(".hed-me"), portrait({ name: info.me?.name ?? p?.name, face: p?.face }, url));
    $(".he-head").textContent = view.over ? "End of the line" : `Hand ${view.hand} of ${view.hands} · ${view.phase === "handOver" ? "result" : view.street === "preflop" ? "before the flop" : view.street}`;
    where = `Bet ${view.smallBet}${up ? ` · ${up}` : ""}`;
    set($(".he-stack"), `${counting ?? p?.stack ?? 0}<small>${p && !view.players.every((x) => x.place === 1) ? nth(p.place) : "points"}</small>`);
    drawStrip(); drawCards(); drawHelp(); drawActions(); drawResult(); drawThen(); drawSign(); status(); if (listed) people(true); if ("look" in $(".hed-sheet").dataset && !$(".hed-sheet").hidden) { const b = $(".hed-sheet [data-after=next]"); if (b && isReady()) (b.disabled = true), (b.textContent = waits()), set($(".hed-sheet .hed-still"), names()); }
  }
  function status() {
    const el = $(".he-status"), ms = view.myTurn ? remainingMs(info, "turn") : null;
    el.classList.toggle("mine", !!view.myTurn);
    el.textContent = view.over ? "" : view.sign ? "The bets" : view.phase === "betting" && view.toAct === null ? where : view.myTurn ? `Your turn${ms === null ? "" : ` · ${Math.ceil(ms / 1000)} s`}` : view.phase === "handOver" ? where : view.toAct !== null ? `${where.split(" · ")[0]} · waiting for ${view.players.find((p) => p.seat === view.toAct)?.name ?? "?"}` : "";
  }

  // ---------- one's portrait ----------
  function sheet(show) {
    const el = $(".hed-sheet");
    el.hidden = !show;
    if (!show) return;
    const taken = new Set(view.players.filter((p) => p.seat !== info.seat && !p.character).map((p) => p.face)), own = me()?.face ?? null;
    el.innerHTML = `<h3>Your picture</h3><div class="hed-faces"><button type="button" data-face="" class="${own ? "" : "on"}" aria-label="Your first letter">${portrait({ name: me()?.name }, url)}</button>${Object.entries({ ...CAST, ...PEOPLE }).map(([id, n]) => `<button type="button" data-face="${id}" class="${own === id ? "on" : ""}" ${taken.has(id) ? "disabled" : ""} aria-label="${n}">${portrait({ face: id }, url)}</button>`).join("")}</div>
      <button type="button" class="primary" data-close style="width:100%;margin-top:18px">Done</button>`;
  }
  /** Who sits at the table, when somebody wants to know: the board shows it all the time. */
  let listed = false;
  function people(show) {
    const el = $(".hed-sheet");
    listed = show;
    el.hidden = !show;
    if (!show) return;
    const bets = view.phase === "betting";
    const line = (p) => {
      const says = p.out ? "out" : !p.dealt ? "waits" : bets && p.folded ? "folded" : p.allIn && bets ? "all in" : bets && p.bet ? `bet ${p.bet}` : bets && view.toAct === p.seat ? "to act" : "";
      return `<li class="${p.seat === info.seat ? "self " : ""}${p.out || (bets && (p.folded || !p.dealt)) ? "out" : ""} ${view.toAct === p.seat ? "now" : ""}" style="--seat:${playerColor(info, p.seat)}"><i class="place">${p.place}</i><span>${portrait(p, url)}</span><div><b>${esc(p.name)}</b><small>${[p.character ? STYLES[p.character] : "", p.seat === view.dealer ? "dealer" : ""].filter(Boolean).join(" · ")}</small></div><div class="n"><b>${p.stack}</b><small>${says}</small></div></li>`;
    };
    // The leader first.
    el.innerHTML = `<h3>Players and ranking</h3><ul class="hed-list">${[...view.players].sort((a, b) => a.place - b.place).map(line).join("")}</ul><button type="button" class="primary" data-close style="width:100%;margin-top:14px">Close</button>`;
  }
  $(".hed-sheet").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    e.stopPropagation();
    if ("explain" in b.dataset) return (look(b.dataset.explain === "why"), void ($(".hed-sheet").scrollTop = 0));
    if (b.dataset.after === "next") send("next");
    if ("face" in b.dataset) { if ((await ctx.send("face", { face: b.dataset.face || null })).ok) keep("face", b.dataset.face || "letter"); return sheet(false); }
    listed = false;
    sheet(false);
  });

  /** The points at the top: held at `from` until the chips lie on the board, then counted up; null: as they are. */
  let counting = null, counter = 0;
  function count(from, to = 0) {
    clearTimeout(counter);
    counting = from;
    if (from === null || from === to) return void (counting = null);
    const t0 = performance.now() + 5600, step = () => {
      const k = (performance.now() - t0) / 700;
      if (gone || counting === null) return;
      counting = k >= 1 ? null : Math.round(from + (to - from) * Math.max(0, k));
      draw();
      if (k < 1) counter = setTimeout(step, k < 0 ? -k * 700 : 40);
    };
    draw();
    counter = setTimeout(step, 5600);
  }
  const tick = setInterval(() => { if (view?.myTurn) status(); }, 250);
  return {
    update(v, events, i) {
      const was = view;
      view = v; info = i;
      if (v.myTurn && !was?.myTurn) { if (listed) people(false); ctx.vibrate?.(70); to = null; }
      if (was && was.hand !== v.hand) { tour++; if ("look" in $(".hed-sheet").dataset) { delete $(".hed-sheet").dataset.look; sheet(false); } open = false; count(null); }
      if (!was) open = v.myCards.length > 0 && recall("open") === thisHand();
      draw();
      // The picture chosen last time (or the first letter), if no other person has it.
      const face = recall("face");
      if (!was && face === "letter") me()?.face && ctx.send("face", { face: null });
      else if (!was && face && me()?.face !== face && !v.players.some((p) => p.face === face && !p.character)) ctx.send("face", { face });
      // The cards come in at the top as the board deals them; points won come home.
      if (events.some((e) => e.name === "dealt") && v.myCards.length) sling.receive($(".he-mine"), { delay: 1100 });
      // Points won stay on the board: here only the number goes up, when the chips have arrived there.
      const won = v.phase === "handOver" && was?.phase === "betting" ? v.result?.winners.find((w) => w.seat === i.seat) : null;
      if (won && !v.over) count(me().stack - won.amount, me().stack);
    },
    destroy() { gone = true; clearInterval(tick); clearTimeout(counter); release(); sling.destroy(); },
  };
}

/** The end of the line, on the phone's result page: one's own place, and how one's points went, among the others'. */
export function result(summary, { seat, color, assetUrl }) {
  const j = summary?.highlights?.journey, p = j?.players.find((x) => x.seat === seat);
  if (!p) return "";
  for (const f of ["/games/holdem/assets/table.css", "/games/holdem/deck.css"]) useStyles(f + VERSION);
  const v = { players: j.players, ending: { trail: j.trail }, journey: { parts: j.parts, legs: j.parts.length } }, { won, says, points } = headline(v), mine = p.place === 1;
  return `<div class="hed-end" style="--seat:${color(seat)}"><small>Sunrise Terminus</small><span class="pic">${pictured(p, assetUrl, mood(p))}</span><h3>${mine ? (won.length > 1 ? "You share the journey" : "You win the journey") : `${nth(p.place)} of ${j.players.length}`}</h3><p><b>${p.stack}</b> points</p>${mine ? "" : `<p>${esc(says)} with ${points}.</p>`}<p class="note">Your points from hand to hand, station to station. Tap a picture to compare.</p>${curves(v, color, assetUrl, seat)}</div>`;
}
