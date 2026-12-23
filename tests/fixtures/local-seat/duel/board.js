// Test game Duel: nothing to draw; one display choice for players and one switch for developers (D-459).
export function mount(root) {
  root.innerHTML = `<div style="position:absolute;inset:0;display:grid;place-items:center;font-size:40px">Duel</div>`;
  return {
    update() {},
    settings: ({ info, setPrefs }) => [
      { type: "toggle", label: "Banners", value: !!info?.prefs?.banners, onChange: (on) => setPrefs({ banners: on }) },
      { type: "toggle", developer: true, label: "Show the works", hint: "How it is built inside", value: !!info?.prefs?.works, onChange: (on) => setPrefs({ works: on }) },
    ],
    destroy() {},
  };
}
