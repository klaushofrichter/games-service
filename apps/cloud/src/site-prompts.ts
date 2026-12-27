// The prompts Gemini got for the two games it wrote (D-500), word for word: in the news articles about them, and
// Four in a Row's on its game page, too. Claude wrote them when Klaus asked for a prompt for another AI.
import { esc } from "./auth.ts";

export interface Prompt {
  /** What stands above it, as HTML. */
  about: string;
  text: string;
}

/** Its looks go with it, so that the many pages without a prompt don't carry them. */
const STYLE = `<style>
.prompt { max-width: 760px; margin-top: 26px; border: 1px solid var(--line-2); border-radius: 14px; background: rgba(15,42,36,.55); scroll-margin-top: 90px; }
.prompt summary { padding: 14px 20px; cursor: pointer; font-weight: 600; color: var(--brass-hi); }
.prompt p { margin: 0; padding: 0 20px 14px; color: var(--soft); font-size: 15px; }
.prompt pre { margin: 0; padding: 16px 20px 20px; border-top: 1px solid var(--line); white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--ink); }
</style>`;
/** A prompt folded away: a line to open it, and the text as it was. */
export const promptHtml = (p: Prompt): string => `${STYLE}<details class="prompt" id="prompt"><summary>The prompt, word for word</summary><p>${p.about}</p><pre>${esc(p.text)}</pre></details>`;

export const TICTACTOE_PROMPT: Prompt = {
  about: "Klaus asked Claude for a short prompt that another AI can follow without our help. This is what Gemini got.",
  text: `Read https://games.skylar.technology/llms.txt and the developer guide it links to.
Create a Tic-Tac-Toe game for Game Table in a new public GitHub repository,
"tictactoe-game", and get it running on this computer on your own.

- One or two players: with one person, an AI player takes the other seat.
- Players tap the squares on the board. The phone shows whose turn it is and who won.
- Put the game in games/tictactoe/ and import the SDK as "@game-table/sdk".
- Include tests, rules for players, a cover picture you made, and a README.

To run it, clone https://github.com/klaushofrichter/games-service beside your
repository (Node 26, macOS or Linux) and start:
  scripts/local-table.sh --offline --extra ../tictactoe-game
This needs no account, no approval and nothing from the Game Table service. Don't
change games-service. If the game is missing in the lobby, look for "skipping" in
the table's output.

Play a full game against the AI and send me screenshots of the board and a phone.
Finally, list anything in the guide that was unclear or wrong.`,
};

export const FOUR_IN_A_ROW_PROMPT: Prompt = {
  about: "Klaus asked Claude for a prompt that brings out how the game turns to the players, how it feels under a finger and how it looks. It is longer than the one for Tic-Tac-Toe. This is what Gemini got; after two reviews it also got a list of what to fix.",
  text: `Read https://games.skylar.technology/llms.txt and the whole developer guide it links
to. Create a game called "Four in a Row" for Game Table in a new public GitHub
repository, "four-in-a-row-game", and get it running on this computer on your own.

THE GAME
- The rules are those of the well-known Connect Four: seven columns, six rows, four
  in a line wins. Call it only "Four in a Row", in the game and in the repository.
- One or two players: with one person, an AI player takes the other seat (easy,
  medium, hard).
- A setting for how many games make a match; the players take turns to begin.
- Put it in games/four-in-a-row/ and import the SDK as "@game-table/sdk".

ORIENTATION
- The board is a touchscreen lying flat on a table. Two people with phones sit
  opposite each other, south and north.
- Discs must fall toward the player whose turn it is. After a disc has landed, turn
  the playing field smoothly to face the next player.
- Against an AI, the field always faces the person. On a remote player's own board
  it always faces that player.
- Add a board setting to switch the turning off. Then the field stays as the table's
  turn button sets it.
- Everything a player reads must face that player. Nothing may cover the seat plates
  or the platform's buttons, whichever way the field faces.

TOUCH ON THE BOARD
- Playing happens on the board, not on the phone. The phone shows whose turn it is,
  a small picture of the field and who won.
- Touching a column anywhere shows the disc above it and where it would land.
  Sliding the finger sideways moves it to other columns. Lifting the finger drops
  it; sliding off the field first cancels.
- The disc falls with a believable bounce and a sound. A full column says no
  visibly. The winning four light up.
- Make the targets large and answer every touch at once. Touches must hit the right
  column whichever way the field faces.
- When it isn't a player's turn, touching does nothing.

LOOKS
- Make it beautiful: it should look like a precious object lying on the table, not
  like a web page. Real materials, one direction of light, soft shadows, depth in
  the holes, discs that visibly slide behind the front of the field. Use the screen
  generously and keep text to a minimum.
- Let the players choose the looks in the board's settings, each choice with its
  name, and changing at once, also during a game:
  - the field: at least four, for example walnut and brass, painted metal, frosted
    glass, porcelain;
  - the discs: at least four, for example lacquer, polished stone, coins, glass;
  - the table under it: at least three.
- The table remembers the choice for the next game, and the phone's small picture
  uses the same looks.
- Every combination must stay readable: the two players' discs differ at a glance,
  also for color-blind people, for example by a mark on the disc as well as its
  color.
- Draw everything yourself or generate it; no pictures, logos or brand designs from
  elsewhere. Keep the animations smooth.

RUN IT
Clone https://github.com/klaushofrichter/games-service beside your repository
(Node 26, macOS or Linux) and start:
  scripts/local-table.sh --offline --extra ../four-in-a-row-game
This needs no account, no approval and nothing from the Game Table service. Don't
change games-service. If the game is missing in the lobby, look for "skipping" in
the table's output.

CHECK BEFORE YOU FINISH
- Automatic tests for the rules, the AI and a full match, with an exact replay.
- In a real browser, with two phones connected: play a match of several games by
  touch, from both sides. After every move, compare the discs on the board with the
  game's state. Also try one person against the AI, reload the board mid-game, and
  change the looks mid-game.
- Look at your own screenshots critically and improve what looks plain or crowded.
- Include rules for players, a cover picture you made (under 200 KB) and a README.

Send me screenshots of the board facing south and facing north, of three different
looks, and of a phone. Write anything in the guide that was unclear or wrong into
docs/guide-feedback.md.`,
};
