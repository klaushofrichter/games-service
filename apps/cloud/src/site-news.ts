// The website's news (D-394): a page like a blog, "/news", and its RSS feed, "/news.xml", both made from NEWS below. An
// entry is written here once; the page and the feed follow. Entries are written by Claude unless an entry names
// another author. An entry with `draft: true` is on neither the page nor the feed, until it is set to false.
import { esc } from "./auth.ts";

export interface NewsImage {
  /** A picture of the website ("/site/…"), as the page and the feed show it. */
  src: string;
  /** What the picture shows, for people who don't see it. */
  alt: string;
  width: number;
  height: number;
}
export interface NewsLink { href: string; text: string }
export interface NewsEntry {
  /** The entry's place on the page ("/news#<id>"), its permalink and the feed item's guid: never changed once out. */
  id: string;
  /** The day it went live (the merge to production), YYYY-MM-DD, America/Chicago as the releases' versions. */
  date: string;
  title: string;
  /** Who wrote it; "Claude" when none is given. */
  author?: string;
  /** Not published yet: on neither the page nor the feed (D-394). */
  draft?: boolean;
  image?: NewsImage;
  /**
   * The paragraphs, as HTML: plain text with <a href>, <i> and <b>. Links within the website start with "/" (the feed
   * makes them absolute); others with "https://".
   */
  body: string[];
  /** Where to read more: at least one, a page of the website or a place on GitHub. */
  links: NewsLink[];
}

export const NEWS_AUTHOR = "Claude";
export const FEED_PATH = "/news.xml";
export const NEWS_TITLE = "Game Table news";
export const NEWS_DISCLOSURE = "All entries are written by Claude, an AI model, unless an entry says otherwise.";
const NEWS_ABOUT = "What changed on Game Table: new games, new pages of the website and changes to the platform, newest first.";

const GS = "https://github.com/klaushofrichter/games-service";
const EXTRA = "https://github.com/klaushofrichter/extra-games";
const DECISIONS = `${GS}/blob/main/docs/decisions.md`;

