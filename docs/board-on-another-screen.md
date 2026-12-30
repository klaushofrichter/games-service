# The board on another screen: use case, scenarios and what to test

An analysis of 30 December 2026, for platform v2026.12.30.2 (D-534), and the browser check that came of it (D-535). It
describes what the table does today, where a person can get stuck, and what we should decide, build and test. Nothing
in the platform's behaviour changes with this page.

**Since D-538 (30 December)** five of its proposals are built: findings A, B and G and the question before a hand-back
are marked *built* below, with what the table does now.

Each statement about today's behaviour says how we know it:

- **tried**: run for this analysis, on a table started here, with Chromium as the table's computer and WebKit (the
  engine of the iPad's Safari) at an iPad's size as the other screen;
- **checked**: covered by an existing test (`tests/board-screen.test.ts`, `tests/one-board.test.ts`,
  `scripts/e2e/board_screen.py`, `scripts/e2e/one_board.py`);
- **read**: taken from the code, not run;
- **open**: not known yet. An iPad itself could not be used here.

## 1. The use case

Somebody has a computer that can run Game Table, but its screen is not one to play on: a MacBook, a mini PC under
the desk, a computer without a touchscreen. They also have a tablet. The computer runs the table, and the tablet lies
on the table and shows the board.

```mermaid
flowchart LR
  subgraph computer["The table's computer (a MacBook, a mini PC)"]
    host["Table Host<br>rules, AI players, logs"]
    window["Browser window<br>shows a notice while the tablet has the board"]
  end
  tablet["Tablet on the table<br>shows the board, takes every touch"]
  phones["The players' phones<br>their decks"]
  host <-->|"same network"| tablet
  host <-->|"same network"| phones
  host --- window
```

What the person does today:

1. Start Game Table on the computer. Its browser opens the board.
2. On the board: settings › *Board on another screen…*. A QR code and a link show.
3. Scan the code with the tablet's camera, or open the link in its browser. The tablet shows the board; the
   computer's window says *The board moved to another screen*.
4. Play. The phones join with the QR code on the tablet's board, as always.
5. To end: on the tablet, settings › *Back to the table's computer*, or on the computer, *Show the board here*.

The tablet's browser is remembered for a year (a cookie), so from then on it gets the board at the table's address
without the link. The link carries the table's key: whoever has it runs the table. It works only from the same network
(D-190).

Only one screen shows the table's board at a time, so that a game is never shown twice and a move is never made
twice (D-132).

## 2. Four ways to see a board, side by side

| | Board on the table's computer | Board on another screen | Remote player | Watcher |
| --- | --- | --- | --- | --- |
| What it is | The table's board | The same board, moved | A board of their own, turned to their seat, with their deck beside it | A board of their own, to look at |
| How it gets there | The starter opens it | The board's link or QR code, once | An invite link | An invite link |
| Network | The computer itself | The same network only | The internet, through the Game Table service | The internet, through the service |
| May run the table (choose games, settings, exchange players, quit) | Yes | Yes, all of it | Only if the table allows board control | No |
| How many | One | One, in place of the computer's | Four remote places together with watchers (by default) | See left |
| AI players wait until it has shown a move (D-141) | Yes | Yes | No | No |
| Takes a seat | No | No | Yes | No |

So the board on another screen is not a kind of remote play. It is the table's one board in another place. A remote
player or a watcher is added to the table; another screen replaces the computer's window. A table can have both: the
board on a tablet, and remote players through the service.

## 3. Where the board can be

```mermaid
stateDiagram-v2
  direction LR
  computer: On the table's computer
  screen: On another screen
  nowhere: Shown nowhere
  computer --> screen: the link, or the remembered screen taps Show the board here
  screen --> computer: Back to the table's computer (taken over by itself), or Show the board here on the computer
  computer --> nowhere: the window is closed
  screen --> nowhere: the tablet sleeps, or its browser is closed
  nowhere --> computer: the board is opened there
  nowhere --> screen: the tablet opens the table's address again
```

*Shown nowhere* is a state the table allows. The Table Host keeps running, and so does a game: AI players move at
their own delay, phones keep playing, and a game that needs a touch on the board waits for one (**tried**: with no
board at all, a game of AI players moved on). The table never pauses a game for it.

## 4. Scenarios

✅ works as it should · ⚠️ works, but a person can get lost · ❌ a dead end

