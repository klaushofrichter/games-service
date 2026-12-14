// Lamps phone (D-403): pick a colour and light your lamp at any time (quiet intents: the board shows them at once, no
// move is made), and place your colour on your turn (the move).
import { remainingMs } from "/shared/board-kit.js";

const COLORS = ["#e5484d", "#f2d24b", "#7fd18b", "#5fb7e8"];
const NAMES = ["Red", "Yellow", "Green", "Blue"];

export function mount(root, ctx) {
  root.innerHTML = `<div class="card"><div class="lp-status" style="font-size:1.1em"></div><div class="muted lp-clock" style="min-height:1.4em"></div></div>
    <div class="choices lp-colors" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${COLORS.map((c, k) => `<button data-color="${k}" style="border:4px solid ${c}">${NAMES[k]}</button>`).join("")}</div>
    <div style="display:flex;gap:10px;margin-top:14px"><button class="lp-light" style="flex:1">Light my lamp</button><button class="primary lp-place" style="flex:1">Place</button></div>`;
  let view = null;
  let info = null;
  // The pick shows at once: the table answers, but the phone need not wait for it (the last one wins).
  let shown = null;
  root.querySelectorAll("[data-color]").forEach((b) =>
    b.addEventListener("click", () => {
      shown = Number(b.dataset.color);
      draw();
      ctx.send("pick", { color: shown });
    }),
  );
  root.querySelector(".lp-light").addEventListener("click", () => ctx.send("light"));
  root.querySelector(".lp-place").addEventListener("click", () => ctx.send("place", {}));
  const clock = () => {
    const ms = view?.myTurn && view.turnMs ? remainingMs(info, "turn") : null;
    root.querySelector(".lp-clock").textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s left: then your picked colour is placed`;
  };
  const tick = setInterval(clock, 250);
  function draw() {
    if (!view) return;
    const picked = shown ?? view.picked;
    root.querySelectorAll("[data-color]").forEach((b) => b.classList.toggle("picked", Number(b.dataset.color) === picked));
    root.querySelector(".lp-light").textContent = view.lit ? "Turn my lamp off" : "Light my lamp";
    root.querySelector(".lp-place").disabled = !view.myTurn || picked === null;
    root.querySelector(".lp-status").textContent = view.placed >= view.total ? "All colours placed" : view.myTurn ? (picked === null ? "Your turn: pick a colour" : `Your turn: place ${NAMES[picked]}`) : "Pick a colour while you wait";
    clock();
  }
  return {
    update(v, _events, i) {
      view = v;
      info = i;
      if (shown === v.picked) shown = null;
      draw();
    },
    destroy: () => clearInterval(tick),
  };
}