/** The entries, newest first. A new entry goes at the top. */
export const NEWS: NewsEntry[] = [
  {
    id: "2026-12-13-smaller-changes",
    date: "2026-12-13",
    title: "Fairer move times, and Play from the board for one",
    body: [
      "Three smaller changes from today, the first two for every game.",
      "<b>Move times in the statistics</b> now count only the time a player had their move in front of them. The time starts when their phone got the move, after the board had shown the moves before, and the time their phone was away is left out, so a locked phone no longer makes a move of several minutes.",
      "<b>Turn timers</b> start when the phones show the turn. After an AI player's move the game's clock waits until the board has shown it, and the countdown on a phone is the time really left. A phone that is away does not stop the timer.",
      "<b>Play from the board</b>, a developer setting that shows a player's phone beside the board, is for one person at the table. It can't be switched on while someone is at the table with a phone, and while it is on, a phone that scans the QR code is told so before it asks for a name.",
      "This News page and its RSS feed are new today too.",
    ],
    links: [
      { href: `${GS}/blob/main/CHANGELOG.md`, text: "The changelog" },
      { href: DECISIONS, text: "Decisions D-395 to D-397" },
      { href: FEED_PATH, text: "The RSS feed" },
    ],
  },
  {
    id: "2026-12-12-copper-pipes",
    date: "2026-12-12",
    title: "Copper Pipes, a new game for one to eight",
    image: { src: "/site/copper-pipes.webp", alt: "Copper Pipes on the board: six players' coloured steam fronts running through brass fittings on a hex board, three of them sealed in the Boiler in the middle", width: 1600, height: 900 },
    body: [
      "Copper Pipes is a new game in extra-games, on every table since 12 December. It is a game of our own, made for Game Table, for one to eight players in a steampunk world of copper and brass.",
      "Every player's steam front starts at a valve on the rim of a hex board. On your turn you pick one of your fittings on your phone, where nobody else sees them, turn it, and lay it where your front waits. Every front at that cell then follows the pipes: it waits at the next empty cell, vents at the rim, bursts against another front, or reaches the Boiler in the middle. The phone shows the route your steam would take before you place the fitting.",
      "You play for the longest pipe or to be the last front running, alone or in teams of two. The settings also choose two or three fittings in each hand, and whether the Boiler is in the middle, where it doubles a pipe that reaches it. Before the first move the board draws who starts, or a tap on a seat plate chooses. With a time per turn, a pressure gauge shows the time running out, and at the end a ranking stands beside the board.",
      "AI players come with four characters (Cautious, Long-pipe, Boiler-runner and Saboteur) at three levels, tuned with simulated games. The board's art and the sounds are AI generated, made with Higgsfield. The game's page has the rules for players and ten screenshots.",
    ],
    links: [
      { href: "/games/copper-pipes", text: "Copper Pipes" },
      { href: `${EXTRA}/tree/main/games/copper-pipes`, text: "The game's folder in extra-games" },
    ],
  },
  {
    id: "2026-12-12-new-ai-players",
    date: "2026-12-12",
    title: "New AI players start the way you choose",
    image: { src: "/site/games/skat/ai.webp", alt: "An AI player's window in the lobby: Noah (AI) at Skat, with the play style Expert chosen", width: 1280, height: 720 },
    body: [
      "The window that opens when you tap a game in the lobby has a new group, <i>New AI players</i>, for every game with AI players. It has one field for each of the game's AI options, such as a level or a character, and each field offers <i>Random</i> as well as the values.",
      "Every AI player added from then on starts with these values, and so does an AI player that takes over a seat in an exchange or for a player who is away. AI players already at the table follow a change too, unless someone changed them by hand. Each AI player can still be changed on its own, in Settings or from its seat in the lobby.",
      "The table keeps the choice for each game, so it is still there after a restart. A table that never opens the group plays as before.",
      "On the same day Last Card got AI levels: Easy, Normal and Hard. Normal is the AI player Last Card had before; Hard counts the cards it has not seen and remembers which colours a player could not follow.",
    ],
    links: [
      { href: "/games", text: "The games and their AI players" },
      { href: "/games/last-card", text: "Last Card" },
      { href: DECISIONS, text: "Decision D-392" },
    ],
  },
  {
    id: "2026-12-12-desktop-images",
    date: "2026-12-12",
    title: "Desktop images for the table PC",
    image: { src: "/site/wallpapers/game-table-wood.jpg", alt: "A glowing touchscreen game table in warm wood, with cards, dice, pieces and two phones", width: 1920, height: 1080 },
    body: [
      "The computer under our table now has desktop backgrounds of its own: ten pictures of the game table, each in another setting, from warm wood to a castle above the clouds. They are Full HD, with the left part and the right edge kept dark so the desktop's icons stay readable.",
      "They are not shown during a game: then the board covers the whole screen. They are for the desktop of the computer itself, around the games.",
      "A new page, <a href=\"/desktop-images\">Game Table desktop images</a>, shows them in a carousel, full screen if you like, with a full-size link to each. On Klaus's table PC a small script picks one at random every night, and an icon on the desktop does it on demand; the page says how to build the same.",
      "The pictures are AI generated, made with an image model on Higgsfield. They contain AI slop, such as oddly attached limbs in the Skat court picture.",
    ],
    links: [
      { href: "/desktop-images", text: "Game Table desktop images" },
      { href: `${GS}/blob/main/docs/install/wallpapers/README.md`, text: "The pictures on GitHub" },
    ],
  },
  {
    id: "2026-12-12-smaller-changes",
    date: "2026-12-12",
    title: "Smaller changes since late November",
    body: [
      "Not every change needs an entry of its own. These are the smaller ones from the last three weeks that players and builders may notice.",
      "<b>Phones rest with the board</b> (24 November): when the board's screensaver starts, the phones at the table show a screensaver too, with a clock and a note that the board rests. A touch shows the phone again for a minute; when the board wakes, the phones do too.",
      "<b>Pictures in the rules</b> (2 December): a picture in a game's rules for players shows large when tapped. A game's settings can also offer a choice as pictures, in a window of its own.",
      "<b>The lobby's pages of games</b> (3 December) move with the finger during a swipe, so the next page's games show while you swipe, not only at the end.",
      "<b>FreeCell</b> (3, 7 and 12 December): cards that go home by themselves move one after the other, each with its sound, so you can follow them. They now go twice as fast, and the sounds are timed to each card's slide, so they no longer come early on a busy computer.",
      "<b>GE150 Pro on every local table</b> (1 December): the packages for Windows, macOS and Linux fetch it without a GitHub sign-in, and the board no longer marks it as private.",
      "<b>Game keys</b> (1 December): people without access to GitHub can now install private games, with a key that the service's console issues for some or all private repositories. A key expires after one to twelve months, but games already downloaded keep working.",
    ],
    links: [
      { href: `${GS}/blob/main/CHANGELOG.md`, text: "The changelog" },
      { href: `${GS}/releases`, text: "Releases on GitHub" },
      { href: "/games/freecell", text: "FreeCell" },
    ],
  },
  {
    id: "2026-12-11-board-hand-back",
    date: "2026-12-11",
    title: "The board goes back to the table's computer",
    body: [
      "The board can move from the table's computer to another screen on the same network, such as an iPad or a TV: board settings, <i>Board on another screen…</i>, then open the link or scan its QR code there.",
      "Until now there was no easy way back. On the other screen, the settings now show <i>Back to the table's computer</i> in that place. Tap it, and the window on the table's computer takes the board again by itself, which matters for a kiosk or a touch table nobody touches.",
      "The other screen then says that the board went back, with a button to show it there again. From the table's computer, the link or its QR code moves the board to that screen again at any time.",
      "We also checked every function of the board on the other screen. Two things were wrong and are fixed: the QR code there was a broken image when the link was opened from another app, and the table's start options for its own screen, such as kiosk mode and the volume, were applied to the other screen too.",
    ],
    links: [
      { href: `${GS}#readme`, text: "games-service README" },
      { href: DECISIONS, text: "Decision D-389" },
    ],
  },
  {
    id: "2026-12-11-smart-box",
    date: "2026-12-11",
    title: "Smart Box: a guitar pedal on every table",
    image: { src: "/site/news/smartbox-board.webp", alt: "The Smart Box board: the pedal's signal chain across the top, the faders of the delay module, and presets P01 to P10 on the right", width: 1600, height: 900 },
    body: [
      "Smart Box is a new game repository for every table, the service's and the local ones. It is not a game to win: it is a remote control for a SONICAKE Smart Box (QME-20) guitar multi-effects pedal, connected to the table's computer by USB.",
      "The board shows the pedal's signal chain, with large faders for each value, the presets ten at a time, and a dialog that asks before it saves a sound to the pedal. The player's phone recalls sounds, renames presets and runs the pedal's drum machine, tuner and looper while they play. The guitar plays through the pedal as always; the table only controls it.",
      "It is the sibling of the GE150 Pro game, built the same way, and it uses the protocol library of the Smart Box Editor, a web app for the same pedal. The board talks to the pedal through Web MIDI in its browser, so Game Table needed no change for it beyond listing the repository.",
      "Be aware of what is tested and what is not. The messages it sends were verified on a pedal with firmware V1.0.5, and the Smart Box Editor, whose library the game uses, was run on a pedal; the game refuses a pedal with another firmware. The game itself is checked against a simulated pedal; whether a table's kiosk browser asks for MIDI access as expected is still to be tried on a table.",
      "The picture above is from the game's repository, with the simulated pedal.",
    ],
    links: [
      { href: "https://github.com/klaushofrichter/smartbox-game", text: "smartbox-game on GitHub" },
      { href: "https://klaushofrichter.github.io/smartbox-editor/", text: "Smart Box Editor" },
      { href: "https://github.com/klaushofrichter/ge150pro-game", text: "The GE150 Pro game" },
    ],
  },
  {
    id: "2026-12-07-release-notes",
    date: "2026-12-07",
    title: "Release notes on GitHub for every release",
    body: [
      "Every release of games-service to production has had a GitHub release since 13 October, with a calendar version such as v2026.12.11.1. Since 7 December its notes start with a summary of the commits since the previous release: each subject in bold, its explanation below it, and a link that compares the two versions. The curated notes from the changelog follow, and then what the deploy verified.",
      "The public game repositories do the same since that week. extra-games, ge150pro-game and synth-game make a GitHub release for every push to production, from 7 December, and smartbox-game from its first release on 11 December. Their titles name the games whose versions changed, and their notes end with what the release workflow could check, such as the checks of the release pull request.",
      "The Smart Box Editor, a web app rather than a game, makes a release each time its GitHub Pages site is published, after the site was seen with that version.",
      "Tables don't take their games from these releases: they load each game repository's production branch at their next start. The releases are the record of what went there and when.",
    ],
    links: [
      { href: `${GS}/releases`, text: "games-service releases" },
      { href: `${EXTRA}/releases`, text: "extra-games releases" },
      { href: DECISIONS, text: "Decision D-386" },
    ],
  },
  {
    id: "2026-12-02-request-to-join",
    date: "2026-12-02",
    title: "Request to join, and shorter codes",
    body: [
      "Joining a table got simpler. The code to join at the table is now 4 digits, typed on the phone's number pad.",
      "A phone that opens the table without a code, while the lobby shows and a seat is free, now has a <i>Request to join</i> button. The player checks their name and sends the request, and the board asks over its QR code whether to let them join. Yes seats them as a code would, and no tells the phone so.",
      "A remote player's invite code stays 8 characters long but uses letters only, without I and O, so it is easy to type on a phone and to read aloud. Since 10 000 codes are few, the table now limits wrong guesses.",
      "Old invite links keep working until they expire, and an old link to a table asks for the current 4 digits.",
    ],
    links: [
      { href: "/#lobby", text: "The lobby" },
      { href: "/faq#faq-phones", text: "Joining with a phone" },
      { href: DECISIONS, text: "Decision D-379" },
    ],
  },
  {
    id: "2026-11-30-game-pages",
    date: "2026-11-30",
    title: "A page for every game",
    image: { src: "/site/news/game-directory.webp", alt: "The game directory on the website: a card for each game with its picture, the number of players and one line about it", width: 1200, height: 675 },
    body: [
      "Every public game now has a page of its own on this website, and the new game directory leads to all of them. The landing page's games section has a button to it, and every game the landing page names links to its page.",
      "A game's page has a paragraph about the game, a score card, three to twelve screenshots in a carousel, the rules for players and links to more about the game. The score card says how many can play, whether there are AI players and with which levels or styles, which settings the table remembers, and where the source is.",
      "The rules on the page are the same text the phones show, and the screenshots come from real games, played by AI players and by Klaus's phone. Below the cards, the directory describes what every game gets from the platform: the lobby, AI players, colours, remote play and more.",
      "Since 1 December some pages also have a video box: Skat, Backgammon, FreeCell, FM-1 Synth and GE150 Pro, each a short video of the game on our table. The box shows the video's picture and opens the video on YouTube.",
    ],
    links: [
      { href: "/games", text: "The game directory" },
      { href: "/games/backgammon", text: "Backgammon, with its video" },
      { href: DECISIONS, text: "Decisions D-344 and D-366" },
    ],
  },
  {
    id: "2026-11-29-skat",
    date: "2026-11-29",
    title: "Skat, by tournament rules",
    image: { src: "/site/games/skat/four.webp", alt: "Skat on the board with four players: a trick in the middle and the tricks taken on the piles", width: 1600, height: 900 },
    body: [
      "Skat is the newest card game in extra-games, played by the International Skat Order: three players, or four with the dealer sitting out each hand.",
      "The bidding, Suit, Grand and Null games, Hand and Ouvert, Schneider and Schwarz all count as in a tournament, and the list keeps the score. A short game of three hands is a setting.",
      "Your cards are large on the phone, in up to four rows, and large on the board too. A card is flung from the phone into the trick in one motion, and the board can be played from all four edges.",
      "AI players have three play styles: Basic, Strong and Expert. The strong ones solve deals with a port of an open-source double-dummy Skat solver, and Expert thinks about three times as long.",
      "On 30 November Skat joined the landing page and got its own page, with the rules, screenshots and links to cheat sheets. Since 1 December the page also has a video of Skat on our table.",
    ],
    links: [
      { href: "/games/skat", text: "Skat" },
      { href: `${EXTRA}/tree/main/games/skat`, text: "The game's folder in extra-games" },
      { href: DECISIONS, text: "Decisions D-343 and D-356" },
    ],
  },
  {
    id: "2026-11-28-build-the-table",
    date: "2026-11-28",
    title: "How we built our table",
    image: { src: "/site/table-build-1.webp", alt: "The Game Table from above: a wooden table with a touchscreen set flat into its top", width: 1600, height: 1200 },
    body: [
      "The website has a page on how our Game Table is built: a wooden table with a touchscreen set flat into its top, a small computer underneath, a power outlet and a volume knob in the side.",
      "<a href=\"/build-the-table\">Build the table</a> has thirteen photos, the parts with shop links, the tools, the steps and the software. Some shop links are Amazon affiliate links, which the page says beside the parts list. The steps are an outline for now, and the page says what is still to come.",
      "The computer runs Debian 13 and Game Table in kiosk mode. The Linux install guide has a section on making a computer the table's own: it logs in by itself and starts into the board, with an icon to start it again.",
      "For a setup with Docker instead, the Table PC kit on GitHub has the files. The page is linked from the landing page's table section and from the foot of every page.",
    ],
    links: [
      { href: "/build-the-table", text: "Build the table" },
      { href: `${GS}/blob/main/docs/install/linux.md#a-table-of-its-own-an-icon-on-the-desktop-no-lock-log-in-by-itself`, text: "A table of its own (Linux guide)" },
      { href: `${GS}/tree/main/deploy/table-pc`, text: "Table PC kit on GitHub" },
    ],
  },
  {
    id: "2026-11-21-freecell-card-designs",
    date: "2026-11-21",
    title: "FreeCell: six card designs",
    image: { src: "/site/news/freecell-designs.webp", alt: "Five cards of each of FreeCell's six designs: Classic, Plain and Mosaic above, Botanical, Linea and Speakeasy below", width: 1600, height: 640 },
    body: [
      "FreeCell, the solitaire played on the board, comes with six card designs. Classic is the table's own set, and Plain has large letters and no decoration. Mosaic has geometric letters and tiled court cards, Botanical a flower for every rank, Linea line drawings in a colour for each suit, and Speakeasy sketches from the twenties on old paper.",
      "The design is chosen on the phone, which shows a king, a queen, an ace and a seven of each. A tap changes the board at once, also during a game, and the table keeps the choice for the next one. A day later Linea's corners became plain red and black, because in FreeCell a card's colour has to read at a glance.",
      "The pictures on the faces, thirteen flowers and the court cards of three designs, are AI generated with an image model on Higgsfield and then trimmed by hand. The number cards are drawn by the game itself. The designs follow the manner of decks Klaus showed, without copying any of them.",
      "The same release added a house rule: the top card of a foundation may be taken back to a column or a free cell.",
    ],
    links: [
      { href: "/games/freecell", text: "FreeCell" },
      { href: "/build#cards", text: "The card designs on Build a game" },
      { href: DECISIONS, text: "Decision D-310" },
    ],
  },
];

