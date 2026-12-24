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
