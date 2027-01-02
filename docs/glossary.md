# Glossary

The words this project uses for its parts, so that people, docs, code and AI agents mean the same thing. They are the
words the software already uses; *In the code* gives the names to search for. Use them in issues, docs, commit
messages, UI text and new code; the *Avoid* column lists words that mean the same thing and only add confusion.

## The table

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Table** | One installation: a board, the players' phones and the Table Host behind them, in one room. | `table` | — |
| **Board** | The shared screen everyone sees: a touchscreen lying flat in the middle of the table (1920 × 1080 logical pixels), seen from all sides. Shows the lobby and the game's public view. | `board`, `board.js`, `/board/` | screen, TV, display (for the board itself) |
| **Deck** | A player's private screen, on their own phone: their cards, their buttons, what only they may see. In text for players we say *your phone*. | `deck`, `deck.js`, `/deck/` | hand (a game's cards on the deck are its *hand*), client |
| **Table Host** | The program (and the PC under the table) that runs the lobby and the game's rules, keeps the logs and serves the board and the decks on the local network. | `apps/table-host` | server, backend |
| **Kiosk** | The table PC's own browser showing the board full screen, at `localhost`. | — | — |
| **Board on another screen** | The board moved to an iPad, a TV or another computer on the same network with its link or QR code; the Table Host keeps running (D-190). Its settings offer *Back to the table's computer* (D-389). | `/board/screen`, `#screen`, `onScreen` | second screen, mirror |
| **Remote board** | The board in a remote player's or watcher's browser, turned toward their seat. | `REMOTE` | — |
| **Edge** | One side of the board: `north`, `east`, `south`, `west`. Seats sit along the edges; the board turns its text toward an edge. | `edge`, `edges` | side |

## Seats and their names

The board lies flat, so it has no up and down, only four **edges** named like a map: **south** is the edge at the
bottom of the screen's picture, **north** the edge opposite, and seen by someone sitting at south, **west** is on their left and **east** on
their right. Going around the table clockwise, seen from above: south, west, north, east (`EDGES_CLOCKWISE`).

A seat's name says where it is (D-087). Players never see seat numbers; the API and the rules use them.

- One seat on an edge is named after the edge: *north*.
- Two seats on an edge are its two ends: *southwest* and *southeast*, *northwest* and *northeast*. East and west
  always have one seat.
- Three seats add the plain edge in the middle: *southwest*, *south*, *southeast*.
- The ends are named from the board's map, not from the player's own view: the *northwest* seat is at the top left of
  the screen, which is the north player's right hand.
- Phones show the short form as a badge: *SW*, *N*, *SE* (the initials).

| Layout | Seats (in seat-number order) |
| --- | --- |
| 2 | south, north |
| 4 | south, west, north, east (clockwise) |
| 6 | southwest, southeast, northeast, northwest, east, west: two on each long side, one at each end |
| 8 | southwest, south, southeast, northeast, north, northwest, east, west: three on each long side, one at each end |

Seat numbers go along south from west to east, then along north from east to west (so around the table), then east,
then west.

```
                       north edge (top of the screen)
            ┌────────────────────────────────────────────────┐
            │   northwest          north          northeast  │
            │                                                │
  west edge │  west                                    east  │ east edge
            │                                                │
            │   southwest          south          southeast  │
            └────────────────────────────────────────────────┘
                      south edge (bottom of the screen)
```

Each seat's seat plate, and anything a game draws for that player, is turned to face the seat's edge, so it reads
upright from there (`seatPositions()`, `ROT`). The lobby and the menus face one edge at a time: the board's corner
buttons turn them to north, east, south or west (D-080). In code: `seatEdges(layout)`, `seatName(edges, seat)`,
`seatTitle()` ("Southwest seat").