| # | Situation | What happens today | How we know | |
| --- | --- | --- | --- | --- |
| 1 | In the lobby, the board moves to the tablet with the link | The tablet shows the lobby; the computer's window says where the board went | checked | ✅ |
| 2 | During a game, the board moves to the tablet | The tablet shows the game where it stands. *Lobby* and the settings work there | tried, with three games | ✅ |
| 3 | On the tablet during a game: *Lobby* › *End game*, or settings | Both windows open and work, but their buttons are small: see finding C2 | tried | ⚠️ |
| 3a | A game ends on the tablet (the board moved there before the end, or after it) | *Awards & Results*, its *Done* and *Back to lobby* work with AI players only. With people playing, Klaus got no way to the lobby: see finding C | tried; Klaus's report | ❌ |
| 4 | *Back to the table's computer* on the tablet, the computer's window is open | The computer takes the board by itself within two seconds; nobody has to touch it | checked | ✅ |
| 5 | *Back to the table's computer*, but the computer's window was closed | **Built (D-538):** the tablet asks first, since the board would show nowhere, and says how to open it on the computer. *Hand back anyway* does it | checked | ✅ |
| 6 | The computer's window was closed and somebody wants the board there | **Built (D-538):** starting Game Table again (the desktop icon) opens the board of the table that runs. So does `http://localhost:8080/board/` in a browser there | tried | ✅ |
| 7 | The tablet's browser is closed, or the tablet sleeps, without handing back | **Built (D-538):** after 30 seconds the computer's window says *The other screen is not connected any more*; after 2 minutes it takes the board by itself. *Show the board here* works at once | checked | ✅ |
| 8 | Both are closed | The table and the game go on unseen. The board comes back on whichever side opens the table's address first | tried | ⚠️ |
| 9 | The tablet comes back later (the same browser) | Without the link: it shows the board at once if nobody else has it, else *The board is open in another window* with *Show the board here* | tried | ✅ |
| 10 | A second tablet opens the link | It takes the board; the first says that the board moved to another screen | read | ✅ |
| 11 | The computer takes the board back with *Show the board here* | The tablet says that the board moved back to the table's computer | checked | ✅ |
| 12 | *Quit the table* on the tablet | The table stops on its computer; the dialog says so | checked | ✅ |
| 13 | The table is started again while the tablet has the board | The tablet connects again by itself; so does a window the starter opens. Which of the two gets the board is not decided | read | ⚠️ |
| 14 | A table started with `--kiosk`: its browser is closed | The table stops with its browser (by design), so the tablet loses it too | read | ⚠️ |
| 15 | *Play from the board* is on (a developer setting) | *Board on another screen…* is not offered | read | ✅ |
| 16 | The tablet is not on the same network, or the link is typed wrong | No board: the table answers 403 | checked | ✅ |
| 17 | Remote players or watchers are at the table while the board moves | Their boards are their own and stay. Their remote places are not touched | read | ✅ |
| 18 | The tablet is held upright | The board is as wide as the screen and fills less than half its height; the settings button is 25 points wide | tried; stays so (finding C2) | ⚠️ |
| 19 | The link is opened from the camera app, a message or a mail | Works since D-389 | checked | ✅ |
| 20 | An iPad: auto-lock, its browser's bars, *Add to Home Screen*, sound | Not known | open | ? |

## 5. Findings

Eight findings: A to G, with C2.

### A. No way back to the board on the table's computer without knowing its address ✅ built (D-538)

This is what happened to Klaus: the browser on the mini PC was closed, and nothing on its desktop brings the board
back. The starter refuses a second start. The tablet says "open the board there (or start Game Table there again)",
which does not say how, and starting again fails.

Proposals, the first two small (**1 and 2 are built**; 3 is not, and is not planned):

1. **The starter opens the board when the table already runs.** A double-click on the desktop icon with a table
   running on that port opens the board's window there instead of failing. This is what a person tries first.
2. **The tablet's notice names the address to type on the computer**: `http://localhost:8080/board/`.
3. **A button on the tablet: *Open the board on the table's computer*.** The table's computer opens its own browser
   when the screen asks for it. It needs the starter to stay in charge of the browser, so it is the largest of the
   three, and not possible in Docker. Worth it only if 1 and 2 are not enough.

### B. The computer does not notice that the tablet is gone ✅ built (D-538)

When the tablet sleeps or its browser is closed, the table knows at once that no board is connected, but the
computer's window still says that the board is on another screen. A touch table that waits there looks stuck.

Proposal: after the screen has been away for a while (say 30 seconds), the computer's window says so: *The other
screen is not connected any more*, with *Show the board here* as the first button. To decide: whether it then takes
the board by itself. That is right for a table nobody touches, and wrong when a tablet only dozed off for a moment
and its owner wants it back; a tablet that returns would then find the board on the computer and has to ask for it
(scenario 9). A middle way: take it by itself only after some minutes.

**Built:** said after 30 seconds, taken after 2 minutes. A tablet that comes back within the 2 minutes has the board
again without a question.

### C. At the end of a game on the tablet, the way to the lobby did nothing ❌ (not reproduced)

