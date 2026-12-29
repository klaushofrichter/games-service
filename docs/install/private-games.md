# Private games with a game key

Some Game Table games are not public: they live in private repositories on GitHub. People with access to those
repositories download them with a GitHub sign-in (see the install guide for [Windows](windows.md), [macOS](macos.md)
or [Linux](linux.md)). Everyone else can get them with a **game key**: the installed Game Table downloads released
packages of the private games from the Game Table service at games.skylar.technology, and installs them on the
computer. No GitHub account is needed.

## What a game key is

- A long secret that starts with `gtk_`, like `gtk_` followed by about 43 letters, digits, `-` and `_`.
- It covers some or all of the private games. Which ones is decided when the key is made; this page doesn't list
  them.
- It **downloads** games and nothing else: it doesn't connect your table to the Game Table service, and it is not
  an access code (`--code`, for remote players).
- It is **valid for one, three, six or twelve months**. Until then, every start can bring newer versions of the games.
  After that it downloads nothing, but **the games already downloaded keep working**, offline too.
- Treat it like a password: anyone who has it can download those games until it expires. If it is lost or was shared
  by mistake, say so: it can be revoked at once.

## How to get one

Ask **Klaus Hofrichter**, who runs Game Table. Say who it is for. He creates the key in the Game Table console and
sends it to you, usually with the command line to run.

### For whoever runs the service: making a key

Keys are made in the Game Table console, [games-console.skylar.technology/admin](https://games-console.skylar.technology/admin),
section **Game keys**: who it is for (a name), how long it may download (1, 3, 6 or 12 months), and which private
repositories it covers (all of them, also ones added later, or some you tick), then **Create key**. The key is shown
**once**, with ready command lines and where the USB stick takes it: copy it then. The service keeps only a
fingerprint (a hash) of it, so nobody can show it again; a lost key is replaced by a new one. The same section lists
every key with its validity, last use and downloads, and changes its validity or repositories (**Edit**), stops it at
once (**Revoke**: it downloads nothing more, the games already downloaded keep working) or removes it (**Delete**).

## Use it

You need Game Table installed first: follow the install guide for [Windows](windows.md), [macOS](macos.md) or
[Linux](linux.md).

**On the board:** open **Settings** (the gear) and tap **Enter a game key…** under *Private games* (or **Advanced › This
computer**). Paste the key there and press **Download**; or tap **Type it on a phone…**, scan the code with a phone on the
same network, and send the key from there. Then tap **Restart the table with the games**: the board comes back by itself,
with the private games. A game that is on ends. The key is kept for later starts, and **Forget the key…** on the same page
removes it with its games. The button is on the table's own screen only, from version 2026.12.28.6 on.

**With a command**, for a script or an older version, download the private games once and keep the key for later starts:

| System | Command |
| --- | --- |
| Linux | `~/apps/game-table/game-table download-games --game-key gtk_… --save-game-key` |
| macOS | `~/Applications/"Game Table.app"/Contents/Resources/game-table.command download-games --game-key gtk_… --save-game-key` |
| Windows (PowerShell) | `& "$env:LOCALAPPDATA\Programs\Game Table\game-table.cmd" download-games --game-key gtk_… --save-game-key` |

Then start Game Table as usual (its icon, or the same command without `download-games` and the key). The private
games are on the board's list. With the key saved, **every start** asks the service for newer versions first and
downloads only the games that changed; when the service can't be reached it starts with what is there.

Instead of saving the key, you can give it at each start or each download in one of three ways (the first one given
wins):

| How | Example |
| --- | --- |
| On the command line | `game-table --game-key gtk_…` |
| In a file (its first line that isn't empty or a `#` comment) | `game-table --game-key-file ~/my-game-key.txt` |
| In the environment | `GAME_KEY=gtk_… game-table` (PowerShell: `$env:GAME_KEY = "gtk_…"`) |
| Saved earlier with `--save-game-key` | `game-table` |

`--forget-game-key` deletes the saved key; the games it downloaded stay installed. `--forget-game-key --remove-games`
also removes the games installed with a game key, and what the starter remembers of the key (its start and expiry):
only those, never repositories downloaded from GitHub. The table drops them at its next start; until then its list
still shows them. Before handing a computer on, this leaves no trace of the key and its games:

```sh
~/apps/game-table/game-table --forget-game-key --remove-games
```

A start that knows a game key doesn't ask for private repositories and doesn't sign in to GitHub. If you also have
GitHub access, `--repos` still downloads repositories through GitHub as before.

## On the USB stick

[Game Table on a USB stick](usb-stick.md#private-games-with-a-game-key) takes the key on the board: **Advanced › This
computer › Wi-Fi, private games (game key), keyboard and power**, part *Private games*. Type it there, or open the page's QR code on a phone on
the same Wi-Fi and paste it there (one key, five minutes, the table's network only); then **Restart the table with
the games**. The stick saves the key on its memory partition, like `--save-game-key`, so later starts with the
internet bring newer versions; without memory it lasts until power off. *Forget the key…* there asks first, naming
the games, then removes the key and its games (`--forget-game-key --remove-games`) and restarts the table.

## What the table says

At each start the starter lists every repository installed from a package: its branch and commit, each game with its
version, and that it is an **installed package** downloaded from games.skylar.technology with a game key (with the
download time), **not the live GitHub sources**. The board's notice for a table on its own says the same, and
`--version` and `games.json` in the starter's folder list it per game.

On the board, **Advanced › This computer** has a line *Private games* (on the table's own board only, never on a
remote board): the saved key's first characters and until when it may download (never the key), and the games that
came with it; without a key, a link to this guide. It is read at each start of the table, and only says: the key is
set with the commands above.

`installed-games` lists the installed packages without asking the service (offline too):

```sh
~/apps/game-table/game-table installed-games
```

## When the key expires

Nothing on the table changes: the games downloaded with the key stay and keep working at every start. Only new
versions stop coming; the starter says so in one line (*did not accept the game key … it expired on …*). Ask for a
new key to get newer versions again; give it with `--game-key … --save-game-key` once.

## For AI agents

The starter can be run without questions. `--help` lists every option, the commands, the environment variables, the
files and the exit codes. In short:

- `download-games --json` prints one JSON object on stdout and nothing else: `status` (`ok`, `refused`,
  `unreachable`, `nothing`, `no-key`), `exitCode`, a one-line `message`, the key's start and expiry (never the key),
  and each installed package with its repository, commit, hash, download time and games with versions.
- `installed-games --json` does the same for what is installed, without the network.
- Exit codes of both: `0` ok; `1` a wrong option, or no key; `3` the key was refused (wrong, expired or revoked);
  `4` the service can't be reached, or a package failed; `5` nothing is installed. A refused key or an unreachable
  service never removes installed games.
- Give the key with `GAME_KEY` or `--game-key-file` rather than on the command line where other people on the
  computer can see running commands, and never print it in a report: say its first characters (`gtk_AbC12…`), as the
  starter does.
- The person's key comes from the person. Don't look for one, and don't ask anyone but them for it.

## Where things are

In the starter's folder (`--home`, else `~/.local/share/game-table` on Linux, `~/Library/Application Support/Game Table`
on a Mac, `%LOCALAPPDATA%\GameTable` on Windows):

| | |
| --- | --- |
| `repos/<owner>/<name>/games` | The games of each package, where a download from GitHub would put them |
| `repos/<owner>/<name>.json` | Where they came from: `"via": "game-key"`, the service, the commit, the package's hash and the download time |
| `game-key` | The saved key (`--save-game-key`), readable by you only |
| `game-key.json` | The key's first characters and its expiry, as the service last said them (not the key) |
