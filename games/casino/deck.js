// Casino's phone: the same cloth, upright, to bet on; the player's chips; and what the wheel and the others have done so far.
import { esc, inkOn, playerColor, remainingMs, useStyles } from "/shared/board-kit.js";
import { cell, CH, colorOf, CO, CW, DH, EVEN, pays, SIZE, SPOTS, spotAt, whoBet, ZW } from "./assets/spots.js";
import { graph } from "./assets/graph.js";

const VALUES = [10, 50, 100, 500];
const CHARACTERS = ["cautious", "colours", "numbers", "sectors", "system", "roller", "follower", "lucky"], FACES = [...CHARACTERS.flatMap((c) => [`${c}-m`, `${c}-w`]), "cautious-m2", "numbers-m2", "lucky-m2", "system-w2", "roller-w2", "follower-w2"]; // as in people.ts
// The board's cloth, turned a quarter: zero on top, the numbers downwards. In percent of the phone's cloth.
const at = (x, y) => [100 * (1 - y / SIZE.h), (100 * x) / SIZE.w];
const rect = ([x, y, w, h]) => { const [l, t] = at(x, y + h); return `left:${l}%;top:${t}%;width:${(100 * h) / SIZE.h}%;height:${(100 * w) / SIZE.w}%`; };
function cloth() {
  const c = (b, cls, html, data = "") => `<div class="cd-cell ${cls}" ${data} style="${rect(b)}">${html}</div>`;
  return c(cell(0), "zero", "<b>0</b>", 'data-n="0"') + Array.from({ length: 36 }, (_, i) => c(cell(i + 1), colorOf(i + 1), `<b>${i + 1}</b>`, `data-n="${i + 1}"`)).join("")
    + [0, 1, 2].map((r) => c([ZW + 12 * CW, r * CH, CO, CH], "out", "2 : 1", `data-s="column${3 - r}"`)).join("")
    + ["1st dozen", "2nd dozen", "3rd dozen"].map((t, i) => c([ZW + i * 4 * CW, 3 * CH, 4 * CW, DH], "out up", `<span>${t}</span>`, `data-s="dozen${i + 1}"`)).join("")
    + EVEN.map(([id, t], i) => c([ZW + i * 2 * CW, 3 * CH + DH, 2 * CW, DH], "out up", id === "red" || id === "black" ? `<em class="${id}"></em>` : `<span>${t}</span>`, `data-s="${id}"`)).join("");
}
const worth = (p) => p.points - p.owed, signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;

/** The chip in the player's hand, kept on this phone; null: an empty hand, which only looks (Klaus). */
const KEY = "gametable.casino.chip";
const kept = () => { try { const v = localStorage.getItem(KEY); return v === "none" ? null : VALUES.includes(Number(v)) ? Number(v) : 10; } catch { return 10; } };
const keep = (v) => { try { localStorage.setItem(KEY, v ?? "none"); } catch {} };