Klaus, with Leeward, the board moved to the iPad during the game: "the Lobby button did nothing, I could go back to
'Awards and Results'. It was not about the size of the button."

At a game's end the corner shows *Awards & Results ›* in place of *Lobby* (D-216); its *Done* leads to the result card
with *Play again*, *Awards & Results* and *Back to lobby*. **Tried** here with Leeward and AI players only, the board
moved before the end and after it: the corner button, *Done* and *Back to lobby* all worked, and the table went to the
lobby. So the fault needs something this run did not have: people playing with their phones, the iPad's Safari itself,
or the order of events on that evening.

**To find it:** the same on the iPad with a phone as a player, and which of the three buttons was the one without
effect. Klaus (30 December): no deeper search now; the scenarios are tested, and it may show again there. The check's
`end` scenario plays a game to its end on the screen with a phone at the table, and passes.

### C2. On a tablet the table's own buttons are small ⚠️

The board is drawn for a screen of 1920 × 1080 and made smaller to fit. On a tablet of 1180 × 820 the *Lobby* button
comes out 72 × 26 points and the settings button 36 × 36; held upright, 50 × 18 and 25 × 25 (**tried**). A finger
needs about 44. It was not what stopped Klaus, but it is easy to miss them. A remote player's board has the same
buttons at the same size.

**Decided (Klaus, 30 December): nothing changes.** "It is designed for the size, and we don't do extra effort for
small screens." The board stays a picture of 1920 × 1080 made smaller, buttons included.

### D. Starting again: who gets the board is left to chance ⚠️

After a restart the tablet and the computer's new window both ask for the board; the first one has it. The dialog
promises "It shows the board from then on, also after a restart". To decide: the table could remember that the board
was on a screen, and let the computer's window wait for a few seconds for that screen to return.

### E. Nobody at the table can see where the board is ⚠️

