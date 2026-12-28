// A guide's Markdown as HTML (D-513; site-docs.ts). Its own file, because the library is there only when the image is
// built and in a checkout.
import { Marked, type Token, type Tokens } from "marked";
import { posix } from "node:path";
import { SITE_DOCS, type SiteDoc } from "./site-docs.ts";

const BLOB = "https://github.com/klaushofrichter/games-service/blob/main";
const PAGE_OF = new Map(Object.entries(SITE_DOCS).map(([path, d]) => [d.file, path]));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** The words of parsed Markdown, without their markup. */
const words = (tokens: Token[]): string => tokens.map((t) => ("tokens" in t && t.tokens ? words(t.tokens) : t.type === "br" ? " " : "text" in t ? String(t.text) : "")).join("");
/** A heading's address as GitHub makes it, so that "#options" works in both places. */
export const slug = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M} _-]/gu, "").replaceAll(" ", "-");

/** Where a link of a guide leads on the website: another guide's page, else the file on GitHub. */
export function docLink(href: string, file: string): string {
  const blob = href.startsWith(`${BLOB}/`) ? href.slice(BLOB.length + 1) : null;
  if (href.startsWith("#") || (blob === null && /^[a-z][a-z0-9+.-]*:/i.test(href))) return href;
  const [to, at] = (blob ?? href).split("#") as [string, string?];
  const target = blob === null ? posix.normalize(posix.join(posix.dirname(file), to)) : to;
  return `${PAGE_OF.get(target) ?? `${BLOB}/${target}`}${at === undefined ? "" : `#${at}`}`;
}

export function compileDoc(path: string, md: string): SiteDoc {
  const { file } = SITE_DOCS[path]!;
  const used = new Map<string, number>(), sections: SiteDoc["sections"] = [];
  let title = "";
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }: Tokens.Heading) {
        const html = this.parser.parseInline(tokens), text = words(tokens);
        if (depth === 1 && !title) return (title = text), "";
        const base = slug(text), n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        if (depth === 2) sections.push({ id, text });
        return `<h${depth} id="${esc(id)}">${html}</h${depth}>\n`;
      },
      link({ href, tokens }: Tokens.Link) {
        const to = docLink(href, file), away = /^https?:/.test(to) && !to.includes("/releases/download/");
        return `<a href="${esc(to)}"${away ? ` target="_blank" rel="noopener noreferrer"` : ""}>${this.parser.parseInline(tokens)}</a>`;
      },
      table(t: Tokens.Table) {
        const row = (cells: Tokens.TableCell[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join("")}</tr>`;
        return `<div class="md-table"><table><thead>${row(t.header, "th")}</thead><tbody>${t.rows.map((r) => row(r, "td")).join("")}</tbody></table></div>\n`;
      },
      html: ({ text }: Tokens.HTML | Tokens.Tag) => esc(text), // our guides have none: what looks like it stays text
    },
  });
  const parsed = marked.lexer(md);
  const html = marked.parser(parsed);
  const intro = parsed.find((t) => t.type === "paragraph");
  const first = (intro ? words([intro]) : "").replace(/\s+/g, " ");
  const description = first.length > 180 ? `${first.slice(0, 180).replace(/\s+\S*$/, "")} …` : first;
  return { title, description, sections, html };
}
