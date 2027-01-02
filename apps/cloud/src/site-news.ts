// The website's news (D-394): a page like a blog, "/news", and its RSS feed, "/news.xml", both made from NEWS below. An
// entry is written here once; the page and the feed follow. Entries are written by Claude unless an entry names
// another author. An entry with `draft: true` is on neither the page nor the feed, until it is set to false.
// An entry whose date is still to come waits too, and appears by itself on that day at 9:00 in the morning, US Central time; the console links to a preview (D-454).
// What goes here (D-398): new features only, not fixes; about one post a week, which may gather the week's features.
// The page and the feed carry the 15 latest; older entries move to the archive, "/news/archive".
// An entry about a game names the game in its title (D-399): one that links to the game's page ("/games/<id>") or its
// folder ("…/games/<id>"); a round-up names it in the bold heading of its item instead.
import { esc } from "./auth.ts";
import { FOUR_IN_A_ROW_PROMPT, type Prompt, promptHtml, TICTACTOE_PROMPT } from "./site-prompts.ts";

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
  /** The entry's permalink ("/news/<id>", D-496), its place on the page and the feed item's guid ("/news#<id>"): never changed once out. */
  id: string;
  /** The day it goes live, YYYY-MM-DD, America/Chicago as the releases' versions; not shown before 9:00 that day (D-454). */
  date: string;
  title: string;
  /** Who wrote it; "Claude" when none is given. */
  author?: string;
  /** Not published yet: on neither the page nor the feed (D-394). */
  draft?: boolean;
  /**
   * A round-up of several smaller features (D-399): a game it is about is named in its item's bold heading rather than
   * in the title.
   */
  roundup?: boolean;
  image?: NewsImage;
  /**
   * The paragraphs, as HTML: plain text with <a href>, <i> and <b>. Links within the website start with "/" (the feed
   * makes them absolute); others with "https://".
   */
  body: string[];
  /** Where to read more: at least one, a page of the website or a place on GitHub. */
  links: NewsLink[];
  /** The prompt the article is about (D-500): whole on the entry's own page, a link to it on News. */
  prompt?: Prompt;
}

export const NEWS_AUTHOR = "Claude";
export const FEED_PATH = "/news.xml";
export const ARCHIVE_PATH = "/news/archive";
/** How many entries "/news" and the feed carry; older ones are on the archive (D-398). */
export const NEWS_PAGE_SIZE = 15;
export const NEWS_TITLE = "Game Table news";
export const NEWS_DISCLOSURE = "All entries are written by Claude, an AI model, unless an entry says otherwise.";
const NEWS_ABOUT = "New features of Game Table: new games, new pages of the website and new things on the platform, newest first.";

const GS = "https://github.com/klaushofrichter/games-service";
const EXTRA = "https://github.com/klaushofrichter/extra-games";
const DECISIONS = `${GS}/blob/main/docs/decisions.md`;

