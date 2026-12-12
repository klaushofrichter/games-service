// The desktop images on the website (D-390): the pictures of docs/install/wallpapers/, shown on "/desktop-images" and
// served at /site/wallpapers/<file>.jpg. That folder stays their one source: its README's table names each picture and
// its caption, and the files are read from it (the cloud image carries docs/install, deploy/cloud.Dockerfile). A new
// picture is a file and a row there; the page and its route follow.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { esc } from "./auth.ts";

export const WALLPAPER_DIR = fileURLToPath(new URL("../../../docs/install/wallpapers/", import.meta.url));
export const WALLPAPER_README = `${WALLPAPER_DIR}README.md`;
const README_URL = "https://github.com/klaushofrichter/games-service/blob/main/docs/install/wallpapers/README.md";

export interface Wallpaper { file: string; caption: string }

/** The pictures in the README's table, in its order: "| `name.jpg` | what it shows |". */
export function parseWallpapers(readme: string): Wallpaper[] {
  return [...readme.matchAll(/^\|\s*`([a-z0-9-]+\.jpg)`\s*\|\s*(.+?)\s*\|\s*$/gm)].map((m) => ({ file: m[1]!, caption: m[2]!.charAt(0).toUpperCase() + m[2]!.slice(1) }));
}
export async function wallpapers(): Promise<Wallpaper[]> {
  return parseWallpapers(await readFile(WALLPAPER_README, "utf8"));
}
/** The file of a picture the README lists (only those are served), or undefined. */
export async function wallpaperFile(file: string): Promise<string | undefined> {
  return (await wallpapers()).some((w) => w.file === file) ? `${WALLPAPER_DIR}${file}` : undefined;
}

/**
 * The page's places: {{slides}}, the carousel's pictures (the first two load with the page, the others when the carousel
 * comes near them: data-src); {{list}}, every picture with its full-size link; {{readme}}, the README on GitHub.
 */
export async function fillWallpapers(html: string): Promise<string> {
  const all = await wallpapers();
  const src = (w: Wallpaper) => `/site/wallpapers/${w.file}`;
  const slides = all
    .map((w, i) => `<figure class="dw-shot" data-caption="${esc(w.caption)}" data-full="${src(w)}"${i ? ' aria-hidden="true"' : ""}><img ${i < 2 ? "src" : "data-src"}="${src(w)}" alt="${esc(w.caption)}" width="1920" height="1080"${i ? "" : ' fetchpriority="high"'}></figure>`)
    .join("\n            ");
  const list = all.map((w, i) => `<li><span class="dw-n">${i + 1}</span><span>${esc(w.caption)}</span><a href="${src(w)}" target="_blank" rel="noopener">Full size</a></li>`).join("\n        ");
  return html.replace(/\{\{(slides|list|readme)\}\}/g, (_, name: string) => ({ slides, list, readme: README_URL })[name]!);
}