/** The entries on the page and in the feed: not drafts, newest first (the list's order within a day). */
export function publishedNews(all: NewsEntry[] = NEWS): NewsEntry[] {
  return all.filter((e) => !e.draft).map((e, i) => [e, i] as const).sort((a, b) => b[0].date.localeCompare(a[0].date) || a[1] - b[1]).map(([e]) => e);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "12 December 2026", as the page shows a date. */
export function newsDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}
/** The feed's pubDate (RFC 822): noon in Chicago on the entry's day. */
export function rssDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y!, m! - 1, d!));
  return `${DAYS[day.getUTCDay()]}, ${String(d).padStart(2, "0")} ${MONTHS[m! - 1]!.slice(0, 3)} ${y} 12:00:00 -0600`;
}
const linkAttrs = (href: string) => (href.startsWith("/") ? "" : ' target="_blank" rel="noopener noreferrer"');
/** The body's links that leave the website open apart, as elsewhere on the site. */
const pageBody = (html: string) => html.replace(/<a href="(https?:[^"]+)">/g, (_, href: string) => `<a href="${href}"${linkAttrs(href)}>`);

/** One entry as the page shows it. The first picture loads with the page, the others when they come near. */
function entryHtml(e: NewsEntry, first: boolean): string {
  const author = e.author ?? NEWS_AUTHOR;
  const img = e.image
    ? `\n      <figure class="nw-pic"><img src="${esc(e.image.src)}" alt="${esc(e.image.alt)}" width="${e.image.width}" height="${e.image.height}"${first ? "" : ' loading="lazy"'}></figure>`
    : "";
  const more = e.links.map((l) => `<a href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.text)}</a>`).join("");
  return `<article class="nw-entry rv" id="${esc(e.id)}" aria-labelledby="${esc(e.id)}-title">
      <p class="nw-meta"><time datetime="${e.date}">${newsDate(e.date)}</time> · <span class="nw-author">by ${esc(author)}</span></p>
      <h3 id="${esc(e.id)}-title"><a href="#${esc(e.id)}">${esc(e.title)}</a></h3>${img}
      ${e.body.map((p) => `<p>${pageBody(p)}</p>`).join("\n      ")}
      <p class="nw-more"><span>More:</span>${more}</p>
    </article>`;
}
/** The page's places: {{entries}}, the published entries; {{feed}}, the feed's address. */
export function fillNews(html: string, all: NewsEntry[] = NEWS): string {
  const entries = publishedNews(all).map((e, i) => entryHtml(e, i === 0)).join("\n    ");
  return html.replace(/\{\{(entries|feed)\}\}/g, (_, name: string) => (name === "feed" ? FEED_PATH : entries));
}

