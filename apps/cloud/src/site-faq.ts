// A game's questions and answers on the website (D-430): /games/<id>/faq, one template (public/site-pages/game-faq.html)
// for any game whose entry in GAME_PAGES has a `faq`. The words are the game author's; site-games.ts puts them on the
// page in the look of the general questions and answers (/faq).

/** A small picture beside an answer: a file under /site/games/<id>/faq/, with its width, height and alternative text. */
export interface FaqPicture {
  src: string;
  width: number;
  height: number;
  alt: string;
  /** A phone's screen gets a phone's rounded frame; a part of the board a plain one. */
  kind: "phone" | "board";
}
export interface FaqItem {
  /** The question's anchor on the page (#<id>), so that it can be linked. */
  id: string;
  /** The question, as text. */
  q: string;
  /** The answer, as HTML: paragraphs of text with <b> for the names on buttons and screens. */
  a: string;
  picture?: FaqPicture;
}
export interface FaqGroup {
  /** The group's anchor, which the page's pills at the top lead to. */
  id: string;
  title: string;
  items: FaqItem[];
}
export interface GameFaq {
  /** The opening words under the headline. */
  lede: string;
  groups: FaqGroup[];
}

const NX = "/site/games/nebula-express/faq/";

/** Nebula Express's questions and answers (D-430): Klaus's words, two groups, fifteen questions. */
export const NEBULA_EXPRESS_FAQ: GameFaq = {
  lede: "What players ask while they play: what the phone shows and why, and what happens on the board.",
  groups: [
    {
      id: "phone",
      title: "On your phone",
      items: [
        {
          id: "could-fly-red",
          q: "A Spaceport passenger says \"You could fly it\" in red. What does that mean?",
          a: "You could fly that passenger's trip on the lanes as they are now, but its tolls are more than the credits you have right now. In green, you could fly it and pay the tolls. Recruiting it is fine either way: you may have more credits by the time you fly, and the tolls change as lanes are claimed.",
        },
        {
          id: "no-route-yet",
          q: "My passenger says \"No route yet: neither end on your network\". Why?",
          a: "A route may use anyone's lanes, but it must start or end at a star you serve: your home star, or an end of one of your own lanes. Build a lane toward the passenger's start or end, and a route appears.",
          picture: { src: `${NX}no-route.webp`, width: 360, height: 180, kind: "phone", alt: "A passenger card on the phone: Glowbert, from Taffy to Shaula, with the line \"No route yet: neither end on your network\"." },
        },
        {
          id: "fly-ready",
          q: "Why does the Fly tile say \"0 of 3 ready\", or show a passenger in red?",
          a: "A passenger is ready when it has a route and you can pay its tolls. Red means the route's tolls are more than your credits; a cheaper route may still be there (\"A cheaper route is ready\"). Recruit or <b>Pass</b> bring 1¢, and a Toll holiday makes every route free for a round.",
        },
        {
          id: "build-picks",
          q: "After I picked two lanes, the other lanes vanished from the Build list.",
          a: "You may claim 2 lanes per Build (3 with the Construction drone). Once you have picked that many, the phone shows only your picks. Tap one to free it, and the others come back.",
        },
        {
          id: "build-far-star",
          q: "Why does a lane I haven't built yet appear after my first pick?",
          a: "Your second lane may start where the first one ends. Once you pick a lane, your phone also offers the lanes at its far star. Unpick the first, and those go again.",
        },
        {
          id: "warp-in-use",
          q: "A passenger's button says \"Warp drive in use\".",
          a: "With the Warp drive, one passenger per Fly may jump one unclaimed lane. If another passenger already uses the jump, this one can't. Pick a route without the jump (\"Other route\"), or fly it next time.",
          picture: { src: `${NX}warp-in-use.webp`, width: 360, height: 543, kind: "phone", alt: "Fly on the phone: The Blorbs' button says \"Warp drive in use\", because Zippa below, marked Flying, already uses the jump; Zippa's \"Other route (1/2)\" button offers another way." },
        },
        {
          id: "booked-out",
          q: "\"Booked out (5 of 5)\": what now?",
          a: "You hold at most five passengers. Recruit then becomes <b>Pass</b>: you take 1¢ and nothing else. You can also send passengers you can't fly back to the deck. Sending back is a Recruit of its own, even if you take nobody new.",
          picture: { src: `${NX}send-back.webp`, width: 360, height: 350, kind: "phone", alt: "Recruit on the phone: \"Send back first? (1 of 3)\", and a passenger without a route, Snoozle, marked \"Sending back\" across its card." },
        },
        {
          id: "three-modules",
          q: "I can't pick another module.",
          a: "A liner holds three modules. With three fitted, Refit still opens so you can see what you have, but you can't pick a fourth.",
        },
        {
          id: "time-ran-out",
          q: "The time ran out before I locked in. What happens?",
          a: "Your company plays what you last picked on your phone. If you picked nothing, it recruits, or passes when you're booked out.",
        },
      ],
    },
    {
      id: "board",
      title: "On the board",
      items: [
        {
          id: "same-lane",
          q: "Two of us claimed the same lane. Who gets it?",
          a: "The company earlier in this round's order gets it; the order starts with the first mover and goes clockwise. The other keeps its credits and gets 1¢ as an apology.",
        },
        {
          id: "second-lane",
          q: "My second lane hung on my first, and someone took the first. What happens to the second?",
          a: "It fails too, but it costs nothing. You keep the credits for both. There is the 1¢ apology for the first lane, but none for the second. If the second lane still touches your network another way, you get it.",
        },
        {
          id: "rings",
          q: "What do the rings round the stars mean?",
          a: "A solid yellow ring marks the stars of this round's event, a dashed yellow ring next round's. A dashed ring in a company's colour is its home star.",
        },
        {
          id: "gauge-still",
          q: "Why does the gauge stand still for a moment?",
          a: "In a game with a time per round, the AI players take a few seconds each to choose. The board holds the round's clock while it waits for their turn, so nobody loses time.",
        },
        {
          id: "spaceport-fewer",
          q: "The Spaceport shows fewer than four passengers.",
          a: "The same passenger is never in play twice at once. Late in a game with many companies, the deck may hold only passengers who are already in someone's hand. Then passengers who have already flown come back to travel again. If none can, the place stays empty.",
        },
        {
          id: "early-end",
          q: "The game ended before the last round.",
          a: "A game also ends at the end of the round in which the last free lane is claimed. The board shows <b>End of game</b>, then the winner.",
        },
      ],
    },
  ],
};

