// The guides as pages of the website (D-513): /docs/install/windows and the others, made from the same Markdown files
// that /docs/….md serves to agents. The Markdown is the original. The image's build compiles them once
// (scripts/compile-site-docs.ts) and has no Markdown library at run time; a service started from a checkout compiles
// them on request.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const RELEASE = "https://github.com/klaushofrichter/games-service/releases/download/local-table";
interface Doc { /** The Markdown file in the repository. */ file: string; /** Its download, for the button at the top. */ get?: { href: string; label: string } }
const get = (name: string, label: string) => ({ href: `${RELEASE}/game-table-${name}`, label: `Download ${label}` });
/** The pages, by their address; the Markdown is at the same address with ".md". */
export const SITE_DOCS: Record<string, Doc> = {
  "/docs/install/windows": { file: "docs/install/windows.md", get: get("windows.exe", "for Windows (.exe)") },
  "/docs/install/macos": { file: "docs/install/macos.md", get: get("macos.pkg", "for macOS (.pkg)") },
  "/docs/install/linux": { file: "docs/install/linux.md", get: get("linux.tar.gz", "for Linux (.tar.gz)") },
  "/docs/install/usb-stick": { file: "docs/install/usb-stick.md", get: get("usb-stick.iso", "the USB stick (.iso)") },
  "/docs/install/write-usb-stick": { file: "docs/install/write-usb-stick.md", get: get("usb-stick.iso", "the USB stick (.iso)") },
  "/docs/install/private-games": { file: "docs/install/private-games.md" },
  "/docs/local-docker": { file: "docs/runbooks/local-docker.md" },
  "/docs/game-development": { file: "docs/developers/game-development.md" },
  "/docs/players-come-and-go": { file: "docs/developers/players-come-and-go.md" },
};
export type SiteDocPath = `/docs/${string}`;
export const isSiteDoc = (path: string): path is SiteDocPath => Object.hasOwn(SITE_DOCS, path);

export const docFile = (path: string) => fileURLToPath(new URL(`../../../${SITE_DOCS[path]!.file}`, import.meta.url));
/** The compiled pages in the image: { "/docs/…": SiteDoc }. Not in a checkout. */
export const COMPILED_DOCS = fileURLToPath(new URL("../public/site-docs.json", import.meta.url));

/** A compiled guide: its title and first words as plain text, its sections, and the text as HTML. */
export interface SiteDoc { title: string; description: string; sections: { id: string; text: string }[]; html: string }

let compiled: Promise<Record<string, SiteDoc> | null> | undefined;
async function siteDoc(path: SiteDocPath): Promise<SiteDoc> {
  compiled ??= readFile(COMPILED_DOCS, "utf8").then((s) => JSON.parse(s) as Record<string, SiteDoc>, () => null);
  const kept = (await compiled)?.[path];
  if (kept) return kept;
  const { compileDoc } = await import("./site-docs-compile.ts");
  return compileDoc(path, await readFile(docFile(path), "utf8"));
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** The page site-pages/doc.html with a guide in it. */
export async function fillDoc(path: SiteDocPath, page: string): Promise<string> {
  const doc = await siteDoc(path), file = SITE_DOCS[path]!.get;
  const parts: Record<string, string> = {
    docTitle: esc(doc.title), docDescription: esc(doc.description), docHtml: doc.html, docSource: `${path}.md`,
    docGet: file ? `<a class="btn primary" href="${file.href}">${file.label}</a>` : "",
    docSections: doc.sections.map((s) => `<li><a href="#${s.id}">${esc(s.text)}</a></li>`).join(""),
  };
  return page.replace(/\{\{(doc[A-Z]\w+)\}\}/g, (all, name: string) => parts[name] ?? all);
}
