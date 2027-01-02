// What is heard in the background: seven slow pieces of music for each look, in an order drawn anew each time, one fading into the next, and the room itself. Through the
// board kit's audio, below the chips and the ball; lower while the ball runs. Silent when the table's sound is off. A board
// that nobody has touched yet may not play (D-195): then it begins with the first touch.
import { audio } from "/shared/board-kit.js";
export const TRACKS = { velvet: ["salon", "harbour", "midnight", "terrace", "vibes", "trio", "flute"], silver: ["piano", "closing", "cafe", "clarinet", "cello", "waltz", "trumpet"] };
/** All pieces in a random order (Klaus), the one that was heard last not first: each comes once before any comes again. */
export function shuffled(names, last = null, random = Math.random) {
  const a = [...names];
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  if (a.length > 1 && a[0] === last) a.push(a.shift());
  return a;
}
/** The room's file is a circle with a little of itself before and after, so that no seam is heard. */
const PAD = 0.5, OUT = 8, IN = 6, GAP = 3.5, MUSIC = { off: 0, quiet: 0.05, middle: 0.09, loud: 0.16 }, ROOM = { off: 0, quiet: 0.08, middle: 0.145, loud: 0.26 };

export function background(url, box) {
  let want = null, look = null, playing = null, room = null, bus = null, rest = 0, gone = false, order = [], last = null;
  const to = (g, v, s) => g.gain.setTargetAtTime(v, g.context.currentTime, s / 4);
  const tell = () => { window.casinoMusic = { track: playing?.name ?? null, room: room?.look ?? null, music: want?.music ?? 0, roomLevel: want?.room ?? 0, at: playing?.el.currentTime ?? 0, hurry: () => { if (playing) playing.el.playbackRate = 16; } }; };
  function stopMusic(s = 1.5) { clearTimeout(rest); rest = 0; const p = playing; playing = null; if (p) { to(p.fade, 0, s); setTimeout(() => { p.el.pause(); p.el.removeAttribute("src"); p.el.load(); p.src.disconnect(); p.g.disconnect(); }, s * 1200 + 200); } }
  function stopRoom(s = 1.5) { const r = room; room = null; if (r?.g) { to(r.g, 0, s); r.src.stop(r.g.context.currentTime + s + 0.3); } }
  function startMusic(ac) {
    if (!order.length) order = shuffled(TRACKS[look], last);
    const name = (last = order.shift()), el = new Audio(url(`music/${name}.mp3`)), src = ac.createMediaElementSource(el), fade = ac.createGain(), g = ac.createGain(), p = { name, el, src, fade, g };
    fade.gain.value = 0;
    g.gain.value = want.music;
    src.connect(fade).connect(g).connect(bus);
    playing = p;
    // Towards its end it fades, and the next comes in from under it, so that no piece breaks off and none begins at once (Klaus).
    const next = () => { if (playing !== p) return; stopMusic(OUT); rest = setTimeout(() => { rest = 0; apply(); }, GAP * 1000); tell(); };
    el.ontimeupdate = () => { if (el.duration - el.currentTime < OUT + 1) next(); };
    el.onended = next;
    el.onerror = () => { if (playing === p) { playing = null; rest = setTimeout(() => { rest = 0; apply(); }, 30_000); } };
    el.play().then(() => to(fade, 1, IN), () => { if (playing === p) { playing = null; src.disconnect(); } });
  }
  function startRoom(ac) {
    const r = (room = { look });
    fetch(url(`music/room-${look}.mp3`)).then((x) => x.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buffer) => {
      if (room !== r) return;
      const src = ac.createBufferSource(), g = ac.createGain();
      Object.assign(src, { buffer, loop: true, loopStart: PAD, loopEnd: buffer.duration - PAD });
      g.gain.value = 0; to(g, want.room, 3);
      src.connect(g).connect(bus); src.start(0, PAD);
      Object.assign(r, { src, g }); tell();
    }).catch(() => { if (room === r) room = null; });
  }
  function apply() {
    if (gone || !want) return;
    if (want.look !== look) { stopMusic(); stopRoom(); look = want.look; order = []; }
    if (!want.music) stopMusic();
    if (!want.room) stopRoom();
    if (!want.music && !want.room) return tell();
    const ac = audio();
    if (!ac || ac.state !== "running") return;
    if (bus?.context !== ac) { bus = ac.createGain(); bus.connect(ac.destination); }
    if (want.room && !room) startRoom(ac); else if (room?.g) to(room.g, want.room, 0.8);
    if (want.music && !playing && !rest) startMusic(ac);
    if (playing) to(playing.g, want.low ? want.music / 2 : want.music, want.low ? 1.2 : 2.5);
    tell();
  }
  const touched = () => setTimeout(apply, 120);
  box.addEventListener("pointerdown", touched, true);
  // The table wakes the sound by itself, too; and a board in another tab may have lost it.
  const timer = setInterval(apply, 2000);
  return {
    set(v, info) { const p = info.prefs ?? {}, on = info.sound !== false; want = { look: v.look, low: v.phase === "spin" || v.closing, music: on ? (MUSIC[p.music] ?? MUSIC.quiet) : 0, room: on ? (ROOM[p.room] ?? ROOM.quiet) : 0 }; apply(); },
    destroy() { gone = true; clearInterval(timer); box.removeEventListener("pointerdown", touched, true); stopMusic(0.6); stopRoom(0.6); delete window.casinoMusic; },
  };
}