const LO = "/site/games/lights-on/faq/";

/** Lights On's questions and answers (D-455): the first ones Klaus asked while playing. More follow as they come up. */
export const LIGHTS_ON_FAQ: GameFaq = {
  lede: "What players ask while they play: what the phone can do, and how the power runs through the city.",
  groups: [
    {
      id: "phone",
      title: "On your phone",
      items: [
        {
          id: "throw-away",
          q: "How do I throw away a card I can't use, such as a New fuse when no fuse is blown?",
          a: "On your turn, drag the card down, below your hand, and drop it on <b>Throw away</b>; then confirm with <b>Throw it away</b>. Or tap the card, then the same two buttons. That works for every card. Or fling it onto the board and drop it on the bin. Either way it is your turn, and you draw a new card. From the phone the card goes face down; on the board everybody has seen it.",
          picture: { src: `${LO}throw-away.webp`, width: 360, height: 360, kind: "phone", alt: "The phone with the New fuse card chosen among five cards; below them the buttons Throw away and, greyed out, Insert it, because no fuse is blown." },
        },
        {
          id: "players-scroll",
          q: "I play a fuse card, but my phone doesn't show all the players.",
          a: "The list scrolls. With many players it can be longer than its place on the phone: swipe it up to see the others. Players you can't choose just now are greyed out. Or fling the card onto the board and drop it on the player's box there.",
          picture: { src: `${LO}players-scroll.webp`, width: 360, height: 287, kind: "phone", alt: "The list of eight players on a small phone, two in a row; the last row is cut off at the bottom, because the list goes on. Two players with a blown fuse can be chosen, the others are greyed out." },
        },
        {
          id: "cards-run-out",
          q: "Why do I get no new cards near the end of a round?",
          a: "The cards are the night. Once the pile is empty nobody draws any more, and the hands run out. When all cards are used up it is dawn, and the stargazers win unless enough lights are on. <b>Cards left</b> on the board counts the pile and everybody's hands.",
        },
      ],
    },
    {
      id: "board",
      title: "On the board",
      items: [
        {
          id: "connectors",
          q: "The Theatre is lit. Can I start a line from its other connectors?",
          a: "No. The Harbour, Old Town, Market, Theatre, Museum and Station pass no power on; only the power plant in the middle feeds lines. You can still connect the other connectors: each one lights up when a cable brings power to it. A second cable gives no extra lights, but if it reaches the plant by a way of its own, the place stays lit when somebody cuts the first one.",
          picture: { src: `${LO}connectors.webp`, width: 416, height: 400, kind: "board", alt: "The Theatre on the board with cables at its left and top connectors, which glow; the connector at the bottom has no cable and is a pale socket." },
        },
      ],
    },
  ],
};

