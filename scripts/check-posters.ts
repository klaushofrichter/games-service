// Checks the posters of a folder of games (D-509, developer guide section 4 "The poster"): the pictures a manifest names
// are there, have the right shape, are large enough for a 4K board and small enough for a table to load quickly.
//   node scripts/check-posters.ts [games-dir ...]        (a game repository: node .games-service/scripts/check-posters.ts games)
// A game without a poster is fine: the lobby makes its own. Exit 1 when a poster has a problem.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { posterSchema } from "../packages/protocol/src/index.ts";

/** What each picture should be: its shape, the least width that looks right today, the advised one, and the most bytes. */
export const POSTER_PICTURES = {
  wide: { ratio: 16 / 9, shape: "16:9", least: 1200, advised: "1600 × 900", bytes: 600_000 },
  square: { ratio: 1, shape: "1:1", least: 1000, advised: "1400 × 1400", bytes: 700_000 },
  card: { ratio: 16 / 9, shape: "16:9", least: 400, advised: "480 × 270", bytes: 80_000 },
} as const;

/** A WebP, PNG or JPEG picture's size in pixels, from its first bytes; null when it is none of them. */
export function pictureSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 30) return null;
  if (b.toString("latin1", 1, 4) === "PNG") return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === "VP8L") return { width: 1 + (b.readUInt32LE(21) & 0x3fff), height: 1 + ((b.readUInt32LE(21) >>> 14) & 0x3fff) };
    return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const mark = b[i + 1]!;
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** What is wrong with a game's poster, in words; empty when nothing is, or when it has none. */
export function posterProblems(gameDir: string): string[] {
  const given = JSON.parse(readFileSync(join(gameDir, "manifest.json"), "utf8")).poster;
  if (given === undefined) return [];
  const read = posterSchema.strict().safeParse(given);
  if (!read.success) return read.error.issues.map((i) => `${["poster", ...i.path].join(".")}: ${i.message}`);
  const problems: string[] = [];
  for (const part of ["wide", "square", "card"] as const) {
    const file = read.data[part];
    if (!file) continue;
    const say = (what: string) => problems.push(`poster.${part}: ${file} ${what}`);
    const want = POSTER_PICTURES[part];
    if (!existsSync(join(gameDir, file))) { say("is not there"); continue; }
    const size = pictureSize(readFileSync(join(gameDir, file)));
    if (!size) { say("is not a WebP, PNG or JPEG picture"); continue; }
    if (Math.abs(size.width / size.height / want.ratio - 1) > 0.02) say(`is ${size.width} × ${size.height}, not ${want.shape} (${want.advised})`);
    if (size.width < want.least) say(`is only ${size.width} px wide (${want.advised} is advised, ${want.least} the least)`);
    const bytes = statSync(join(gameDir, file)).size;
    if (bytes > want.bytes) say(`has ${Math.round(bytes / 1000)} KB, more than ${want.bytes / 1000} KB`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let bad = 0;
  for (const dir of process.argv.length > 2 ? process.argv.slice(2) : ["games"])
    for (const id of readdirSync(dir).sort()) {
      if (!existsSync(join(dir, id, "manifest.json"))) continue;
      const poster = JSON.parse(readFileSync(join(dir, id, "manifest.json"), "utf8")).poster;
      const problems = posterProblems(join(dir, id));
      bad += problems.length;
      console.log(`${id}: ${problems.length ? "" : poster ? Object.keys(poster).join(", ") : "no poster, the lobby makes its own"}`);
      for (const p of problems) console.log(`  ${p}`);
    }
  process.exit(bad ? 1 : 0);
}