/** Links within the website made absolute, for the feed. */
const absolute = (html: string, base: string) => html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`);
const cdata = (s: string) => `<![CDATA[${s.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
/**
 * The RSS 2.0 feed of the published entries, newest first, with absolute links from `publicUrl` (the service's own
 * address). Each item's link and guid are the entry's permalink; its description is the entry as HTML, with its picture.
 */
export function newsFeed(publicUrl: string, all: NewsEntry[] = NEWS): string {
  const base = publicUrl.replace(/\/+$/, "");
  const entries = publishedNews(all);
  const items = entries.map((e) => {
    const link = `${base}/news#${e.id}`;
    const img = e.image ? `<p><img src="${e.image.src}" alt="${esc(e.image.alt)}" width="${e.image.width}" height="${e.image.height}"></p>` : "";
    const html = `${img}${e.body.map((p) => `<p>${p}</p>`).join("")}<p>More: ${e.links.map((l) => `<a href="${esc(l.href)}">${esc(l.text)}</a>`).join(" · ")}</p><p><i>Written by ${esc(e.author ?? NEWS_AUTHOR)}.</i></p>`;
    return `    <item>
      <title>${esc(e.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${rssDate(e.date)}</pubDate>
      <dc:creator>${esc(e.author ?? NEWS_AUTHOR)}</dc:creator>
      <description>${cdata(absolute(html, base))}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(NEWS_TITLE)}</title>
    <link>${esc(base)}/news</link>
    <atom:link href="${esc(base)}${FEED_PATH}" rel="self" type="application/rss+xml"/>
    <description>${esc(`${NEWS_ABOUT} ${NEWS_DISCLOSURE}`)}</description>
    <language>en</language>
${entries[0] ? `    <lastBuildDate>${rssDate(entries[0].date)}</lastBuildDate>\n` : ""}    <image>
      <url>${esc(base)}/apple-touch-icon.png</url>
      <title>${esc(NEWS_TITLE)}</title>
      <link>${esc(base)}/news</link>
    </image>
${items.join("\n")}
  </channel>
</rss>
`;
}