/** Leeward (extra-games E-284): the numbers come from its studies, docs/leeward-players.md and docs/leeward-points.md there. */
export const LEEWARD_FAQ: GameFaq = {
  lede: "What players ask before and while they play: how many should sit down, what the phone and the board show, and what pays.",
  groups: [
    {
      id: "players",
      title: "How many players?",
      items: [
        {
          id: "how-many",
          q: "How many players is best?",
          a: "Three or four. Everybody lays 20 to 27 tiles, the waits are short, and the game stays open: whoever leads at half time wins only about half of the games or fewer. Two and five work well, too, and feel different: two is a long duel, five is lively, with fewer turns for each. We let AI players play hundreds of games at every size to find out; the picture on the game's page shows the numbers.",
        },
        {
          id: "two-players",
          q: "Is it a good game for two?",
          a: "Yes: a long duel that the better player usually wins, four times out of five in our trials. Each player lays 41 tiles, so there is time for long plans and for spoiling the other's. The price is that a lead is harder to catch: in our trials the player ahead at half time won seven games out of ten. For a shorter duel, choose the short sea.",
        },
        {
          id: "why-not-six",
          q: "The table has six seats. Why does Leeward stop at five?",
          a: "We tried six. It is fair, but everybody lays only 13 tiles and waits for five others in between, and almost half of all points come at the very end, when nobody can do anything about them any more. Planning ahead pays off much less. With five you get 16 tiles, and it still feels like your own sea.",
        },
        {
          id: "who-begins",
          q: "Does it matter who begins?",
          a: "Hardly. Everybody lays equally many tiles: a few are kept back so that it works out, and they replace tiles that fit nowhere. In our trials with three or four players every place in the turn order won about its fair share. With five, whoever begins or comes last wins a little less often. Only with two it shows: the second player won 56 of 100 games, so let the stronger one begin.",
        },
        {
          id: "ai-players",
          q: "Can AI players fill the empty seats?",
          a: "Yes, at three strengths, <b>Easy</b>, <b>Clever</b> and <b>Expert</b>, and each in a style of its own: some like islands, some bridges, lighthouses or fishing, and the rival likes to spoil what you have. The strength matters much more than the style: with three players, one clever player among easy ones wins 72 of 100 games, and one expert among clever ones 66. The expert counts which tiles are still to come and looks a round ahead. All of them see only what you see, never which tile comes next.",
        },
        {
          id: "best-way",
          q: "Is there a best way to win?",
          a: "Not a single one, but watch the lighthouses. Islands bring the most points, about three in ten, lighthouses and bridges about a quarter each, and fishing a little less than a fifth. Winners get twice as many points from lighthouses as the others, though, and one flag there brings more than anywhere else. Still, take what the sea offers: in our trials AI players who cared most for bridges or islands won less often than balanced ones.",
        },
      ],
    },
    {
      id: "phone",
      title: "On your phone",
      items: [
        {
          id: "open-tile",
          q: "What is the small tile with the two arrows?",
          a: "It lies open beside the pile, and on your turn you may take it instead of yours: tap <b>⇄</b>, drag it onto your own tile, or drag it straight to a place on the map. The tile you leave then lies open for the next player, so look at what you give away. While the current is laid at the start, there is none. The game's settings can turn it off.",
        },
        {
          id: "move-again",
          q: "I laid the tile in the wrong place. Can I take it back?",
          a: "Yes, until you plant a flag or tap <b>No flag</b>. Tap <b>Move it again</b>, or just drag the tile away. If there was no place for a flag, the turn has ended with the tile, and it stays.",
        },
        {
          id: "no-turn",
          q: "Why can't I turn my tile?",
          a: "Because it fits there in one way only, or because it looks the same after a turn. Where there is a choice, <b>Turn</b> goes through the ways it fits, and a tap on the tile does the same.",
        },
        {
          id: "letters",
          q: "What do the letters on the tile mean?",
          a: "Each letter is a part of the tile that nobody holds yet: an island, a bridge, a lighthouse or a fishing ground. Tap a letter, on the phone or on the board, and your flag stands there. A part without a letter already belongs to a flag somewhere else, however far away.",
          picture: { src: "/site/games/leeward/faq/letters.webp", width: 500, height: 1082, kind: "phone", alt: "The phone after a tile was laid: yellow letters on the tile, and a button for each of them below the map." },
        },
        {
          id: "slow-phone",
          q: "My phone is old and slow. What can I do?",
          a: "Tap <b>⚙</b> and choose <b>Simple tiles</b>. The map then shows the tiles as they are in your hand instead of painting the sea. There you also set how large the map is, on which side your thumb is, and more. It counts for your phone only, and the phone remembers it.",
          picture: { src: "/site/games/leeward/faq/settings.webp", width: 500, height: 1082, kind: "phone", alt: "The phone's own settings: size of the map, painted or simple tiles, height, whether the map follows, and the side of the thumb." },
        },
      ],
    },
    {
      id: "board",
      title: "On the board",
      items: [
        {
          id: "mist",
          q: "What is the mist for?",
          a: "It lies where nobody has been yet, and lifts where a tile comes to lie. It hides nothing: every place where your tile fits is marked. The board's settings can turn it off.",
        },
        {
          id: "map-smaller",
          q: "The tiles got smaller. Can I make them larger again?",
          a: "The sea has no fixed size, so the board makes the tiles smaller, step by step, to show all of it. A long sea often has room for larger tiles when it lies the other way: the two round arrows beside the map turn it by a quarter, for the board and the phones. And the magnifier beside them shows the tiles at their largest: then drag the map, or tap the small one, to look elsewhere, and tap the magnifier again for the whole map.",
        },
        {
          id: "turn-board",
          q: "We sit on the other side of the table. Can the board turn to us?",
          a: "Yes. The small arrows in the four corners turn the panels and the writing to any side of the table; the map stays as it lies. Two round arrows turn the map itself.",
        },
        {
          id: "grown-together",
          q: "My island grew together with somebody else's. Who gets the points?",
          a: "Whoever has more flags on it. The others get their flags back, with 1 point for each. With equally many flags you share it, and everybody gets all of its points.",
        },
        {
          id: "fishing-ground",
          q: "Why does my fishing ground pay nothing yet?",
          a: "Fishing grounds pay when the last tile lies: 2 points for each lighthouse and each shoal in them. Their size counts for nothing. The flag stays there until the end, so plant the first one with care. Bridges and the current part the water, so look on which side the shoal lies.",
        },
        {
          id: "several-flags",
          q: "Do two of my flags in one fishing ground pay twice?",
          a: "No, every place pays once. More flags only decide who gets it, when places of different players grow together. You can't plant a second flag where one stands already, not even beside your own: plant it on a separate piece, and join the two with a later tile.",
        },
        {
          id: "lighthouse-home",
          q: "My flag is stuck on a lighthouse that will never see everything.",
          a: "Cash it in. After you have laid any tile, choose <b>Cash in lighthouse</b> instead of planting; its letter stands at the lighthouse, and a long press on the button shows the tiles that count: you get 2 points for each tile the lighthouse sees so far, and the flag is yours again. If you leave it there, it pays the same at the end, with whatever tiles have come by then.",
        },
        {
          id: "flag-back",
          q: "I cashed in a lighthouse. Can I plant that flag on the tile I just laid?",
          a: "No. After a tile you do one of three things: plant a flag, cash in a lighthouse, or neither, and then your turn ends. The flag is yours again from your next turn on, so cash in a turn before you need it. It is the same with flags that come home from an island or a bridge you finish: places pay at the very end of your turn. Only when your tile joins two places and others have more flags there, your flags come back at once, and you may plant one right away.",
        },
        {
          id: "circle",
          q: "What does the circle round a flag mean?",
          a: "The flag stands on a lighthouse, not on the water or the island beside it. These are the flags you can cash in.",
        },
        {
          id: "lighthouse-sees",
          q: "What exactly does a lighthouse see?",
          a: "Up to two tiles straight up, down, left and right, never at a slant: a cross of eight tiles, 16 points at best. It doesn't matter what is on a tile or whose flag stands there, only that it lies there. Behind a gap it sees nothing.",
        },
        {
          id: "what-is-this",
          q: "How do I see what a tile is worth, and to whom?",
          a: "Tap it, on the board or on your phone. A small sign says what is on it, how large each place is, what it is worth so far and whose flags are there, and the place lights up. In the <b>Story</b>, a tap on a line shows the place it tells about, with the flags that stood there. And a tap on a player, in the list of points or on their name box at the edge of the board, shows all of their flags, with what each is worth now.",
        },
        {
          id: "sea-grows",
          q: "At the end the sea grows over the whole board. Do those tiles count?",
          a: "No. The points are already counted. It is the reward for everybody: your sea, finished, without holes.",
        },
        {
          id: "slow-board",
          q: "Can the sea stand still?",
          a: "Yes. In the board's settings, <b>The sea</b> can be <b>Alive</b>, <b>Calm</b> or <b>A picture</b>. A computer that can't keep up goes there by itself.",
        },
      ],
    },
  ],
};
