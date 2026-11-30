// The games' pages and the game directory on the website (D-344). One page per public game, made from one template
// (public/site-pages/game.html) and three kinds of data:
//   - public/site-games/<id>.json: the rules for players and the score card, taken from the game's own folder by
//     scripts/site-games.ts (the service has no game folders at run time);
//   - public/site-games/shots.json: the carousel's pictures and their captions, from scripts/site-screenshots.py;
//   - GAME_PAGES below: what the website says about each game in its own words, and its links.
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { esc } from "./auth.ts";

const DATA_DIR = fileURLToPath(new URL("../public/site-games/", import.meta.url));

export interface GameLink { href: string; label: string; note: string; sponsored?: boolean }
export interface GamePage {
  id: string;
  /** Where the game comes from, as the landing page's cards name it. */
  from: "built-in" | "extra" | "synth" | "ge150";
  /** One line for the directory's card. */
  line: string;
  /** The page's opening paragraph. */
  lede: string;
  /** What the game keeps on the table (its data, `storage` in the manifest), in a few words. */
  keeps?: string;
  /** Links to other websites about the game, beside its repository. */
  links: GameLink[];
}

const W = "https://en.wikipedia.org/wiki/";
/** The thirteen public games, in the order of the landing page's list. */
export const GAME_PAGES: GamePage[] = [
  {
    id: "holdem", from: "built-in",
    line: "Fixed-limit Texas Hold'em: two private cards on your phone, five shared on the board.",
    lede: "Fixed-limit Texas Hold'em for two to eight. Your two cards stay on your phone; the board shows the shared cards, the pot and every bet, turned toward each seat. AI players in two styles fill the empty seats, side pots are handled, and the game ends with its awards. Points only, never money.",
    links: [{ href: `${W}Texas_hold_%27em`, label: "Texas hold 'em on Wikipedia", note: "The game's history, the betting rounds and the hand rankings." }],
  },
  {
    id: "backgammon", from: "extra",
    line: "Roll, move your checkers on the board, bear off first. AI at six strengths, wildbg among them.",
    lede: "The classic race for two, played on the board itself: roll, then tap or drag your checkers, hit blots and bear off first. Matches up to 100 points with the doubling cube and the Crawford rule, and AI players at six strengths: three of the game's own and three from wildbg, a neural-network engine.",
    links: [{ href: `${W}Backgammon`, label: "Backgammon on Wikipedia", note: "The rules, the doubling cube and the game's long history." }],
  },
  {
    id: "roulette", from: "built-in",
    line: "European single-zero roulette: everyone bets at once from their phone.",
    lede: "European single-zero roulette for one to six. Everyone bets at once from their phone, chips in their colour appear on the board's layout, then the wheel spins. AI players bet in three styles. Points only, never money.",
    links: [{ href: `${W}Roulette`, label: "Roulette on Wikipedia", note: "The wheel, the bets and what each pays." }],
  },
  {
    id: "liars-dice", from: "extra",
    line: "Roll in secret under your phone, bid, or call the last bid a lie.",
    lede: "Everyone rolls in secret under their phone. Bid how many dice of a face are on the table, or call the last bid a lie: the cups lift on the board and the dice are counted. Lose a die when you are wrong; the last player with dice wins. Two to six players, AI players in two styles.",
    links: [{ href: `${W}Liar%27s_dice`, label: "Liar's dice on Wikipedia", note: "The game's variants and where it comes from." }],
  },
  {
    id: "chess", from: "extra",
    line: "Tap or drag your pieces on the board; clocks, and AI players from Elo 400 to 2200.",
    lede: "Classic chess for two, on the board: tap a piece, then its square, or drag it there. Chess clocks from bullet to 30 minutes, or none. AI players use the game's own engine at an Elo from 400 to 2200, or Stockfish or the Lichess cloud over the internet, and the board says which engine made each move.",
    links: [{ href: `${W}Chess`, label: "Chess on Wikipedia", note: "The rules, the openings and the game's history." }],
  },
  {
    id: "pachisi", from: "built-in",
    line: "Race your tokens round the board and home; land on someone to send them back.",
    lede: "Race your tokens around the board and home, for two to four. Roll a 6 to leave the start, touch a token on the board to move it, and land on someone to send them back. AI players at two levels.",
    links: [{ href: `${W}Pachisi`, label: "Pachisi on Wikipedia", note: "The cross and circle game from India, and its relatives." }],
  },
  {
    id: "mexican-train", from: "extra",
    line: "Dominoes up to double twelve: your own train, and the Mexican train everyone shares.",
    lede: "Dominoes for two to eight, up to double twelve. Build your own train of matching tiles from the hub, help yourself to the Mexican train everyone shares, and get rid of your tiles first; your tiles stay on your phone. It is also the demo game for developers: it customises nearly everything the platform lets a game change, down to the board's background.",
    links: [{ href: `${W}Mexican_Train`, label: "Mexican Train on Wikipedia", note: "The rules of the domino game and its variants." }],
  },
  {
    id: "last-card", from: "extra",
    line: "Match the colour or the number, and push your card off your phone onto the pile.",
    lede: "The card game of colours and numbers for two to eight. Match the colour, the number or the symbol, hit the next player with Skips, Reverses and Draw cards, and push your card off the top of your phone: it lands on the pile in the middle of the board. Be first to the target points.",
    links: [
      { href: `${W}Last_card`, label: "Last Card on Wikipedia", note: "The shedding game this one follows." },
      { href: `${W}Crazy_Eights`, label: "Crazy Eights on Wikipedia", note: "The family of games it belongs to." },
    ],
  },
  {
    id: "skat", from: "extra",
    line: "Germany's classic card game by the international rules, for three or four.",
    lede: "Germany's classic card game by the international rules: bid, take the skat, announce your game, ten tricks. Large playing cards on the board and in up to four rows on your phone; fling a card off the top of your phone and it flies into the trick in one smooth motion. With four, the dealer sits out each hand. AI players in three styles, the strongest solving possible deals with a double-dummy solver.",
    links: [
      { href: `${W}Skat_(card_game)`, label: "Skat on Wikipedia", note: "The game's rules, history and terms." },
      { href: "https://www.thebluerings.com/skat-cheat-sheet-standard-deck/", label: "Skat cheat sheet (standard deck)", note: "Card points, the order of the tricks, game values and the bidding ladder on one page, by The Blue Rings." },
      { href: "https://skatgame.net/intro/Reference2.pdf", label: "Skat reference card (PDF)", note: "A compact reference to the rules and the scoring, from skatgame.net." },
    ],
  },
  {
    id: "freecell", from: "built-in",
    line: "Solitaire for one, played on the board: every deal can be solved.",
    lede: "A solitaire for one, played on the board itself: drag the cards with a finger, or tap them. Every deal can be solved, a hint shows the way, and undo takes anything back. Six card designs, chosen on the phone. It is the example of a game for one player on the board.",
    keeps: "The card design you chose.",
    links: [{ href: `${W}FreeCell`, label: "FreeCell on Wikipedia", note: "The game's rules, its history and why nearly every deal can be won." }],
  },
  {
    id: "fm1-synth", from: "synth",
    line: "Not quite a game: the M-VAVE FM-1 or the SMK-37 synthesizer, emulated on the board.",
    lede: "Not quite a game: a pocket synthesizer, the M-VAVE FM-1 or its big sibling the SMK-37, emulated on the board. One player plays its keys, knobs and pads by touch, with as many fingers as they like, and picks one of the community's firmwares on their phone. Built on fm1-emu by Joakim Eriksson, which emulates both devices.",
    keeps: "Starred and hidden firmwares.",
    links: [
      { href: "https://github.com/joakimeriksson/fm1-emu", label: "fm1-emu on GitHub", note: "Joakim Eriksson's emulator of the FM-1 and the SMK-37, which this game is built on." },
      { href: "https://joakimeriksson.github.io/fm1-emu/smk37/", label: "The SMK-37 in fm1-emu", note: "The emulator's page for the SMK-37." },
    ],
  },
  {
    id: "ge150-pro", from: "ge150",
    line: "Not a game either: remote control for a Mooer GE150 Pro guitar effects pedal.",
    lede: "Not a game either: remote control for a Mooer GE150 Pro multi-effects pedal, for electric guitar players. It needs the pedal, connected to the table's computer by USB. The board shows the signal chain, every module's settings and the presets; the phone is a second screen on the music stand that switches sounds and runs a click while you play.",
    keeps: "Saved configurations and quick slots.",
    links: [
      { href: "https://www.mooeraudio.com/products/207.html", label: "GE150 Pro at Mooer", note: "The maker's page for the GE150 Pro and the GE150 Pro Li." },
      { href: "https://www.mooeraudio.com/", label: "Mooer Audio", note: "The maker of the pedal." },
      { href: "https://www.amazon.com/dp/B0FKH1X1YP?tag=game-table-20", label: "MOOER GE150 Pro Li on Amazon (sponsored link)", note: "The battery-powered version of the pedal. This is an affiliate link: as an Amazon Associate we earn from qualifying purchases, at no extra cost to you.", sponsored: true },
    ],
  },
  {
    id: "coin-flip", from: "built-in",
    line: "Everyone guesses heads or tails, then the coin flips. The game to copy for your own.",
    lede: "Everyone guesses heads or tails on their phone, then the coin flips on the board; most right guesses wins. One to eight players. It is the smallest complete game, and the one to copy when you start your own.",
    links: [{ href: `${W}Coin_flipping`, label: "Coin flipping on Wikipedia", note: "Heads or tails, and why a fair coin is fair." }],
  },
];

