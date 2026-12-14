// Lamps board (D-403): a lamp per player in the middle, lit or dark, ringed with the colour they picked on their phone,
// and the colours placed so far. Picking and lighting are quiet intents: they show here at once and the lamp plays a
// sound, but they are no moves. A player at the table may also tap their own lamp here (a board intent).
import { esc, ping, playerColor, playSound, remainingMs, seatPlates, useStyles } from "/shared/board-kit.js";

const COLORS = ["#e5484d", "#f2d24b", "#7fd18b", "#5fb7e8"];
const NAMES = ["red", "yellow", "green", "blue"];

/** A lamp switched on: a bright click and a hum; off: a lower click. */
function lampSound(on) {
  return (ctx, t, out) => {
    ping(ctx, out, t, { freq: on ? 1900 : 900, partials: [1, 2.1], decay: on ? 0.35 : 0.15, gain: 0.35 });
  };
}

export function mount(root, ctx) {
  useStyles("/games/lamps/board.css");
  root.innerHTML = `<div class="lp-root"><div class="lp-center"><div class="eyebrow">Lamps</div><div class="lp-turn"></div>
    <div class="lp-lamps"></div><div class="lp-clock"></div><div class="lp-row"></div></div></div>`;
  const box = root.querySelector(".lp-root");
  const $ = (s) => root.querySelector(s);
  let view = null;
  let info = null;

  const clock = () => {
    const ms = view && view.turnMs ? remainingMs(info, "turn") : null;
    $(".lp-clock").textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s`;
  };
  const tick = setInterval(clock, 250);

  // A player at the table taps their own lamp: the same quiet intent as on the phone.
  box.addEventListener("click", (e) => {
    const lamp = e.target.closest(".lp-lamp");
    if (!lamp || !info) return;
    const seat = Number(lamp.dataset.seat);
    if ((info.controlSeats ?? []).includes(seat)) ctx.act(seat, "light");
  });

  return {
    update(v, events, i) {
      view = v;
      info = i;
      seatPlates(box, i, (seat) => (v.picked[seat] === null ? "no colour" : NAMES[v.picked[seat]]), { active: v.turnSeat });
      const name = (seat) => i.players.find((p) => p.seat === seat)?.name ?? `seat ${seat}`;
      $(".lp-turn").textContent = v.turnSeat === null ? "All colours placed" : `${name(v.turnSeat)} places a colour`;
      $(".lp-lamps").innerHTML = v.seats
        .map((seat) => {
          const picked = v.picked[seat];
          return `<button type="button" class="lp-lamp${v.lit[seat] ? " lit" : ""}" data-seat="${seat}" style="--seat:${playerColor(i, seat)};--pick:${picked === null ? "transparent" : COLORS[picked]}">
            <span class="lp-bulb"></span><span class="lp-name">${esc(name(seat))}</span></button>`;
        })
        .join("");
      $(".lp-row").innerHTML = v.row.map((r) => `<span class="lp-chip${r.auto ? " auto" : ""}" style="background:${COLORS[r.color]}" title="${esc(name(r.seat))}"></span>`).join("") || `<span class="muted">${v.total} colours to place</span>`;
      for (const e of events) if (e.name === "lamp") playSound(i, "lamp", lampSound(e.data.on));
      clock();
    },
    destroy: () => clearInterval(tick),
  };
}
