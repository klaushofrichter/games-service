// Shared visual materials, procedural textures, SVG perforated faceplate, tactile discs, and mini-field renderer
// for Four in a Row. Imported by both board.js and deck.js so board and phone always share the exact chosen look.
import { inkOn } from "/shared/board-kit.js";

export const COLS = 7;
export const ROWS = 6;

export const FIELD_OPTIONS = [
  { value: "walnut", label: "Walnut & Brass" },
  { value: "metal", label: "Painted Metal" },
  { value: "glass", label: "Frosted Glass" },
  { value: "porcelain", label: "Porcelain" },
];

export const DISC_OPTIONS = [
  { value: "lacquer", label: "Lacquer" },
  { value: "stone", label: "Polished Stone" },
  { value: "coins", label: "Minted Coins" },
  { value: "glass", label: "Sea Glass" },
];

export const TABLE_OPTIONS = [
  { value: "emerald", label: "Emerald Baize" },
  { value: "mahogany", label: "Mahogany" },
  { value: "slate", label: "Dark Slate" },
  { value: "linen", label: "Warm Linen" },
];

export function resolveLooks(prefs = {}) {
  const field = FIELD_OPTIONS.some((o) => o.value === prefs?.field) ? prefs.field : "walnut";
  const discs = DISC_OPTIONS.some((o) => o.value === prefs?.discs) ? prefs.discs : "lacquer";
  const table = TABLE_OPTIONS.some((o) => o.value === prefs?.table) ? prefs.table : "emerald";
  const autoTurn = prefs?.autoTurn !== false;
  return { field, discs, table, autoTurn };
}

/** Mix a #rrggbb hex color toward white (t > 0) or black (t < 0). */
function shadeHex(hex, amount) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return hex || "#d6a94a";
  const n = parseInt(m[1], 16);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const target = amount >= 0 ? 255 : 0;
  const f = Math.abs(amount);
  const nr = clamp(r + (target - r) * f);
  const ng = clamp(g + (target - g) * f);
  const nb = clamp(b + (target - b) * f);
  return `#${((1 << 24) | (nr << 16) | (ng << 8) | nb).toString(16).slice(1)}`;
}

/** Distinct, color-blind-safe embossed geometric mark for each player's discs. */
function emblemPath(emblem, strokeColor, highlightColor) {
  if (emblem === "star") {
    // 4-point compass star + center jewel
    return `<g opacity="0.88">
      <path d="M50 26 L56.2 43.8 L74 50 L56.2 56.2 L50 74 L43.8 56.2 L26 50 L43.8 43.8 Z"
            fill="none" stroke="${highlightColor}" stroke-width="4.2" stroke-linejoin="round" transform="translate(0.9, 1.1)" opacity="0.45"/>
      <path d="M50 26 L56.2 43.8 L74 50 L56.2 56.2 L50 74 L43.8 56.2 L26 50 L43.8 43.8 Z"
            fill="${strokeColor}" fill-opacity="0.22" stroke="${strokeColor}" stroke-width="3.6" stroke-linejoin="round"/>
      <circle cx="50" cy="50" r="3.8" fill="${strokeColor}" opacity="0.85"/>
    </g>`;
  }
  // Concentric twin ring emblem
  return `<g opacity="0.88">
    <circle cx="50.9" cy="51.1" r="21.5" fill="none" stroke="${highlightColor}" stroke-width="4.2" opacity="0.4"/>
    <circle cx="50" cy="50" r="21.5" fill="none" stroke="${strokeColor}" stroke-width="4.2"/>
    <circle cx="50" cy="50" r="10.5" fill="none" stroke="${strokeColor}" stroke-width="3.4"/>
  </g>`;
}

/**
 * Render one tactile playing disc as an inline SVG (viewBox 0 0 100 100).
 * Unified light direction: upper-left (135deg). Every combination stays legible and color-blind distinct.
 */