export const SOURCE: Record<GamePage["from"], { label: string; repo: string }> = {
  "built-in": { label: "Built in", repo: "klaushofrichter/games-service" },
  extra: { label: "extra-games", repo: "klaushofrichter/extra-games" },
  synth: { label: "synth-game", repo: "klaushofrichter/synth-game" },
  ge150: { label: "ge150pro-game", repo: "klaushofrichter/ge150pro-game" },
};

/** What scripts/site-games.ts takes from a game's folder. */
export interface SiteGameData {
  id: string;
  name: string;
  version: string;
  repo: string;
  path: string;
  licence: string;
  players: { min: number; max: number };
  ai: { supported: boolean; options: { label: string; values?: string[]; min?: number; max?: number; step?: number }[] };
  settings: string[];
  storage: boolean;
  rules: { title: string; html: string };
}
export interface Shot { src: string; width: number; height: number; kind: "board" | "phone" | "window"; caption: string }

/** The data files, read again when one changes (as the pages are). */
const kept = new Map<string, { stamp: string; value: unknown }>();
async function json<T>(file: string): Promise<T> {
  const path = DATA_DIR + file;
  const s = await stat(path);
  const stamp = `${s.mtimeMs}/${s.size}`;
  const k = kept.get(path);
  if (k?.stamp === stamp) return k.value as T;
  const value = JSON.parse(await readFile(path, "utf8")) as T;
  kept.set(path, { stamp, value });
  return value;
}
export const gameData = (id: string) => json<SiteGameData>(`${id}.json`);
export const gameShots = async (id: string) => (await json<Record<string, Shot[]>>("shots.json"))[id] ?? [];

