# Writing a game for Game Table

This is the contract between a game and the Game Table platform: what a game provides, what the platform does for it,
and the rules both sides keep. It is written for people and for language models that write games. If something here
and the code disagree, the code in this repository is right and this page is wrong: say so in an issue or a pull
request.

- **Platform:** this repository, `games-service` (public): the Table Host that runs games, the board and phone pages,
  the SDK, the cloud service at `https://games.skylar.technology`.
- **Short index for language models:** [`/llms.txt`](../../llms.txt), also served at
  `https://games.skylar.technology/llms.txt`; this whole page, with the SDK's source, in
  `https://games.skylar.technology/llms-full.txt`.
- **Example game repository:** [`klaushofrichter/extra-games`](https://github.com/klaushofrichter/extra-games) (public): Chess, Backgammon, Skat and others in a repository of their own, with
  the test setup and CI against this repository (section 15).
- **Reference games in this repository:** `games/coin-flip` (the smallest complete game: simultaneous turns, timers,
  statistics, players joining mid-game), `games/pachisi` (turns, dice, moves made by touching the board),
  `games/holdem` (private cards, AI styles, a skippable wait, sounds), `games/roulette` (simultaneous betting, AI
  styles). Read one of them next to this page.
- **In a hurry?** Section 17 is a complete small game to copy: every file, a test, and how to play it.

## Contents

1. [The table in one minute](#1-the-table-in-one-minute)
2. [Principles](#2-principles)
3. [A game's folder](#3-a-games-folder)
4. [The manifest](#4-the-manifest)
5. [The rules (`rules.ts`)](#5-the-rules-rulests)
6. [Players and seats: what the platform does, and what a game hears](#6-players-and-seats)
7. [AI players](#7-ai-players)
8. [The end of a game: summary, table, awards](#8-the-end-of-a-game)
9. [The board UI (`board.js`)](#9-the-board-ui-boardjs)
10. [The phone UI (`deck.js`)](#10-the-phone-ui-deckjs), with [talking to the game without a move](#talking-to-the-game-without-a-move)
11. [Rules for players (`how-to-play.md`)](#11-rules-for-players-how-to-playmd)
12. [Logs, replay and the Game Viewer](#12-logs-replay-and-the-game-viewer)
13. [Versions](#13-versions)
14. [Testing](#14-testing)
15. [A game repository of your own](#15-a-game-repository-of-your-own)
16. [Checklist before a pull request](#16-checklist-before-a-pull-request)
17. [A complete small game](#17-a-complete-small-game)

## 1. The table in one minute

- **The board** is a touchscreen lying flat on a table (1920 × 1080 logical pixels), seen from all sides. It shows the
  lobby and, during a game, the game's public view.
- **The decks** are the players' phones. Each shows that player's private view and sends their moves.
- **The Table Host** (a PC under the table) runs the lobby and the game's rules, keeps the log, and serves the board
  and phone pages over the local network.
- **Remote players** join through an invite from the cloud service. They get the same board (turned towards their own
  seat) and the same phone page, through a peer-to-peer channel to the table. **Watchers** get the board only: no seat,
  no phone page, not in `info.players`; a game needs to do nothing for them, beyond keeping secrets out of `boardView`.
- **AI players** sit in seats like people. The platform asks the game's `ai()` for their moves.
- Up to 8 seats, on the four edges of the table (`north`, `east`, `south`, `west`). Seat layouts have 1 (a solo game,
  D-282), 2, 4, 6 or 8 seats.

A game is **rules** (pure functions on a state, run by the host) plus **two UIs** (the board and the phone, plain
browser JavaScript modules that draw what the rules' views say). Everything else is the platform's: lobby, seats,
joining, names and colours, phones going away and coming back, exchanging players, pausing, AI scheduling, logs,
replay, statistics, rules for players, settings and remote play.

## 2. Principles

1. **One way for the same thing, in every game.** The platform owns everything about players: joining, leaving, a
   phone that goes away, replacing a player, names, colours, turning the board, pausing. A game never invents its own
   timeout, its own "replace a player" or its own lobby. It reacts to the hooks below.
2. **A running game keeps all its players.** A seat is never emptied during a game, and none is added, except that
   someone may take a free seat in a game with `"dynamicPlayers": true`. Who plays a seat can change (the board *exchanges* a player for another person or an AI); the game is told.
3. **Rules are deterministic and pure.** Same state, same inputs, same random numbers: same result. Every game can be
   replayed exactly from its log, and the tests check it.
4. **Views are honest and private.** A seat's view shows only what that player may know. The board's view is public.
   Phones never get another seat's secrets, not even hidden in data.
5. **The rules decide, the UIs only draw.** A UI never decides what is legal; it shows what the view says and sends
   intents. The rules check every intent again.
6. **People first at a real table.** The board is read from every side and from a distance; phones are small. Short
   texts, large touch targets, nothing important only by colour.

### What a game needs

**Required**, or the game does not belong on a table:

- **It follows the platform.** Everything in this guide that says *must*: the manifest, deterministic rules, private
  views, every intent checked, and nothing about players reimplemented (the platform owns the lobby, seats, joining,
  leaving and away phones; section 6). The [checklist](#16-checklist-before-a-pull-request) and the test kit
  (section 14) check most of it.
- **It is played by touch alone.** The board is a touchscreen and a hand is a phone: no keyboard, no mouse, no hover,
  no right click. Large targets, and lists that scroll under a finger (sections 9 and 10).
- **Its orientation works.** The table is sat at from every side. The board faces north or south and turns when
  asked (or any of the four edges, `facing: "any"`), a remote board turns to its player, and touches land where the
  finger is whichever way the board faces (`info.frontEdge`, `info.rotation`; section 9). What belongs to a player
  faces that player.
- **The platform's buttons stay visible, always.** The *Lobby* button in its corner and the three buttons along the
  bottom edge (turn the board, settings, Advanced) are the table's way out of any situation: a game draws nothing
  over them and never hides them, in any phase, window or animation (section 9, *Platform buttons*; `lobbyButton` in the
  manifest chooses the corner).
- **It brings its rules for players.** `how-to-play.md` in the game's folder (section 11): every phone shows it
  behind its **Rules** button, with the table's settings on top. The table starts a game without the file, and the
  phones then show no Rules button; a game for others to play has it.

**Expected**, and what makes a game feel at home here:

- **AI players** (section 7), so that one person can play, a table can fill its empty seats, and whole games can be
  simulated in the tests. A game for one player needs none.
- **Drag and drop on the board, where the game allows it:** pieces, cards and tiles are moved with a finger, as on
  a real table (Chess, Backgammon, FreeCell), with a touch on the piece and then its place as the other way.
- **Results and awards** (section 8): a summary sentence, a result table, and awards for the statistics.
- **Settings** for what a table may want to choose (section 4).
- **Tests** of a whole game, exact replay and private views (section 14).

## 3. A game's folder

A game is one folder; the folder name is the game's id (`a-z`, `0-9`, `-`).

| File | Required | What it is |
| --- | --- | --- |
| `manifest.json` | yes | The game's facts and settings, checked against the schema in `packages/protocol/src/index.ts` (`manifestSchema`). |
| `rules.ts` | yes | `export default defineGame({ … })`: the rules (`rules.js` works too). Runs on the Table Host only; never sent to browsers. May import other files of the folder. |
| `board.js` | no | The board UI module. Without it the board shows the public view as JSON. |
| `deck.js` | no | The phone UI module. Without it the phone shows the seat's view as JSON. |
| `board.css`, `deck.css` | no | Styles; load them from the module with `useStyles("/games/<id>/board.css")`. |
| `how-to-play.md` | yes, in practice | Rules for players, opened from **Rules** on every phone (section 11). |
| `assets/` | no | Images, SVG, sounds, extra CSS or JS the UIs load, at `/games/<id>/assets/…`. `ctx.assetUrl(path)` takes the path inside `assets/`: `assetUrl("img/hex.svg")` is `/games/<id>/assets/img/hex.svg` (not `assetUrl("assets/img/hex.svg")`). |

The host serves exactly `board.js`, `deck.js`, their CSS, `how-to-play.md` and `assets/` to browsers, never `rules.ts` or the manifest. So code
that both UIs share goes into `assets/` (`import { face } from "/games/<id>/assets/cards.js"`). Built-in games import
the SDK by path (`../../packages/sdk/src/index.ts`); games in other repositories import it by name
(`@game-table/sdk`, `@game-table/sdk/cards`), which the host maps to its own SDK.

**There is no build step and no `npm install` for a game.** What that means for its code:

- **`rules.ts` is run by Node as it is**, with the types stripped, not compiled: no `enum`, no `namespace`, no parameter
  properties (`constructor(private x)`). Import types with `type` (`import { defineGame, type GameContext } from …`), and
  write the extension in imports of your own files (`./engine/deal.ts`).
- **No npm packages**, in the rules or in the UIs: only the SDK, the platform's `/shared/` modules and files of the
  folder. Load nothing from the internet (fonts, scripts, images): a table may have no connection.
- **File names** in `assets/`: letters, digits, `.`, `-` and `_`, no spaces. The host knows the types of JS, CSS, JSON,
  SVG, PNG, JPEG, WebP and GIF; anything else (a sound, WebAssembly) arrives as `application/octet-stream`, so read it with
  `fetch(…)` and `arrayBuffer()`.
- **A folder the host can't load is skipped**, with the reason in the Table Host's output (`[games] skipping my-game: …`):
  look there when the game is not in the lobby.

## 4. The manifest

```json
{
  "id": "coin-flip",
  "name": "Coin Flip",
  "version": "2026.10.23.1",
  "sdk": "^0.1",
  "description": "Everyone guesses heads or tails, then the coin flips. Most correct guesses wins.",
  "players": { "min": 1, "max": 8 },
  "turnModel": "simultaneous",
  "seatLayouts": [2, 4, 6, 8],
  "edges": ["north", "south", "east", "west"],
  "dynamicPlayers": true,
  "settings": [
    { "key": "rounds", "type": "int", "min": 1, "max": 20, "default": 3, "label": "Rounds" },
    { "key": "roundSeconds", "type": "int", "min": 0, "max": 120, "step": 5, "default": 15, "label": "Seconds to guess (0 = no limit)" }
  ],
  "ai": { "supported": true, "options": [] },
  "simulation": { "supported": true, "headless": true },
  "viewer": { "columns": [{ "key": "round", "label": "Round" }, { "key": "guess", "label": "Guess" }, { "key": "coin", "label": "Coin" }, { "key": "score", "label": "Score" }] }
}
```

(Coin Flip's manifest, shortened. A field the schema doesn't know is ignored without a word, so mind the spelling.)

| Field | Meaning |
| --- | --- |
| `id`, `name`, `description` | Id (= folder name), the name shown everywhere, one sentence for the game menu. `{key}` in the description names a setting and shows its value: the default on the game's tile, and the value being chosen in the window that chooses the game ("be the first to {target} points", D-238). |
| `version` | Calendar version `YYYY.MM.DD.N` (section 13). |
| `sdk` | The SDK version range the game is written for (`"^0.1"` today). |
| `players` | `{ "min", "max" }` or a list of allowed counts, 1–8. One of the `seatLayouts` must have a seat for each of them. |
| `turnModel` | `"sequential"` or `"simultaneous"`. The rules decide who may act; the platform uses it to schedule AI players (in a simultaneous game an AI waiting out its pause keeps its place when someone else moves). |
| `seatLayouts` | Table layouts (1, 2, 4, 6, 8 seats) the game can be played in. `1` is one seat at the south, for solo games (D-282). |
| `edges` | Edges seats may be on; must include `north` and `south`. |
| `localSeat` | Optional edge for a single person at the table when everyone else is remote or AI (they are moved there at the start). For games whose board has a front, like chess. |
| `dynamicPlayers` | `true`: people who join during a game get a free seat and `onSeatJoined` is called. Default `false`: newcomers wait for the next game. |
| `settings` | Game settings chosen on the board before the start. **Give each a `default`**: a number without one can't be chosen ("must be a number"), and any other reaches the rules as `undefined`. `{ key, type: "int" \| "number" \| "string" \| "bool" \| "enum", min?, max?, step?, values?, default?, label?, when?, random?, hints?, labels?, pictures?, group? }`. `when: { other: value \| [values] }` makes a setting apply only with those values of others (hidden otherwise, kept at its default); `random: true` gives an int a fresh value from max(min, 1) to max whenever it comes to apply (a board's seed). `hints: { value: text }` says what each value means; the text for the one chosen shows under the setting (a board's description). In the description, `{key.hint}` adds that text as a paragraph when choosing the game (`\n\n{board.hint}`). `labels: { value: text }` says how each value reads ("Beginner" for `beginner`); the rules still get the value. `pictures: { value: { image?, detail? } }` makes a choice a picture choice: a window of cards instead of a pulldown (section 9, *Settings: the table's and the game's*). `group: { id, title, note? }` on a setting starts a group of settings, with a heading and a line between groups; the group runs to the next one, and later settings may name it again by its `id` (section 9, *Groups of settings*). On the board every number is typed on its number pad and every text on its keyboard (D-252), by touch or a keyboard: a whole number takes at most the digits of `max` and stays in range, a `number` has a decimal point, a `string` takes up to `max` characters (48 by default). The settings window steps a narrow whole number with − and +. The rules get them in `setup`. |
| `ai` | `{ supported, options, timeoutSeconds = 20 (1–600), worker = false, hostConfig = [], notice? }`. `options` uses the settings format (e.g. a play style), plus `random: true` on an enum to give each new AI player a random value (D-226); each AI player has its own values, shown beside its name in the board's settings. `notice` (up to 600 characters, plain text, `https://` links become links) shows under the AI player's options on the board: credit and licence for an engine the AI uses (D-224). Section 7. |
| `simulation` | `{ supported, headless }`, both required: AI-only games for testing, without a board (section 14). Needs `ai.supported` and `ai()`. Only `supported` is read; set both alike. |
| `boardIntents` | Intent names players may also send by touching the board (section 9); at most 10, like `skipTimers` and `quietIntents`. Each name is a letter, then letters, digits, `-` or `_`, up to 40 characters. |
| `skipTimers` | Timer ids the board may fire early, e.g. a pause after a hand (section 9). |
| `quietIntents` | Intent names that are not moves (D-403): the phone tells the game what its player is doing (a piece picked and turned, a lamp lit) without making a move. Handled, logged and replayed like any intent, but not counted or timed as moves and not waited for (section 10, *Talking to the game without a move*). |
| `lobbyButton` | Corner of the board's *Lobby* button during the game: `top-left`, `top-right`, `bottom-left`, `bottom-right` (default). |
| `facing` | `north-south` (default): a running game faces north or south, the turn button flips it. `any`: for games played from all four edges; the lobby's corner arrows stay during the game and face it toward any edge, there is no turn button, and the *Lobby* button sits beside its corner (D-227). |
| `viewer` | `{ columns: [{ key, label }] }`: up to four extra columns in the Game Viewer, filled by `describe` (section 12). |
| `storage` | `true`: the game keeps data on the table between games, such as favourites; its board and phones get `ctx.store` (section 10, *Data the game keeps on the table*). |
| `lobby` | Where the lobby lists the game (D-425): `featured` (first, in a brass frame marked *Featured*: the games people should find first), `standard`, or `example` (last, marked *Developer example*: a game mostly of interest to developers, such as Coin Flip). By name within each; test games come after all of them. `preview` (D-426) is an experiment, not ready to be played elsewhere: listed last, after test games, its tile marked *Local Preview* with a dashed outline, and shown **only on tables started with `scripts/local-table.sh`** (which sets `SHOW_PREVIEW_GAMES=1`). The game's folder may still be checked out or installed anywhere (an extra repository, the mini PC, the packages, the USB stick): every other table hides it and refuses it by id, and the website gives it no page. Without the field the platform's own list decides (`LOBBY_DEFAULTS`: a few showcase games of extra-games are featured), else `standard`. Older tables ignore the field, but not the value `preview`: a table or game service from before D-426 finds such a manifest invalid (the table skips the game; the service refuses the bundle of the whole repository), so keep a preview off a repository's released branch until both know it. |
| `test` | `true` hides a game unless the table shows test games (`SHOW_TEST_GAMES=1`); where it shows, its lobby tile is marked *Test game* (D-437). |
| `remoteBoardControl` | Default `true`. `false`: while the game runs, remote boards may not use the table's controls, such as skipping a wait; a remote player's own `boardIntents` still work. |
| `saveGame` | Leave it out. `true` lets the board control API save a running game and end it, but nothing can resume a save yet. |
| `deck`, `permissions`, `seatConstraints`, `ai.hostConfig` | Accepted, but nothing reads them: leave them out. |

## 5. The rules (`rules.ts`)

```ts
import { count, defineGame, list, mostAward } from "@game-table/sdk";

interface State { /* plain JSON: numbers, strings, booleans, arrays, objects, null */ }

export default defineGame<State>({
  setup(ctx, settings) { … return state; },
  onIntent(state, seat, intent, ctx) { … return { state: next, events } /* or */ return { reject: "not your turn" }; },
  view(state, seat) { … },            // what this seat may see
  boardView(state) { … },             // what everyone may see
  isOver(state) { … },                // null while playing; a summary at the end
  onTimer(state, id, ctx) { … },      // optional
  onSeatChanged(state, seat, ctx) { … }, // optional: another player plays this seat now
  onSeatJoined(state, seat, ctx) { … },  // optional: only with "dynamicPlayers": true
  canContinueWithout(state, seat) { … }, // optional: can the game go on while this player's phone is away?
  ai(view, seat, ctx, options) { … },     // optional: an AI player's move
  aiFallback(view, seat, ctx, options) { … }, // optional: a quick move when an AI is out of time
  describe(step) { … },               // optional: one step in words, after the game
});
```

### The state

- Plain JSON only. The host hashes `JSON.stringify(state)` to check replays, and copies it for views and logs. No
  classes, `Map`, `Set`, `Date`, functions or `undefined` values that matter.
- Treat the state you are given as read-only. Build and return a new one (copy what you change). Never mutate the
  input: a rejected intent must leave the game exactly as it was.
- Keep it reasonably small: it is copied often. Keep only what the rules need.

### The context (`ctx`)

| Member | Meaning |
| --- | --- |
| `ctx.random()` | A number in `[0, 1)` from the game's logged seed. **The only source of randomness.** |
| `ctx.randomInt(min, max)` | An integer in `[min, max]`, from the same stream. |
| `ctx.setTimer(id, ms)` | Call `onTimer(state, id, ctx)` after `ms`; once, not repeatedly. Setting an id again replaces it. Timers stop while the game is paused, and after an AI player's move until the phones have it (D-396). |
| `ctx.clearTimer(id)` | Cancel a timer. |
| `ctx.now()` | Game time in ms since the start, pauses and the board's showing of AI players' moves left out (D-396), logged with every input (for chess clocks and the like). **The only clock.** |
| `ctx.seats` | `SeatInfo[]`: `{ seat, playerId, name, kind: "human" \| "ai", edge }` for the seats at the start (and as they change). An AI player's `name` ends in "(AI)": don't add it again. |

Never use `Math.random()`, `Date.now()`, `new Date()`, `performance.now()`, the network, files or global mutable state
in rules. Views (`view`, `boardView`) must not draw random numbers or set timers; they get no `ctx`. Do not set timers in a step you then
reject: they would run all the same.

### The hooks

**`setup(ctx, settings)`** → the first state. `settings` has every manifest setting with its default filled in. Seats
are in `ctx.seats`; the seat numbers are the table's (they may have gaps, e.g. seats 0, 2, 4 at a six-seat table), so go
through that list and never count from 0. `setup` returns no events.

**`onIntent(state, seat, intent, ctx)`** → `{ state, events? }` or `{ reject: reason }`. An intent is
`{ name, payload }`, sent by a phone (`ctx.send` in `deck.js`), by the board for a player (`ctx.act`, only names in
`boardIntents`) or by an AI player. Check everything: whose turn, the payload's shape and range, the phase. The reject
reason is shown to the player, so write it for people ("Wait for your turn", not "E_TURN"). Phones may send an intent
for a view they saw a moment ago: include a version in the payload if order matters, and reject stale ones politely.
Intents the manifest lists in `quietIntents` come here too: what a player is doing, not a move (section 10, *Talking
to the game without a move*).

**Events** are `{ name, data? }` describing what just happened, for the UIs to animate (a card played, a die rolled, a
token moved). They go to the board and to every phone with the new views, and into the log. They are not state:
everything a UI needs to draw the current position must be in the views. **Everyone gets all of them:** never put a
secret into an event ("Ben drew a card", not which one). The platform sends two of its own, `paused` and `resumed`; ignore
names you don't know.

**`view(state, seat)`** → what one seat may see: their own cards, their legal moves, whose turn it is, the public
position. Put `myTurn: true` in it while the game waits for this player: the phone then brings the game forward
(section 10). Never include other seats' private data.

**`boardView(state)`** → what everyone may see. Shown on the table's board and on remote boards.

**`isOver(state)`** → `null` while the game runs, else the summary (section 8). Called after every step (not after `setup`), so it must be
quick. At the end the timers are gone, and the views are asked for once more, with `info.over` true.

**`onTimer(state, id, ctx)`** → like `onIntent`, for a timer the game set; return `{ state }` for one that no longer
matters. Turn timers, a pause on a hand's result,
an automatic move when a player runs out of time. **A turn timer starts when the player's phone shows the turn**
(D-396): after an AI player's move the phones get it once the table's board has shown it (D-143), and until then
the game's clock stands still (timers keep their time, `ctx.now()` stops), so set the timer in the step that gives the
turn, as usual; the platform does the rest. A player whose phone is away is not waited for: their turn timer runs and
your `onTimer` plays for them, as it does for anyone out of time (the board offers to exchange them, D-144).

**`onSeatChanged(state, seatInfo, ctx)`** → `{ state, events? }`; `seatInfo` is `{ seat, playerId, name, kind, edge }`, the
new player. Another player plays this seat from now on (section 6). Update what the state
keeps about the seat's player (the name; whether it is a person, if the rules care). The seat's cards, score and
position stay. Logged and replayed like an intent.

**`onSeatJoined(state, seatInfo, ctx)`** → `{ state, events? }`, with `seatInfo` as above; only with `"dynamicPlayers": true`: someone took a free seat during the game.
Add them to the state.

**`canContinueWithout(state, seat)`** → `true` (the default) or `{ wait: "text for the board" }`. Asked often
(whenever the table's state is sent, and when a phone goes away), so keep it cheap; the text is cut to 300
characters, and an error counts as `true`. With `{ wait }` the game pauses until the phone is back or the board exchanges the player;
the board shows the text (e.g. "Partners can't go on without a full team."). A question about the state: it must not
change anything.

**`onSeatLeft(state, seat, ctx)`** → deprecated and never called (D-355): a running game never loses a player
(section 6), and the logs from before 30 November 2026 that had players leave are no longer replayed. Drop it; it stays
in the SDK types until the next release, so a game that still has it keeps compiling.

**`ai`, `aiFallback`** → section 7. **`describe`** → section 12.

**When `onIntent`, `onTimer` or a seat hook throws,** the step doesn't count: the state stays as it was, the error is in
the log and in the host's output, a player who moved sees "internal error", and the game goes on. It is a safety net,
not a way to refuse a move: a timer whose step threw has fired and doesn't come again.

### The SDK

`@game-table/sdk` (`packages/sdk/src/index.ts`): `defineGame`, the types above, `createRng(seed)` (the same generator
for tests and AI search), `count(n, "die", "dice")` → "one die", "three dice", `list(["Ann", "Bob", "Cleo"])` →
"Ann, Bob and Cleo", `isReject(result)`, `mostAward`, `leastAward` (section 8). Types: `GameContext`, `AiContext`,
`SeatInfo`, `Intent`, `GameEvent`, `StepResult<State>`, `GameSummary`, `GameAward`, `StepInfo`, `StepDescription`,
`GameDefinition`, `Manifest`.
`@game-table/sdk/cards` (`packages/sdk/src/cards.ts`): a 52-card deck (`newDeck()`: cards as two characters, rank then suit,
`"As"`, `"Td"`; `rankOf` gives 2–14, `suitOf` `c`, `d`, `h` or `s`; `RANKS`, `SUITS`, the type `Card`), a seeded `shuffle(items, ctx.random)` for
any list, which returns a new one, and poker hand evaluation (`bestHand` of 5–7 cards, `evaluate5`, `compareScores`, `HAND_NAMES`, `HandValue`).

## 6. Players and seats

The platform owns everything about players. A game must not reimplement any of this; it only answers the hooks.

| What happens | What the platform does | What the game gets |
| --- | --- | --- |
| Players join, take seats, pick colours, change names, move seats | In the lobby, before the game. Seats are fixed when the game starts. | `ctx.seats` in `setup`. |
| Someone joins during a game | Seated only if the manifest says `"dynamicPlayers": true` and a seat is free; else they wait for the next game. | `onSeatJoined`. |
| A player's phone goes away (locked, out of range, closed) | Their seat **waits, with no time limit**; the game goes on and simply waits when it is their move. After 15 s the board shows "… is away" at their seat with **Exchange …**. The phone rejoins by itself when it is back. With the table rule *A player away this long is replaced by an AI player* (3 or 5 minutes; off by default, D-236), an AI player takes the seat once that time is up, as an exchange would. | Nothing (the state does not change). If the game answers `{ wait }` in `canContinueWithout`, the game pauses meanwhile. |
| A player taps **Leave the game** on their phone | Their phone is done with this game. The seat is handled like an away player's at once: "… left the game" with **Exchange …**. Scanning the join code again with the same name brings a player at the table back to their seat; a remote player's browser keeps watching. | Nothing until the seat is exchanged. |
| The board exchanges a player (Settings › Players › tap the name, **Exchange …** on the away card, the in-game Lobby) | For anyone, away or connected: a person at the table (a QR code for this seat), a remote player (an invite; only with a remote place free), a watcher or an AI player (in games with AI players, with the play style or level chosen in the window from the manifest's `ai.options`, preset as for a new AI player; for a seat an AI already plays, its options change instead) takes the seat, with its colour. Whoever had it goes; their phone is told, and a remote player's browser keeps watching. **While the exchange window is open the game holds** (D-352): no moves, no AI moves, timers stopped, game time stands still; board and phones say so. It goes on when the window closes (exchanged, cancelled or closed; an exchange for a person who hasn't come yet stays open, and the seat waits for them), when that board disconnects or another window takes the board over, when a remote board can no longer act (its player exchanged or gone, board control off), or a minute after it stops answering; a board ends only its own windows' holds (D-357). An away player is not handed to an AI player (the table's rule) while an exchange is open or held for their seat. If the game's `onSeatChanged` throws, the new player has the seat all the same: the error is logged with the input, as for any rules error. One exchange is open at a time; a new one replaces it, and it ends with the game. | `onSeatChanged(state, { seat, playerId, name, kind })`; nothing for the hold (like any pause). |
| A phone scans the board's QR code from outside the table's network (a table connected to the game service, D-405) | The QR code is a link on the service that brings the phone to the table; its player is a player at the table like any other phone's (`location: "local"`), with the same deck: no remote board, no remote place. A game can't tell, and needn't. | Nothing: `onSeatChanged` as for any phone. |
| A phone without the join code taps **Request to join** (in the lobby, with a free seat; D-379) | The board asks "Let *name* join the board?" over its QR code. Yes seats the player exactly as the join code (4 digits) would; No, no answer within 2 minutes, a game starting or the seats filling end the request, and the phone says why. Remote players come with an invite (8 letters) instead. | The same as any player joining in the lobby: `ctx.seats` in `setup`. |
| Every seat is taken | Nobody else joins: phones with the join code, + AI player and player invites are refused with the reason. During a game the way in is an exchange; someone remote can still come as a watcher. | — |
| Someone remote watches | They see the board only, take no seat and have no phone page; remote players and watchers together use at most the table's remote places (4 by default). | Nothing. |
| An AI player's options change during the game (Settings › Players, its options beside its name, or the exchange window) | From its next move. | Nothing (options reach `ai()` as its `options`). |
| Removing a player during a game | **Not possible.** The game always has the same players' seats. | — |
| A timeout that hands a seat to an AI | **Not up to the game.** Only the table's own rule above (off by default) does it; otherwise replacing a player is a choice made at the table. | — |
| An AI runs over its time, or the board's exchange window is open | The game pauses (timers stop, nobody moves) and resumes by itself or from the board. | Nothing. |
| The table loses its service connection | **Nothing pauses** (D-431): the game, its timers and its AI players go on to the end; phones that are in stay in. Only joining or coming back through the service waits until it returns; the board says so. A **new** game on a table set up with the service waits for the connection (D-432): it can be chosen and the players can tap Ready, but it starts only once the service is back (a local table without the service is not affected). | Nothing. |

What this means for a game:

- Keep player names in the state only if the game shows them from the state (end-of-game texts, "it is Ann's turn").
  Then implement `onSeatChanged` and update them, or the old name stays until the game ends.
- If the rules treat people and AI players differently (an acknowledgement only people must give, a choice the rules
  make for an AI seat), keep that flag per seat and update it in `onSeatChanged`. Release anything still owed by a
  seat that becomes an AI, so the game cannot wait forever for a phone that is gone.
- Whether a person is at the table or remote is not part of the rules' seat information; the UIs know it from
  `info.players` (`location`). Rules should not need it.
- Never pause, end or change a game because a player is away: the platform shows it and the people at the table
  decide. If the game truly cannot go on without someone (a team game whose partners must both act), answer
  `canContinueWithout` with `{ wait }` and the platform pauses for you.

## 7. AI players

`ai(view, seat, ctx, options)` → an intent, `null` (nothing to do now), or a promise of either.

- **It sees only the seat's view**, never the state: the same information a person in that seat has. If the AI needs
  more to plan (what it has seen so far), put it in that seat's view (e.g. an `observer` field only AI seats get), never
  other seats' secrets.
- **`ctx` here is not the rules' context:** it has `random()`, `randomInt()`, `signal` and `deadline`, no timers, seats or
  `now()`. `aiFallback()` gets the first two.
- **It is asked after every change**, for every AI player: answer `null` quickly when it is not this seat's turn. A
  newer change cancels an older question (`ctx.signal` is aborted and the answer is dropped; in a worker the thread
  is stopped instead, and `ctx.signal` never fires there).
- **Randomness:** `ctx.random()` / `ctx.randomInt()` (the AI's own stream, not the game's). The move itself is logged,
  so replay never runs the AI again.
- **Time:** answer synchronously for quick choices. For a search or a language-model call return a promise; the table
  keeps running. `ctx.deadline` (ms since the epoch) is when the table expects the move (`ai.timeoutSeconds`, default
  20). Past it, an AI that answers with a promise (or runs in a worker) pauses the game and the board offers
  **Play now**, which plays `aiFallback()`: a quick synchronous move (without one, the AI is asked again). A
  synchronous `ai()` in the host thread is not timed and holds the table while it runs: keep it quick. `"ai": { "worker": true }` runs `ai()` in a worker thread per AI player,
  with the view and options as plain data, so a long synchronous search never blocks the table.
- **Quiet intents** (section 10, *Talking to the game without a move*): an AI player may return one, e.g. to show its
  selection on the board; it is not its move, and it is asked again after the usual pause. Answer with the move then, or the AI
  player sends quiet intents forever.
- **Errors:** if `ai()` throws or its worker fails, the platform plays `aiFallback()` at once (nothing without one); a
  rejected AI intent is asked for once more after a pause.
- **Options** come from `ai.options` in the manifest, per AI player, e.g. `{ "key": "style", "type": "enum", "values":
  ["cautious", "bold"], "default": "cautious", "label": "Play style" }`. With `"random": true` (an enum with
  `values`), each new AI player gets one of the values at random instead of the default, picked by the table when the
  AI player comes to a table with the game chosen (or the game is chosen) and kept until changed (D-226); with the
  table rule *AI players get different play styles* (on by default, D-237) the pick leaves out values other AI players
  at the table have, while any are left. Simulations still use the default unless given. The board's settings window shows every AI player's option values beside its name (label and value on hover);
  a tap changes them, during a game from the AI's next move on.
- **The table's starting values** (D-392): the window that chooses a game shows *New AI players* for a game with AI
  options, one field per option and *Random* for a choice (`enum`), preset to your manifest's `random` or `default`.
  What the table picks there is how its new AI players of your game start, kept per game on the table; an exchange to
  an AI player and an away player's replacement start with it too, and AI players nobody changed by hand follow a
  change. So `default` and `random` are where a table starts, not what every AI player has: `ai()` always gets the
  AI player's own values in `options` (every option, the manifest's default for one it lacks), and the log's `start`
  record has them. Give every option a `label` and, for a choice, `labels`/`hints` in plain words: the group shows
  them as the AI player's own window does.
- **Pace:** the platform pauses about 0.8 s before an AI acts (`AI_DELAY_MS`), lets it move only once the table's
  board has shown everything so far (section 9), and phones get an AI's move once the board has shown it. Do not add
  artificial delays in `ai()`; let the board stage moves.
- **Simulations** (`"simulation": { "supported": true }`): AI-only games without a board, for testing and AI tuning;
  section 14 says how to run them, and `scripts/soak.ts` runs many of every built-in game. They must finish: make sure AI players always find a move or `null` that lets a
  timer move the game on.

## 8. The end of a game

`isOver(state)` returns `null` while the game runs, and at the end:

```ts
{
  text: "Ann and Cleo win with all eight marbles home after 14 rounds.", // one or two sentences
  highlights: { winners: ["Ann", "Cleo"], rounds: 14 },                  // machine-readable facts
  table: { columns: ["Player", "Captures", "Moves"], rows: [["Ann", 3, 41], ["Ben", 1, 39]] }, // optional
  awards: [{ id: "killer", icon: "💀", title: "The Killer", blurb: "Captured the most marbles.", seats: [0], value: "5 captures" }], // optional
}
```

- **`text`** is the result screen's headline and the log's result. Use `count` and `list` for natural texts.
- **`table`** (optional): per-player statistics, shown on the result screen and in the Awards and Results window. Put the
  player's name in the first column, so the platform can mark a seat that changed hands.
- **`awards`** (optional): the Awards and Results window's trophies. `icon` is one emoji. (Cut to fit: `title` 60 characters, `blurb` 140, `value` 40.) `mostAward(base, scores, value?)` and
  `leastAward(base, scores, value?)` build one from `[{ seat, score }]` and return `null` when nobody stands out: one
  player or everyone tied, and for `mostAward` also a best score of 0 or less. The platform drops awards that nobody or every player holds; in a game for one player an award is what that player earned, and is kept (list only the earned ones, as FreeCell does).
  **Offer 12 or more** (D-231): only those where someone stands out are shown, so a game needs many to have a few
  for every player at the end. There is no limit; the window shows them all.
- **The platform adds** each seat's final player (`players`), a moves-and-thinking-time table (`play`) read from the
  log, and two pace awards for people (*Quick Draw* and *Deep Thinker*; a game award with the id `quick-draw` or
  `deep-thinker` replaces the platform's). A seat another player took over during the game shows the last player's name
  with *; a note explains it. A move's time is the time the player had it in front of them (D-395): from the game's
  previous step, or from when their phone got it after the board had shown the moves before, without the time the game
  stood paused or their phone was away. The platform does not know whose turn it is: in a phase where several players
  move at once, each move still counts from the previous step, whoever made it. A game that needs exact per-player
  times (a chess clock) keeps them itself with `ctx.now()`. Your game needs no code for this.

The board keeps the game's final screen until someone taps **Awards and Results**, so the end can be seen. That
opens Awards and Results (`isOver`'s awards and table), whose *Done* leads to the results in the lobby; a game
without awards or a table shows **Show result** instead, straight to the results (D-216). If the board UI replays
moves (section 9), the button waits for it.

## 9. The board UI (`board.js`)

A plain ES module, loaded by the board page (no build step, no framework required). It draws the public view and
animates events.

```js
import { esc, html, playerColor, seatPlates, remainingMs, playSound, useStyles } from "/shared/board-kit.js";

export function mount(root, ctx) {
  useStyles("/games/my-game/board.css");
  // ctx: { gameId, assetUrl(path), act(seat, name, payload), skipTimer(id), store? }
  return {
    update(view, events, info) { /* draw boardView; animate events */ },
    destroy() { /* stop timers, remove listeners */ },
    whenIdle() { return Promise.resolve(); }, // optional: resolves once everything sent so far has been shown
    gesture(seat, data) { /* optional: a phone's live gesture, e.g. a card being slung (section 10) */ },
    settings({ info, setPrefs, confirm, remember }) { return []; }, // optional: the game's items in the settings window
  };
}
```

- **The surface** is 1920 × 1080 logical pixels, scaled to the screen; `root` covers it. Seats sit around the edges
  (`info.seatPositions`), so keep the middle for the game and the edges for seat plates (`seatPlates()` draws them
  with names, colours and whose turn it is).
- **Lists that scroll:** the table's screen is touched with fingers, and the browser's thin scrollbar is hard to hit.
  `touchScroll(element)` from the board kit gives an element that scrolls up and down a wide bar of its own and lets
  one finger or two drag the content, whichever way the board is turned; call it once: it follows the content when
  it is drawn anew. The platform's own windows use it.
- **Facing:** a game on the table's board faces `north` or `south` (the turn button switches), or any of the four
  edges with `"facing": "any"` (the corner arrows, D-227); remote boards turn to
  their player. **The platform turns nothing for you:** `root` stays as it is, so turn your drawing yourself, for
  `info.frontEdge` / `info.rotation` (degrees: south 0, west 90, north 180, east −90), e.g. `el.style.transform =
  "rotate(" + info.rotation + "deg)"` on a layer that fills `root`. A remote player at the east or west edge gets ±90, whatever
  `facing` says: what turns then has 1080 pixels across. Text should face the reader it is for; `info.seatPositions` has each seat's own angle (`rot`).
- **Styles:** the module draws into the platform's page, whose `/shared/theme.css` is loaded: use its colours (`--felt`,
  `--ink`, `--brass`, `--ruby`, `--jade`), fonts (`--display`, `--text`, `--mono`), `button.primary`, `.muted` and `.faint`, on the phone also
  `.card`. Nothing separates your CSS from the platform's: start your class names with the game's own prefix.
- **When something is wrong:** a module that can't be loaded (a syntax error, an import that doesn't exist) is replaced
  by the view as JSON, without a message. Open the module's address in the browser, or run `node --check` on it, and
  see the browser's console for errors after that.
- **Platform buttons:** the gear, the turn button, the *Advanced* button and (while anyone watches) the watchers'
  eye sit along the bottom edge from the bottom-left corner, up to about 300 px (from the bottom-right when
  `lobbyButton` is bottom-left); the *Lobby* button is in the manifest's `lobbyButton` corner. With `"facing": "any"`
  the four corner arrows (58 px, 32 px from each corner) stay too, and the *Lobby* button sits beside its corner,
  about 100–220 px along the edge. Keep those clear.
- **`update(view, events, info)`** is called with every change (and when `info` changes, with `events` empty). Make
  it cheap and idempotent: redraw from `view`, animate only `events` you have not shown yet.
- **`whenIdle()`** (strongly recommended if you animate): resolve when every event sent so far has been shown. The
  platform waits for it before an AI player moves, before phones see an AI's move, before the phones say who won (D-461), and before **Awards and Results**; the
  table's own board paces the game (remote boards don't), and after 20 s without an answer the platform goes on. Without
  it the platform assumes the board shows everything at once. Never let it wait forever (resolve when nothing is
  queued).
- **Moves on the board:** list intent names in `boardIntents`; `ctx.act(seat, name, payload)` sends one for a seat in
  `info.controlSeats` (people at the table on the table's board; a remote board only for its own player) and resolves
  with `{ ok, reason }`; a rejection is shown as a toast by the platform. The rules decide as for any intent.
- **A game played on the board:** a solo game can be played on the board alone, like the built-in FreeCell
  (`games/freecell`): every move is a board intent, the phone only says where the game is, cards are dragged with
  pointer events (`touch-action: none`), and the board turns to the player (`info.rotation`), so the pointer's place is
  turned back before it is used.
- **Skipping a wait:** list timer ids in `skipTimers`; `ctx.skipTimer(id)` fires it now when `info.boardControl` is
  true (not while the game is paused) and resolves with `{ ok, reason }`. Use it for a pause on a result ("Next hand").
- **Settings:** the object `mount` returns may have `settings({ info, setPrefs, confirm, remember })`: the board asks
  the game that runs on it, which knows its view and can act (*Settings: the table's and the game's* below says what
  belongs where). It returns items `{ type: "toggle" | "choice" | "swatches" | "button" |
  "text" | "number", label, value, options, onChange }`: a `choice` takes `options: [{ value, label, hint? }]` (a pulldown above three; the chosen option's `hint` shows under it),
  `swatches` takes `options: ["#rrggbb", …]`, a `button` shows `action` (or `label`) and calls `onChange()`, a
  `text` only shows its `value` (e.g. a board's seed), and a `number` shows its `value` and opens the board's number pad
  (digits, Clear, Enter; `min`, `max`), calling `onChange(n)`. Any other item may carry a `hint`, shown under its label. During a game the manifest's locked settings show no `hints`: the game's items say what a value means now. `setPrefs(patch)` stores display choices for this game (`info.prefs`: at most 20 keys and 4 KB; `null` removes one), never
  rules. `confirm(title, text, okLabel)` asks in the board's own dialog and resolves to `true` or `false`, for an item
  that ends or changes something (FreeCell's deal number).
- **Sound:** `playSound(info, name, make)` from the board kit plays only when the table's sound is on (`info.sound`). There
  are no sound files to ship: `make(audioCtx, t, out)` starts Web Audio nodes at time `t` and connects them to `out`, e.g.
  `playSound(info, "chip", (audioCtx, t, out) => ping(audioCtx, out, t, { freq: 2600, decay: 0.2 }))`. `name` is for the browser tests. Phones get no
  `info.sound`: there it always plays, so leave sounds to the board.
  A browser other than the table's kiosk plays it only after the board has been touched; the platform wakes it on the
  first tap and shows *Tap to turn the sound on* until then (D-195), so a game does nothing about it.
- **Performance:** the board may be a modest PC driving a large screen. Avoid endless CSS animations on large layers
  and rebuilding big SVG or DOM trees per frame; split static and moving layers, update only what changed, and move
  pieces with transforms or the Web Animations API (one animation along the whole path, not a step per frame).

### The board kit

`/shared/board-kit.js`, for boards and phones:

| Export | What it does |
| --- | --- |
| `seatPlates(layer, info, extra?, opts?)` | Every player's plate at their seat, turned to them: call it in each `update`. `extra(seat, player)` returns HTML for a second line (a score); `opts.active` is the seat whose plate glows. Style `.kit-plate`, `.kit-name`, `.kit-extra`. |
| `playerColor(info, seat)`, `inkOn(color)`, `contrast(a, b)` | The player's colour; dark or white text for a background (`INK_DARK`, `INK_LIGHT`); WCAG contrast. |
| `remainingMs(info, id)` | Milliseconds left of a timer, or `null` when it isn't running. Ask again a few times a second for a countdown. |
| `esc(text)`, `html(markup)`, `svg(tag, attrs, parent?)` | Text made safe for HTML (names are typed by players: always); an element from markup; an SVG element. |
| `useStyles(href)` | Loads a stylesheet once. |
| `playSound(info, name, make)`, `ping(audioCtx, out, t, opts?)`, `audio()` | A sound effect; a struck tone to build them from; the page's audio context. |
| `touchScroll(element)` | A list that scrolls under a finger, whichever way the board faces. |
| `localFrame(element)` | A function `(dx, dy) → { x, y }` that turns a pointer's movement on the screen into the element's own pixels, for dragging on a turned and scaled board. |
| `W`, `H`, `ROT`, `seatPositions(edges)` | 1920, 1080, each edge's angle, and the places `info.seatPositions` has. |
| `seatName(edges, seat)`, `seatTitle(edges, seat)` | "southwest", "Southwest seat", with `info.seatEdges` (players never see seat numbers). |
| `copyText(text)` | Copies to the clipboard, also without HTTPS. |

The other exports are the platform's own.

### Settings: the table's and the game's

The gear on the board opens one window. What is in it comes from three places, and a game only writes the last two.

| | Whose | Set | Kept |
| --- | --- | --- | --- |
| **The table's settings**: sound and volume, fullscreen, the pointer, the screensaver, player colours, the table's rules (an away player replaced by an AI, AI play styles) | the platform's | on the board, any time | by the platform (the table, or this screen's browser) |
| **The game's settings**: `settings` in the manifest (section 4): how long, how many points, a variant, a house rule | the game's, drawn by the platform | on the board before the start; locked while the game runs | by the platform, per game: the next game begins with what the last one used |
| **The game's own items**: what `settings()` returns: display choices, things to do (*Deal number*, *Connect again*), a rule that may change during a game | the game's | on the board during the game | display choices with `setPrefs`; a manifest setting with `remember`; anything else in the game's data (section *Data the game keeps on the table*) |

- **A game stores nothing of the table's settings and draws none of them.** It reads what it needs from `info`
  (`info.sound`, `info.rotation`, `info.prefs`) and uses the kit (`playSound`, `seatPlates`).
- **Rules go in the manifest.** A setting there reaches `setup(ctx, settings)` and the log, shows in the lobby and on
  the phones' Rules sheet, and is remembered by the table without the game doing anything. A setting with
  `"random": true` (a seed) is drawn anew for every game and not remembered.
- **`settings()` belongs to the running game.** Put it on the object `mount` returns: it then has the view, `ctx.act`
  and `ctx.store` at hand. (A function `settings` exported by the module is still asked when no game is mounted, and
  by tables with an older platform; a game needs no file-level variable to reach its running game any more.)
- **Looks are prefs, not rules.** `setPrefs({ theme: "night" })` keeps a display choice for this game on the table;
  boards and phones get it as `info.prefs`. It never changes what the rules do, and it is not in the log.
- **A rule that may change while the game runs** is still a manifest setting, so that the table can begin the next game
  with it. Its item names the setting, acts, and asks the table to remember it:
  `{ type: "toggle", setting: "takeBack", label, value: view.takeBack, onChange: async (on) => { if ((await ctx.act(seat, "rule", { takeBack: on })).ok) remember({ takeBack: on }); } }`.
  The locked row of that setting is left out while the item is there. FreeCell's house rule is the example.
- **A choice worth seeing: pictures** (D-373). A choice (`enum`) with `pictures` is not a pulldown: the board shows the
  value chosen as a button with its picture, which opens a window of cards, one per value, each with its picture, its
  name (`labels`) and a short detail (up to 80 characters, such as a map's size). A tap on a card picks it and closes
  the window; ✕, Escape or a tap beside it close it without a change. The window starts facing the edge the board's
  windows face, and its four turn buttons turn it to read from any edge of the table; it scrolls for one or two
  fingers, with the wide bar, when the cards don't fit. It follows the settings' rules: only before the start (then the
  row is locked, and an open window goes), only while the setting applies (`when`), not on a board that may only watch.
  `image` is a path in the game's `assets/` folder; draw the pictures from the game's own data (a script, with a test
  that they are current) rather than copying them from elsewhere. A value without an entry is a card without a picture
  (a "Random" choice); `{}` gives the window without pictures.

  ```json
  { "key": "garden", "type": "enum", "label": "Garden", "default": "Random",
    "values": ["Random", "Rose Court", "Long Walk"],
    "pictures": {
      "Rose Court": { "image": "assets/gardens/rose-court.svg", "detail": "1 bed · 8 × 8" },
      "Long Walk": { "image": "assets/gardens/long-walk.svg", "detail": "2 beds · 16 × 8" } } }
  ```
- **Groups of settings** (D-436). A game with settings for different ways of playing, such as one player alone and a
  table of four, can put them in groups: `group: { "id", "title", "note"? }` on the first setting of a group starts it,
  and it runs to the next group, in the manifest's order. A later setting may name its group again by its `id` (or the
  same object), which the table checks; settings before the first group stay at the top without a heading. The window
  that chooses the game, the board's settings and the phone's Rules sheet (*At this table*) show each group's `title`
  as a heading where it starts, with a line between groups; the `note` (up to 300 characters) shows under the heading
  where the settings are set. A group's `id` (a word) and `title` (up to 60 characters) each belong to one group, and
  its settings stay together. A heading goes when none of its settings applies (`when`). AI options have no groups:
  the window's own *New AI players* group follows the game's.

  ```json
  "settings": [
    { "key": "layout", "type": "enum", "values": ["turtle", "pyramid"], "default": "turtle", "label": "Layout",
      "group": { "id": "solo", "title": "Solo", "note": "One player alone at the board." } },
    { "key": "claimSeconds", "type": "int", "min": 3, "max": 20, "default": 5, "label": "Time to claim a discard",
      "group": { "id": "multi", "title": "Multiplayer" } },
    { "key": "turnSeconds", "type": "int", "min": 0, "max": 60, "default": 0, "label": "Time per turn", "group": "multi" },
    { "key": "seed", "type": "int", "min": 0, "max": 999999, "default": 0, "random": true, "label": "Deal number",
      "group": { "id": "general", "title": "General" } }
  ]
  ```

  A table with an older platform ignores `group` and lists the settings as before.
- **The developer settings** (the tools button › Advanced) are the platform's: games without a player at the table,
  play from the board, the Game Viewer, simulations. A game may add what helps to look inside it (how the spaces of a
  map are connected): a `toggle` or `button` item of `settings()` with `developer: true` shows there while the game
  runs on the table's own board, and not behind the gear (D-459). Nothing a player needs belongs there. A table with
  an older platform shows the item behind the gear.

### Badges on seat plates

A **badge** is a small tab on a player's seat plate that names something lasting about that player: *Winner* at the
end, and later perhaps *Dealer*, *Leader* or *Last round*. It is a convention, not platform code yet (D-235): a game
that wants one draws it on its own seat plates, following these rules, so every game's badges look and behave alike.
The platform will take it over (an option of `seatPlates()`) once a second game needs one.

- **Where:** on the plate's top edge (the edge toward the middle of the board), near its right end: 22 px from the
  right, sticking out 18 px above the plate. It belongs to the plate, so it turns with it and faces the player.
- **How it looks:** one word, with a small inline SVG icon before it if it helps (a trophy for *Winner*); 13 px bold
  system font, dark ink (`#1b1407`) on a filled tab; top corners rounded 10 px, bottom 4 px; a small shadow. Gold
  (`#ffd23f`) is for *Winner* only; other badges use the brass of the board's titles or the player's own colour.
- **At most one** per plate. If two apply, show the one that matters more now.
- **From the view, not from events:** draw it from the board view (for example the winner's seat in the final view),
  so a reloaded board, a remote board and the game's last screen show it too.
- **Keep clear of it:** anything the game draws near a seat plate (boxes, scores, logs) stays at least 6 px from where
  a badge would be, in every facing, also on plates that don't carry one yet. Test it by putting a badge on every plate
  and checking for overlaps in each facing.
- **Not on the lobby's plates:** badges are part of a game, and the lobby's seat plates are the platform's.

```css
/* A badge: inside the plate (position: absolute), so it turns with it. */
.my-badge { position: absolute; top: -18px; right: 22px; display: flex; align-items: center; gap: 5px;
  padding: 3px 10px 2px; border-radius: 10px 10px 4px 4px; background: #ffd23f; color: #1b1407;
  font: 700 13px system-ui, sans-serif; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5); }
.my-badge svg { width: 15px; height: 15px; }
```

With `seatPlates(layer, info, extra)`, return the badge from `extra(seat)`: `.kit-plate` is positioned, so the badge
places itself on the plate.

### `info` on the board

| Field | Meaning |
| --- | --- |
| `players` | Everyone in the lobby or the game: `{ id, name, kind: "human" \| "ai", location: "local" \| "remote", seat, connected, ready, color, aiOptions? }`. |
| `seatColors` | Always empty since a running game keeps all its players; kept so older UI code still works. Use `playerColor(info, seat)` for a seat's colour. |
| `seatEdges`, `seatPositions` | By seat number: its edge; its place on the surface, `{ x, y, rot, edge }` (the plate's middle and the angle that faces the player). Empty seats are in them too. |
| `frontEdge`, `rotation` | Which way the game faces on this board. |
| `controlSeats`, `boardControl` | Seats this board may act for; whether it may use table controls. |
| `settings`, `prefs` | The game's settings for this game; display choices. |
| `timers`, `now`, `receivedAt` | Timer deadlines in host time, the host's clock when the message went out and when it arrived: `remainingMs(info, id)` gives a countdown. A timer waiting for the board (D-396) is not listed; `update` is called again (`events` empty) when it starts. |
| `over` | The game has ended. |
| `aiThinking` | AI players thinking for more than a moment: `{ playerId, seat, since, deadline }`. |
| `sound` | Sound effects on. |

## 10. The phone UI (`deck.js`)

```js
export function mount(root, ctx) {
  // ctx: { gameId, seat, send(name, payload) → Promise<{ ok, reason? }>, gesture(data), toast(text), vibrate(ms), assetUrl(path), store? }
  return { update(view, events, info) { … }, destroy() { … } };
}
```

- **The phone during a game** has a slim tab bar at the top (the player's own tab and the game's tab, about 60 px);
  the game's module gets the rest of the screen. Design for 360 px wide and for short screens (an iPhone with its
  toolbars shows about 400 × 680). Large touch targets.
- **`ctx.send(name, payload)`** submits an intent and resolves with `{ ok, reason }`; a rejection is shown to the
  player as a toast by the platform. For the manifest's `quietIntents` it sends the newest of each name only (*Talking
  to the game without a move* below), and any other intent goes after the quiet ones still waiting (D-408).
  `ctx.toast(text)` floats a message over the top of the screen for 3 s; `ctx.vibrate(ms = 40)` buzzes, where the
  browser can (not on an iPhone). By itself the phone vibrates only for a view with `myTurn` that comes without events,
  so buzz for a new turn yourself if the game wants that.
- **`update(view, events, info)`** is called with every change, and again when `info` or the lobby changes, then
  with `events` empty (as on the board): each message's events come once. It may come while
  a finger is on the screen: rewrite only what changed.
- **Scrolling:** `root` grows with its content and the page scrolls; no `touchScroll()` needed.
- **`myTurn: true`** in the seat's view brings the game's tab forward when it becomes true.
- **Staging:** phones get an AI player's move once the board has shown it; then `info.shownOnBoard` is true. Apply such
  updates at once rather than animating the move again.
- **Facing:** `info.viewEdge` (the edge this player looks from) and `info.boardEdge` (the edge the board's game faces)
  let a phone turn a map the way the player sees the table.

### Slinging things from the phone to the board

A player can push a card (a die, a token…) up and off the top of their phone and see it come onto the board at their
seat (D-189). The platform does the gesture and the animation; the game draws the thing, says where it lands and what
the move means. The test game `games/card-sling` is the smallest example; Last Card in minor-games a full one.

- **Live gestures:** `ctx.gesture(data)` on the phone sends a small JSON object (at most 512 characters as JSON) to every board,
  local and remote, where the game's `gesture(seat, data)` hook gets it. No rules run, nothing is logged or replayed,
  nothing reaches other phones; only the sling's own fields reach the boards (`id`, `f`, `x`, `a`, `end`, and `item` as a flat object of
  at most 12 short strings (40 characters), numbers and booleans; D-202), so draw an `item` only through code that accepts known values; the
  host drops gestures while no game is active (also while paused), from players without a seat, and more
  than one per 8 ms from a phone. The move itself is still an intent.
- **On the phone,** `slingDeck(area, ctx, opts)` from `/shared/sling.js` makes every element with `data-sling="<id>"`
  in `area` draggable. `area` clips its content; its top edge is where things leave the phone. Letting go with half
  of it out (`threshold`), or a flick (`flick`, an upward speed, 0.8 px/ms by default), calls `onSling(id, { direction, x, aim })`, where the game sends its intent and returns
  whether it was accepted; `direction` (`"left"`, `"middle"`, `"right"`) says where the flick went; `x` (−1 at the
  left corner … 1 at the right) is where the thing's middle left the top edge, and `aim` the same with the flick's
  sideways speed added, both clamped and rounded to hundredths (D-439). A game that lands things more left or right
  sends `aim` in its intent and checks it in the rules like any payload (Card Sling lands a card `aim` × 300 px along
  the player's edge from the pile's middle, so their left is their left whichever edge they sit at). `canSling(id)`
  returning false or a reason lets the thing peek out and bounce back (a reason shows as a toast). `line()` (a page height, e.g. the bottom of
  a status box) lets players play a thing by letting go above it, toward the middle, without pushing it all the way
  off; above the line, the thing and `area` have the class `sling-armed`. The thing leans with sideways movement
  (`tilt`), and the board shows the same angle. `reveal: "move"` (default) shows the board only the back while
  dragging; `"drag"` sends `item(id)`, so the board shows the face at once. `receive(el, { delay? })` lets a drawn
  thing come in at the top, after the board has thrown it (timed by `speed()`); `busy()` is true while something is
  dragged or on its way out (re-render after); call `sling.destroy()` in your own `destroy()`.
- **On the board,** `slingBoard(root, { render, size, speed, spread })` draws what comes in at each seat's edge of the board,
  above the seat plates, and the flights. Pass gestures on with `sling.gesture(seat, data)` and keep `sling.info(info)`
  current in `update`. When the move's event arrives, `sling.fly(seat, { id, item, to })` flies the thing face up from
  where the drag left it (or from the seat, for AI players) to `to = { x, y, angle, scale? }`, and resolves when it lands;
  `sling.toSeat(seat, { item?, from })` throws one to a seat (a drawn card; no item: its back), where it slips off the
  edge. `render(item, { back })` returns the thing's markup at `size` (default 120 × 180, a card); `spread` (160 px)
  is how far the phone's sideways position moves it along the edge; `sling.edgeAt(seat)` gives `{ x, y, rot }`; `speed()` multiplies every duration (1 = normal, 2 = twice as slow; offer it as a
  board setting); `sling.flight(markup, from, to)` flies anything between two poses; `sling.destroy()` in `destroy()`.

### Talking to the game without a move

Sometimes the phone should tell the game what the player is doing without making a move. In Copper Pipes the player
picks a fitting on the phone and turns it before laying it; when the turn time runs out, the table should lay *their*
fitting, turned the way they left it, not one an AI player would have chosen. Or a tap on the phone lights something
at the player's seat on the board, or plays a sound there. For this a game lists **quiet intents** in its manifest:
intent names that are not moves (D-403).

```json
"quietIntents": ["select"]
```

- **Sending.** As any intent: `ctx.send("select", { fitting: 3, turns: 1 })` on the phone, `ctx.act(seat, name, payload)`
  on the board (the name in `boardIntents` too), or an intent `ai()` returns. There is no flag: the platform knows them
  by their name. The phone's `ctx.send` sends one at a time per name, at most every 100 ms; one sent meanwhile waits,
  and a newer one takes its place, so the last selection wins (the replaced call resolves `{ ok: true, replaced:
  true }` without being sent). So send the whole selection every time (`{ fitting: 3, turns: 2 }`), not a change
  ("turn once more"), and show it on the phone at once, without waiting for the answer.
- **The rules** get them in `onIntent` like any intent. They may accept and change the state, with events, or refuse
  (the phone shows the reason, and nothing changes). Any seat may send one at any time while the game runs, not only
  the one whose turn it is, if the rules accept it; like moves, none go while the game is paused or held. Keep what
  matters in the state (each seat's selection), in the views (the player's own; the board view if the board shows it),
  and use it where it counts: in `onTimer` when the turn runs out, or in the move that follows.
- **Logged and replayed exactly**, like any intent: the record has `quiet: true`, refused ones too. Consecutive ones of
  the same name from the same seat share one record: the table keeps the latest record back for up to a second and
  lets the next one take its place when that one alone, from the state before the first, gives the same state, with no
  randomness drawn and no timer set in either. So a player turning a fitting 200 times leaves about one record a
  second, and replay is exact by construction. A selection that sets a value (the last one wins) shares records; a
  toggle or a counter, or one that draws randomness or sets a timer, gets a record each time. A game does nothing for
  this, but prefer setting a value over toggling one, and keep randomness and timers out of quiet intents.
- **They are not moves:**

| | What a quiet intent does there |
| --- | --- |
| Statistics (D-140, D-395) | Not counted as a move. A move's time runs from the step before, as if the quiet intents had not been. |
| AI players | Someone else's quiet intent doesn't restart the AI players' pause or thinking, so a player turning a fitting never holds them up. An AI player that sends one is asked again, for its move. |
| The board's pacing (D-141, D-143, D-396) | The board gets it at once, with no number to answer: AI players don't wait for the board to show it. A phone still waiting for the board to show an AI player's move gets it right after that move, in order; it doesn't let the game's clock go on early. |
| Turn timers | Untouched, unless the rules set or clear them. |
| Game Viewer and the move list | A faint row marked *not a move*, without a number, left out by *Moves only*; `describe` gets `step.quiet`. `run.json` counts them apart (`counts.quiet`). |
| Too many | A bucket of their own per connection, the size of the moves' (40 at once, then 20 a second), so they never use up a player's moves. |

A sketch, Copper Pipes' selection used when the time runs out:

```ts
// rules.ts
onIntent(state, seat, intent, ctx) {
  if (intent.name === "select") {                       // quiet: any seat, any time
    const { fitting, turns } = intent.payload as { fitting: number; turns: number };
    if (!state.hands[seat].includes(fitting)) return { reject: "That fitting is not in your hand" };
    return { state: { ...state, selected: { ...state.selected, [seat]: { fitting, turns: turns % 4 } } } };
  }
  if (intent.name === "lay") { /* the move: as before */ }
  return { reject: "Unknown move" };
},
onTimer(state, id, ctx) {
  if (id !== "turn") return { state };
  const own = state.selected[state.turn];               // the player's own selection, if they made one
  return lay(state, own ?? quickChoice(state, ctx), ctx);
},
```

```js
// deck.js: a tap selects, another turns; the phone shows it at once, the game hears the whole selection
el.addEventListener("click", () => {
  sel = sel?.fitting === id ? { fitting: id, turns: (sel.turns + 1) % 4 } : { fitting: id, turns: 0 };
  draw();
  ctx.send("select", sel);
});
```

A lamp on the board that a phone lights, with a sound: list `"light"` in `quietIntents`, toggle `lit[seat]` in
`onIntent` with an event `{ name: "lamp", data: { seat, on } }`, draw `lit` from the board view, and play the sound for
the event with `playSound(info, "lamp", …)`. The built-in test game `games/lamps` (`SHOW_TEST_GAMES=1`) does both: a
colour picked and a lamp lit from the phone, the lamp also tapped on the board, the picked colour placed when the turn
time runs out. An older table, before D-403, ignores `quietIntents` and treats them as moves: the game still plays,
only the statistics and the pacing count them.

### `info` on the phone

| Field | Meaning |
| --- | --- |
| `seat`, `me` | This player's seat and their entry from `players`. |
| `players`, `seatColors`, `seatEdges` | As on the board. |
| `viewEdge`, `boardEdge` | How this player sees the board. |
| `settings`, `prefs`, `timers`, `now`, `receivedAt`, `over`, `aiThinking` | As on the board. |
| `shownOnBoard` | This update's moves have been shown on the board already. |

### Data the game keeps on the table

Favourites, saved configurations, the last chosen instrument: what should still be there in the next game. A game
whose manifest says `"storage": true` gets `ctx.store` in `board.js` and in `deck.js`. The data lives on the table's
own computer (one JSON file per game in the Table Host's data folder), works without the Game Table service, is never
uploaded, and is **shared by everyone at that table**: it belongs to the table, not to a player or a phone.

```js
const favs = (await ctx.store?.get("favourites")) ?? [];        // an entry, or undefined; throws if the table can't be asked
await ctx.store.set("favourites", [...favs, preset]);            // → { ok, reason? }; null removes the entry
const stop = ctx.store.onChange((key, value) => { … });         // another screen changed it; key null: read everything again
await ctx.store.keys();  await ctx.store.all();                  // the keys; everything as { key: value }
```

- **JSON only**, under keys such as `favourites` or `configs` (a letter, then letters, digits, `.`, `-`, `_`; up to 64
  characters): 64 entries per game, 48 KB an entry, 256 KB in all. No audio, no images. A refused `set` says why.
- **Who writes:** the table's board, and the phones of players with a seat. A remote player's board reads only.
- **A read can fail** (the screen is not connected to the table just now): `get`, `keys` and `all` throw then, so
  that "nothing there" and "could not ask" never look alike. Catch it and ask again later; never write what you
  would have written for an empty store. A `set` that fails returns `{ ok: false, reason }`: keep the change and try
  again, or tell the player.
- **`onChange` is for others' changes:** the screen that made a change is not told of it again. With `key` `null`,
  read everything again: the data was imported or deleted, or this screen was away from the table for a moment and
  may have missed changes.
- **The rules never see it.** `rules.ts` stays deterministic and replayable: what the rules need from the store, the
  board or a phone sends as an intent (a chosen preset, a configuration), and it is logged like any move.
- **`ctx.store` is missing** on a table whose platform is older than this, and in a game without `storage`: write
  `ctx.store?.…` and fall back to doing without, so the game still plays there.
- **Keep your own format in step:** the store is per game id, across versions. Read old shapes, or keep a version
  number in an entry of your own.
- The table's people manage it under *Advanced › Game data*: export to a file, import, delete. After an import or a
  delete `onChange` is called with `key` `null`.
- `localStorage` on a phone is still right for what belongs to that one phone (a hint already shown).
- The game's display choices (`prefs`, `setPrefs` in the board's settings) are kept in the same file and survive a
  restart of the table too.

In tests, `ctx.store` is a small object: pass your own with `get`, `set`, `keys`, `all` and `onChange` over a `Map`.

## 11. Rules for players (`how-to-play.md`)

Every phone has a **Rules** button while the game is chosen or running; it shows this file in a sheet, with the
table's settings (by their manifest labels) on top.

- Start with a one-sentence goal, then `## In short` with two to five bullets (the tests require it), then details.
- Name every setting by its manifest `label`.
- A small, safe Markdown subset (`/shared/markdown.js`): `#`, `##`, `###`, paragraphs, `-` and `1.` lists (one
  level), `**bold**`, `*italic*`, `` `code` ``, `> tip`, `---`, simple tables, `https` links, and images from
  `assets/` (`![alt](assets/board.svg)`: SVG, PNG, JPEG, WebP, GIF). Everything else shows as plain text.
- Write for a 360 px phone: short sentences, short tables, illustrations 360–720 px wide.

## 12. Logs, replay and the Game Viewer

- The host logs the seed and every input (intents, accepted or refused, timer firings, seats joining or changing
  hands) with its game time. `replay()` rebuilds the game from that, and the host checks every finished game this way.
  A game that does not replay exactly has a bug: usually randomness or time outside `ctx`, or a mutated input state.
  Quiet intents (D-403) are inputs too, marked `quiet`; consecutive ones that set the same thing share a record
  (section 10, *Talking to the game without a move*).
- Every log records its format (`logFormat` in its start record, `LOG_FORMAT` in `packages/protocol`; D-355). Logs from
  before the log change of 30 November 2026 have none: the table keeps and lists them as files, but never replays,
  verifies or shows them in the Game Viewer, with the same note for
  every game. So a game needs no code for old logs or saves: no stand-ins for state fields that older versions lacked,
  no settings kept only for old logs, no `onSeatLeft`. Games never read `logFormat`; a change to a game's state shape
  needs nothing but a new version.
- Each log is a zip with `game-001.jsonl` (records), `game-001.moves.jsonl` (readable rows) `run.json`, the final state and a `README.md`
  (`apps/table-host/src/log-format.md`). `node scripts/game-log.ts <zip>` reads one from the command line (`info`,
  `moves 40-45`, `move 43` with the state before and after); `--games DIR` adds game folders from other repositories.
- **`describe(step)`** (optional) says what a step meant, for the Game Viewer on the board, the move list and readers
  of logs. `step` has `kind` (`intent`, `timer`, `seatJoined`, `seatChanged`), `seat`, `intent` and `by`
  (`human`, `ai`, `board`), `quiet` (one of the manifest's `quietIntents`, D-403), `timer`, `accepted`, `reason`, `events`, `names` (seat → name) and the state `before` and
  `after`. Return `{ text, columns?, details?, steps? }` or `null` for the generic line: `text` without the player's
  name ("plays a Seven: 4 steps for marble 3"); `columns` for the manifest's `viewer.columns`; `steps` for things that
  happened within the step for other seats (`{ seat?, text, auto? }`). Pure, and only used after the game.

## 13. Versions

A game's `version` is `YYYY.MM.DD.N` (America/Chicago date; `N` counts that day's versions from 1). It changes when,
and only when, something in the game's folder changes (rules, UI, styles, assets, rules for players, the manifest), in
the same pull request. Platform changes never change it. `node scripts/check-game-versions.ts --base origin/main
--fix` sets it for you (in a game repository of your own: `node .games-service/scripts/check-game-versions.ts --base
origin/main --fix`); the pull request checks enforce it.

## 14. Testing

Tests use Vitest and run against the real host code.

- **Rules:** `tests/harness.ts` in this repository loads a game folder and runs it on the real runtime with virtual
  time: `const { rt, clock } = start(await loadGame("my-game"), 3, settings, seed)` (three seats: Ann, Ben, Cleo); drive it with `rt.submit(seat, intent, "human")`,
  `clock.advance()` (fires due timers) and `rt.seatChanged(seatInfo)`, read `rt.view(seat)`, `rt.boardView()`,
  `rt.state`, `rt.over` and `rt.summary`, and check `expect(expectReplay(game, rt)).toBe(true)` once the game has ended. `submit` takes
  `{ name, payload }` and returns `{ ok: true }` or `{ ok: false, reason }`; `rt.aiIntent(seat, createRng(1))` is the move a synchronous
  `ai()` would make. Section 17 has a whole test.
- **Simulations:** AI-only games on a running table, replayed and checked, with the table key (`TABLE_KEY`; with
  `scripts/local-table.sh` it is in `~/.gametable-local/table-key`): `curl -H "X-Table-Key: $KEY" -X POST
  localhost:8080/api/v1/simulation -d '{"gameId":"my-game","players":4,"games":50,"seed":1}'`. `endReasons` should be all
  `finished` (`terminated` is a game where nobody could move and no timer ran) and `verified` `true`. On the board: *Advanced › Simulation…*.
- **Host:** `tests/helpers.ts` starts a real Table Host (`testHost()`) with fake phones (`joinDeck(name)`,
  `deck.request("game", "intent", …)`, `deck.waitView(…)`) and the board API (`t.ok("POST", "/game/start")`).
- **A table on your computer:** `scripts/local-table.sh` (macOS or Linux, Node 26, no containers) starts a Table
  Host from this repository and opens the board; phones join with the QR code (D-188): from anywhere while the table
  is connected to the live service (D-405), on the same WiFi only with `--offline` or `CLOUD_URL=` (the board then
  says "Local network only"). It first
  brings the checkout up to the latest `main`; `--branch NAME` runs another branch (`production`, a feature branch),
  `--no-pull` runs the checkout as it is. `--extra ../my-games` adds the games of another checkout, so you can play a
  game from your own repository before it is released (any folder with a `games/` folder in it will do, Git or not); start it with `CLOUD_URL=` to leave the live service out (it
  would otherwise also install its own extra games). `--all-games` adds every checkout with games beside this one
  (updated like it unless `--no-pull`), and `--offline` leaves the service and its console out: `--offline --all-games`
  plays every game you have checked out at a table of its own (D-247). `--code ABCD-EFGH` connects the table to a game service with an
  access code. The table keeps its identity and key in `~/.gametable-local`. To see the board on an iPad or a TV
  while the table runs on your computer, use the board's settings › *Board on another screen…* (a QR code and link
  for any screen on the same network, D-190); on that screen, settings › *Back to the table's computer* hands it back
  to your computer's board window, which takes it over by itself (D-389). A table in Docker instead:
  [`docs/runbooks/local-docker.md`](https://games.skylar.technology/docs/local-docker.md). On Windows 11, for playing rather than developing:
  `scripts/windows/game-table.ps1` downloads the released games and starts a table without the service
  ([`docs/runbooks/windows.md`](https://github.com/klaushofrichter/games-service/blob/main/docs/runbooks/windows.md), D-255). Packages for Windows, macOS and Linux, for players
  rather than developers: [`docs/install/`](https://github.com/klaushofrichter/games-service/tree/main/docs/install) (D-256).

  ```
  scripts/local-table.sh                                   # latest main, against the live service
  scripts/local-table.sh --branch my-feature               # a branch
  CLOUD_URL= scripts/local-table.sh --extra ../my-games    # your own games, no service
  scripts/local-table.sh --offline --all-games             # every checked-out game beside this one, no service;
                                                           # the board says once which checkouts and branches (D-251)
  scripts/local-table.sh --force-port                      # stop what holds port 8080 (or PORT) and use it; without
                                                           # it a port in use moves the table to the next free port (D-421)
  ```

  After a change to `board.js`, `deck.js` or a stylesheet, reload the page; after one to `rules.ts` or the manifest,
  restart the table.

- **By hand, without a phone:** *Developer settings › Play from the board* on the board (the tools button) (or `BOARD_DECK=1`) puts one
  player's deck beside the board, as on a remote player's page, so you can play your game at one screen with AI players
  (D-175). Only one person plays at the table meanwhile, since the deck is private: it can't be switched on while
  someone is at the table with a phone (remove them first), and no phone joins while it is on (D-397); remote and AI
  players can still join.
- **Browser:** `scripts/e2e/` drives a board and phones in Chromium with Playwright; `common.py` has the helpers. The board
  control API (README) sets a game up without tapping: `/ai`, `/game/select`, `/game/start`.
- What every game should test: a whole game to the end with AI players or scripted moves, that it replays exactly,
  that a seat's view never contains another seat's secrets, that illegal intents are rejected with a reason, an
  exchange mid-game (`onSeatChanged`) if the game keeps names, and `how-to-play.md` (the `rules.test.ts` checks run on
  every game folder in this repository).

## 15. A game repository of your own

Games can live in their own GitHub repository (private or public). The service fetches its `games/` folder as one
bundle, and an administrator ticks the repository for the tables that should get its games. [`klaushofrichter/extra-games`](https://github.com/klaushofrichter/extra-games) is a working
example of everything below: copy its `scripts/games-service.sh`, `games-service.ref`, `tsconfig.json`,
`vitest.config.ts`, tests and CI workflow.

```
my-games/
  games/<id>/…              one folder per game, exactly as in section 3
  package.json              "type": "module"; vitest and typescript to test with, nothing the games need to run
  games-service.ref         the games-service branch, tag or commit the games are tested against (e.g. "main")
  scripts/games-service.sh  clones games-service at that ref into .games-service/ (git-ignored) and installs it
  tsconfig.json, vitest.config.ts   map "@game-table/sdk" to .games-service/packages/sdk/src/index.ts
  tests/                    helpers from .games-service/tests/helpers.ts, and a small harness.ts of your own that
                            loads your games/ on .games-service's runtime (copy extra-games' tests/harness.ts)
```

- Rules import `@game-table/sdk` by name. The host maps it to its own SDK, so the same code runs on every table.
- A game id must not be a built-in game's or another repository's.
- **Limits of a bundle:** 1000 files, 5 MB a file, 20 MB in all; file and folder names of letters, digits, `.`, `-` and `_` (up
  to 100 characters); at most six levels, `games/` and the file counted (`games/<id>/assets/a/b/file.svg`). One file
  beyond that and the service refuses the whole repository. Names that start with a dot are left out.
- Test against games-service `main` regularly (a weekly scheduled check is a good idea): platform changes show up
  there first.
- An optional hook a game uses must be one the tables have. New hooks are optional, so an older host simply does not
  call them; do not import SDK names that older hosts do not export.
- Add the repository to the service: an administrator adds `owner/name` and a branch in the console (or in
  `deploy/game-repos.json` by pull request), and gives the service read access to a private repository.

## 16. Checklist before a pull request

- [ ] `manifest.json` validates; `version` bumped for any change in the folder.
- [ ] Rules use only `ctx.random()`, `ctx.randomInt()` and `ctx.now()` for chance and time; no input state is mutated.
- [ ] Every intent is checked (turn, phase, payload) and rejections have a sentence for people.
- [ ] `view(state, seat)` holds no other seat's secrets; `boardView` holds nothing private.
- [ ] `isOver` returns a summary with a readable `text`; `table` has the player's name first; 12 or more awards.
- [ ] Names kept in the state are updated in `onSeatChanged`; nothing about leaving, replacing or timeouts is
      implemented by the game.
- [ ] AI players answer `null` quickly when it is not their turn and only read their view.
- [ ] The board UI animates events, keeps the corners clear, and implements `whenIdle()` if it replays moves.
- [ ] The phone UI fits 360 px wide and about 400 × 680, sends intents with `ctx.send`, and uses `myTurn`.
- [ ] `how-to-play.md` starts with the goal and `## In short`, and names settings by their labels.
- [ ] Tests: a whole game, exact replay, private views, rejections, an exchange mid-game.

## 17. A complete small game

*High Card*, whole: secret hands, a turn timer, an AI player, a board and a phone. Every file is below, and the tests
of this repository run it (`tests/developer-docs.test.ts`), so it works as written. It is the minimum, not the
measure: section 2, *What a game needs*, says what a finished game adds.

```
my-games/                    your repository, or any folder
  games/high-card/
    manifest.json  rules.ts  board.js  deck.js  how-to-play.md
games-service/               git clone https://github.com/klaushofrichter/games-service
```

`games/high-card/manifest.json`

```json
{
  "id": "high-card",
  "name": "High Card",
  "version": "2026.12.25.1",
  "sdk": "^0.1",
  "description": "Everyone plays a secret card in turn; the highest takes the trick.",
  "players": { "min": 2, "max": 6 },
  "turnModel": "sequential",
  "seatLayouts": [2, 4, 6],
  "edges": ["north", "south", "east", "west"],
  "settings": [
    { "key": "cards", "type": "int", "min": 3, "max": 9, "default": 5, "label": "Cards in a hand" },
    { "key": "turnSeconds", "type": "int", "min": 0, "max": 60, "step": 5, "default": 30, "label": "Seconds per turn (0 = no limit)" }
  ],
  "ai": { "supported": true },
  "simulation": { "supported": true, "headless": true }
}
```

`games/high-card/rules.ts`

```ts
import { count, defineGame, list, mostAward, type GameContext, type GameEvent } from "@game-table/sdk";
import { shuffle } from "@game-table/sdk/cards";

interface Played { seat: number; card: number }
interface State {
  order: number[]; // the seats in the game; their numbers may have gaps
  names: Record<number, string>;
  hands: Record<number, number[]>; // secret
  won: Record<number, number>;
  turn: number; // the seat to play
  trick: Played[];
  last: Played[]; // the trick before, so the board can still show it
  turnMs: number;
}
/** What `view` adds to the board's view: also all the AI player sees. */
type SeatView = ReturnType<typeof publicView> & { hand: number[]; myTurn: boolean };

const publicView = (s: State) => ({
  turn: s.turn, trick: s.trick, last: s.last, turnMs: s.turnMs,
  players: s.order.map((seat) => ({ seat, name: s.names[seat], won: s.won[seat], cards: s.hands[seat].length })), // how many, not which
});
const isDone = (s: State) => s.order.every((seat) => s.hands[seat].length === 0);

/** One card played, by a player or by the timer. Builds a new state; the given one stays as it was. */
function play(s: State, seat: number, card: number, ctx: GameContext): { state: State; events: GameEvent[] } {
  const trick = [...s.trick, { seat, card }];
  const events: GameEvent[] = [{ name: "played", data: { seat, card } }];
  let next: State = { ...s, trick, hands: { ...s.hands, [seat]: s.hands[seat].filter((c) => c !== card) } };
  if (trick.length < s.order.length) {
    next.turn = s.order[(s.order.indexOf(seat) + 1) % s.order.length];
  } else {
    const best = trick.reduce((a, b) => (b.card > a.card ? b : a));
    next = { ...next, trick: [], last: trick, turn: best.seat, won: { ...s.won, [best.seat]: s.won[best.seat] + 1 } };
    events.push({ name: "trickTaken", data: { seat: best.seat } });
  }
  if (isDone(next)) ctx.clearTimer("turn");
  else if (s.turnMs) ctx.setTimer("turn", s.turnMs); // replaces the timer of the turn before
  return { state: next, events };
}

export default defineGame<State>({
  setup(ctx, settings) {
    const order = ctx.seats.map((s) => s.seat);
    const deck = shuffle(Array.from({ length: 60 }, (_, i) => i + 1), ctx.random);
    const n = Number(settings.cards);
    const turnMs = Number(settings.turnSeconds) * 1000;
    if (turnMs) ctx.setTimer("turn", turnMs);
    return {
      order,
      names: Object.fromEntries(ctx.seats.map((s) => [s.seat, s.name])),
      hands: Object.fromEntries(order.map((seat, i) => [seat, deck.slice(i * n, (i + 1) * n).sort((a, b) => a - b)])),
      won: Object.fromEntries(order.map((seat) => [seat, 0])),
      turn: order[ctx.randomInt(0, order.length - 1)],
      trick: [], last: [], turnMs,
    };
  },
  onIntent(state, seat, intent, ctx) {
    if (intent.name !== "play") return { reject: "Unknown move" };
    if (seat !== state.turn) return { reject: `Wait for your turn: ${state.names[state.turn]} plays` };
    const card = (intent.payload as { card?: unknown } | null | undefined)?.card;
    if (typeof card !== "number" || !state.hands[seat].includes(card)) return { reject: "That card is not in your hand" };
    return play(state, seat, card, ctx);
  },
  onTimer(state, id, ctx) {
    if (id !== "turn" || isDone(state)) return { state };
    return play(state, state.turn, state.hands[state.turn][0], ctx); // out of time: the lowest card
  },
  onSeatChanged(state, seat) {
    return { state: { ...state, names: { ...state.names, [seat.seat]: seat.name } } };
  },
  view(state, seat): SeatView {
    return { ...publicView(state), hand: state.hands[seat] ?? [], myTurn: seat === state.turn && !isDone(state) };
  },
  boardView: publicView,
  isOver(state) {
    if (!isDone(state)) return null;
    const best = Math.max(...Object.values(state.won));
    const winners = state.order.filter((seat) => state.won[seat] === best).map((seat) => state.names[seat]);
    const award = mostAward({ id: "collector", icon: "🃏", title: "The Collector", blurb: "Took the most tricks." },
      state.order.map((seat) => ({ seat, score: state.won[seat] })), (n) => count(n, "trick"));
    return {
      text: `${list(winners)} ${winners.length === 1 ? "wins" : "win together"} with ${count(best, "trick")}.`,
      highlights: { winners },
      table: { columns: ["Player", "Tricks"], rows: state.order.map((seat) => [state.names[seat], state.won[seat]]) },
      awards: award ? [award] : [],
    };
  },
  ai(view) {
    const v = view as SeatView;
    if (!v.myTurn) return null;
    const toBeat = Math.max(0, ...v.trick.map((t) => t.card));
    return { name: "play", payload: { card: v.hand.find((c) => c > toBeat) ?? v.hand[0] } };
  },
});
```

`games/high-card/board.js`

```js
import { esc, html, playerColor, remainingMs, seatPlates } from "/shared/board-kit.js";

export function mount(root, ctx) {
  // The platform does not turn a game's drawing: turn it to `info.rotation` yourself. The plates turn themselves.
  const el = html(`<div style="position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:24px">
    <div class="hc-title display" style="font-size:44px"></div>
    <div class="hc-cards" style="display:flex;gap:18px;min-height:190px"></div>
    <div class="hc-clock muted" style="font-size:28px;min-height:36px"></div></div>`);
  root.append(el);
  let info = null;
  let shown = Promise.resolve(); // settles when the last animation has ended
  const clock = () => {
    const ms = info && remainingMs(info, "turn"); // null while no such timer runs
    el.querySelector(".hc-clock").textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s`;
  };
  const tick = setInterval(clock, 250);
  return {
    update(view, events, i) {
      info = i;
      el.style.transform = `rotate(${i.rotation}deg)`;
      const name = (seat) => view.players.find((p) => p.seat === seat)?.name ?? "";
      el.querySelector(".hc-title").textContent = i.over ? "All cards played" : `${name(view.turn)} plays`;
      const cards = view.trick.length ? view.trick : view.last;
      el.querySelector(".hc-cards").innerHTML = cards.map((c) => `<div class="hc-card" style="width:130px;height:180px;border-radius:14px;
        background:#f7f3e8;color:#1b1407;border:6px solid ${playerColor(i, c.seat)};display:grid;place-content:center;text-align:center">
        <b style="font-size:56px">${c.card}</b><span style="font-size:16px">${esc(name(c.seat))}</span></div>`).join("");
      seatPlates(root, i, (seat) => `Tricks: ${view.players.find((p) => p.seat === seat)?.won ?? 0}`, { active: i.over ? undefined : view.turn });
      clock();
      const card = events.some((e) => e.name === "played") && el.querySelector(".hc-card:last-child");
      if (card) shown = card.animate([{ transform: "scale(.4)", opacity: 0 }, { transform: "none", opacity: 1 }], 500).finished.catch(() => {});
    },
    whenIdle: () => shown,
    destroy() { clearInterval(tick); },
  };
}
```

`games/high-card/deck.js`

```js
import { remainingMs } from "/shared/board-kit.js";

export function mount(root, ctx) {
  root.innerHTML = `<div class="card"><b class="hc-status"></b> <span class="hc-clock muted"></span></div>
    <div class="hc-hand" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px"></div>`;
  const status = root.querySelector(".hc-status");
  const hand = root.querySelector(".hc-hand");
  let info = null;
  hand.addEventListener("click", (e) => {
    const card = e.target.closest("[data-card]")?.dataset.card;
    if (card) ctx.send("play", { card: Number(card) }); // a refusal shows as a toast by itself
  });
  const clock = () => {
    const ms = info && remainingMs(info, "turn");
    root.querySelector(".hc-clock").textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s`;
  };
  const tick = setInterval(clock, 250);
  return {
    update(view, _events, i) {
      info = i;
      status.textContent = i.over ? "All cards played" : view.myTurn ? "Your turn: play a card" : "Wait for your turn";
      hand.innerHTML = view.hand.map((c) => `<button data-card="${c}" ${view.myTurn ? "" : "disabled"} style="min-height:90px;font-size:1.6em">${c}</button>`).join("");
      clock();
    },
    destroy() { clearInterval(tick); },
  };
}
```

`games/high-card/how-to-play.md`

```md
# High Card

Take the most tricks with your secret cards.

## In short

- On your turn, tap a card on your phone to play it.
- When everyone has played, the highest card takes the trick, and its player starts the next one.
- Most tricks when the hands are empty wins.

## Settings

**Cards in a hand** and **Seconds per turn (0 = no limit)** are chosen on the board. When your time runs out, your
lowest card is played.
```

A test, in games-service's `tests/` for a built-in game, or in your repository's with a `harness.ts` of its own
(section 15):

```ts
import { expect, it } from "vitest";
import { createRng } from "@game-table/sdk";
import { expectReplay, loadGame, start } from "./harness.ts"; // extra-games' own harness calls it replaysExactly

it("plays a whole game, replays exactly, and shows nobody another hand", async () => {
  const game = await loadGame("high-card");
  const { rt, clock } = start(game, 3, { cards: 4 }, 7);
  const rng = createRng(1);
  const wrong = rt.view((rt.state as any).turn === 0 ? 1 : 0) as any;
  expect(wrong.hand).toHaveLength(4);
  expect(wrong).not.toHaveProperty("hands");
  expect(rt.submit((rt.state as any).turn, { name: "play", payload: { card: 99 } }, "human")).toEqual({ ok: false, reason: "That card is not in your hand" });
  clock.advance(); // the turn timer plays for the first player
  while (!rt.over) {
    const seat = (rt.state as any).turn;
    expect(rt.submit(seat, rt.aiIntent(seat, rng)!, "ai")).toEqual({ ok: true });
  }
  expect(rt.summary?.text).toMatch(/wins? .*with/);
  expect(expectReplay(game, rt)).toBe(true);
});
```

**Play it:** in `games-service`, `scripts/local-table.sh --offline --no-pull --extra ../my-games` (section 14). On the board
choose the game, add an AI player, scan the QR code, tap Ready on the phone and *Start game* on the board.