export function discSvg(color, emblem, style = "lacquer", uid = "d") {
  const light = shadeHex(color, 0.42);
  const mid = color;
  const deep = shadeHex(color, -0.34);
  const rimDark = shadeHex(color, -0.52);
  const ink = inkOn(color);
  const isDarkInk = ink === "#1b1407";
  const markStroke = isDarkInk ? "rgba(24, 16, 6, 0.78)" : "rgba(255, 255, 255, 0.88)";
  const markHi = isDarkInk ? "rgba(255, 255, 255, 0.55)" : "rgba(0, 0, 0, 0.45)";

  if (style === "stone") {
    return `<svg class="fiar-disc-svg style-stone" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="${uid}-bg" cx="32%" cy="28%" r="72%">
          <stop offset="0%" stop-color="${shadeHex(color, 0.3)}"/>
          <stop offset="52%" stop-color="${mid}"/>
          <stop offset="100%" stop-color="${shadeHex(color, -0.4)}"/>
        </radialGradient>
        <clipPath id="${uid}-clip"><circle cx="50" cy="50" r="45"/></clipPath>
      </defs>
      <circle cx="50" cy="50" r="46" fill="${rimDark}"/>
      <circle cx="50" cy="50" r="44.5" fill="url(#${uid}-bg)"/>
      <g clip-path="url(#${uid}-clip)" opacity="0.26">
        <path d="M4 34 Q28 22 54 38 T98 30" fill="none" stroke="${shadeHex(color, 0.65)}" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M0 64 Q34 52 62 72 T102 60" fill="none" stroke="${shadeHex(color, -0.55)}" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M12 18 Q48 28 84 14" fill="none" stroke="${shadeHex(color, -0.45)}" stroke-width="3.2"/>
        <path d="M8 82 Q44 74 88 86" fill="none" stroke="${shadeHex(color, 0.5)}" stroke-width="3"/>
      </g>
      <circle cx="50" cy="50" r="44.5" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
      <ellipse cx="36" cy="27" rx="18" ry="10" transform="rotate(-26 36 27)" fill="rgba(255,255,255,0.22)"/>
      ${emblemPath(emblem, markStroke, markHi)}
    </svg>`;
  }

  if (style === "coins") {
    // Reeded coin edge: 36 milled notches
    const ticks = Array.from({ length: 36 }, (_, k) => {
      const a = (k * 10 * Math.PI) / 180;
      const x1 = (50 + Math.cos(a) * 44).toFixed(1);
      const y1 = (50 + Math.sin(a) * 44).toFixed(1);
      const x2 = (50 + Math.cos(a) * 47.2).toFixed(1);
      const y2 = (50 + Math.sin(a) * 47.2).toFixed(1);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    }).join("");
    return `<svg class="fiar-disc-svg style-coins" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${uid}-metal" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stop-color="${shadeHex(color, 0.55)}"/>
          <stop offset="32%" stop-color="${mid}"/>
          <stop offset="55%" stop-color="${shadeHex(color, 0.28)}"/>
          <stop offset="82%" stop-color="${deep}"/>
          <stop offset="100%" stop-color="${shadeHex(color, -0.48)}"/>
        </linearGradient>
        <linearGradient id="${uid}-well" x1="85%" y1="85%" x2="15%" y2="15%">
          <stop offset="0%" stop-color="${shadeHex(color, 0.32)}"/>
          <stop offset="50%" stop-color="${mid}"/>
          <stop offset="100%" stop-color="${deep}"/>
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="47.5" fill="${rimDark}"/>
      <g stroke="${shadeHex(color, 0.45)}" stroke-width="1.6" opacity="0.65">${ticks}</g>
      <circle cx="50" cy="50" r="44" fill="url(#${uid}-metal)"/>
      <circle cx="50" cy="50" r="38" fill="url(#${uid}-well)" stroke="${shadeHex(color, -0.42)}" stroke-width="1.8"/>
      <circle cx="50" cy="50" r="35.5" fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="1.2" stroke-dasharray="3 2.5"/>
      <path d="M22 28 A34 34 0 0 1 68 19" fill="none" stroke="rgba(255,255,255,0.48)" stroke-width="2.4" stroke-linecap="round"/>
      ${emblemPath(emblem, markStroke, markHi)}
    </svg>`;
  }

  if (style === "glass") {
    return `<svg class="fiar-disc-svg style-glass" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="${uid}-g" cx="34%" cy="30%" r="68%">
          <stop offset="0%" stop-color="${shadeHex(color, 0.65)}" stop-opacity="0.92"/>
          <stop offset="48%" stop-color="${mid}" stop-opacity="0.78"/>
          <stop offset="86%" stop-color="${deep}" stop-opacity="0.88"/>
          <stop offset="100%" stop-color="${rimDark}" stop-opacity="0.95"/>
        </radialGradient>
        <radialGradient id="${uid}-caustic" cx="65%" cy="72%" r="36%">
          <stop offset="0%" stop-color="${shadeHex(color, 0.78)}" stop-opacity="0.68"/>
          <stop offset="100%" stop-color="${mid}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#${uid}-g)" stroke="${shadeHex(color, 0.55)}" stroke-width="2"/>
      <circle cx="50" cy="50" r="43" fill="url(#${uid}-caustic)"/>
      <path d="M21 36 A33 33 0 0 1 62 18" fill="none" stroke="rgba(255,255,255,0.78)" stroke-width="4.5" stroke-linecap="round"/>
      <ellipse cx="32" cy="28" rx="9" ry="5" transform="rotate(-30 32 28)" fill="rgba(255,255,255,0.68)"/>
      <circle cx="50" cy="50" r="39" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.4"/>
      ${emblemPath(emblem, markStroke, markHi)}
    </svg>`;
  }

  // Default: "lacquer" — deep Urushi gloss with rich specular sheen and recessed rim
  return `<svg class="fiar-disc-svg style-lacquer" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <radialGradient id="${uid}-lac" cx="30%" cy="26%" r="74%">
        <stop offset="0%" stop-color="${light}"/>
        <stop offset="42%" stop-color="${mid}"/>
        <stop offset="84%" stop-color="${deep}"/>
        <stop offset="100%" stop-color="${rimDark}"/>
      </radialGradient>
      <linearGradient id="${uid}-lip" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.52)"/>
        <stop offset="45%" stop-color="rgba(255,255,255,0.05)"/>
        <stop offset="100%" stop-color="rgba(0,0,0,0.45)"/>
      </linearGradient>
    </defs>
    <circle cx="50" cy="50" r="46.5" fill="${rimDark}"/>
    <circle cx="50" cy="50" r="44.5" fill="url(#${uid}-lac)"/>
    <circle cx="50" cy="50" r="37" fill="none" stroke="url(#${uid}-lip)" stroke-width="3.2"/>
    <path d="M22 33 A33 33 0 0 1 64 19" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="3.6" stroke-linecap="round"/>
    ${emblemPath(emblem, markStroke, markHi)}
  </svg>`;
}