/** The data files a page is made from, so that it is made again when one changes. */
export function siteDataFiles(path: string): string[] {
  if (path === "/games" || path.startsWith("/games/")) return [`${DATA_DIR}shots.json`, ...GAME_PAGES.map((g) => `${DATA_DIR}${g.id}.json`)];
  return [];
}
export const gamePage = (id: string) => GAME_PAGES.find((g) => g.id === id);
export const playersText = (p: { min: number; max: number }) => (p.min === p.max ? `${p.min} player${p.min === 1 ? "" : "s"}` : `${p.min}–${p.max} players`);
const GH = "https://github.com/";
const ext = (href: string, text: string, extra = "") => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${extra}>${text}</a>`;

/** The score card: players, AI players, the settings the table remembers, the data it keeps, source and licence. */
export function scoreCard(d: SiteGameData, page: GamePage): string {
  const ai = !d.ai.supported
    ? `<b>No</b><span>A game for one: nobody to fill in for.</span>`
    : `<b>Yes</b><span>${
        d.ai.options.length
          ? d.ai.options.map((o) => `${esc(o.label)}: ${o.values ? o.values.map(esc).join(", ") : `${o.min}–${o.max}`}`).join("<br>")
          : "One way of playing."
      }</span>`;
  const settings = d.settings.length
    ? `<b>Yes</b><span>The next game begins with the last one's: ${d.settings.map(esc).join("; ")}.</span>`
    : `<b>None</b><span>Nothing to choose before it starts.</span>`;
  const rows = [
    ["Players", `<b>${esc(playersText(d.players).replace(/ players?$/, ""))}</b><span>${d.players.max === 1 ? "On the board, alone." : `${d.players.min === d.players.max ? "Exactly" : "From"} ${d.players.min}${d.players.min === d.players.max ? "" : ` to ${d.players.max}`}, people and AI players together.`}</span>`],
    ["AI players", ai],
    ["Settings remembered", settings],
    ...(d.storage ? [["Kept on the table", `<b>Yes</b><span>${esc(page.keeps ?? "The game's own data.")}</span>`]] : []),
    ["Source", `<b>${ext(`${GH}${d.repo}/tree/main/${d.path}`, esc(d.repo.split("/")[1]!))}</b><span>${esc(d.path)} · version ${esc(d.version)}</span>`],
    ["Licence", `<b>${ext(`${GH}${d.repo}/blob/main/LICENSE`, esc(d.licence))}</b><span>Free and open source.</span>`],
  ];
  return rows.map(([k, v]) => `<div class="sc-row"><dt>${k}</dt><dd>${v}</dd></div>`).join("\n        ");
}