## People and seats

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Player** | Anyone with a seat in the lobby or a game: a person at the table, a remote player or an AI player. | `players`, `PlayerInfo` | user |
| **Seat** | A place at the table, on an edge (1, 2, 4, 6 or 8 per layout). A player takes a seat; a game's rules know players by seat number. | `seat`, `seats` | position, slot |
| **Seat plate** | The box on the board with a player's name, colour and status, at their seat; games may restyle it. | `seatPlates()`, `.kit-plate` (in a game), `.seat` (in the lobby) | player box, name tag |
| **Badge** | A small tab on a seat plate's top edge naming something lasting about that player, such as *Winner*; a convention games follow, not platform code yet (developer guide, *Badges on seat plates*; D-235). | — | label, tag, ribbon |
| **AI player** | A seat played by the game's AI, shown as "(AI)". | `kind: "ai"` | bot, CPU, computer |
| **AI options** | How one AI player plays: a level (how strong), a character (how it likes to play), an engine, as the game's manifest offers. Each AI player has its own; a game may have one picked at random for each new AI player (D-226), one no other AI player has while the table's rule asks for different styles (D-237). Shown and changed beside its name in the board's settings, also during a game. | `ai.options`, `aiOptions` | AI settings, difficulty (unless the game calls it that) |
| **New AI players** | The table's starting values for a game's AI options, set in the window that chooses the game: a value, or *Random* (a pick for each new AI player). New AI players, exchanges to an AI player and away players' replacements start with them; AI players nobody changed by hand follow a change (D-392). | `newAiOptions` | AI defaults, default AI |
| **Remote player** | A person who plays from elsewhere, through an invite: the remote board in their browser and their deck beside it. Someone who scans the board's QR code from outside is not one: they are a player at the table with a phone (*Join link*). | `location: "remote"` | online player, guest |
| **Relay** | A TURN server that carries a remote player's connection, or that of a phone that joined through the service, when a direct one can't be made (a phone's hotspot, cellular data, some strict networks). Optional; Cloudflare's, through the game service (D-209). The console's *Relay use* counts the connections that used it and estimates their data (D-407). | `iceServers`, `apps/cloud/src/turn.ts`, `relay-use.ts` | TURN |
| **Watcher** | Someone remote who sees the board only: no seat, no deck, not one of the players. | `watchers` | spectator, viewer (the Game Viewer is something else) |
| **Remote place** | What a remote player or watcher uses up; a table has four by default. | `maxRemotePlayers` (`MAX_REMOTE_PLAYERS`), `remotePlaces()` | — |
| **Away** | A player whose phone has gone (locked, out of range, closed). The seat waits; after 15 s the board says "connection lost" at the seat. | `away` | disconnected, offline, dropped |
| **Leave** | A player taps *Leave the game* on their phone: handled like away, at once. | `leftGame`, `away[].left` | quit |
| **Exchange** | Hand a seat to someone else during a game (a person at the table, a remote player, a watcher or an AI player, with its level and character chosen); the game carries on with its score, and holds while the exchange window is open (D-352). | `exchange`, `onSeatChanged` | replace, swap, kick |
| **Remove** | Take an AI player out of a running game on the board, in games that allow it (D-586); the seat is free then. In the lobby: anyone. People leave by themselves. | `removable`, `removablePlayers`, `onSeatLeft` | kick, delete |
| **Stand-in** | A game's own AI playing for an away player until the seat is exchanged (Chess, and Backgammon in extra-games; not a platform feature). | `standIn` | — |

## Joining and running a table

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Lobby** | The board's screen before and between games: seats, the game in view, the ribbon of all games, its settings, the QR code. | `lobby` | menu, home |
| **Game in view** | The game the lobby shows large, with its poster and *Choose this game…*; a tap on another card changes it (D-509). Not yet the chosen game. | `focusId`, `.sc-hero` | selected game |
| **Ribbon** | The lobby's row of cards, one for each game; it follows the finger and goes round (D-509). | `.sc-ribbon`, `.sc-card` | pager, carousel |
| **Poster** | A game's own pictures and line for the lobby, in its manifest (D-509). | `poster` (manifest) | cover (that's in the rules for players), banner |
| **Join code** | The code on the board that gives a phone a seat on the table's own network: 4 digits at the end of the table's address, new at every start of the table (D-066, D-379). On a table without the game service the QR code holds that address too. | `joinUrl`, `joinToken`, `/j/…` | room code, PIN |
| **Join link** | What the board's QR code holds on a table connected to the game service (D-405): a link on the service, `/t/<reference>#<key>`, that brings a phone to the table from its Wi-Fi or from anywhere, as a player at the table (not a remote player: no remote board, no remote place). The service knows the reference; only the table knows the key. New with the join code. | `joinAnywhere`, `joinRef`, `isJoinKey`, `/t/…`, `join.html` | remote join, magic link |
| **Local network only** | What the board says beside its QR code when phones can join on its own network only: a table without the game service, or with joining through it switched off (D-405). | `joinNote()`, `JOIN_ANYWHERE` | offline mode |
| **Request to join** | A phone without the join code asks the board; the board asks "Let *name* join the board?" over its QR code, and Yes seats the player as the code would (D-379). Only in the lobby with a free seat, and only on the table's own network, never through the game service (D-405). | `joinRequest`, `/join-requests` | join request, knock |
| **Invite** | A link from the game service that brings a remote player or watcher to the table; its code is 8 letters (D-379). | `invite` | — |
| **Table key** | The secret that lets a browser control the table (the board, its settings, the board control API). | `TABLE_KEY` | password |
| **Board control** | What a board may do for players: moves by touching the board (`boardIntents`) for the seats in `info.controlSeats`, and skipping a wait. A remote board controls only its own player's seat. | `boardControl`, `controlSeats`, `remoteControl` | — |
| **Play from the board** | A developer setting: one player's deck shown beside the board, to test without a phone (D-175). The board's player is then the only person at the table: no phone joins, and it can't go on while one is at the table (D-397). | `boardDeck` | — |
| **Settings** | The table's choices for a game (rounds, timers, house rules), set in the lobby before it starts. | `settings` (manifest) | options (that's an AI player's), config |
| **Setting group** | Settings of a game under one heading, such as *Solo* and *Multiplayer*, with a line between groups, wherever the settings are listed (D-436). | `group` (manifest setting) | section, category |
| **Table rules** | The table's own choices for games with AI players, in the board's settings outside a game: whether an away player is replaced by an AI player after 3 or 5 minutes (D-236), and whether AI players get different characters (D-237). | `rules`, `POST /rules` | — |
| **Preferences** | How the board looks and sounds for a game (a background, card speed, sound), changeable any time. | `prefs` | settings |

