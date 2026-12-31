// A small graph with a scale, for the board and the phone: points (or what the bank has) after each spin.
/** A round number that suits as a step: 50, 100, 200, 500, … */
function stepFor(span, most) { let s = 10; for (const k of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) { s = k * 10; if (span / s <= most) break; } return s; }
/** `lines`: [{ values, color, own? }], each with what was there at the start and after every spin; `base`: where the dashed line lies. */
export function graph(lines, { w, h, base, size = 11, most = 3 }) {
  const all = [...lines.flatMap((l) => l.values), base], lo = Math.min(...all), hi = Math.max(...all), step = stepFor(Math.max(hi - lo, 20), most), a = Math.floor(lo / step) * step, b = Math.max(Math.ceil(hi / step) * step, a + step);
  const say = (n) => (n < 0 ? `−${-n}` : String(n)), left = 8 + size * 0.6 * Math.max(say(a).length, say(b).length), low = h - size - 6, n = Math.max(1, Math.max(...lines.map((l) => l.values.length)) - 1);
  const X = (i) => left + ((w - left - 8) * i) / n, Y = (v) => 6 + ((low - 6) * (b - v)) / (b - a), marks = []; for (let v = a; v <= b; v += step) marks.push(v);
  // Every spin gets its number, or every second, fifth, tenth.
  const every = [1, 2, 5, 10, 20].find((k) => (k * (w - left)) / n > size * 1.9) ?? 50;
  return `<svg class="graph" viewBox="0 0 ${w} ${h}" style="font-size:${size}px">${marks.map((v) => `<line class="${v === base ? "base" : ""}" x1="${left}" x2="${w - 8}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${left - 4}" y="${(Y(v) + size * 0.35).toFixed(1)}" text-anchor="end">${say(v)}</text>`).join("")}${marks.includes(base) ? "" : `<line class="base" x1="${left}" x2="${w - 8}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}"/>`}`
    + Array.from({ length: n }, (_, i) => i + 1).filter((i) => i % every === 0).map((i) => `<text x="${X(i).toFixed(1)}" y="${h - 3}" text-anchor="middle">${i}</text>`).join("")
    + lines.map((l) => `<polyline class="${l.own ? "own" : ""}" stroke="${l.color}" points="${l.values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}"/>${l.own ? l.values.map((v, i) => (i ? `<circle fill="${l.color}" cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === l.values.length - 1 ? 4 : 2.6}"/>` : "")).join("") : ""}`).join("") + "</svg>";
}