/**
 * Render the perforated 7x6 front faceplate as an SVG with a REAL `<mask>` cutting out all 42 circular holes,
 * so discs positioned in the layer behind visibly glide past each window as they drop.
 */
export function frontPlateSvg(field = "walnut", dims = { w: 728, h: 636, padX: 28, padTop: 24, pitch: 96, holeR: 39 }, uid = "fp") {
  const { w, h, padX, padTop, pitch, holeR } = dims;
  const rx = Math.round(w * 0.036);
  const baseH = Math.max(12, h - padTop - ROWS * pitch);
  const holes = [];
  const rims = [];
  const slots = [];
  const colLabels = [];
  const showNums = w >= 400;
  const numInk = field === "metal" ? "#0d1c30" : field === "glass" ? "#162b38" : field === "porcelain" ? "#2e200a" : "#241205";
  const numY = h - Math.round(baseH * 0.44);

  for (let c = 0; c < COLS; c++) {
    const sx = padX + c * pitch + pitch * 0.14;
    const sw = pitch * 0.72;
    slots.push(`<rect x="${sx.toFixed(1)}" y="2" width="${sw.toFixed(1)}" height="${Math.max(4, Math.round(padTop * 0.28))}" rx="3" fill="rgba(0,0,0,0.42)" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>`);
    if (showNums) {
      const nx = (padX + (c + 0.5) * pitch).toFixed(1);
      colLabels.push(
        `<text x="${nx}" y="${numY}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, SFMono-Regular, Menlo, sans-serif" font-size="14" font-weight="700" fill="${numInk}" opacity="0.82">${c + 1}</text>`,
      );
    }
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cx = padX + (c + 0.5) * pitch;
      const cy = padTop + (r + 0.5) * pitch;
      holes.push(`<circle cx="${cx}" cy="${cy}" r="${holeR}" fill="black"/>`);
      rims.push(
        `<g class="fiar-hole-rim">
          <circle cx="${cx}" cy="${cy}" r="${holeR}" fill="url(#${uid}-well)"/>
          <circle cx="${cx}" cy="${cy}" r="${holeR + 1.6}" fill="none" stroke="url(#${uid}-bevel)" stroke-width="${Math.max(2.4, holeR * 0.105)}"/>
          <circle cx="${cx}" cy="${cy}" r="${holeR}" fill="none" stroke="rgba(0,0,0,0.52)" stroke-width="${Math.max(1.1, holeR * 0.035)}"/>
        </g>`,
      );
    }
  }

  let defs = "";
  let surface = "";
  let details = "";

  if (field === "metal") {
    defs = `
      <linearGradient id="${uid}-face" x1="12%" y1="6%" x2="88%" y2="94%">
        <stop offset="0%" stop-color="#2c4e78"/>
        <stop offset="38%" stop-color="#1d385a"/>
        <stop offset="76%" stop-color="#142944"/>
        <stop offset="100%" stop-color="#0d1c30"/>
      </linearGradient>
      <linearGradient id="${uid}-bevel" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stop-color="#081322"/>
        <stop offset="50%" stop-color="#223e60"/>
        <stop offset="100%" stop-color="#8ab0db"/>
      </linearGradient>
      <linearGradient id="${uid}-rail" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#c4d3e3"/>
        <stop offset="45%" stop-color="#7c93ad"/>
        <stop offset="100%" stop-color="#45586e"/>
      </linearGradient>`;
    surface = `
      <rect width="${w}" height="${h}" rx="${rx}" fill="url(#${uid}-face)"/>
      <path d="M0 ${h * 0.22} L${w} ${h * 0.04} L${w} ${h * 0.16} L0 ${h * 0.36} Z" fill="rgba(255,255,255,0.06)"/>
      <rect x="6" y="6" width="${w - 12}" height="${h - 12}" rx="${rx - 4}" fill="none" stroke="rgba(182,208,236,0.34)" stroke-width="2"/>`;
    details = `
      <rect x="${padX - 8}" y="${h - baseH + 8}" width="${w - (padX - 8) * 2}" height="${Math.max(8, baseH - 16)}" rx="6" fill="url(#${uid}-rail)" opacity="0.9"/>
      ${[
        [15, 15],
        [w - 15, 15],
        [15, h - 15],
        [w - 15, h - 15],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${Math.max(3, w * 0.007)}" fill="#c8d6e6" stroke="#2c3e55" stroke-width="1.2"/>`)
        .join("")}`;
  } else if (field === "glass") {
    defs = `
      <linearGradient id="${uid}-face" x1="10%" y1="5%" x2="90%" y2="95%">
        <stop offset="0%" stop-color="#e4f2f8" stop-opacity="0.62"/>
        <stop offset="45%" stop-color="#b9d6e4" stop-opacity="0.46"/>
        <stop offset="100%" stop-color="#7da3b8" stop-opacity="0.58"/>
      </linearGradient>
      <linearGradient id="${uid}-bevel" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stop-color="rgba(15,35,48,0.68)"/>
        <stop offset="50%" stop-color="rgba(220,242,252,0.55)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0.92)"/>
      </linearGradient>
      <linearGradient id="${uid}-rail" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9cb2c2"/>
        <stop offset="50%" stop-color="#e4eff5"/>
        <stop offset="100%" stop-color="#869eb0"/>
      </linearGradient>`;
    surface = `
      <rect width="${w}" height="${h}" rx="${rx}" fill="url(#${uid}-face)"/>
      <path d="M0 ${h * 0.14} L${w * 0.65} 0 L${w * 0.92} 0 L0 ${h * 0.42} Z" fill="rgba(255,255,255,0.24)"/>
      <rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="${rx - 2}" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2.5"/>`;
    details = `
      <rect x="${padX - 6}" y="${h - baseH + 9}" width="${w - (padX - 6) * 2}" height="${Math.max(8, baseH - 18)}" rx="5" fill="url(#${uid}-rail)" opacity="0.92"/>`;
  } else if (field === "porcelain") {
    defs = `
      <linearGradient id="${uid}-face" x1="12%" y1="8%" x2="88%" y2="92%">
        <stop offset="0%" stop-color="#f7f3e8"/>
        <stop offset="48%" stop-color="#ebe4d3"/>
        <stop offset="100%" stop-color="#d5ccb8"/>
      </linearGradient>
      <linearGradient id="${uid}-bevel" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stop-color="#8c816d"/>
        <stop offset="52%" stop-color="#e3dccb"/>
        <stop offset="100%" stop-color="#ffffff"/>
      </linearGradient>
      <linearGradient id="${uid}-rail" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#b78f42"/>
        <stop offset="50%" stop-color="#ebd089"/>
        <stop offset="100%" stop-color="#a27c32"/>
      </linearGradient>`;
    surface = `
      <rect width="${w}" height="${h}" rx="${rx}" fill="url(#${uid}-face)"/>
      <path d="M0 ${h * 0.12} Q${w * 0.45} ${h * 0.02} ${w} ${h * 0.2} L${w} 0 L0 0 Z" fill="rgba(255,255,255,0.42)"/>
      <rect x="10" y="10" width="${w - 20}" height="${h - 20}" rx="${Math.max(6, rx - 7)}" fill="none" stroke="#c8a252" stroke-width="1.8" opacity="0.72"/>`;
    details = `
      <rect x="${padX}" y="${h - baseH + 10}" width="${w - padX * 2}" height="${Math.max(7, baseH - 20)}" rx="4" fill="url(#${uid}-rail)"/>`;
  } else {
    // Default: "walnut" — handcrafted dark walnut wood with organic grain & brushed brass inlays
    defs = `
      <linearGradient id="${uid}-face" x1="12%" y1="6%" x2="88%" y2="94%">
        <stop offset="0%" stop-color="#5d3820"/>
        <stop offset="42%" stop-color="#452714"/>
        <stop offset="80%" stop-color="#311a0c"/>
        <stop offset="100%" stop-color="#221107"/>
      </linearGradient>
      <linearGradient id="${uid}-bevel" x1="15%" y1="10%" x2="85%" y2="90%">
        <stop offset="0%" stop-color="#140903"/>
        <stop offset="52%" stop-color="#54331d"/>
        <stop offset="100%" stop-color="#a97848"/>
      </linearGradient>
      <linearGradient id="${uid}-brass" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9e7428"/>
        <stop offset="35%" stop-color="#e5bf6a"/>
        <stop offset="68%" stop-color="#c99c42"/>
        <stop offset="100%" stop-color="#8c641f"/>
      </linearGradient>`;
    const grainLines = Array.from({ length: 16 }, (_, k) => {
      const y = Math.round(((k + 0.5) / 16) * h);
      const wave = (k % 2 === 0 ? 1 : -1) * Math.round(h * 0.012);
      return `<path d="M0 ${y} Q${w * 0.33} ${y + wave} ${w * 0.66} ${y - wave} T${w} ${y}" fill="none" stroke="${k % 3 === 0 ? "#1a0c04" : "#78492a"}" stroke-width="${k % 4 === 0 ? 3.2 : 1.6}" opacity="0.22"/>`;
    }).join("");
    surface = `
      <rect width="${w}" height="${h}" rx="${rx}" fill="url(#${uid}-face)"/>
      <g>${grainLines}</g>
      <rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="${Math.max(6, rx - 6)}" fill="none" stroke="url(#${uid}-brass)" stroke-width="2.2" opacity="0.72"/>`;
    const cLen = Math.max(14, Math.round(w * 0.042));
    details = `
      <rect x="${padX - 4}" y="${h - baseH + 9}" width="${w - (padX - 4) * 2}" height="${Math.max(8, baseH - 18)}" rx="5" fill="url(#${uid}-brass)"/>
      <g fill="none" stroke="url(#${uid}-brass)" stroke-width="${Math.max(2.5, w * 0.006)}" stroke-linecap="round">
        <path d="M12 ${12 + cLen} V18 Q12 12 18 12 H${12 + cLen}"/>
        <path d="M${w - 12} ${12 + cLen} V18 Q${w - 12} 12 ${w - 18} 12 H${w - 12 - cLen}"/>
        <path d="M12 ${h - 12 - cLen} V${h - 18} Q12 ${h - 12} 18 ${h - 12} H${12 + cLen}"/>
        <path d="M${w - 12} ${h - 12 - cLen} V${h - 18} Q${w - 12} ${h - 12} ${w - 18} ${h - 12} H${w - 12 - cLen}"/>
      </g>`;
  }

  return `<svg class="fiar-front-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <defs>
      <radialGradient id="${uid}-well" cx="62%" cy="62%" r="58%">
        <stop offset="0%" stop-color="rgba(0,0,0,0)"/>
        <stop offset="68%" stop-color="rgba(0,0,0,0.12)"/>
        <stop offset="100%" stop-color="rgba(0,0,0,0.52)"/>
      </radialGradient>
      ${defs}
      <mask id="${uid}-mask">
        <rect width="${w}" height="${h}" fill="white"/>
        ${holes.join("")}
      </mask>
    </defs>
    <g mask="url(#${uid}-mask)">
      ${surface}
    </g>
    ${rims.join("")}
    ${slots.join("")}
    ${details}
    ${colLabels.join("")}
  </svg>`;
}

