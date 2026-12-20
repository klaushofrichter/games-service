// Test game Lantern: nothing on the phone.
export function mount(root) {
  root.innerHTML = `<div style="position:absolute;inset:0;display:grid;place-items:center;font-size:20px">Lantern</div>`;
  return { update() {}, destroy() {} };
}