## Games

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Game** | A folder with a manifest, rules, a board UI, a deck UI and rules for players. | `games/<id>/` | app, plugin |
| **Built-in game** | A game in this repository (Casino, Chess, Four in a Row, FreeCell, Hold'em, Pachisi). | `games/` | core game |
| **Extra-game repository** | Another repository whose `games/` folder a table installs, like `extra-games`. | `GAME_REPOS`, `deploy/game-repos.json` | plugin repo, add-on |
| **Test game** | A game hidden unless the table shows test games, like Card Sling. | `"test": true` | — |
| **Rules** | The game's logic: pure functions on a JSON state, run by the Table Host. | `rules.ts`, `defineGame` | engine, server code |
| **Intent** | A move a player (or the board, or an AI player) asks for; the rules accept or reject it. | `intent`, `onIntent` | action, command, message |
| **Quiet intent** | An intent that is not a move (D-403): the phone tells the game what its player is doing (a piece picked and turned, a lamp lit). The rules accept or reject it and it is logged and replayed, but the statistics, AI players and the board's pacing don't take it for a move. | `quietIntents`, `quiet` | signal, draft, non-move |
| **Event** | What just happened, sent with a view for the UIs to animate (a card played, a die rolled). | `events` | — |
| **View** | What one seat may see, drawn by its deck. | `view` | state (the state is everything) |
| **Board view** | What everyone may see, drawn by the board. | `boardView` | public state |
| **Rules for players** | The game's how-to-play, shown on the phones and the board. | `how-to-play.md` | manual, help |
| **Awards** | The cards at the end of a game: who did the most (or least) of something. | `mostAward`, `leastAward` | achievements, badges |
| **Version** | A game's (and a release's) calendar version, `YYYY.MM.DD.N`. | `version` | — |

