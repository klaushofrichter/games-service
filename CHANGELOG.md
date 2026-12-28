# Changelog

Curated notes for the next release go under **[Unreleased]**, one line (or a few wrapped lines) per change worth a
note. The deploy puts the lines added here since the previous release into that release's notes on GitHub, after
the summary of the commits (D-386) and before what the deploy verified (`scripts/release-notes.sh`), so each note is published once even if
the section is not emptied; empty it now and then. The file needs no version headings: the releases page is the
history.

## [Unreleased]

- Installed Game Tables and the USB stick update the platform and its built-in games by themselves at a start with the internet, and go back if a new version doesn't start; a game that is in two packages is used in its newer version (D-502). Packages and sticks from before this need to be installed once more.
- Orbit Burn, a new game in extra-games, has its page and two videos on the website (D-462).
- A game may put switches for looking inside it into Advanced › Developer settings (D-459).
- A second public repository of games, minor-games, for Last Card, Liar's Dice and Mexican Train: tables, installers and the USB stick get it like extra-games (D-458).
- The Lobby window during a game shows each player's colour, and the way it faces comes first (D-457).
- The Lights On page shows the new study of its AI players, with the level Hard (D-456).
- Lights On has its own questions and answers on the website, `/games/lights-on/faq` (D-455).
- News entries appear on the website and in the feed by themselves on their date at 9:00 AM US Central; the console's *News preview* shows them before (D-454).
- The Lights On page links to the new version of its first video (D-453).
- Two desktop pictures for Lights On, also in the board's screensaver and on the website's desktop images page: thirteen in all (D-450).
- The Lights On page shows its two videos: the story, and how it works (D-452).
- The phone's *At this table* list leaves out settings that don't apply with the others chosen, as the board does; and in the window before a game, the empty space under a field no longer opens its input (D-449).
- The website shows Lights On (extra-games): its own page `/games/lights-on` with the rules, the score card, eleven screenshots and its points for developers (the real night sky without a network, one card on two screens, one file for what fits and what has power, AI players with a secret, remembered portraits), a card in the landing page's games, the marquee, an awards tab, the extra-games repository card, the game directory and one question in the FAQ; "Seventeen games" (D-451).
- A game repository may hold up to 1,000 game files (was 500); the sizes stay (5 MB a file, 20 MB a repository). Tables on an older version still refuse more than 500, so update them before a repository grows past that (D-448).
- The picture screensaver's clock and QR code now wander by a whole QR code's width and height (about 120 px on a 1080p screen; before about 115 × 86 px), so every light and dark pixel takes turns and nothing burns in (D-447).
- Website and docs: writing the USB stick on a Mac uses the Raspberry Pi Imager or the Terminal (balenaEtcher fails there); a new page, *Write the Game Table USB stick*, gives the steps for Mac, Windows and Linux and is linked from the website's USB stick section (D-446).
- Website: Nebula Express's page shows the AI study's picture under *AI players compared* (extra-games E-205: 154,120 games on all seven maps, on the AI players with habits), as Copper Pipes' does (D-413), and the news has an entry about the study.
- A touch on a phone resting with the board's screensaver now wakes the board too: the board and every phone at the table come back, and the board's usual time without input starts again. Before, the touch woke that phone only. Remote boards keep their own screensaver (D-443).
- USB stick: no more white screen while it starts. The screen is the board's dark green from the start and says *Game Table is starting…* with what happens now (connecting to the network, *Downloading extra-games (1 of 3)…*, starting the table, or *No internet: starting with the games on the stick*), then the board replaces it. The starter prints `Downloading owner/repo (1 of 3) ...` before each download (D-442).
- The website shows Mahjong (extra-games): its own page `/games/mahjong` with the rules, the score card and twelve screenshots of both games (solitaire alone, Hong Kong with four), its points for developers (two games in one by the number of players, music made on the board, pulling tiles on the board, the fair claim window, deals that can always be cleared), a card in the landing page's games, the marquee, an awards tab, the extra-games repository card, the game directory and one question in the FAQ; "Sixteen games". A news entry dated 2026-12-22 announces it (D-440, a draft for Klaus).
- A game's settings can be put in groups (`group: { id, title, note? }` on a manifest setting): the window that chooses the game, the board's settings and the phone's *At this table* show each group's title as a heading, with a line between groups; for Mahjong's Solo, Multiplayer and General. Games without groups look as before. With it, the phone's *At this table* shows a choice as it reads ("Hong Kong", "5 seconds") instead of its stored value, and a setting that applies only with others' values keeps its pulldown or switch in the window that chooses the game instead of becoming a text box (D-436).
- The sling tells a game where a card left the phone: `onSling(id, { direction, x, aim })`, with `x` (−1 the left corner … 1 the right) and `aim` (the same with the flick's sideways speed). The test game Card Sling lands a card more to the player's left or right as it left the phone, and a player at the table can drag a card from the pile onto their seat plate: it flies into the plate and comes in at the top of their phone, in place of a random card of theirs that goes to the pile (D-439).
- A second screensaver to try: Settings › Display › *The screensaver shows* **Pictures** shows the desktop backgrounds, a new one at random every half hour fading in over the last in five seconds, with a smaller white, outlined clock and the join QR code drifting slowly in the upper left. They come with the table host (WebP, 1.5 MB), so they show offline too; **Clock**, the dark screensaver, stays the default (D-435).
- Website: a game's card on the landing page opens the game's own page; the close-up window is gone (D-433).
- A table set up with the game service starts a new game only while it is connected to it: while the service is gone (or an admin disconnected the table) a game can still be chosen and everyone can tap Ready, but *Start game* waits, and the board says why ("Needs the connection to the game service"); a running game still finishes, a local table without the service plays as before, and a table waiting for an admin's approval starts games. `REQUIRE_CLOUD` is gone: the rule follows from `CLOUD_URL` (D-432).
- A running game goes on when the table loses the game service (or an admin disconnects it): no pause window any more, timers and AI players go on, and an away player who comes back resumes the game also offline. During a game the board shows a small note beside its buttons: "No connection to the game service: phones can't join or come back from outside until it returns." The table's console logs each change of the connection (lost, with why the heartbeats failed; back, with how long it was gone; disconnected; waiting for approval), and a single missed heartbeat quietly (D-431).
- Website: the download section's USB stick says that the stick keeps the games it brings up to date for the next start, online or not, that only the games update this way (a newer table needs a new download), and that a stick without its storage area forgets them at power off.
- Website: Nebula Express's screenshots taken again from the current game (2026.12.18.14: larger maps, the three new maps, the Send back button across its card), its FAQ pictures too; the captions no longer name a map, since *Suited to the players* picks one of two per size.
- Website: Nebula Express has its own questions and answers, `/games/nebula-express/faq`: fifteen questions on what the phone shows and what happens on the board, each with a link of its own, four with a small screenshot; linked first under *More about* on the game's page and from the FAQ's Nebula Express question. Any game can get such a page with a `faq` in `GAME_PAGES` (D-430).
- Local previews: a game whose manifest says `"lobby": "preview"` is an experiment. Only tables started with `scripts/local-table.sh` list it (`SHOW_PREVIEW_GAMES=1`, the script's default), last, after test games, its tile marked *Local Preview* with a dashed outline; every other table (the mini PC, the packages, the USB stick, Docker) hides it and refuses it by id even when its folder is installed, and the website gives it no page (D-426).
- The website shows Nebula Express (extra-games): its own page `/games/nebula-express` with the rules, the score card and eleven screenshots, a card in the landing page's games, the marquee, its awards, the extra-games repository card, the game directory and one question in the FAQ; "Fifteen games" (D-427, a draft for Klaus).
- The lobby lists the better games first: featured games (Copper Pipes, Nebula Express) in a brass frame marked *Featured*, then the others by name, and developer examples (Coin Flip) last, marked *Developer example*. A game says its place with the new optional manifest field `lobby` (`featured`, `standard`, `example`); without it the platform's defaults decide, else standard (D-425).
- Awards & Results: the window's title reads "<Game> · Awards & Results" and stays on one line with a long game name, also sideways; the "Turn to" label is gone (the S N W E buttons stay). The corner button, the last screen and the Game Viewer read *Awards & Results* (D-424).
- `scripts/local-table.sh` checks its port before it starts: when 8080 (or `PORT`) is in use, it names the program that holds it and uses the next free port, and prints the board's address with that port; `--force-port` stops that program and takes the port (D-421).
- The board's screensaver shows the table's join QR code under its clock (the lobby's own, small and dimmed, drifting with the clock; none without a network), and a phone that opens the join page or joins wakes the board as a touch does. The screensaver's date ends with the time zone's short name. Phones say their time zone (only that, and it stays on the table's computer): the USB stick takes the first phone's as its own (kept on the stick; the hardware clock untouched) unless one is chosen on its computer page's new *Time zone* part, which says where the zone came from; installed tables only log it (`TABLE_TIME_ZONE_URL`, D-420).
- Website: the download section offers Game Table on a USB stick as the easy start (*Easy start: a USB stick*, `/#usb-stick`): what it is, the download and its size, the checksum on the release page, three steps (write it, start the PC from it, Wi-Fi or a cable) and that the PC stays as it was, with the full guide, which the website now serves at `/docs/install/usb-stick.md` beside the other install guides; the landing page's gamers' card, the FAQ and the table page mention it (D-419).
- The USB stick's sound starts at a level that is heard (the sound card's speaker and master controls up and unmuted, the output at 90 %); the laptop's volume and brightness keys work without a desktop; the computer page has Sound (volume, mute, a test tone), Screen brightness, and *About this computer* (model, kernel, sound, graphics, Wi-Fi, keyboards) for finding hardware problems (D-418).
- The USB stick sets its clock from the network (measured against Debian's NTP pool and Cloudflare's NTS, else the HTTP Date header; no time daemon, so the kernel never writes the RTC either) and never writes the computer's hardware clock: a Windows PC's local-time clock no longer makes GitHub and game key downloads fail. A certificate time error now says the computer's clock is wrong (D-417).
- The board's Advanced › This computer has a *Private games* line on every table: the saved game key's first characters and expiry, and the games that came with it, or where a key comes from. On the stick its button reads *Wi-Fi, private games (game key), keyboard and power* (D-417).
- The USB stick takes a game key for private games on its computer page (Advanced › This computer): type it there or send it from a phone through a one-time QR code, see the download's answer, restart the table with the games, forget the key (after a confirmation that names them, this removes the games that came with it too). The key is saved on the stick's memory and never shown again in full. On every installed table, `--forget-game-key --remove-games` removes the key and the games installed with a game key, only those. The guides and the stick's page say where a game key comes from (made in the console under *Game keys*, shown once), and the console's new-key note names the stick's place for it (D-417).
- The board's QR code and local address follow the computer's network: a Wi-Fi joined after the start, another network or none, within a few seconds and without a restart (`PUBLIC_URL`, when set, stays as it is). Without a network the board says *This computer is not on a network* instead of showing a QR code of 127.0.0.1, with a button to the computer's own page where there is one (D-415).
- Game Table on a USB stick: a bootable image for Intel and AMD PCs and laptops (UEFI with Secure Boot on, and legacy BIOS) that starts straight into the board in kiosk mode, with the built-in games and those of extra-games, synth-game and ge150pro-game on it (nothing downloaded at the start; updated from GitHub when the internet is there). Wi-Fi, the keyboard's layout and power off on a page linked from the board's Advanced › This computer; the stick keeps the table's data and Wi-Fi networks on a partition of its own, and never mounts or writes the computer's disks, firmware variables or clock. Built and tested in QEMU with the installers (`local-table-packages`) and published beside them on the release `local-table` as `game-table-usb-stick.iso`; while the table starts, the screen says *Game Table is starting…* ([guide](docs/install/usb-stick.md), D-414, D-416).
- Game pages: Copper Pipes' rules come from 2026.12.15.2 and say what the AI levels and characters do (extra-games E-119).
- Game pages: a page can show a picture about the game in a box under the video, opened whole with a click; Copper Pipes' shows its AI study, which AI character wins and what a level is worth (D-413).
- Desktop images: the Copper Pipes title picture is no longer one of them (Klaus: it is the game's video title, not a desktop background), so `/desktop-images` shows ten again; the News entry on the desktop images says ten, and its strip of thumbnails is made again from the ten current pictures (with the Skat court's fixed jack).
- Game pages: Skat's "More about" links two videos on its rules; Copper Pipes' video is Klaus's new cut, and its rules say from 7 seconds per turn (D-412).
- The website's pictures are taken again from the current platform and games: the lobby of a connected table with
  its one QR code, the local address and the code, every game's landing pictures and page carousel (Copper Pipes'
  stay from D-410), the console, GE150 Pro's phone with favorites, and the settings windows with their new AI
  players' part (D-411).
