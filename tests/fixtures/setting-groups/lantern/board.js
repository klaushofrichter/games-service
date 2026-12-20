// Test game Lantern: nothing to draw.
export function mount(root) {
  root.innerHTML = `<div style="position:absolute;inset:0;display:grid;place-items:center;font-size:40px">Lantern</div>`;
  return { update() {}, destroy() {} };
}