/**
 * Miniature playing field for the phone UI and result card, rendered with the exact same chosen look
 * (field material, disc material, table background, and color-blind-safe emblems).
 */
export function miniFieldHtml(board, winCells, seatColorFn, emblemFn, look, uid = "mini") {
  const { field, discs, table } = resolveLooks(look);
  const dims = { w: 296, h: 260, padX: 12, padTop: 10, pitch: 38.85, holeR: 15.6 };
  const winSet = new Set(winCells ?? []);
  const discLayers = [];
  const winRings = [];
  const pctX = (v) => `${((v / dims.w) * 100).toFixed(3)}%`;
  const pctY = (v) => `${((v / dims.h) * 100).toFixed(3)}%`;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      const seat = board?.[idx];
      if (seat === null || seat === undefined) continue;
      const size = dims.holeR * 2.15;
      const left = dims.padX + c * dims.pitch + (dims.pitch - size) / 2;
      const top = dims.padTop + r * dims.pitch + (dims.pitch - size) / 2;
      discLayers.push(
        `<div class="fmd-disc" style="left:${pctX(left)};top:${pctY(top)};width:${pctX(size)};height:${pctY(size)}">${discSvg(seatColorFn(seat), emblemFn(seat), discs, `${uid}-${idx}`)}</div>`,
      );
      if (winSet.has(idx)) {
        const rs = (dims.holeR + 2) * 2;
        const rl = dims.padX + c * dims.pitch + dims.pitch / 2 - dims.holeR - 2;
        const rt = dims.padTop + r * dims.pitch + dims.pitch / 2 - dims.holeR - 2;
        winRings.push(`<div class="fmd-win" style="left:${pctX(rl)};top:${pctY(rt)};width:${pctX(rs)};height:${pctY(rs)}"></div>`);
      }
    }
  }

  return `<div class="fmd-stage" data-table="${table}" data-field="${field}">
    <div class="fmd-cabinet">
      <div class="fmd-back"></div>
      <div class="fmd-discs">${discLayers.join("")}</div>
      <div class="fmd-front">${frontPlateSvg(field, dims, `${uid}-fp`)}</div>
      <div class="fmd-overlay">${winRings.join("")}</div>
    </div>
  </div>`;
}
