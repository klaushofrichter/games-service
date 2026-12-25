// The end of the journey (D-468): who won the evening, everybody's places, and how their points went from station to station.
import { esc } from "/shared/board-kit.js";
import { DISMAY, JOY, nth, portrait } from "/games/holdem/assets/table.js";

/** Everybody, the winners first. */
export const ranking = (v) => [...v.players].sort((a, b) => a.place - b.place || a.seat - b.seat);
const plain = (name) => name.replace(/ \(AI\)$/, "");
/** Several names in a sentence. */
export const together = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
export const headline = (v) => { const won = v.players.filter((p) => p.place === 1); return { won, says: `${together(won.map((p) => plain(p.name)))} ${won.length > 1 ? "share" : "wins"} the journey`, points: won[0].stack }; };
/** A picture with a face for the moment: joy, dismay, or as always. */
export const pictured = (p, url, pose = 0) => portrait(p, url).replace('class="he-pic cast" style="', `class="he-pic cast" style="background-position:${pose * 20}% 0;`);
export const mood = (p) => (p.place === 1 ? JOY : p.out ? DISMAY : 0);

/**
 * A phone's look at everybody's points over the evening: a line for each player in their color, the stations as upright lines.
 * One's own line stands out; a tap on a picture lights that player's line beside it, "All" lights all of them. No script: the
 * page it stands on is the platform's.
 */
export function curves(v, color, url, mine) {
  const w = 330, h = 170, trail = v.ending?.trail ?? [], hands = trail.length - 1, top = Math.max(1, ...trail.flat());
  if (hands < 1) return "";
  const x = (i) => 4 + ((w - 8) * i) / hands, y = (n) => h - 6 - ((h - 12) * n) / top, r = (n) => n.toFixed(1), parts = v.journey.parts;
  const stations = parts.length < 2 ? "" : parts.slice(1).filter((p) => p.from - 1 <= hands).map((p) => `<line class="st" x1="${r(x(p.from - 1))}" x2="${r(x(p.from - 1))}" y1="0" y2="${h}"/>`).join("");
  const line = (p, i) => `<polyline class="${p.seat === mine ? "mine" : `of-${p.seat}`}" style="stroke:${color(p.seat)}" points="${trail.map((t, k) => `${r(x(k))},${r(y(t[i]))}`).join(" ")}"/>`;
  const others = ranking(v).filter((p) => p.seat !== mine);
  const pick = (id, inner, says) => `<label class="pick"><input type="radio" name="he-curve" value="${id}">${inner}<span>${esc(says)}</span></label>`;
  return `<div class="he-way"><svg class="he-curves" viewBox="0 0 ${w} ${h}" role="img" aria-label="Everybody's points, hand by hand">${stations}${v.players.map((p, i) => [p, i]).sort((a, b) => (a[0].seat === mine) - (b[0].seat === mine)).map(([p, i]) => line(p, i)).join("")}</svg>
    <div class="picks" role="group" aria-label="Whose points">${pick("all", `<i class="all">All</i>`, "players")}${others.map((p) => pick(p.seat, `<i class="pic" style="--seat:${color(p.seat)}">${pictured(p, url)}</i>`, plain(p.name))).join("")}</div></div>`;
}

/** The announcement in the middle of the board: the same for both long sides, each half turned to its own. */
export function announcement(v, color, url) {
  const { won, says, points } = headline(v), others = ranking(v).filter((p) => p.place > 1);
  const words = `<small>Sunrise Terminus · the end of the line</small><h2>${esc(says)}</h2><p><b>${points}</b> points</p><p class="tell">${(v.ending?.highlights ?? []).map((x) => `${esc(x.what)}: <b>${esc(x.value)}</b>, ${esc(together(x.seats.map((s) => plain(v.players.find((p) => p.seat === s)?.name ?? "?")).slice(0, 2)))}`).join(" · ")}</p>`;
  const list = `<ol>${others.map((p) => `<li style="--seat:${color(p.seat)}"><i>${nth(p.place)}</i><span class="pic">${pictured(p, url, mood(p))}</span><b>${esc(plain(p.name))}</b><em>${p.out ? "out" : p.stack}</em></li>`).join("")}</ol>`;
  const half = (side) => `<div class="half ${side}"><div class="words">${words}<button type="button" data-replay>⟲ Replay</button></div>${list}</div>`;
  return `<div class="won">${won.slice(0, 3).map((p) => `<span class="pic" style="--seat:${color(p.seat)}">${pictured(p, url, JOY)}</span>`).join("")}</div>${half("near")}${half("far")}`;
}
