// Test game Keeper (D-302): the favourites the table keeps, and a button that adds one from this screen.
export function mount(root, ctx) {
  root.innerHTML = `<div class="keeper" style="position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:16px;font-size:28px">
    <div>Keeper</div><div class="keeper-list">…</div><button type="button" class="keeper-add">Add a favourite</button></div>`;
  const list = root.querySelector(".keeper-list");
  let favs = [];
  const load = async () => {
    if (!ctx.store) return void (list.textContent = "no store");
    try {
      favs = (await ctx.store.get("favourites")) ?? [];
    } catch {
      return void setTimeout(load, 500); // the table gave no answer just now: ask again, never take it for "none"
    }
    list.textContent = favs.length ? favs.join(", ") : "none";
  };
  const off = ctx.store?.onChange(load);
  root.querySelector(".keeper-add").addEventListener("click", async () => {
    await ctx.store?.set("favourites", [...favs, `board ${favs.length + 1}`]); // this screen is not told of its own change: it reads again itself
    load();
  });
  load();
  // A switch kept there too, for the settings window (D-517): `large` for everybody, `plain` for developers (Advanced).
  const on = { large: false, plain: false };
  const read = async () => { for (const k of Object.keys(on)) on[k] = (await ctx.store?.get(k)) ?? false; };
  read();
  const heard = ctx.store?.onChange((k, v) => (k in on ? (on[k] = v ?? false) : k === null && read()));
  const item = (key, label, more) => ({ type: "toggle", label, value: on[key], onChange: (v) => ((on[key] = v), ctx.store?.set(key, v)), ...more });
  return { update() {}, settings: () => [item("large", "Large favourites"), item("plain", "Plain favourites", { developer: true })], destroy: () => (off?.(), heard?.()) };
}