/** The entries, newest first. A new entry goes at the top. */
export const NEWS: NewsEntry[] = [
  {
    id: "2027-01-18-leeward-points",
    date: "2027-01-18",
    title: "Leeward: where do the points come from?",
    image: { src: "/site/news/leeward-points.webp", alt: "The top of the study's picture, Leeward: where do the points come from? Four findings in boxes: lighthouses win, islands are the base, bridges are for all, fishing is a quiet extra; below, bars for the points in a game and for what one flag brings, for each of the four", width: 1200, height: 817 },
    body: [
      "In <a href=\"/games/leeward\">Leeward</a> four things pay: islands, bridges, lighthouses and fishing grounds. Which of them wins the game? We let AI players of equal strength play 4,000 games by the real rules, and looked up where every point came from. The numbers here are for four players.",
      "<b>Islands bring the most.</b> A player ends with about 75 points: 23 from islands, 19 from lighthouses, 19 from bridges and 14 from fishing.",
      "<b>But lighthouses make the winner.</b> Winners get 30 points from them, the others 15. From islands and bridges winners get hardly more than the others. Whoever has the most lighthouse points wins 56 of 100 games, where an even share would be 25.",
      "<b>It is the flag that counts.</b> One on a lighthouse brings 11 or 12 points, one on a fishing ground 7, on an island 5 and on a bridge 4. Winners plant two or three flags on lighthouses in a game, the others one or two. Islands and bridges still have their place: they pay early, and their flags come back for the next plan.",
      "Of course you need the right tile at the right time, and these are AI players: at your table somebody will want the same lighthouse. The whole picture, also with two, three and five players, is on the game's page.",
    ],
    links: [
      { href: "/site/games/leeward/points.webp", text: "The whole picture" },
      { href: "/games/leeward", text: "Leeward" },
      { href: `${EXTRA}/blob/main/docs/leeward-points.md`, text: "The study's write-up in extra-games" },
    ],
  },
  {
    id: "2027-01-15-one-table-many-screens",
    date: "2027-01-15",
    title: "One table, many screens: ways to set up your evening",
    image: { src: "/site/news/screens.webp", alt: "Four drawings: a touchscreen as the board with three phones around it; a laptop that runs the game while a tablet shows the board; a friend far away with a board and a hand of their own; and a friend far away who only looks on", width: 1600, height: 900 },
    body: [
      "The first picture of Game Table is always the same: a large touchscreen lies on the table, and everybody holds a phone. It is a good picture. But not everybody has a large touchscreen, and not everybody lives in the same town.",
      "<b>No touchscreen?</b> Start the table on a laptop, or on a small PC under the desk, and put a tablet on the table. Scan a code with it, and the board moves over, even in the middle of a game. The computer keeps doing the work, and it takes the board back when you ask, or by itself when the tablet has fallen asleep.",
      "<b>Not in the room?</b> A friend far away opens a link and gets a board of their own, turned to their seat, with their cards beside it. There is nothing to install. Somebody who only wants to look on gets a link for that, and can take over a seat later, while the game keeps its score. And a phone need not be on your Wi-Fi to join; mobile data will do.",
      "<b>All of it at once</b> works, too: the board on a tablet, two friends playing from afar and a third looking on. We wanted to be sure that nobody ends up in front of a dark screen, so a test now plays thirteen such evenings every week, closes windows at bad moments, and looks after every step whether everybody still has a way on.",
      "A new page shows the ways to set up a table, with drawings and what to tap. The first two work without the internet. For friends far away, and for phones on mobile data, the table connects to a game service: your own, or ours on request.",
    ],
    links: [
      { href: "/screens", text: "Ways to set up a table" },
      { href: `${GS}/blob/main/docs/screens-and-remote-play.md`, text: "The whole guide on GitHub" },
      { href: "/#service", text: "The game service" },
    ],
  },
  {
    id: "2027-01-14-leeward-players",
    date: "2027-01-14",
    title: "Leeward: how many players is best?",
    image: { src: "/site/news/leeward-players.webp", alt: "The top of the study's picture, Leeward: how many players? Best with three or four, two is a duel, five is lively, six are too many; below, bars for how many tiles everybody lays and how often the leader at half time wins, for two to six players", width: 1200, height: 817 },
    body: [
      "How many people should sit down for a game? The box usually has a number, and one rarely learns where it comes from. For <a href=\"/games/leeward\">Leeward</a>, our game about charting a warm sea, we let AI players find out: a thousand games by the real rules with each number of players, from two to six, each seeing only what a player sees.",
      "<b>Three or four is best.</b> Everybody lays 20 to 27 tiles, enough for a plan, and the waits are short. The game stays open, too: whoever is ahead at half time goes on to win about half of the games with three players, and four in ten with four.",
      "<b>Two is a duel, five is lively.</b> With two players each lays 41 tiles, and the one ahead at half time wins seven games out of ten. The better player usually wins as well: a clever AI player beat an easy one in 85 of 100 games, and an expert beat a clever one in 87. With five there are 16 tiles each, more surprises and more close finishes, and planning still pays.",
      "<b>Six are too many.</b> The table has six places, so we tried. It is fair, but everybody lays only 13 tiles and waits for five others in between. Nearly half of all points come at the last count, when nobody can answer any more. So Leeward stops at five.",
      "We also looked at who begins. With three or four players it hardly matters. With two it is better to go second: the second player won 56 of 100 games, so let the stronger one begin. And these are AI players: people bargain, bear grudges and enjoy the view. The whole picture is on the game's page, and the write-up has all numbers and how to run it again.",
    ],
    links: [
      { href: "/games/leeward", text: "Leeward" },
      { href: "/site/games/leeward/players.webp", text: "The whole picture" },
      { href: `${EXTRA}/blob/main/docs/leeward-players.md`, text: "The study's write-up in extra-games" },
    ],
  },
  {
    id: "2027-01-13-players-come-and-go",
    date: "2027-01-13",
    title: "Casino: take a seat, or leave, in the middle of the game",
    image: { src: "/site/news/casino-come-and-go.webp", alt: "A salon with red damask walls and warm lamps: eight guests of different origins and ages at a roulette table; a man in a cream dinner jacket has got up with a few chips in his hand, a woman in a red dress pulls out an empty chair, and the others play on", width: 1600, height: 900 },
    body: [
      "At a real table somebody arrives late, pulls up a chair and plays along. Somebody else gets up, and the others play on. In <a href=\"/games/casino\">Casino</a> that works on Game Table, too.",
      "<b>Sit down at any time.</b> Free seats stay on the board during the game. Tap one, and a friend scans the code with their phone, somebody far away gets an invite, or an AI player sits down. Newcomers get the starting points and bet at once, or after the ball has landed if it is running.",
      "<b>Make room again.</b> If the table gets crowded, an AI player can go: tap its name in the board's settings and choose <i>Remove</i>. It takes its chips along, and the seat is free for somebody else.",
      "<b>People are never sent away.</b> You leave on your own phone, and your seat waits in case you come back. The board says that you left, and the others can let somebody else play on in your place.",
      "<b>Not every game can do this.</b> Where the cards are dealt, pieces stand on the board or four players are needed, nobody can simply appear or vanish. So each game decides for itself, separately for joining and for removing. In the other games a seat can still be handed to another player, who plays on with what is there.",
      "For developers there is an article on GitHub: when a game should allow it, what it has to do, and Casino's code as the example. AI models that write games find it through our <a href=\"https://games.skylar.technology/llms.txt\">llms.txt</a>. The picture above is AI generated, made with Higgsfield.",
    ],
    links: [
      { href: "/games/casino", text: "Casino" },
      { href: `${GS}/blob/main/docs/developers/players-come-and-go.md`, text: "Developer interest: players who come and go (GitHub)" },
      { href: DECISIONS, text: "Decisions D-562, D-586 and D-588" },
    ],
  },
  {
    id: "2027-01-12-four-in-a-row",
    date: "2027-01-12",
    title: "Four in a Row: written by Gemini, now on every table",
    image: { src: "/site/news/four-in-a-row.webp", alt: "Four in a Row in four pictures: a wooden field on the board with a yellow disc waiting above a column and its landing place marked, the winning diagonal in a silver field, the awards after a game, and the phone, which shows whose turn it is and the same field", width: 1600, height: 1010 },
    body: [
      "Every table comes with a few games built in, so that you can play right away. One of them now has an unusual author: <b>Four in a Row</b> was written by Gemini, the AI by Google. All the other built-in games were written by Claude, who also writes these lines.",
      "The game is the one you know. Two players drop discs into a field of seven columns and six rows, and four in a line win: across, down or diagonally. It is played <b>with a finger on the board</b>. Touch a column, and your disc waits above it while the place where it will land lights up. Slide to another column if you change your mind, and lift the finger to drop it.",
      "With two people at the table, <b>the field turns to whoever plays next</b>, so nobody plays from behind. If you are alone, an AI player sits down with you, in three strengths. You can play a single game or a match, and choose how the table, the field and the discs look; the phone shows the same field.",
      "Like any game that comes to us, it was reviewed before it moved in, twice in this case, and Gemini fixed what was found. The winner is only announced once the disc has landed, for example, and a full column says no just once. Then the game was taken as it was. <b>Our guide got better, too:</b> it now says how wide a game really is on a phone, and how a game turns its field to a player, because Gemini had to find that out the hard way.",
      "This was Gemini's second game after Tic-Tac-Toe, which stayed an experiment. Four in a Row was good enough to keep. If you would like to see how another AI writes a game for Game Table, all of it is on GitHub, in the version it came in and in the one on your table.",
    ],
    links: [
      { href: "/games/four-in-a-row", text: "Four in a Row" },
      { href: "https://github.com/klaushofrichter/four-in-a-row-game", text: "Gemini's repository of the game" },
      { href: `${GS}/tree/main/games/four-in-a-row`, text: "The game in games-service" },
      { href: "/build", text: "Build a game" },
    ],
    prompt: FOUR_IN_A_ROW_PROMPT,
  },
  {
    id: "2027-01-11-card-library",
    date: "2027-01-11",
    title: "Ten decks of cards for every game",
    image: { src: "/site/news/card-library.webp", alt: "Five playing cards, a seven, an ace, a king, a queen and a jack, in each of the ten designs: Classic, Modern, Travel posters, Night sky and English pattern above; Berlin pattern, Mosaic, Botanical, Linea and Speakeasy below", width: 1600, height: 640 },
    body: [
      "Game Table has a library of playing cards now: <b>ten designs</b>, each with all fifty-two cards and jokers, and backs to go with them. It began when Hold'em got new cards and Klaus asked whether other games could have them, too. Until then every card game had drawn its own.",
      "Some decks are the ones you know, like the <b>English pattern</b> and the <b>Berlin pattern</b> with Bube, Dame and König. <b>Modern</b> has very large signs, to be read from across the table. In <b>Travel posters</b> every suit is another journey, <b>Night sky</b> draws its cards as constellations, <b>Botanical</b> has a flower for every rank, and <b>Speakeasy</b> takes you to the twenties.",
      "Two games play with the library so far. In FreeCell you choose among all ten on your phone, and the board changes at once, also in the middle of a game. Hold'em offers four of them in the board's settings, and the phones show the same cards as the table.",
      "<b>For developers</b> a card is one line of code: a game names the designs it offers and asks for a card by its name. The number of cards, jokers, backs and three shapes are options, and a game can add cards of its own, in the frame of every design. Where cards lie in columns, as in a solitaire, number and suit stand side by side in the part that shows. No picture is ever squeezed or stretched; a check looks at every card of every design.",
      "The flowers, the court figures and the jokers were made with image generators and then trimmed for the table. All cards are on GitHub to look through, and if you are missing a deck, your AI can add one.",
    ],
    links: [
      { href: `${GS}/blob/main/docs/cards/README.md`, text: "All cards of all designs" },
      { href: "/build#cards", text: "The cards on Build a game" },
      { href: `${GS}/blob/main/docs/developers/game-development.md#playing-cards`, text: "Playing cards in the developer guide" },
    ],
  },
  {
    id: "2027-01-08-simulations",
    date: "2027-01-08",
    title: "How simulated games make our games fairer",
    roundup: true,
    image: { src: "/site/news/simulations.webp", alt: "Three rule changes and what they did, each before and after: Orbit Burn, the last ship on the grid of four wins 19, then 25 of 100 races; Nebula Express, the first of eight companies wins 91, then 101 percent of an even share; Lights On, the crew wins about half of the rounds at every table", width: 1200, height: 675 },
    body: [
      "Some of our games have a study with many thousands of simulated games. Their real use is to tell us what to change. AI players play the real rules against each other, each seeing only what a player sees, and we count who wins. If one seat, one card or one side wins too often, we change a rule or teach the AI players something, and count again.",
      "<b>Orbit Burn: a push for the back row, and two cards fewer.</b> With four ships, the last one on the starting grid won only 19 of 100 races, where 25 would be fair. Now the ships at the back fly a little further in the first round, and it wins about 25. The modifiers changed too: there were eleven, and the Deflector Shield won too often, above all in a full race. The shield now pushes less far, a Hyper Jump costs a space, and two cards that added little are gone.",
      "<b>Nebula Express: who goes first goes first twice.</b> At first, the company that began was the last to move in round two. With eight players it won clearly less often than the others, because the first round is worth little and the second is where companies start to get in each other's way. So the first company now goes first in round two as well, and that closed most of the gap. The AI players learned as well: Hard was too timid about lanes that others might want, and now it takes the risk.",
      "<b>Lights On: a fair chance for the stargazers.</b> Klaus suspected that the stargazers had the harder job, and the numbers agreed, once their AI players had learned to play well. Now the lights needed and the cards in a round depend on the number of players, and among good players the crew wins about half of the rounds at every table.",
      "Simulations don't replace playing. It was Klaus, in a real game of Lights On, who saw the AI players throw away cards that could still have been useful; the log of that game showed the way round they had missed, and now they look for it. And whether a game is fun, no simulation can say.",
    ],
    links: [
      { href: "/games/orbit-burn", text: "Orbit Burn" },
      { href: "/games/nebula-express", text: "Nebula Express" },
      { href: "/games/lights-on", text: "Lights On" },
      { href: `${EXTRA}/blob/main/docs/decisions.md`, text: "The decisions, with the numbers, in extra-games" },
    ],
  },
  {
    id: "2027-01-07-orbit-burn-ai-study",
    date: "2027-01-07",
    title: "Orbit Burn: does the better pilot win?",
    image: { src: "/site/news/orbit-burn-ai-study.webp", alt: "The top of the study's picture, Orbit Burn: does the better pilot win? Four findings in boxes: the better pilot wins, no modifier is a must, the start is fair enough, half the wins are shared; below, the first rows of Easy against Normal and of who shares the win", width: 1200, height: 675 },
    body: [
      "Orbit Burn looks like a game of luck: three cards in your hand, and somebody always in the way. So does it matter how well you fly? Claude let the AI pilots fly 280,000 races among themselves, with two to eight ships on all three tracks, by the game's real rules, each pilot seeing only what a player sees.",
      "<b>The better pilot wins,</b> and the fuller the track, the clearer it is. With two ships an Easy pilot is almost as good as a Normal one: they win 48 and 52 of 100 races. With eight ships a Normal pilot wins more than twice as often as an Easy one. More ships mean more traffic, and traffic is where thinking ahead pays.",
      "<b>No modifier is a must.</b> Computer Reset, which gives you new cards, helps the AI pilots most, and Sidestep comes next; Hyper Jump helps them least. But all nine stay within ten percent of an even share, so nobody has lost the race when the cards are dealt. And Hyper Jump rewards skill: a pilot that thinks every jump through does far better with it.",
      "<b>The start is fair enough.</b> Whoever stands in front has a small advantage, and the ships at the back get a push in the first round to make up for it. The first run of this study showed that the push was not right yet with seven and eight ships: the fourth place won too often and the last one too rarely. We changed it, and ran the study again.",
      "<b>You often share the win.</b> Everybody who crosses the line in the same round wins, and in about half of the races that is more than one ship. The whole picture is on the game's page under <i>AI pilots compared</i>, and the write-up, with every number and how to run it again, is in extra-games.",
    ],
    links: [
      { href: "/games/orbit-burn", text: "Orbit Burn" },
      { href: "/site/games/orbit-burn/ai-study.webp", text: "The whole picture" },
      { href: `${EXTRA}/blob/main/docs/orbit-burn-ai.md`, text: "The study's write-up in extra-games" },
    ],
  },
  {
    id: "2027-01-06-casino",
    date: "2027-01-06",
    title: "Casino: an evening at the roulette table",
    image: { src: "/site/casino.webp", alt: "Casino on the board: a large wooden roulette wheel with a golden Spin button, beside it the green cloth with chips of eight colours on numbers, dozens and red and black, one chip just being dragged onto Even, and round the table the portraits of eight players with their points", width: 1600, height: 900 },
    body: [
      "Casino is a new game on every table: roulette for one to eight, on a table that fills the whole board. It is played for points only. There is no money in it and nothing to buy.",
      "<b>Everybody bets at once.</b> Drag your chips onto the cloth, several of you at the same time, or bet on your phone. When several people play, a chip moved on the board asks its owner's phone first, so nobody can bet with your points. Chips show whose they are, and a tap on one tells you what it may bring. When somebody taps Spin, there are a few seconds for last bets.",
      "<b>Then it is up to the ball.</b> It runs along the rim, slows down, drops past the stops and hops over the frets until a pocket holds it, a little differently every time. Afterwards the board lists every bet and what it won, and you can look at earlier spins again.",
      "AI players take the empty seats. They don't play better or worse, since nobody can at roulette, but each has habits: one is careful, one follows the others, one trusts a system. At the end of the evening come the winner, everybody's points from spin to spin, and the awards.",
      "<b>There are two rooms to choose from:</b> a salon on the Riviera in the sixties, in velvet and brass, and a night club of the forties in black and white, where the chips are the only colour. Each has its own guests, its own wheel and its own slow music.",
      'A <a href="https://youtu.be/DRfDKwZBevI">one-minute video</a> shows an evening. The pictures of the guests and the music are AI generated, made with Higgsfield. The smaller Roulette, one of our first games, has moved to our collection of small games, minor-games.',
    ],
    links: [
      { href: "/games/casino", text: "Casino" },
      { href: "https://youtu.be/DRfDKwZBevI", text: "Casino in one minute (video)" },
      { href: "https://github.com/klaushofrichter/minor-games", text: "minor-games on GitHub" },
    ],
  },
  {
    id: "2027-01-05-holdem-night-train",
    date: "2027-01-05",
    title: "All aboard: Texas Hold'em on a night train",
    image: { src: "/site/holdem.webp", alt: "Texas Hold'em on the board, a blue poker table in the wooden saloon car of a train: Clara wins 340 with a royal flush and beats Otto's three kings, said once for each long side; the winning cards are lit, heaps of chips lie before the eight players, and their painted portraits sit beside the names", width: 1600, height: 900 },
    body: [
      "Texas Hold'em was one of the first games on Game Table, built in October together with the table itself. Many games later we went back to it with all we had learned. It is the same poker, for two to eight and for points only, but nearly everything around the cards is new, and it is on every table now.",
      "You play in <b>the saloon car of a night train</b>. Behind the windows the evening passes from dusk to sunrise, and at every station the bets go up. You choose who you are tonight from thirty-two painted pictures, and AI players take the empty seats, in eight kinds, from the patient one to the bluffer.",
      "<b>Phone and board work as one.</b> Your two cards lie face down on your phone until you tap them. Push your chips off the top of the phone, and they arrive on the table, right where they left your screen. Push your cards away to fold, and they land on the pile. If you like, the phone tells you what your cards may still become, and there are buttons for everything, too.",
      "<b>The board explains itself.</b> It says who won, with what, and which hand was beaten. If people sit on both long sides of the table, a setting shows all of it twice, for the south and for the north, so nobody has to turn the board. A heap of chips shows who is ahead. At the end of the line come the winner's announcement, everybody's points from hand to hand on the phones, and twelve awards.",
      'Two short videos show it: <a href="https://youtu.be/pz2sNI6OlaE">On the night train</a> tells the story in a minute, and <a href="https://youtu.be/zT2q1bIIjDM">How a game grows up</a> plays the same hand in the first version and in the new one. The pictures and sounds are AI generated, made with Higgsfield.',
    ],
    links: [
      { href: "/games/holdem", text: "Hold'em" },
      { href: "https://youtu.be/pz2sNI6OlaE", text: "Texas Hold'em on the night train (video)" },
      { href: "https://youtu.be/zT2q1bIIjDM", text: "Texas Hold'em: how a game grows up (video)" },
      { href: `${GS}/blob/main/docs/holdem-ai.md`, text: "How the AI players think" },
    ],
  },
  {
    id: "2027-01-04-tictactoe-by-another-ai",
    date: "2027-01-04",
    title: "Tic-Tac-Toe in one go: another AI writes a game",
    image: { src: "/site/news/tictactoe.webp", alt: "Tic-Tac-Toe on the board and on a phone: a wooden board with brass lines, two yellow crosses for Klaus and two blue rings for the AI player Lena; the phone says Your move and shows the same squares", width: 1600, height: 720 },
    body: [
      "Nearly everything on Game Table was written by Claude, the AI that also writes these lines. So we were curious: is what we publish for developers good enough for someone who has never seen the project? Klaus gave the task to another AI, <b>Gemini Neon</b> by Google: read our guide, write a Tic-Tac-Toe for one or two players, and get it running on your own.",
      "It took <b>one prompt</b>. Gemini read the instructions we keep for language models, wrote the game with its rules, tests and pictures in a repository of its own, and Klaus could play it on a local table right away, without an account and without any help from us. You tap the squares on the board, the phone says whose turn it is, and an AI player in three strengths takes the empty seat. The strongest one lost none of the 3,000 games we simulated.",
      "Then the two AIs swapped roles, and Claude reviewed the game. The rules were clean, and one real mistake turned up: in a match of several rounds, the board kept old crosses and rings from the round before. The phone had it right all along. Gemini got the list and fixed all of it the same day.",
      "The other direction was worth just as much. We had asked for a list of everything unclear in our guide, and Gemini found nine points, such as how to say that a game for two can be played alone against an AI player. The guide is better for it, and a small mistake of our own on the board is gone, too.",
      "The game stays what it was meant to be, an experiment: it is not in our collection, but you can read all of it on GitHub, play it on a table of your own, or use it as a small example. And if you have an idea for a game, ask the AI of your choice. The link to give it is <a href=\"/llms.txt\">games.skylar.technology/llms.txt</a>.",
    ],
    links: [
      { href: "https://github.com/klaushofrichter/tictactoe-game", text: "The Tic-Tac-Toe repository" },
      { href: "https://github.com/klaushofrichter/tictactoe-game/blob/main/docs/guide-feedback.md", text: "Gemini's feedback on our guide" },
      { href: "/build", text: "Build a game" },
      { href: `${GS}/blob/main/docs/developers/game-development.md`, text: "The developer guide" },
    ],
    prompt: TICTACTOE_PROMPT,
  },
  {
    id: "2026-12-31-leeward-match",
    date: "2026-12-31",
    title: "Leeward: a match for four, with commentary",
    image: { src: "/site/news/leeward-match.webp", alt: "A match of Leeward on the board, half way: yellow squares show the tiles that a new lighthouse sees in four directions, and below them stands a subtitle of the commentary", width: 1280, height: 720 },
    body: [
      "What does a game of <a href=\"/games/leeward\">Leeward</a> look like from beginning to end? There is a video of a whole match now, four and a half minutes long, with two commentators like at a sports event: one tells what happens, and the other has doubts.",
      "You need not know the game. The two explain the rules as they come up: what a flag on an island pays, how far a lighthouse sees, why fishing takes patience, and what to do when you have planted all six of your flags. It is the short game, with about half the tiles.",
      "Bea likes islands, Otto likes bridges, Nora likes lighthouses, and Max likes to get in everybody's way. The lead changes hands again and again, and one tile near the end decides more than its player may have wished. We won't say for whom.",
      "<b>How it was made.</b> The four captains are the game's own AI players, each with a character you can choose in the lobby. We let them play 900 games and took one that stayed open to the end. The match is shown as it was played, every move of it; only three moments are held a little longer, so that the commentators can finish their sentence. Their voices are AI generated, made with Higgsfield, and the words were written from the game's own record of the match.",
    ],
    links: [
      { href: "https://youtu.be/YgQ2HXuFt4E", text: "Leeward: a match for four, with commentary (video)" },
      { href: "/games/leeward", text: "Leeward" },
      { href: "https://youtu.be/2whEqtad7lk", text: "How to play Leeward (video)" },
    ],
  },
  {
    id: "2026-12-30-leeward",
    date: "2026-12-30",
    title: "Leeward: a sea to chart, tile by tile",
    image: { src: "/site/leeward.webp", alt: "Leeward on the board: islands with palms and thatched huts, wooden bridges, lighthouses and shoals of fish, laid from square tiles that run into one picture, with small flags on them and mist all round", width: 1600, height: 900 },
    body: [
      "Leeward is a new game in extra-games, on every table now. It is a game of our own, made for Game Table, for two to five players, best with three or four; AI players fill empty seats, at three strengths.",
      "Before you lies a warm sea that nobody has charted. On your turn you get <b>one tile</b> and drag it to a place where its sides match: beach to beach, bridge to bridge, water to water. If you don't like it, you may swap it for the one that lies open. Then you may plant a <b>flag</b> on what you just laid.",
      "An island pays when its beach is closed all round, a bridge when it has both its ends, and a lighthouse for every tile it sees. The open water between them is a fishing ground and pays at the very end. Two islands may grow together, and then the player with more flags takes all of it. Tap any tile, and the board tells you what it is and what it is worth.",
      "<b>The map has no edge.</b> It grows wherever you take it, and the board makes room: the tiles shrink step by step, and when even that is not enough, you drag the map along with a finger. A tile changes when you lay it, which no printed tile can do: coasts, huts and bridges run on across the edges, so the tiles melt into one picture, with waves on the beaches, palms in the wind and boats at their ropes, and now and then a whale comes by. When the last tile is down, the sea fills up around your islands.",
      'Two short videos show the game: <a href="https://youtu.be/OSyjEp7d-Fo">A sea to chart</a> is the invitation, and <a href="https://youtu.be/2whEqtad7lk">How it is played</a> goes through the rules in under two minutes. The pictures and sounds are AI generated, made with Higgsfield.',
    ],
    links: [
      { href: "/games/leeward", text: "Leeward" },
      { href: "https://youtu.be/OSyjEp7d-Fo", text: "Leeward: a sea to chart (video)" },
      { href: "https://youtu.be/2whEqtad7lk", text: "How to play Leeward (video)" },
      { href: "/games/leeward/faq", text: "Leeward: questions and answers" },
    ],
  },
  {
    id: "2026-12-29-tables-update-themselves",
    date: "2026-12-29",
    title: "Renew your USB stick or installation once: from now on Game Table updates itself",
    image: { src: "/site/news/platform-update.webp", alt: "The USB stick's starting page, dark green: Game Table is starting, Updating Game Table itself, with three steps below, the network done, the games being updated, the table still to come", width: 1280, height: 720 },
    body: [
      "If you play from our USB stick, or installed Game Table on your computer, please <b>renew it once</b>. You need version <b>2026.12.28.5 or newer</b>; the board shows yours under <i>Advanced</i>, beside <i>Platform</i>. It is the last time you have to do this by hand for a while, and here is why.",
      "<b>What was missing.</b> Until now, a start with the internet brought the downloaded games up to date, such as Chess or Leeward. The platform itself (the lobby, the board, the phones' pages) and its built-in games, such as Texas Hold'em, stayed as they were on the day your stick or installer was made.",
      "<b>What is new.</b> Game Table now updates itself, too. At a start with the internet it looks for a newer version, about 22 MB, checks that it arrived whole, and starts with it; from then on it also works without the internet. If a new version should not start, the table goes back by itself to the one before.",
      "<b>Games may move.</b> A game can now move from one of our collections to another without disappearing from your table. If it is in two places for a while, the table uses the newer version.",
      "<b>The USB stick:</b> download the new image and write the stick again. This erases the stick, so you choose the Wi-Fi and your settings once more, and enter a game key again if you have one. <b>Windows, Mac and Linux:</b> stop the table and install the new package over the old one; your settings and game logs stay. <b>If you build the platform yourself</b> from GitHub, get release v2026.12.28.5 or newer and build it again; such a table is still updated by you.",
      "Some things still need a new stick or package now and then: on the stick, Linux with its browser and the Wi-Fi page, and everywhere Node.js, the program that runs the table. If a new version ever needs a newer package, the table keeps the version it has. And if you skip all this, your table goes on working as before; only the platform and its built-in games stay old.",
    ],
    links: [
      { href: "/#usb-stick", text: "Easy start: a USB stick" },
      { href: `${GS}/releases/tag/local-table`, text: "The packages for Windows, Mac and Linux, and the stick's image" },
      { href: "/docs/install/usb-stick", text: "Game Table on a USB stick (guide)" },
      { href: DECISIONS, text: "Decision D-502" },
    ],
  },
  {
    id: "2026-12-28-orbit-burn",
    date: "2026-12-28",
    title: "Orbit Burn, a space race with no manners",
    image: { src: "/site/orbit-burn.webp", alt: "Orbit Burn on the board: a race track of broken stone slabs around a dead moon, four ships between the narrows, the red wall and the refuelling station, two screens in the middle with the round and the last moves, and the players' boxes at the edges", width: 1600, height: 900 },
    body: [
      "Orbit Burn is a new game in extra-games, on every table now. It is a game of our own, made for Game Table, for two to eight pilots; AI pilots fill empty seats, at two levels.",
      "Worn-out ships race around a dead world. You hold three movement cards on your phone, from one to six. Every round <b>everybody picks one in secret</b> and pushes it off the phone. Then all are shown, and the ships fly one after another, the leader first, exactly as far as the card says. Nobody flies over another ship: in the narrows there is one lane only, which makes it a good place to be in the way.",
      "Everybody has to <b>stop once for fuel</b> before the last lap begins, and whoever leads may not fly a six. If your ship can go more than one way, the spaces light up and you drag it to one of them, on the board or on the phone. Whoever crosses the line in the same round shares the place.",
      "And everybody has <b>one modifier</b>, a trick for the race. There are nine: a Gravity Well takes a space from the leader, a Hyper Jump goes over the ship in front of you, a Sidestep over a wall. Three tracks, each in both directions, two to four laps, and one race or a series of three or five make every evening another one. Claude had the AI pilots fly many thousands of races to find out how big a push the back of the grid needs at the start.",
      'Two short videos show the game: <a href="https://youtu.be/NcUQeGGW5jk">A space race with no manners</a> tells the story in a minute, and <a href="https://youtu.be/DNGN2SpsXXc">How it flies</a> goes through the moves in two. The pictures and sounds are AI generated, made with Higgsfield.',
    ],
    links: [
      { href: "/games/orbit-burn", text: "Orbit Burn" },
      { href: "https://youtu.be/NcUQeGGW5jk", text: "Orbit Burn: a space race with no manners (video)" },
      { href: "https://youtu.be/DNGN2SpsXXc", text: "Orbit Burn: how it flies (video)" },
      { href: `${EXTRA}/tree/main/games/orbit-burn`, text: "The game's folder in extra-games" },
    ],
  },
  {
    id: "2026-12-25-lights-on-ai-study",
    date: "2026-12-25",
    title: "Lights On: does a better AI player win?",
    image: { src: "/site/news/lights-on-ai-study.webp", alt: "The top of the study's picture, Lights On: does a better AI player win? Three findings in boxes: Normal and Hard are fair at every table, the better team wins, Hard pays as a team; below, the first rows of the table of how often the crew wins", width: 1200, height: 675 },
    body: [
      "Lights On seats three to eight, and its AI players come at three levels: Easy, Normal and the new Hard. Is a round fair at every table, and does a better player really win? To find out, Claude let the AI players play 240,000 rounds among themselves, by the game's real rules, each of them seeing only what a player sees.",
      "<b>Hard is new,</b> and it began with a question. Klaus watched the AI players cut lines and asked whether they consider that a cut near the power plant darkens several places at once. Normal did already, but there was more to find. A stargazer at Hard keeps the cable cutter until a cut really puts a place in the dark, cuts where the gap is hardest to mend, and blows the fuse of whoever helps the city most. A crew member at Hard sees which dead line can be brought back, aims for the places that take the fewest lines, and remembers who blew whose fuse.",
      "<b>Normal and Hard are fair at every table.</b> When everybody plays at one of these levels, the crew wins between 45 and 55 of 100 rounds, with three players as with eight. Easy players among themselves are even with five, seven or eight players. With three, four or six the crew needs more lights, and at Easy it wins only 20 to 26 of 100 rounds.",
      "<b>The better team wins.</b> A Hard crew wins 53 to 62 of 100 rounds against Normal stargazers, and Hard stargazers let a Normal crew win only 36 to 43. But Hard pays as a team: with all three levels mixed at one table, a Hard player makes hardly more points than a Normal one, and both make far more than an Easy one.",
      "<b>Is it worth hiding?</b> Stargazers who behaved well for the first part of the night lost more by it than they gained. Only where there are three of them, at seven and eight players, do they begin in disguise. AI players judge each other by their moves alone, though; people talk, promise and accuse, so against them a good story may well pay. The whole picture is on the game's page under <i>AI players compared</i>, and the write-up, with every number and how to run it again, is in extra-games.",
    ],
    links: [
      { href: "/games/lights-on", text: "Lights On" },
      { href: "/site/games/lights-on/ai-study.webp", text: "The whole picture" },
      { href: `${EXTRA}/blob/main/docs/lights-on-ai.md`, text: "The study's write-up in extra-games" },
    ],
  },
  {
    id: "2026-12-24-lights-on",
    date: "2026-12-24",
    title: "Lights On, a new game of cables, lies and stars",
    image: { src: "/site/lights-on.webp", alt: "Lights On on the board: a painted night city with glowing power lines from the plant in the middle to Museum, Station and Theatre, seven of eight lights on, the real stars over the dark squares, the last moves on the left, and the meter from night to dawn on the right", width: 1600, height: 900 },
    body: [
      "Lights On is a new game in extra-games, on every table now. It is a game of our own, made for Game Table, for three to eight players; AI players fill empty seats, at three levels. A round takes about 15 to 25 minutes, and a game has one to seven rounds.",
      "A storm has taken every light in the city. The <b>crew</b> lays power lines, square by square, from the plant to the districts, and wins when enough lights are on before dawn. But some of you are secretly <b>stargazers</b>, who can see the stars at last and would like to keep it that way. Everybody knows how many there are, and nobody knows who. Talk, promise, accuse: nobody has to tell the truth.",
      "Your phone keeps your role, your favourite district and your five cards; the city lies on the board. Fling a card from the phone onto the board, drag it to a square, turn it and lay it, or do the same on the phone's own small map. There are dead ends, cable cutters, blown fuses and new ones, and a telescope that shows you, and only you, whether a corner district is the faulty one. The power is real: cut a line, and everything behind it goes dark.",
      "The stars over the dark squares are the real ones, for your place and time, computed on the table without the internet. <b>Starview</b> darkens the whole city and brings out the constellations, the Moon and the planets, and a tap on a star tells you its name.",
      'Two short videos show the game: <a href="https://youtu.be/6BEIutSw_3U">Crew or stargazer?</a> tells the story in a minute and a half, and <a href="https://youtu.be/ZB4vYdwE3lo">How it works</a> goes through the moves in two minutes. The pictures and sounds are AI generated, made with Higgsfield.',
    ],
    links: [
      { href: "/games/lights-on", text: "Lights On" },
      { href: "https://youtu.be/6BEIutSw_3U", text: "Lights On: crew or stargazer? (video)" },
      { href: "https://youtu.be/ZB4vYdwE3lo", text: "Lights On: how it works (video)" },
      { href: `${EXTRA}/tree/main/games/lights-on`, text: "The game's folder in extra-games" },
    ],
  },
  {
    id: "2026-12-23-picture-screensaver",
    date: "2026-12-23",
    title: "A screensaver with the desktop pictures",
    image: { src: "/site/news/picture-screensaver.webp", alt: "The board's new screensaver showing the Mahjong desktop picture, Mount Fuji above a lake with fishing boats, cranes and a row of banners with the wind and dragon tiles, and in the upper left the time, the date and the QR code to join", width: 1280, height: 720 },
    body: [
      "It started with the table PC's desktop. We made thirteen desktop backgrounds for it, pictures of the game table and of many of our games: a castle above the clouds for FreeCell, roulette in a smoky 1940s club, chess seen from the board itself, Mahjong in the manner of a Hokusai woodblock print, a line worker above the dark city of Lights On, and more. They are on the website, ready to download.",
      "The pictures were too nice to see only when the board is closed, so the board's screensaver can now show them too. Under <i>Settings › Display</i>, <i>The screensaver shows</i> has a new choice, <b>Pictures</b>, next to the dark clock it always had. When the table has been idle for an hour, a picture fades in; every 30 minutes another one fades in over it, slowly, over five seconds, never the one just shown.",
      "The time, the date and the QR code to join sit small in the upper left, in white with a dark outline, so they read on bright and dark pictures alike, and they drift slowly so nothing burns into the screen. A tap, or a phone joining, wakes the board as before.",
      "The pictures come with the table, under 2 MB in all, so they show on a table without the internet too. They are what a board shows unless someone chose the clock; each screen keeps its own choice.",
    ],
    links: [
      { href: "/desktop-images", text: "Desktop pictures" },
      { href: `${GS}/blob/main/docs/install/wallpapers/README.md`, text: "The pictures on GitHub" },
      { href: DECISIONS, text: "Decision D-435" },
    ],
  },
  {
    id: "2026-12-22-mahjong",
    date: "2026-12-22",
    title: "Mahjong: two games with one set of tiles",
    image: { src: "/site/news/mahjong.webp", alt: "Mahjong on the board, two ways: left, the solitaire's Turtle layout of tiles on jade felt in a carved frame; right, the four-player table on a night-blue background: the wall of tiles round the compass in the middle, and a claimed pung of green dragons beside a seat plate", width: 1200, height: 675 },
    body: [
      "Mahjong is a new game in extra-games, featured in the lobby. It is two games with one set of 144 tiles, and the number of players chooses which: start it alone and you play Mahjong solitaire; start it with four and you play the classic Hong Kong game.",
      "<b>Alone</b>, the tiles lie on the board in layers. Tap two free tiles that match and they go; clear the board to win. There are six layouts, from the classic Turtle to the short Little pagoda, and every deal can be cleared. Your phone has Hint, Undo and Reset, says at once when a pair you took leaves no way through, and has Peek: drag a top tile aside to see the one beneath. It counts, and there is an award for it.",
      "<b>With four players</b>, your tiles are on your phone and the table is on the board: the wall, the discards in front of each seat and the sets laid down. Every hand starts with the deal on the board, four tiles at a time, while your phone fills. After every discard there is a fair window to claim it, with Claim and Decline on your phone; at the table you can also pull the tile into your box on the board, or pull the end of the wall to draw. AI players take any empty seat, at three levels, Hard by default.",
      "Choose among four tile designs and five painted backgrounds. The solitaire can play quiet music: Forest, Water, Zither or Bells, made live in the board's browser, so it never repeats. It is off at first; your phone turns it up. The paintings are AI generated, made with Higgsfield.",
      'The game\'s page has the rules for players, the screenshots of both games and two short videos: <a href="https://youtu.be/IyGeMJ0ZEXk">Mahjong solitaire on the Game Table</a> and <a href="https://youtu.be/vhQdmEQTrg8">Mahjong for four on the Game Table</a>.',
    ],
    links: [
      { href: "/games/mahjong", text: "Mahjong" },
      { href: "https://youtu.be/IyGeMJ0ZEXk", text: "Mahjong solitaire on the Game Table (video)" },
      { href: "https://youtu.be/vhQdmEQTrg8", text: "Mahjong for four on the Game Table (video)" },
      { href: `${EXTRA}/tree/main/games/mahjong`, text: "The game's folder in extra-games" },
    ],
  },
  {
    id: "2026-12-21-nebula-express-ai-study",
    date: "2026-12-21",
    title: "Nebula Express: which AI player wins?",
    image: { src: "/site/news/nebula-ai-study.webp", alt: "The top of the study's picture, Nebula Express: which AI player wins? Four findings in boxes, and a table of the five AI characters' win rates at each level on each of the seven maps and table sizes, coloured from below 80 % to 120 % and up of an even share", width: 1200, height: 675 },
    body: [
      "How good are Nebula Express's AI players, and does it matter which character you pick? To find out, Claude let the AI players play 154,120 games against each other overnight, on all seven star maps, with two to eight companies. The games ran through the game's real rules, every AI player saw only what a player sees on their phone, and every character sat in every seat equally often.",
      "<b>The level decides.</b> With half the table at a higher level, the higher level wins clearly more often on every map: Normal against Easy in 79 to 97 games of 100, Hard against Easy in 89 to 98, and Hard against Normal in 60 to 68. On the Trefoil Galaxy a single Hard player against two Normal ones still wins about every second game.",
      "<b>The character is a style, not a handicap.</b> At the same level every character wins between 84 % and 122 % of an even share, on every map and table size. At Easy the five are even. At Normal the Shuttle, with its many short trips, does best: it wins about an eighth more often than an even share, and comes out on top for 14 of the 15 combinations of map and number of players. At Hard the Shuttle and the Tycoon lead, the Shuttle with two or three players, the Tycoon with four or eight, and the Tour guide trails a little. Switch off the space events and the Toll baron gains; switch off the ship modules and the characters mostly come closer together.",
      "<b>Seats.</b> The study also checked whether every home on a map is as good as the others. On the Trefoil Galaxy, made for three players, the three homes win equally often at every level, which is why <i>Suited to the players</i> picks it for three. On Pocket Cluster with three or four players, Donut Ring with four or six and Pinwheel Spiral with six or eight some homes win clearly more often than others, and on Star Wheel the homes are less even with eight players than with six. Going first is worth about an even share.",
      'The whole picture, with every number, is on the game\'s page under <i>AI players compared</i>, and the study\'s full write-up, with how it was done, is in extra-games.',
    ],
    links: [
      { href: "/games/nebula-express", text: "Nebula Express" },
      { href: "/site/games/nebula-express/ai-study.webp", text: "The whole picture" },
      { href: `${EXTRA}/blob/main/docs/nebula-express-ai.md`, text: "The study's write-up in extra-games" },
    ],
  },
  {
    id: "2026-12-18-nebula-express",
    date: "2026-12-18",
    title: "Nebula Express, a new game for two to eight",
    image: { src: "/site/nebula-express.webp", alt: "Nebula Express on the board: companies' coloured space lanes between stars in pastel clouds, a turning galaxy in the middle, the round's events and log on the left, the Spaceport's passengers on the right, and the players' boxes round the edges", width: 1600, height: 900 },
    body: [
      "Nebula Express is a new game in extra-games, on every table now. It is a game of our own, made for Game Table, for two to eight players: run a little passenger line in a cheerful galaxy, fly cosmic aliens where they want to go, and earn the most Smiles.",
      "Every round, everyone picks one order on their phone in secret (Build space lanes, Fly passengers, Recruit new ones or Refit the ship), and the board plays the round out. Your lanes earn tolls when others fly them, and 45 alien passengers each bring a wish worth extra Smiles. A space event every round, announced a round ahead, changes the plan.",
      "It is a game to make your own: three star maps, games of 10 to 32 rounds, a time per round from 7 seconds to none, space events and ship modules on or off, and a toll of 1 or 2 credits per lane. AI players come with five characters (Tycoon, Tour guide, Toll baron, Explorer and Shuttle) at three levels.",
      "The art is all its own: the galaxy, the stars, the liner and every one of the 45 passengers were made for this game, with AI generated art made with Higgsfield. And there is more to watch than in our other games: liners fly their routes, lanes are drawn in beams of colour, toll coins hop to the lanes' owners, galaxies turn slowly in the middle of the maps, and a light show picks who goes first.",
      'The game\'s page has the rules for players, the screenshots and two videos. The explainer, <a href="https://youtu.be/tRYmU8O3peA">How to play Nebula Express</a>, explains the game in three minutes.',
    ],
    links: [
      { href: "/games/nebula-express", text: "Nebula Express" },
      { href: "https://youtu.be/tRYmU8O3peA", text: "How to play Nebula Express (video)" },
      { href: `${EXTRA}/tree/main/games/nebula-express`, text: "The game's folder in extra-games" },
    ],
  },
  {
    id: "2026-12-17-usb-stick",
    date: "2026-12-17",
    title: "Game Table from a USB stick: no installation",
    image: { src: "/site/news/usb-stick-board.webp", alt: "The board started from the USB stick in a virtual PC: its window A local table says that only people here can join, by the QR code on this network, and lists the games that came from GitHub: extra-games with Backgammon, Chess, Copper Pipes and more, FM-1 Synth and GE150 Pro", width: 1280, height: 800 },
    body: [
      "Game Table now comes on a USB stick. Write it to a stick, start an ordinary PC or laptop from it, and the board fills the screen, ready to play, with nothing to install and nothing to set up. It is for trying Game Table on any PC, for a party at a friend's, or for a spare laptop that becomes a table for the evening.",
      "You choose the stick once in the PC's boot menu at power-on (on an HP laptop: Esc, then F9), and Secure Boot can stay on. Klaus tried it on a Samsung Galaxy laptop: with a slow stick, the board showed <i>Pick a game</i> about two minutes after power-on, the phones joined by the QR code on the board, as at any table, and a private game was played from the stick; after a restart the Wi-Fi and the game key were still there.",
      "Everything is on the stick: Node.js, the browser, the table, the platform's games, the games of extra-games, FM-1 Synth and GE150 Pro. So it plays without the internet, and with the internet it brings these games up to date from GitHub at every start. A network cable works at once; a Wi-Fi network is chosen once on the board under <i>Advanced › This computer</i>, a small page of the stick that also sets the keyboard's layout, the sound and the screen's brightness, and powers the PC off. The stick remembers the Wi-Fi, its settings and the table's data in a storage area it adds to itself at the first start.",
      "The PC stays as it was. The stick never uses the PC's own disks or settings: no swap, no hibernation, no mounting of its disks, no change to the boot order or the firmware's variables, and the hardware clock is never written: the stick takes the time from the internet without touching the PC's own clock. Every build of the stick is checked by starting it in a virtual PC whose internal disk must be the same, byte for byte, afterwards. When you are done, <i>Quit the table</i> powers the PC off; take the stick out, and the PC starts as before.",
      "Private games come with a game key: enter it once under <i>Advanced › This computer</i>, even from a phone, and the stick keeps the games and the key. Not on the stick yet: join from anywhere, so it is a table for the players in the room. The download, its checksum and the three steps are in <a href=\"/#usb-stick\">Easy start: a USB stick</a> on the website, and the guide on GitHub has every detail.",
    ],
    links: [
      { href: "/#usb-stick", text: "Easy start: a USB stick" },
      { href: `${GS}/blob/main/docs/install/usb-stick.md`, text: "Game Table on a USB stick (guide)" },
      { href: DECISIONS, text: "Decisions D-414 to D-419" },
    ],
  },
  {
    id: "2026-12-16-join-from-anywhere",
    date: "2026-12-16",
    title: "Join a table from anywhere with the board's QR code",
    image: { src: "/site/news/join-anywhere.webp", alt: "The board's lobby on a table connected to the game service: one QR code under Scan to join, the words Scan to join from anywhere, and below it the table's own address with its 4-digit code", width: 1184, height: 666 },
    body: [
      "Phones can now join a table's game without being on the table's Wi-Fi. The board's one QR code works from mobile data or from another house, and the player sits at the table like everyone else, with their phone only. On the table's Wi-Fi the same QR code works too, and the board still shows the table's own address and its 4-digit code under it.",
      "This needs a game service, such as games.skylar.technology, that the table is connected to. A phone on mobile data often can't reach the table directly, so its connection then goes through a relay: Cloudflare's TURN service, which the table and the phone get through the game service. The console counts how much the relay is used, so its cost stays in view. Klaus tried it from mobile data: the phone connected in about 10 seconds, and the game played well.",
      "Local games still work without the game service. A table started without <i>--service</i> is a local table: phones join on its Wi-Fi, and the board says <i>Local network only: phones join on this Wi-Fi.</i> beside the QR code. The same goes when the internet is down: start the table as a local one and play on.",
    ],
    links: [
      { href: `${GS}/blob/main/docs/install/linux.md#remote-players-the-game-table-service`, text: "Remote players: the Game Table service (Linux guide)" },
      { href: `${GS}/blob/main/docs/runbooks/remote-play-relays.md`, text: "Relays for remote play" },
      { href: "/faq#faq-phones", text: "Joining with a phone" },
      { href: DECISIONS, text: "Decisions D-405 and D-407" },
    ],
  },
  {
    id: "2026-12-15-quiet-intents",
    date: "2026-12-15",
    title: "Quiet intents: phones talk to the game without a move, first in Copper Pipes",
    image: { src: "/site/copper-pipes-phone.webp", alt: "Copper Pipes on a player's phone: the picked fitting highlighted on the tray, the dashed route its steam would take on the map, and the Place button below", width: 500, height: 1082 },
    body: [
      "Game developers have a new way for the phone to talk to the game: <b>quiet intents</b>. A quiet intent tells the game what the player is doing without making a move.",
      "That helps wherever the game should know something that is not a move. It can be the player's selection, which the game keeps and uses later. It can be a tap on the phone that lights something on the board or plays a sound there. Or it can be anything else the game wants to know about without it counting as a move in the statistics, the turn order or the pacing of the game.",
      "Copper Pipes is the first game to use it, to exchange information between the phone and the game. Whenever you pick a fitting on your phone or turn it, the phone tells the game. When your time per turn runs out, the table places the fitting you picked, turned the way you left it, instead of one an AI player would have chosen.",
      "A game opts in with one line in its manifest, <i>\"quietIntents\": [\"select\"]</i>, which names the intents that are not moves. The rules get them like any other intent, and they are logged and replayed exactly, but they are never counted as moves. The developer guide on GitHub explains it in the section <a href=\"https://github.com/klaushofrichter/games-service/blob/main/docs/developers/game-development.md#talking-to-the-game-without-a-move\">Talking to the game without a move</a>, with a sketch from Copper Pipes.",
      "A language model that writes a game finds it there too: the website's <a href=\"https://games.skylar.technology/llms.txt\">llms.txt</a> points to that section, and <a href=\"https://games.skylar.technology/llms-full.txt\">llms-full.txt</a> carries the whole developer guide in one file.",
    ],
    links: [
      { href: `${GS}/blob/main/docs/developers/game-development.md#talking-to-the-game-without-a-move`, text: "Talking to the game without a move (developer guide)" },
      { href: `${EXTRA}/tree/main/games/copper-pipes`, text: "Copper Pipes' folder in extra-games" },
      { href: "/games/copper-pipes", text: "Copper Pipes" },
      { href: DECISIONS, text: "Decision D-403" },
    ],
  },
  {
    id: "2026-12-12-copper-pipes",
    date: "2026-12-12",
    title: "Copper Pipes, a new game for one to eight",
    image: { src: "/site/copper-pipes.webp", alt: "Copper Pipes on the board: six players' coloured steam fronts running through brass fittings on a hex board, one sealed in the Boiler in the middle, and a brass pressure gauge beside the plate of the player on turn", width: 1600, height: 900 },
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
    title: "New AI players start the way you choose, and Last Card gets levels",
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
    image: { src: "/site/news/desktop-images.webp", alt: "All ten desktop images side by side: the game table in warm wood, in steel and chrome, as a steampunk table with dominoes, on a pub stage with the GE150 Pro, among the Skat court, on a castle terrace with FreeCell, in a 1940s roulette club, backgammon and chess seen from the board, and a Copper Pipes machine room", width: 1968, height: 456 },
    body: [
      "The computer under our table has desktop backgrounds of its own: ten pictures of the game table, each in another world. There is the table in warm wood, in steel and chrome with a holographic board, and as a brass steampunk table with Mexican Train's dominoes and their little locomotive. The GE150 Pro waits on a smoky pub stage, the Kings, Queens and Jacks of Skat stand around a card table, and FreeCell is laid out on a castle terrace above the clouds.",
      "Roulette plays in a black-and-white club of the 1940s, and backgammon and chess are seen from the board itself, between towering checkers and pieces. The tenth, added on 13 December, is a machine room of copper pipes, valves and gauges for Copper Pipes.",
      "They are made for the Linux desktop of a table PC: Full HD, with the left part and the right edge kept dark so the desktop's icons stay readable. They are not shown during a game, when the board covers the whole screen.",
      "On Klaus's table PC a small script picks one at random: a user timer runs it every night between midnight and 1 AM, and a <i>New Background</i> icon on the desktop runs it on demand. The script finds the pictures anew each time, so adding a file is enough. The page <a href=\"/desktop-images\">Game Table desktop images</a> says how to build the same, and shows every picture in a carousel, full screen if you like, with a full-size link to each.",
      "The pictures are AI generated, made with an image model on Higgsfield and cropped to Full HD. They contain AI slop, such as oddly attached limbs in the Skat court picture and odd sizes in the chess picture.",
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
    roundup: true,
    body: [
      "Not every new feature needs an entry of its own. These are the smaller ones from the last three weeks that players and builders may notice.",
      "<b>Phones rest with the board</b> (24 November): when the board's screensaver starts, the phones at the table show a screensaver too, with a clock and a note that the board rests. A touch shows the phone again for a minute; when the board wakes, the phones do too.",
      "<b>Pictures in the rules</b> (2 December): a picture in a game's rules for players shows large when tapped. A game's settings can also offer a choice as pictures, in a window of its own.",
      "<b>The lobby's pages of games</b> (3 December) move with the finger during a swipe, so the next page's games show while you swipe, not only at the end.",
      "<b>FreeCell</b> (3 and 7 December): cards that go home by themselves move one after the other, each with its sound, so you can follow them, and at the end of a game too, twice as fast.",
      "<b>GE150 Pro on every local table</b> (1 December): it joins the public games of the packages for Windows, macOS and Linux, fetched without a GitHub sign-in.",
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
    image: { src: "/site/table-photo-05.webp", alt: "The Game Table from its end: a wooden table with a touchscreen set flat into its top, a phone beside it and a power outlet in the side", width: 1280, height: 929 },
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
      "The design is chosen on the phone, which shows a king, a queen, an ace and a seven of each. A tap changes the board at once, also during a game, and the table keeps the choice for the next one.",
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

/** The hour at which a day's entries appear, US Central time (D-454). */
const NEWS_HOUR = 9;
const centralDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const centralHour = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" });
/** The day it is for the news (D-454): YYYY-MM-DD in US Central time, the day before until NEWS_HOUR in the morning. */
export const newsDay = (now = new Date()): string =>
  centralDay.format(Number(centralHour.format(now)) < NEWS_HOUR ? new Date(now.getTime() - (NEWS_HOUR + 1) * 3_600_000) : now);

/** The entries on the page and in the feed: not drafts, their time come (D-454), newest first (the list's order within a day). */
export function publishedNews(all: NewsEntry[] = NEWS, today = newsDay()): NewsEntry[] {
  return all.filter((e) => !e.draft && e.date <= today).map((e, i) => [e, i] as const).sort((a, b) => b[0].date.localeCompare(a[0].date) || a[1] - b[1]).map(([e]) => e);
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
  const day = new Date(Date.UTC(y!, m! - 1, d!, 18)); // (noon there is 17:00 or 18:00 UTC: the same side of a clock change)
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "longOffset" }).formatToParts(day).find((p) => p.type === "timeZoneName")!.value.replace(/GMT|:/g, "");
  return `${DAYS[day.getUTCDay()]}, ${String(d).padStart(2, "0")} ${MONTHS[m! - 1]!.slice(0, 3)} ${y} 12:00:00 ${zone}`;
}
const linkAttrs = (href: string) => (href.startsWith("/") ? "" : ' target="_blank" rel="noopener noreferrer"');
/** The body's links that leave the website open apart, as elsewhere on the site. */
const pageBody = (html: string) => html.replace(/<a href="(https?:[^"]+)">/g, (_, href: string) => `<a href="${href}"${linkAttrs(href)}>`);

/**
 * One entry as a page shows it, with its permalink beside the date (D-496; the page's script adds a button that copies it). The first
 * picture loads with the page, the others when they come near. On its own page (`alone`) the title is the page's heading.
 */
function entryHtml(e: NewsEntry, first: boolean, note = "", alone = false): string {
  const author = e.author ?? NEWS_AUTHOR;
  const img = e.image
    ? `\n      <figure class="nw-pic"><img src="${esc(e.image.src)}" alt="${esc(e.image.alt)}" width="${e.image.width}" height="${e.image.height}"${first ? "" : ' loading="lazy"'}></figure>`
    : "";
  const more = e.links.map((l) => `<a href="${esc(l.href)}"${linkAttrs(l.href)}>${esc(l.text)}</a>`).join("");
  const h = alone ? "h2" : "h3", title = esc(e.title);
  // (the preview's titles stay on the page: the permalink works from the entry's day on)
  const heading = alone ? title : `<a href="${note ? `#${esc(e.id)}` : newsHref(e)}">${title}</a>`;
  const permalink = `<a class="nw-perma" href="${newsHref(e)}">Permalink</a>`;
  return `<article class="nw-entry rv" id="${esc(e.id)}" aria-labelledby="${esc(e.id)}-title">
      <p class="nw-meta"><time datetime="${e.date}">${newsDate(e.date)}</time> · <span class="nw-author">by ${esc(author)}</span>${note && ` · <b class="nw-wait">${esc(note)}</b>`} · ${permalink}</p>
      <${h} id="${esc(e.id)}-title">${heading}</${h}>${img}
      ${e.body.map((p) => `<p>${pageBody(p)}</p>`).join("\n      ")}
${e.prompt ? `      ${alone || note ? promptHtml(e.prompt) : `<p><a href="${newsHref(e)}#prompt">The prompt, word for word</a></p>`}\n` : ""}      <p class="nw-more"><span>More:</span>${more}</p>
    </article>`;
}
/**
 * The latest entries, on "/news" and in the feed, and the older ones, on the archive (D-398): the page shows the
 * NEWS_PAGE_SIZE latest; older entries move to ARCHIVE_PATH, newest first.
 */
export function newsPages(all: NewsEntry[] = NEWS): { latest: NewsEntry[]; archived: NewsEntry[] } {
  const published = publishedNews(all);
  return { latest: published.slice(0, NEWS_PAGE_SIZE), archived: published.slice(NEWS_PAGE_SIZE) };
}
/** An entry's permalink (D-496): a page of its own, the same while it is on News and once it is in the archive. */
export const newsHref = (e: NewsEntry): string => `/news/${e.id}`;
/** The published entry of a permalink; none for an unknown, removed or scheduled one. */
export const newsEntry = (id: string, all: NewsEntry[] = NEWS): NewsEntry | undefined => publishedNews(all).find((e) => e.id === id);
const PAGE_TEXT = {
  news: { eyebrow: "News", heading: "What's new on Game Table", lede: "New features of Game Table: new games, new pages of this website and new things on the platform, newest first. Each entry links to more." },
  archive: { eyebrow: "News archive", heading: "Older news", lede: `The entries that left the News page, newest first. The ${NEWS_PAGE_SIZE} latest are on <a href="/news">News</a>.` },
};
/**
 * A news page's places: {{entries}}; {{feed}}, the feed's address; {{eyebrow}}, {{heading}} and {{lede}}; {{older}}, on
 * "/news" the link to the archive with every archived entry under its own id (so an old permalink "/news#<id>" lands on
 * the link to where it is now; the page's script follows it), nothing while the archive is empty. The archive is the
 * same page file (news.html) with its own title and words; empty, it says so.
 */
export function fillNews(html: string, all: NewsEntry[] = NEWS, archive = false): string {
  const { latest, archived } = newsPages(all);
  const shown = archive ? archived : latest;
  const entries = shown.length
    ? shown.map((e, i) => entryHtml(e, i === 0)).join("\n    ")
    : `<p class="nw-empty" id="nw-empty">Nothing here yet: every entry is on the <a href="/news">News</a> page.</p>`;
  const older = archive || !archived.length
    ? ""
    : `<div class="nw-older" id="nw-older">
      <h3>Older news</h3>
      <ul>
        ${archived.map((e) => `<li class="nw-moved" id="${esc(e.id)}"><time datetime="${e.date}">${newsDate(e.date)}</time> <a href="${newsHref(e)}">${esc(e.title)}</a></li>`).join("\n        ")}
      </ul>
      <p><a class="btn" href="${ARCHIVE_PATH}">All older news →</a></p>
    </div>`;
  const text: Record<string, string> = { ...PAGE_TEXT[archive ? "archive" : "news"], entries, older, feed: FEED_PATH };
  let out = html.replace(/\{\{(entries|feed|eyebrow|heading|lede|older)\}\}/g, (_, name: string) => text[name]!);
  if (archive) {
    out = out
      .replace("<title>News · Game Table</title>", "<title>Older news · Game Table</title>")
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="The older entries of Game Table's news, newest first: new games, new pages of the website and new features of the platform.">`);
  }
  return out;
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"' };
/** An entry's beginning as plain text, for the description of its page (which escapes it). */
function summary(e: NewsEntry): string {
  const text = e.body[0]!.split(/<[^<>]*>/).join("").replace(/&(nbsp|amp|lt|gt|quot);/g, (_, name: string) => ENTITIES[name]!).replace(/\s+/g, " ").trim();
  return text.length <= 200 ? text : `${text.slice(0, 200).replace(/\s+\S*$/, "")} …`;
}
/** News.html with only `main` in it, and its own title and head lines. */
const newsPage = (html: string, title: string, head: string, main: string) =>
  html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)} · Game Table</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => head)
    .replace(/(<section class="nw" id="news">\s*<div class="wrap">)[\s\S]*?(<\/div>\s*<\/section>\s*<\/main>)/, (_, open: string, close: string) => `${open}\n    ${main}\n  ${close}`);
/** A few entries as lines with their permalinks. */
const newsLines = (heading: string, entries: NewsEntry[]) => `<div class="nw-older">
      <h3>${heading}</h3>
      <ul>
        ${entries.map((e) => `<li><time datetime="${e.date}">${newsDate(e.date)}</time> <a href="${newsHref(e)}">${esc(e.title)}</a></li>`).join("\n        ")}
      </ul>
      <p><a class="btn" href="/news">All news →</a></p>
    </div>`;
/**
 * An entry's own page (D-496): the entry, the newer and the older one beside it, and in the head what a shared link
 * shows (title, beginning, picture). `{{base}}` is the website's own address, put in by the route.
 */
export function fillArticle(html: string, e: NewsEntry, all: NewsEntry[] = NEWS): string {
  const published = publishedNews(all), at = published.findIndex((x) => x.id === e.id);
  const beside = [published[at - 1], published[at + 1]].filter((x) => x !== undefined);
  const og = (name: string, value: string) => `<meta property="og:${name}" content="${value}">`;
  const text = esc(summary(e)), url = `{{base}}${newsHref(e)}`;
  const head = [
    `<meta name="description" content="${text}">`,
    `<link rel="canonical" href="${url}">`,
    og("type", "article"), og("site_name", "Game Table"), og("title", esc(e.title)), og("description", text), og("url", url),
    ...(e.image ? [og("image", `{{base}}${esc(e.image.src)}`), og("image:width", String(e.image.width)), og("image:height", String(e.image.height)), og("image:alt", esc(e.image.alt)), `<meta name="twitter:card" content="summary_large_image">`] : []),
  ].join("\n");
  return newsPage(html, e.title, head, `<p class="nw-back"><a href="/news">← News</a></p>
    <div class="nw-list">
    ${entryHtml(e, true, "", true)}
    </div>
    ${beside.length ? newsLines("Before and after", beside) : ""}`);
}
/** The answer to a permalink that leads nowhere (D-496): in words, with the latest entries. It never says that one is scheduled. */
export function fillArticleGone(html: string, all: NewsEntry[] = NEWS): string {
  const latest = publishedNews(all).slice(0, 5);
  return newsPage(html, "Article not found", `<meta name="description" content="This article is not available.">\n<meta name="robots" content="noindex">`, `<div class="section-head" id="nw-gone">
      <p class="eyebrow rv">News</p>
      <h2 class="rv">This article is not available</h2>
      <p class="lede rv">It has expired or was removed, or the link is not complete. Every article that is still here is on <a href="/news">News</a> or in the <a href="${ARCHIVE_PATH}">archive</a>.</p>
    </div>
    ${latest.length ? newsLines("The latest articles", latest) : ""}`);
}

/**
 * The preview of what is not out yet (D-454): the scheduled entries, the newest first as on the News page itself (Klaus), then the drafts, each as
 * the page will show it, with its time. Only on its secret address, which the console links to.
 */
export function fillNewsPreview(html: string, all: NewsEntry[] = NEWS, today = newsDay()): string {
  const waiting = all.filter((e) => !e.draft && e.date > today).sort((a, b) => b.date.localeCompare(a.date)), drafts = all.filter((e) => e.draft);
  const entries = [...waiting, ...drafts].map((e, i) => entryHtml(e, i === 0, e.draft ? "Draft: not scheduled" : `Appears ${newsDate(e.date)}, ${NEWS_HOUR}:00 AM US Central`)).join("\n    ");
  // What waits at a glance, before the entries themselves, which are long.
  const list = [...waiting, ...drafts].map((e) => `<li><time datetime="${e.date}">${e.draft ? "Draft" : newsDate(e.date)}</time> <a href="#${esc(e.id)}">${esc(e.title)}</a></li>`).join("\n        ");
  const toc = list && `<div class="nw-older" id="nw-waiting">
      <h3>${waiting.length} scheduled${drafts.length ? `, ${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}` : ""}</h3>
      <ul>
        ${list}
      </ul>
    </div>
    `;
  const text: Record<string, string> = {
    eyebrow: "Preview", heading: "News that is not out yet", feed: FEED_PATH, older: "",
    lede: `Scheduled entries appear on <a href="/news">News</a> and in the feed by themselves. Whoever has this page's address can read them: pass it on with care.`,
    entries: entries ? toc + entries : `<p class="nw-empty" id="nw-empty">Nothing is waiting: every entry is on the <a href="/news">News</a> page.</p>`,
  };
  return html.replace(/\{\{(entries|feed|eyebrow|heading|lede|older)\}\}/g, (_, name: string) => text[name]!).replace("<title>News · Game Table</title>", "<title>News preview · Game Table</title>");
}

/** Links within the website made absolute, for the feed. */
const absolute = (html: string, base: string) => html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`);
const cdata = (s: string) => `<![CDATA[${s.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
/**
 * The RSS 2.0 feed of the NEWS_PAGE_SIZE latest entries (D-398), newest first, with absolute links from `publicUrl` (the service's own
 * address). Each item's link is the entry's permalink; its guid is the older "/news#<id>", which works too and
 * stays, so that no reader shows an entry twice (D-496). Its description is the entry as HTML, with its picture.
 */
export function newsFeed(publicUrl: string, all: NewsEntry[] = NEWS): string {
  const base = publicUrl.replace(/\/+$/, "");
  const entries = newsPages(all).latest;
  const items = entries.map((e) => {
    const link = `${base}${newsHref(e)}`;
    const img = e.image ? `<p><img src="${e.image.src}" alt="${esc(e.image.alt)}" width="${e.image.width}" height="${e.image.height}"></p>` : "";
    const html = `${img}${e.body.map((p) => `<p>${p}</p>`).join("")}${e.prompt ? `<p>The prompt, word for word: ${e.prompt.about}</p><pre>${esc(e.prompt.text)}</pre>` : ""}<p>More: ${e.links.map((l) => `<a href="${esc(l.href)}">${esc(l.text)}</a>`).join(" · ")}</p><p><i>Written by ${esc(e.author ?? NEWS_AUTHOR)}.</i></p>`;
    return `    <item>
      <title>${esc(e.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(`${base}/news#${e.id}`)}</guid>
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