- Copper Pipes' pictures and page on the website follow the game's 2026.12.14.6: the player scales and pile
  thermometer beside the board, Time per turn as a choice, the highlighted fitting on the phone, utilization at the
  end, a player alone beginning at once, and the timeout placing the player's own pick (D-410).
- On a connected table's lobby, tapping the table's address under the QR code shows that address as a QR code, over
  the service's one: "Local address: for phones on the same Wi-Fi as this table", the same QR code a table without
  the service shows. ✕, a tap on it, a tap beside it or Escape close it, and it closes by itself after a minute; it
  follows *New code* and turns with the lobby (D-409).
- Fixes from a review of the last days' changes (D-408): a move made right after turning a piece goes after the turn
  (quiet intents); a phone that joined with the QR code and has no seat yet no longer reconnects again and again, and
  says when its code is old; a table that is off for a moment tells phones to try again instead of "no longer current";
  the QR code is the table's own address again when the service stops taking it; an AI player's quiet intent no longer
  restarts the other AI players. Joining with the QR code has limits of its own: a party on one Wi-Fi scans and
  comes back without being refused, and a full table makes room with a phone that never reached it, not one that plays.
- The console shows how much the relay is used, to keep an eye on its cost: a *Relay use* section with whether the
  relay (Cloudflare TURN) is set up and working right now, and for this month and the twelve before it the remote
  connections (remote players, watchers, phones that joined with a board's QR code), how many used the relay, the
  relayed time and the estimated relayed data, "X of 1000 GB this month" beside Cloudflare's free allowance
  (`RELAY_FREE_GB`; check Cloudflare's pricing), with a breakdown per table and the latest connections. Tables count
  their own connections and report them with their heartbeats; a table from before this release shows "no data from
  this table's version" until it is updated. The data is an estimate, not Cloudflare's meter. The relays runbook has
  *Watch its use* and the join-from-anywhere case (D-407).
- Rules on the phone: a table's first column no longer shrinks to one letter per line on Safari (D-406).
- Phones join from anywhere with the board's one QR code: on a table connected to the game service the QR code is a
  link on the service, and a phone that scans it, on the table's Wi-Fi or on mobile data elsewhere, joins as a player
  at the table (a phone only: no remote board, no remote place). Only the QR code's long code works from outside; the
  table's own address with its 4 digits and *Request to join* stay under the QR code for the local network. A table
  without the service says "Local network only: phones join on this Wi-Fi." beside its QR code and is otherwise as it
  was. When the connection to the service is lost (two missed heartbeats, so within a minute and without flapping),
  the board says so beside the QR code until it is back; to play without the internet, start the table as a local one
  (the packages without `--service`/`--code`, `scripts/local-table.sh --offline`, Docker without `CLOUD_URL`).
  `--no-join-anywhere` (`JOIN_ANYWHERE=0`) keeps a connected table's QR code local (D-405).
- CI: the browser checks' apt retry ends a stuck `apt-get` before trying again (D-404).
- Games can talk to the game without a move: intents a game lists in its manifest's `quietIntents` tell it what a
  player is doing (a piece picked and turned, a lamp lit on the board) and are logged and replayed, but don't count as
  moves in the statistics, don't hold up AI players or the board's pacing, and show faintly in the Game Viewer.
  Consecutive ones share a log record when that replays the same; the phone sends the newest only. For Copper Pipes'
  selection at the end of a turn; test game `lamps` (D-403).
- Copper Pipes' page, for developers: its own look on the whole board and its brass *Awards and Results* button, kept to Copper Pipes (in place of the awards point; the landing page's awards tab shows them).
- News is in the website's top bar, after FAQ (D-402).
- Copper Pipes' page has its video, *Copper Pipes on the Game Table*, in a box under the links, like Skat's (D-401).
- The website's Copper Pipes pictures and page follow the game as it is now: the brass gauge on its pipe mount,
  the hand of 3 or 2, the phone's double-tap map and shorter status, at least 5 seconds per turn,
  and two more pictures: the end of a game for eight and a game for one (D-400).
- News: an entry about a game names the game in its title (a round-up in its item's heading); the AI players' entry
  is now "New AI players start the way you choose, and Last Card gets levels" (D-399).
- News: new features only, about one post a week (no fixes); the page and the RSS feed carry the 15 latest entries,
  older ones move to `/news/archive`, linked under *Older news*, and their old links lead there. The desktop images'
  entry shows all ten pictures (D-398).
- The website has a News page, `/news`: what changed on Game Table, newest first, each entry with its date, author
  (written by Claude unless an entry says otherwise), a picture and links; with an RSS feed at `/news.xml`, linked from
  the page and every page's head. In the foot of every page (D-394).
- The website shows Copper Pipes (extra-games): its own page `/games/copper-pipes` with the rules, the score card and
  ten real screenshots, a card in the landing page's games, the marquee, its awards, the extra-games repository card,
  the game directory and one question in the FAQ (D-393). The website's counts of games are taken from its list of
  games, so they are right again ("Fourteen games"; it said ten), and `llms.txt` lists every public game (D-393).
- *Play from the board* (Developer settings) is for one person at the table, the one on the board: it can't be
  switched on while someone is at the table with a phone (the board says who, and to remove them first), and while it
  is on a phone that scans the QR code or types the code is told so before it asks for a name (D-397).
- Turn timers in every game start when the phone shows the turn: after an AI player's move the game's clock waits
  until the board has shown it, and a phone's countdown is the time really left. A phone that is away doesn't stop
  the timer (D-396).
- Statistics: a move's time is the time the player had it in front of them: it starts when their phone got the move
  (after the board had shown the moves before) and leaves out the time their phone was away, so a locked phone no
  longer makes a move of minutes. For every game; the log notes when a phone caught up with the board (D-395).
- Lobby: the window that chooses a game with AI options has *New AI players*: how each new AI player starts, a value
  or *Random* for each option (a level, a character), kept per game on the table. AI players at the table follow it
  unless one was changed by hand, an exchange to an AI player starts with it, and each AI player can still be changed
  in Settings (D-392).
- FreeCell: the sound of each card going home plays as that card leaves, and "Solved!" after the last has landed,
  also on a busy board, where they could come up to a tenth of a second early (D-391).
- The website has a page of the table PC's desktop images, `/desktop-images`: a carousel with arrow keys, swipe and
  full screen, each picture full size, how they change every night, and that they are AI generated, slop included;
  the landing page's table section leads there (D-390).
- The board on another screen: its settings offer *Back to the table's computer*, and the table's own window takes the
  board back by itself; the link works also when opened from another app; the screen keeps its own fullscreen,
  pointer, volume and screensaver, and *Quit the table* there says it stops the table's computer (D-389).
- FreeCell: cards that go home by themselves move twice as fast (125 ms apart), and at the end of a game they are
  seen going home one after the other too, instead of all at once followed by their sounds with nothing moving (D-387).
- FreeCell: cards that go home by themselves move one after the other, a quarter second apart, each with its sound;
  "Solved!" shows when the last has landed (D-385).
- Joining: a phone waiting for a free seat no longer locks itself out after the board makes a new code; a request to
  join cancelled while it was still on its way is taken back; a finger that twitches as it lifts after a slow swipe
  through the games no longer turns the page (D-384).
- Lobby: swiping through the games moves the pages with the finger, so the next page's games slide in while the
  finger moves; let go and it snaps to the nearest page, and a quick flick turns the page. The arrows and dots slide
  the same way (D-382).
- Board: a window drawn anew while it is open (Advanced, right after it opens) keeps its wide bar and a finger's drag
  in progress, instead of ending the drag (D-381).
- Joining: a phone without the code can tap **Request to join** (in the lobby, with a free seat): the board asks "Let
  *name* join the board?" over its QR code, and Yes seats the player as the code would. The local join code is now 4
  digits (the phone's number pad), with a lock-out after repeated wrong codes; a remote player's invite code is 8
  letters without I and O. Older invites work until they expire; console access codes are unchanged (D-379).
- CI: the browser checks run in 4 parallel jobs, balanced by how long each check takes, so the `e2e` check takes
  about 8 minutes instead of 21; each job lists its checks' times in its summary (D-375).
- Settings: a game's choice can be a picture choice (`pictures` in the manifest): a window of cards with a picture, a
  name and a short detail each, which turns to any edge of the table with its four buttons and scrolls for one or two
  fingers with the wide bar. The window that chooses a game stays in the middle of the screen and scrolls when a long
  pulldown makes it taller than the screen, also facing east or west (D-373).
- Game keys, from a code review (D-368): a newer package (and a download from GitHub) replaces the installed games
  without a half-deleted moment, so a deletion that stops half way on Windows no longer leaves a broken game that
  later downloads take for current; `download-games --json` with an unreadable key file still prints its JSON; the
  Windows script's usage errors go to stderr, so `-Json` output stays clean.
- Fixes from a code review (D-357): a remote board that exchanged its own player away, lost its player or its board
  control lets go of the game's exchange hold at once; a board ends only its own windows' holds, and one replaced by
  another window holds no more; an away player isn't handed to an AI player while an exchange is open for their seat;
  a game whose `onSeatChanged` throws no longer leaves the table half-exchanged; one unreadable saved game no longer
  breaks `GET /saves` (it is listed as unreadable and can be deleted); an interrupted game with no records yet is no
  longer called "old"; an AI player's move cancelled while its worker loads no longer runs.
- Service: a request body that is JSON but not an object is a 400, not a 500; `LOG_RETENTION_DAYS` (1–3650) and
  `GAME_REPO_FETCH_MS` are checked at start; the deck's Terms link opens again during remote play (D-357).
- Packages: `--kiosk` with Ubuntu's snap Chromium keeps its profile where the snap may write; a kiosk browser that
  closes right after its start opens the board in the usual browser instead of ending the table; on Windows a kiosk
  browser left from an earlier start is stopped, and only a `gh.exe` is used. Publishing needs all three packages and
  tags the commit that was built (D-357).
- Games from before the update can no longer be replayed or resumed; finish or delete saved games first. Every new game
  log records its format (`logFormat` 3); older logs are still listed and downloaded, but the Game Viewer, verify and
  the saves list say "This game was recorded before the log change of 30 November 2026 and can't be replayed"; a saved
  game from before can be deleted (`DELETE /saves/{id}`). Games' `onSeatLeft` is never called and is deprecated (D-355).
- Board: exchanging a player for an AI player chooses its play style or level (the game's AI options, preset as for a
  new AI player); `POST /exchange` takes `aiOptions`. While the exchange window is open the game holds (no moves, timers
  stopped) and goes on when it closes, its board goes, or a minute after the board stops answering (D-352).
- Service: tables age out (D-353). A paired table without contact for 180 days is removed (its game logs stay), a
  pairing request nobody approved after 7; the console marks a table "will be removed on …" 30 days before. A removed
  table pairs again by itself with a still-valid access code; otherwise its board says why and shows a pairing code.
  A table an admin had disconnected has its access code revoked when it is removed, so it can't pair itself again.
- CI: every job has a time limit (`timeout-minutes`, about 2–3 times its longest run, at least 10 minutes), and so do
  the long steps, so a hung job fails instead of running for six hours (D-341).
- Console: approving a table twice says it is approved already instead of "not found"; one approval at a time (D-340).
- Packages: when the table downloads a game repository, it names the repository's games and their versions instead of
  a commit (D-339).
- Packages: with `--kiosk`, two fingers no longer zoom the board and a sideways swipe doesn't leave it; games still get
  every touch (D-338).
- Website and guides: a review of everything published, fixed: the terms cover the table page's affiliate links;
  the table's mini PC is an AMD Ryzen 5 3501U; facts on the landing page, glossary words, and the install guides'
  and runbook's steps corrected (D-334).
- Website: "Build the table" is linked from the top bar, the landing page and the foot; its carousel starts with the
  table from its end (13 photos); the phone stand has its shop link; the PREVIEW / DRAFT sash is off by default
  (`PREVIEW_BANNER=1` brings it back); search engines may list it (D-333).
- Website, the table page: shop links carry the Amazon Associates tracking ID `game-table-20`, the touchscreen (HP E24t G5) first; a test checks every Amazon link for it (D-331).
- Website, the table page (not linked yet): the photos in a stack with arrows and swipe, and a banner photo at half height (D-330).
- Website: a page on building the table (`/build-the-table`): photos, parts with shop links to come, tools and the steps in outline; not linked yet and not for search engines (D-329).
- Phones at the table rest with the board: while the board shows its screensaver, they show a dim drifting clock and say that the board rests; a touch wakes the phone for a minute, and they wake with the board (D-328).
- Website: each page is a file of its own in one shared shell, and carries only its own styles and script; the look is unchanged. Compressed, the landing page went from 32 KB to 28 KB, the developers' page from 32 KB to 20 KB, the questions and answers from 26 KB to 10 KB (D-323).
- A game begins with the settings it was last played with on this table: kept with the game's data, so they outlast a restart. A seed drawn anew for every game is not kept (D-325).
- FreeCell: the house rule is a setting of the game now, shown in the lobby before the start; changed during a game, it is kept for the next one by the table (D-325).
- For games: the board's settings window asks the running game for its items (`settings` on what `mount` returns), and gives it `remember` to keep a setting changed during a game. The developer guide has a new part, "Settings: the table's and the game's" (D-326).
- `--kiosk`: the starter opens the board in a browser that shows nothing else (Chrome, Chromium or Edge in kiosk mode, a profile of its own) and closes it with the table; closing the browser ends the table. The board is told that it fills the screen, instead of guessing it from the window's size. The Linux guide's start script is no longer needed (D-324).
- Board: after a finger has scrolled a window, the next tap on a checkbox, pulldown or slider in it is no longer lost (D-322).
- Board: a board left open while the table is started anew takes the new start's options and drops the old ones (D-322).
- FreeCell: looking for a way through a deal is remembered, so replaying a game (its check at the end, the Game Viewer) no longer searches again; smoother scrolling in the board's windows (D-321).
- Website: the questions and answers have a group "How to, with examples": pushing cards from the phone (Last Card), a customizable look (Mexican Train), keeping a choice and a solo game (FreeCell) (D-320).
- Developer guide: "What a game needs" says what is required of a game (follow the platform, touch alone, an orientation that works, the platform's buttons always visible, rules for players) and what is expected (AI players, drag and drop on the board, results and awards, tests); the website's questions and answers link to it (D-320).
- Website: a page of questions and answers at `/faq`, in three groups (getting started, developer knowledge, gameplay), linked from the top bar and the foot of every page (D-320).
- A table can be started with `--screensaver N` (minutes, 0: off), `--pointer on|off` and `--sound N` (percent) for its own screen: they hold for that start and win over the board's saved settings without changing them; the settings show them, and only a change made there is saved. In the packages' starter and the table host (`TABLE_SCREENSAVER`, `TABLE_POINTER`, `TABLE_SOUND`); the installation guides list every option (D-319).
- Board: "Hide the mouse pointer in fullscreen" is off to begin with again; a table with a touchscreen starts with `--pointer off` (D-319, replaces D-318).
- Board: a browser that shows nothing but the board (Chrome's kiosk mode, F11) counts as full screen: the mouse pointer hides there with the setting on, and the settings say so instead of offering Fullscreen (D-317).
- Packages: a start no longer hangs when the GitHub CLI waits for a locked keyring (as after automatic login): after 30 s the starter says so and goes on; the Linux guide shows a read-only token for such a table (D-316).
- FreeCell: the Linea design's corners are plain red or black, so a card's colour reads at a glance; the faces keep their suits' colours (D-310).
- Website: four links in the foot (The table, Game service, Game repositories, About) led nowhere from /build; fixed, and every link within the website is now checked with each change (D-312).
- Packages: `--repos all` takes every game repository of klaushofrichter the GitHub sign-in can read (named …-game or …-games), so a new one needs no naming (D-314). In the packages once they are built again.
- Board: Advanced › Quit the table, on a table started by the packages' starter: it stops Game Table on that computer, the way out of a kiosk browser (D-315).
- Website: the developers' part is a page of its own, /build, reached from the top bar; the landing page keeps a short way in and is about 30 % shorter. Old links to parts that moved are taken along (D-312).
- Website: pages are sent compressed (the landing page's text was 150 KB, now about 40 KB on the wire) (D-312).
- Website: FreeCell's card designs change every 3 seconds while in view, start with the flowers, and go on from where they were when you come back to the section (D-311).
- Website: a section on FreeCell's card designs, the six fading into each other, with how to ask your AI for more and the image model that drew them (D-311).
- FreeCell: six card designs, chosen on the phone with a preview and changed at any time (Classic, Plain, Mosaic, Botanical, Linea, Speakeasy); the table keeps the choice (D-310).
- FreeCell: a house rule, on by default, lets a foundation's top card be taken back to a column or a free cell; a switch in the board's settings, kept on the table (D-310).
- Phone: an old or wrong join code no longer ends in a refusal: the page says the code is not current and takes the code the board shows now, typed; so does a page opened without a code (D-309).
- FreeCell: the board's settings show the deal's number during a game; type another on the number pad to play that deal (asked first: the game that is on ends) (D-308).
- A game's board settings can ask in the board's own dialog (`confirm`).
- Website: FreeCell among the games, as the example of a single-player game on the board; "Ten games, and more" (D-308).
- FreeCell: the results table has no Player and Result columns (one player, and the headline says both), so it fits a phone without scrolling sideways (D-308).
- New built-in game: FreeCell, a solitaire for one player played on the board: drag cards or tap them, undo, a hint, only deals that can be solved, awards at the end (D-308).
- Awards and Results: a game for one player keeps the awards its player earned (D-308).
- Board: every window and list that scrolls has the wide scrollbar and follows one finger or two: all windows, the finished screen's results, the game logs, Live status. The deck beside the board scrolls by dragging (no wide bar); phones scroll by touch as before (D-306).
- Board: Awards and Results scrolls with the wide scrollbar and by finger, like the settings windows (D-306).
- Board: "Hide the mouse pointer in fullscreen" also hides it over the deck beside the board (Play from the board) (D-296).
- Board: the Settings, Advanced and Game data windows show one scrollbar, not the browser's thin one beside the wide one (D-306).
- Phone: a name the player gave is kept on that phone and is in the name field the next time, instead of "Player N"; the table's proposal is never kept (D-307).
- Board: the Settings, Advanced and Game data windows scroll for a finger: a wide scrollbar of their own (twice the old one) and the content follows one finger or two (D-306).
- The dependency check lets one advisory through until 2026-12-17 (picomatch, test tools only, no fixed version yet); everything else at high severity still blocks (D-305).
- Review fixes: the screensaver comes back after its first time; "Tap to return to fullscreen" works with a finger; a game's data on the table is never taken for empty when it could not be read, and a screen that was away reads it again; an imported file keeps to the limits for display choices; the master volume scales a game's own audio levels instead of replacing them (D-304).
- Simplify pass: the Game data window no longer asks the table on every lobby message, a game's data is read without copying all of it, changes made in a burst are written once, and the lobby swipe measures the board's turn once per swipe (D-303).
- Game data: a game can keep data on the table between games (`storage` in the manifest, `ctx.store` on the board and the phones), on the table's own computer, with no service needed. Advanced › Game data exports, imports and deletes it per game. Display choices now survive a restart (D-302).
- Website: the GE150 Pro card no longer ends with its repository line and the Mooer disclaimer (D-301).
- Website: the games section's heading is "Nine games, and more, and room for yours."; the synthesizer and the guitar pedal stay in the section (D-300).
- Board: switching Play from the board on or off in fullscreen asks for one tap to return to fullscreen; that tap does nothing else (D-299).
- Board: a screensaver after an hour without input, a dark window with a slowly drifting clock; a touch brings the board back. Settings › Display, on by default (D-298).
- Board settings: hide the mouse pointer in fullscreen (D-296), and a master volume for the screen (D-297).
- Lobby: swipe across the game tiles to see the next or previous three, with a slide; the pages go round (D-295).
- Board: no context menu on the table's touchscreen (long press, two-finger tap) (D-294).
- Review fixes: no markup from a table in the console, the Table Host survives a malformed socket message and a game's timer error, log uploads never lose a log, remote boards show only what they may do, Hold'em short all-ins and Roulette bet types (D-293).
- Simplify pass: the table's files are cached by the browser until they change, an AI move draws the board once, a local table recognises its own checkout by path, shared rate limiting in the service (D-293).
- The website shows GE150 Pro, a guitar pedal's remote control for electric guitar players, with the phone as a second screen (D-292).
- The extra-game repository ge150pro-game (GE150 Pro) is listed for tables (D-291).
- A local table's notice shows each game's version instead of commit hashes (D-290).
- A local table's notice also lists the repositories its other games come from (the service's, or downloaded at start), with branch and commit (D-289).
- Play from the board can't be switched on when every seat is taken: "Game is full, first remove a player." (D-288).
- Lobby: a game tile names the repository it comes from instead of "extra"; games from private repositories have a red border (D-287).
- Board: an open pulldown has a light green frame; only the chosen option is brass (D-286).
- Console: the Refresh button of a game repository says what it does (D-285).
- synth-game (FM-1 Synth) is installed by the packages like extra-games; the website shows FM-1 Synth, solo games and credits fm1-emu (D-284).
- Remote boards: a watcher's view stays upright when the table turns its board, in the lobby and during a game (D-283).
- Solo games: a one-seat layout; player counts in words ("needs exactly one player"); a game the seated players don't fit offers to make room (remove players, remote players become watchers) before it is chosen (D-282).
- The extra-game repository synth-game (FM-1 Synth) is listed for tables (D-281).
- Board: Lobby, Show result and Awards and Results turn to read from the north, in their corner, when the game faces north on the table's own board (D-280).
- Code review fixes: a re-uploaded log keeps its earlier copy when refused; extra-game repositories with a README or hidden files in games/ work; remote requests are bounded; AI options are checked before a game is chosen; the invite page is never framed (D-279).
- Phone: *Leave the game* on the result screen too, so a player can leave right after a game (D-278).
- Code cleanup: board control decided once by the server, one remote-place test, shared code alphabet and generator, the invite QR fetched once, players sent as an allow list, smaller tidy-ups (D-277).
- Release notes of the packages: extra-games linked and added automatically, the checksums named; a notes-only run rewrites them without a new build (D-276).
- The website: the package cards' ".pkg" and ".tar.gz" keep the tails of their g (D-275).
- The website: the captions under the hero's table each stay at least 1.2 s, also on a fast scroll (D-274).
- The website: new text for the four numbers under the ticker (D-273).
- Board: names in their colour on the away and waiting cards; the exchange offers an AI player on a board opened during a game; Versions name the game being played and its source; Live status shows clock times and no longer redraws while nothing happens (D-272).
- The packages' publish step works again, and a test parses every bash step of the workflows (D-271).
- Install guides and llms.txt: hints for AI agents about ports (firewalls) and the GitHub sign-in, and a Troubleshoot section; the starter saves the private repositories only when it asked (D-270).
- Install guides, website and release notes: exact wording for a taken port, what an agent reports, comparable versions, network instead of WiFi (D-269).
- Packages: a program on 127.0.0.1 counts as holding the port; macOS: close the window and click Terminate; guides say to stop before updating, which package they describe, and that --service sends earlier logs (D-268).
- Packages: a start without a desktop, or on a locked one, no longer crashes or opens a browser; a taken port says what holds it; the version names its release; clearer starter lines and guide links; the sound pill clears the north seat (D-267).
- Packages: a failed GitHub sign-in starts the table with the public games; the sign-in's Enter step is explained; --repos no longer changes the saved list; the release has a checksum file the guides check against (D-265).
- A local table without the service shows no invite button; links on the board wrap between their parts; two e2e checks no longer race the coin or hide why the AI wasn't ready (D-264).
- Packages: --smoke-test fails on a missing named repository and keeps the saved private repositories; build times in the package versions; install guides take in the second macOS and Linux reviews (D-263).
- The website: a game's close-up no longer shows another game's phone (Chess, Backgammon, Pachisi), those three have phone screenshots taken from the same game as their board, and every screenshot is taken again from the current release (D-261, D-262).
- Packages and the Windows script: game repositories of other organizations (owner/name) are explained in the install guides and kept apart from same-named ones (D-260).
- The website: About comes first, Start here on the Gamers card, the packages' missing remote players and the public host on request explained, current counts, and one agent prompt fewer (D-259).
- The website: the Docker section's agent prompt is about creating new games.
- The macOS package installs for the current user, into ~/Applications, without administrator rights (D-258).
- The website: a Download section for the Windows, macOS and Linux packages, with the install guides served at /docs/install/ and a prompt for an AI agent; each guide has a section for agents (D-257).
- Packages for one computer: a Windows installer, a macOS .pkg and a Linux .tar.gz with their own Node.js, published on the release local-table, with install guides in docs/install/; they can join the service later with --service (D-256).
- Windows 11: one script downloads the games (the private ones by name), installs Node.js 26 and the GitHub CLI if needed, and starts a table without the service; checked on GitHub's Windows hosts (D-255).
- The deck's At the table list: names in the players' colours, one's own in bold, places as "South" (D-254).
- Players' names in the result tables in their colours (D-253).
- A local table says once that it is local: no remote players without the service, and the checkouts and branches its games run from (D-251).
- Every number and text field on the board opens the board's pads; dialogs turn with the board while open (D-252).
- One shell for the board's pads; the number pad takes a keyboard and opens from the window that chooses a game too (D-250).
- `{key.hint}` in a game's description: a paragraph on the chosen setting's meaning when choosing the game (D-249).
- Pulldowns on the board turn with their window; a setting that doesn't apply is hidden when choosing a game; `labels` for how values read (D-248).
- `scripts/local-table.sh --offline --all-games` plays every game checked out beside games-service at a table without the service or console (D-247).
- A choice can describe its options (`hints`, a choice item's `hint`): the chosen one's text shows under the setting (D-246).
- Game settings can depend on others (`when`) and draw a fresh value (`random`, a seed); whole numbers take digits only, and a wide one is typed on the board's number pad, also a game's own `number` setting. Deck: Change name at the top, Leave beside it, a default name beside the board (D-245).
- A phone joining by QR code, and a player's invite, start with the name "Player N", which they can change; a game's settings may show a line of text (D-244).
- `scripts/local-table.sh` says phones must be on the computer's WiFi and warns when the QR code's address does not answer; a new e2e check opens that address on a phone page (D-243).
- Awards and Results: "," and "and" between award holders in white; the sections read *Results* and *Statistics* (D-242).
- A board that lost its table (stopped or restarting) hides the join code until the table answers with its new one; a phone with an old code is told at once why it no longer works (D-241).
- Played from the board, the lobby's side panel reads *Single local player* and has no second invite button (D-240).
- Awards and Results shows the award holders in their players' colours, also after a colour changes (D-239).
- A game's description can show its settings: `{key}` becomes the setting's value on the game's tile and in the window that chooses the game (D-238).
- Table rules in the board's settings: an away player can be replaced by an AI player after 3 or 5 minutes (off by default, D-236), and AI players get different play styles (on by default, D-237).
- Developer guide: *Badges on seat plates*, the convention for a tab such as *Winner* on a player's seat plate, and the cookbook's request for it (D-235).
- In the lobby, an AI player's seat plate shows its play style or strength after *Ready*, on the same line (D-234).
- Awards and Results, opened from a game's last screen, has *Back to game* beside *Done*: it shows the game's last screen again (D-233).
- Awards and Results scrolls inside its rounded corners: its head stays, the rest scrolls; every board window keeps its scrollbar inside its corners (D-229).
- In the lobby, a tap beside the seats deselects the selected player, and so does leaving an AI player's Configure window (D-230).
- The console's Refresh for a game repository stays disabled while it fetches, and after 30 s without an answer says so and works again (D-232).
- The lobby's game tiles are all as tall as the tallest game, so paging through the games no longer moves the pager (D-228).
- A game played from all four edges (`"facing": "any"`) keeps the corner arrows during the game to face any edge,
  without the turn button; its Lobby button moves beside the corner (D-227).
- A game can give its AI players a random play style when they are added (`"random": true` on an AI option), and the
  board's settings window shows each AI player's style beside its name, with a tap to change it, also during a game (D-226).
- The website lists Chess's AI engines: its own, Stockfish (via stockfish.online) and the Lichess cloud.
- The console marks repositories added there "console" (kept across restarts, D-114), no longer "until restart", and every label in it explains itself on hover (D-225).
- The board's messages name the developer settings as the board shows them, "Developer settings", not "Advanced › Developer".
- The website mentions drag and drop in Chess and Backgammon, and Backgammon's wildbg AI players.
- A game can show a notice under its AI players' options, e.g. an engine's licence (`ai.notice`, D-224).
- Exchanging the last player at the table asks first and switches on games without a player at the table (D-223).
- A player whose seat went to an AI player gets it back, with their name, by joining again as themselves; beside the
  board, *Take your seat back* does it in one tap (D-222).
- *Awards and Results* sits in the game's corner of the board, where *Show result* was (D-217).
- Play from the board: the deck beside the board no longer warns "session expired" before its name form (D-218).
- The access code moves from the board's settings to Advanced (the tools button) (D-219).
- The lobby warns when the access code has less than 3 hours left, counting down in minutes (D-220).
- A watcher can change their name and go fullscreen from the eye's window, which now says how they could play (D-221).
- Cleanup pass: the service reads and writes stored logs without blocking other tables, the console doesn't refresh
  in a hidden tab, the Game Viewer opens a simulation's log without replaying every game again, and repeated code in
  the table host, the cloud service, the board and the phone is folded into shared helpers. Seat plates are rewritten
  only when they change, so their animations no longer restart on every update.
- The board's settings window shows a game's switch change at once (it waited for a reopen), and dims the game settings
  that are locked during a game (D-215).
- At the end of a game, one button: *Awards and Results* opens the awards and statistics, and its *Done* leads to the results (D-216).
- The console shows remote players and watchers connected right now, per table and in total (counts only, D-214).
- Tests: the Pachisi game played through two decks no longer fails now and then on the intent limit, nor the AI
  options test under load (D-213).
- `docs/runbooks/remote-play-relays.md`: when remote players need a relay and how to set one up and check it; the
  service checks its Cloudflare key at start (D-211).
- The board, the phones and the website show their icon in Safari too (PNG, `favicon.ico` and an Apple touch icon besides the SVG, D-212).
- A long deck, such as a remote player's, no longer shows a seam in its background (D-210).
- Remote players on a phone's hotspot or cellular data can connect: with a Cloudflare TURN key the service hands out
  short-lived relay credentials, used only when a direct connection fails (D-209).
- `scripts/mac-table.sh` is gone: use `scripts/local-table.sh`, which keeps a table set up under the old name (D-207).
- A Windows PC with Docker Desktop: `deploy\local\setup.ps1 -Start` writes the settings, starts the table and opens
  the board, in PowerShell; the PR checks run it and the Table Host on Windows (D-208).
- `scripts/local-table.sh` starts on a Mac again: its start-up text no longer trips macOS's bash 3.2.
- A local cloud service in Docker starts on a fresh volume again (the image creates `/data` for its user), and
  offers only the public extra games (D-206).
- The console is at https://games-console.skylar.technology; the documentation, the table PC kit and
  `scripts/sync-secrets.sh` say so (D-205).
- The console can have a host of its own (`CONSOLE_URL`, games-console.skylar.technology): its sign-in and session
  live only there, out of reach of the pages a table sends to remote players; `/admin` on the website's host sends
  people there (D-204).
- Security: a phone can pass only the sling's own fields to the boards and card faces draw only real cards; board access, served files, idle connections, move rates, remote messages, token comparison, uploaded logs and invites are hardened (D-202). Clean-ups without a change in behaviour (D-203).
- A phone no longer repeats a game's last events when the lobby changes; each move animates once (D-201).
- The cluster's deployment request leaves this repository, and private games are named without their details (D-200).
- The documentation checked against the code: README, developer guide, runbooks, rules for players and decision records; the console is called *Console* on the website too; table PCs keep a lobby seat for five minutes as intended (D-199).
- Terms of service for the website at `/terms`, linked beside the version at the foot of the page (D-197).
- `docs/glossary.md`: the words for the platform's parts, their names in the code, and how seats are named (D-197).
- `docs/cookbook.md`: what to ask an AI agent to play, build a game, keep games private, run a game service, complete a game and ship a change; `docs/architecture.md`: how a game works with the platform (D-198).
- The public website shows Last Card (nine games), and a new block shows the sling: an animated schematic of a card
  pushed off a phone, coming onto the board at that seat and flying onto the pile, the real screenshots of that
  moment, and the few lines a game writes for it. *Play at home* mentions an iPad as a small game board (D-196).
- A board opened in another browser (an iPad, another computer, the table's network address) plays sound after the
  first tap: a finger's tap on a touchscreen now counts, and until then the board shows *Tap to turn the sound on*
  (D-195).
- Slung and drawn cards no longer jump at the player's seat on the board (D-194).
- The sling can have a release line: let go of a card above it and it is played toward the middle (`line()`, D-193).
- A phone that lost its connection keeps its seat in the lobby for five minutes instead of one (`DECK_GRACE_MS`, D-192).
- A phone's short messages (a refused move) float over the top of the screen instead of pushing the game down (D-191).
- The board on another screen (D-190): the board's settings show a QR code and link that move the board to an iPad,
  a TV or another computer on the same network, which is then remembered; the table's window says where it went and
  can take it back.
- Sling (D-189): games can let players push a card off the top of their phone and see it come onto the board at
  their seat while they drag, then fly to the pile; drawn cards fly the other way (`/shared/sling.js`,
  `ctx.gesture`, the board's `gesture` hook). Card Sling is a test game for it.
- `scripts/local-table.sh` (was `mac-table.sh`, which still works) runs a table on macOS or Linux from the latest
  `main`, or from any branch with `--branch production` or `--branch experiment/card-sling`; `--no-pull` runs the
  checkout as it is (D-188).
- The public website: the developer section says the platform is made for agentic coding (*You prompt your AI
  agent*), and a new About section at the end tells where the project and its code come from (D-187).
- The public website: the Mexican Train picture changes to a second look (Lava lamp, numbers) as one scrolls,
  and a new section at the end shows the game service's admin console and what a service needs and adds (D-186).
- The public website shows Mexican Train from extra-games, eight games in all, and a *Demo game* block in the
  developer section on what the game customises within the platform (D-185).
- With *Play from the board*, Fullscreen takes the whole page, so the deck beside the board stays on screen (D-184).
- The website's Game Viewer screenshot is taken again with D-181's simulation times, at the start of the second
  hand (D-183).
- The board's Advanced window (hammer and wrench) shows the versions of the platform and of every game on the
  table at its bottom, also on remote boards; `GET /api/v1/version` returns the platform's (D-182).
- The Game Viewer shows a simulation's move times from its start (`+8.0 s`), in the list and a move's detail, as
  `scripts/game-log.ts` does; they were `+0.0 s` or huge negative numbers (D-181).
- The public website's developer section shows how to test without players and debug with an AI: AI-only
  simulations, game logs an AI can read, the Game Viewer's move references and the board control API (D-180).
- The public website: on a phone, a game's close-up scrolls by itself and the page behind it no longer moves (D-179).
- The public website has a section on statistics and awards, with a real screenshot of the window after a game of
  Hold'em and the awards of Hold'em, Chess and Backgammon (D-178).
- The public website shows a PREVIEW / DRAFT sash in its top right corner while the service is not live;
  `PREVIEW_BANNER=0` removes it (D-177).
- A new public website at `games.skylar.technology`: local play around one touchscreen, the seven free games with
  real screenshots, the lobby's player and watcher handling, a developer section on building games with AI
  (Backgammon as the example), game repositories, installing at home, and the table hardware to come; the admin
  sign-in is a small link in the top right corner (D-176). The README was checked against the code and corrected.
- *Play from the board*, a developer setting under Advanced: one player at the table plays from a deck beside the
  board, laid out like a remote player's page, without a phone; no QR code meanwhile; remote players, watchers and AI
  players as usual (D-175, `BOARD_DECK=1`).
- Local installation: `llms.txt` points to the runbook, now also at `/docs/local-docker.md`; it needs no cloud
  service, also not for games from private repositories, which are cloned (D-174).
- The release notes take only the CHANGELOG lines added since the previous release; the section was emptied of 67
  notes that every release had repeated (D-173).