/** The carousel's slides: each picture with its caption; phones stand in the middle of the frame. */
export function carousel(name: string, shots: Shot[]): string {
  const slides = shots.map((s, i) => {
    const lazy = i ? ` loading="lazy"` : "";
    return `<figure class="slide ${s.kind}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${shots.length}"><div class="frame"><img src="${esc(s.src)}" alt="${esc(`${name}: ${s.caption}`)}" width="${s.width}" height="${s.height}"${lazy}></div><figcaption>${esc(s.caption)}</figcaption></figure>`;
  });
  return slides.join("\n        ");
}

export function linkList(d: SiteGameData, page: GamePage): string {
  const repo: GameLink = { href: `${GH}${d.repo}/tree/main/${d.path}`, label: `${d.name} on GitHub`, note: `The game's code, manifest and rules in ${d.repo}${page.id === "fm1-synth" ? ", with the emulator built in" : ""}.` };
  return [...page.links, repo]
    .map((l) => {
      const rel = l.sponsored ? "sponsored noopener noreferrer" : "noopener noreferrer";
      return `<li${l.sponsored ? ' class="sponsored"' : ""}><a href="${esc(l.href)}" target="_blank" rel="${rel}">${esc(l.label)} <span aria-hidden="true">↗</span></a><p>${esc(l.note)}</p></li>`;
    })
    .join("\n          ");
}

/** The parts of a game's page, for the {{…}} places of game.html. */
export async function gameParts(id: string): Promise<Record<string, string> | null> {
  const page = gamePage(id);
  if (!page) return null;
  const [d, shots] = await Promise.all([gameData(id), gameShots(id)]);
  const i = GAME_PAGES.indexOf(page);
  const prev = GAME_PAGES[(i + GAME_PAGES.length - 1) % GAME_PAGES.length]!, next = GAME_PAGES[(i + 1) % GAME_PAGES.length]!;
  const names = Object.fromEntries(await Promise.all(GAME_PAGES.map(async (g) => [g.id, (await gameData(g.id)).name])));
  const src = SOURCE[page.from];
  return {
    id: esc(id),
    name: esc(d.name),
    source: esc(src.label),
    sourceClass: page.from === "built-in" ? "" : " extra",
    lede: esc(page.lede),
    players: esc(playersText(d.players)),
    hero: esc(shots[0]?.src ?? ""),
    scorecard: scoreCard(d, page),
    count: String(shots.length),
    slides: carousel(d.name, shots),
    rulesTitle: d.rules.title,
    rules: d.rules.html,
    links: linkList(d, page),
    sponsored: page.links.some((l) => l.sponsored)
      ? `<p class="disclosure">The Amazon link above is a sponsored (affiliate) link: as an Amazon Associate we earn from qualifying purchases. It costs you nothing extra, and it does not change what we write.</p>`
      : "",
    prev: `<a href="/games/${prev.id}">← ${esc(names[prev.id]!)}</a>`,
    next: `<a href="/games/${next.id}">${esc(names[next.id]!)} →</a>`,
  };
}

/** The game directory's cards: a picture, the name, the players and one line, each leading to the game's page. */
export async function directoryCards(): Promise<string> {
  const cards = await Promise.all(
    GAME_PAGES.map(async (page, i) => {
      const [d, shots] = await Promise.all([gameData(page.id), gameShots(page.id)]);
      // The picture the landing page shows for the game, and its caption in the carousel.
      const hero = shots.find((s) => s.src === `/site/${page.id}.webp`) ?? shots.find((s) => s.kind === "board") ?? shots[0];
      const src = SOURCE[page.from];
      return `<a class="gcard rv spot" style="--d:${(i % 3) * 0.06}s" href="/games/${page.id}">
        <span class="src${page.from === "built-in" ? "" : " extra"}">${esc(src.label)}</span>
        <div class="pic"><img src="${esc(hero?.src ?? "")}" alt="${esc(`${d.name}: ${hero?.caption ?? ""}`)}" width="1600" height="900" loading="lazy"></div>
        <div class="info"><div class="row"><h3>${esc(d.name)}</h3><span class="players">${esc(playersText(d.players))}</span></div><p>${esc(page.line)}</p><span class="go">Rules, pictures and more →</span></div>
      </a>`;
    }),
  );
  return cards.join("\n      ");
}
