// The games' pages and the game directory on the website (D-344). One page per public game, made from one template
// (public/site-pages/game.html) and three kinds of data:
//   - public/site-games/<id>.json: the rules for players and the score card, taken from the game's own folder by
//     scripts/site-games.ts (the service has no game folders at run time);
//   - public/site-games/shots.json: the carousel's pictures and their captions, from scripts/site-screenshots.py;
//   - GAME_PAGES below: what the website says about each game in its own words, and its links.
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { esc } from "./auth.ts";
import { newsDate, newsHref, publishedNews } from "./site-news.ts";
import { FOUR_IN_A_ROW_PROMPT, type Prompt, promptHtml } from "./site-prompts.ts";
import { type GameFaq, LEEWARD_FAQ, LIGHTS_ON_FAQ, NEBULA_EXPRESS_FAQ } from "./site-faq.ts";

const DATA_DIR = fileURLToPath(new URL("../public/site-games/", import.meta.url));
const SITE_DIR = fileURLToPath(new URL("../public/site/", import.meta.url));

export interface GameLink { href: string; label: string; note: string; sponsored?: boolean }
/**
 * A point of interest for developers (D-351): something in the game that another game can reuse. `links` are paths in
 * the game's repository (from its root; a folder ends with "/") or places in the developer guide ("#anchor", one of
 * GUIDE's). `title`: what it is about, in a word or a few (D-505). `text` may mark code with backticks.
 */
export interface DevPoint { title: string; text: string; links: string[] }
/**
 * A video about the game on YouTube (D-356), shown as a box under "More about <game>": the video's thumbnail from YouTube
 * (D-358) with a play button, linking to the video on YouTube; without the thumbnail, a tile drawn by the page.
 */
export interface GameVideo {
  /** The video's ID, as in https://youtu.be/<youtubeId>. */
  youtubeId: string;
  /** The text under the picture (D-361). */
  title: string;
  /** A few words under the title, only where the video needs them (D-370); none for the others (D-361). */
  note?: string;
}
/**
 * A picture about the game (D-413), shown as a box under the video: a small copy on the page, and a click opens the
 * whole picture on this website, in a new tab. Both files are in public/site/games/<id>/.
 */
export interface GamePicture {
  /** The small copy shown in the box, under /site/games/<id>/, with its width and height. */
  src: string; width: number; height: number;
  /** The whole picture, under /site/games/<id>/, opened by a click. */
  full: string;
  /** The box's heading, the text under the picture and its alternative text. */
  head: string; title: string; alt: string;
  /** A few words under the title. */
  note?: string;
}
export interface GamePage {
  id: string;
  /** Where the game comes from, as the landing page's cards name it. */
  from: "built-in" | "extra" | "minor" | "synth" | "ge150" | "smartbox";
  /** One line for the directory's card. */
  line: string;
  /** The page's opening paragraph. */
  lede: string;
  /** What the game keeps on the table (its data, `storage` in the manifest), in a few words. */
  keeps?: string;
  /** Links to other websites about the game, beside its repository. */
  links: GameLink[];
  /** News articles about it (their ids): linked once they are out, by themselves (D-495). */
  news?: string[];
  /** The prompt another AI wrote it from (D-500), under the points for developers. */
  prompt?: Prompt;
  /** Points of interest for developers (D-351), shown at the end of the page; none: no such section. */
  dev?: DevPoint[];
  /** A video about the game (D-356), in a box under the links; none: no box. Several (D-428): one box each, in order. */
  video?: GameVideo | GameVideo[];
  /** A picture about the game (D-413), in a box under the video; none: no box. Several (D-561): one box each, in order. */
  picture?: GamePicture | GamePicture[];
  /** Questions and answers (D-430): a page of their own at /games/<id>/faq, linked first under "More about". */
  faq?: GameFaq;
}

/** The developer guide (docs/developers/game-development.md) on GitHub, and the sections the points link to by anchor. */
export const GUIDE_URL = "https://github.com/klaushofrichter/games-service/blob/main/docs/developers/game-development.md";
export const GUIDE: Record<string, string> = {
  "#4-the-manifest": "The manifest",
  "#5-the-rules-rulests": "The rules",
  "#6-players-and-seats": "Players and seats",
  "#7-ai-players": "AI players",
  "#8-the-end-of-a-game": "The end of a game",
  "#9-the-board-ui-boardjs": "The board UI",
  "#settings-the-tables-and-the-games": "Settings: the table's and the game's",
  "#playing-cards": "Playing cards",
  "#slinging-things-from-the-phone-to-the-board": "Slinging things from the phone to the board",
  "#data-the-game-keeps-on-the-table": "Data the game keeps on the table",
  "#12-logs-replay-and-the-game-viewer": "Logs, replay and the Game Viewer",
};

