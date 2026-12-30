# Where the board shows, and who plays from afar

A guide for people who run a Game Table. It covers four things that are easy to mix up:

- **the board on another screen**: a tablet or a TV at home shows the board in place of the computer;
- **phones from anywhere**: a player joins with their phone, also from outside your Wi-Fi;
- **remote players**: a friend far away plays from their own browser;
- **watchers**: a friend far away looks on.

A shorter version, with drawings, is on the website: [Ways to set up a table](https://games.skylar.technology/screens).
The analysis behind the first
part, with every case we test, is [board-on-another-screen.md](board-on-another-screen.md). Words such as *board*,
*Table Host* and *remote place* are in the [glossary](glossary.md).

## The pieces

A Game Table is one program, the **Table Host**, on one computer. It runs the games. Everything else is a browser
that shows something:

| What | Shows | Where it usually is |
| --- | --- | --- |
| The **board** | The game, for everybody at the table | The computer's own screen, lying flat |
| A **phone** | One player's cards and buttons | In each player's hand |
| A **remote board** | The game, turned to one remote person | That person's computer, far away |

There is exactly one board at the table. A remote board is an extra one, for one person.

## Which one do I want?

| I want to … | Use | Needs |
| --- | --- | --- |
| play on a tablet or TV while a laptop or mini PC runs the table | The board on another screen | The same network |
| let somebody join with their phone from the next room, or from their mobile network | The QR code on the board | The Game Table service, for outside your Wi-Fi |
| play with a friend in another town | An invite for a remote player | The Game Table service |
| let somebody look on from afar | An invite for a watcher | The Game Table service |

A table **without** the Game Table service (a local table, the USB stick, `--offline`) has the first one, and phones
on its own Wi-Fi. The other three need the service: it brings the two browsers together, and the game still runs on
your computer.

## 1. The board on another screen

For a computer whose screen is not one to play on: a MacBook, a mini PC under the desk, a computer without a
touchscreen. The computer runs the table; a tablet lies on the table and shows the board.

```mermaid
flowchart LR
  subgraph computer["The table's computer (a MacBook, a mini PC)"]
    host["Table Host<br>runs the game"]
    window["Its browser window<br>waits while the tablet has the board"]
  end
  tablet["Tablet on the table<br>shows the board, takes every touch"]
  phones["The players' phones"]
  host <-->|"same network"| tablet
  host <-->|"same network"| phones
  host --- window
```

### Set it up

1. Start Game Table on the computer. Its browser shows the board.
2. On the board, open the settings (the gear) › **Board on another screen…**. A QR code and a link show.
3. Scan the code with the tablet's camera, or open the link in its browser. The tablet must be on the same network.
4. The tablet shows the board. The computer says *The board moved to another screen*.

You can do this in the lobby or in the middle of a game: the game runs on the computer and goes on.

The tablet's browser is remembered for a year. Next time, open the table's address on the tablet (a bookmark will do)
and tap *Show the board here* if it asks.

> The link lets a screen run the table: choose games, change settings, end a game, quit. Open it only on screens you
> own. It works only from your own network.

### Get the board back to the computer

- **On the tablet:** settings › **Back to the table's computer**. The computer's window takes the board by itself.
- **On the computer:** **Show the board here** in the window that waits there.

Only one of the two shows the board at a time, so a game is never shown twice.

### When something was closed

| What happened | What to do |
| --- | --- |
| The board's window on the computer was closed | Start Game Table there again (its desktop icon): with the table running, this opens the board and changes nothing else. Or open `http://localhost:8080/board/` in a browser there |
| The tablet went to sleep, or its browser was closed | Nothing: after 30 seconds the computer says that the other screen is gone, and after 2 minutes it shows the board itself. *Show the board here* does it at once. When the tablet is back, it can ask for the board again |
| You tap *Back to the table's computer* and no window is open there | The tablet asks first, since the board would show nowhere, and tells you how to open the board on the computer |
| Both were closed | The table and the game go on. Open the board on either one |
| You are not sure whether the table still runs | Open the board on the computer as in the first row. If the table was stopped, start it; a game that was running then is over |

A game never pauses because the board is shown nowhere. AI players and phones play on; a game that is played by
touching the board waits for a touch.

### Good to know

- The board is drawn for a large screen and made smaller for a tablet, buttons included. Lay the tablet flat and
  wide.
- Sound comes from the screen that shows the board. A browser plays it after the first tap.
- Switch the tablet's auto-lock off for the evening, or it goes dark during a long turn.
- A table started with `--kiosk` stops when its browser is closed. That is on purpose: on such a table, use *Back to
  the table's computer*, not the browser's close button.

## 2. Phones from anywhere

On a table connected to the Game Table service, the QR code on the board also works from outside your Wi-Fi. Somebody
who scans it from a guest network or over mobile data joins as a **player at the table**, with their phone as their
deck, exactly like everybody else. They need to see the board, so this is for people in the room, or on a video call
that shows it.

It takes no remote place. Without the service, phones join on the table's own Wi-Fi only.

## 3. Remote players

A friend far away plays from their own computer. Their browser shows two things: a **board of their own**, turned so
that their seat is at the bottom, and their **deck** beside it.

```mermaid
flowchart LR
  subgraph home["At your table"]
    host["Table Host"]
    board["The board"]
    phones["Phones"]
  end
  service(["Game Table service<br>brings the two together"])
  subgraph away["Far away"]
    remote["A browser:<br>their own board and deck"]
  end
  host --- board
  host --- phones
  host <-.->|"invite"| service
  service <-.-> remote
  host <==>|"then directly"| remote
```

### Invite somebody

1. On the board: in the lobby, **Invite…** under *Remote players*; during a game, *Lobby* › *Remote players* ›
   **Invite…**.
2. Send them the link (there is a copy button), or let them scan the QR code.
3. They open it, type their name, and are in: seated in the lobby, ready to play.

A table has **four remote places**, for remote players and watchers together. The invite's window shows how many are
in use.

### What a remote player can do

- Play, with their deck, like a phone at the table.
- Touch their own board in games that are played on the board, for their own seat only.
- With **board control** (a switch in the invite's window, on by default): use the lobby's controls from afar, such as
  choosing a game. Switch it off for somebody who should only play.

They cannot quit the table or move the board to another screen.

### During a game

The seats are taken once a game runs, so an invite during a game is for a watcher. To let that person play, give
them a seat with **Exchange…** (below).

## 4. Watchers

A watcher sees the board and nothing else: no seat, no deck. Invite one as above, with **Watch only** ticked; during
a game that is the only kind of invite. An eye on the board shows how many watch; tap it to see who, and to remove
somebody.

## 5. From watcher to player, and back

A seat can change hands in the middle of a game, and the game carries on with its score. On the board: *Lobby* (or
the settings) › a player's **Exchange…**. The game holds while that window is open.

| Exchange a seat to … | What happens |
| --- | --- |
| **A watcher** | Their page gets a deck, and they play. They are a remote player now |
| **An AI player** | The person who played the seat goes on as a watcher, if they are remote |
| **Someone at the table** | A QR code to scan with their phone |
| **A remote player** | An invite for that seat |

So a friend can look on for a while, take a seat for a few rounds, and look on again, without anybody leaving the
game. They keep their remote place all the time.

## 6. All of it together

These do not get in each other's way:

- The board can be on a tablet **and** remote players and watchers can be at the table. Moving the board, or taking it
  back, changes nothing for them: they keep their seats, their boards and their remote places.
- Invites and exchanges work from the tablet as they do from the computer.
- Remote players play on while the board at the table is shown nowhere.

| | The board on another screen | A phone from anywhere | A remote player | A watcher |
| --- | --- | --- | --- | --- |
| Shows | The table's one board | A deck | A board of their own and a deck | A board of their own |
| Comes with | The board's link | The board's QR code | An invite | An invite, *Watch only* |
| From | Your network only | Anywhere | Anywhere | Anywhere |
| Needs the Game Table service | No | Outside your Wi-Fi | Yes | Yes |
| Takes a remote place | No | No | Yes | Yes |
| May run the table | Yes | No | With board control | No |

## 7. What your computer has to do

The computer runs the rules and the AI players. Drawing the board is the work of whichever screen shows it, so a
tablet as the board takes work off the computer, and a slow tablet slows the game a little, since AI players wait
until the board has shown a move. Each remote player or watcher is one more connection for the computer to serve.
A small computer runs a table with four of them; we have not measured where the limit is.

## How we test this

A browser check plays these moves with two browsers, a phone, a remote player and a watcher, and looks after every
step whether anybody is stuck: `scripts/e2e/board_moves.py`, thirteen scenarios. It runs every week, on demand, and
whenever the installers are built. What it does not cover (a real iPad, a table in kiosk mode) is listed in
[board-on-another-screen.md](board-on-another-screen.md).