## Moving things from the phone to the board

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Card library** | The platform's playing cards in several designs (`/shared/cards.js`), each with all 52 cards. A game picks its deck and the designs it offers, and adds cards of its own. | `cardSet` |
| **Sling** | Pushing a card (or anything) up and off the top of the deck onto the board; the board shows it coming in at the player's seat while the finger is down, then it flies to where it goes (D-189). Also the platform module that does it. | `/shared/sling.js`, `slingDeck`, `slingBoard` | swipe, throw, flick (a flick is one way to sling) |
| **Gesture** | The live, unlogged message a deck sends to the boards while something is being dragged. | `ctx.gesture`, `gesture(seat, data)` | — |
| **Release line** | A line under the deck's status: let go of a card above it and it is slung toward the middle (D-193). | `line()`, `sling-armed` | — |
| **Flight** | A thing flying across the board, from a seat to its place or from the pile to a seat. | `fly`, `toSeat`, `flight` | animation (too vague) |

## Tools

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Log** | The record of a game: settings, players and every intent, kept to replay it. Each records its format (`logFormat`); logs from before 30 November 2026 are kept as files but no longer replayed (D-355). | `logs` | history (in the code, the Game Viewer's API, `/api/v1/history`), transcript |
| **Replay** | Running a finished game's log through the rules again, to check it reaches the same state. | `replay` | — |
| **Game Viewer** | The board's window that walks through a game's moves. | `viewer.js` | replay viewer, debugger |
| **Simulation** | Games played by AI players only, as fast as possible, to test a game. | `simulation` | bot run |
| **Awards and Results** | The window with the result, the awards and each player's numbers after a game; at the end of a game the way to the results (D-216). | `stats.js`, `stats.ts` | statistics, scoreboard |

## The game service

| Term | What it is | In the code | Avoid |
| --- | --- | --- | --- |
| **Game service** | The cloud service at `games.skylar.technology`: enrolls tables, brokers remote players, collects logs and metrics, serves the website. In technical docs also *cloud service*. | `apps/cloud` | backend, server |
| **Console** | The game service's admin pages: overview, tables, relay use, access codes, game repositories, game logs, download tokens, log retention. In production they have a host of their own, games-console.skylar.technology (`CONSOLE_URL`), away from remote play; a local service has them at `/admin`. | `admin.html`, `/admin` | admin portal, dashboard |
| **Admin** | Someone signed in to the console. | `admin` | — |
| **Pairing code** | The code a new table shows until an admin approves it in the console. | `pairingCode` | — |
| **Access code** | A code from the console that approves a table at once and decides its games (D-113). | `accessCode`, `TABLE_CODE` | licence key |
| **Download token** | A token from the console that lets someone (or an AI agent) download game logs. | `download-tokens` | API key |
| **Game key** | A key from the console (`gtk_…`) that lets a table installed from a package download the private repositories' games from the service, for people without GitHub access; it expires after 1 to 12 months, and the games it downloaded keep working (D-362). | `game-keys`, `GAME_KEY`, `--game-key`, `download-games` | token, licence key, download token (that one is for logs) |
| **Website** | The public page at `/` of the game service, with the terms of service at `/terms` and the news at `/news` (its feed `/news.xml`). | `site-pages/` (`shell.html` and a file per page), `terms.html` | landing page (fine in conversation) |

## Where the words still differ

Some older names stay in the code because games or tables already depend on them; new code uses the terms above.

- **Console** was called *admin portal* in early decisions; older records keep that name.
- **Game service** and **cloud service** name the same thing: the website says *game service*, technical docs often
  *cloud service* (`apps/cloud`).
- **Deck** is the code's word; text for players says *your phone*.
- Games keep their own words for their own parts (Backgammon's *panel* at each player's right hand, Mexican Train's
  *hub*), described in their decisions.