With the board shown nowhere, the phones show nothing unusual. A line on the phones ("The board is not shown
anywhere right now") would tell the players why nothing moves in a game that is played on the board.

### G. A screen that loses the board to a second screen asks a question it may not ask ✅ fixed (D-538)

Found by the browser check. The first screen then asks the table whether the board was handed back, which only the
table's computer may ask, and is refused once (403). Nobody sees it but the browser's console; the screen's notice
and its *Show the board here* are right. To fix with the next change to the board.

### F. What an iPad does is not known ?

To try on the iPad itself: what happens at auto-lock and wake, whether Safari's bars cover the board, whether
*Add to Home Screen* gives a board without bars and still knows the screen (a home-screen app keeps its own cookies,
so it may have to open the link itself), whether full screen is offered, and whether sound starts after the first
tap. The board does not keep the screen awake today (**read**: no wake lock): a tablet with auto-lock on goes dark
during a long turn.

## 6. Should some moves be prevented?

The recommendation is no: every move between the two states is safe today, also in the middle of a game, since the
game runs in the Table Host and a board only shows it. What goes wrong is finding the way back, not the move.

Two cases are worth a question before the move, not a refusal:

- **During a game, from the computer.** The dialog could say that the game goes on, on the other screen.
- **Handing back when no window waits on the computer** (scenario 5), **built (D-538)**. The tablet knows this before it lets go: it
  could ask first ("No board window is open on the table's computer. Hand the board back anyway?").

One move stays refused as today: the link from outside the network, and through a remote player's connection.

## 7. Load on the table's computer

What costs something, and where:

| Work | Where it runs |
| --- | --- |
| The rules and the log | The Table Host, on the table's computer |
| AI players (some in worker threads, with a time limit) | The Table Host |
| Drawing the board, animations, sound | The browser that shows the board: the tablet, when the board is there |
| A phone's deck | The phone |
| A remote player's or watcher's board | Their own browser; the Table Host sends each of them the game's messages over its own connection |

So moving the board to a tablet takes work off the computer: its window shows a notice and asks the table once every
two seconds whether the board was handed back. The drawing, the heaviest part for games with a living picture, moves
to the tablet, which may be the weaker of the two. A tablet that draws slowly also slows the game for everybody,
since AI players wait for the board to have shown a move, up to 20 seconds each (D-141).

Remote players and watchers add work on the computer for each connection (encryption, and a turned view for each
player), up to four of them by default. Nothing of that was measured for this analysis.

To measure, on a mini PC and on a MacBook, with the heaviest public games:

1. the Table Host's processor time and memory with the board on the computer, on a tablet, and shown nowhere;
2. the same with four remote players or watchers;
3. on the tablet: frames per second, and how long the board takes to report a move as shown.

## 8. Tests

### The browser check: on demand and once a week

`scripts/e2e/board_moves.py` (D-535) plays the moves with two browsers, Chromium as the table's computer and WebKit at
a tablet's size as the screen, and a phone as a player where it matters. After every step it looks at every board
window: each must show the board, or say where the board is and offer *Show the board here*; and the board never
shows twice. All thirteen scenarios take about two minutes together.

| Scenario | What it plays | Section 4 |
| --- | --- | --- |
| `lobby` | The move in the lobby, taken back by the computer, taken again by the screen | 1, 11 |
| `game` | The move during a game with a phone at the table: the phone plays on; *Lobby* and the settings on the screen; *End game* from the screen and on to the lobby | 2, 3 |
| `end` | A game played to its end by a phone, with the board on the screen before the end and moved there after it: from the last picture to the result card and the lobby | 3a |
| `handback` | *Back to the table's computer* with a window waiting, and with none; the board opened on the computer later | 4, 5, 6 |
| `closed` | The screen's browser closed without handing back; the computer takes the board; the screen comes back | 7, 9 |
| `both` | Both closed: a game of AI players goes on; the board comes back on either side | 8 |
| `returns` | The remembered screen returns without the link; a second screen takes the board; its hand-back | 9, 10 |
| `restart` | The table started again while the screen has the board | 13 |
| `watcher` | A watcher from afar (through a game service) stays, with their remote place, while the board moves and comes back; a second one is invited from the screen | 17 |
| `player` | A remote player keeps her seat, board and deck while the board moves during the game, and while it is shown nowhere | 17 |
| `transitions` | A watcher takes an AI player's seat and plays, then goes back to watching: done once on the screen and once on the computer, with a move of the board while she plays | 17 |
| `windows` | An exchange window that holds the game, open on the computer or on the screen, when the board moves or the screen closes: it closes, the game goes on | (D-357) |
| `quit` | *Quit the table* from the screen: the table stops, the screen says that it is gone | 12 |

**Known gaps.** The check also looks at the findings that are not built yet (D; A, B and G until they were built). One that is still there
is listed at the end of the run and does not fail it. One that is gone fails it, so that the check and this page are
brought up to date when a proposal is built.

**When it runs.** In the workflow *Board moves* (`.github/workflows/board-moves.yml`): started by hand, for all
scenarios or some; every Monday; for a pull request that changes the check; and whenever the installers and the USB
stick are built, for the branch that workflow runs from (D-536; it reports there, and does not hold the packages back). Not
with every release: there
`board_screen.py` and `one_board.py` stay (scenarios 1, 4, 11, 12, 16 and 19).

```sh
python3 scripts/e2e/board_moves.py out/              # all
python3 scripts/e2e/board_moves.py out/ game end     # some
```

**Not played by it:** the starter's part of finding A (a second start), a table started with `--kiosk` (14), *Play
from the board* (15), a tablet held upright (18), and everything only an iPad shows (20).

### Still to build

- The measurements of section 7, as a script that writes its numbers to the run's summary.
- The checklist for real devices: an iPad (and one Android tablet) with a mini PC and with a MacBook, for finding F and
  for the scenarios above once each. This is also where finding C should show again.

## 9. Recommendation

| | Proposal | Size | Recommended |
| --- | --- | --- | --- |
| A1 | The desktop icon opens the board when the table already runs | Small (the starter) | **Now.** It is what a person tries first, and it would have helped on the mini PC |
| A2 | The tablet's notice names the address to open on the computer | Tiny | **Now**, with A1 |
| – | Before handing back with no window waiting on the computer, the tablet asks first (section 6) | Small | **Now**: it stops the board from going where nobody shows it |
| B | The computer's window notices that the tablet is gone: it says so after 30 seconds, and takes the board by itself after 2 minutes | Small to medium | **Now.** A board shown nowhere helps nobody; a tablet that comes back gets it again with one tap |
| G | A screen that lost the board no longer asks the computer's question | Tiny | **Now**, with B (the same code) |
| D | After a restart the table remembers that the board was on a screen, and the computer waits a few seconds for it | Medium | **Next.** Rare, and nobody is stuck today: one tap decides it |
| E | The phones say when the board is shown nowhere | Small | **Later, if it turns out to be missed.** With B the board is seldom nowhere for long |
| A3 | A button on the tablet that opens the browser on the table's computer | Large | **Not now.** A1, A2 and the question before a hand-back cover the case |
| – | Prevent moves at certain moments | – | **No** (section 6) |
| C2 | Larger buttons on a tablet | – | **No** (decided) |

The four marked *now* make one change to the board's page and one to the starter. Each turns a known gap of the
browser check into a step that must pass. Finding C stays open until it shows again, in the check or on the iPad.

## 10. Next steps

1. Built: the five marked *now* (D-538). Next of the table above: D.
2. The checklist for real devices, and the measurements of section 7.
3. Later: this page, shortened, as a guide on the website.
