// The end of the journey (D-468): who won the evening, everybody's places, and how their points went from station to station.
import { esc } from "/shared/board-kit.js";
import { DISMAY, JOY, nth, portrait } from "/games/holdem/assets/table.js";
import { placeAt } from "/games/holdem/assets/journey.js";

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
 * Everybody's points over the evening: a line for each player in their color, the stations as upright lines with their names.
 * `mine`: the one that stands out (a phone's own); `small`: without names.
 */
export function curves(v, color, { w = 1100, h = 330, mine = null, small = false } = {}) {
  const trail = v.ending?.trail ?? [], hands = trail.length - 1, top = Math.max(1, ...trail.flat()), L = small ? 4 : 64, R = small ? 4 : 150, T = small ? 6 : 34, B = small ? 6 : 26;
  if (hands < 1) return "";
  const x = (i) => L + ((w - L - R) * i) / hands, y = (n) => h - B - ((h - T - B) * n) / top, r = (n) => n.toFixed(1);
  const parts = v.journey.parts, legs = v.journey.legs;
  const stations = parts.length < 2 ? "" : parts.filter((p) => p.from - 1 <= hands).map((p, k) => `<line class="st" x1="${r(x(p.from - 1))}" x2="${r(x(p.from - 1))}" y1="${T - 6}" y2="${h - B}"/>${small ? "" : `<text class="st" x="${r(x(p.from - 1))}" y="${T - 14}" text-anchor="${k ? "middle" : "start"}">${esc(placeAt(k, legs))}</text>`}`).join("");
  const line = (p, i) => `<polyline class="${mine === null ? "" : p.seat === mine ? "mine" : "other"}" style="stroke:${color(p.seat)}" points="${trail.map((t, k) => `${r(x(k))},${r(y(t[i]))}`).join(" ")}"/>`;
  // The names at the right end, moved apart where they would touch.
  const ends = v.players.map((p, i) => ({ p, y: y(trail.at(-1)[i]) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 25); });
  const over = Math.max(0, (ends.at(-1)?.y ?? 0) - (h - 6));
  for (let i = ends.length - 1; i >= 0; i--) ends[i].y = Math.min(ends[i].y - (i === ends.length - 1 ? over : 0), i < ends.length - 1 ? ends[i + 1].y - 25 : Infinity);
  const names = small ? "" : ends.map(({ p, y: at }) => `<text class="who" x="${w - R + 14}" y="${r(at + 6)}" style="fill:${color(p.seat)}">${esc(plain(p.name).slice(0, 12))}</text>`).join("");
  const scale = small ? "" : [0, top / 2, top].map((n) => `<text class="st" x="${L - 10}" y="${r(y(n) + 6)}" text-anchor="end">${Math.round(n)}</text>`).join("");
  return `<svg class="he-curves" viewBox="0 0 ${w} ${h}" role="img" aria-label="Everybody's points, hand by hand">${stations}${scale}${v.players.map(line).join("")}${names}</svg>`;
}

/** The announcement in the middle of the board: the same for both long sides, each half turned to its own. */
export function announcement(v, color, url) {
  const { won, says, points } = headline(v), others = ranking(v).filter((p) => p.place > 1);
  const words = `<small>Sunrise Terminus · the end of the line</small><h2>${esc(says)}</h2><p><b>${points}</b> points</p><p class="tell">${(v.ending?.highlights ?? []).map((x) => `${esc(x.what)}: <b>${esc(x.value)}</b>, ${esc(together(x.seats.map((s) => plain(v.players.find((p) => p.seat === s)?.name ?? "?")).slice(0, 2)))}`).join(" · ")}</p><p class="more">Tap for the whole journey</p>`;
  const list = `<ol>${others.map((p) => `<li style="--seat:${color(p.seat)}"><i>${nth(p.place)}</i><span class="pic">${pictured(p, url, mood(p))}</span><b>${esc(plain(p.name))}</b><em>${p.out ? "out" : p.stack}</em></li>`).join("")}</ol>`;
  const half = (side) => `<div class="half ${side}"><div class="words">${words}</div>${list}</div>`;
  return `<div class="won">${won.slice(0, 3).map((p) => `<span class="pic" style="--seat:${color(p.seat)}">${pictured(p, url, JOY)}</span>`).join("")}</div>${half("near")}${half("far")}`;
}