export function mount(root, ctx) {
  useStyles("/games/casino/deck.css");
  root.innerHTML = `<div class="cd" data-look="velvet"><div class="cd-top"><button type="button" class="cd-me" aria-label="Choose your picture"></button><div class="cd-pts"><b></b><span></span></div><button type="button" class="cd-spin" data-do="spin"></button><div class="cd-say"><b></b><span></span></div></div>
    <div class="cd-ask" hidden></div>
    <div class="cd-play"><div class="cd-chips">${VALUES.map((v) => `<button type="button" data-v="${v}" class="cd-chip"><span>${v}</span></button>`).join("")}<button type="button" class="cd-small" data-do="undo">↶<small>Back</small></button><button type="button" class="cd-small" data-do="again">⟳<small>Again</small></button></div>
    <div class="cd-cloth">${cloth()}<div class="cd-bets"></div><div class="cd-card" hidden></div></div><div class="cd-foot"><div class="cd-hint"></div><button type="button" data-do="clear">Clear</button></div></div>
    <div class="cd-stats"></div><button type="button" class="cd-locker"></button><div class="cd-sheet" hidden></div></div>`;
  const box = root.firstElementChild, $ = (s) => box.querySelector(s), field = $(".cd-cloth");
  let view = null, info = null, value = kept(), round = 0, asked = 0, all8 = false;
  const put = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
  const me = () => view.players.find((p) => p.seat === view.seat);
  for (const n of ["contextmenu", "selectstart", "dblclick"]) field.addEventListener(n, (e) => e.preventDefault());

  // A tap puts a chip there; near a line it is for all the numbers that touch it, and the text below says which.
  const spotOf = (e) => { const r = field.getBoundingClientRect(); return spotAt(((e.clientY - r.top) / r.height) * SIZE.w, (1 - (e.clientX - r.left) / r.width) * SIZE.h); };
  let aim = null;
  // Chips that come and go here move, too: from the row to their place and back, gathering speed and slowing down as they arrive.
  const MOVE = "cubic-bezier(.45,.05,.2,1)", span = (a, b) => Math.min(600, 190 + 0.6 * Math.hypot(a[0] - b[0], a[1] - b[1]));
  const placeOf = (id) => { const r = field.getBoundingClientRect(), s = SPOTS.get(id), [l, t] = at(s.x, s.y); return [r.left + (r.width * l) / 100, r.top + (r.height * t) / 100]; };
  const chipFor = (n) => { const v = VALUES.includes(n) ? n : ([...VALUES].reverse().find((x) => x <= n) ?? 10); return $(`.cd-chips [data-v="${v}"]`); };
  const midOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  function copy(b) { const h = b.cloneNode(true); h.className = "cd-chip cd-held"; h.disabled = false; h.removeAttribute("data-v"); h.style.width = `${b.getBoundingClientRect().width}px`; box.append(h); return h; }
  function go(h, a, b, small) { return h.animate([{ left: `${a[0]}px`, top: `${a[1]}px`, ...(small < 0 ? { scale: 0.55 } : {}) }, { left: `${b[0]}px`, top: `${b[1]}px`, ...(small > 0 ? { scale: 0.55 } : {}) }], { duration: span(a, b), easing: MOVE, fill: "forwards" }).finished.catch(() => {}).then(() => h.remove()); }
  let had = null, letGo = null; // what lay there before; and where a chip was just let go
  function moved() {
    const now = new Map(); for (const b of view.mine) now.set(b.spot, (now.get(b.spot) ?? 0) + b.amount);
    if (had && had.round === view.round && view.phase === "bet") for (const id of new Set([...now.keys(), ...had.bets.keys()])) {
      const by = (now.get(id) ?? 0) - (had.bets.get(id) ?? 0), row = by && chipFor(Math.abs(by));
      if (!by) continue;
      const a = midOf(row), b = placeOf(id);
      if (by > 0) {
        const from = letGo?.spot === id ? letGo.at : a, label = !had.bets.has(id) && field.querySelector(`.cd-bets [data-at="${id}"] b`);
        if (letGo?.spot === id) { letGo.h.remove(); letGo = null; }
        go(copy(row), from, b, 1);
        if (label) label.animate([{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], span(from, b));
      } else go(copy(row), b, a, -1);
    }
    had = { round: view.round, bets: now };
  }
  const light = (s) => { aim = s; glow(); hint(); };
  /** Under a finger, and what the open card is about: an outer field lights with its numbers. */
  function glow() { const s = aim ?? (card ? SPOTS.get(card) : null); for (const e of field.querySelectorAll(".cd-cell")) e.classList.toggle("on", !!s && (e.dataset.n !== undefined ? s.n.includes(Number(e.dataset.n)) : e.dataset.s === s.id)); }
  /** A bet; what can't be is felt, too. */
  const bet = async (spot, amount) => { const a = await ctx.send("bet", { bets: [{ spot, amount }] }); if (a?.ok === false) ctx.vibrate?.([50, 60, 50]); return a; };
  // A tap puts the chip in the hand there. With an empty hand, on a field with an own bet, or when no bets are taken, it shows what is there; so does a finger that rests (Klaus). A tap that puts the card away does nothing else.
  let rest = 0, first = null, card = null;
  const own = (id) => view.mine.some((b) => b.spot === id);
  field.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".cd-card") || !view) return;
    if (card) return showCard(null);
    e.stopPropagation();
    const s = (first = spotOf(e));
    if (!s) return;
    if (can()) light(s);
    rest = setTimeout(() => { if (first) { ctx.vibrate?.(20); light(null); showCard(first); first = null; } }, 480);
  });
  field.addEventListener("pointermove", (e) => { if (!first || e.pointerType !== "touch") return; const s = spotOf(e); if (s?.id !== first.id) { clearTimeout(rest); first = s; } if (can()) light(s); });
  field.addEventListener("pointercancel", () => { clearTimeout(rest); first = null; light(null); });
  field.addEventListener("pointerup", async () => {
    const s = first; clearTimeout(rest);
    if (!s) return; // (a chip that was dragged here, or a finger that rested)
    first = null; light(null);
    if (!can() || own(s.id) || value === null) return showCard(s);
    ctx.vibrate?.(12); await bet(s.id, value);
  });
  function showCard(s) { card = s?.id ?? null; drawCard(); glow(); }
  root.addEventListener("pointerdown", (e) => { if (card && !e.target.closest(".cd-cloth")) showCard(null); });
  function drawCard() {
    const el = $(".cd-card"), s = card && SPOTS.get(card);
    el.hidden = !s;
    if (!s) return;
    const n = (view.phase === "pay" || view.over) && view.last ? view.last.n : null, all = whoBet(s.id, view.bets, view.asks).filter((b) => view.players.some((p) => p.seat === b.seat)), [, t] = at(s.x, s.y), low = t > 50;
    el.style.top = low ? "auto" : `calc(${t}% + 20px)`; el.style.bottom = low ? `calc(${100 - t}% + 20px)` : "auto";
    put(el, `<h4>${s.kind === "number" ? `<u class="${colorOf(s.n[0])}">${s.n[0]}</u>` : `<b>${esc(s.name)}</b>`}<span>pays ${pays(s.id)} to 1</span><button type="button" data-shut aria-label="Close">✕</button></h4>${all.map((b) => `<p><i style="background:${playerColor(info, b.seat)}"></i>${b.seat === view.seat ? "You" : esc(view.players.find((p) => p.seat === b.seat).name)}${b.on || b.note ? ` <small>${esc([b.on && `on ${b.on}`, b.note].filter(Boolean).join(", "))}</small>` : ""}<b>${b.amount}${n === null ? "" : SPOTS.get(b.spot).n.includes(n) ? `, won ${b.amount * pays(b.spot)}` : ", lost"}</b></p>`).join("") || "<p>Nobody has bet here.</p>"}${can() ? `<div>${own(s.id) ? `<button type="button" data-take="${s.id}">Take it back</button>` : ""}${value !== null ? `<button type="button" class="primary" data-more="${s.id}" data-amount="${value}" ${view.points < value ? "disabled" : ""}>Put ${value}${own(s.id) ? " more" : " there"}</button>` : ""}</div>${value === null ? `<div class="cd-few"><span>${own(s.id) ? "Put more" : "Put there"}</span>${VALUES.map((v) => `<button type="button" class="cd-chip" data-more="${s.id}" data-amount="${v}" ${view.points < v ? "disabled" : ""}><span>${v}</span></button>`).join("")}</div>` : ""}` : ""}`);
  }
  // Or a chip is pulled out of the row onto the cloth: held where it was taken, but on this small cloth it rises above a finger as it goes, so that the number is seen. Let go beside the cloth it glides back.
  $(".cd-chips").addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b || b.disabled || e.button > 0 || !can()) return;
    const amount = Number(b.dataset.v), from = b.getBoundingClientRect(), x0 = from.left + from.width / 2, y0 = from.top + from.height / 2 + scrollY;
    let h = null, x = 0, y = 0, slide = 0;
    const over = () => { const s = can() ? spotOf({ clientX: x, clientY: y }) : null; if (s?.id !== aim?.id) light(s); };
    const place = () => { h.style.left = `${x}px`; h.style.top = `${y}px`; over(); };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!h) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 10) return;
        h = copy(b); draw(); ctx.vibrate?.(8);
        // At the screen's lower or upper edge the page moves on, as long as some of the cloth is out of sight there.
        slide = setInterval(() => { const r = field.getBoundingClientRect(), by = y > innerHeight - 70 && r.bottom > innerHeight - 8 ? 7 : y < 110 && r.top < 80 ? -7 : 0; if (by) { scrollBy(0, by); over(); } }, 16);
      }
      x = x0 + ev.clientX - e.clientX; y = from.top + from.height / 2 + ev.clientY - e.clientY - (e.pointerType === "mouse" ? 0 : Math.min(44, 0.5 * Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY))); place();
    };
    const up = async (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      for (const [n, g] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.removeEventListener(n, g);
      clearInterval(slide);
      if (!h) return;
      const s = ev.type === "pointerup" && can() ? aim : null;
      light(null);
      if (s) {
        ctx.vibrate?.(12);
        const mine = (letGo = { spot: s.id, at: [x, y], h }), r = await bet(s.id, amount);
        if (r?.ok !== false) return void setTimeout(() => { if (letGo === mine) letGo = null; h.remove(); }, 1200);
        if (letGo === mine) letGo = null;
      }
      go(h, [x, y], [x0, y0 - scrollY], 0);
    };
    for (const [n, g] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.addEventListener(n, g);
  });
  const can = () => view && view.phase === "bet" && me() && !me().done;
  function hint() {
    const s = aim, mine = view ? new Map() : null;
    for (const b of view?.mine ?? []) mine.set(b.spot, (mine.get(b.spot) ?? 0) + b.amount);
    put($(".cd-hint"), s ? `<b>${esc(s.name)}</b> pays ${pays(s.id)} to 1` : mine?.size ? [...mine].map(([id, n]) => `${esc(SPOTS.get(id).name)} <b>${n}</b>`).join(" · ") : !can() ? "Tap a field to see who bet there." : value === null ? "Your hand is empty: tap a field to see who bet there. Tap a chip to bet." : `Tap a field, or a line between numbers, to put <b>${value}</b> there. Tap the ${value} again to only look.`);
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    // Beside its buttons, or on its cross, the card goes.
    if (e.target.closest(".cd-card") && (!b || b.dataset.shut !== undefined)) return showCard(null);
    if (!b) return;
    if (b.dataset.take) { showCard(null); return void ctx.send("take", { spot: b.dataset.take }); }
    if (b.dataset.more) { showCard(null); return void bet(b.dataset.more, Number(b.dataset.amount)); }
    if (b.dataset.rest !== undefined) { all8 = true; return questions(); }
    if (b.dataset.v) { value = Number(b.dataset.v) === value ? null : Number(b.dataset.v); keep(value); return draw(); }
    if (b.dataset.yes) return void ctx.send(b.dataset.yes, { ...(b.dataset.ask ? { ask: Number(b.dataset.ask) } : {}) });
    // Spin says yes to what is still open from the board, and sets the ball going.
    if (b.dataset.do === "spin") return void (view.phase === "pay" ? ctx.send("next", null) : view.asks.some((a) => a.seat === view.seat) ? ctx.send("yes", { spin: true }) : ctx.send("spin", null));
    if (b.dataset.do) return void ctx.send(b.dataset.do, null);
    if (b.classList.contains("cd-locker")) return void ctx.send("trust", { on: !me().trusts });
    if (b.classList.contains("cd-me")) return sheet(true);
    if (b.dataset.face) { sheet(false); return void ctx.send("face", { face: b.dataset.face }); }
    if (b.dataset.close !== undefined) sheet(false);
  });
  function sheet(open) {
    const s = $(".cd-sheet"); s.hidden = !open;
    if (open) s.innerHTML = `<h3>Who are you tonight?</h3><div>${FACES.map((f) => { const who = view.players.find((p) => p.face === f), own = who?.seat === view.seat; return `<button type="button" data-face="${f}" class="${own ? "own" : ""}" ${who && !own ? "disabled" : ""}><img src="/games/casino/assets/${view.look}/${f}.webp" alt="${who ? esc(own ? "Your picture" : who.name) : "Free"}">${who && !own ? `<small>${esc(who.name)}</small>` : ""}</button>`; }).join("")}</div><button type="button" data-close>Close</button>`;
  }

  // ---------- what fingers did on the board: does the player want that? ----------
  const words = (a) => { const n = (id) => `<b>${esc(SPOTS.get(id).name)}</b>`; return a.from === null ? `<b>${a.amount}</b> on ${n(a.to)}?` : a.to === null ? `Take <b>${a.amount}</b> off ${n(a.from)}?` : `Move <b>${a.amount}</b> from ${n(a.from)} to ${n(a.to)}?`; };
  function questions() {
    const all = view.asks.filter((a) => a.seat === view.seat), el = $(".cd-ask");
    el.hidden = !all.length;
    // The newest three; the others on demand.
    if (all.length < 4) all8 = false;
    const seen = all8 ? all : all.slice(-3), row = (a) => `<div><span>${words(a)}</span><button type="button" data-yes="no" data-ask="${a.id}">No</button><button type="button" class="primary" data-yes="yes" data-ask="${a.id}">Yes</button></div>`;
    put(el, all.length ? `${all.length > seen.length ? `<button type="button" class="cd-rest" data-rest>${all.length - seen.length} more</button>` : ""}${seen.map(row).join("")}${all.length > 1 ? `<div class="cd-all"><button type="button" data-yes="no">None of them</button><button type="button" class="primary" data-yes="yes">Yes to all${all.length > 2 ? ` ${all.length}` : ""}</button></div>` : ""}` : "");
    const newest = Math.max(0, ...all.map((a) => a.id));
    if (newest > asked) { ctx.vibrate?.(40); if (scrollY > 80) scrollTo({ top: 0, behavior: "smooth" }); }
    asked = Math.max(asked, newest);
  }
  // ---------- what has been so far ----------
  function stats() {
    const log = view.log;
    if (!log.length) return `<h3>The evening so far</h3><p class="cd-soft">After the first spin: what the wheel did, how everybody’s points went, and who won what.</p>`;
    const of = (c) => log.filter((r) => colorOf(r.n) === c).length, all = log.length, bar = (c, name) => (of(c) ? `<i class="${c}" style="flex:${of(c)}">${of(c)}×<small>${name}</small></i>` : "");
    let runLen = 0, best = 0, bestC = ""; for (let i = 0; i < all; i++) { const c = colorOf(log[i].n); runLen = i && c === colorOf(log[i - 1].n) ? runLen + 1 : 1; if (runLen > best) { best = runLen; bestC = c; } }
    const freq = new Map(); for (const r of log) freq.set(r.n, (freq.get(r.n) ?? 0) + 1); const top = Math.max(...freq.values()), hot = [...freq].filter(([, c]) => c === top).map(([n]) => n);
    // Everybody's points after each spin, counted back from what they have now (loans left out).
    const lines = view.players.map((p) => { let v = worth(p) + (view.phase === "bet" || view.phase === "spin" ? p.staked : 0); const out = [v]; for (let i = all - 1; i >= 0; i--) { v -= log[i].net[p.seat] ?? 0; out.unshift(v); } return { p, out }; });
    const curves = graph(lines.sort((a) => (a.p.seat === view.seat ? 1 : -1)).map(({ p, out }) => ({ values: out, color: playerColor(info, p.seat), own: p.seat === view.seat })), { w: 320, h: 150, base: view.start, size: 11 });
    const rank = [...view.players].sort((a, b) => worth(b) + b.staked - worth(a) - a.staked);
    const won = log.map((r, i) => { const w = Object.entries(r.net).map(([s, n]) => [Number(s), n]).sort((a, b) => b[1] - a[1])[0]; return w && w[1] > 0 ? { i, n: r.n, seat: w[0], net: w[1] } : { i, n: r.n }; }).reverse().slice(0, 12);
    const name = (s) => esc(view.players.find((p) => p.seat === s)?.name ?? "");
    return `<h3>The wheel</h3><div class="cd-bar">${bar("red", "red")}${bar("zero", "zero")}${bar("black", "black")}</div><p class="cd-soft">${best > 1 ? `Longest run: ${best} times ${bestC}. ` : ""}${top > 1 ? `Most often: ${hot.slice(0, 4).join(", ")} (${top} times).` : "No number has come twice."}</p>
      <h3>The points after each spin</h3>${curves}<div class="cd-legend">${rank.map((p) => `<span><i style="background:${playerColor(info, p.seat)}"></i>${esc(p.name)} <b>${worth(p) + p.staked}</b></span>`).join("")}</div>
      <h3>Who won what</h3><ol class="cd-won">${won.map((w) => `<li><small>${w.i + 1}</small><u class="${colorOf(w.n)}">${w.n}</u>${w.seat === undefined ? `<span class="cd-soft">nobody</span>` : `<span>${name(w.seat)}</span><b>+${w.net}</b>`}</li>`).join("")}</ol>`;
  }
  function draw() {
    const p = me();
    if (!p) return;
    const own = playerColor(info, view.seat), last = view.last, net = last?.net[view.seat];
    box.style.setProperty("--c", own); box.style.setProperty("--ink", inkOn(own)); box.dataset.look = view.look; box.dataset.phase = view.phase;
    put($(".cd-me"), `<img src="/games/casino/assets/${view.look}/${p.face}.webp" alt="">`);
    $(".cd-pts b").textContent = p.points; $(".cd-pts span").textContent = p.owed ? `${p.owed} lent by the house` : p.staked ? `${p.staked} on the cloth` : "points";
    put($(".cd-say"), last ? `<b><u class="${colorOf(last.n)}">${last.n}</u>${net === undefined ? "" : `<em class="${net > 0 ? "up" : net < 0 ? "down" : ""}">${signed(net)}</em>`}</b><span>${net === undefined ? "You sat this one out" : net > 0 ? "You won" : net < 0 ? "The house takes it" : "Even"}</span>`
      : `<b>${view.phase === "spin" ? (view.look === "silver" ? "Rien ne va plus" : "No more bets") : view.closing ? "Last bets" : "Your bets"}</b><span>${view.phase === "spin" ? "Watch the ball on the board" : view.closing ? "The ball is running" : `Spin ${view.round} of ${view.rounds}`}</span>`);
    questions();
    for (const b of box.querySelectorAll("[data-v]")) { b.classList.toggle("sel", Number(b.dataset.v) === value); b.setAttribute("aria-pressed", Number(b.dataset.v) === value); b.disabled = !can() || Number(b.dataset.v) > p.points; }
    $("[data-do=undo]").disabled = $("[data-do=clear]").disabled = !can() || !view.mine.length; $("[data-do=again]").disabled = !can() || !view.before.length;
    const go = $(".cd-spin"), open = view.asks.some((a) => a.seat === view.seat), next = view.phase === "pay" && view.wait;
    go.disabled = !next && (view.phase !== "bet" || view.closing);
    // While the ball runs its rim empties: until then bets are taken.
    const left = view.phase === "bet" && view.closing ? remainingMs(info, "bets") : null;
    if (left === null) go.classList.remove("last"); else if (!go.classList.contains("last")) { go.style.setProperty("--gone", `${left - 8000}ms`); go.classList.add("last"); }
    put(go, next ? "Next" : view.phase === "bet" && view.closing ? "Last<br>bets" : view.mine.length || open ? "Spin" : "Spin<small>no bet</small>");
    const sums = new Map(); for (const b of view.bets) { const s = sums.get(b.spot) ?? new Map(); s.set(b.seat, (s.get(b.seat) ?? 0) + b.amount); sums.set(b.spot, s); }
    put($(".cd-bets"), [...sums].map(([id, by]) => { const s = SPOTS.get(id), [l, t] = at(s.x, s.y), mine = by.get(view.seat), won = last && view.paid.some((x) => x.seat === view.seat && x.spot === id); return `<div data-at="${id}" style="left:${l}%;top:${t}%">${mine ? `<b class="${won ? "won" : last ? "lost" : ""}">${mine}</b>` : ""}<span>${[...by.keys()].filter((x) => x !== view.seat).map((x) => `<i style="background:${playerColor(info, x)}"></i>`).join("")}</span></div>`; }).join(""));
    moved();
    for (const e of field.querySelectorAll("[data-n]")) e.classList.toggle("win", !!last && Number(e.dataset.n) === last.n);
    field.classList.toggle("off", !can()); hint(); if (card) drawCard(); glow();
    put($(".cd-stats"), stats());
    const lock = $(".cd-locker"); lock.hidden = !view.asking; lock.textContent = p.trusts ? "Your chips on the board count at once. Tap to be asked here first." : "This phone asks you about every chip moved on the board. Tap to let them count at once.";
  }
  return {
    update(v, events, i) {
      view = v; info = i;
      if (value !== null && value > v.points && v.phase === "bet") value = [...VALUES].reverse().find((x) => x <= v.points) ?? 10;
      if (events.some((e) => e.name === "landed") && (v.last?.net[v.seat] ?? 0) > 0) ctx.vibrate?.([60, 40, 60]);
      if (events.some((e) => e.name === "closing") && !v.players.find((p) => p.seat === v.seat)?.done) ctx.vibrate?.([80, 60, 80]);
      // The ball is under way: whoever still has questions open has eight seconds.
      if (events.some((e) => e.name === "closing") && v.asks.some((a) => a.seat === v.seat)) scrollTo({ top: 0, behavior: "smooth" });
      const late = events.find((e) => e.name === "dropped")?.data.asks?.filter((a) => a.seat === v.seat) ?? [], what = (a) => (a.to === null ? `${a.amount} off ${SPOTS.get(a.from).name}` : `${a.amount} on ${SPOTS.get(a.to).name}`);
      if (late.length) { ctx.vibrate?.([50, 60, 50]); ctx.toast?.(`Too late: ${late.slice(0, 3).map(what).join(", ")}${late.length > 3 ? ` and ${late.length - 3} more` : ""} didn’t count.`); }
      if (v.phase === "bet" && v.round !== round) { round = v.round; if (round > 1) ctx.vibrate?.(30); }
      draw();
    },
    destroy() {},
  };
}

/** At the end: the player's picture, their place and how their points went. */
export function result(summary, { seat, assetUrl }) {
  const h = summary.highlights;
  if (seat === null || !h?.points || h.points[seat] === undefined) return "";
  useStyles("/games/casino/deck.css");
  const all = Object.values(h.points), place = 1 + all.filter((p) => p > h.points[seat]).length, won = place === 1;
  return `<div class="card cd-end" data-look="${h.look === "silver" ? "silver" : "velvet"}"><img src="${assetUrl(`${h.look === "silver" ? "silver" : "velvet"}/${FACES.includes(h.faces?.[seat]) ? h.faces[seat] : FACES[0]}.webp`)}" alt=""><div><h3>${won ? "The evening is yours" : `Place ${place} of ${all.length}`}</h3><p><b>${Number(h.points[seat])}</b> points</p></div></div>`;
}