const W = "https://en.wikipedia.org/wiki/";
/** The public games, in the order of the landing page's list. */
/** In the order of the website's lists: Hold'em first, then those with the most to see; at the end the games that still wait for it (D-505). */
export const GAME_PAGES: GamePage[] = [
  {
    id: "holdem", from: "built-in",
    line: "Poker on a night train: push your chips and cards from your phone onto the table.",
    lede: "Texas Hold'em in the saloon car of a night train, for two to eight. Your two cards lie face down on your phone, and a tap turns them over. Push your chips up and off the phone, and they arrive on the table; push your cards away, and they land on the folded ones. The board says who won, with what, and why, and a heap of chips shows who is ahead. While you play, the train runs from dusk to sunrise, and at every station the bets go up. Your phone can tell you what your cards may become. Eight kinds of AI players fill the empty seats, from the patient one to the bluffer, and one that studies how you play. Fixed bets or free ones, four card designs, and awards at the end of the line. Points only, never money. The art and the sounds are AI generated, made with Higgsfield.",
    video: { youtubeId: "pz2sNI6OlaE", title: "Hold'em on the night train, on the Game Table" },
    links: [{ href: `${W}Texas_hold_%27em`, label: "Texas hold 'em on Wikipedia", note: "The game's history, the betting rounds and the hand rankings." }],
    dev: [
      { title: "Both sides at once", text: "North and south at once: with one setting, whatever the board says it says twice, once for each long side of the table. Whose turn it is, the pot, the winner with the reason, the corner signs and even the buttons can then be read from both sides, so nobody has to look for *Rotate*; without it the board speaks to the side it faces, and the middle moves up a little. People at the short sides still have their cards, chips and name plate turned toward them, and turning the board by half changes very little.", links: ["games/holdem/board.js", "games/holdem/board.css", "#9-the-board-ui-boardjs"] },
      { title: "The card library", text: "The first game with the platform's card library: ten designs with all 52 cards and jokers, card backs, and three shapes that never distort a picture. A game says which cards it plays with and which designs it offers, and the board and the phones draw the same ones at any size. Any game can use it.", links: ["apps/table-host/public/shared/cards.js", "games/holdem/assets/cards.js", "docs/cards/", "#playing-cards"] },
      { title: "From phone to table", text: "From the phone onto the table: chips and cards leave the phone where the finger lets go and come in at the same place on the board. A button makes the same journey (`sling.push`), so tapping and pushing look alike to everybody else.", links: ["games/holdem/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "Fair AI players", text: "AI players who see only what a person in their seat sees. They weigh what the others may hold, play the rest of the hand out many times, and add a small leaning of their own; how they think and how strong they are is written down.", links: ["docs/holdem-ai.md", "games/holdem/ai/", "#7-ai-players"] },
      { title: "The end of a game", text: "The end in the game's own look: an announcement on the board, everybody's points from station to station on the phones (`result` in `deck.js`), and twelve awards in the platform's Awards and Results window.", links: ["games/holdem/assets/finale.js", "games/holdem/deck.js", "#8-the-end-of-a-game"] },
    ],
  },
  {
    id: "backgammon", from: "extra",
    // Klaus's own video (D-366), like Skat's.
    video: { youtubeId: "APWGqk_xbJU", title: "Backgammon on the Game Table" },
    line: "Roll, move your checkers on the board, bear off first. AI at six strengths, wildbg among them.",
    lede: "The classic race for two, played on the board itself: roll, then tap or drag your checkers, hit blots and bear off first. Matches up to 100 points with the doubling cube and the Crawford rule, and AI players at six strengths: three of the game's own and three from wildbg, a neural-network engine.",
    links: [{ href: `${W}Backgammon`, label: "Backgammon on Wikipedia", note: "The rules, the doubling cube and the game's long history." }],
    dev: [
      { title: "Neural-network AI", text: "wildbg, an open-source neural-network engine, ported to TypeScript for three of the six AI strengths. The AI runs in a worker thread with a time limit, so a long search never holds the table.", links: ["games/backgammon/wildbg/", "#7-ai-players"] },
      { title: "The doubling cube", text: "The doubling cube and the Crawford rule; a double is offered, taken or passed on the board as well as on the phone.", links: ["games/backgammon/rules.ts"] },
      { title: "Tap or drag", text: "Checkers are tapped or dragged on the board; the points a checker can reach light up, and a whole match can be played on the board alone (board intents).", links: ["games/backgammon/board.js", "#9-the-board-ui-boardjs"] },
    ],
  },
  {
    id: "chess", from: "built-in",
    line: "Tap or drag your pieces on the board; clocks, and AI players from Elo 400 to 2200.",
    lede: "Classic chess for two, on the board: tap a piece, then its square, or drag it there. Chess clocks from bullet to 30 minutes, or none. AI players use the game's own engine at an Elo from 400 to 2200, or Stockfish or the Lichess cloud over the internet, and the board says which engine made each move.",
    links: [{ href: `${W}Chess`, label: "Chess on Wikipedia", note: "The rules, the openings and the game's history." }],
    dev: [
      { title: "External engines", text: "An AI player can ask Stockfish online or the Lichess cloud (and its endgame tablebase); without a good answer in time it plays with the game's own engine. Only the AI asks, in its worker: the move is logged, so replays need no network.", links: ["games/chess/online.ts", "#7-ai-players"] },
      { title: "Its own engine", text: "An alpha-beta search whose strength is set as an approximate Elo, 400 to 2200.", links: ["games/chess/engine.ts"] },
      { title: "Clocks", text: "Chess clocks, kept by the rules on the game's time (`ctx.now()`).", links: ["games/chess/rules.ts"] },
      { title: "Tap or drag", text: "Pieces are tapped or dragged on the board; while one is carried, its squares light up.", links: ["games/chess/board.js"] },
      { title: "Awards", text: "Twelve awards read from the moves at the end: every piece is followed from its starting square.", links: ["games/chess/stats.ts", "#8-the-end-of-a-game"] },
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
      // Two videos that explain the rules well, as plain links, not embedded (D-412, Klaus).
      { href: "https://www.youtube.com/watch?v=M4OmJ8wgQ8Y", label: "Skat rules explained (video 1)", note: "How Skat is played, on YouTube." },
      { href: "https://www.youtube.com/watch?v=3SIyFzfDPHc", label: "Skat rules explained (video 2)", note: "More on the rules, on YouTube." },
    ],
    dev: [
      { title: "Large cards", text: "232 × 348 on the board, and on the phone up to four rows, as large as the screen allows.", links: ["games/skat/board.js", "games/skat/deck.js"] },
      { title: "Card fling", text: "Push a card off your phone and it flies into the trick on the board (the platform's sling).", links: ["games/skat/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "A strong AI", text: "Perfect-Information Monte Carlo, many possible deals each solved with every hand open by a double-dummy solver (a TypeScript port of skatdds), in a worker thread; a bar on the seat plate shows it thinking.", links: ["games/skat/ai/", "#7-ai-players"] },
      { title: "Seeded deals", text: "A seed setting drawn anew for every game (`random: true`); the same seed deals the same cards, hand after hand.", links: ["games/skat/rules.ts", "#4-the-manifest"] },
      { title: "All four edges", text: "Played from all four edges (`facing: \"any\"`): the cards face their players, the texts turn with the board.", links: ["games/skat/board.js", "#9-the-board-ui-boardjs"] },
    ],
    // Klaus's own video of Skat on the board; its title on YouTube is only the website's address (D-356).
    // Only the title, no length or other line: Klaus may edit the video without changing the page (D-358, D-361).
    video: { youtubeId: "D-wh7wDRM4Q", title: "Skat on the Game Table" },
  },
  {
    // An original game (extra-games E-085): no other game is named or linked, and it has no Wikipedia page to follow.
    id: "copper-pipes", from: "extra",
    line: "Lay copper fittings on a hex board and lead your steam through the pipes, clear of the rim and the others.",
    lede: "A game of its own for one to eight, in steampunk copper and brass. Every player's steam front starts at a valve on the rim of a hex board, and play goes clockwise round the table; with two or more the board asks who starts (a random draw, or a tap on a player's plate), and a player alone begins at once. On your turn you turn a fitting on your phone, where your hand stays hidden and the fitting about to be placed stands out on the map, and lay it where your front waits; every front at that cell follows the pipes until it waits at the next empty cell, vents at the rim or bursts against another front. Play for the longest pipe or to be the last front running, alone or in teams of two; a tie shares the win. Beside the hex, brass player scales show everyone's points, with a lamp lit while a front runs and a gold frame on the leader, and a tap switches them to a thermometer of the fittings left in the pile; at the end the board shows the ranking and how much of the laid pipe carried steam. Game settings choose a Boiler in the middle that doubles a pipe reaching it, three or two fittings in each hand, and a time per turn from 5 to 120 seconds (or none), shown by a brass pressure gauge beside the plate of the player on turn; when it runs out, the table places the fitting you picked, turned as you left it. On the phone you may pick and turn a fitting before your turn comes, and a double-tap on the map shows the whole board. AI players with four characters at three levels. The board's art and the sounds are AI generated, made with Higgsfield.",
    links: [],
    dev: [
      { title: "AI characters", text: "AI players with a character (Cautious, Long-pipe, Boiler-runner, Saboteur) and a level (Easy, Normal, Hard), tuned with a simulation tool that plays whole games on the platform's runtime through each seat's view.", links: ["games/copper-pipes/ai/agent.ts", "scripts/pipes-sim.ts", "#7-ai-players"] },
      { title: "A preview", text: "A preview from the rules: the phone's view carries what each fitting in each position would do, from public facts and the player's own hand, so the phone shows the steam's route before *Place*. The pick itself reaches the rules as a quiet intent (`quietIntents`), no move, and is placed when the time runs out.", links: ["games/copper-pipes/rules.ts", "games/copper-pipes/manifest.json", "#5-the-rules-rulests"] },
      { title: "Who starts", text: "Who starts, chosen on the board without anybody's move: a tap on a plate or *Start* fires one of the rules' timers early (`skipTimers`), so the platform's time per move never counts the choosing.", links: ["games/copper-pipes/board.js", "games/copper-pipes/rules.ts", "#9-the-board-ui-boardjs"] },
      { title: "The pressure gauge", text: "A pressure gauge for the time per turn, driven by the platform's turn timer (`remainingMs`), and badges on the platform's seat plates (`seatPlates`): Steam, Vented, Burst, Boiler and a team's letter.", links: ["games/copper-pipes/board.js", "games/copper-pipes/assets/geometry.js", "#9-the-board-ui-boardjs"] },
      { title: "Its own look", text: "A look of its own on the whole board: its own art behind the platform's seat plates, which it restyles, and the platform's *Awards and Results* button in brass, with styles that apply only while Copper Pipes is on the board (`body:has(.cp-root)`), so no other game changes.", links: ["games/copper-pipes/board.css", "games/copper-pipes/assets/", "#9-the-board-ui-boardjs"] },
    ],
    // Klaus's video (D-401), like Skat's.
    video: [
      { youtubeId: "SheDK7SQtLQ", title: "Copper Pipes on the Game Table" },
      { youtubeId: "9J8blBodSqc", title: "Copper Pipes: a match for four, with commentary" },
    ],
    // The AI study's infographic (extra-games E-118, E-119), on the page itself, not as a link to GitHub (D-413, Klaus).
    picture: {
      src: "/site/games/copper-pipes/ai-study-small.webp", width: 720, height: 1001,
      full: "/site/games/copper-pipes/ai-study.webp",
      head: "AI players compared",
      title: "Which AI character wins?",
      alt: "Copper Pipes: which AI character wins? Win rates of the four AI characters at each level, with 4 and 8 players, in each way to play, and what a level is worth; from 1,033,200 simulated games.",
      note: "A million simulated games: a higher level plays clearly better, and each character suits another game. A click or tap opens the whole picture.",
    },
  },
  {
    // An original game (extra-games E-121): no other game is named or linked, and it has no Wikipedia page to follow.
    // A draft for Klaus (D-427): the words and the pictures may change before it is published.
    id: "nebula-express", from: "extra",
    line: "Run a passenger liner in a cheerful galaxy: claim space lanes, fly alien passengers where they want to go.",
    lede: "A game of its own for two to eight, in a pastel galaxy of cosmic aliens: run a little passenger line and earn the most Smiles from happy passengers. Each round everyone secretly chooses one order on their phone (Build space lanes, Fly passengers along them, Recruit new ones, or Refit the ship), then the board reveals all the orders at once and plays them out. Lanes stay with whoever claimed them, and anyone may fly them for a toll; a delivered passenger gives Smiles, more when its wish is met. A space event each round, announced a round ahead, shakes things up. Game settings choose the star map, 10, 14 or 18 rounds, a time per round, the events, the ship modules and the toll, and AI players come with five characters at three levels. The board's art and the sounds are AI generated, made with Higgsfield",
    // Klaus's two videos (D-428): a minute of play, then how to play.
    video: [
      { youtubeId: "pH4uM5NaCMs", title: "Nebula Express on the Game Table" },
      { youtubeId: "tRYmU8O3peA", title: "How to play Nebula Express" },
      { youtubeId: "0hDpkBniQ6s", title: "Nebula Express: a match for three, with commentary" }, // (D-555)
    ],
    // The AI study's infographic (extra-games E-205, the study of 21 Dec 2026), like Copper Pipes' (D-413).
    picture: {
      src: "/site/games/nebula-express/ai-study-small.webp", width: 720, height: 1380,
      full: "/site/games/nebula-express/ai-study.webp",
      head: "AI players compared",
      title: "Which AI player wins?",
      alt: "Nebula Express: which AI player wins? Win rates of the five AI characters at each level on all seven maps and table sizes, how often each level beats the others, and how fair each seat is; from 154,120 simulated games.",
      note: "About 150,000 simulated games on all seven maps: the level decides far more than the character. A click or tap opens the whole picture.",
    },
    // Klaus's questions and answers (D-430), at /games/nebula-express/faq.
    faq: NEBULA_EXPRESS_FAQ,
    links: [],
    dev: [
      { title: "Everyone at once", text: "Everyone moves at once (`turnModel: \"simultaneous\"`): an order is locked in as a move, and the choice on the way reaches the rules as a quiet intent (`quietIntents`), so it is what a company plays when the time per round runs out, and *Change my order* works until the last company locks in. The rules carry out the round in the same step and open the next; the board shows it while the phones already choose.", links: ["games/nebula-express/rules.ts", "games/nebula-express/engine/game.ts", "games/nebula-express/manifest.json", "#5-the-rules-rulests"] },
      { title: "AI characters", text: "AI players with a character (Tycoon, Tour guide, Toll baron, Explorer, Shuttle) as weights on one evaluator and a level (Easy, Normal, Hard), tuned with a simulation tool that plays whole games on the platform's runtime through each seat's view, with balanced seating.", links: ["games/nebula-express/ai/agent.ts", "games/nebula-express/ai/characters.ts", "scripts/nebula-sim.ts", "#7-ai-players"] },
      { title: "Any edge", text: "A board that faces any edge (`facing: \"any\"`): the star map stays where it is, while the star names, the side panels and the company details turn to the reader.", links: ["games/nebula-express/board.js", "games/nebula-express/board.css", "#9-the-board-ui-boardjs"] },
      { title: "Card fling", text: "A whole passenger card flung from the phone with the phone's own gesture, landing on the board through the platform's sling (`slingBoard`): it glides in, turns the way it was flung, can be dragged about, and the next one puffs it away.", links: ["games/nebula-express/deck.js", "games/nebula-express/board.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "Who goes first", text: "Who goes first, chosen on the board without anybody's move (`skipTimers`), with a light show round the seat plates on a random pick, and a gauge for the time per round driven by the platform's timer (`remainingMs`).", links: ["games/nebula-express/board.js", "games/nebula-express/rules.ts", "#9-the-board-ui-boardjs"] },
    ],
  },
  {
    // Two games in one (extra-games E-163): solitaire alone, the Hong Kong game with four; chosen by the number of
    // players in the lobby. A draft for Klaus: the words and the pictures may change before it is published.
    id: "mahjong", from: "extra",
    line: "Two games with one set of tiles: solitaire on the board alone, the Hong Kong game with four.",
    lede: "Two games with one set of 144 tiles, chosen by how many play. Alone, Mahjong solitaire on the board: tap two free tiles that match and they go, on six layouts from the classic Turtle to the Little pagoda, and every deal can be cleared. A hint shows the way, undo takes anything back, the phone says at once when a pair leaves no way through, and Peek lets you cheat a little. With four players, the classic Hong Kong game: your tiles on your phone, the wall, the discards and the claimed sets on the board, a fair window to claim every discard, faan and points, and AI players at three levels, Hard by default. Four tile designs, five painted backgrounds and quiet music made live on the board. The art is AI generated, made with Higgsfield",
    keeps: "The tiles, the background and the music you chose, and your solitaire records per layout.",
    links: [
      { href: `${W}Mahjong_solitaire`, label: "Mahjong solitaire on Wikipedia", note: "The solitaire's layouts, its rules and its history." },
      { href: `${W}Mahjong`, label: "Mahjong on Wikipedia", note: "The four-player game: its tiles, its many rule sets and its history." },
      { href: `${W}Hong_Kong_mahjong_scoring_rules`, label: "Hong Kong mahjong scoring on Wikipedia", note: "The faan and points the four-player game counts." },
    ],
    video: [
      { youtubeId: "IyGeMJ0ZEXk", title: "Mahjong solitaire on the Game Table" },
      { youtubeId: "vhQdmEQTrg8", title: "Mahjong for four on the Game Table" },
    ],
    dev: [
      { title: "Two games in one", text: "Two games in one, chosen by the number of players: the manifest offers one or four seats (`seatLayouts: [1, 4]`), and `setup` starts solitaire for one and the Hong Kong game for four; each has its own state, board, phone, settings and awards.", links: ["games/mahjong/manifest.json", "games/mahjong/rules.ts", "games/mahjong/engine/solo.ts", "games/mahjong/engine/hk.ts", "#6-players-and-seats"] },
      { title: "Music made live", text: "Music made live in the board's browser, never repeating and without a single audio file: Forest, Water, Zither and Bells, synthesised with Web Audio from a seeded generator, below the tiles' sounds; chosen on the phone and kept on the table.", links: ["games/mahjong/assets/music-gen.js", "games/mahjong/assets/music.js", "games/mahjong/engine/music.ts", "#data-the-game-keeps-on-the-table"] },
      { title: "Pulling from the table", text: "Pulling from the table back to your seat: at the board, drag the lit end of the wall into your box to draw, or the discard you want into your box to claim it; letting go in a seat's box sends that seat's `draw` or `claim` (board intents). The phone sends discards the other way, through the platform's sling.", links: ["games/mahjong/assets/board-hk.js", "games/mahjong/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "A fair claim window", text: "Every discard opens a timed window in the rules; every answer, people's and AI players', counts only when it closes, by the order of claims, so a quick tap never beats a better claim.", links: ["games/mahjong/engine/hk.ts", "games/mahjong/rules.ts", "#5-the-rules-rulests"] },
      { title: "Solvable deals", text: "Solitaire deals that can always be cleared: each deal number is built by laying pairs back on a way through, so a hint can always show the next pair, and the phone notices at once when a pair taken leaves no way through.", links: ["games/mahjong/engine/solo.ts", "games/mahjong/assets/board-solo.js"] },
    ],
  },
  {
    // An original game (extra-games E-209 on): no other game is named or linked. Its page was public ahead of the
    // game's launch, for the videos' QR codes (D-451).
    id: "lights-on", from: "extra",
    line: "A storm has blacked out the city: lay power lines before dawn, while some of you want it dark.",
    lede: "A storm has blacked out the city. Together you lay power lines and switch the lights on before dawn. But some of you are secretly stargazers, who love the dark sky. Your phone keeps your cards and your role; the city lies on the board. Cut a line, and everything behind it goes dark. The stars over the dark squares are the real ones, for your place and time; Starview darkens the whole city, and a tap on a star tells its name. AI players fill empty seats, and a round takes about 15 to 25 minutes. The pictures and sounds are AI generated, made with Higgsfield.",
    keeps: "The portrait each player chose, until someone taps Forget portraits in the board's settings.",
    links: [
      { href: "https://github.com/ofrohn/d3-celestial", label: "d3-celestial on GitHub", note: "Where the stars' positions and the constellations' lines come from: by Olaf Frohn, BSD 3-Clause licence." },
    ],
    // The first questions and answers (D-455), at /games/lights-on/faq.
    faq: LIGHTS_ON_FAQ,
    // Klaus's two videos (D-452): the story, then how it works.
    video: [
      { youtubeId: "6BEIutSw_3U", title: "Lights On: crew or stargazer? A game for the Game Table" },
      { youtubeId: "ZB4vYdwE3lo", title: "Lights On: how it works, on the Game Table" },
      { youtubeId: "Iq3e5jkBL_w", title: "Lights On: a match for five, with commentary" },
    ],
    // The AI study's infographic (extra-games E-229), like Copper Pipes' (D-413).
    picture: {
      src: "/site/games/lights-on/ai-study-small.webp", width: 720, height: 847,
      full: "/site/games/lights-on/ai-study.webp",
      head: "AI players compared",
      title: "Does a better AI player win?",
      alt: "Lights On: does a better AI player win? How often the crew wins with three to eight players when crew and stargazers play at Easy, Normal or Hard, and the points each level makes in a round; from 240,000 simulated rounds.",
      note: "240,000 simulated rounds with three to eight players: Normal and Hard are fair at every table, and the better team wins. A click or tap opens the whole picture.",
    },
    dev: [
      { title: "The real night sky", text: "The real night sky without a network: some 480 stars and 38 constellations come with the game, the planets and the Moon are computed, and the board draws them for the table's time zone, a city or any latitude and longitude, at the moment the game began.", links: ["games/lights-on/assets/astro.js", "games/lights-on/assets/skyview.js", "scripts/lights-on-sky.py", "docs/lights-on-sky-licence.md"] },
      { title: "One card, two screens", text: "One card on two screens: a card on its way lies on the board and on the phone's map at once, and either side can move, turn, play it or take it back. Its steps are intents that do not count as moves (`quietIntents`).", links: ["games/lights-on/engine/game.ts", "games/lights-on/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "One file decides", text: "One file decides what fits and what has power: the rules, the AI players, the board and the phones all use the same small functions, so they never disagree.", links: ["games/lights-on/assets/grid.js", "games/lights-on/rules.ts", "#5-the-rules-rulests"] },
      { title: "AI with a secret", text: "AI players with a secret: they see only what their seat sees, stargazers do the city as much harm as they can, and the crew remembers who made things worse. Thousands of simulated rounds balanced the lights to switch on, the cards in a round and the number of stargazers for every table.", links: ["games/lights-on/ai/agent.ts", "scripts/lights-on-game-sim.ts", "#7-ai-players"] },
      { title: "Remembered portraits", text: "The table remembers a player's portrait by name for the next game, in the game's own data on the table.", links: ["games/lights-on/assets/portraits.js", "#data-the-game-keeps-on-the-table"] },
    ],
  },
  {
    // An original game (extra-games E-230 on): no other game is named or linked (D-462).
    id: "orbit-burn", from: "extra",
    line: "A space race with no manners: secret cards, narrow lanes, one stop for fuel.",
    lede: "Worn-out ships race around a dead world. Every round everybody picks one of three movement cards on their phone, in secret. Then all are shown, and the ships fly one after another, the leader first, exactly as far as the card says. Nobody flies over another ship: block the narrows, look for a way past, and stop once for fuel before the last lap. Everybody also has a modifier, a trick for the race, and draws a new one after using it: borrow the leader's speed, jump over a ship, slip over a wall. Three tracks, for up to four, six and eight ships, each in both directions; one race or a series; AI pilots at two levels for the empty seats. The art and the sounds are AI generated, made with Higgsfield.",
    links: [],
    video: [
      { youtubeId: "NcUQeGGW5jk", title: "Orbit Burn: a space race with no manners, on the Game Table" },
      { youtubeId: "DNGN2SpsXXc", title: "Orbit Burn: how it flies, on the Game Table" },
      { youtubeId: "WurSKieK65c", title: "Orbit Burn: a race for four, with commentary" }, // (D-555)
    ],
    picture: {
      src: "/site/games/orbit-burn/ai-study-small.webp", width: 720, height: 1261,
      full: "/site/games/orbit-burn/ai-study.webp",
      head: "AI pilots compared",
      title: "Does the better pilot win?",
      alt: "Orbit Burn: does the better pilot win? How often Easy and Normal pilots win with two to eight ships, how many ships share a win, how much each of the nine modifiers helps, and how fair each place on the starting grid is; from 280,000 simulated races.",
      note: "280,000 simulated races with two to eight ships: the better pilot wins, no modifier is a must, and every place on the grid can win. A click or tap opens the whole picture.",
    },
    dev: [
      { title: "Secret choices", text: "Everybody chooses at the same time, then the ships move in order (`turnModel: \"simultaneous\"`): the rules keep each card secret until the last one is in, fix the order of the round, and stop only where a ship has more than one way to go.", links: ["games/orbit-burn/rules.ts", "games/orbit-burn/engine/race.ts", "#5-the-rules-rulests"] },
      { title: "One ship, two screens", text: "The spaces it can reach light up on the board and on the phone's own map, and it can be dragged on either; both use the same small drag helper and the same track.", links: ["games/orbit-burn/assets/drag.js", "games/orbit-burn/assets/maps.js", "games/orbit-burn/deck.js", "#9-the-board-ui-boardjs"] },
      { title: "The sling", text: "A card pushed off the phone with the platform's sling. While the others still fly, the next card can be chosen already, and waits for the round to begin.", links: ["games/orbit-burn/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "Balance by simulation", text: "A balance found by simulation: AI-only races through the real rules set the start push for the back of the grid, for every track and number of ships, and showed which modifiers to keep.", links: ["scripts/orbit-burn-sim.ts", "games/orbit-burn/engine/race.ts", "games/orbit-burn/ai/agent.ts", "#7-ai-players"] },
      { title: "Its own look", text: "The platform's Awards and Results window in the game's own look: the game's `board.css` styles it only while its last screen is on the board, so no other game changes.", links: ["games/orbit-burn/board.css", "games/orbit-burn/board.js"] },
    ],
  },
  {
    id: "leeward", from: "extra",
    // Five videos (D-493, D-552, D-558, D-559): the introduction, how it is played, a match with commentary, tips, and strategy.
    video: [
      { youtubeId: "OSyjEp7d-Fo", title: "Leeward: a sea to chart, on the Game Table" },
      { youtubeId: "2whEqtad7lk", title: "How to play Leeward on the Game Table" },
      { youtubeId: "YgQ2HXuFt4E", title: "Leeward: a match for four, with commentary" },
      { youtubeId: "eVEuPirtDTM", title: "Leeward: good to know, tips for your next game" },
      { youtubeId: "ZI6bMpnMEts", title: "Leeward: playing to win, where the points are" },
    ],
    line: "Chart a warm sea tile by tile: islands, bridges, lighthouses, and your flags on them.",
    lede: "A warm sea lies before you, and nobody has charted it. Lay it tile by tile: islands with thatched villages, long wooden bridges, lighthouses and fishing grounds. Plant your flags in the right places, and hold more of the sea than the others. The map has no fixed size and no edge: it grows wherever you take it, and the board shrinks it, turns it and scrolls it along. Laid tiles melt into one picture with waves on the beaches, palms in the wind, and now and then a whale. For two to five players, best with three or four; AI players with styles of their own take the empty seats. An original game; the art and the sounds are AI generated, made with Higgsfield.",
    links: [],
    picture: [{
      src: "/site/games/leeward/players-small.webp", width: 720, height: 993,
      full: "/site/games/leeward/players.webp",
      head: "How many players?",
      title: "Leeward is for two to five",
      alt: "Leeward: how many players? Best with three or four; six were tried and are too many, so the game seats up to five. Bars for two to six players: how many tiles everybody lays, how often the leader at half time wins, how many games are close, how much comes at the last count, how often a clever player wins among easy ones, and an expert among clever ones.",
      note: "Three or four is best. We played 1,000 simulated games with every number of players. Six was too many, so Leeward stops at five. A click or tap opens the whole picture.",
    }, {
      src: "/site/games/leeward/points-small.webp", width: 720, height: 974,
      full: "/site/games/leeward/points.webp",
      head: "Where do the points come from?",
      title: "Islands bring the most, lighthouses win",
      alt: "Leeward: where do the points come from? Bars for islands, lighthouses, bridges and fishing: the points in a game, what one flag brings, winners against the others, the points from lighthouses with two to five players, the flags planted, and how often the player with the most points of a kind wins. Winners get twice as many points from lighthouses as the others.",
      note: "4,000 simulated games: what paid, and what the winners had more of. A click or tap opens the whole picture.",
    }],
    dev: [
      { title: "A growing map", text: "A map larger than the table. The rules know places, not pixels, and the map may grow any way it likes. The board shows all of it as long as it can: the tiles start large and shrink, in seven sizes, as the map grows. When even the smallest don't fit, the map scrolls: drag it with a finger, or tap the small overview in the corner. The players can also turn the map to suit the table. One camera does all of it, on the board and on the phones: moving, shrinking, turning and jumping to a place run together in one motion.", links: ["games/leeward/assets/fit.js", "games/leeward/assets/mapview.js", "#9-the-board-ui-boardjs"] },
      { title: "Living tiles", text: "Tiles that change when they are laid, which no printed tile can do. In your hand a tile looks the same every time; on the map it transforms to fit its place: coasts bend toward the next tile, huts, palms and bridges run on across the edges, and the neighbours change with it. A village grows when its island is closed, and a bridge gets railings and lanterns when it has both its ends. A painter in a worker draws each tile from what lies on it and round it, and a new tile repaints only its neighbours.", links: ["games/leeward/assets/paint.js", "games/leeward/assets/shape.js", "games/leeward/assets/studio.js"] },
      { title: "Animation", text: "A lot of animation: waves on the beaches, palms in the wind, fish, boats and gulls, mist that clears, a rare whale, lighthouse beams, points that rise, and a sea that fills up at the end. It is drawn with WebGL, watches how fast the screen keeps up, and does less when it doesn't; without WebGL a still sea takes its place.", links: ["games/leeward/assets/life.js", "games/leeward/assets/finale.js"] },
      { title: "Its own look", text: "The platform's own parts in the game's look: seat plates, the arrows in the corners, *Show result* and the *Awards and Results* window become teak, brass and sea chart. It takes little more than a style sheet; places, words and what a tap does stay the platform's.", links: ["games/leeward/board.css", "docs/platform-overrides.md", "#8-the-end-of-a-game"] },
      { title: "No phone needed", text: "The whole game can be played on the board, which not every game offers: once everybody has joined, the phones may stay in the pockets. Nothing in Leeward is secret, so every move is there on the board, too: take the tile, turn it, lay it, plant a flag or cash one in. The phone does the same for whoever sits too far away, with a map of its own.", links: ["games/leeward/board.js", "#9-the-board-ui-boardjs"] },
      { title: "Tested by simulation", text: "The number of players, the points and the turn order were measured with simulated games before they were settled.", links: ["scripts/leeward-fairness.ts", "scripts/leeward-levels.ts", "scripts/leeward-points.ts", "docs/leeward-players.md", "docs/leeward-points.md", "#7-ai-players"] },
    ],
    faq: LEEWARD_FAQ,
  },
  {
    id: "casino", from: "built-in",
    video: { youtubeId: "DRfDKwZBevI", title: "Casino in one minute, on the Game Table" }, // (D-571)
    line: "Roulette for eight, in velvet and brass or as a black and white film.",
    lede: "An evening at a large roulette table, for up to eight. Drag your chips onto the cloth, several of you at once, or bet on your phone. Then the ball runs: past the stops, down to the wheel, over the frets and into a pocket, by the laws of physics. After every spin the cloth looks back at who bet what and won what, and at the end of the evening a panel shows the winner, everybody's points and what the house made of it. There are two looks to choose from: Velvet, a salon on the Riviera in the 1960s, and Silver screen, a night club in a film of the 1940s, each with its own wheel, guests and music. AI players with eight characters take the empty seats, and people can still sit down while the game runs. Points only, never money. The art and the music are AI generated, made with Higgsfield.",
    links: [{ href: `${W}Roulette`, label: "Roulette on Wikipedia", note: "The wheel, the bets and what each pays." }],
    dev: [
      { title: "A smooth wheel", text: "The wheel, the ball and its shadow are layers of their own, and their whole way is handed to the browser at once, worked out beforehand (Web Animations). So the graphics move them by themselves, and they don't stutter while the page is busy with chips, panels and names. On a page kept busy on purpose the wheel got 241 pictures in five seconds, where a wheel drawn frame by frame got 104. A finger can still grab it and push it.", links: ["games/casino/assets/wheel.js"] },
      { title: "Background music", text: "Three slow pieces for each look, jazz and bossa nova for the salon, piano and violin for the night club, and under them the voices of the room. One piece fades out before the next comes in, the room plays in a circle without a seam, and both go lower while the ball runs. The table's settings have a volume for each, and the table's own sound switch and the screensaver silence them. All of it runs through the board kit's audio, in one small file that another game can take.", links: ["games/casino/assets/music.js", "games/casino/assets/music/", "#9-the-board-ui-boardjs"] },
      { title: "Confirmed on the phone", text: "On a shared touchscreen the table can't tell whose finger it was. So everything happens on the board, where it is fun, several hands at once, but with more than one person at the table a moved chip is only a proposal: it lies there in a pulsing ring, and the phone of the player whose chips they are asks *Move 50 from Black to Red?* Until the yes all stays as it was, and what has no yes when the bets close is not bet. Alone at the table nobody is asked; a player or the table can also turn the question off.", links: ["games/casino/rules.ts", "games/casino/deck.js", "#9-the-board-ui-boardjs"] },
      { title: "A real run of the ball", text: "The rules draw the number; the board then looks for a run of the ball that ends there by itself: friction on the track, eight stops, frets and hops, worked out beforehand in small steps. Nothing pushes the ball at the end, and a test makes sure that no pocket is favoured.", links: ["games/casino/assets/physics.js", "games/casino/board.js"] },
      { title: "Sitting down later", text: "Free seats stay on the board during the game (`dynamicPlayers`). A tap invites somebody at the table, somebody far away or an AI player into exactly that seat (`ctx.invite`).", links: ["games/casino/board.js", "#6-players-and-seats"] },
      { title: "AI players with habits", text: "Nobody plays roulette better than anybody else, so the AI players have characters instead of levels. They take their time, put down one chip after the other, and change their minds while somebody still thinks.", links: ["games/casino/ai/agent.ts", "#7-ai-players"] },
    ],
  },
  {
    id: "freecell", from: "built-in",
    // Klaus's own video (D-366), like Skat's.
    video: { youtubeId: "DbE1e7w6mkA", title: "FreeCell on the Game Table" },
    line: "Solitaire for one, played on the board: every deal can be solved.",
    lede: "A solitaire for one, played on the board itself: drag the cards with a finger, or tap them. Every deal can be solved, a hint shows the way, and undo takes anything back. Ten card designs, chosen on the phone. It is the example of a game for one player on the board.",
    keeps: "The card design you chose.",
    links: [{ href: `${W}FreeCell`, label: "FreeCell on Wikipedia", note: "The game's rules, its history and why nearly every deal can be won." }],
    dev: [
      { title: "A game for one", text: "A game for one, played on the board: every move is a board intent, and cards are dragged with pointer events whichever way the board faces.", links: ["games/freecell/board.js", "#9-the-board-ui-boardjs"] },
      { title: "Ten card designs", text: "All ten designs of the platform's card library, chosen on the phone during the game and kept in the table's game data: the board changes at once, and the next game starts with them. Number and suit stand side by side, so a column can be read from the strips that show (`strip`).", links: ["games/freecell/deck.js", "games/freecell/assets/cards.js", "#playing-cards", "#data-the-game-keeps-on-the-table"] },
      { title: "Numbered deals", text: "Numbered deals and a solver: only deals that can be solved, a hint, and any deal played again by its number.", links: ["games/freecell/engine.ts"] },
      { title: "A house rule", text: "A house rule that can change during the game: an item in the board's settings that the rules take and the table remembers.", links: ["games/freecell/board.js", "#settings-the-tables-and-the-games"] },
    ],
  },
  {
    id: "fm1-synth", from: "synth",
    // Klaus's own video (D-366), like Skat's.
    video: { youtubeId: "1TUPg8MP-4A", title: "FM-1 Synth on the Game Table" },
    line: "Not quite a game: the M-VAVE FM-1 or the SMK-37 synthesizer, emulated on the board.",
    lede: "Not quite a game: a pocket synthesizer, the M-VAVE FM-1 or its big sibling the SMK-37, emulated on the board. One player plays its keys, knobs and pads by touch, with as many fingers as they like, and picks one of the community's firmwares on their phone. Built on fm1-emu by Joakim Eriksson, which emulates both devices.",
    keeps: "Starred and hidden firmwares.",
    links: [
      { href: "https://github.com/joakimeriksson/fm1-emu", label: "fm1-emu on GitHub", note: "Joakim Eriksson's emulator of the FM-1 and the SMK-37, which this game is built on." },
      { href: "https://joakimeriksson.github.io/fm1-emu/smk37/", label: "The SMK-37 in fm1-emu", note: "The emulator's page for the SMK-37." },
    ],
    dev: [
      { title: "Multitouch", text: "Every finger on its own, for a chord or a key held while another finger turns a knob.", links: ["games/fm1-synth/assets/synth.js"] },
      { title: "Outside data", text: "The firmware catalogs come from upstream fm1-emu, the firmwares are downloaded from their authors' sites when chosen, and those that are gone are left out.", links: ["games/fm1-synth/assets/packages.js"] },
      { title: "Shared game data", text: "Game data on the table: starred and hidden firmwares, shared by everyone who plays at that table.", links: ["games/fm1-synth/assets/catalog.js", "#data-the-game-keeps-on-the-table"] },
      { title: "An emulator", text: "An emulator in the board's browser: Rust compiled to WebAssembly, the sound in an AudioWorklet; the rules keep only what the table shares.", links: ["games/fm1-synth/assets/emu/"] },
    ],
  },
  {
    id: "ge150-pro", from: "ge150",
    // Klaus's own video (D-370), with his note: it shows the pedal answering the table, not how the guitar sounds.
    video: {
      youtubeId: "iyQmCAJi84E",
      title: "GE150 Pro on the Game Table",
      note: "This video is showing that the connected GE150 PRO is responding to the input on the game table and the phone, without demonstrating how the guitar sound changes, or any other detail about the sound pipeline.",
    },
    line: "Not a game either: remote control for a Mooer GE150 Pro guitar effects pedal.",
    lede: "Not a game either: remote control for a Mooer GE150 Pro multi-effects pedal, for electric guitar players. It needs the pedal, connected to the table's computer by USB. The board shows the signal chain, every module's settings and the presets; the phone is a second screen on the music stand that switches sounds and runs a click while you play.",
    keeps: "Saved configurations and quick slots.",
    links: [
      // The companion web app for the pedal's presets, Klaus's own (D-370; in the game's rules since ge150pro-game E-036).
      { href: "https://klaushofrichter.github.io/ge150pro-editor/", label: "GE150 Pro web editor", note: "Our companion web app: edit and organise the pedal's presets in the browser." },
      { href: "https://www.mooeraudio.com/products/207.html", label: "GE150 Pro at Mooer", note: "The maker's page for the GE150 Pro and the GE150 Pro Li." },
      { href: "https://www.mooeraudio.com/", label: "Mooer Audio", note: "The maker of the pedal." },
      { href: "https://www.amazon.com/dp/B0FKH1X1YP?tag=game-table-20", label: "MOOER GE150 Pro Li on Amazon (sponsored link)", note: "The battery-powered version of the pedal. This is an affiliate link: as an Amazon Associate we earn from qualifying purchases, at no extra cost to you.", sponsored: true },
    ],
    dev: [
      { title: "A real device", text: "The pedal is connected to the table's computer by USB and driven from the board over WebHID, only on the table's own board.", links: ["games/ge150-pro/board.js"] },
      { title: "Hardware and rules", text: "Hardware with pure rules: the phone's commands go into a numbered queue in the game's state; the board carries out each once and confirms it.", links: ["games/ge150-pro/rules.ts"] },
      { title: "Saved configurations", text: "Saved configurations kept in the table's game data, shared by everyone who plays at that table.", links: ["#data-the-game-keeps-on-the-table"] },
      { title: "The protocol", text: "The pedal's protocol as a library, tested against a simulated pedal in the browser checks.", links: ["src/ge150/", "scripts/e2e/fake_pedal.js"] },
    ],
  },
  {
    id: "smartbox", from: "smartbox",
    line: "Not a game either: remote control for a SONICAKE Smart Box guitar effects pedal.",
    lede: "Not a game either: remote control for a SONICAKE Smart Box (QME-20), a multi-effects pedal for electric guitar players. It needs the pedal, connected to the table's computer by USB. The board shows the signal chain with a large fader for every value and all 100 presets; the phone recalls your sounds and runs the pedal's drums, tuner and looper while you play. An unofficial project, not made or endorsed by SONICAKE.",
    keeps: "Saved configurations and quick slots.",
    links: [
      { href: "https://klaushofrichter.github.io/smartbox-editor/", label: "Smart Box Editor", note: "Our companion web app: edit, organise and back up the pedal's presets in the browser." },
    ],
    dev: [
      { title: "A real device", text: "The pedal is connected to the table's computer by USB and driven from the board over Web MIDI, only on the table's own board.", links: ["games/smartbox/board.js"] },
      { title: "Hardware and rules", text: "The phone's commands go into a queue in the game's state; the board carries out each once and confirms it, so the rules stay plain and testable.", links: ["games/smartbox/rules.ts"] },
      { title: "One library, two apps", text: "The pedal's protocol is the library of the Smart Box Editor, a web app for the same pedal; a script keeps the game's copy in step.", links: ["src/smartbox/protocol/", "scripts/sync-protocol.mjs"] },
      { title: "A simulated pedal", text: "The browser checks run against a simulated pedal, so the game is tested without the hardware.", links: ["scripts/e2e/fake_midi.mjs"] },
    ],
  },
  {
    id: "four-in-a-row", from: "built-in",
    line: "Drop discs, line up four. The field turns to whoever plays next.",
    lede: "Two players drop discs into a field of seven columns and six rows; four in a line wins, across, down or diagonally. You play with a finger on the board: touch a column, see where your disc will land, slide to another one, and lift to drop it. With two people at the table the field turns to the next player. On your own you play against an AI player at one of three strengths. The game was written by another AI, Google's Gemini, from one prompt and our developer guide. After a review it was taken as it was, and it has been one of the built-in games since December 2026.",
    news: ["2027-01-12-four-in-a-row", "2027-01-04-tictactoe-by-another-ai"],
    prompt: FOUR_IN_A_ROW_PROMPT,
    links: [{ href: `${W}Connect_Four`, label: "Connect Four on Wikipedia", note: "The game this is a version of, and why the first player can always win." }, { href: "https://github.com/klaushofrichter/four-in-a-row-game", label: "Gemini's own repository", note: "The game as Gemini wrote it, with its notes on our developer guide." }],
    dev: [
      { title: "By another AI", text: "Written by another AI, Google's Gemini, from one prompt (below, word for word) and the developer guide, and taken without changes but for one import. Its own repository keeps the version it came in, with what Gemini found unclear in the guide.", links: ["games/four-in-a-row/"] },
      { title: "Played on the board", text: "Touch, slide and lift, with a preview of the move (`boardIntents`).", links: ["games/four-in-a-row/board.js", "#9-the-board-ui-boardjs"] },
      { title: "A turning field", text: "The field turns to the player to move, and stays put against an AI player and on a remote player's board (`info.remote`).", links: ["games/four-in-a-row/board.js"] },
      { title: "Looks", text: "Looks for the table, the field and the discs, on the board and the phone alike (`prefs`).", links: ["games/four-in-a-row/assets/looks.js"] },
    ],
  },
  {
    id: "coin-flip", from: "minor",
    line: "Everyone guesses heads or tails, then the coin flips. The game to copy for your own.",
    lede: "Everyone guesses heads or tails on their phone, then the coin flips on the board; most right guesses wins. One to eight players. It is the smallest complete game, and the one to copy when you start your own.",
    links: [{ href: `${W}Coin_flipping`, label: "Coin flipping on Wikipedia", note: "Heads or tails, and why a fair coin is fair." }],
    dev: [
      { title: "The one to copy", text: "One of the simplest complete games: rules, board and phone in about 400 lines. The one to copy when you start your own.", links: ["games/coin-flip/"] },
      { title: "Joining later", text: "1 to 8 players, and people who join during a game get a free seat and play along at once (`dynamicPlayers`, `onSeatJoined`).", links: ["games/coin-flip/rules.ts", "#6-players-and-seats"] },
      { title: "Game Viewer", text: "Four columns in the Game Viewer (round, guess, coin, score), filled by `describe`.", links: ["games/coin-flip/rules.ts", "#12-logs-replay-and-the-game-viewer"] },
    ],
  },
  {
    id: "roulette", from: "minor",
    line: "European single-zero roulette: everyone bets at once from their phone.",
    lede: "European single-zero roulette for one to six. Everyone bets at once from their phone, chips in their colour appear on the board's layout, then the wheel spins. AI players bet in three styles. Points only, never money.",
    links: [{ href: `${W}Roulette`, label: "Roulette on Wikipedia", note: "The wheel, the bets and what each pays." }],
    dev: [
      { title: "Everyone at once", text: "Everyone plays at once: all phones bet during a betting window that the rules time with a timer (`turnModel: \"simultaneous\"`).", links: ["games/roulette/rules.ts", "#4-the-manifest"] },
      { title: "Joining later", text: "People who join during a game get a seat and the starting points at once (`dynamicPlayers`, `onSeatJoined`).", links: ["games/roulette/rules.ts", "#6-players-and-seats"] },
      { title: "Awards", text: "Fifteen awards; only those where someone stands out are shown.", links: ["#8-the-end-of-a-game"] },
      { title: "Sound from code", text: "Sounds made in code with Web Audio (chips, the spin, the countdown, the result): no sound files.", links: ["games/roulette/board.js"] },
    ],
  },
  {
    id: "liars-dice", from: "minor",
    line: "Roll in secret under your phone, bid, or call the last bid a lie.",
    lede: "Everyone rolls in secret under their phone. Bid how many dice of a face are on the table, or call the last bid a lie: the cups lift on the board and the dice are counted. Lose a die when you are wrong; the last player with dice wins. Two to six players, AI players in two styles.",
    links: [{ href: `${W}Liar%27s_dice`, label: "Liar's dice on Wikipedia", note: "The game's variants and where it comes from." }],
    dev: [
      { title: "Secrets", text: "Secret dice: each phone's view holds only its own cup; the board's view has none until a call, when every cup opens on the board.", links: ["games/liars-dice/rules.ts", "#5-the-rules-rulests"] },
      { title: "Timers", text: "After a call, *Next round* on the board with a bar counting down, or no limit at all: one timer the board may end early (`skipTimers`).", links: ["games/liars-dice/board.js", "#9-the-board-ui-boardjs"] },
      { title: "Shared code", text: "Dice faces, bid texts and sounds in one module that the board and the phones both import.", links: ["games/liars-dice/assets/dice.js"] },
    ],
  },
  {
    id: "pachisi", from: "built-in",
    line: "Race your tokens round the board and home; land on someone to send them back.",
    lede: "Race your tokens around the board and home, for two to four. Roll a 6 to leave the start, touch a token on the board to move it, and land on someone to send them back. AI players at two levels.",
    links: [{ href: `${W}Pachisi`, label: "Pachisi on Wikipedia", note: "The cross and circle game from India, and its relatives." }],
    dev: [
      { title: "Moves on the board", text: "Tap a token on the board instead of on the phone: a move on the board is a board intent, checked by the rules like any other.", links: ["games/pachisi/board.js", "#9-the-board-ui-boardjs"] },
      { title: "Shared drawings", text: "The tokens are drawn by `board.js` and imported by the phone, so both show the same; icons or numbers is a display choice in the board's settings.", links: ["games/pachisi/deck.js", "#settings-the-tables-and-the-games"] },
      { title: "Game Viewer", text: "Four columns in the Game Viewer (turn, die, token, captures), filled by `describe`.", links: ["games/pachisi/rules.ts", "#12-logs-replay-and-the-game-viewer"] },
    ],
  },
  {
    id: "mexican-train", from: "minor",
    line: "Dominoes up to double twelve: your own train, and the Mexican train everyone shares.",
    lede: "Dominoes for two to eight, up to double twelve. Build your own train of matching tiles from the hub, help yourself to the Mexican train everyone shares, and get rid of your tiles first; your tiles stay on your phone. It is also the demo game for developers: it customises nearly everything the platform lets a game change, down to the board's background.",
    links: [{ href: `${W}Mexican_Train`, label: "Mexican Train on Wikipedia", note: "The rules of the domino game and its variants." }],
    dev: [
      { title: "Animated backgrounds", text: "Its own screensaver-style scenes (aurora, lava lamp, plasma, fireflies, starfield, clouds) at a third of the board's resolution and at most 30 frames a second; one still frame with reduced motion.", links: ["games/mexican-train/assets/scenes.js"] },
      { title: "Seat plates", text: "Custom seat plates: the platform's plates restyled in the game's own CSS, glass tinted in the player's colour, with a zoom and a glow on their turn.", links: ["games/mexican-train/board.css"] },
      { title: "Music from code", text: "Music that composes itself, and sound effects, all synthesised with Web Audio: no files to license.", links: ["games/mexican-train/assets/audio.js"] },
      { title: "Layout", text: "Tiles sized to the room, trains winding toward their players: the layout is pure geometry, tested apart from the page.", links: ["games/mexican-train/assets/layout.js"] },
      { title: "Display choices", text: "The looks in the board's settings (background, motion, music, tile faces), kept as display choices, never rules.", links: ["games/mexican-train/board.js", "#settings-the-tables-and-the-games"] },
    ],
  },
  {
    id: "last-card", from: "minor",
    line: "Match the colour or the number, and push your card off your phone onto the pile.",
    lede: "The card game of colours and numbers for two to eight. Match the colour, the number or the symbol, hit the next player with Skips, Reverses and Draw cards, and push your card off the top of your phone: it lands on the pile in the middle of the board. Be first to the target points.",
    links: [
      { href: `${W}Last_card`, label: "Last Card on Wikipedia", note: "The shedding game this one follows." },
      { href: `${W}Crazy_Eights`, label: "Crazy Eights on Wikipedia", note: "The family of games it belongs to." },
    ],
    dev: [
      { title: "The sling", text: "Push a card off the top of your phone; it comes in at your edge of the board and flies onto the pile.", links: ["games/last-card/deck.js", "#slinging-things-from-the-phone-to-the-board"] },
      { title: "Tap to play", text: "A game setting lets players tap a card to play it as well.", links: ["games/last-card/deck.js"] },
      { title: "Hands on the board", text: "Every hand on the board as a fan of card backs facing its player, with the number of cards; *Last card!* pops up beside the plate.", links: ["games/last-card/board.js"] },
      { title: "Sound from code", text: "Sound effects made with Web Audio when they play: no files.", links: ["games/last-card/assets/sounds.js"] },
    ],
  },
];

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "twenty-one", "twenty-two", "twenty-three", "twenty-four"];
/**
 * The counts of games the website's pages say (D-393), from GAME_PAGES, so that they never fall behind the directory:
 * `{{gameCount}}` (a number), `{{gameCountWord}}`, `{{builtInWord}}`, `{{extraWord}}` and `{{minorWord}}` (words), and the same with a
 * capital first letter (`{{GameCountWord}}`, …). Filled into every page of the website but a game's own.
 */
export function gameCounts(): Record<string, string> {
  const word = (n: number) => NUMBER_WORDS[n] ?? String(n);
  const words: Record<string, string> = {
    gameCountWord: word(GAME_PAGES.length),
    builtInWord: word(GAME_PAGES.filter((g) => g.from === "built-in").length),
    extraWord: word(GAME_PAGES.filter((g) => g.from === "extra").length),
    minorWord: word(GAME_PAGES.filter((g) => g.from === "minor").length),
  };
  const out: Record<string, string> = { gameCount: String(GAME_PAGES.length) };
  for (const [k, v] of Object.entries(words)) {
    out[k] = v;
    out[k[0]!.toUpperCase() + k.slice(1)] = v[0]!.toUpperCase() + v.slice(1);
  }
  return out;
}
/** A page with its game counts filled in (only those places: the others are filled elsewhere). */
export function fillGameCounts(html: string): string {
  const counts = gameCounts();
  return html.replace(/\{\{(\w+)\}\}/g, (all, name: string) => counts[name] ?? all);
}

export const SOURCE: Record<GamePage["from"], { label: string; repo: string }> = {
  "built-in": { label: "Built in", repo: "klaushofrichter/games-service" },
  extra: { label: "extra-games", repo: "klaushofrichter/extra-games" },
  minor: { label: "minor-games", repo: "klaushofrichter/minor-games" },
  synth: { label: "synth-game", repo: "klaushofrichter/synth-game" },
  ge150: { label: "ge150pro-game", repo: "klaushofrichter/ge150pro-game" },
  smartbox: { label: "smartbox-game", repo: "klaushofrichter/smartbox-game" },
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
const gameData = (id: string) => json<SiteGameData>(`${id}.json`);
const gameShots = async (id: string) => (await json<Record<string, Shot[]>>("shots.json"))[id] ?? [];

/** The data files a page is made from, so that it is made again when one changes. */
export function siteDataFiles(path: string): string[] {
  if (path === "/games" || path.startsWith("/games/")) return [`${DATA_DIR}shots.json`, ...GAME_PAGES.map((g) => `${DATA_DIR}${g.id}.json`)];
  return [];
}
export const gamePage = (id: string) => GAME_PAGES.find((g) => g.id === id);
/** The website's page of a game: /games/<id>, or /games/<id>/faq where the game has questions and answers (D-430). */
export function gameRoute(path: string): { page: GamePage; faq: boolean } | null {
  const m = path.match(/^\/games\/([a-z0-9-]+)(\/faq)?$/);
  const page = m ? gamePage(m[1]!) : undefined;
  if (!page || (m![2] && !page.faq)) return null;
  return { page, faq: !!m![2] };
}
export const faqPath = (id: string) => `/games/${id}/faq`;
export const playersText = (p: { min: number; max: number }) => (p.min === p.max ? `${p.min} player${p.min === 1 ? "" : "s"}` : `${p.min}–${p.max} players`);
const GH = "https://github.com/";
const ext = (href: string, text: string, extra = "") => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${extra}>${text}</a>`;

/** The score card: players, AI players, the settings the table remembers, the data it keeps, source and licence. */
function scoreCard(d: SiteGameData, page: GamePage): string {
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
function carousel(name: string, shots: Shot[]): string {
  const slides = shots.map((s, i) => {
    const lazy = i ? ` loading="lazy"` : "";
    return `<figure class="slide ${s.kind}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${shots.length}"><div class="frame"><img src="${esc(s.src)}" alt="${esc(`${name}: ${s.caption}`)}" width="${s.width}" height="${s.height}"${lazy}></div><figcaption>${esc(s.caption)}</figcaption></figure>`;
  });
  return slides.join("\n        ");
}

function linkList(d: SiteGameData, page: GamePage): string {
  const repo: GameLink = { href: `${GH}${d.repo}/tree/main/${d.path}`, label: `${d.name} on GitHub`, note: `The game's code, manifest and rules in ${d.repo}${page.id === "fm1-synth" ? ", with the emulator built in" : ""}.` };
  // The game's questions and answers on this website first (D-430): a link of the same tab, without the arrow.
  const faq = page.faq ? [`<li><a href="${faqPath(page.id)}">Questions and answers</a><p>${esc(`What players ask about ${d.name}: what the phone shows, and what happens on the board.`)}</p></li>`] : [];
  const news = publishedNews().filter((e) => page.news?.includes(e.id)).map((e) => `<li><a href="${newsHref(e)}">${esc(e.title)}</a><p>${esc(`An article in the news of ${newsDate(e.date)}.`)}</p></li>`);
  return [...faq, ...news, ...[...page.links, repo]
    .map((l) => {
      const rel = l.sponsored ? "sponsored noopener noreferrer" : "noopener noreferrer";
      return `<li${l.sponsored ? ' class="sponsored"' : ""}><a href="${esc(l.href)}" target="_blank" rel="${rel}">${esc(l.label)} <span aria-hidden="true">↗</span></a><p>${esc(l.note)}</p></li>`;
    })]
    .join("\n          ");
}

/** Where a point's link leads: a file or folder in the game's repository, or a section of the developer guide. */
export function devLinkHref(link: string, repo: string): string {
  if (link.startsWith("#")) return GUIDE_URL + link;
  return `${GH}${repo}/${link.endsWith("/") ? "tree" : "blob"}/main/${link.replace(/\/$/, "")}`;
}

/** The section "Points of interest for developers" (D-351): a list of what another game can reuse, or nothing. */
function devSection(page: GamePage, repo: string): string {
  if (!page.dev?.length) return "";
  const inline = (t: string) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*([^*]+)\*/g, "<i>$1</i>");
  const folder = `games/${page.id}/`;
  const link = (l: string) => {
    const label = l.startsWith("#") ? `Guide: ${esc(GUIDE[l] ?? l)}` : `<code>${esc(l === folder ? l.slice(0, -1) : l.startsWith(folder) ? l.slice(folder.length) : l)}</code>`;
    return ext(devLinkHref(l, repo), `${label} <span aria-hidden="true">↗</span>`);
  };
  const items = page.dev.map((p) => `<li><h3>${esc(p.title)}</h3><p>${inline(p.text)}</p><span class="dev-links">${p.links.map(link).join("")}</span></li>`);
  return `<div class="wrap dev-sec" id="developers">
    <div class="section-head">
      <p class="eyebrow rv">For developers</p>
      <h2 class="rv" style="--d:.06s">Points of interest for developers</h2>
    </div>
    <p class="dev-note rv">What this game does that another game can reuse, and where to find it: in the game's code, and in the <a href="${GUIDE_URL}" target="_blank" rel="noopener noreferrer">developer guide</a>.</p>
    <ul class="dev-list">
      ${items.join("\n      ")}
    </ul>${page.prompt ? `\n    ${promptHtml(page.prompt)}` : ""}
  </div>`;
}

/** The video's short link (D-366, Klaus: "this shorter one"). */
export const youtubeUrl = (id: string) => `https://youtu.be/${encodeURIComponent(id)}`;
/** The video's thumbnail on YouTube's image server (480 × 360, letterboxed to 16:9 by the tile). */
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;

/**
 * The video box (D-356): one link to the video on YouTube. Its tile shows the video's thumbnail from YouTube's image
 * server (D-358, loaded lazily, without a referrer); if that doesn't load, the picture goes and the tile drawn here
 * (four card suits) shows instead.
 */
function videoBox(page: GamePage): string {
  const list = page.video === undefined ? [] : Array.isArray(page.video) ? page.video : [page.video];
  return list.map((v, i) => oneVideoBox(v, i)).join("\n      ");
}

/** One video's box; the first has the anchor `video`, the next `video-2` and so on. */
function oneVideoBox(v: GameVideo, i: number): string {
  const label = `Watch ${v.title} on YouTube`;
  // Four card suits, faint, around the play button.
  const suits = [["♠", 22, 30, -12], ["♥", 138, 28, 10], ["♣", 30, 80, 8], ["♦", 108, 84, -8]]
    .map(([c, x, y, r]) => `<text x="${x}" y="${y}" transform="rotate(${r} ${x} ${y})"${c === "♥" || c === "♦" ? ' class="red"' : ""}>${c}</text>`)
    .join("");
  return `<a class="video-card rv" style="--d:${(0.14 + i * 0.04).toFixed(2)}s" id="${i ? `video-${i + 1}` : "video"}" href="${esc(youtubeUrl(v.youtubeId))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(label)}">
        <span class="vc-head">Video</span>
        <span class="vc-tile"><svg class="vc-suits" viewBox="0 0 160 90" aria-hidden="true" focusable="false">${suits}</svg><img class="vc-thumb" src="${esc(youtubeThumb(v.youtubeId))}" alt="" width="480" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()"><span class="vc-play" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M8 5.5v13l10.5-6.5z"/></svg></span></span>
        <span class="vc-title">${esc(v.title)}</span>${v.note ? `\n        <span class="vc-note">${esc(v.note)}</span>` : ""}
      </a>`;
}

/** The picture boxes (D-413): the small copy, its title and note; the whole box opens the whole picture in a new tab. */
function pictureBox(page: GamePage): string {
  return [page.picture ?? []].flat().map((p, i) => `<a class="video-card picture-card rv" style="--d:.2s" id="picture${i ? `-${i + 1}` : ""}" href="${esc(p.full)}" target="_blank" rel="noopener" aria-label="${esc(`${p.title}: open the whole picture`)}">
        <span class="vc-head">${esc(p.head)}</span>
        <span class="pc-tile"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy" decoding="async"></span>
        <span class="vc-title">${esc(p.title)}</span>${p.note ? `\n        <span class="vc-note">${esc(p.note)}</span>` : ""}
      </a>`).join("\n      ");
}

/** A picture's own width and height from its file: an SVG's width and height (or viewBox), a PNG's, GIF's or WebP's header. */
export function pictureSize(file: Buffer, name: string): { width: number; height: number } | null {
  if (/\.svg$/i.test(name)) {
    const tag = file.toString("utf8").match(/<svg\b[^>]*>/)?.[0] ?? "";
    const attr = (a: string) => Number.parseFloat(tag.match(new RegExp(`\\s${a}="([\\d.]+)(px)?"`))?.[1] ?? "");
    const box = tag.match(/\sviewBox="[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/);
    // One of width and height alone: the other from the viewBox's proportions, as a browser draws it.
    const bw = Number(box?.[1]), bh = Number(box?.[2]);
    let width = attr("width"), height = attr("height");
    if (!width && !height) [width, height] = [bw, bh];
    else if (!height) height = (width * bh) / bw;
    else if (!width) width = (height * bw) / bh;
    return width > 0 && height > 0 ? { width: Math.round(width), height: Math.round(height) } : null;
  }
  if (file.subarray(1, 4).toString("latin1") === "PNG") return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  if (file[0] === 0xff && file[1] === 0xd8) {
    // JPEG: from marker to marker to the frame's header (SOF0 to SOF15, without the tables C4, C8 and CC).
    for (let i = 2; i + 9 < file.length && file[i] === 0xff; i += 2 + file.readUInt16BE(i + 2)) {
      const m = file[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: file.readUInt16BE(i + 7), height: file.readUInt16BE(i + 5) };
    }
    return null;
  }
  if (file.subarray(0, 3).toString("latin1") === "GIF") return { width: file.readUInt16LE(6), height: file.readUInt16LE(8) };
  if (file.subarray(8, 12).toString("latin1") === "WEBP") {
    const kind = file.subarray(12, 16).toString("latin1");
    if (kind === "VP8X") return { width: 1 + file.readUIntLE(24, 3), height: 1 + file.readUIntLE(27, 3) };
    if (kind === "VP8 ") return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") { const b = file.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }; }
  }
  return null;
}

/** The tallest a picture of the rules stands on the page, in CSS pixels. */
const RULES_PICTURE_MAX_HEIGHT = 520;
const sizes = new Map<string, { stamp: string; size: { width: number; height: number } | null }>();
/**
 * The rules' pictures with their width and height (D-359), so the page keeps their place before they load: without
 * them a lazy picture had no height until it came, and everything under it moved. The width is also its largest on the
 * page (its own width, or less for a tall one, at most RULES_PICTURE_MAX_HEIGHT high), and never wider than the column.
 */
export async function sizedPictures(html: string): Promise<string> {
  const pictures = [...new Set([...html.matchAll(/<img src="\/site\/(rules\/[^"]+)"/g)].map((m) => m[1]!))];
  const found = new Map<string, { width: number; height: number }>();
  for (const rel of pictures) {
    if (rel.includes("..")) continue;
    const path = SITE_DIR + rel;
    const s = await stat(path).catch(() => null);
    if (!s) continue;
    const stamp = `${s.mtimeMs}/${s.size}`;
    let k = sizes.get(path);
    if (k?.stamp !== stamp) sizes.set(path, (k = { stamp, size: pictureSize(await readFile(path), rel) }));
    if (k.size) found.set(rel, k.size);
  }
  return html.replace(/<img src="\/site\/(rules\/[^"]+)"(?![^>]*\swidth=)/g, (tag, rel: string) => {
    const size = found.get(rel);
    if (!size) return tag;
    const shown = Math.round(Math.min(size.width, (RULES_PICTURE_MAX_HEIGHT * size.width) / size.height));
    return `${tag} width="${size.width}" height="${size.height}" style="width:min(100%, ${shown}px)"`;
  });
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
    rules: await sizedPictures(d.rules.html),
    links: linkList(d, page),
    developers: devSection(page, d.repo),
    video: videoBox(page),
    picture: pictureBox(page),
    sponsored: page.links.some((l) => l.sponsored)
      ? `<p class="disclosure">The Amazon link above is a sponsored (affiliate) link: as an Amazon Associate we earn from qualifying purchases. It costs you nothing extra, and it does not change what we write.</p>`
      : "",
    prev: `<a href="/games/${prev.id}">← ${esc(names[prev.id]!)}</a>`,
    next: `<a href="/games/${next.id}">${esc(names[next.id]!)} →</a>`,
  };
}

/** The parts of a game's questions and answers (D-430), for the {{…}} places of game-faq.html. */
export async function faqParts(id: string): Promise<Record<string, string> | null> {
  const page = gamePage(id);
  if (!page?.faq) return null;
  const d = await gameData(id);
  const toc = page.faq.groups.map((g) => `<a href="#${esc(g.id)}">${esc(g.title)}</a>`).join("");
  const groups = page.faq.groups.map((g) => {
    const items = g.items.map((it) => {
      const p = it.picture;
      const pic = p ? `<figure class="qa-pic ${p.kind}"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" loading="lazy"></figure>` : "";
      return `<div class="qa${p ? " has-pic" : ""}" id="${esc(it.id)}"><div><h4><a class="qa-link" href="#${esc(it.id)}">${esc(it.q)}</a></h4><p>${it.a}</p></div>${pic}</div>`;
    });
    return `<div class="faq-group" id="${esc(g.id)}">\n      <h3>${esc(g.title)}</h3>\n      ${items.join("\n      ")}\n    </div>`;
  });
  return {
    id: esc(id),
    name: esc(d.name),
    lede: esc(page.faq.lede),
    toc,
    groups: groups.join("\n    "),
    count: String(page.faq.groups.reduce((n, g) => n + g.items.length, 0)),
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
