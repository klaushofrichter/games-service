# How to install Game Table on a Mac

Game Table on your own Mac: the board on the screen, and the players join with their phones on the same network. It
runs **without the Game Table service**, so there are no remote players, and as many players here as a game takes.
You can [connect it to the service](#remote-players-the-game-table-service) later. It runs on Apple silicon and
Intel Macs with macOS 13.5 or later.

You get the built-in games, the games of
[extra-games](https://github.com/klaushofrichter/extra-games) and
[minor-games](https://github.com/klaushofrichter/minor-games), FM-1 Synth from
[synth-game](https://github.com/klaushofrichter/synth-game), GE150 Pro from
[ge150pro-game](https://github.com/klaushofrichter/ge150pro-game), Smart Box from
[smartbox-game](https://github.com/klaushofrichter/smartbox-game), and the private game repositories your GitHub
account can read.

**Or start without installing:** [Game Table on a USB stick](usb-stick.md) starts an Intel or AMD PC or laptop
straight into the board, and leaves the computer's own disks untouched.

This guide describes the newest package on the release page. An older installation can behave differently: compare
the version that `--version` shows (like `v2026.11.02.10 (22570a1)`) with the *Version* in the release notes, and install
the newest first.

## With an AI agent

Tell your agent: *"Read https://games.skylar.technology/docs/install/macos.md and install Game Table on this
Mac."* For the agent:

- Do the steps in order and run each check. When one fails, stop and report it with its output instead of working
  around it.
- Never ask for a GitHub token or password, and never handle one. Signing in to GitHub, for private game repositories,
  is the person's: the starter shows a code, the person presses Enter in its window, and enters the code in the
  browser that opens.
- Leave the firewall question and network settings to the person: tell them what to allow (below) rather than
  changing settings yourself.
- At the end, report the board's address (the starter's `board:` line, `http://localhost:8080/board/`), the
  network address phones use (the `phones:` line, like `http://192.168.1.20:8080`), and how to start the table
  again. Don't report a join code (`/j/…`): each start makes a new one, so phones scan the QR code on the board.
  Leave the table for the person to start; it runs until its window is closed.

In Terminal:

```sh
dir="$(mktemp -d)"
curl -fL -o "$dir/game-table-macos.pkg" https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-macos.pkg
curl -fL -o "$dir/SHA256SUMS" https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-SHA256SUMS.txt
(cd "$dir" && grep ' game-table-macos.pkg$' SHA256SUMS | shasum -a 256 -c -)     # must say OK; stop if it doesn't
installer -pkg "$dir/game-table-macos.pkg" -target CurrentUserHomeDirectory     # no sudo: installs for this user
rm -rf "$dir"     # the download isn't needed any more
gt="$HOME/Applications/Game Table.app/Contents/Resources/game-table.command"
"$gt" --repos none --smoke-test      # check: ends with SMOKE TEST PASSED
```

The package isn't signed yet, so the checksum is its only check. A package installed this way gets no Gatekeeper warning and needs no administrator.

- **The check:** `--smoke-test` starts the table for a moment, checks it and stops. It fails if a named repository
  couldn't be downloaded, so a missing game can't pass. It never asks a question and doesn't change the saved list of
  private repositories.
- **Port 8080 taken:** the check stops with *Port 8080 is in use …* and exit code 1, without `SMOKE TEST PASSED`.
  This one case isn't a failed installation, so carry on. The message says what holds the port: another Game Table
  (ask the person to close it, then run the check again), or another program. For another program, add `--port 8081`
  (or another free port) to every command, and tell the person to start with it too: the port isn't remembered.
- **Private repositories:** ask the person which ones they want, as `owner/name` (a name alone means
  `klaushofrichter/name`; see *Repositories of another organization*). If there are any, run the check with
  `--repos "owner/name1 owner/name2"` while the person is there to sign in to GitHub in the browser. Then `--version`
  lists every game with its version.
- **The person's first start:** checks with `--repos` don't save the list, so the first plain start asks for the
  private repositories. Tell the person, and which names to type (or Enter for none).
- **Don't open the app or script Terminal** to check: the app's window waits for the person's answers, and scripting
  Terminal needs a permission from the person. `--smoke-test` checks the same.

### Hints for AI agents: ports and the GitHub sign-in

These two caused most trouble in real installations.

**Ports and the network**

- A passing `--smoke-test`, the board on `localhost` and the join link opened on this computer prove only that the
  table runs. They don't prove that phones can reach it: a firewall can still block the port.
- Check whether a firewall is on: `/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate`. If it is, tell the person at the handoff, with the step from
  [Troubleshoot](#troubleshoot) for the port the table actually runs on. Leave the change itself to the person.
- Ask the person to check from a phone: `http://<address>:<port>/health` (the address and port from the starter's
  `phones:` line) shows `{"status":"ok", …}` when the phone can reach the table.
- A taken port 8080 isn't a failed installation (above): use the port the starter suggests in every command, and
  give the person that port too.
- Run the commands in a normal shell of the person's own user. A restricted or sandboxed agent shell can see other
  files (an old `games.json`) or another network than the person does.

**The GitHub sign-in (private repositories only)**

- First run `gh auth status`. If the GitHub CLI is signed in, the starter uses it silently, with no code and no
  browser step: the easiest way.
- If it isn't, don't start a sign-in in a window the person can't see or type into, such as your own tool's shell or
  a background terminal tab. The GitHub CLI shows a code and then **waits for Enter in that window**; approving the
  code in the browser alone doesn't finish it, and the table stays down until then.
- Instead, let the person do the first start with private repositories themselves, from Spotlight (*Game Table*), which opens a Terminal window: they type the
  repository names at the question (that list is saved; `--repos` isn't), press Enter when the GitHub CLI asks, and
  enter the code in the browser.
- Never ask for, read or pass on a token or a password.

## Install

Game Table installs **for your user only**, into the *Applications* folder in your home folder
(`~/Applications`), so the installer needs no administrator. It keeps its downloads and data in your own folder too.
Another user of the Mac installs it for themselves.

On a Mac account that isn't an administrator (a *Standard* account), *Open Anyway* in step 2 may still ask for an
administrator's name and password. If it does, and no administrator is around, install in Terminal instead, which
skips that step: the commands in *With an AI agent* above.

1. Download **[`game-table-macos.pkg`](https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-macos.pkg)** (from the release
   [Game Table for your computer](https://github.com/klaushofrichter/games-service/releases/tag/local-table)).
   To check the download, compare `shasum -a 256 ~/Downloads/game-table-macos.pkg` with the SHA-256 in the release
   notes.
2. Open it. The package isn't signed yet, so when it was downloaded in the browser, macOS says it can't be opened.
   Open **System Settings › Privacy & Security**, scroll down to the message about `game-table-macos.pkg`, and click
   **Open Anyway** (more [below](#macos-says-it-cant-be-opened)).
3. Click through the installer. It puts **Game Table** in the Applications folder of your home folder, with its own
   Node.js.

### macOS says it can't be opened

macOS stops packages that aren't signed and checked by Apple. Ours isn't yet; the message doesn't mean that macOS found
something harmful. **Open Anyway** in **System Settings › Privacy & Security** appears after you tried to open the package,
and stays there for about an hour: if it is missing, open the package once more. If macOS says that the package *will
damage your computer*, don't open it: delete it and download it again.

> **At your own risk.** Game Table is free, open-source software, provided as is, without warranty of any kind (see the
> [Terms](https://games.skylar.technology/terms)). Installing and running it is your decision. Only do it with a file you
> downloaded from the link above, and if you are not sure, don't: build it yourself instead.

### Build it yourself instead

You don't have to trust our file: all of the source is on
[GitHub](https://github.com/klaushofrichter/games-service), and this makes the same Game Table on your own computer. You
need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org) 26. In Terminal:

```sh
git clone --branch production https://github.com/klaushofrichter/games-service.git
cd games-service
npm ci
node scripts/package/build.ts --os macos --out dist
"dist/macos/Game Table.app/Contents/Resources/game-table.command"
```

The last line starts the table; there is nothing to install, and use it again for the next start. The build downloads
Node.js from nodejs.org and checks it. For a newer version later: `git pull`, then the last three lines again.

### Check that it works

Optional: this starts a table for a moment on port 8080, checks it, and stops. Another table must not be running.
It asks nothing, uses the private repositories you named before, and fails if one of them can't be downloaded.

```sh
~/Applications/"Game Table.app"/Contents/Resources/game-table.command --smoke-test
```

It ends with `SMOKE TEST PASSED`. If it says *Port 8080 is in use … by another program*, add another port, here and at
every start:

```sh
~/Applications/"Game Table.app"/Contents/Resources/game-table.command --smoke-test --port 8081
```

## Start

Open **Game Table** with Spotlight (Cmd+Space, then type *Game Table*), or from the Applications folder of your home
folder (Finder › Go › Home › Applications). Spotlight may need a moment to find it after the installation. You can
drag it to the Dock. A Terminal window opens and
shows the table's messages:

1. The first time, it asks for the **private game repositories**: type their names, like `my-game` or
   `owner/my-game`, separated by spaces. A name alone means `klaushofrichter/my-game`; anyone else's repository needs
   `owner/name`. Press Enter alone if you have none. Next time Enter keeps the same list,
   and `-` clears it. Only this answer is saved; `--repos` doesn't change it.
2. For private repositories it needs a **GitHub sign-in**:
   - If the GitHub CLI (`gh`) is already installed and signed in, the starter uses that account without asking. Check
     which one with `gh auth status`.
   - If the GitHub CLI is installed but not signed in, the starter uses it and signs you in. Otherwise it installs the
     GitHub CLI into its own folder first.
   - To sign in, it shows a code and asks you to **press Enter**: do, in the starter's window. That opens the browser,
     where you enter the code (or enter it at github.com/login/device on another device). The sign-in finishes only
     after Enter was pressed. You do this only once.
   - If the sign-in fails, the table starts anyway, with the public games, and says which private repositories were
     left out. Start again to retry.
3. It downloads the games and opens the board in the browser.
4. If the macOS firewall is on, macOS asks whether `node` may accept incoming network connections: click **Allow**.
   If the firewall is off, you won't be asked.

The players scan the QR code on the board with their phones. The board says "Local network only: phones join on this
Wi-Fi." beside it: a table started this way runs without the Game Table service (with it, phones join
[from anywhere](#remote-players-the-game-table-service)). So their phones must be on the same network as this
Mac: its WiFi, or a WiFi on the same router if the Mac is wired. Not mobile data, and not a guest WiFi. If phones can't join, see [Troubleshoot](#troubleshoot): usually a firewall.

Stop the table by closing the Terminal window and clicking **Terminate** when Terminal asks whether to terminate the
running processes, or press Ctrl+C. Until you click Terminate, the table keeps running. Once it has stopped, the
window shows *[Process completed]*, and you can close it.

A private game repository must have a **`production` branch** with a **`games/` folder** in it; that is what the
starter downloads. One without them is left out with a note. `--branch main` takes another branch, for every
repository.

The starter remembers the private repositories, but **not the port**: if 8080 is taken on this Mac, give `--port` at
every start.

### Repositories of another organization

Game repositories can belong to any GitHub account or organization. Give their full name, `owner/name`, for example
`my-game-company/my-game`; a name alone always means `klaushofrichter/…`. Names from different owners can be mixed:
`my-game my-game-company/my-game`. Two repositories with the same name from different owners are kept apart.

- The GitHub account you sign in with must be able to read the repository.
- Many organizations let outside apps read their private repositories only after an owner approves them. If such a
  repository is left out with *no access*, ask an owner of the organization to approve the **GitHub CLI** (the
  organization's settings › *Third-party access* › *OAuth app policy*), or, if the organization uses single sign-on,
  authorize it at github.com › Settings › Applications › *Authorized OAuth Apps* › GitHub CLI.
- `gh auth status` shows which account the starter uses.

### The board on another screen

Opening the board a second time on this computer shows *The board is open in another window*, with a choice
of what to do.

**The board's window was closed?** Start Game Table again. While the table is running, a second start opens its
board and leaves the table as it is (D-538). The address `http://localhost:8080/board/` in a browser on this computer
does the same.

The board can also show on another screen on the same network: a TV, an iPad or another computer. The board's own
address, `http://<address>:<port>/board/`, opens only on this Mac; from anywhere else it answers 403. Use the board's
settings › *Board on another screen…*: it shows a QR code and the link. The link is
`http://<address>:<port>/board/screen?key=<table key>`, with the key from `~/Library/Application Support/Game Table/data/table-key`. It works only from the
same network, and anyone with the key controls the table: give it only to your own screens.

## Troubleshoot

### Phones can't join

**Phones need the table's port open on this computer, and a check on the computer itself doesn't prove that it
is.** `--smoke-test`, the board on `localhost` and the join link opened on this computer all pass while a firewall
still keeps every phone out.

- **Check from a phone:** open `http://<this computer's address>:<port>/health` in the phone's browser (the address
  and port from the starter's `phones:` line, like `http://192.168.1.20:8080/health`). It shows `{"status":"ok", …}`
  when the phone can reach the table; if it doesn't load, something between them blocks the port.
- Is the firewall on? `/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate` says so, without `sudo`.
- **Let `node` in:** when the firewall is on, macOS asks at the first start whether `node` may accept incoming
  connections: click **Allow**. If that was missed: System Settings › Network › Firewall › Options, set `node` to
  *Allow incoming connections* (that may need an administrator).
- The QR code holds the Mac's address on the network (WiFi or Ethernet) and the table's port, like `http://192.168.1.20:8080/j/4821`. Open that address in the phone's
  browser to check.
- Open the address exactly as the QR code has it. `/board/` answers 403 from another device, because the board is for
  this computer ([another screen](#the-board-on-another-screen) needs its own link).
- A VPN on this computer can change which address the QR code holds. Turn it off, or start with the address phones
  reach: `PUBLIC_URL=http://192.168.1.20:8080` in the environment.
- "Port 8080 is in use": the message says whether another Game Table holds it (close that one) or another program
  (start with `--port 8081`, at every start).

### GitHub sign-in

- **The sign-in waits for Enter.** The starter shows a code and waits until Enter is pressed **in its own window**; only
  then does it open the browser and wait for the code. Approving the code in the browser alone isn't enough.
- **Already signed in?** `gh auth status` shows the account. A signed-in GitHub CLI is used without any question, code or
  browser step: the easiest way to private games.
- **If the sign-in fails,** the table starts anyway with the public games and names the private repositories it left
  out. Start again to retry.
- **A private repository is left out with *no access*:** the signed-in account can't read it, it has no
  `production` branch with a `games/` folder, or its organization hasn't approved the GitHub CLI (see *Repositories of
  another organization*).

## Options

Run the starter in Terminal with options:

```sh
~/Applications/"Game Table.app"/Contents/Resources/game-table.command --no-update
```

| Option | |
| --- | --- |
| `--no-update` | Start with the games downloaded last time (offline) |
| `--repos "a b"` | The private repositories for this start, without asking (`--repos none`: none). The saved list stays as it is; it changes only when you answer the question |
| `--repos all` | Every game repository of `klaushofrichter` that your GitHub sign-in can read (its name ends in `-game` or `-games`), asked of GitHub at each start: a new one is on the table without naming it. One without games on the branch is left out. Without the network, or with `--no-update`: those downloaded before. The saved list stays as it is. |
| `--port 8081` | Another port, if 8080 is taken (not remembered: give it at every start) |
| `--no-open` | Don't open the browser |
| `--branch main` | Another branch of the game repositories (default `production`) |
| `--sign-in` | Download the public repositories with your GitHub sign-in too |
| `--home DIR` | Another folder for downloads and the table's data |
| `--screensaver 10` | The table's screen goes dark, with a clock and the join QR code, after 10 minutes without input (a phone opening the join page wakes it, D-420, or a touch on a phone resting with it, D-443); `--screensaver 0`: never. Without the option: what the board's settings say (an hour to begin with). Whether it shows the desktop pictures (the default, D-441) or the dark clock (D-435) is the board's setting, Settings › Display › *The screensaver shows* |
| `--pointer off` | Hide the mouse pointer on the board, and on the deck beside it, in fullscreen: for a touchscreen. `--pointer on` shows it. Without the option: what the board's settings say (shown to begin with) |
| `--sound 50` | The volume of the table's screen in percent: `--sound 0` is silent, `--sound 100` full. Without the option: what the board's settings say (full to begin with) |
| `--kiosk` | The board in a browser that shows nothing else, full screen: the starter opens Chrome, Chromium or Edge in kiosk mode itself (with a profile of its own; `GAME_TABLE_BROWSER` names another browser) and closes it when the table ends; closing the browser ends the table (one that closes within seconds of its start opens the board in the usual browser instead, and the table keeps running). Leave it with **Advanced › This computer › Quit the table…** on the board. Without such a browser the board opens as usual |
| `--service`, `--code ABCD-EFGH` | Join the Game Table service, see below. Without them (the default) the table is local: phones join on this network only |
| `--no-join-anywhere` | With the service: the QR code stays this computer's address, and phones join on this network only |
| `--game-key gtk_…`, `--game-key-file FILE` | A [game key](private-games.md) for the private games, instead of a GitHub sign-in: the start downloads new versions first. Without the option: `GAME_KEY`, then the saved key |
| `--save-game-key` | Keep the game key for later starts (in the starter's folder, readable by you only) |
| `--forget-game-key` | Delete the saved game key; the games it downloaded stay |
| `--forget-game-key --remove-games` | Delete the saved game key and remove the games installed with a game key (only those); the table drops them at its next start |
| `download-games`, `installed-games`, `--json` | Download the game key's private games without starting a table, or list what is installed ([private games](private-games.md)); `--json` for scripts and agents |
| `--version` | The package's version, and every game on the table with its version and source |
| `--smoke-test` | Check the installation: start, check that the board answers and the games are there, stop; fails if a named repository is missing |
| `--expect-games a,b` | With `--smoke-test`: these games (their ids, as `--version` lists them) must be on the table |
| `--help` | All the options |

`--screensaver`, `--pointer` and `--sound` are for the table's own screen and for this start: they win over what the
board's browser keeps, and are not saved. The board's settings show them as they are and can change them; a change
made there is kept as always, and holds until the table is started again with the option.

## Private games without GitHub: a game key

No GitHub account? Klaus Hofrichter, who runs Game Table, can give you a **game key** for the private games instead. The
starter then downloads them from games.skylar.technology, and they keep working after the key expires:
[Private games with a game key](private-games.md). The easiest way: **Settings › Private games › Enter a game key…** on the board,
pasted there or sent from a phone.

## Remote players: the Game Table service

The same installation can join the Game Table service at games.skylar.technology. The service lets players and
watchers join from elsewhere, and it can deliver games to the table. The table needs approval once:

- Start with an **access code** from the console: `~/Applications/"Game Table.app"/Contents/Resources/game-table.command --code ABCD-EFGH`, or
- start with `~/Applications/"Game Table.app"/Contents/Resources/game-table.command --service`. The board then shows a pairing code, which the service's admin approves in the
  console.

The table keeps its approval, so later starts need only `--service`. Without `--service` it plays on its own again.

**Phones from anywhere.** While the table is connected to the service, the QR code on the board is a link on the
service: a phone scans it on this network or from outside (mobile data, another house) and joins as a player at the
table, with its phone only. The table's own address and its 4 digits stay under the QR code for phones on this
network (typing the code, or *Request to join*, works there only); tapping that address shows it as a QR code for a
minute, over the service's one. `--no-join-anywhere` keeps the QR code local on a connected table. If the connection to the service is lost, the board says so beside the QR code ("No connection to
the game service: phones can't join from outside…"); a running game goes on, and phones that are in stay in (D-431), but a new game waits for the connection (D-432;
the board says so). **If the internet is down, start the table without `--service` and `--code`:** it is then a local
table, phones join on this network, and new games start without the service.
Every game's log is kept on the table, also without the service, and sent to the service once the table is
connected: the first start with `--service` also sends the logs of games played before. Delete the folder
`logs` in the table's `data` folder first if you don't want that.

## Update and remove

- **Update the games:** every start brings the games up to date.
- **Update Game Table itself:** from version 2026.12.28.5 on, every start with the internet does it (D-502). By hand, for an older
  version or a newer Node.js: stop the table, then install the newest `game-table-macos.pkg`. Your games, the table's key
  and its logs stay.
- **An older Game Table in `/Applications`:** packages before November 2, 2026 installed for all users. Install the new
  one, then drag the old *Game Table* from `/Applications` to the Trash (that one asks for an administrator), so
  Spotlight finds only the new one.
- **Remove:** stop the table first (close its window, or Ctrl+C). Then drag *Game Table* from `~/Applications` to the Trash. macOS keeps a record of the installed package;
  `pkgutil --volume ~ --forget technology.skylar.game-table` removes that too. Downloads and the table's data are in
  `~/Library/Application Support/Game Table`; delete that folder too to remove everything.
- **GitHub sign-in:** removing Game Table leaves it behind. The GitHub CLI keeps its sign-in in `~/.config/gh`;
  `gh auth logout` (or `~/Library/Application Support/Game Table/tools/gh/bin/gh auth logout`) ends it.

## Where things are

| | |
| --- | --- |
| `~/Applications/Game Table.app` | The program: Node.js, the table host, the built-in games |
| `~/Applications/Game Table.app/Contents/Resources/MANIFEST.json` | The package: its version and build time, Node.js, and the built-in games with their versions |
| `~/Library/Application Support/Game Table/games.json` | Every game on the table at the last start: version, repository, commit, download time |
| `~/Library/Application Support/Game Table/private-repos.txt` | The private repositories you named |
| `~/Library/Application Support/Game Table/game-key` | The saved [game key](private-games.md) (`--save-game-key`); `game-key.json` beside it, the key's expiry |
| `~/Library/Application Support/Game Table/runtime` | A copy of the program the table runs from, with all games in `table-games` |
| `~/Library/Application Support/Game Table/repos` | The downloaded games |
| `~/Library/Application Support/Game Table/data` | The table's key, logs and saved games |
| `~/Library/Application Support/Game Table/tools/gh` | The GitHub CLI, if the starter installed it |

Disk space: about 400 MB with the public games; private games add their own size.

To develop games on a Mac, use `scripts/local-table.sh` from a clone of games-service instead ([developer guide](https://github.com/klaushofrichter/games-service/blob/main/docs/developers/game-development.md),
section 14).
