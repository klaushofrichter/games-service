# Decision log

Decisions that shape the Game Table platform, newest last. Each entry records what was decided, why, and who decided. "Klaus" marks product decisions from the project owner; "Claude" marks implementation choices made while building, which Klaus can overrule. The full reasoning lives in the *Game Table — Concept & Architecture* document.

Format: **D-nnn · date · decided by** — decision. *Why:* reason.

Records are history: an older record is not edited when a newer one changes it. Where that happened:

| Earlier | Changed by | What changed |
| --- | --- | --- |
| D-004, D-005 | D-118, D-175 | Developer settings: games without a player at the table, playing from the board |
| D-013 | D-080 | Corner buttons replace the 90° and 180° buttons |
| D-029 | D-096 | The repository is public |
| D-031 | D-068 | Node 26 instead of Node 22 |
| D-036, D-071, D-097, D-098 | D-114 | The service's state is SQLite on a volume, not in memory or PostgreSQL |
| D-044 | D-084 | Roulette's seats |
| D-046 | D-079 | Hold'em for up to 8 players |
| D-057, D-106 | D-159 | Remote boards with control change colours, AI options and settings |
| D-088 | D-106, D-127 | Player colours; the gear stays put during a game |
| D-091, D-102, D-107 | D-127b | Calendar versions for games |
| D-102 | D-109 | Pachisi's pieces default to icons |
| D-112 | D-135 | A language-model AI player is postponed |
| D-118, D-120 | D-128 | Simulation, game logs and the developer setting move to *Advanced* |
| D-118, D-119, D-144 | D-159, D-171 | Nobody leaves a running game by timeout; `onSeatLeft` is no longer called; `replace-with-ai` is gone |
| D-125 | D-171 | `seatColors` is always empty |
| D-134 | D-141 | No two-minute limit on *Show result* |
| D-159 | D-166 | Tappable names replace the *Exchange…* buttons in the settings |
| D-167 | D-168 | Watching is a mode of its own |
| D-171 | D-172 | Rejoining by name |
| D-172 | D-222 | A seat handed to an AI player comes back to the person who joins with their name |
| D-159 | D-352 | The exchange window chooses the incoming AI player's options, and the game holds while it is open |
| D-032, D-090, D-116, D-126, D-159 | D-355 | Logs from before 30 November 2026 are kept but no longer replayed; saves from before can't be resumed; `onSeatLeft` is never called |
| D-352, D-346 | D-357 | The table's board names its connection in `POST /exchange/hold`; a remote board lets go of its hold without board control; the remote service worker leaves only the website's pages alone |
| D-295, D-382, D-508 | D-509 | The lobby shows one game large over a ribbon that goes round, instead of pages of three; no switch between two lobbies |
| D-356 | D-368 | The side column of a game's page stays in view only where it fits the window |
| D-374, D-375 | D-377 | The wide bar hides only when there is still less to scroll a frame later; `touch_scroll.py` takes the bar's box at once, without D-375's 2 s wait |
| D-026, D-033 | D-379 | The local join code is 4 digits; a remote player's invite code is 8 letters (no I or O); pairing and access codes keep the alphabet |
| D-363, D-375 | D-383, D-404 | The apt retry of the browser's system packages: dpkg's lock waited for 2 minutes, not 5; dpkg finishes an ended try's work before a retry; no wait after the last try; a 20-minute step |
| D-190 | D-389 | The screen's cookie is `SameSite=Lax`; on the screen, *Back to the table's computer* replaces the link; a start's screen options are not the screen's |
| D-226, D-352 | D-392 | New AI players start with the table's starting values for the game (the window that chooses it), not only the manifest's; choosing the game again with other starting values changes the AI players that still have them |
| D-049, D-066, D-379 | D-405 | On a table connected to the service the QR code is a link there (phones join from anywhere); the service connection counts as lost after two missed heartbeats, not one; the lobby's "The table is offline" reads "No connection to the game service" |
| D-175, D-288 | D-397 | *Play from the board* can't be switched on while someone is at the table with a phone (it no longer takes over that phone's seat); a phone is told before it types a name |
| D-015, D-049, D-405 | D-431 | A running game no longer pauses when the service connection is lost (or the table is disconnected); no pause window, no *Continue*; the board's note during a game replaces the pause window's line; the table logs each change of the connection |
| D-405 | D-408 | A table that is offline for a moment answers its QR code's phones "try again", not "no longer current"; the QR code is the table's own address again when the service stops taking it; the deck frame gets the key in its fragment; joining has limits of its own (reconnects with a session uncounted); a full table drops a never-answered session first |
| D-015, D-347, D-431 | D-432 | A table set up with the game service starts a new game only while connected to it (not while offline or revoked), always, not only with `REQUIRE_CLOUD`, which is gone; waiting for approval no longer blocks new games on the mini PC; a game can be chosen while the service is gone, only its start waits |
| D-416 | D-442 | The stick's starting page is a file of the stick and shows the start's steps; X and Chromium are dark until it draws |
| D-328 | D-443 | A touch on a phone resting with the board wakes the board too, not the phone only |

## Product (concept phase, 12 Oct 2026)

- **D-001 · 2026-10-12 · Klaus** — The board is the shared control surface. Every local player may operate it; there is no privileged player and no login. *Why:* the table is about people playing together in one room.
- **D-002 · 2026-10-12 · Klaus** — Players join with any display name. Saved profiles (PIN or password) may come later. *Why:* zero-friction joining.
- **D-003 · 2026-10-12 · Klaus** — No real or virtual money in the lobby. Games may use points or virtual money with no real-world value. *Why:* keeps the platform out of gambling regulation.
- **D-004 · 2026-10-12 · Klaus** — A game needs the board and at least one physical player. Fully AI games are allowed only through the simulation menu, for testing and AI training. *Why:* optimise for the in-person experience.
- **D-005 · 2026-10-12 · Klaus** — Every human player needs a private deck (phone first; tablet or PC work). No board-only play. *Why:* private information such as cards must stay private.
- **D-006 · 2026-10-12 · Klaus** — Remote players may operate the board by default; this can be restricted per table or session. Remote players are capped (default 4). *Why:* local experience first, remote as guests.
- **D-007 · 2026-10-12 · Klaus** — The simulation menu is open to anyone, protected only by a confirmation dialog.
- **D-008 · 2026-10-12 · Klaus** — Every game is logged with its configuration, seeds and every action, so it can be replayed. Logs are a zip of JSONL files, stored on the table and uploaded to the service, not encrypted, downloadable by admins or with admin-issued tokens. *Why:* replay, debugging and AI training data.
- **D-009 · 2026-10-12 · Klaus** — Log retention is a service setting (default 90 days), synced to tables so local and cloud copies expire together.
- **D-010 · 2026-10-12 · Klaus** — Terms of service are readable on the deck; no acknowledgement is required.
- **D-011 · 2026-10-12 · Klaus** — Games use the full board in their own style; a small platform-owned lobby button stays on top for player management, rotation and game changes.
- **D-012 · 2026-10-12 · Klaus** — Board is 16:9 (1080p or 4K), lying flat. Edges are North/South (long) and East/West (short), no diagonals. Every game supports North and South; East/West are optional. Seat layouts are 2, 4, 6 or 8.
- **D-013 · 2026-10-12 · Klaus** — Rotate 90° / 180° buttons turn only the orientation of text and controls; seat-to-player association never rotates.
- **D-014 · 2026-10-12 · Klaus** — Seats are auto-assigned and can be changed on the board; games may add seating constraints in the manifest.
- **D-015 · 2026-10-12 · Klaus** — No offline play. A lost service connection pauses the game with a graceful exit (wait, save if the game supports it, or terminate). Lost decks and remote boards can reconnect or be evicted; whether a game continues is up to the game.
- **D-016 · 2026-10-12 · Klaus** — Third-party games may come later; they must be installed through the service and use the common API.
- **D-017 · 2026-10-12 · Klaus** — No voice or video in the platform; players use their own tools.
- **D-018 · 2026-10-12 · Klaus** — Scale: one game at a time per table, up to 8 players, a library of 20–50 games. Metrics start with number and duration of games played.
- **D-019 · 2026-10-12 · Klaus** — Plain HTTP on the venue LAN; the table PC has no public certificate. Only the table ↔ cloud link and remote clients use TLS.
- **D-020 · 2026-10-12 · Klaus** — Remote players connect peer-to-peer (WebRTC) to the table PC, brokered and authenticated by the cloud, with TURN as fallback. The table PC is the sole game server for remote boards.
- **D-021 · 2026-10-12 · Klaus** — The deck is a full HTML page served by the table PC; no iframe sandbox for now.
- **D-022 · 2026-10-12 · Klaus** — Replay features (speed, steps, fast-forward) are game-specific and come later; the platform only guarantees complete logs.
- **D-023 · 2026-10-12 · Klaus** — Phases: 1a platform and lobby, 1b roulette, 1c remote play. Follow-up demo games: a dice/token race (Pachisi/Sorry! style) and a simple poker variant.
- **D-024 · 2026-10-12 · Klaus** — The lobby does not control game mechanics. Games expose a lifecycle (Loading, Ready, Active, Paused, Terminating, Finished) and hand a summary (prose plus JSON highlights) back at the end.
- **D-025 · 2026-10-12 · Klaus** — A game manifest declares capabilities and constraints (player counts as range or list, AI support, settings). Games requiring more players than seated humans and without AI cannot be selected.
- **D-026 · 2026-10-12 · Klaus** — Invite tokens are at most 8 characters, upper-case letters and digits, easy to read out loud.
- **D-027 · 2026-10-12 · Klaus** — AI-only games are driven through a board remote-control API, so a local AI agent (e.g. a Claude session) can run tests and simulations.
- **D-028 · 2026-10-12 · Klaus** — AI players may need host-side configuration (LLM API key, model, cost limit), declared in the manifest, kept only on the table and never sent to the service. The configuration screens come in a later phase.
- **D-029 · 2026-10-12 · Klaus** — Table PC components run in Docker; the service runs on the Kubernetes cluster maintained with `klaushofrichter/kube-setup`. Code lives in the private repo `klaushofrichter/games-service`; other games in their own repos.
- **D-030 · 2026-10-12 · Klaus** — Automated testing of the lobby from the start of phase 1a.

## Implementation (phase 1a, 12 Oct 2026)

- **D-031 · 2026-10-12 · Claude** — TypeScript end to end, run natively by Node 22.18+ (type stripping, no build step). *Why:* one language for host, SDK, games and cloud; simpler containers.
- **D-032 · 2026-10-12 · Claude** — Rules are pure functions; all randomness comes from a seeded RNG in the game context, and the host logs every input (intents, timer firings, seat changes). `replay()` rebuilds a game and the tests compare state hashes. *Why:* D-008 and D-022 need exact replay.
- **D-033 · 2026-10-12 · Claude** — Join codes and invite codes use a 32-character alphabet without 0/O and 1/I. Join codes are single-use and rotate every 5 minutes. *Superseded by D-066.*
- **D-034 · 2026-10-12 · Claude** — The board page is served only to loopback clients and receives the table key there; everything else needs `X-Table-Key`. *Why:* decks on the LAN must not be able to drive the board API.
- **D-035 · 2026-10-12 · Claude** — Phase 1a runs game rules in-process. The isolated sandbox is deferred until third-party games (D-016).
- **D-036 · 2026-10-12 · Claude** — The cloud skeleton stores state in memory (single replica) and tables authenticate with an issued bearer token. PostgreSQL and key-pair authentication come before production.
- **D-037 · 2026-10-12 · Claude** — Seat numbering: South edge first, then North, then East, then West; numbered left to right as seen from that edge.

## Phase 1b and demo games (12 Oct 2026)

- **D-038 · 2026-10-12 · Claude** — Games ship their own UI: `board.js` and `deck.js` exporting `mount(root, ctx) → { update(view, events, info), destroy() }`, plus optional CSS and `assets/`. The host serves only those files, never `rules.ts` or the manifest. A shared board kit (`/shared/board-kit.js`) provides seat positions, seat plates, rotation and countdowns. *Why:* D-011, games own the board; the platform owns seats and the lobby button.
- **D-039 · 2026-10-12 · Claude** — During a game the platform hides its own seat boxes; games draw players with the kit's seat plates (or their own). *Why:* the game owns the whole surface (D-011).
- **D-040 · 2026-10-12 · Claude** — The host sends timer deadlines and its own clock with every game message, so boards and decks show countdowns without trusting device clocks. Rules stay time-free.
- **D-041 · 2026-10-12 · Claude** — Seats carry their board edge into the game, so games can orient a player's area (Pachisi gives each player the side of the board they sit at).
- **D-042 · 2026-10-12 · Claude** — AI options are per seat, defaulting to the manifest; simulations accept one option set for all seats or one per seat, to compare play styles in training data. The configuration screens stay deferred (D-028).
- **D-043 · 2026-10-12 · Claude** — Every AI player gets one pending move after any change to the game (intent, timer, join, leave), replaced on each change; a rejected AI move is retried once. In simulations a rejected AI move counts as no move. *Why:* review found AI players stalling after timers.
- **D-044 · 2026-10-12 · Claude** — Roulette: European single zero; straight, red/black, odd/even, low/high, dozens and columns (no split/corner bets yet); everyone bets at once in a timed window, "Done" closes it early; 1–6 players on North/South edges only, so no 90° rotation; decks reveal the result only after the board's wheel stops. Three AI styles: conservative, aggressive, erratic.
- **D-045 · 2026-10-12 · Claude** — Pachisi (a Ludo-style race): 40-cell track on an 11 × 11 grid, 4-cell home columns, a 6 leaves the base and earns another roll, three sixes lose the turn, landing on opponents sends all of them home except on the four safe start squares, exact count to finish, first player home wins. 2–4 players, 1–4 tokens each. A turn timer rolls and moves automatically. AI levels: beginner (random) and average (heuristic; wins ~75% head-to-head).
- **D-046 · 2026-10-12 · Claude** — Hold'em: fixed limit (bet size doubles on turn and river, four bets per street), 2–6 players, blinds of half/one small bet, heads-up dealer posts the small blind. A short all-in under half a bet is treated as a call and does not reopen betting. Side pots per contribution level; odd chips to the first winner left of the dealer. Hole cards exist only in their owner's view until showdown. AI styles: tight and loose. The cards library (deck, seeded shuffle, hand evaluation) lives in the SDK for future card games.
- **D-047 · 2026-10-12 · Claude** — Testing has four layers: rules tests per game with virtual time, host integration tests with fake decks, a Playwright browser script per game (`scripts/e2e/play.py`) that fails on any console error, and an AI-only soak run (`scripts/soak.ts`) that checks completion, exact replay and point conservation.
- **D-048 · 2026-10-12 · Claude** — CI publishes container images to GitHub Container Registry on pushes to `main`, so the Kubernetes deployment can pull them. *Superseded by D-069.*

## Phase 1 gaps and table PC kit (12 Oct 2026)

- **D-049 · 2026-10-12 · Claude** — When the service connection drops during a game, the host pauses it: timers freeze with their remaining time and intents are refused. The board offers *Continue* (once the service is back), *Save and exit* (games with `saveGame: true` in the manifest) and *End game*. A save is the game's replayable input log, so resuming means replaying it. *Why:* D-015.
- **D-050 · 2026-10-12 · Claude** — Game settings and AI player options are edited in dialogs on the board, generated from the manifest's settings and `aiOptions` declarations. Host-side AI configuration (API keys) stays out of these screens and out of the service (D-028).
- **D-051 · 2026-10-12 · Claude** — The admin portal is one static page served by the cloud at `/admin`. It signs in with the admin token (held in the browser tab's session storage only) and covers metrics, table approval and revocation, log downloads, download tokens and retention. *Sign-in superseded by D-067.*
- **D-052 · 2026-10-12 · Claude** — Table PC kit: Debian 12 recommended, the Table Host in Docker with host networking, and a kiosk service (`cage` + Chromium) that opens the board at boot. Test games are hidden unless `SHOW_TEST_GAMES=1`.

## Phase 1c: remote play (12 Oct 2026)

- **D-053 · 2026-10-12 · Claude** — An invite is created on the board (*Invite…* in the lobby and the in-game lobby overlay). The table asks the service for it; the board shows the link, the 8-character code and a QR code. An invite is single-use: the first browser that connects through it claims it at that moment, from then on only that browser's session can reconnect, and the table seats one player per session. Invites expire after their time-to-live.
- **D-054 · 2026-10-12 · Claude** — Signaling runs over two WebSockets on the service: `/api/tables/ws` (the table, authenticated with its table token) and `/api/remote/ws` (the remote browser, authenticated by invite or session). The service only relays one offer and one answer per connection (non-trickle ICE); it never sees game traffic. ICE servers come from the service's `ICE_SERVERS` setting (default: Google STUN; add TURN for players behind strict NATs).
- **D-055 · 2026-10-12 · Claude** — The table answers with werift, a pure-JavaScript WebRTC stack, so the host image stays native-dependency free. One reliable data channel carries everything: HTTP-style requests for the board and deck files and the board API, and virtual WebSockets for the live board and deck connections. On the table these enter the normal request and socket handlers, so remote players get exactly the board and deck local players get. *Why:* D-020 (table is the only game server, P2P).
- **D-056 · 2026-10-12 · Claude** — In the remote browser, the invite page (`/i/CODE`) holds the WebRTC connection and a service worker routes the board's and deck's requests to it. The board fills the window and the remote player's private deck sits beside it (below it on phones) and can be hidden. *Why:* D-021, the deck is a full page, not a special embed; games need no changes for remote play.
- **D-057 · 2026-10-12 · Claude** — What remote players may do on the board is an allowlist: change the seat layout, and select, start, end and close games. Turning the table's board, seating, removing players, AI seats and options, saves, resuming, simulations, logs, invites, the remote settings and the local join code stay with the people at the table (remote players never see the join code). *Why:* an independent review found that a deny list let a remote guest remove every local player. The table can switch off board control for remote players (*Remote players can use the board controls* in the invite dialog); they then see the board read-only. A game can also forbid it in its manifest. At most `MAX_REMOTE_PLAYERS` (default 4) remote players (D-006).
- **D-058 · 2026-10-12 · Claude** — werift waits up to 5 s for its STUN probe, which adds that much to connection setup when STUN is unreachable. Behind the ingress the service takes client addresses from `X-Forwarded-For` (`TRUST_PROXY=1`) so rate limits are per client.
- **D-059 · 2026-10-12 · Claude** — A remote player's board turns so their own seat is at the bottom of their screen (a quarter turn for east and west seats), and games get that seat's edge as `frontEdge` and `rotation`, so their text faces the remote player. This changes only the remote copy; the table's own orientation and rotate buttons belong to the people at the table, so remote boards don't show them. Until the remote player has a seat, their board follows the table.

## Test round 4 (12 Oct 2026)

- **D-060 · 2026-10-12 · Claude** — A game package's folder name must equal its manifest id, and `players.min` may not exceed `players.max`. *Why:* new tests found that two folders could claim one id (the first listed on disk won) and that an unplayable player range was accepted.
- **D-061 · 2026-10-12 · Claude** — Retention covers saved games as well as logs. The table prunes at start, once a day, and immediately when the service shortens the period. *Why:* saves were never pruned, and a running table kept old logs until its next restart.
- **D-062 · 2026-10-12 · Claude** — The service treats a missing, non-numeric or non-positive invite or download-token lifetime as the default (2 hours, 24 hours), and a log id belongs to the table that first uploaded it. *Why:* nonsense lifetimes crashed invite creation or made tokens never expire, and one table could overwrite another's log.
- **D-063 · 2026-10-12 · Claude** — The table pings each remote player over the data channel every 5 s and drops the connection after 20 s of silence; the remote page reconnects after 25 s without a ping. *Why:* a browser that vanishes without closing (lid shut, network lost) otherwise stayed "connected" forever.

## Test round 5 (12 Oct 2026)

- **D-064 · 2026-10-12 · Claude** — AI-only simulations hand the table's thread back every ~15 ms. *Why:* a 1,000-game Hold'em simulation froze the board, decks, game timers and liveness pings for about 14 s; now the longest pause is under 0.5 s (packing the log zip at the end).
- **D-065 · 2026-10-12 · Claude** — Deck UIs must work from a 320 × 568 phone up, checked in a real browser by `scripts/e2e/layout.py`: no sideways scrolling, nothing sticking out of its panel, buttons at least 40 px high, and on your turn an action button on screen without scrolling. Hold'em's community cards now shrink with the screen, its hole cards scale with the screen height, and its action bar stays pinned to the bottom. *Why:* on small phones the five cards overflowed and Fold/Call/Raise sat below the fold.

## Join code (12 Oct 2026)

- **D-066 · 2026-10-12 · Klaus** — One join code and QR code for all players at the table, replacing the single-use, rotating codes of D-033. The code is new at every start of the Table Host (the table PC is powered down often) and otherwise changes only when someone taps *New code* on the board; the old code stops working at once, players already in stay in. No expiry. Remote players still need their own single-use invite.

## Cluster conventions (13 Oct 2026)

Klaus asked for the repo to follow kube-setup's conventions (its Obsidian vault and `docs/repository-baseline.md`, `docs/cluster-deployment-requirements.md`). These decisions apply them; where a choice was needed, it is marked Claude.

- **D-067 · 2026-10-13 · Klaus** — Administrators sign in with Google, using the service's own OAuth client in project `skylar-technology` and an `ALLOWED_EMAILS` allow-list; the redirect URI is `https://games.skylar.technology/auth/google/callback`. *Implementation (Claude):* the cluster's OAuth pattern (state cookie, ID token verified against the client ID, HMAC-signed session cookie with `COOKIE_SECRET`, 7 days); the allow-list is checked on every request, not only at sign-in, so removing an address takes effect at once; logout lands on a 200 page with a Sign in link, never a bounce through Google; cookie-authenticated changes must carry our own `Origin`. `ADMIN_TOKEN` stays as an optional bearer token for scripts; an https `PUBLIC_URL` refuses to start without Google sign-in. Supersedes the token sign-in of D-051.
- **D-068 · 2026-10-13 · Claude** — Node 26 everywhere (Dockerfiles, workflows, `@types/node`), matching the cluster's current runtime major; images end with a numeric `USER 1000:1000`. The first audit found a critical and two high advisories, fixed by vitest 3 → 5 and werift 0.22 → 0.25 (remote play re-verified in a browser).
- **D-069 · 2026-10-13 · Claude** — The cluster's three workflows: `production-checks.yml` (PR checks `test`, `e2e`, `codeql`), `build-push.yml` (`:main` only), `deploy-production.yml` (push to `production`, in-cluster runner). `main` is built but never deployed. Each image tag has one writer. Supersedes D-048.
- **D-070 · 2026-10-13 · Claude** — Versions are calendar versions `YYYY.MM.DD.N` (America/Chicago) generated at deploy time from the release tags; nothing in the sources carries a version (the `package.json` version is gone). Tags carry `v`, `/health` reports the bare value; any build outside the deploy reports `dev` (or `main`).
- **D-071 · 2026-10-13 · Claude** — The cloud service runs on the cluster as a plain Deployment with its own Ingress (like cams-admin), not a Knative Service, because Knative's DomainMapping breaks the tables' long-lived WebSockets. One replica, `Recreate`, while state is in memory (D-036 still applies). Requested from the kube-setup session in `docs/kube-setup-request.md`, which replaces the ingress-nginx hand-off.
- **D-072 · 2026-10-13 · Claude** — The table-host image is released with the cloud image, by the same deploy and with the same version; table PCs keep pulling `:latest`.
- **D-073 · 2026-10-13 · Claude** — The e2e suite is the existing Python Playwright checks, run by `scripts/e2e/run-all.sh` in the required `e2e` job on GitHub's runners. CodeQL scans JavaScript/TypeScript, Python and the workflows, and fails on any finding not listed in `.github/codeql-accepted.tsv`.
- **D-074 · 2026-10-13 · Claude** — Secrets go from the repo's local, git-ignored `.env` to GitHub and the cluster only through `scripts/sync-secrets.sh`, which never prints a value and rejects inline comments, quoted values and a redirect URI that does not match `PUBLIC_URL`.
- **D-075 · 2026-10-13 · Claude** — CodeQL's `js/clear-text-storage-of-sensitive-data` on the `Set-Cookie` lines of `apps/cloud/src/auth.ts` is accepted in `.github/codeql-accepted.tsv`: putting the signed admin session and the OAuth state into HttpOnly, Secure, SameSite=Lax, `__Host-` cookies is the sign-in design, not a leak. Hardening from a review before the first deploy: a request target that is not a URL answers 400 (it used to exit the process), badly encoded foreign cookies are ignored, table hellos are rate limited and waiting tables capped, the deploy publishes `:v<version>` and `:latest` only after the smoke test, and `MAX_REPLICAS=1` is passed by the manifest and checked at startup.
- **D-076 · 2026-10-13 · Klaus** — The console's top bar shows the Game Table icon (also the favicon), "Game Table Console" linked to the GitHub repository, and the running version. *Implementation (Claude), following steps-service:* the version is shown bare (never `v`-prefixed), once, filled in by the server; a release version links to its GitHub release, `main` to the main branch's history. The public page carries the same version label, which the deploy's smoke test now checks. HEAD is answered like GET (the cluster's uptime monitor sends only HEAD), and an invalid `TRUST_PROXY` entry stops the service with a clear message instead of crashing on first use.
- **D-077 · 2026-10-13 · Claude** — Dependabot's three first PRs (TypeScript 5.9 → 7, zod 3 → 4, Playwright 1.56 → 1.63 for the e2e scripts) are taken together on current main. TypeScript 7 (the native compiler) type-checks the project in under a second and still fails on a planted error. Zod 4 parses every game manifest and eight edge cases (partial AI block, missing optionals, unknown keys, each refine failure, empty layouts) to exactly the same result as zod 3, compared side by side.
- **D-078 · 2026-10-13 · Klaus** — Game first: a game can be chosen at any time, also before anyone has joined, and the table adapts to it; the lobby also says in plain words what each game still needs ("needs 2 more players"). *Implementation (Claude):* choosing is refused only by real blockers (a running game, an offline table that requires the service, more players seated than the game takes, AI seats in a game without AI, a front edge the game cannot face). Choosing switches to the current layout if the game supports it, else to the smallest supported layout with room for the game's maximum player count, and moves anyone on an edge the game does not use. While a game is chosen, the seat buttons offer only its layouts, a full game seats no newcomers and refuses more AI players, and Start waits for the player count, a player at the table and everyone's Ready. With no game chosen, the seat buttons offer only layouts some visible game supports (8 seats disappear while only the test games use it).

## Table layout and board controls (13 Oct 2026)

- **D-079 · 2026-10-13 · Klaus** — Six seats are two on each long side plus one at each end (east and west), the usual six-seat table; Hold'em takes up to 8 players (layouts 2, 4, 6, 8, no rule changes, soak-tested at 7 and 8); Coin Flip is no longer a test game, so the lobby shows four games. *Implementation (Claude):* a manifest's `edges` now means only the edges its seats may sit on. It used to double as "edges the table may face", which blocked every game while facing east or west, yet no game reads the front edge: only the lobby, the centre panel and dialogs turn. That blocker in D-078 is gone.
- **D-080 · 2026-10-13 · Klaus** — Four small corner buttons turn the board's lobby to a side: upper left north, upper right east, lower right south, lower left west (`POST /face {edge}`). They replace the 90° and 180° buttons; the in-game Lobby overlay has the same four choices. They are hidden on remote boards and while a game is running (shown while paused). The game tiles page three at a time, with ‹ › and dots. The board and decks have their own favicon (two fanned cards), distinct from the console's die. `POST /rotate` stays in the API. Facing east or west, the centre panel is 620 × 900 (was 760 × 760, which left 10 px to the north and south seat plates) with the QR code beside the join text; `layout.py` checks at least 20 px to every plate.
- **D-081 · 2026-10-13 · Klaus** — AI players get a random short name from a fixed list of 24 (12 female, 12 male), shown as "Mia (AI)", never a name someone at the table already has; remove and re-add for another. *Why:* "AI 1", "AI 2" were numbered by count, so removing AI 1 and adding one gave a second "AI 2". Simulations keep numbered names.
- **D-082 · 2026-10-13 · Klaus** — The admin console uses the full window width.
- **D-083 · 2026-10-13 · Klaus** — A new download-token link in the console has a copy button beside it; it shows a check mark once copied and, if the browser refuses the clipboard, selects the link instead. `admin.py` checks that the clipboard holds exactly the shown link.
- **D-084 · 2026-10-13 · Klaus** — Four seats are one on each side (south, west, north, east, clockwise), not two south and two north. Pachisi and Quartet now allow east and west seats too: Pachisi gives each player the side of the board they sit at, and no shipped game limits its edges any more. Moving players off edges a game does not use stays, for games that do; its test uses a copy of Quartet limited to north and south. Checked on the board with four players in Pachisi, Hold'em and Roulette.
- **D-085 · 2026-10-13 · Klaus** — A disconnected table can be reconnected from the console: a Reconnect button replaces Disconnect on its row and approves the same table again, with no new pairing code; it gets a new token at its next hello (a disconnected table now asks every 10 s, was 30 s). Only a disconnected table can be reconnected (409 otherwise). The board's message says an admin can reconnect it.
- **D-086 · 2026-10-13 · Klaus** — End-of-game texts read naturally: "Klaus wins with one correct guess." The game SDK has `count(n, singular, plural?)` (small numbers in words, noun matching the number) and `list(names)` ("Ann, Bob and Cleo"); Coin Flip, Hold'em and Roulette use them ("after one hand", "Nobody guessed right."). In the lobby the seat layout stays on the left and player management on the right (+ AI player, Invite, Simulation); a selected player's Configure and Remove sit on their own row below, also on the right.
- **D-087 · 2026-10-13 · Klaus** — Players never see seat numbers: seats have compass names. One seat on an edge is that edge ("North"); two are its halves ("Southwest", "Southeast"); three add the plain edge in the middle. The names are unique in every layout and used on the board's seat plates, the board's player list and the deck ("Southwest seat", badge "SW"). Names already carry "(AI)", so lists no longer add "· AI". Seat numbers stay in the API.

## Board settings (13 Oct 2026)

- **D-088 · 2026-10-13 · Klaus** — The board has a settings button, a gear beside the corner at the left end of the edge the board faces, turned to that edge (in a game it moves to the other end if the game's Lobby button is in that corner). It opens a modal facing the front edge, in the lobby and during games: Fullscreen first, then whatever the chosen game adds. Settings are only on the table's own board, not on remote boards, and `POST /game/prefs` is not on the remote allow-list. *Implementation (Claude):* a game adds settings by exporting `settings({ info, setPrefs })` from its board.js (items: toggle, choice, swatches, button). `setPrefs` stores display choices per game on the table, in memory, and sends them to the board and every deck as `info.prefs`; they are not part of the rules, the game log or replay. Pachisi is the first user: each player's colour, and picking a colour another player has swaps the two. `playerColor(info, seat)` in the board kit applies the choice on the board, the seat plates and the decks.

## Coin Flip and the end of a game (13 Oct 2026)

- **D-089 · 2026-10-13 · Klaus** — AI players show Ready on the board like everyone else: on their seat plate and in the ready list. The phone shows the current status ("You are ready" / "You are not ready yet") apart from the button, which says what it switches to ("Switch to not ready" / "Switch to ready"). The yellow ◆ before AI names is gone, since names carry "(AI)".
- **D-090 · 2026-10-13 · Klaus** — The chosen game's own settings are in the board's settings modal: changeable with − / + (the board has no keyboard) until the game starts, shown read-only during it. `POST /game/settings` changes only the keys given and keeps everyone's Ready. Manifest settings may have a `step`. Coin Flip's time limit is now "Seconds to guess (0 = no limit)" (`roundSeconds`, step 5; old logs with `roundMs` still replay).
- **D-091 · 2026-10-13 · Klaus** — Coin Flip shows "Round 2 of 3" on the board, everyone's pick while the coin is in the air (✓/✗ once it lands), a countdown with a draining bar on the board and the phones when there is a time limit, and per-player statistics at the end (correct guesses, heads %). Version 0.2.0. For every game: when a game ends by itself, the board keeps its last screen with a **Show result** button in the Lobby button's corner; a game ended from the lobby goes straight to the result. A game's summary may carry a `table` (columns and rows), which the result screen and the phones show.
- **D-092 · 2026-10-13 · Klaus** — Sound effects, switched on and off in the board's settings (on by default). It is a table-wide display choice (`POST /display {sound}`, in the state as `display.sound`) that every board follows, including remote players' boards, which have no settings of their own and cannot change it. Sounds are synthesised with Web Audio (no files): the board kit has `playSound(info, name, make)` and `ping()` for struck-metal tones; the board wakes audio on the first touch, the table PC's kiosk browser allows it from the start, and the remote page's board frame now allows autoplay. Coin Flip plays a ringing whirr while the coin is in the air and a clink with two bounces when it lands. *Found on the way:* the step that ended a game never delivered its events, so every game lost its final animation (the last coin flip, the winning move). The runtime now passes them on with the game-over.
- **D-093 · 2026-10-13 · Klaus** — The phone shows the seat once: a compass badge ("SW") right-aligned on the line with the player's name, and the "At the table" list says where everyone sits. The separate seat card is gone; a player without a seat sees "No seat yet". Sound effects are confirmed as a board setting: games read `info.sound` and cannot change it (their `setPrefs` writes only their own per-game values). New tests: Coin Flip never shows a pick before the flip (checked to fail if it did), missed picks, statistics adding up, old 0.1 settings, sound vs. game prefs, a remote board following the sound setting, and a browser scenario for the phone header, a full table, a game with sound off, and a game ended from the lobby (no held screen).
## Copy buttons and the remote deck window (14 Oct 2026)

- **D-094 · 2026-10-14 · Klaus** — The board's join link (under the QR code) and the remote-player invite link each have a copy button that shows a check mark once copied. The board kit's `copyText()` uses the clipboard API, with the older copy command as a fallback outside a secure context (the board itself is only served on localhost, so it always has the API). Browser checks confirm the clipboard holds exactly the shown link in both places.
- **D-095 · 2026-10-14 · Klaus** — On the remote player's page the deck window sits top right (16 px margin) and takes the height of its content, up to the window, so it shows a scrollbar only when the content really doesn't fit; it re-measures as the deck changes. Phones keep the bottom sheet. Scrollbars on the board, decks and the remote page are felt green (dark colour scheme), not white. The remote-play browser check measures both cases: room to spare (no scrollbar) and a short window (fills it and scrolls).

## Public repository and extra-game repositories (14 Oct 2026)

- **D-096 · 2026-10-14 · Klaus** — games-service is public (since 13 Oct 2026; its ghcr packages `games-cloud` and `games-table-host` too). Supersedes "private repo" in D-029; the README badges now render.
- **D-097 · 2026-10-14 · Klaus** — Games can live in other repositories, private ones included (first: `klaushofrichter/extra-games`), for private games and early releases. The console keeps the list of repositories; each repository's games are one bundle; an administrator ticks repositories per table, when approving its pairing code or later on its row. Remote players of such a table see those games too. *Implementation (Claude):*
  - **Service.** A repository is `owner/name@ref`; the service downloads its GitHub tarball (private ones with `GAME_REPO_TOKEN`, a fine-grained token with Contents: read), keeps only `games/`, checks every path (plain names, no `..`, no hidden files, at most 6 deep), every manifest (valid, id = folder name, rules present) and the sizes (5 MB a file, 20 MB a bundle, 500 files; 100 MB for the download), and packs it as gzipped JSON whose SHA-256 is the bundle's identity. It refetches hourly and on *Refresh*; a failed fetch keeps the last good bundle and shows why. `GAME_REPOS` lists repositories from the start. Game ids that two repositories share are flagged.
  - **Tables.** Every approved hello and heartbeat carries the table's bundles (repository, commit, hash, games). The table downloads a missing bundle from `/api/tables/bundles/<hash>` with its own token (the service serves only bundles of that table's repositories), checks the hash again, refuses unsafe paths and gzip bombs, unpacks next to the final folder and renames it into `<DATA_DIR>/extra-games/<hash>/`, and loads the games. Changes wait while a game runs and apply when it ends; an updated game stays chosen if its settings still fit. A built-in game always wins over an extra game with its id. Bundles no longer listed are deleted. At start the table offers what it installed last time, before the service answers. A disconnected table drops its extra games; reconnecting brings back the ticks.
  - **Games.** Extra games import the SDK by name, `@game-table/sdk` (and `/cards`); a module resolve hook in the host maps the name to its own SDK, so a game repository carries no copy. A game log names the exact code it ran (`gameSource`: repository, commit, bundle hash). The board marks extra games' tiles.
  - **Trust.** Extra games run in-process like built-in ones (D-035): ticking a repository for a table trusts its code on that table PC, and anyone with that PC can read it. "Private" means which tables get it, not secret code. The sandbox for untrusted games is still deferred (D-016).
  - **Limits.** The repository list and the ticks are in memory with the rest of the service's state (D-036): a deploy forgets them (pairings too); `GAME_REPOS` restores the list.
  - **Checks.** `tests/extra-games.test.ts` (bundles, tar reading, the console API, tables installing, updating, deferring and dropping games, a malicious or corrupted bundle, broken rules, size limits, concurrency) and `scripts/e2e/extra.py` (a fake GitHub serving a private repository; the console adds it and ticks it at approval; the board shows the game; a remote player chooses and plays it with a local phone; unticking and removing take it away).
- **D-098 · 2026-10-14 · Klaus** — The repository list survives restarts: for now it is set at deploy time, later it moves to a PVC. *Implementation (Claude):* `deploy/game-repos.json` (`{ "repos": [{ "repo": "owner/name", "ref": "branch" }] }`) is baked into the cloud image, so changing the list takes a PR and a deploy, like any other change; it starts with `klaushofrichter/extra-games@production`. The service lists those repositories at every start, marked *deploy config* in the console, where they can be ticked and refreshed but not removed (the next restart would bring them back; the API answers 409). Repositories added in the console are marked *until restart*. `GAME_REPOS` still adds repositories (local development); it is no longer synced to the cluster, and `sync-secrets.sh` rejects it in `.env`. A malformed file, or a `GAME_REPOS_FILE` that can't be read, stops the service at start with the reason, so a broken list fails the deploy's smoke test rather than starting short. The per-table ticks are still in memory, like pairings, which a restart forgets anyway. **Next:** the persistent store already planned for pairings (D-036, D-071: SQLite on a PVC, replicated to S3 with Litestream, as cams-admin does) takes the repository list and the ticks too, and the deploy-time file then only seeds an empty store. It is a separate request to kube-setup.
- **D-099 · 2026-10-14 · Klaus** — Every game provides rules for players, readable on the phones in a modal, with images and not only text. *Implementation (Claude):* the game API is a file: `how-to-play.md` in the game's folder, with images and diagrams in its `assets/` folder (SVG, PNG, JPEG, WebP, GIF), so built-in and extra games (D-097) provide rules the same way, and rules travel in the same bundle. The host serves `how-to-play.md` and assets with `nosniff` and a content security policy that keeps an SVG from running script; nothing else in the folder is served. `GET /games` and the lobby state carry `howToPlay` (the URL or `null`), and the lobby state also has `settingsShown` (the chosen settings with their manifest labels). Every phone, local or remote, shows a **Rules** button beside the player's name while a game is chosen or running; it opens a sheet with *At this table* (the settings) and the rules, closed by ✕, Close, the backdrop or Escape. The renderer (`/shared/markdown.js`, also run by the tests) escapes everything and turns only a small Markdown subset into markup: headings, paragraphs, one-level lists, bold, italic, code, a tip, a rule, simple tables, `https` links in a new tab, and images from the game's own `assets/`; anything else stays visible as text. All five built-in games ship rules written from their code (roulette, pachisi and hold'em with SVG illustrations), and the browser check opens each on a 320 × 568 phone and checks its images load, nothing is wider than the screen, and every way of closing works. Coin Flip's description no longer calls it a stub game (D-079).
- **D-100 · 2026-10-14 · Klaus** — Every game's rules start with short instructions. *Implementation (Claude):* after the one-sentence goal, an `## In short` section of two to five bullets (at most about 90 words) says how a turn works and how to win; the full rules follow. All six games have one (Liar's Dice in extra-games too), and the tests in both repositories require it.

## Board orientation and player colours (14 Oct 2026)

- **D-101 · 2026-10-14 · Klaus** — A game on the table's board faces north or south only, so it uses the long sides of the screen; a **turn-around** button left of the gear turns it 180°, and the seat plates stay where they are. A remote player on an east or west seat may show the board upright, using the full width with their seat at the side; there is no upside-down view for remote players. The seat plates sit the same distance from the board's edge on all four sides. The phone's seat badge shows the player's colour, with readable letters. *Implementation (Claude):*
  - **Facing.** The lobby still turns to any edge with the corner buttons (`POST /face`). A game takes the last north or south facing: turning the lobby east or west keeps the game where it was, and a game started from an east-facing lobby faces south unless the table faced north before. The turn-around button shows only during a game on the table's own board (not remote boards) and toggles `POST /face` between north and south. Games get the facing as `info.frontEdge`/`info.rotation` as before, which is now always 0 or 180 on the table; menus and dialogs still face the lobby's edge.
  - **Remote side seats.** *Use the full width* / *Put my seat at the bottom* in the corner of the remote board frame, remembered in the browser per invite. It changes only that player's view (the table's facing is untouched). Games then see `info.frontEdge` "south".
  - **Margins.** The wooden frame was a 10 px border inside the 1920 × 1080 surface, so with `box-sizing: border-box` everything positioned from the edges started inside it: the north plates measured 42 px from the board's outer edge and the south plates 22 px. The frame is now an inset shadow and every edge offset includes it: 32 px from the outer edge on all four sides, at every screen size (checked by `scripts/e2e/layout.py`).
  - **Deck colour.** The badge with the seat initials is filled with `playerColor` (the game's colour choice, e.g. Pachisi's, else the seat's), the same colour as the frame of the player's plate on the board. The letters are near-black or white, whichever has more WCAG contrast; every seat colour gets at least 6:1 (`tests/player-color.test.ts`).

## Pachisi on the board, AI players and colours in the lobby (14 Oct 2026)

- **D-102 · 2026-10-14 · Klaus** — Pachisi gets sound effects (rolling the die, moving a token, a six, a token sent back), a **Pieces** setting (numbers by default, or icons: a smiley, a five-pointed star, a bullseye and a moon, the same set for every player, in the player's colour, on the board and the phones), and tokens can be moved by tapping them on the board, as at a real table. Only tokens that may move answer, and only for players at the table; rolling stays on the phone. A remote player moves their own tokens on their phone or on their copy of the board. *Implementation (Claude):*
  - **Platform.** A manifest's `boardIntents` (default none) names the intents a board may send. The board socket takes `game.intent { playerId, name, payload }` and answers ack or reject like a phone's. `Table.boardIntent` refuses names not listed (403), players other than humans at the table when sent from the table's board (403), and on a remote board anyone but the player who joined through that remote session (403), then hands the intent to the game, which applies its own rules; the log records `by: "board"`. Games get `ctx.act(seat, name, payload)` and `info.controlSeats`. Every phone sees the result in the next view, so a tap on the board and a tap on the phone are the same move.
  - **Pachisi.** `"boardIntents": ["move"]` (version 1.1.0). Tokens that can move and belong to a seat in `info.controlSeats` answer a tap: the nearest such token within about a finger's width of the touch is moved, so a token under someone else's in a shared cell, or one bobbing away from the finger, still answers (a browser-check run caught that). A tap sends `move` once; more taps wait for the answer. The hint reads "tap a token to move it" when the board can move for the player whose turn it is. The sounds are made with Web Audio in `board.js` (no files): a rattle of filtered noise knocks for the 0.6 s roll, a rising four-note chime after a 6 lands, one soft step per cell moved, and a falling slide with a bump for a capture; they follow the table's sound setting (D-092). The icons are inline SVG drawn in the same dark ink as the numbers; `deck.js` imports them from `board.js`, so both always match. In the settings modal the chosen option of a choice now has dark text on brass (it was brass on brass, so unreadable).
  - **Checks.** `tests/board-intents.test.ts` (who may move from which board, only listed intents, game rules still apply, a paused game, a game without board intents, the manifest field); `play.py pachisi` switches to icons and checks them on the board and both phones, makes every other move by tapping the board, checks that only that player's movable tokens answer and that board and phone offer the same tokens, and that the roll, move, six and capture sounds play; `remote.py` has Rita tap on her board and Ana on the table's, and checks neither board offers the other's tokens.
- **D-103 · 2026-10-14 · Klaus** — An AI player can be removed from its own window (*Configure*): a **Remove** button, after a confirmation. *Implementation (Claude):* the AI window also opens before a game is chosen (it then has no options to set, only Remove and Done). `play.py dialogs` cancels once and then removes, with and without a game chosen. The toolbar's Remove for the selected player stays.
- **D-104 · 2026-10-14 · Klaus** — The phones' *At the table* list shows a dot in each player's colour before their name. *Implementation (Claude):* the colour is `playerColor` (the game's choice, e.g. Pachisi's, else the seat's), so it matches the player's plate on the board and their seat badge (D-101); a player without a seat gets a hollow ring. `play.py dialogs` compares the dots with the seat colours.
## Scrollbars on the service's pages (15 Oct 2026)

- **D-105 · 2026-10-15 · Klaus** — Scrollbars everywhere fit the green felt; the console's *Game logs* box had a white one. *Implementation (Claude):* the table's pages (board, phones, terms) already had felt scrollbars from `theme.css`; the cloud's pages did not. The console (`admin.html`) now sets `color-scheme: dark` and `scrollbar-color` with a green thumb (#2f6457) on a track the colour of what it scrolls over, the page or a panel, plus `::-webkit-scrollbar` rules for browsers without `scrollbar-color`. The invite page got the same `::-webkit-` rules, and the sign-in and landing pages `color-scheme: dark` and `scrollbar-color`. `scripts/e2e/admin.py` fills the Game logs box until it scrolls and checks its colours.

## Player colours, Pachisi seating and the terms (15 Oct 2026)

- **D-106 · 2026-10-15 · Klaus** — Player colours are a setting of the board, not of a game: chosen in the board's settings, used in the lobby and by every game, shown on the board as each player's card border and a dot before the name. Pachisi no longer has a colour setting of its own. *Implementation (Claude):* supersedes the colour part of D-088. The table keeps an optional chosen colour per player and gives every seated player an effective one, all distinct: choices first (in seat order), then the seat's colour (`PLAYER_COLORS[seat % 8]`, now in the protocol), else the first free one. It is in the lobby state as `player.color` (`null` without a seat), so the board, the phones and every game get it with the players; `playerColor(info, seat)` reads it and no longer looks at a game's `prefs.colors`. `POST /players/{id}/color {color}` takes a palette colour (400 otherwise, 409 without a seat); if another player has it, the two swap. A choice holds when the player moves seat and through games, can change during a game (display only, not in the log), and goes when the player leaves. Remote boards cannot change colours (403), like seating. The settings modal has a *Player colours* group whenever someone is seated, game or not. The lobby's seat cards and the board kit's seat plates (every game) show the colour as the border and a dot before the name. Checks: `tests/player-color.test.ts` (defaults, swapping, validation, seat moves, games, leaving), `tests/remote.test.ts`, `play.py dialogs` (in the lobby: cards, dots, a change reaching the phone) and `play.py pachisi` (in a game: swap, plates' borders and dots, Pachisi's own settings down to Pieces).
- **D-107 · 2026-10-15 · Klaus** — In Pachisi, two players always sit on opposite sides of the board, for balance: on neighbouring sides one player's start lies just ahead of the other's. *Implementation (Claude):* with two players, `assignSides` tries both opposite pairings (bottom/top, left/right) and who gets which end, and takes the one closest to where the two sit (by each edge's side preference); three or four players are unchanged. South and north keep bottom and top, west and east keep their own sides, south and west get right and left. Pachisi 1.2.0. A game saved under 1.1.0 with two players on neighbouring sides would replay with the new sides; there are no such saves yet. `tests/pachisi.test.ts` checks every pair of seats in the 4-, 6- and 8-seat layouts.
- **D-108 · 2026-10-15 · Klaus** — The terms of service open in a window with ✕ top right, like the rules, on the phones and on the board, local or remote; never in a new tab, whose "Back" link went nowhere. *Implementation (Claude):* the text is one file, `/shared/terms.md`, rendered with the rules renderer (`/shared/markdown.js`). The phone's footer link opens it in the rules sheet, now a general sheet (✕, Close, backdrop, Escape); the board's lobby window opens it in a board window facing the lobby's edge. `/deck/terms.html` stays for a direct link, rendered from the same file and without the "Back" link. Checks: `play.py rules` (a 320 px phone: the sheet, ✕ top right, no navigation), `play.py endings` (the table's board) and `remote.py` (remote board and phone, no new tab).
- **D-109 · 2026-10-15 · Klaus** — Pachisi's pieces show icons by default; numbers are the choice in *Pieces*. *Implementation (Claude):* icons unless the table's Pachisi prefs say `pieces: "numbers"` (D-102 had numbers as the default). `play.py pachisi` checks icons first, then Numbers and back.

## Several game repositories (15 Oct 2026)

- **D-110 · 2026-10-15 · Klaus** — Game Table must handle several independent extra-game repositories at once; the second is `klaushofrichter/loopy-game` (private, Loopy only). *Implementation (Claude):* no code change was needed; `tests/extra-games.test.ts` (*several independent repositories*) now checks it with two private repositories and three tables: each table gets exactly the repositories ticked for it, a table with both keeps both bundles side by side and plays from each, a table cannot download another table's bundle, and a new commit, a broken push, a repository that disappears from GitHub or one removed from the console touch only that repository's games. The one `GAME_REPO_TOKEN` must read every private repository on the list (a fine-grained token with Contents: read on each). Loopy goes on `deploy/game-repos.json` once it has its board and phone UI.


## Game-specific overrides (15 Oct 2026)

- **D-111 · 2026-10-15 · Klaus** — A game may override platform features (seat plates, player positions, turn handling and the like) with its own, as long as the game stays manageable and other games are not affected. Each game lists its overrides, with what the platform could offer instead, so the platform can be improved to meet games' needs. *Implementation (Claude):* Loopy keeps its list in its own repository; candidates for the platform so far: seat plates with game slots, teams, acknowledgement barriers, a presentation barrier for board animations, AI takeover by the host, an asynchronous AI hook, and optional state versions on intents.

## AI players that take their time (15 Oct 2026)

- **D-112 · 2026-10-15 · Klaus** — AI players may take their time (a deep search, a call to a language model) without blocking the table; this is a platform feature for every game. Each move has a time budget, 20 seconds by default, which a game sets for its needs. When it runs out, the game pauses and the board shows a button at the AI player's card to move now: the game's default move is played at once. If nobody taps it, the game stays paused while the AI keeps thinking, so the people at the table decide whether to wait. Remote players with board control see the button too. For language models, the model (e.g. Claude Haiku or Sonnet), the effort level and, where the API allows, a cost limit per game are chosen together with the API key on the table PC (D-028). The first version is AI moves only; other background jobs (precomputing, lookups) follow the same pattern when a game needs them. *Implementation (Claude):*
  - **SDK.** `ai(view, seat, ctx, options)` may return a promise. `ctx.signal` is aborted when the game moves on, pauses or ends; `ctx.deadline` is the time by which the table expects the move. `aiFallback(view, seat, ctx, options)` is the game's quick synchronous move. Manifest: `ai.timeoutSeconds` (1–600, default 20) and `ai.worker` (run the AI in a worker thread). Synchronous AIs behave and log as before; `runtime.aiIntent()` stays synchronous for callers that need an answer at once, and `aiDecide()` may return a promise.
  - **Host.** One move in the making per AI player, replaced on every change (D-043): a stale answer is dropped and its signal aborted. After 0.8 s the AI shows as thinking (`aiThinking` in the lobby state; `info.aiThinking` for games on the board and phones). At the deadline the game pauses with `pause.reason: "ai"` and the AI player named; the AI keeps thinking, other AI players stop and start again afterwards. `POST /game/play-now` (also for remote boards with board control) stops the AI and plays `aiFallback()`, or asks the AI again with a fresh budget if the game has none. An answer during the pause resumes the game by itself. Continue (`/game/resume`) does not apply to an AI pause. A lost service connection turns an AI pause into a connection pause; the AI starts again afterwards. A failing AI gets its fallback at once.
  - **Worker threads.** With `ai.worker`, each AI player gets a worker thread that loads the game's rules module (with the SDK import hook, D-097) and receives only the view, options, a seed from the player's AI random stream and the deadline. A stale or hung search is stopped by terminating the thread; the next move starts a fresh one. Threads end with the game.
  - **Log.** AI moves that answered later carry `ai: { ms, fallback?, worker?, error? }`, for analysis and training data (D-008); replay ignores it, so replays stay exact (D-032).
  - **Board and phones.** The AI pause keeps the game visible: a card at the AI's seat, facing the players, with the AI's name, "is still thinking", *Play now* and *End game* (remote boards: *Play now* only with board control). The phones show "Waiting for … who is still thinking".
  - **Simulations** await answers and play the fallback when an AI is out of time (nobody can tap); AIs with `ai.worker` get one thread per seat for the run.
  - **Checks.** `tests/async-ai.test.ts` with the Think Race test games in `tests/fixtures/async-games` (answers that come later, the thinking marker, the pause and *Play now*, an answer during the pause, stale answers dropped, a failing AI, a connection pause taking over, worker threads keeping the table responsive and a hung worker stopped, simulations with and without fallback, exact replays); `tests/remote.test.ts` (*Play now* follows the remote board-control switch); `scripts/e2e/ai_wait.py` (the card on the board and the banner on the phone, *Play now*, a late answer removing the card).
  - **Not yet:** the host-side configuration screens (API key, model, effort, cost limit) and a language-model agent; they come with the first game that uses one (a game's own language-model agent).

## Access codes and the persistent store (15 Oct 2026)

- **D-113 · 2026-10-15 · Klaus** — Tables can be pre-approved: the console creates access codes, and a board that uses one is approved at once, with no pairing code. Klaus accepts the weaker security. A code has a validity (one week, one month, one year, forever) and a scope of extra-game repositories (none, i.e. the built-in games; all, including repositories added later; or chosen ones by name). Codes can be listed, edited and revoked; an expired code stays listed until deleted or more than a year old; the list shows when a code was last used. A code serves one board at a time and can't be used by a second one. Validity is checked only when a board first uses the code; a board still connected past it is highlighted in the console for an admin to remove by hand. "All" means all repositories at the time; a board may need to reconnect for one added later. An admin can edit an existing code's scope. A board takes its code from an environment variable, a command-line option, or its settings screen. *Implementation (Claude):*
  - **Codes.** 8 characters from the 32-letter alphabet of D-033 (about 40 bits), shown as `ABCD-EFGH`, typed with or without the dash, any case. The console shows a code once, when it is created; the service keeps only a SHA-256 hash and the first two characters (the hint shown in lists and on the board). Month and year are calendar months and years (UTC). At most 1,000 codes.
  - **One board.** A code is bound to the first table that uses it, by the table's persistent identity (`tableId` in its `table.json`), so the same board reconnects as often as it likes and any other is refused (*in use*). **Release** in the console frees a code for a new board (say, a reinstalled PC with a new identity) and disconnects the table it was bound to, so a code never serves two boards.
  - **Hello.** A new or waiting table that presents a valid code is approved in the same request and gets its token. One that presents a bad code hears why (*unknown*, *expired*, *revoked*, *in use*) and waits with its pairing code as before, so manual approval still works. A disconnected table is never brought back by a code: only Reconnect does that. An approved table may present a code later (typed on its board); it is then linked to that code, and a code it had before is freed. Thirty wrong codes a minute from one address block hellos with a code for the rest of that minute.
  - **Scope.** While a table has a code, the code's scope decides its repositories (`all` is live, so a new repository arrives within one heartbeat, without a reconnect); its row in the console shows them read-only, and editing the code's scope reaches the table within 15 s, between games. Without a code, the per-table ticks of D-097 apply as before.
  - **Ending a code.** Revoking or deleting a code disconnects its table; the table's board says its code was revoked. Reconnect in the console still brings the table back, without the revoked code. A code expired or revoked more than a year ago is deleted automatically, unless a table still uses it.
  - **Pasting (16 Oct, Klaus).** The board's keypad takes a pasted code, by Ctrl/⌘+V or its *Paste* button (the clipboard API, which the browser may refuse; Ctrl/⌘+V then still works). Spaces and dashes are ignored, anything else is refused with a message. The console shows a new code as `ABCD-EFGH` but copies it without the dash.
  - **Validity on the board (16 Oct, Klaus).** Once accepted, the badge says how long the code is valid: *valid forever*, or *valid for* N weeks (from two weeks), days, hours or minutes, rounded down with a minute's slack (a new one-week code reads 7 days). Past it, *expired* in red, and the table keeps working (validity counts only for the first use). The service sends the time left with every config (`accessCode: {hint, expiresInMs}`), relative so the table's clock does not matter; the table turns it into `cloud.code.expiresAt` and changes it only on an edit, so heartbeats don't resend the lobby state. Open settings recount every 30 s.
  - **Tables.** `TABLE_CODE` or `--code` at start wins and can't be changed on the board; otherwise the board's settings have an *Access code* row (table's own board only, never remote boards) with an on-screen keypad, since the board has no keyboard. A typed code is kept in `table.json`. The lobby state carries `cloud.code` (hint, source, status), never the code; the board's waiting notice says what is wrong with a refused code. `POST /api/v1/cloud/code {code}` is the API (not available to remote players); `scripts/mac-table.sh --code` and the table PC's `.env` pass it through.
  - **Checks.** `tests/access-codes.test.ts` (normalising, calendar validity, binding, refusal reasons, expiry after binding, revoke, release, delete, scope none/some/all and edits, board entry, linking an approved table, start code wins, disconnected tables, rate limit, housekeeping) and `scripts/e2e/codes.py` (console create and copy, board keypad, edit, a service restart, a second table refused with its board saying why, release, delete).
- **D-114 · 2026-10-15 · Klaus** — The service keeps its state on a persistent volume, with backups; requested from kube-setup, done the same day (PVC `games-cloud-data`, 1Gi, at `/data`, Velero file-system backup daily, 30 days). *Implementation (Claude):* SQLite through `node:sqlite` (no native dependency, D-031), one `records` table of JSON documents per kind, in `DATA_DIR/state.db` (WAL); uploaded logs are files in `DATA_DIR/logs`. The working set stays in memory and every change is written through. Kept: approved and disconnected tables (with their repository ticks by `owner/name@ref`, stable across id changes), access codes, console-added repositories, the retention setting, log records, invites, download tokens and remote sessions; waiting tables are not (they say hello again). Secrets are stored only as SHA-256: table tokens (the plain token is handed to the table once and not kept even in memory), invite codes, download tokens, remote session ids and access codes, so a copy of the volume or a backup grants nothing. A consistent snapshot (`VACUUM INTO` through a temporary file) goes to `DATA_DIR/snapshots/state.db` at start, hourly and at shutdown, so a file-level backup always has one clean database. At start the service uses the snapshot if `state.db` is missing, fails to open or fails `quick_check` (keeping the damaged file beside it), or if a restore left a `RESTORE_FROM_SNAPSHOT` file; with no snapshot either, it starts empty and keeps the damaged file. Log records without a file, and files without a record, are dropped at start. Without `DATA_DIR` everything stays in memory as before (tests, local development). **Not overusing the PVC** (Klaus): game logs are the only thing that grows. They are bounded by retention (90 days), by a cap (`LOG_STORAGE_MB`, 256 MB) and by a storage budget (`DATA_LIMIT_MB`, 1024 MB, the PVC's size) of which 15 %, at least 100 MB, always stays free for the database, its snapshot and the write-ahead log: the oldest logs make way, and a log that can't fit is refused before anything is dropped (the table keeps its own copy). The budget is counted from the service's own files, not from the disk, because a `local-path` PVC has no quota: the disk it reports is the node's. At most three databases set aside by recoveries are kept. Extra-game bundles are not stored (they are fetched again at start). The console's Overview has a storage tile (red when free space nears the reserve), and `/admin/api/metrics` reports the parts. One replica is still required (D-071): one process owns the database and the tables' sockets. Supersedes the in-memory parts of D-036, D-097 and D-098; `deploy/game-repos.json` still sets the deploy-time list. Checks: `tests/store.test.ts` (a restart keeps everything, no secret on disk, damaged, missing and forced snapshot recovery, empty start without a snapshot, log files and records) and the restart in `scripts/e2e/codes.py`.
- **D-115 · 2026-10-15 · Klaus** — With persistent state, single records can be deleted in the console, and resetting everything or restoring a backup are runbooks, not console buttons. *Implementation (Claude):*
  - **Tables.** *Delete* appears on a disconnected table (an approved one answers 409: disconnect first, so nothing online is removed by one click). It removes the record, frees any access code bound to it, drops its invites and remote sessions, and with a second confirmation its logs (`DELETE /admin/api/tables/{id}?logs=1`). The same PC saying hello again is a new table with a pairing code.
  - **Logs.** *Delete* per log (record and file), and *Delete all simulation logs*; the API also deletes by table (`POST /admin/api/logs/delete {simulation, tableId}`, at least one filter, so never everything at once). Tables keep their own copies until their retention ends. The log list shows each log's table.
  - **Download tokens.** Tokens get an id, a label and their creator; `GET /admin/api/download-tokens` lists the active ones (never the token, only its hash is kept) and *Revoke* (`DELETE …/{id}`) ends one at once. Tokens saved before this keep working and are listed without a label.
  - **Runbooks.** `docs/runbooks/cloud-state-reset.md` (back up with Velero, scale to 0, empty the volume with a short-lived pod, scale to 1) and `docs/runbooks/cloud-state-restore.md` (A: the snapshot, automatic or with `RESTORE_FROM_SNAPSHOT`; B: a Velero restore of the volume, then the snapshot inside it; one record from a scratch-namespace restore). Reviewed by kube-setup against the cluster, and B tried as a scratch-namespace restore: Velero objects through `kubectl` (no CLI); a backup holds `/data` only while a games-cloud pod runs (the volume is opted in by the pod's annotation), so back up before scaling down; a `Restore` init hook sets `RESTORE_FROM_SNAPSHOT` after the data is written and before the app starts; Velero keeps the PV's *Retain*, so a scratch PV is set to *Delete* before its namespace goes. Their review found that the service's startup snapshot would replace the backup's consistent snapshot with a copy of the restored database if it started before the marker was set: each start now first keeps the snapshot it found as `snapshots/state.prev.db`, and `previous` in the marker selects it.
  - **Checks.** `tests/records.test.ts` (refusing an approved table, freeing its code, logs kept or deleted, a restart, single and bulk log deletes, token list and revoke, admin only) and the end of `scripts/e2e/codes.py` (revoke a token, delete simulation logs and a log, delete a table).

## Game logs for offline analysis (15 Oct 2026)

- **D-116 · 2026-10-15 · Klaus** — Every game's log is stored on the table and uploaded to the service with metadata (when, which game, who played, how it ended), for analysing bugs and misbehaviour offline, also with an LLM such as Claude. The table saves the log incrementally while the game runs and uploads it only when the game has ended, for whatever reason. A **verify** check replays logs. Watching a replay on the board goes to the backlog. *Why:* simulations never reached the service (their log was saved on the table but never announced for upload), a game the table stopped in the middle of left no log at all (it was kept in memory until the end), and a failed upload was silently dropped. *Implementation (Claude):*
  - **On the table.** From its first record, a game's log goes to `logs/running/<id>/` (`run.json` and one JSON line per record), fsynced at most once a second, so a power cut loses about a second. At the end it is packed into the zip and the running folder goes. At the next start, a running folder left behind is closed as `interrupted`: the state is rebuilt by replay when the same game version is installed, and the log is packed and queued like any other. Simulations are packed at the end of the run, as before.
  - **Upload queue.** Every packed log gets an entry in `logs/outbox/`; the table uploads the queue oldest first, at once and after every heartbeat, and an entry goes only when the service has the log (2xx) or can never take it (400, 409, 413). 401, 507 and network errors keep it for the next heartbeat. Retention removes entries with their logs. Simulations are announced for upload like played games.
  - **The zip** (format `gametable-log/2`): `README.md` describing the format for a reader who has only the zip (`apps/table-host/src/log-format.md`), `run.json`, `game-NNN.jsonl` and `game-NNN.state.json`, the final state in readable JSON. `run.json` keeps the format 1 fields and adds `kind`, `tableId`, `gameName`, `platform` (version, protocol), `timeZone`, `durationMs`, `settings`, `players` (seat, name, human or AI, local or remote, AI options), `seed` (simulations), `endReason` or `endReasons`, `result`, `counts` (intents, rejected, timers, errors) and `verify`.
  - **Errors.** An exception in the game's rules is recorded where it happened: a move or timer the rules threw on is logged with `error` (message and stack), so replay meets the same exception at the same point and goes on; an exception outside a move (a view, the end check) is an `error` record, the first 20 per game. The table's behaviour on such an exception is unchanged.
  - **Snapshots.** `LOG_SNAPSHOT_EVERY=N` adds a `snapshot` record with the whole state every N inputs (default off: the final state is always there). Replay ignores `error` and `snapshot` records.
  - **Verify.** Every game is replayed at its end, and every game of a simulation, and `run.json` says how many replayed to the state they ended in. `POST /api/v1/logs/{id}/verify` replays a stored log with the game as installed now (not for remote players). A failure means the rules use randomness or the clock outside `ctx.random()`, or the log is incomplete.
  - **Service.** It reads `run.json` from each upload (bounded; old-format logs keep the query's game and kind) and keeps the listing fields with the log record. `GET /admin/api/logs` filters by `gameId`, `tableId`, `from`, `to` (the day the game started) and `simulation`; download tokens take the same `tableId`, `from` and `to` as well as `gameId`, so one link can give a Claude session "all Loopy logs from yesterday". The console lists logs with start time, game and version, table, players, how they ended, duration, *does not replay* and error flags, with filters.
  - **Board.** The simulation dialog says how the games ended ("3 finished", or which did not) and whether every game replayed, instead of only "Done".
  - **Checks.** `tests/game-logs.test.ts` (uploads of simulations, played games and games ended from the lobby with their metadata; the queue across a service outage, uploaded once; the console's and download tokens' filters; old-format uploads; the running file during a game; recovery of a game the table stopped in, with its state rebuilt; the zip's files and README; a rule that throws; verify on request, a changed log and a non-deterministic game; snapshots; retention and the queue) and `scripts/e2e/logs.py` (a simulation from the board's dialog, a game with a phone, a table killed mid-game and restarted, all three in the console with filters, and a downloaded zip).

## Player colours in the lobby (16 Oct 2026)

- **D-117 · 2026-10-16 · Klaus** — A player's colour belongs to the player, not to the seat: it moves with them when they change seats. *Implementation (Claude):* refines D-106. A colour picked in the settings already followed the player; the default one (the seat's) was recomputed from the seat at every state, so a move changed it. Now the colour a seated player ends up with is kept for them (`keptColor`), and it comes right after an explicit choice when colours are given out, so moves and swaps keep everyone's colour; a new player takes their seat's colour only if nobody has it, else a free one. A player who leaves frees theirs. Check: `tests/player-color.test.ts` (a move to an empty seat, a swap, a newcomer on the old seat).


## Developer setting: games without a player at the table (16 Oct 2026)

- **D-118 · 2026-10-16 · Klaus** — A developer setting, off by default, waives D-004's player at the table: games may start with remote and AI players only, or with AI players only (then they play on the board). While it is off, the last player at the table can't be removed once a game is chosen or running; with it on, they can, and the game goes on with remote and AI players. A phone that goes away still leaves after the waiting time either way, and the game carries on (D-119 lets games decide otherwise). The setting is not kept: every start of the table turns it off. *Implementation (Claude):*
  - **Setting.** *Settings › Developer › Games without a player at the table* on the table's own board (`POST /api/v1/developer {allowNoLocalPlayer}`; refused to remote players). `ALLOW_NO_LOCAL_PLAYER=1` starts with it on. While it is on, the gear shows a DEV tag. `state.developer` carries it, and `protectedPlayer`: the one player the board may not remove.
  - **Rules.** With it off, "needs at least one player at the table" is a need as before, and removing the last seated human at the table while a game is chosen or running answers 409 with the reason; the board says so instead of asking. No game chosen: removal is allowed. AI players can always be removed. Turning it off drops nothing that runs; a chosen game shows the need again.
  - **Log.** `run.json` has `developer: { allowNoLocalPlayer: true }` when it was on at the start of the game.
  - **Board.** *Start game* is enabled with AI players only while the setting is on (nobody needs to tap Ready). The *Up next* text fits: "AI players only (developer setting): Start game plays it on the board", or "No player at the table (developer setting)" with remote players; the need "needs at least one player at the table" is not shown while the setting is on.
  - **Checks.** `tests/developer.test.ts` (off at start and after a restart, on with `ALLOW_NO_LOCAL_PLAYER`; starting with AIs only and with remote players and AIs; the log flag; the last player at the table kept, a second one removable, AIs always removable; a phone that goes away still leaves; removal with the setting on; turning it off with a game running), `tests/remote.test.ts` (remote players can't change it) and `scripts/e2e/developer.py` (the board's message, the setting and DEV on the gear, an AI-only game from the board).

## Players lost during a game (16 Oct 2026)

- **D-119 · 2026-10-16 · Klaus** — Games decide whether they can go on without a player. A game may end when a player leaves (a team is broken, or a minimum of players is needed), and says why. A temporary disconnect is survived: a game that needs the player pauses, the board says it can't go on until they are back and offers to end it, and it goes on by itself when they return. Games that don't say otherwise go on, as before; the disconnect of the last player at the table doesn't change that (D-118). Replacing a lost player with an AI comes later; the board's card leaves room for it. *Implementation (Claude):*
  - **SDK.** `canContinueWithout(state, seat)`: `true` or `{ wait: text }`, a question about the state that never changes it (replay asks it again). `onSeatLeft` may return `{ end: { text, highlights? } }` to end the game with its own reason ("end" still ends it with the platform's text).
  - **Table.** When a seated player's phone goes away during a game, the table asks the game. `true`: as before (the waiting time, then onSeatLeft). `{ wait }`: no waiting time, the seat is held; the game pauses (`pause.reason: "player"`, `pause.players` with each name, seat and the game's text; timers stop, AI moves stop and start again afterwards; it takes over a pause for a slow AI and gives way to a pause for the cloud, which comes back to it). When every player the game waits for is back, it goes on. *Resume* is refused while waiting. *End game* ends it; afterwards a player still away leaves after the usual waiting time. Removing a player the game needs ends it with the game's text (asked inside the runtime before the seat goes, so replay ends it the same way). The lobby state's `needed` lists, during a game, the players it can't go on without. A hook that throws counts as `true` and is recorded as an `error` with `where: "canContinueWithout"`.
  - **Board and phones.** A card at the player's seat (the game stays visible): the name, "is away", the game's text, "goes on as soon as … is back", **End game** (remote boards with board control too). Several players away: all names on one card. Every Remove confirmation says "This ends the game: …" for a player the game needs. The phones' banner says whom the game waits for and why.
  - **Log.** `disconnected` (with `waiting` when the game waited) and `reconnected` records; not inputs, replay skips them.
  - **Checks.** `tests/seat-loss.test.ts` with the test game Partners (`tests/fixtures/seat-games`, modes "teams" and "free"): waiting past the waiting time and going on, two players away, End game while waiting, removal ending the game with its reason and `needed` beforehand, the log records with an exact replay, a game going on without a player, onSeatLeft's own reason, and today's games unchanged. `scripts/e2e/seat_loss.py`: the card on the board and the banner on the phone, the return, and Remove that ends the game.

## Game Viewer (16 Oct 2026)

- **D-120 · 2026-10-16 · Klaus** — Finished games can be looked at move by move on the board, for debugging: a *Game logs* viewer (from the settings and the lobby) lists the table's stored games, shows a game's moves in a paginated table (number, time, player, what happened, plus columns the game chooses) and opens one move in full. The point is to pinpoint a stage of a game, e.g. "check move 43 in game loopy-1234, there is a rule violation", for a developer or an LLM, who navigates from there. **Player moves are numbered** (the reference). Only finished games, so everything may be shown, hidden cards included. Anyone at the board may open it, and remote players with board control; phones don't. Board only for now, built so the console can show the same later. The log also records why a game stood still. A step-by-step visual replay on the board may follow. *Why:* the review of an interrupted Loopy log showed that a log can be reconstructed, but reading it takes tools, and that silences (a pause, a sleeping table) and moves the rules make by themselves were not visible. *Implementation (Claude):*
  - **Numbering.** Every intent is a move, refused ones too (a refused move is often the bug), numbered from 1 in log order. Timers, players joining or leaving, disconnects, pauses and errors are unnumbered rows between them. Each row also names its line in `game-NNN.jsonl`. A silence of two minutes or more with no pause to explain it is a *gap* row (played games only).
  - **Log.** New records `pause` (`reason` `cloud`, `ai` with the AI's `seat`, or `player`) and `resume` (`cloud`, `ai`, `playNow`, `player`), also when a pause changes its reason; not inputs, replay skips them. Format stays `gametable-log/2`.
  - **SDK.** Optional `describe(step)`: the step (`kind`, `seat`, `intent`, `by`, `timer`, `accepted`, `reason`, `events`, `names`) with the state `before` and `after`, rebuilt by replay; it returns `{ text, columns?, details?, steps? }`, or null for the platform's generic line. `steps` carries what happened within the step for other seats or by the rules alone, with `auto` for moves nobody chose: this is how moves the rules make by themselves (forced moves, a seat the AI plays, a timer's move) show, without the platform having to understand a game's events. Manifest `viewer.columns` (up to four) names the extra columns. A `describe` that throws, or rules in another version than the log's, leave the generic line. Coin Flip (the flip as an automatic sub-step) and Pachisi (rolls, moves, captures, the turn timer's moves) describe their steps; Loopy can add its own.
  - **Zip.** `game-NNN.moves.jsonl`: the move list as the table built it when the game ended (also for interrupted games), documented in the zip's README. A reader with only the zip, or later the console, gets the descriptions without running game code. Simulations and older logs get theirs built when opened.
  - **Table API** (read-only, also for remote players with board control, 405 for anything but GET): `GET /history` (stored logs with their run.json fields, newest first; the running game is not stored yet, so not listed), `GET /history/{id}` (per game: moves, whether described, how it ended; the columns), `GET /history/{id}/{game}/moves?offset&limit&seat&movesOnly=1&problems=1&move=N&q=` (a page; `move` starts the page that holds move N), `GET /history/{id}/{game}/moves/{n}` and `…/lines/{line}` (one row in full: the raw record, the state before and after when the rules are installed in the log's version, the previous and next move, and the reference text). Unpacked logs are cached (four) and move lists built here too (eight).
  - **Board.** `board/viewer.js`: the list (date, game and log id, players, how it ended, moves, length), the moves table (16 rows a page, filters by player, *Moves only*, *Problems*: refused moves, errors, AI quick moves, gaps, pauses, disconnects; *Move #* highlights the move), and a move in full with **Copy reference**, the facts, the game's details, events, state after and before and the raw record, with previous/next. The panel turns with the board and fits on an east or west edge.
  - **For LLMs.** `scripts/game-log.ts`: the same on the command line from a zip or its unpacked folder, no table needed (`info`, `moves N-M`, `move N`, `state N [--before]`, `line L`, `--json`, `--games DIR` for other repositories' games). No MCP server for now: a Claude session with the repository has the script, and fetching logs from the service by id can come with the console's viewer.
  - **Checks.** `tests/game-viewer.test.ts` (numbering, gaps and pauses, `describe` with columns and automatic sub-steps, fallbacks, state before and after against replay, paging and filters, Pachisi's timer moves, pause and resume and the move list in a played game's zip, the endpoints, simulations, the script), additions to `async-ai.test.ts` (pause and resume records for AI and connection pauses), `remote.test.ts` (the viewer with and without board control) and `game-logs.test.ts`; `scripts/e2e/viewer.py` (a played game and a simulation in the viewer, filters, Move #, a move in full, copying the reference, facing east).

## Lobby colours in every game (16 Oct 2026)

- **D-121 · 2026-10-16 · Klaus** — Hold'em and Roulette use the players' lobby colours (D-106) like the other games, not the seat's colour. *Implementation (Claude):* `playerColor(info, seat)` for Hold'em's winner names and bet chips and Roulette's chips; no game uses `seatColor` any more. Checking it showed that Roulette's chips had all been drawn in the layout's top-left corner: their CSS drop-in animation sets `transform`, which replaces the SVG `transform` that places them. Each chip is now placed by an outer group and animated in an inner one, and only chips that are new drop in (a redraw used to replay the animation for every chip). `scripts/e2e/play.py roulette` now checks that every chip has its own position and its player's colour, including a colour picked in the settings; it fails without the fix.
- **D-122 · 2026-10-16 · Klaus** — Escape closes the settings window (and the board's other windows) without changing anything, and game events no longer move the settings back to the top. *Why:* in a game of AI players the settings could not be closed: *Done* scrolled out of view at once and Escape did nothing. *Implementation (Claude):* the settings and the lobby window were rebuilt on every lobby state, several times a second in an AI game, which reset their scroll position (and could lose a tap that began on a button that was replaced). `setPanel()` now rebuilds a window only when its content changed and keeps its scroll position when it does. One Escape handler on the board closes the topmost window by "tapping beside it", so each window keeps its own rule (a confirmation is cancelled; settings take effect as they are changed, so closing saves nothing new). *Done* sticks to the bottom of the settings. `scripts/e2e/play.py dialogs` checks that a state change leaves the settings panel as it is and that Escape closes it; it fails without the change.

## The phone during a game; player colour 6 (16 Oct 2026)

- **D-123 · 2026-10-16 · Klaus** — During a game the phone shows a slim tab bar instead of the header: the player's own tab (colour, name, seat) and the game's tab. The own tab shows what the header showed, everyone at the table, Rules and the terms; the footer is hidden during a game. *Why:* on an iPhone 16 Pro, Loopy's play button needed scrolling, because the header took the top of the screen. *Implementation (Claude):* for every game, in the platform's deck (not a Loopy override). The game's tab is open by default; the game's deck stays mounted while the own tab is open. When a seat view's `myTurn` turns true, the game's tab comes forward. In the lobby the phone is unchanged. `scripts/e2e/play.py tabs` checks it on a 320 × 568 phone: no header or footer during the game, the bar at most 52 px high, the own tab's contents, Rules and terms from there, the game's tab coming back on the player's turn, and the header after the game.
- **D-124 · 2026-10-16 · Klaus** — Player colour 6 is pearl (`#dde3ea`) instead of citron (`#e8e15f`), which was too close to colour 1 (amber). *Why:* hard to tell apart on the felt. *Implementation (Claude):* refines D-106. Pearl is the one neutral among seven hues, so colour-blind players cannot mistake it for another; it takes dark letters on the phone's badge. Colours are not stored across restarts, so nothing needs to move.
- **D-125 · 2026-10-16 · Klaus** — A player removed during a game leaves their colour on the seat: an AI that takes the seat over (Loopy) plays in that colour, not in the seat's default colour, which another player may have. *Implementation (Claude):* refines D-106/D-117. The table keeps the colour of a seat whose player leaves during the game (removed, or gone past the waiting time) and lists it in the lobby state as `seatColors` (empty seats only). `playerColor(info, seat)` in the board kit uses it for an empty seat, so every game gets it; board and phones pass it in `info.seatColors`. Nobody else gets that colour meanwhile; a player who picks it in the settings swaps with the empty seat. It is cleared when the next game starts or the table returns to the lobby.

## Game time for clocks (17 Oct 2026)

- **D-126 · 2026-10-17 · Claude** — Rules may read the game time: `ctx.now()`, milliseconds since the game started with
  the time it stood paused left out. *Why:* Chess (extra-games) needs real chess clocks, which charge each player the
  time they took. D-040 kept rules time-free, so a game could only count with timers, which would have meant a timer
  firing every second into the log. *Implementation (Claude):* the runtime counts the time spent paused (a lost
  service connection, a slow AI, a player away), so a pause costs no player time, and fixes the game time at the start
  of every input, so the rules and the log see the same value. Inputs (`intent`, `timer`, `seatJoined`, `seatLeft`)
  carry it as `gt`; replay hands it back, so replays stay exact (D-032). Logs from before have no `gt`: they replay
  with 0, and no game read the time then. Timers stay the way to make something happen later; `now()` only says when
  an input happened. Refines D-040. Check: `tests/game-time.test.ts` (start, pauses, a second pause reason, refused
  moves, the log, replay, old logs).
- **D-127 · 2026-10-17 · Klaus** — During a game the gear and the turn-around button no longer move or turn when the game is turned: they stay where they are when the game faces south. *Why:* turned to face north, Loopy's round and deck displays moved to where the buttons had gone, and they overlapped; fixed buttons also make the board more consistent. *Implementation (Claude):* changes D-088/D-101 for games: `placeSettings` uses the south edge during a game (the gear moves to the other end only if the game's Lobby button is in that corner, as before), and the turn-around button keeps its place and its icon; its label still says which way it turns. The lobby is unchanged: the gear follows the edge the lobby faces. `play.py roulette` checks that turning the game leaves both buttons where they are; Loopy's browser check turns the game north and checks the layout there.

## Game versions (17 Oct 2026)

- **D-127b · 2026-10-17 · Klaus** — Games use calendar versions like the services, `YYYY.MM.DD.N` (America/Chicago),
  and a game's version changes when, and only when, the game changes. *The rule:*
  1. **A game is its folder** (`games/<id>/`): rules and every module they import from the folder, the board and phone
     UI, styles, assets, the rules for players (`how-to-play.md`) and the manifest.
  2. **Any change in the folder takes a new version** in the same pull request: the date of the change, with `N` one
     more than the game's last version of that day, else 1. Several games changed in one pull request each take their
     own.
  3. **Nothing else changes a game's version.** The lobby, the board kit, the SDK, the table host and the service are
     the platform; a platform release leaves every game's version as it is. Logs record the platform's version beside
     the game's (`run.json` `platform`), so a log still says which platform ran it.
  4. **A version never changes without a change in the folder**, never goes down and is never dated in the future.
  5. The same holds in every game repository (extra-games, loopy-game, and any added later).
  *Why the version lives in the manifest, unlike the services' (kube-setup's requirement 1):* a service's version is
  the release that shipped it, so generating it at deploy time is right. A game must keep its version through releases
  that don't touch it, and extra-game bundles reach tables without git history, so the version has to travel in the
  game's own files. The rule keeps what requirement 1 protects (nobody forgets a bump, nothing drifts) with a check
  instead of generation. *Implementation (Claude):* `scripts/check-game-versions.ts` compares each game folder with
  the branch a pull request goes into and fails on a changed game without a new version, a new version without a
  change, a version that doesn't go up, a malformed one or a future date; `--fix` sets the next version for every
  changed game. It runs in the required `test` check here, and extra-game repositories run the same file from their
  games-service checkout. The manifest schema does not enforce the format, so a repository that has not switched yet
  keeps working on tables. All built-in games start at `2026.10.17.1` (the switch from semver is the one change the
  check allows without a code change). Check: `tests/game-versions.test.ts`.

## Advanced: tools that are not part of playing (17 Oct 2026)

- **D-128 · 2026-10-17 · Klaus** — *Simulation*, *Game logs* and the developer setting *Games without a player at the table* are not game functions, so they move off the lobby and out of the settings into an **Advanced** window, opened by a hammer-and-wrench button beside the gear. The lobby's toolbar keeps *+ AI player* and *Invite*; the settings keep what players need. *Implementation (Claude):*
  - **Button.** `#tools-button` in `board/index.html`, styled like the gear, placed by `placeTools()` in `board.js`: the next button along the edge from the gear toward the middle (172 px from the corner, or 242 px during a game when the turn-around button sits at 172 px), turned with the gear. While the developer setting is on, it carries the DEV tag (moved from the gear, D-118).
  - **Window.** `openAdvanced()`: *Simulation* (opens the simulation dialog as before), *Game logs* (the viewer, D-120), *Developer* with the toggle; it follows the lobby state and closes with *Done*, a tap beside it or Escape, like the settings. Simulations are available during a game too: they never touch the running game (D-064).
  - **Remote boards.** With board control they keep the game logs (D-120): the button sits where the gear would be (a remote board has none) and the window offers the game logs only. Without board control there is no button.
  - **Texts.** Messages that pointed to the setting in Settings point to Advanced.
  - **Checks.** `scripts/e2e/developer.py` (no Simulation or Game logs in the lobby, no Developer group or game logs in the settings; the toggle under Advanced, DEV on the new button, its place beside the gear), `logs.py` (the simulation from Advanced), `viewer.py` (the viewer from Advanced, facing east too) and `remote.py` (game logs only on a remote board with board control).

## A full table (17 Oct 2026)

- **D-129 · 2026-10-17 · Klaus** — When every seat is taken, *+ AI player* and *Invite* are disabled, and players who scan the QR code see that there is no free seat and what would help: more seats on the board, or removing a player. A seat counts as occupied as soon as a player has joined (a phone connected with a name, an invite taken, an AI player added), and stays so while their phone reconnects. Nobody joins without a seat any more (replaces the waiting newcomers of the lobby). *Implementation (Claude):*
  - **Rule.** `noFreeSeat()` in `table.ts`: null, or the reason in words. Full means no free seat in the layout on the edges the chosen game uses, or the chosen game already has as many players as it takes. During a game that is full: "join after it". A player joining during a game that does not seat newcomers still waits for the next game as before, as long as the table has a free seat.
  - **Refusals.** Joining by QR code (the socket's hello answers `{status: 409, code: "no-seat", message}`), a remote player's join, `POST /invites` and `POST /ai` are refused with the reason. `TableError` carries an optional `code`; the HTTP API answers it as `code` beside `error`.
  - **Phone.** `GET /j/{code}/seat` (only with the current join code; not for remote players): `{free, message}`. The join page asks it first, and with no free seat shows *No free seat* and the reason instead of the name form, asking again every 4 s; when a seat frees up the form appears. A join refused because someone was quicker shows the same. A remote player sees the reason on the invite page.
  - **Board.** `state.noSeat`; *+ AI player* (lobby and *Up next*) and *Invite* (lobby and the in-game lobby window) are disabled with the reason as their tooltip; the QR panel turns into *No free seat* with the code faded and the reason.
  - **Checks.** `tests/seats-full.test.ts` (the seat check and a refused hello with its code, + AI player refused and room again after a removal, eight seats taken, a reconnecting player's seat, a full game, invites and remote players refused), updated cases in `tests/lobby.test.ts` and `tests/platform.test.ts`, and `scripts/e2e/seats_full.py` (the board's greyed-out buttons and QR panel, the phone's message, and the form appearing by itself when a seat frees up).

## The join code from the settings (17 Oct 2026)

- **D-130 · 2026-10-17 · Klaus** — A phone that lost its seat during a game (its browser closed, the waiting time passed) is told to scan the QR code, but the board shows the code only in the lobby. The settings get an option that shows the QR code and the address again, at any time. *Implementation (Claude):*
  - **Board.** *Settings › Joining › Show join code…* opens a window over the settings: the QR code (360 px, for scanning from a seat), the address with its copy button, the code, and *New code* and *Done*. It follows the lobby state: a new code replaces it at once, and with no free seat (D-129) the code is faded and the reason shown. Escape, a tap beside it or *Done* close it and return to the settings.
  - **Phone.** "Join the table", "You left the table" and the expired-session message add where the code is during a game: *Settings › Show join code* on the board.
  - **Rejoining.** Unchanged rules: a game that seats newcomers (`dynamicPlayers`, e.g. Coin Flip) gives the returning player a seat at once; others seat them for the next game. A phone that comes back within the waiting time still reconnects by itself, without the code.
  - **Checks.** `scripts/e2e/rejoin.py`: Ann and Ben in Coin Flip; Ben's phone goes away for good and he leaves after the waiting time; a new phone page tells him where the code is; the board's *Settings › Show join code* shows the current address and code during the game; his phone opens it, joins, gets a seat in the running game and can guess.

## The remote deck during a game (17 Oct 2026)

- **D-131 · 2026-10-17 · Klaus** — On the remote player's page the deck keeps its size during a game: tapping the
  player's own tab no longer folds it, coming back to the game no longer shows a tiny card, and the deck uses the
  window's height. *Why:* on an iPad, Loopy's deck collapsed on the own tab and came back with a card a tenth of its
  size, and the deck stopped at 640 px with room to spare. The deck window took the height of its content (D-095),
  measured at the bottom of its last panel: the hidden game panel measured 0, and a game deck that sizes itself to its
  window (Loopy) then shrank with it. *Implementation (Claude):* during a game (the deck shows its tab bar, D-123) the
  window takes the full height, like a phone; outside a game it still fits its content, measured over the visible
  panels only. `scripts/e2e/remote.py` checks during a game: the deck fills the window's height on both tabs, keeps
  its size after Hide and Show and follows a resize (it failed before the fix); loopy-game adds a remote check with
  Loopy (`scripts/e2e/loopy_remote.py`).

## A single player at the table (17 Oct 2026)

- **D-128b · 2026-10-17 · Klaus** — A game can ask that the one player at the table sits on a given edge: with exactly
  one human playing at the table and the others remote or AI, the table moves them there when the game starts. Chess
  asks for south. *Why:* a remote player's board already turns so their own seat is at the bottom (D-059), but the
  table's board doesn't move: a local player seated north while sitting at the south side of the screen saw their
  own pieces from across the board, and no button could fix that. *Implementation (Claude):* manifest `localSeat`
  (an edge, optional). When the game is chosen (with the layout switch of D-078, so the lobby already shows it) and again at *Start* (someone may have joined or moved since), the table moves that player to the first seat on that edge, swapping with whoever
  sits there (a remote or AI player) or taking it if free; colours travel with the players (D-117). With two or more
  people at the table everyone keeps the seat they chose, and nothing moves when the player already sits on that
  edge. The game starts with the new seats, so its log, its seat plates and every board agree. Check:
  `tests/local-seat.test.ts` with the test game Duel (`tests/fixtures/local-seat`): a remote player swapped north, an
  AI player swapped, already south, two people at the table, a game without the field.

## One board window (17 Oct 2026)

- **D-132 · 2026-10-17 · Klaus** — The table PC shows the board in one window at a time. A second window says *The board
  is open in another window* (naming the game when one runs) and offers *Show the board here* or *Keep the other
  window*. *Why:* with two board windows open, a Loopy game finished while the window in front was still replaying
  round 13 (the other, a background tab, is slowed down by the browser), so *Show result* appeared over a game that
  looked unfinished.
  - **Host.** A local board's hello carries `tab` (the window's id, kept across reloads in sessionStorage). With
    another local board connected, the host pings it: if it answers within 1.5 s, the new window gets `system
    elsewhere {phase, game}` and no state; if not (closed window, dead connection), the new one takes the board. A
    hello with `takeover: true`, or from the same tab (a reload, a reconnect), takes the board at once: the old window
    gets `system replaced` and is closed (4009). Remote boards belong to remote players and are not limited.
  - **Board.** A panel over everything: *Show the board here* reconnects with `takeover`; *Keep the other window*
    tries to close the window, else says it can be closed. The replaced window shows *The board moved to another
    window* with the same buttons. Neither window reconnects by itself.
  - **Checks.** `tests/one-board.test.ts` (elsewhere and no state, the game named, takeover with the old window told
    and closed, the same tab, a dead connection, a closed window); `scripts/e2e/one_board.py` (panel, keep, take
    over, reload keeps the board, closing frees it; in `run-all.sh`).
- **D-133 · 2026-10-17 · Klaus** — One table serves at most one local board, a deck per player (eight at most), and a
  board per remote player (four at most, `maxRemotePlayers`), and keeps count. *Why:* a game engine shows one game to
  one board; two windows of the same thing (D-132) can show different moments or make a move twice.
  - **Decks.** A player's newest deck window replaces the older one (`system replaced`, close 4009); the old one says
    *Your deck is open in another window* with *Use this window*, which takes it back. The player stays connected
    throughout. A ninth deck is refused.
  - **Remote boards.** A remote session's newest board replaces its older one; a board for a session beyond the remote
    seats is refused (*this table already shows its board to every remote seat*).
  - **Counting.** `GET /api/v1/connections` (table key, not for remote clients): `{boards, remoteBoards, decks,
    limits}`.
  - **Checks.** `tests/one-board.test.ts` (a deck per player, eight decks), `tests/remote.test.ts` (one board per
    remote player, no more than the remote seats), `tests/platform.test.ts` (a second tab replaces the first, the
    player stays connected), `scripts/e2e/one_board.py` (the deck moved and taken back, the counts).
- **D-134 · 2026-10-17 · Klaus** — *Show result* waits until the game's board has shown the end. *Why:* a board window
  that falls behind (a background tab, which the browser slows down, or a slow PC) showed *Show result* over a game
  that still looked unfinished (D-132). *Implementation (Claude):* a game's board may return `whenIdle()` from
  `mount`, a promise that resolves once it has shown everything it was sent; when a game ends by itself, the platform
  holds the final screen as before (D-091) and shows *Show result* only once that promise resolves (two minutes at
  most, so a board that never settles still gets its button). Boards without it behave as before. Coin Flip resolves
  it when the coin has landed; Loopy when its replay queue is empty (loopy-game L-029). README, *Writing a game*,
  describes it. `scripts/e2e/play.py endings` fails when *Show result* appears while the coin still spins.
- **D-129b · 2026-10-17 · Klaus** — In the board's settings window, a choice with more than three options is a pulldown
  instead of a row of buttons. *Why:* Chess's eight time controls ran out of the window: the last was clipped and the
  rest could not be reached. *Implementation (Claude):* for a game's manifest settings (`enum`) and for the choices a
  game adds itself (`choice`); two or three options stay buttons. The pulldown is a native `select`, which the
  kiosk's Chromium opens as a touch list. Check: `scripts/e2e/settings_choice.py` with the test game Duel (a five-choice
  setting is a pulldown with all five, inside the window; a two-choice one stays buttons; both change the table's
  settings); it fails without the change.
- *Renumbered:* D-127, D-128 and D-129 were each used twice on 2026-10-17. The first keeps the number (the gear
  during a game, *Advanced*, a full table); the second is D-127b (calendar versions), D-128b (`localSeat`) and D-129b
  (pulldowns for long choices). Code and docs follow.
- **D-135 · 2026-10-17 · Klaus** — LLM-powered AI players are postponed. *Why:* their main gains over the coded AI
  (table talk, explaining moves, teamwork in words) need a conversational interface the table does not have, and would
  crowd the experience for now; on raw strength a model is not expected to beat a game's own planner. The
  provisions stay as they are (D-028 configuration on the table, D-112 background AI with *Play now*, a game's own
  language-model option). *When it comes back:* a hybrid first (the game's planner scores the legal moves, the model chooses among
  the best few and keeps per-game notes), the API called directly from the host, measured against the coded AI in
  AI-only simulations.
- **D-136 · 2026-10-17 · Klaus** — In Hold'em the board gets a button to go on to the next hand while a hand's result
  is shown, instead of waiting out the result's pause. Remote boards show it too while the table gives remote players
  board control. *Why:* with the pause long enough to read the result, players who have seen it wait for nothing.
  *Implementation (Claude):* a manifest's `skipTimers` (default none) lists the timers a board may fire early; Hold'em
  lists `next`. `POST /game/skip-timer { id }` (`Table.skipTimer`, `GameRuntime.skipTimer`) clears the pending timer
  and fires it at once: 403 for an id not listed, 409 when it is not pending or the game is paused, 400 without an id.
  Remote boards may call it with board control only (like *Play now*, D-112). The log records `timer` with
  `early: true`, so replay fires it at the same point (D-032). Games get `ctx.skipTimer(id)` and `info.boardControl`.
  Hold'em (2026.10.17.2) shows **Next hand · 7 s** under the result, in the pot line's place, **Finish** after the last
  hand; a tap disables it until the next view. Check: `tests/skip-timer.test.ts` (fires at once, logged early, 409/403/400, paused, replay
  verifies, manifest default), `tests/remote.test.ts` (remote boards with and without board control),
  `scripts/e2e/next_hand.py` (the button on the table's board and on a remote board over WebRTC, gone while board
  control is off, a tap starts the next hand at once, Finish on the last).
- **D-137 · 2026-10-17 · Klaus** — In Hold'em every player's cards and bet lie on the felt. *Why:* the south player's
  cards sat on the rail and the bet off the table (north the same). *Implementation (Claude):* a seat's spot was a
  fixed fraction of the way from its plate to the middle; north and south plates are much closer to the middle than
  east and west, so the same fraction left them on the rail. The spot is now straight in from the seat, 85 px inside
  the felt's stadium edge (its rounded ends included, for the outer seats of three or four on an edge), on every edge.
  The dealer button sits beside the dealer's cards (to their right, as the dealer sees them), on the felt; it used to
  sit on the rail. Check: `scripts/e2e/next_hand.py` with 2, 4, 6 and 8 seats (north, south, east and west seated):
  every card, bet chip and the dealer button inside the felt, and nothing in the middle (shared cards, pot, message,
  Next hand) over a seat's cards. Known: on a remote board viewed from a side seat, the middle turns with the viewer
  and the shared cards run across the felt's short side, where they touch the east and west seats' cards; this was so
  before.
- **D-138 · 2026-10-17 · Klaus** — Hold'em shows the street, the hand number and how many hands are left in two corners
  of the board: upper left facing north, lower right facing south. The Lobby button moves to the top right. The middle
  of the felt no longer has that line (it said *Hand 5 of 100 · turn*, readable from the south side only); it says
  *Game over* at the end, when the corners are gone. *Implementation
  (Claude):* the manifest's `lobbyButton` is `top-right`; the board's own buttons stay bottom left, so the other two
  corners are free. Each corner shows *TURN · Hand 5 of 100 · 95 more to play* (*RESULT* during the result's pause,
  *last hand* on the last), hidden once the game is over. "… to act" moved up under the pot (tighter pot line), clear of the south seat's cards. Hold'em
  2026.10.17.3. Check: `scripts/e2e/next_hand.py` (both corners read preflop, hand 1 of 2, the north one turned 180°, the middle has no street line, neither
  covers a seat plate or a button, Lobby top right, in 2/4/6/8-seat layouts).
- **D-139 · 2026-10-17 · Klaus** — Hold'em gets sound effects: shuffling and dealing, chips for bets, and the like.
  *Implementation (Claude):* made with Web Audio in `games/holdem/board.js`, no files, like Pachisi (D-102), through
  the board kit's `playSound`, so they follow the table's sound setting (D-092). One sound per rules event, in order
  within a step: `handStarted` a riffle (two halves of quick clicks and the bridge, 0.7 s) then one flick per card dealt
  and two chip clicks for the blinds; `action` two knuckle taps on the felt for a check, a soft slide for a fold, chip
  clacks for a call (2), a bet or raise (4) and all-in (9); `street` a snap per shared card (3 on the flop); `showdown`
  or `wonByFold` the pot raked in, then a three-note chime. A board that comes up as the game starts misses the first
  hand's events, so on its first update it plays the shuffle and deal for a fresh hand 1 (once per hand, however the
  events arrive). Platform: `playSound` dropped every sound while a new audio context was still starting, so the first
  sounds after a board loaded were silent in every game (CI caught it: Hold'em's first hand made no sound); it now
  plays a sound once the context runs, if that happens within a second, so a board nobody has touched yet does not
  release a pile of old sounds at the first tap. Check:
  `scripts/e2e/next_hand.py` (each of the seven sounds plays, a shuffle for every hand, the first included).

## The statistics window (18 Oct 2026)

- **D-140 · 2026-10-18 · Klaus** — A finished game's awards and statistics in a window on the board, for every game
  that sends them. *Why:* an earlier version of Loopy ended with trophies and per-player counts; this
  is worth having for all games, drawn the same way.
  - **Data.** A game's summary may carry `awards: { id, icon, title, blurb?, seats, value? }[]`; the SDK's `mostAward`
    and `leastAward` build them, ties shared. The host keeps an award only when some, not all, players hold it (an
    award everyone or nobody gets says nothing), and adds from the game log `players` and `play` (moves, time per
    move and longest move per player, without paused time; times for people only) plus two awards of its own,
    *Quick Draw* and *Deep Thinker*, when at least two people made three moves or more. Games count their own numbers
    during play (Hold'em) or read them from their moves at the end (Chess); the log is the platform's source.
  - **Window.** Board only, at the table and on remote boards (not the phones). Scrollable: the awards as cards with
    the holders' names, *No awards in this game.* when there are none, then the game's table and *Moves and time*.
    At the table it can be turned to any edge (S, N, W, E); a remote board faces its own player. English only.
  - **Where.** A *Statistics* button beside *Show result* when a game ends by itself, one on the result screen, and
    one in the Game Viewer for finished games (`GET /history/{log}/{game}/statistics`, the same data from the log).
    No button when a game sends nothing for it.
  - **Games.** Coin Flip: *Sharpshooter*, *Heads Fan*, *Tails Fan*, *Unlucky*. Hold'em (counted during play, in the
    state): *Best of All* (the best hand shown), *Rich* (most points at any time), *The Best Pot*, *The Shark* (most
    hands won), *Firestarter* (most bets and raises), *Careful* (most folds), *All In*; its table adds peak, hands won,
    biggest pot, bets, folds and best hand. Chess (extra-games) and Loopy (loopy-game L-030) have their own.
  - **Checks.** `tests/statistics.test.ts` (the helpers, the host's checks, moves and pace without pauses, Coin Flip
    and Hold'em awards, the history endpoint); `scripts/e2e/play.py endings` (the button, the awards shown, turning to
    east and north, the result screen's button, Escape).
- **D-141 · 2026-10-18 · Klaus** — AI players play at the board's pace: an AI moves only once the table's board has
  shown the moves before. *Why:* AI players moved faster than Loopy's board animates a turn, so in a game of mostly AI
  players the board fell behind every round (measured: 8 rounds behind after two minutes); the game ended on the
  table in round 20 while the board showed round 9, and *Show result* appeared there after D-134's two-minute limit.
  *Implementation (Claude):* every game message to the local board (D-132) carries `seq`; the board answers
  `game idle {seq}` once it has shown it (its game's `whenIdle`, D-134, or at once without one). An AI move starts when
  the board has shown everything sent, or the board stayed silent for 20 s (a stuck window cannot freeze the game).
  Without a local board (headless tests, simulations) or with `BOARD_PACING=0` (fast test runs, Klaus: "preserve a mode
  for faster testing in CI") AI players don't wait; remote boards never hold the game up. D-134's two-minute limit on
  *Show result* is removed (Klaus: speculative). Measured with a Loopy game of four AI players: board and table on the
  same round throughout. `tests/board-pacing.test.ts`: waiting for a silent board until the timeout, going on as each
  move is shown, no waiting without a board or with pacing off, a board that goes away.
- **D-142 · 2026-10-18 · Klaus** — The finished screen fits in the center panel: the game's statistics table scrolls
  (both ways) in a smaller font, so a six-player Loopy table no longer runs over the seats at the board's edge.
  *Why:* Klaus: "the six player Loopy game uses too much space for the Game summary. We should use scrollbars, and
  possibly smaller font." *Implementation (Claude):* the summary is a column bounded by the center panel (also
  sideways); the result text and the buttons stay in view, the table sits in a scroll box with its header row and
  player column kept in place. Table text 18 px (was 26), headers 11 px, tighter cells, no wrapping in cells: a six-player Loopy table (10
  columns) fits facing an edge; facing sideways it scrolls.
- *Renumbered:* the statistics window and board pacing were recorded as D-136 and D-137 on 2026-10-18, numbers the
  Hold'em decisions already used. They are D-140 and D-141; code and docs follow.
- **D-143 · 2026-10-18 · Klaus** — Phones follow the board, and an AI answering its own follow-up question doesn't
  pause first. With AI players paced on the board (D-141), an AI player's move reaches the decks once the table's board
  has shown it, so a phone says "Waiting for Rosa" while the board shows Rosa's move (it used to name the next AI
  while the board still showed the one before) and "your turn" when the board gets to you. When the game asks the
  same AI again in the same turn (a card, then the piece to move), the platform's
  AI pause (`aiDelayMs`) is skipped while the board paces the game: it is one move, and the board shows each step
  anyway (without a board the pause is all that lets people follow). *Why:* Klaus: phones
  showed "Waiting for" names one AI ahead of the board, and around a TAC "the AI's get to think twice". *Implementation
  (Claude):* game messages caused by an AI's intent are held per deck until the local board reports that message as
  shown (`game idle`, D-141), until the board stays silent for the pacing timeout, or until the game no longer goes at
  the board's pace (no local board, pacing off, game over); any other message to a deck (a human's move, a timer, a
  pause) first sends what is held, in order. No local board or `BOARD_PACING=0`: nothing is held. A human can only act
  out of turn in simultaneous phases (as in Loopy), where AI moves show at once on the board, so a deck is behind
  for milliseconds at most there. `tests/board-pacing.test.ts`: a phone gets an AI's move once the board has shown
  it, its own move at once.
- **D-144 · 2026-10-18 · Klaus** — A player whose phone goes away during a game no longer leaves it after a minute by
  default: their seat waits, and the board can hand the seat to an AI player. The old waiting time is a table setting.
  *Why:* Klaus: "make the timeout to replace a player with an AI optional. On the board we can 'eject' a player to be
  replaced with an AI manually." *Implementation (Claude):*
  - **Setting.** *Settings › Players › A player whose phone is away for a minute leaves the game*, off by default
    (`POST /api/v1/play {awayTimeout}`, the table's own board only; in memory, like the sound setting). On: as before,
    the game's own rule for a player who leaves runs after the waiting time (`GRACE_MS`; a game may put its AI in the
    seat, Hold'em folds the player out). Turned on or off during a game, it applies to players already away.
  - **Away.** With it off, a player away during a game keeps the seat with no time limit; the game is not paused and
    waits by itself when it is their move. After 15 s (a phone locking for a moment shows nothing) the state lists them
    in `away` and the table's board shows a card at their seat: "Ben is away · The seat waits for them. Or hand it to an
    AI player…" with **Hand Ben to an AI** for games with AI players. Games that can't go on without the player
    (D-119) pause as before; their card gets the same button. Outside a game, away players leave after the waiting time.
  - **Hand to an AI.** `POST /players/{id}/replace-with-ai` (the table's own board; only for a player who is away, in
    a game with AI players), after a confirmation: a new AI player "Ben (AI)" with the game's default AI options takes
    the seat and the colour, the human's session ends (their phone, back, is told the seat went to Ben (AI)), and a game
    that waited for them goes on. It works for every game with AI players, without the game's leaving rule: to the game
    the seat is simply played by an AI from then on. The log gets an `aiTakeover` record (seat, name, AI options; not
    an input), shown in the Game Viewer.
  - **Checks.** `tests/away.test.ts` (the seat waits past the waiting time, shown as away only after the delay,
    handing to an AI with colour, log and the phone's message, a waiting D-119 game going on, the setting turned on
    for a player already away); `scripts/e2e/away.py` (the card, the confirmation, Ben (AI) in the seat). Tests and
    checks of the waiting time turn the setting on.
- **D-145 · 2026-10-18 · Klaus** — A remote player on a north seat gets the game's corner buttons where they look for
  them: *Lobby*, *Show result* and *Statistics* in the game's corner (its `lobbyButton`) as that player sees it, with
  upright text, and the tools at their own bottom left, also during and after a game. The statistics window opens
  upright on their screen. *Why:* Klaus: with a remote player north (Chess, Backgammon), *Statistics* sat at the
  remote player's lower left and opened upside down. *Implementation (Claude):* a remote board turns its surface so its
  player's seat is at the bottom (D-059); the buttons live on that surface, so the game's corner landed opposite, and
  the overlay root lies outside the surface, so turning a dialog toward the player's edge turned it over. Now
  `cornerClass()` maps the game's corner by half a turn on a north remote board (class `turned` keeps the text upright),
  the tools follow the player's edge during a game as they already did in the lobby (D-127 keeps them fixed on the
  table's own board only), and overlays and dialogs on a remote board face no edge (`overlayEdge()`), which fixes every
  dialog there, not just the statistics. The table's own board is unchanged. East and west remote seats keep today's
  placement (their surface turns a quarter; the corner buttons would need their own layout). *Checks:*
  `scripts/e2e/remote.py` ends a Coin Flip game with the remote player north and checks the corners, the tools and the
  statistics window.
- **D-146 · 2026-10-18 · Klaus** — A game setting typed out of range is caught in the settings window itself: a message
  names the setting and its range ("Points to win the match can be from 1 to 100. 150 is too high.") and has to be
  acknowledged with OK, and the window stays open on that field. *Why:* Klaus: the table refused the value only after
  the window had closed, and it was unclear what was wrong with the setting. *Implementation (Claude):* `formDialog`
  checks every number field (a number, whole for `int`, within `min`/`max`) before it closes; `noticeDialog` is a
  message only its OK button closes (a tap beside it does not; Escape does). The table's own refusal names the setting
  by its label instead of its key. The lobby's settings panel needed no change: its − and + stay in range. *Checks:*
  `scripts/e2e/play.py dialogs` (Roulette's *Spins* at 51: the message, a tap beside it, OK, the field focused, no game
  chosen); `tests/platform.test.ts`.


## The classic colour set (18 Oct 2026)

- **D-147 · 2026-10-18 · Klaus** — Player colours become the classic set: yellow, sky, red, green, purple, pearl, orange, pink. Green and teal (colours 4 and 7) were too close; measured, they were the nearest pair, and for red-green colour blindness sky and violet were nearly identical. *Implementation (Claude):* refines D-106 and D-124. `PLAYER_COLORS` (protocol) and `SEAT_COLORS` (board kit): `#f2d24b`, `#5fb7e8`, `#e5484d`, `#7fd18b`, `#9d6bf0`, `#dde3ea`, `#f08a3c`, `#ef8fcf`. Compared in CAM02-UCS with simulated colour-vision deficiencies: the closest pair for normal vision goes from 15.3 (green/teal) to 22.3 (red/orange); for deuteranopia from 1.9 (sky/violet) to 12.3; protanopia 6.3, tritanopia 9.8. Pearl stays the one neutral. Badges pick dark or white letters by contrast (`inkOn`), so the light colours need nothing else. Colours are not stored across restarts; a choice made before the update falls back to the seat's colour.

## Player names (18 Oct 2026)

- **D-148 · 2026-10-18 · Klaus** — Player names are at most 12 characters (longer ones are cut) and unique at a table: a second player who picks a name already there is refused. Players can change their name on the phone. *Why:* long names overlapped seat plates and result tables with eight players, and two players with the same name can't be told apart. *Implementation (Claude):*
  - **Rule.** `trimName()` in `table.ts`: spaces tidied, control and invisible characters dropped, cut to `MAX_NAME` = 12 characters (code points, so an emoji stays whole). Two names are the same when they match ignoring case and spacing (NFKC). Empty: the next free "Player N". A name ending in "(AI)" is refused: it is how AI players are marked (D-081). AI names and AI takeovers (D-144) keep their own rules.
  - **Joining.** A taken name is refused with `{status: 409, code: "name-taken"}` (`name-invalid` for "(AI)"); the phone's join form shows the reason under the name and keeps what was typed; its field takes 12 characters. A remote player types the name on the service's invite page and can't retype it there, so a taken name gets a number instead ("Ann 2", cut to fit 12); the invite page's field takes 12 too.
  - **Change name.** On the phone, beside Rules in the header, outside a game: a sheet with the name, *Save*, and the reason if it is refused (`lobby.rename {name}` on the socket). Not during a game, since games and their logs use the names they started with; not for AI players. The board has no keyboard, so renaming is the player's own business on their phone.
  - **Checks.** `tests/names.test.ts` (cutting and tidying, taken names ignoring case and after the cut, "(AI)", empty names, remote numbering, rename rules) and `scripts/e2e/names.py` (a taken name on the join form, the 12-character field, Change name refused and accepted, the board following).
- **D-149 · 2026-10-18 · Klaus** — End screens fit at the most players with the longest names. Klaus found Coin Flip's
  last screen with eight players overlapping the north plates (title) and the south plates (results), and asked to check
  every game at its most players, the statistics window too, with long names. *Survey (Claude):* every game played to
  the end at its most seats with 12-character names, each handed to an AI ("Christophers (AI)", the longest a seat
  shows): Coin Flip 8, Hold'em 8, Roulette 6, Pachisi 4, with the end, statistics and result screens captured.
  - **Coin Flip.** At the end the results table stands beside a smaller coin instead of under it, so nothing reaches
    the north or south plates; names in it stay on one line.
  - **Show result, Statistics, Lobby.** The corner buttons sit 26 px from the edges (was 38), and *Statistics* sits
    10 px beside *Show result*, measured, so the buttons take less of the corner a south-east or north-east plate needs.
  - **Lobby seat cards.** A name longer than 12 characters (only an AI that took a seat over) is a size smaller, so
    "Maximilianus (AI)" is no longer cut.
  - **Roulette** could end on "No more bets": the number is revealed 5.2 s after the spin, the game could end sooner,
    and the board had no `whenIdle()` (D-134). It now has one that resolves at the reveal, and a new round's betting
    reveals the last spin at once, so a late reveal can't overwrite "Place your bets".
  - Hold'em, Pachisi and every statistics window already fitted (the statistics window scrolls).

## Roulette at a full AI table (18 Oct 2026)

- **D-150 · 2026-10-18 · Klaus** — Roulette with six AI players (the developer setting, D-118): the betting layout
  shifted down at "No more bets" and back at "Place your bets"; the countdown ("1  s") looked poor; "Bet from your
  phone" showed with no phone at the table; Roulette had no sounds; two of six AIs never bet in 50 spins; AIs only bet
  even-money chances; and the end had no statistics. Klaus asked for awards in the spirit of "Odd Man".
  - **Layout.** The side column is centred in the table's grid, and the hint line under the layout was emptied outside
    betting, so the column got shorter and moved. The status row and the hint line now have fixed heights.
  - **Countdown.** A 76 px ring in the status row that empties with the time to bet (`bettingSeconds`), the seconds in
    its middle; brass, red and beating under 6 s. Faded out, not removed, when nobody can bet, so it never moves the row.
  - **Hint.** "Bet from your phone…" only while a human sits at the table (`info.players`, `kind: "human"`).
  - **Sounds** (Web Audio, as Hold'em, D-139, through `playSound`, D-092): `betPlaced` a chip and a tap (a step's AI
    bets 90 ms apart, at most 8); `betsCleared` a slide and a click; `bettingOpen` two bell tones; a tick per second in
    the last five; `wheelSpun` 5.2 s timed to the wheel's ease-out: a low rumble fading, the ball's rattle slowing,
    then seven bounces into a pocket; the reveal a chime, a four-note fanfare when anyone came out ahead (only after a
    live spin, not when a board comes up mid-result).
  - **AIs that never bet: a platform fix.** `scheduleAi` cancelled and restarted every AI's pending move on each
    change. All pauses were equal, so the first AI's move cancelled the others: AIs moved one at a time in join order,
    about 1.6 s each at the board's pace (D-141), a bet and Done each. Six needed about 10 s; with a shorter time to
    bet the last two never got a turn, every spin. Now, in `turnModel: "simultaneous"` games, an AI still waiting out
    its pause keeps it (it reads the game when the pause ends anyway); a move already being worked out is still
    replaced, so no AI answers from an old view. Sequential games are unchanged. A pause that ended without a
    move (the game could not take one then) is not kept but scheduled afresh. One effect: an AI no longer starts its
    pause over when someone else moves, so in Coin Flip it may guess a moment after a phone and the next round opens at
    once; `viewer.py` now waits for the round to flip rather than for the phone's buttons to grey out. Measured: six AIs done in about 2 s,
    every seat betting every spin with 8 s to bet. Test: six AIs with a 1 s pause finish inside 5 s (fails before).
  - **AI variety.** Each AI has a pet even-money bet (`seat % 6`) for half its outside bets and a lucky number
    (`(7·seat + 11) % 37`) for 40 % of its number bets. *Conservative* now bets a number at the minimum 12 % of the
    time and a dozen or column 18 %; *aggressive* and *erratic* as before, with the pet and lucky number.
  - **Statistics** (D-140): per seat, counted at each spin (`stats` in the state): bets by type, single-number hits,
    bets on zero, points staked, spins played, won and sat out, longest winning streak, biggest gain on one spin.
    *Table:* Player, Points, Net, Bets, Spins won, Biggest win, Best streak. *Wheel facts* (in the summary's text and
    `highlights.facts`): red and black counts, longest red and black streaks, zeros, the hottest number (twice or
    more). *Awards* (`mostAward`, so a tie of everyone or nobody is left out): High Roller, Jackpot, Bullseye, Hot
    Hand, Lucky Charm, Number Cruncher, Zero Hero, Odd Man, Even Steven, Seeing Red, Night Owl (black), Low Rider
    (1–18), High Flyer (19–36), By the Dozen (dozens and columns), Wallflower (sat out most).

## How a phone sees the board (19 Oct 2026)

- **D-151 · 2026-10-19 · Klaus** — A game's phone can show the board the way its player sees it, at the table and remotely, in every rotation. Klaus asked Starforge to carry everything learnt about the deck and the board's rotations, remote players included: "north" on the phone must be the direction the player sees as up the table. *Implementation (Claude):*
  - **The table keeps the game's facing.** `gameFacing` (`"north" | "south"`) in the lobby state: the last north or south the table faced (D-101). Turning the lobby east or west leaves it; the board's `gameEdge()` reads it instead of tracking it itself, so a phone that joins later knows it too.
  - **Deck `info`** gains `seatEdges` (as the board has them), `viewEdge` (the table edge the player looks from) and `boardEdge` (the edge the game faces on the board that player sees). At the table: `viewEdge` = the seat's edge, `boardEdge` = `gameFacing`. A remote player has their own board, turned to their seat (D-059), or upright when an east or west seat chose the full width (D-101): there both are that board's edge, so the phone reads it upright. A phone turns a map by `ROT[boardEdge]`-relative angles.
  - A remote player toggling the full width re-renders the game on their phone (`storage` event), so the map follows at once.
  - **Checks.** `tests/lobby.test.ts` (the facing kept through east, west and rotations).
- **D-152 · 2026-10-19 · Claude** — Two fixes found by Starforge's browser checks (D-151):
  - **Remote players keep a game's assets.** The relay worker (`remote-sw.js`) answered everything `no-store`, so a
    deck that redraws its screen refetched every picture over the data channel on each update (Starforge: about 25
    per tap) and went blank meanwhile. Successful GETs under `/games/<id>/assets/` are now kept in the worker's
    memory for 10 minutes (64 MB at most, oldest dropped first) and served `private, max-age=600`. Everything else
    stays `no-store`. A game updated between games shows its new assets within 10 minutes, or at once after a reload.
  - **A game's result table scrolls sideways inside its card on the phone**, with slightly tighter headers, instead
    of running past the card (eight columns at 390 px).
- **D-153 · 2026-10-19 · Klaus** — `klaushofrichter/starforge-game` (Starforge, private) joins the deploy-time repositories on its `production` branch, beside extra-games and
  loopy-game (D-098, D-110). `GAME_REPO_TOKEN` must be able to read it (Contents: read).
- **D-154 · 2026-10-19 · Klaus** — The lobby's QR panel reads *Scan to join locally* (was *Scan to join*): the code
  is for players at the table; remote players join through an invite. Checked facing south and east (the narrow panel).

## Inviting a remote player by name (19 Oct 2026)

- **D-155 · 2026-10-19 · Klaus** — The lobby's button reads *Invite remote player…* (was *Invite…*). The invite dialog takes an optional name for the player; the link carries it (`/i/CODE?name=…`) and the invite page fills it into the name field, where the player can still change it. Names stay at most 12 characters (D-148) everywhere, non-ASCII included. *Implementation (Claude):*
  - **Board.** *Player's name (optional, they can change it)* with *Add a name…* opens the board's own keyboard (`openNamePad`, the board has no keyboard): letters with the first of each word capitalised and ⇧ for the other case, a row of accented letters (ä ö ü é è à ç ñ å ø, ß), digits and `- ' . & ! ?` behind *123*, space, delete, a 12-character count. A real keyboard, any input method and pasting work in the field too (keys don't take its focus). The link and the QR code update with the name; ✕ removes it.
  - **Counting.** Names are cut like the table's `trimName`: NFC, control and invisible characters dropped, spaces tidied, at most 12 code points, so an emoji or an accented letter counts once (not UTF-16 units). The same rule on the board, in the link and on the invite page (its field was `maxlength=12` in UTF-16 units; now cut by code points as typed). The table still cleans every name it receives, and a taken name still gets a number (D-148).
  - **QR endpoint.** `/api/v1/qr` accepts a URL with a query now (characters `\w.~%+=&-`), up to 400 characters.
  - **Also fixed:** the dialog's *Remote players can use the board controls* checkbox sat above its text (a general `.overlay label` rule); it is beside it again.
  - **Checks.** `scripts/e2e/invite_name.py` (the button text; the keyboard's capitals and accents; a real keyboard with Japanese stopping at 12; the link and QR with the name; the invite page filled in, editable, 14 emoji cut to 12, a long name in the link cut to 12; removing the name) and `tests/remote.test.ts` (QR with a named link, a bad query refused).
- **D-156 · 2026-10-19 · Klaus** — The deck's header outside a game gives the name its room: *Change name* and *Rules* sit in a row of their own under the name, only the seat badge beside it. Klaus saw a remote player's name cut to "Ja…" in the lobby (a narrow deck window with three items beside the name). In a game the header is unchanged (*Rules* and the badge beside the name; no *Change name* there). *Also:* in *At the table*, a name keeps its colour dot and stays on one line; on a narrow deck the seat and status move under it, to the right. Checked at 320, 340 and 390 px with 12-character names.
- **D-157 · 2026-10-19 · Klaus** — A live status for finding what holds a game up, and phones told when the board has
  shown their moves already. *Why:* Klaus saw the board light up his turn while his phone still said "Waiting for …
  (AI)" several times over, and asked whether AI players think when it isn't their move and how to see what blocks.
  Measured: they don't block; every AI is asked after each change and answers "no move" in milliseconds when it isn't
  its turn. The lag was Loopy's phone staging every move again on its own (slower) timeline after the board had
  shown it (loopy-game L-035). *Implementation (Claude):*
  - **Live status.** *Advanced › Developer › Live status…* on the table's board (`GET /api/v1/debug`, not for remote
    boards), refreshed twice a second: the board's progress (game messages sent and shown, D-141), each AI player's
    move in the making (*pause before acting*, *waiting for the board*, *thinking*, and for how long), the phones held
    back until the board shows the AI moves (D-143), and the AI players' recent answers (moves with their time, the
    time they waited for the board; "no move" answers only when they took 50 ms or more).
  - **afterBoard.** A game message a phone gets only after the board has shown it (D-143) carries `afterBoard: true`;
    the deck passes it to the game as `info.shownOnBoard`, so a game that stages moves on the phone can skip that.
  - **Checks.** `tests/board-pacing.test.ts`: the flag on a held message and not on the player's own, and the status.
- **D-158 · 2026-10-19 · Klaus** — A player can leave from their phone, at the table and remotely: **Leave the game**
  on the Ready screen and on the own tab during a game, after a confirmation. *Why:* Klaus: "That should trigger the
  option to replace the leaving player." *Implementation (Claude):*
  - **Before a game** (the Ready screen): the player leaves the table (as when the board removes them, but by
    themselves); their phone says "You left the table".
  - **During a game** (the own tab, D-123): their session ends ("You left the game"; the phone, back, is told so) and
    the seat is handled like an away player's at once (D-144): it waits, and the board shows "Ann left the game ·
    Hand the seat to an AI player, and the game goes on" with **Hand Ann to an AI**, without the 15 s delay for a
    phone that locks. With the waiting-time setting on, the game's leaving rule runs after it as for an away player;
    a game that can't go on without them (D-119) pauses with the same button and End game.
  - **Protocol.** Deck message `lobby.leave`; `away[]` and the player pause's `players[]` mark them `left: true`.
  - **Checks.** `tests/away.test.ts` (leaving the table before a game; leaving a game: the removal message, `left`
    at once, the session's message, handing to an AI; a D-119 game pausing); `scripts/e2e/away.py` (the button, the
    confirmation, the phone's message, the board's card).
- **D-159 · 2026-10-19 · Klaus** — A running game keeps its players; who plays a seat can be exchanged on the board.
  Replacing someone is a conscious choice of the people at the table, never a timeout. *Why:* Klaus: "it becomes a
  conscious choice by the players … to replace a player who is unresponsive, and we don't want an unexpected or
  special handling of this type of timeout"; "We do not remove a seat from a running game, so that the game has always
  the same number of players … no 'remove' option for players during a game, only 'exchange'"; exchange "regardless
  their status (away, or still in the game)"; seats are changed in the lobby only; "use the final players name for
  statistics … an asterisk". *Implementation (Claude):*
  - **No timeout, no removal.** D-144's setting *A player whose phone is away for a minute leaves the game* is gone
    (`POST /play`, `state.play`): a seat whose phone is away always waits. The board can't remove a player of the
    running game (`DELETE /players/{id}` answers 409, code `in-game`); away players' waiting time only runs outside a
    game. Games' `onSeatLeft` is therefore no longer called during a game (logs that have `seatLeft` still replay).
  - **Exchange.** *Settings › Players › Exchange…* beside every seated player of the running game (and *Exchange …*
    on the away card, D-144, D-158), on the table's board, and on a remote board with board control (D-057: remote
    boards with control now also operate colours, AI options and game settings). The window offers *Someone at the
    table* (a QR code and link for this seat only, `POST /exchange {seat, kind: "local"}`), *A remote player* (a new
    invite, `kind: "remote"`, needs the service; the next remote player to arrive takes the seat), *An AI player*
    (`kind: "ai"`, at once, after a confirmation) — or, for an AI player, *How it plays* (its options, now changeable
    during the game from its next move, logged as `aiOptions`). The window stays open until the new player has taken
    the seat, then closes by itself; *Cancel* (`DELETE /exchange`) ends it. One exchange is open at a time
    (`state.exchange`); it ends with the game. Whoever had the seat goes: an AI stops, a person's phone is told the
    seat went to the new player. The newcomer gets the seat's colour, and may use the old player's name (Ann back on
    a new phone stays "Ann").
  - **Games.** A new input `seatChanged` (logged and replayed) carries the new player's name and kind to the game's
    optional `onSeatChanged(state, seat, ctx)`; the seat, its cards and score stay. Coin Flip, Hold'em, Pachisi,
    Quartet and Roulette update their names; Loopy (L-036), Chess, Liar's Dice and Backgammon (E-016) too. A game
    without it shows the name it started with.
  - **Statistics.** A seat's last player names it, marked with *: in the awards, the moves table and the game's own
    table (a row whose name matches), with "* Another player took over this seat during the game." under the window.
    Times and pace awards leave such a seat out (they would mix two players).
  - **Checks.** `tests/away.test.ts` (exchange for an AI, connected or away, with the phone's message, the log, replay
    and statistics; for someone at the table with the seat's own code, once; for a remote player; cancelling; ending
    with the game), updated tests for the refused removals; `scripts/e2e/exchange.py` (the window, the QR code, the new
    phone taking the seat, then an AI); `scripts/e2e/rejoin.py` and `away.py` use the exchange.
- **D-160 · 2026-10-19 · Klaus** — The contract between games and the platform is one developer guide, written for
  people and for language models, and published for LLMs as `llms.txt`. *Why:* Klaus: "the 'contract' between the
  game and the platform/lobby needs to be clear and well documented. It can be assumed that games will be created by
  LLMs like Claude"; private game repositories are not named or linked as sources of information or requirements.
  *Implementation (Claude):*
  - **The guide:** `docs/developers/game-development.md`: the table, principles (one way for the same action in every
    game; a running game keeps its players; deterministic rules; private views; the rules decide, the UIs draw), the
    folder, every manifest field, every rules hook and the context, what the platform does about players and what a
    game hears (D-144, D-158, D-159), AI players, the end-of-game summary and awards, the board and phone modules with
    every `ctx` and `info` field, rules for players, logs and replay, versions, testing, a game repository of one's
    own, and a checklist. The README's *Writing a game* is now a summary that points to it.
  - **For LLMs:** `llms.txt` (the llmstxt.org format: a title, a summary, the key rules, links to the guide, the SDK
    and protocol sources, the board kit, the log format, the example games and the test helpers). The cloud service
    serves it publicly at `https://games.skylar.technology/llms.txt`, the guide at `/docs/game-development.md`, and
    both in one file at `/llms-full.txt`; the landing page links them, and the deploy's smoke test checks
    `/llms.txt`. `AGENTS.md` points coding agents to the guide; the SDK's header comment too.
  - **No private sources:** the guide, `llms.txt`, the README and code comments name only this public repository; the
    examples are the games here. `tests/developer-docs.test.ts` keeps the guide in step with the code (every hook,
    manifest field and `info` field documented) and checks that no private repository is named; `tests/cloud.test.ts`
    checks the three public routes.
- **D-161 · 2026-10-19 · Klaus** — `klaushofrichter/extra-games` is public, the example of a game repository, and it and
  this repository refer to each other. *Why:* Klaus: "Extra-games … can be a public example of a game package. … We can
  use this as example in the platform repos"; "The repositories games-service and extra games should refer to each
  other." *Implementation (Claude):* the README (intro, *Writing a game*, *Extra-game repositories*), the developer
  guide (top and *A game repository of your own*) and `llms.txt` link to it as the example to copy; its README links
  back to the guide (extra-games E-017). The other game repositories stay private and unnamed in the documentation
  (D-160); `tests/developer-docs.test.ts` checks both. The console no longer needs `GAME_REPO_TOKEN` for extra-games.
- **D-162 · 2026-10-19 · Klaus** — This repository is under the MIT licence, like extra-games (E-018). *Why:* Klaus: "I
  want to use MIT for the public repos." *Implementation (Claude):* `LICENSE` (Copyright (c) 2026 Klaus Hofrichter),
  `"license": "MIT"` in `package.json`, a *Licence* section in the README. The repository holds no third-party images,
  sounds or fonts, so the one licence covers everything in it; packages from npm keep their own.
- **D-163 · 2026-10-19 · Klaus** — The terms of service name the MIT licence and say that there is no warranty or
  guarantee for anything. *Why:* Klaus: "These can mention the MIT license, and obviously that there is no warranty or
  guarantee for anything." *Implementation (Claude):* `apps/table-host/public/shared/terms.md`, reviewed and no longer
  marked as a draft, has sections *Playing* (no real-world value, no gambling for money, AI players shown as such),
  *What is recorded* (logs and saved games, 90 days by default, remote play through the service), *No warranty*
  (as is: availability, errors, correct rules or results, kept logs and saves, fitness; terms may change; liability
  excluded as far as the law allows) and *Software* (MIT, link to the repository; games from other authors under
  their own terms). Not reviewed by a lawyer.
- **D-164 · 2026-10-19 · Klaus** — The board's invite dialog closes by itself when its invite brings a player, with a short note "*Rita* joined through the invite". *Implementation (Claude):* the service knows an invite only by its hash; it keeps that hash with the remote session and sends it to the table with the connection offer. The table remembers the invites it asked for (by hash, the last 32) and, when a remote player joins through one, lists it in `state.remote.joined` (`{invite, name}`, the last 8). The dialog closes when its own invite appears there, so another invite being used leaves it open; the board's name keyboard (D-155) closes with it. The board-control switch stays in the invite dialog. Checks: `tests/remote.test.ts` (the joined invite), `scripts/e2e/remote.py` (the dialog closes and says who joined) and `next_hand.py`.
- **D-165 · 2026-10-19 · Klaus** — A runbook sets up Game Table on one machine with Docker, independent of
  games.skylar.technology, without DNS or HTTPS, written to be followed by a coding agent. *Why:* Klaus: "this runbook
  should be independent of the "games.skylar.technology" service, and ideally not require a DNS entry and HTTPS. The
  runbook would be used by an LLM such as Claude, where a developer would instruct the LLM something like "read the
  repository … and setup a running version of the core service with the build-in games"." *Implementation
  (Claude):* `docs/runbooks/local-docker.md` with checks after every step; `deploy/local/setup.sh` writes
  `deploy/local/.env` (the LAN address for the QR code, a random table key); `deploy/local/docker-compose.yml` builds
  the Table Host from the checkout, publishes port 8080 with `ALLOW_REMOTE_BOARD=1` (the board's browser reaches the
  container from outside its loopback) and no `CLOUD_URL` (development mode). Optional: more games from a folder
  mounted at `/app/games` (`GAMES`, e.g. extra-games), and `--profile cloud` with a local cloud service (ADMIN_TOKEN
  sign-in, only `klaushofrichter/extra-games` listed). Phones work over plain http; remote play does not except on
  `localhost`, because browsers allow its service worker only in a secure context (checked in Chromium). Linked from
  the README, `AGENTS.md` and `llms.txt`; the `e2e` job runs the runbook as written (setup, build, simulation, a
  browser game over the LAN address, Part B, the cloud profile).
- **D-166 · 2026-10-19 · Klaus** — In the board's settings, a player's name is the way to exchange them during a game;
  the *Exchange…* buttons are gone, and the colours sit right-aligned. An exchange for a remote player shows the
  invite's QR code next to its link. *Why:* Klaus: "remove the "Exchange" button, and make the player name clickable
  instead. Show the color choices right aligned. Add a subtitle note to that section …"; "When showing the link for a
  remote player to exchange against someone in the current game in the settings window: also show the QR code."
  *Implementation (Claude):* `board.js` renders each name as a button (dot, name, ›) where the player may be
  exchanged (a running game; a remote board only with board control), else as plain text, with the note "Tap a
  player's name to exchange them for someone at the table, a remote player or an AI player, or to change how an AI
  player plays." In the lobby nothing changes but the alignment. `/qr.svg?exchange` also answers for an open remote
  exchange, with its invite, on the table's board and on a remote board with board control (which sees the link
  anyway); a seat's join code stays on the table. The remote channel passes `/qr.svg` through for that. The in-game
  lobby's player list and the away card keep their *Exchange…* buttons. Checks: `tests/remote.test.ts`,
  `scripts/e2e/exchange_remote.py`.
- **D-167 · 2026-10-19 · Klaus** — A remote board operates the table only while its browser has a player at the table.
  A remote player who was exchanged, left or was removed kept a board with full board control, also in the lobby after
  the game. *Why:* Klaus: "when the game ends, the exchanged remote player can see the lobby. So that player still has
  some connection that is not cleaned up. This player can also operate the lobby." *Implementation (Claude):*
  `Table.remoteControlAllowed(session)` also needs `hasRemotePlayer(session)`; the HTTP API checks it for every remote
  change and for the Game Viewer ("you are no longer a player at this table"); such a board's state has
  `remote.boardControl: false` and `remote.watching: true`, so its controls hide and the lobby says "watching". A
  remote board before its player has joined has no control either. The board keeps watching; making that a proper
  watch mode (listed, counted, removable, convertible to a player) is the next step.
- **D-168 · 2026-10-19 · Klaus** — Remote **watchers**: someone invited to watch sees the board without a seat or a deck;
  a remote player who is exchanged or leaves becomes a watcher. Remote players and watchers together stay within the
  remote places (4 by default). The board shows an eye with the number of watchers while there are any; tapping it
  lists them and removes them; a watcher can be made a player through the exchange. *Why:* Klaus: "We could add a
  "viewer" mode, where we invite a remote player to watch only … We would add a checkmark "watch only" on the invite
  modal … active remote players + remote watchers is no more than 4 … a way to evict remote watchers … "convert" a
  watcher to a player through the "exchange""; on the questions: an exchanged remote player converts to a watcher, one
  who leaves too ("we need a way to actually leave. Probably close the window is good enough, or eviction"), and "show
  that there are watchers … That icon on the board can also be used to tap and see who is watching, and offer
  eviction from that place." *Implementation (Claude):*
  - **Table:** remote browsers ("visitors", by cloud session, never shown) with their board windows, a name, and
    whether they came on a watch invite, were a player, may join, or were removed. A watcher has a board open and no
    player, and either a watch invite or a past seat. `watchers: {id, name}[]` in the lobby state; a remote board's
    state says `remote.watching` and `remote.mayJoin`. The invite's watch flag stays on the table (it knows its
    invites by hash, D-164): the cloud service is unchanged, the link's `?watch=1` only words the invite page.
  - **Limits:** `remoteCount` (remote players + watchers) against `maxRemotePlayers`, for invites (refused when full,
    `remote-full`), watch boards and remote joins. A watch invite needs no free seat; during a game, and when the
    seats are full, the board's invite button invites a watcher.
  - **Removing:** `DELETE /watchers/{id}` (the table's board, or a remote board with control): the watcher's board
    gets `system.removed`, the host ends their WebRTC session after half a second, and the table refuses that session's
    reconnects ("you were removed from this table"); the invite page says so and stops reconnecting.
  - **Letting play:** in a game an exchange of kind `watcher` (`{seat, kind: "watcher", watcher: id}`) lets that
    session's deck take the seat; in the lobby `POST /watchers/{id}/play` lets it join for a free seat. The invite page
    opens the deck when its board says `mayJoin` (it no longer loads the deck before the board).
  - **Board:** the eye button beside the tools, its list (Remove, and Let play in the lobby), a *Watching* group in
    Settings, watchers as choices in the exchange window, *Watch only* in the invite dialog, "watching" in a remote
    watcher's lobby line, "Wanda is watching" when a watch invite is used.
  - **Checks:** `tests/remote.test.ts` (watch invite, refused deck, removal and refused reconnect, limits, converted
    players and Let play, exchange for a watcher and back), `scripts/e2e/watch.py` (the whole flow in browsers).
- **D-169 · 2026-10-19 · Klaus** — Settings › Joining invites someone remote too, not only phones at the table: during a
  game and with every seat taken as a watcher (who can then be given a seat through the exchange), in the lobby with a
  free seat as a player. Remote players and watchers together stay within the four remote places. *Why:* Klaus:
  "During game, we can use the "joining" section in the settings to "add a player". This currently can only add local
  players. But we may want to add "remote players" … a remote player may join as "watcher" and therefore can join a
  "full board". As before, we want to limit the total number of remote connections to 4." *Implementation (Claude):*
  a second row under Joining with the same invite button as the lobby (`inviteButton`, D-168) and a line saying what
  the invite brings now and how many remote places are taken. Invite buttons are now greyed out, with the reason,
  while the table has no connection to the Game Table service (before, they failed only when tapped). Also: a
  `node_modules` symlink committed by mistake with D-168 is removed, and `.gitignore` catches such a link.
- **D-170 · 2026-10-19 · Klaus** — More tests around players and watchers, and what they found. *Why:* Klaus: "you can
  create more tests around the player and watcher management, and deploy when all tests are green." *Implementation
  (Claude):*
  - **Found and fixed:** a remote player who left a running game (D-158) kept their player record for the waiting
    seat, so their browser kept board control and did not become a watcher, against D-168. `hasRemotePlayer` and the
    remote counts now leave out players who left; their board watches, and the seat can go back to them through an
    exchange for them as a watcher. A remote player who takes back a seat keeps their name (the leaving record no
    longer turns "Ruth" into "Ruth 2"). The board limit's message now says "no room for more remote players or
    watchers". A remote board without control (a watcher, or control switched off) no longer shows *Start game*,
    *Change game* or game tiles as buttons; the server refused them anyway. The phone's leave dialog tells a remote
    player that they keep watching.
  - **Tests:** `tests/remote.test.ts` (leaving in the lobby and in a game, counted once, seat back by exchange;
    closing the window and coming back in the same browser, two windows as one watcher; an exchange for a watcher is
    theirs alone, cancelled or with the watcher removed it lets nobody in; Let play only in the lobby with a free
    seat; a watcher through the end of a game; who may manage watchers; no session in the state; players and watchers
    filling the places, an earlier invite refused). `scripts/e2e/watch_lobby.py` (leave → watching → Let play →
    reload; a watcher closing the window; leaving a game and coming back by exchange).
## A review of players and watchers; changelog and runbook (20 Oct 2026)

- **D-171 · 2026-10-20 · Claude** — An overnight review of players, seats, watchers and exchanges (D-159 … D-170),
  with tests for "all seats are taken, can another one come in?" in every way someone can arrive. *Why:* Klaus: "Do
  another /simplify run … Apply any fixes, invent new testcases then needed, specifically for cornercases like "all
  seats are taken, can we add another", and deploy when all test are green." *Implementation (Claude):*
  - **Found and fixed:**
    - Exchanging the AI player a game was paused for (D-112, out of time) left the game paused, waiting for an AI that
      had gone; the newcomer could not move until someone tapped *Play now*. The pause now ends with the exchange.
    - An exchange for a new remote player did not count the remote places (D-168): it opened, asked the service for
      an invite, and the invited player was then turned away at the board ("no room"). Now `POST /exchange
      {kind: "remote"}` is refused at once when the places are taken (code `remote-full`), before an invite is made.
      The seat's own remote player frees a place only if their browser goes too; with their board open they would
      stay as a watcher, so that place stays taken. An exchange for a watcher, an AI or someone at the table never
      needs a remote place.
    - An AI taking over a long name went over the twelve characters of D-148 ("Alexandra 12 (AI)"); the old name is
      now cut to fit with the mark ("Alexand (AI)").
    - Two watchers with the same name were listed alike, so *Remove* could not tell them apart; a watcher's name is
      now unique among watchers and players ("Wanda 2"), and a watcher let in to play keeps the name they were
      listed with.
    - A remote exchange's invite link (and its QR code, `/qr.svg?exchange`) reached every remote browser, watchers
      included; now only remote boards that may exchange (board control, a player at the table, D-167) get it.
    - A phone whose seat was exchanged said "You left the table"; it now says "Your seat went to someone else" (and a
      phone removed on the board "You were removed from the table"). The leave dialog no longer says the seat can be
      handed only to an AI player.
  - **Simplified:** one check for the remote places (`assertRemoteRoom`, one message `REMOTE_FULL`) for invites,
    watch boards, remote joins and exchanges; one exchange check before an invite is asked for (`assertExchange`);
    `join()` has one path for newcomers and exchanges; one `newInvite()` in the server; `Table.playing` for "a game
    is running". **Removed** as dead since D-159: the table's `onSeatLeft` call and the colours kept for empty seats
    (`seatColors` stays in the state, always empty, for older UI code), the unused `POST
    /players/{id}/replace-with-ai` (the away card opens the exchange), `endsGame`/`gameHasAi` on the board, a "full
    game" branch nobody could reach when seating newcomers. Comments, the developer guide (Settings › tap the name,
    every seat taken, watchers, the remote places) and `log-format.md` (`seatChanged`, `aiOptions`) match the code.
  - **Not changed:** a player who left a running game with free seats and joins again by the join code is refused
    their own name while the seat waits for an exchange; whether they should take back their seat that way is a
    product question for Klaus. "The next remote player to arrive takes the seat" of a remote exchange stays as D-159
    has it.
  - **Checks:** `tests/seat-corners.test.ts` (every way in with every seat taken, in the lobby, with a chosen game at
    its maximum and during a game; newcomers during games that take them or not; two and eight seats; the remote
    places with players and watchers, the remote exchange refused or allowed; a second exchange replacing the first,
    cancelled, the game ending with one open, a seat whose player left, taken names, a long name, a pause for the
    service, the AI the game waits for; leaving and coming back; names colliding; removals refused), a new check in
    `tests/remote.test.ts` (the exchange link only for boards that may exchange), `scripts/e2e/seats_full.py` (a full
    game: the third phone is told to join after it, the form appears with more seats), `scripts/e2e/exchange.py`
    (the replaced phone's message).
- **D-172 · 2026-10-20 · Klaus** — A player who left a running game (D-158) and scans the join code again with their
  name gets back the seat that waits for them; and an exchange for a remote player stays open to the next remote
  player who arrives, not tied to one invite. *Why:* asked after the D-171 review, Klaus: "Should a player who leaves a
  game and rejoins with the join code get their waiting seat back? Yes"; "Should a remote exchange be tied to one
  specific invite? No". *Implementation (Claude):* `Table.join` looks for a player at the table who left the running
  game, whose seat still waits, with the same name ignoring case (`leftPlayerNamed`), before the free-seat check: the
  same player comes back with a new session (the game sees no seat change; a pause for them ends), even when every
  seat is taken. Only phones at the table; a remote player who left watches (D-170) and comes back through an exchange
  for them as a watcher. Once the seat went to someone else, the name is free and joining is the ordinary way. The
  phone's leave dialog, the ended session's message and the board's cards for a player who left say how to come back.
  The remote exchange is unchanged (D-159). Checks: `tests/away.test.ts`.
- **D-173 · 2026-10-20 · Klaus** — The CHANGELOG's [Unreleased] section is cleaned up, and a release's notes take only
  the lines added there since the previous release. *Why:* Klaus, on a review remark that the section held 67
  already-published entries: "We should cleanup". The remark thought the release step didn't read the CHANGELOG; it
  does (`scripts/release-notes.sh`), and since nobody emptied the section after releases, every release since 19 Oct
  repeated all of it (about 70 notes in each). *Implementation (Claude):* the section is emptied; `release-notes.sh`
  keeps the section's lines that `git diff <previous tag> HEAD -- CHANGELOG.md` adds (all of it before the first
  release), so a note is published once even when the section is not emptied; `PREV=<tag>` renders an older release's
  notes again. Replayed for the last releases: each gets only its own line. The file's header says so.
- **D-174 · 2026-10-20 · Klaus** — The local Docker runbook says plainly that the cloud service (its console) is not
  needed to play locally, and has a section on installing games from a private repository by cloning it. *Why:*
  Klaus, after a successful local installation: "The main uncertainty was how to register a private repository with
  games. We did a clone of the repo (as we had access), and it worked out. Is the console service actually needed for
  running local only games? We should clarify this in the runbook."; "Add a section about "private repos" with games,
  and how to install these (possibly by cloning)." *Implementation (Claude):* `docs/runbooks/local-docker.md`: a
  "Do I need the cloud service? No" paragraph after *What you get*; Part B split into B1 (a public repository, as
  before) and B2 (a private one: access check, clone by SSH, HTTPS or `gh`, the release branch, adding the game
  folders, check, update; no token on the table side); an agent hint that other repositories are Part B, not Part C;
  Part C says what the console route needs for a private repository (`GAME_REPOS`, `GAME_REPO_TOKEN`), which
  `deploy/local/docker-compose.yml` now passes to the local cloud service. README points to it. Klaus added: "the
  audience for the runbook is a LLM. Our prompt to claude was "Checkout https://games.skylar.technology and read the
  llms.txt. I want to do a local installation."" So `llms.txt` says near its top, before the developer guide, that a
  local installation follows the runbook and needs no cloud service (private game repositories are cloned); the cloud
  service serves the runbook at `/docs/local-docker.md` and in `/llms-full.txt` (only this runbook: the cluster ones
  stay unpublished); the runbook names that prompt and links absolutely. Checks: `tests/cloud.test.ts`, the image
  check in `production-checks.yml`, the deploy's smoke test.

## Play from the board (21 Oct 2026)

- **D-175 · 2026-10-21 · Klaus** — A developer setting *Play from the board* (Advanced › Developer, or `BOARD_DECK=1`)
  lets one player at the table play from a deck beside the board, without a phone. *Why:* Klaus: "a toggle in the
  "advanced setting" modal, in the developer section, that would limit the local board member to one, take away the
  QR code, and show a deck on the board just like the remote player, only for the single local player … for game
  developers who do not want to use their phone, and it is limited to one local player (because the deck needs to be
  private)." Asked about the rest: "Remote players are OK, and so are watchers"; switched off, the player stays as an
  ordinary player at the table ("I follow the recommendation"); "The layout and behavior should be like a remote
  player". *Implementation (Claude):* while on, the board's top-level page moves to `/board/play.html`, the remote
  page's layout (board left, deck window right with Hide/Show, full height during a game) with the board and the deck
  (`/deck/?board=1`) in frames; it is served only where the board is, with the table key, and the deck joins with that
  key instead of a join code (`joinFromBoard`). One person at the table: switching on is refused (409) while two are
  there; a phone with the join code is refused (403, "played from its board"); a second name from the board is
  refused; the same name takes over that person (their phone is told "You play from the board now"); an exchange for
  "someone at the table" is refused and hidden; the QR code and *Show join code* give way to a note. Remote players,
  watchers and AI players are unchanged. Switched off, the page returns to `/board/` and the player keeps their seat
  as an ordinary player (the platform's away and exchange rules apply). In memory until restart, like D-118. Checks:
  `tests/board-deck.test.ts`, `scripts/e2e/board_deck.py`.

## The public website (21 Oct 2026)

- **D-176 · 2026-10-21 · Klaus** — `games.skylar.technology` gets a public website as its landing page, advertising
  the platform; the admin pages stay as they are. *Why:* Klaus: "come up with a website as new landing page at
  games.skylar.technology that showcases the service, offers developer help, and supports installation … specifically
  want to help developers to create their own games and add them to the platform. We are specifically targeting
  developers who use AI to create new games and components. The "admin login" should be unobstrusive in the top right
  corner. There should be a section about the game board hardware (a placehoder right now …)"; a feature overview of
  the lobby and how players and watchers are managed, the integrated games and extra-games ("not the private repos"),
  the developer section; "engaging, modern and dynamic … focussing with the public part of the website on desktop
  users"; screenshots of the public games; paths for gamers, game developers and tinkerers; a list of third-party
  repositories. Then: "The main audience are actually game developers. We want to emphasize the local board game with
  friends, only aided by a touchscreen that is shared by several people, with some option to invite remote players.
  But the local play is the key." and "the Backgammon game was created in hours with Claude and it offers all the
  features of the platform". *Implementation (Claude):* one self-contained page, `apps/cloud/public/home.html`
  (inline CSS and JavaScript, the board's felt-and-brass look and fonts, no external requests), served at `/` with
  the admin link (`#admin-link`: Google sign-in, or the portal when signed in), the signed-out note and the version
  label the deploy checks filled in; images under `/site/` (`apps/cloud/public/site/`, WebP, made by
  `scripts/site-screenshots.py` from a host running every public game). Sections: a hero with the table seen from
  above (the board cycling through the games, phones around it, cards dealt), three paths, local play first with
  remote play as an option, the games with filters and a close-up, an animated lobby that acts out joining, AI seats,
  away phones, exchanges, remote invites, watchers and *Play from the board*, the developer section (Backgammon as the
  case, a prompt for the agent, five steps, code tabs, what you write and what the platform does, links to the guide
  and `llms.txt`), game repositories (games-service and extra-games only, with "Add yours" as an issue), installing
  with Docker, the table hardware as a placeholder, and "Fork everything" (Klaus: "everything in github for your use under MIT
  license, with Architecture Decision Records"). After the first draft ("Perhaps a bit too conservative") the hero became
  a pinned scene whose camera moves overhead as one scrolls, with dice and chips, a marquee of the games and counters;
  the Backgammon case re-enacts the session from Klaus's real prompt ("Create a backgammon game for the game
  platform"; "a working version came out by way of Claude without supervision"). Klaus reviews a live preview before
  it is deployed. Motion stops with `prefers-reduced-motion`. Checks:
  `tests/website.test.ts`, `scripts/e2e/website.py`; the deploy's smoke test still finds the version on `/`.


## Preview marker on the public website (22 Oct 2026)

- **D-177 · 2026-10-22 · Klaus** — Until the service goes live, the public website carries a PREVIEW / DRAFT sash
  in its top right corner. *Why:* Klaus: "the service is not actually live, but we deployed the landing page. I would
  like to add a badge "PREVIEW / DRAFT" and banner to all the public webcontent on the webapp. The banner should be
  always on-screen, in the top right." Of three mockups (a corner sash, a floating notice card, a hanging pennant) he
  chose the sash, and: "The actual admin pages does not need that banner, and remote.html does not need it either. The
  banner is just for the landing page." *Implementation (Claude):* `server.ts` fills `{{preview}}` in `home.html`
  with a fixed, diagonal, brass-striped band ("PREVIEW / DRAFT", "NOT LIVE YET") that clicks pass through; where
  the page margin is narrower than the sash, the top bar moves its right end clear of it (smaller on phones, the
  GitHub link hidden below 360 px). `llms.txt` and the `/docs/` files are plain text and stay as they are. It is on by
  default; `PREVIEW_BANNER=0` removes it at launch without a code change, which is why the deploy's smoke test does
  not require it. Checks: `tests/website.test.ts` (on, off, not on the admin and invite pages),
  `scripts/e2e/website.py` (in the corner after scrolling, clear of the admin and GitHub links at both widths).

## Statistics and awards on the public website (22 Oct 2026)

- **D-178 · 2026-10-22 · Klaus** — The public website shows the statistics and awards window (D-140) in a section
  of its own. *Why:* Klaus: "can we add the "Statistics and Awards" as a feature to the Web page? We can make a
  screenshot or simulate one from a award window that shows a few awards as this is a fun addition to classic games,
  e.g. Backgammon or Chess or Texas Hold em. Find a good place for it on the page". *Implementation (Claude):* a
  section *Every game ends with a story* (`#awards`) right after the games and before the lobby, so it follows the
  games it belongs to. On the right a real screenshot, `site/statistics.webp`: the board's window after eight hands
  of Hold'em with six AI players, made by `scripts/site-screenshots.py` (`statistics` on its own). On the left four
  awards each from Hold'em, Chess and Backgammon (their real titles and blurbs) behind tabs, the platform's own part
  (moves and time, *Quick Draw* and *Deep Thinker*, the Game Viewer) and the `mostAward` line a game writes, for the
  developers the page is for. Not in the top bar's menu, which is full. Checks: `tests/website.test.ts` (the
  section), `scripts/e2e/website.py` (the tabs).

## The game close-up on phones (22 Oct 2026)

- **D-179 · 2026-10-22 · Klaus** — On the public website, a game's close-up scrolls by itself, and the page behind it
  stays put. *Why:* Klaus, with a screenshot of Liar's Dice on an iPhone: "On the games detail, when scrolling, it moves
  the background." The close-up is taller than a phone's screen but could not scroll, so a swipe scrolled the page
  under it. *Implementation (Claude):* the close-up scrolls (`overflow-y: auto`, `overscroll-behavior: contain`, so
  a swipe past its end doesn't pass on to the page), the page is locked while it is open (`html.lb-open`), it opens
  at its top, and *Close* sticks to the top as one scrolls. The close-up is still centred when it fits, as on desktop.
  Checks: `scripts/e2e/website.py` (at phone width: the close-up scrolls, the page doesn't, Close stays in view, the
  page scrolls again after closing).

## Testing and debugging on the public website (22 Oct 2026)

- **D-180 · 2026-10-22 · Klaus** — The developer section of the public website shows how to test without players and
  debug with an AI. *Why:* Klaus: "did we highlight the developer information, like game log and full-AI game
  simulations (no real player needed for fully automated testing), and APIs for LLMs to debug games?" They were only
  named in lists. Then: "Just add this content to the site directly". *Implementation (Claude):* a block *Test without
  players. Debug with your AI.* (`#debug`) in the developer section, after *You write / The platform does*. Three
  cards: AI-only simulations (`POST /api/v1/simulation`, `scripts/soak.ts`; twenty games of Hold'em with six AI
  players took 0.6 s), game logs (the zip with its `README.md`, the replay check, `scripts/game-log.ts` with real
  output) and the Game Viewer's move reference with a prompt for the AI, plus the board control API for agents. Below
  them a real screenshot, `site/game-viewer.webp`: the move list of that simulation, made by
  `scripts/site-screenshots.py` (`viewer` on its own). Checks: `tests/website.test.ts` (the block and its image).

## Simulation times in the Game Viewer (22 Oct 2026)

- **D-181 · 2026-10-22 · Klaus** — The Game Viewer (D-120) shows a simulation's move times relative to its start, as
  `scripts/game-log.ts` does. *Why:* Klaus: a Hold'em simulation showed `+0.0 s` for every move in the list and
  `Time +-1792701431.6 s` in a move's detail, while `game-log.ts` showed `+8.0s`, `+16.0s`, … for the same zip.
  A simulation's records carry virtual time from 0 (`ctx.now()`), but the viewer subtracted the run's wall-clock
  `startedAt`: always in the detail, and in the list on every page that did not hold the start record.
  *Implementation (Claude):* the viewer shows a simulation's time from the row's `t` (the time since the start record,
  which the move list already carries); a played game still shows the time of day from `at`, unchanged. Checks:
  `scripts/e2e/viewer.py` (the simulation's list on a later page and a move's detail match the API's `t`),
  `tests/game-viewer.test.ts` (a simulation's rows: `t` from the start record, virtual times).

## Versions on the board (22 Oct 2026)

- **D-182 · 2026-10-22 · Klaus** — The board's Advanced window (the hammer and wrench, D-128) shows the versions
  running on the table at its bottom, on the table's own board and on remote boards. *Why:* Klaus: "on the board
  window, and the remote board, is there any place where we can see the deployed version numbers? If not, the
  Developer Setting window seems suitable, at the bottom. We would like to see the version numbers of the platform and
  the games that are available." There was none: only `/health` reported the platform's version. *Implementation
  (Claude):* a group *Versions* below *Developer*, its own group because a remote board has no Developer group: the
  platform's release (`APP_VERSION`, stamped at build time; `dev` outside a release build) with the protocol version,
  then every game the lobby offers with its calendar version, sorted by name, those from a game repository (D-097)
  marked *(added)*; small, in two pairs of columns, so the window stays short. The platform's version comes from a new
  `GET /api/v1/version` (`{version, protocol}`, as on `/health`), which remote boards may read; the games' from
  `GET /games`, which the board loads anyway. Checks: `tests/remote.test.ts` (`/version` through a remote board),
  `scripts/e2e/developer.py` (the table's board: the platform and every game with its version, as the last group),
  `scripts/e2e/remote.py` (the same on a remote board).

## The Game Viewer screenshot on the public website, after D-181 (22 Oct 2026)

- **D-183 · 2026-10-22 · Klaus** — The website's Game Viewer screenshot (D-180) is taken again after D-181 fixed a
  simulation's move times, and now shows the page where the second hand starts. *Why:* Klaus: "Do we need to recreate
  the screenshots for the games.skylar.technology site?" and "wait for #169 and then do it". *Implementation
  (Claude):* only `site/game-viewer.webp` showed anything D-181 or D-182 changed. Its first fifteen moves were at
  `+0.0 s`, which is right: AI players in a simulation move at once, and the game's clock moves on only with its
  timers. So `scripts/site-screenshots.py` (`viewer`) now jumps to move 19, where the timer between hands shows and
  the times move to `+8.0 s`. The example prompt names the new log, and the caption says how simulated time moves.

## Fullscreen while playing from the board (23 Oct 2026)

- **D-184 · 2026-10-23 · Klaus** — With *Play from the board* (D-175), Fullscreen takes the whole page, the board and
  the deck beside it. *Why:* Klaus: "when we have the developer option "one player with a on-screen deck" active:
  Fullscreen hides that on-screen deck." The board runs in a frame of `board/play.html`; its Fullscreen button made
  only that frame fullscreen, which covered the deck. *Implementation (Claude):* inside that page the board's
  Fullscreen (and its *Leave fullscreen* label) works on the page around it (`fsDoc`; the page is served by the table
  itself, so it is the same origin). A board on its own is unchanged. `scripts/e2e/board_deck.py`: Fullscreen from the
  board's settings makes the page fullscreen with the deck on screen, and leaves it again; on the old code it fails.

## Mexican Train on the public website (23 Oct 2026)

- **D-185 · 2026-10-23 · Klaus** — The public website shows Mexican Train, the fourth game from extra-games (E-020),
  as a game like the others and as a demo for developers of how far a game can make the table its own. *Why:* Klaus:
  "integrate the new game "Mexican Train" to the website. You can mention that this is a demo game with many
  customizations as developer example." *Implementation (Claude):* a card in the games grid (eight games now; Coin Flip
  is no longer a wide card, so the grid stays three rows) with a board and a phone screenshot from
  `scripts/site-screenshots.py`, where the phone plays its own turns until the trains have grown. The counts and the
  lists of extra-games say eight and four games. A new *Demo game* block (`#showcase`) in the developer section,
  before *Test and debug*, shows the board and six things the game customises: the self-sizing board, the animated
  backgrounds, the restyled seat plates, its sound and music, rule options and table preferences, and its own phone
  screen, all while the platform keeps the lobby, seats and players. Checks: `tests/website.test.ts` (the section and
  the images), `scripts/e2e/website.py` (four extra-games, the block with its image).

## A second look of Mexican Train, and the game service on the public website (23 Oct 2026)

- **D-186 · 2026-10-23 · Klaus** — The website's *Demo game* block (D-185) shows Mexican Train in two looks, and a
  new section at the end, *Run a game service* (`#service`), shows the admin console. *Why:* Klaus: "we could
  showcase also "Lava Lamp" with the numbers instead of tiles - the screenshots exchange when scrolling down the
  page?" and "add one section at the end about the admin console: needs a DNS, but enables remote players to join
  from anywhere, manages multiple boards by issuing tokens and configures games that are made available. Allows to
  download game logs for analysis, and shows this landing page." *Implementation (Claude):* `scripts/site-screenshots.py`
  takes the same moment again with the board preferences Lava lamp and Numbers (`site/mexican-train-lava.webp`); the
  second picture fades in once the first is above the middle of the window, and back when it is below, with a caption
  naming each look. The `admin` step starts a service with extra-games, two tables (the Living room approved by its
  pairing code, the Den by an access code), a spare code, a download token, an AI game on each table and three
  simulations, and photographs the signed-in console: its overview and tables, with its game logs below
  (`site/admin.webp`; the access codes and repositories between them are left out to keep the picture short). The section names what a service needs (a
  server, a DNS name, HTTPS, Google sign-in for admins) and what it adds: remote players from anywhere, tables
  approved by pairing or access codes, the games each table gets, game logs with filters and download tokens, and
  this website. Checks: `tests/website.test.ts` (the section and images), `scripts/e2e/website.py` (the picture swaps
  and swaps back; the section).

## Agentic coding, and an About section, on the public website (23 Oct 2026)

- **D-187 · 2026-10-23 · Klaus** — The website's developer section says the platform is made for agentic coding, and a
  new *About* section (`#about`) ends the page with where the project and its code come from. *Why:* Klaus: "the
  card "You write": we should rather say "You prompt your AI Agent", because it is actually not expected for humans to
  code. Only Prompting", "the platform is optimized for agentic coding, with the developer focusing on the game idea,
  design and user experience", and a short section "about the origin of this project and the origin of the code".
  *Implementation (Claude):* the section's lede says the developer brings the idea, design and experience and the AI
  agent writes the code; the card *You write* is *You prompt your AI agent*, listing what one asks for. *About*, in
  Klaus's words: a do-it-yourself table by friends and a love of board games led to "Human Player First": the rules
  observed and the chores automated, the people at the table paramount; the table as the centrepiece with phones as
  private decks; remote players supported but on the side, with no video, voice or chat on purpose (Meet or FaceTime
  alongside); AI players mainly so a game can start at all. The code: the ideas went to Claude, and Claude Opus 5.5
  developed all of it iteratively; the platform and lobby are separate from the games, which come from other
  repositories; the service's lobby brings remote players in by invite link without exposing the table to the
  internet; hosted by Skylar Technology, with every source public on GitHub. It ends with a prompt to copy for one's
  own agent: set up a table and write a game in one sentence, then fine-tune by playing. The footer links to it.
  Checks: `tests/website.test.ts` (the section; besides the GitHub repositories, the page may link to
  `https://skylar.technology`, still with no resources from elsewhere), `scripts/e2e/website.py` (a screenshot of it).

## A local table from any branch: scripts/local-table.sh (23 Oct 2026)

- **D-188 · 2026-10-23 · Klaus** — `scripts/mac-table.sh` is now `scripts/local-table.sh`, for macOS and Linux, and
  it first brings the checkout up to date: the latest `main` by default, or the branch named with `--branch`
  (`production`, `experiment/card-sling`). No containers are built: Node runs the code. *Why:* Klaus: "Can you update
  that script so that it also does a "git pull" of main per default, or that it accepts a branch, such as
  "production" or "experiment/card-sling" and launches that?" and "This is probably not mac specific. We can rename
  the script "local-table"?" *Implementation (Claude):* the script fetches the branch, switches to it and
  fast-forwards it; it stops instead when the checkout has changes of its own or the local branch has commits GitHub
  doesn't, and `--no-pull` starts the checkout as it is. It runs from a temporary copy of itself, because switching
  branches rewrites the file bash is reading. `npm ci` runs again when `package-lock.json` differs from the one the
  dependencies were installed for. On Linux the QR code's address comes from `ip route`, the table's name from the
  host name, and the board opens with `xdg-open`. An existing `~/.gametable-mac` is still used, so a Mac stays the same
  table; new installs use `~/.gametable-local`. `scripts/mac-table.sh` remains as a two-line wrapper. `--extra DIR` (repeatable) links this repository's games and
  those of another checkout into one folder (`GAMES_DIR`), to try games not released yet, e.g. `CLOUD_URL=
  scripts/local-table.sh --extra ../extra-games`; relative paths count from where the script is started. Tried in a fresh
  clone on Linux: `--branch experiment/card-sling` (installs, serves Card Sling), then the default (back on `main`, no
  reinstall), and a refusal with a local change.

## Slinging cards from the phone to the board (23 Oct 2026)

- **D-189 · 2026-10-23 · Klaus** — The platform lets a player push a card (or a die, a token) up and off the top of
  their phone and see it come onto the board at their seat while they drag; once played, it flies to where the game
  wants it, and a drawn card flies the other way. *Why:* Klaus, after trying the experiment: "The "Sling" works really
  well, looks fantastic", with: the board slower ("perhaps taking 1.5x time. This could be a setting"), starting "on
  the edge of the window, and not on the edge of the player name box … ON TOP of the name box", the phone's tilt "also
  on the board", and "this should be a Platform feature. Consider how to separate platform (i.e. APIs that games can
  use) from games (e.g. the card graphics)"; showing the back "as long as the move is not final" as a toggle; a
  direction of the sling (middle, left or right); other uses such as dice. *Implementation (Claude):*
  - **Live gestures.** `ctx.gesture(data)` on the phone goes over its socket with no answer; the host passes it to
    every board, local and remote, as `{ seat, data }`, and the board calls the game's `gesture(seat, data)` hook.
    Not an intent: no rules, no log, no replay, no other phones. Dropped outside a running game, for players without
    a seat, over 512 bytes or more than one per 8 ms. Remote players' sockets arrive over WebRTC on the same handler.
  - **`/shared/sling.js`.** `slingDeck` on the phone: drag, tilt, threshold (half out) or flick, direction,
    `canSling` (bounce back), `onSling` (the game's intent), `receive` (a drawn card comes in at the top). `slingBoard`
    on the board: a slot at each seat's edge of the window, above the plates, easing toward the latest gesture with
    the phone's tilt; `fly` from where the drag left the card to the game's target; `toSeat` for draws; `flight` for
    anything else. Timings are 1.5 times the experiment's, and `speed()` scales them for a board setting.
  - **The split.** The platform owns gestures, geometry, timing and animation; the game owns the markup
    (`render(item, { back })`), where things land, what a move means and whether a sling is allowed. The board sees
    only the back while dragging unless the game passes `reveal: "drag"`; the face appears when the flight starts.
  - `games/card-sling` (a test game, shown with `SHOW_TEST_GAMES=1`) is the smallest user;
    `scripts/e2e/card_sling.py` checks the back while dragging, the tilt on the board, a fling, a draw and an AI card.

## The board on another screen (23 Oct 2026)

- **D-190 · 2026-10-23 · Klaus** — The board can show on another screen on the same network (an iPad, a TV, a second
  computer) while the table runs on its computer: the board's settings › *Board on another screen…* show a QR code and
  link that move it there. *Why:* Klaus: "I have an iPad and want to use that as a Game Board monitor … the game board
  engine needs to run on the mac … I am OK with it for LAN only", "build the setting for the external monitor or
  iPad. Once we move the board to another browser, we will show the "other board connected" in the mac?", and "add
  documentation about this behavior as a platform feature … so that humans and LLMs can find it". *Implementation
  (Claude):* an exception to D-034 that keeps its point (devices on the network don't get the table's controls on
  their own): `/board/screen?key=<table key>` from a private address (10/8, 172.16/12, 192.168/16, link-local, IPv6
  ULA) sets an HttpOnly, SameSite=Strict cookie derived from the key and redirects to the board, which takes the board
  over at once (`#screen`); later loads of `/board/` from that browser are allowed by the cookie. Never through a
  remote player's channel, never from a public address, never with a wrong key. The window it replaces (D-132) is
  told where it went: "The board moved to another screen … at 192.168.1.34" with *Show the board here*; taken back,
  the screen says "The board moved back to the table's computer". The dialog warns that the link runs the table.
  Changing the table key (`TABLE_KEY`, or the key file of `scripts/local-table.sh`) forgets every screen. No extra
  port: the table already listens on the network for phones. Documented in the README, `llms.txt`, the developer guide
  (section 14), `AGENTS.md` and the Docker runbook. Check: `scripts/e2e/board_screen.py` (an iPad through a relay from
  127.0.0.2, so the table sees another device: no board without the link or with a wrong key, the link and QR code
  in the settings, the takeover, remembered after a reload, the table's notice and taking it back).

## A phone's short messages float over the top (23 Oct 2026)

- **D-191 · 2026-10-23 · Klaus** — A short message on a phone (a refused move, `ctx.toast`) floats over the top of the
  screen for its three seconds instead of being inserted above the tabs. *Why:* Klaus, playing Last Card: "The warning
  on the deck "not a valid card" or similar moves the game status box. Make this warning on top of the status, it
  disappears after a few seconds anyway." *Implementation (Claude):* one `.deck-toast` element fixed at the top (below the safe area), not the shared theme's `.toast`, which is the
  board's and sits at the bottom; fading in and out, `role="status"`; it covers the tabs for a moment and moves nothing. Pause messages
  ("Waiting for …") stay in the page as before: they last as long as the pause. Every game gets this.

## A phone keeps its seat for five minutes (23 Oct 2026)

- **D-192 · 2026-10-23 · Klaus** — A phone that lost its connection keeps its seat in the lobby for five minutes,
  not one, before its player is removed. *Why:* Klaus: "How fast is a "session" for a deck expiring? I think it should
  take longer, like 5 minutes. It should be a default in the code somewhere so that it is easy to change. We do not
  need a user overwrite at this time." *Implementation (Claude):* `DECK_GRACE_MS` in `apps/table-host/src/host.ts`,
  the default for `graceMs`; `GRACE_MS` still overrides it for tests and the e2e checks (which use 1.5 s). No setting
  on the board. Unchanged: during a running game a seat is held with no time limit (D-144, D-159), and the board shows
  the player as away and offers to exchange them.

## The sling's release line (23 Oct 2026)

- **D-193 · 2026-10-23 · Klaus** — A game can give the sling a release line (`line()`): let go of a card with its
  middle above it and it is played, flying to the board toward the middle; below it, it slides back; pushed on to the
  top edge, left, middle or right count as before. *Why:* Klaus, playing Last Card: "I would like to see the notice
  "push a card off the top…" closer to the status box on the deck. If the card is on the status box (ie above the
  "push a card…" text), and let go, it should move to the board to the middle direction. If it is not let go, the
  player can move it back or go to the top for left, middle, right." *Implementation (Claude):* `slingDeck` takes
  `line()` (a clientY); while the card's middle is above it, the card and the area have the class `sling-armed` (for
  the game to show it); letting go there glides it straight up and off (220 ms, its last poses reaching the board),
  then `onSling(id, { direction: "middle" })`. Without `line` nothing changes. Documented in the developer guide
  (section 10).

## Slung and drawn cards without a jump at the seat (23 Oct 2026)

- **D-194 · 2026-10-23 · Klaus** — A card thrown to a player's seat (a draw) lands and slips off the board's edge in
  one movement, and a card being slung shows exactly where its flight then starts. *Why:* Klaus: "The board
  animation for the draw is also a bit imprecise. The card travels from the deck to the player, pauses for a split
  second, then jumps to the left by about 1/2 card to disappear. It should not jump." *Implementation (Claude):* the
  slot at a seat's edge placed the card half its width left of the point `pose()` (and so every flight) uses; it is
  centred now. And a thrown card slipped off the edge at the speed that follows a finger (half the way per frame),
  dropping half a card in the first frame; it eases off gently now (`ease`, about a third of a second at normal
  speed). Checks in `scripts/e2e/card_sling.py`: the card at the seat is where the phone says (within 12 px), and a
  drawn card's first frame in the slot is where its flight ended (same x, within 30 px down).
## Sound after the first tap (23 Oct 2026)

- **D-195 · 2026-10-23 · Klaus** — A board in a browser that holds sound back until the page is touched plays sound
  after the first tap, and says so until then. *Why:* Klaus: "Backgammon sounds: I could not hear them on the main
  board on a different URL, not localhost." Browsers allow sound only after the user has touched the page; the
  table's kiosk browser allows it from the start, so this showed only elsewhere (an iPad, another computer, the
  table's network address, D-190). *Implementation (Claude):* the board woke the audio on `pointerdown` only (D-092),
  and a finger's pointerdown is no permission for sound (Chrome and Safari take its pointerup, `touchend`, a click or
  a key), so on a touchscreen the sound stayed off for good, and nothing said why. It now wakes on all of these. A
  board with sound on whose audio is not running 1.5 s after loading (a browser that allows sound runs by then) shows
  a small *Tap to turn the sound on* at the top; any tap on the board turns the sound on and the note goes. Not with
  sound switched off in the settings. Klaus then found Coin Flip silent too: "It looks like the browser lost the audio
  access." A browser can also take the sound away later (Safari's "interrupted": a locked screen, the tab in the
  background), and the board kit resumed only a "suspended" audio; it now resumes any that is not running (and makes a
  new one if it was closed), and the note comes back whenever the sound stops. Check: `scripts/e2e/sound_hint.py` gives the page the strict rule (headless
  Chromium plays sound whatever its autoplay flag): the note shows and goes with the sound setting, a finger's
  pointerdown alone does not turn the sound on, a tap does and the note goes; sound taken away again brings the note
  back and a tap the sound; and a browser that allows sound never
  shows it. With the old wake-up on pointerdown, the check fails.
## Last Card and the sling on the public website (23 Oct 2026)

- **D-196 · 2026-10-23 · Klaus** — The public website shows Last Card and the sling. Klaus: "update the landing page
  with the new game. Come up with an idea to showcase the sling feature, at minimum mention it as part of the platform
  features that games can use." *Implementation (Claude):* Last Card joins the games (nine in all, five from
  extra-games) with its board and phone, and four of its awards get a tab. *The platform does* lists the sling. A new
  block after the Mexican Train demo, *Platform feature: the sling*: a schematic in the style of the page's first
  animation (Klaus then: "we could make a schematic demo that shows how a card moves from the deck to the board,
  perhaps similar to the first animation on the landing page"), an SVG of a phone in front of the tilted board: a card
  is pushed off the top of the phone, its back peeks in at Klaus's seat while the finger is down, then it turns face
  up and flies onto the pile; three numbered steps light up with it (one 6 s CSS loop, still with reduced motion).
  Beside it: live gestures, push, flick or let go, the rules still decide, and the few lines a game writes
  (`slingDeck`, `slingBoard`, the `gesture` hook). Below, the real thing: one moment of Last Card on Klaus's phone (a
  card half off the top) and on the board (its back over Klaus's seat plate). And *Play at home* says an iPad makes a
  small game board, good enough to try or test a game (*Board on another screen…*, D-190); Klaus: "We can mention that
  an iPad can be used as a small game board, at least for testing." The marquee lists Mexican Train and Last Card.
  `scripts/site-screenshots.py` plays Last Card from Klaus's phone (tap to play), waits for a turn with a card that
  fits, holds one at the top edge and takes both screens (the board cropped around the seat). Check:
  `scripts/e2e/website.py` counts five extra games, checks that the schematic moves and has its three steps, that
  the real phone sits beside the board with both pictures loaded, and the iPad note.
## Glossary, website terms, cookbook and architecture (24 Oct 2026)

- **D-197 · 2026-10-24 · Klaus** — A glossary in the repository, and terms of service for the website. *Why:* Klaus:
  "Do we have a glossary somewhere? If not, we could do a glossary.md and link it from the README … Ideally we are
  using these terms also in the code"; "seat-plate is fine. Use the terms that you are using in the software"; "Also
  explain the seating names North, South, etc."; and "We need to add 'Terms of Service' to the landing page … at the
  bottom to the right of the version string in the same line … basically denying any warrantees or responsibility,
  pledging compliance with copyrights and trademarks - and concerns should go to klaus@skylar.technology."
  *Implementation (Claude):*
  - **`docs/glossary.md`** (repository only, not served by the website): the table, the seats and their names, people,
    joining and running a table, games, the sling, tools and the game service. Each term is the one the software
    uses, with its names in the code and the words to avoid (for example *seat plate*, not *player box*; *AI player*,
    not *bot*; *watcher*, not *spectator*). *Seats and their names* explains the edges (south at the bottom of the
    screen's picture, west on the left of a south player), the compass names for one, two or three seats on an edge,
    the layouts in seat-number order (from `seatName()`), and a diagram. *Where the words still differ* lists the
    remaining mismatches (*admin portal* for the console in a few places; *cloud service* and *game service*; *deck* in
    code, *your phone* for players). The README and `AGENTS.md` link to it.
  - **Terms of service** at `/terms` (`apps/cloud/public/terms.html`), linked as *Terms of service* right of the
    version label at the foot of the website, on its line. They cover the website, the service and the software: what
    Game Table is (entertainment, no real money), no warranty ("as is"), no liability as far as the law allows, fair
    use, what is recorded, copyrights and trademarks (a pledge to respect them; no affiliation with trademark owners;
    other repositories' games under their authors' terms) with concerns to klaus@skylar.technology, the MIT licence,
    changes and contact. The players' terms at a table (`shared/terms.md`, D-163) stay as they are and are named as
    applying too. Checks: `tests/cloud.test.ts` (the page, the link beside the version, the address, no glossary on
    the website) and `scripts/e2e/website.py` (the link on the version's line, the page opens).
- **D-198 · 2026-10-24 · Klaus** — A cookbook for people working with an AI agent, and an architecture overview, in
  the repository. *Why:* Klaus: "a 'cookbook for humans, assisted by AI' with some sections - we always assume that a
  LLM does the actual work, the cookbook would tell how to ask a LLM to do the right thing", with recipes for a local
  table with the extra games, a simple game ("the Yahzee prompt, which actually works, i tested it"), private games,
  a game service of one's own with DNS, HTTPS and real remote players (and what the console does), and a game
  checklist; "We could also provide a Architecture overview"; and "the standard github pipeline: branch conventions
  (names, protections), tests, deployment (which needs to be customized, as 3rd parties can't install in our
  cluster)". *Implementation (Claude):* `docs/cookbook.md`: habits with an agent, then six recipes, each with what
  you need, the prompt to give and how to tell it worked: 1 play fast (the runbook's Parts A and B1, or
  `local-table.sh --extra`; an iPad as the board), 2 build a game (the website's Yahtzee prompts), 3 private games (a
  private repository, at home by cloning, on a service with `GAME_REPO_TOKEN` and ticks), 4 one's own game service
  (the console's sections; Part C to try it; for real remote players a domain, DNS, HTTPS, a Google OAuth client and
  optionally TURN), 5 the game checklist (idea, what is on the phone and on the board, rules, awards, placement,
  settings and preferences, the developer settings under *Advanced*, customization, each with a prompt and the
  guide's section), 6 the GitHub pipeline (branches and their protection as GitHub has them: `production` requires
  test, codeql and e2e and an up-to-date branch, `main` is unprotected; kebab-case feature branches,
  `experiment/<name>`; squash to main, a merge commit to production; versions and decision records; extra-games tested
  against games-service `main`; the deploy workflow runs only in this project's cluster, so a fork replaces it, with a
  prompt for Docker Compose and Caddy). `docs/architecture.md`: the parts and their connections (diagram), a game's
  folder, how a game runs from an intent to the views (diagram, setup, timers, AI pacing, the end and replay), what
  the platform and the game each own, how the screens load a game's modules, and where to look in the code. The
  README and `AGENTS.md` link to both.
- **D-199 · 2026-10-24 · Klaus** — A review of the documentation, the links and the decision records. *Why:* Klaus:
  "do a complete review for documentation accuracy, ensuring that the README and other documents actually describe
  the software as it is today", "make sure that all links in the documentation and the landing page actually
  resolve", and "Review the ADRs for historical correctness, and flag any content that refers to the private
  repositories." *Implementation (Claude):* every document was checked against the code.
  - **README, `llms.txt`, the table-PC kit:** five games in extra-games; the test game Card Sling; the board served to
    another screen (D-190); the phones' `lobby.rename`, `lobby.leave` and `game.gesture`; `GET /version`; the new
    docs, the sling and the terms in the layout; *console*, not *admin portal* (also the website's link once signed
    in); `ALLOW_REMOTE_BOARD`; the browser checks list. The table PC's `env.example` no longer sets `GRACE_MS=60000`,
    so tables keep D-192's five minutes.
  - **Developer guide:** awards' `null` rules, the AI's timing, errors and worker, `whenIdle` pacing (the table's
    board only, 20 s at most), the phone's repeated events, the sling's full options, `onSeatChanged`'s argument,
    `canContinueWithout`, Leave and rejoining, `turnModel`, the test harness of a game repository, Coin Flip's real
    manifest.
  - **Runbooks:** extra-games from `production` with its five games, waiting for `/health`, what deleting `.env`
    removes, `GAME_REPOS` replacing the default, the restore marker (an empty marker after a clean restart brings back
    the same state, so going back is `previous`), and an empty start without a snapshot. `kube-setup-request.md` is
    marked as deployed and no longer says the state is in memory.
  - **Rules for players** of the built-in games: leaving a game is an exchange now (Coin Flip, Hold'em, Pachisi,
    Roulette); Hold'em's short all-in; Pachisi's result screen. Their versions are set anew.
  - **The glossary, cookbook and architecture** (D-197, D-198): their code names, a game without a person at the
    table, the pipeline per repository, the code map.
  - **Links:** every relative link and anchor resolves; every web link answers, except ones the review could not
    reach from its network (skylar.technology, img.shields.io) and `/terms`, which is new with this release.
  - **Decision records:** D-127, D-128 and D-129 were each used twice; the second ones are D-127b, D-128b and D-129b,
    and code and docs follow. Six cross-references are corrected (D-055, D-056, D-057, D-113, D-148, D-159), section
    headings match their dates, and a table at the top lists the records later ones changed.
- **D-200 · 2026-10-24 · Klaus** — Private repositories in this public repository: their names may stay, details
  about them go. *Why:* Klaus: "Using the names loopy and star forge is fine, as long as there are no game details or
  screenshots. About Kube-setup, I follow you recommended path." *Implementation (Claude):*
  - **The cluster repository:** `docs/kube-setup-request.md` (the deployment request, with cluster internals) is
    removed from this repository; it was posted to the cluster's own channel for the cluster repository to keep.
    Comments, the README and the state runbooks say *the cluster repository* instead of naming it. The deploy
    workflow still clones it by name, which it needs to deploy. Earlier records keep their wording as history.
  - **Loopy and Starforge:** named where it helps, without their game details: decision records that described
    their rules, awards, AI levels, code or origin now say only what the platform decision needed. The test fixtures
    and `deploy/game-repos.json` use the names only. The website has no screenshot of either.
- **D-201 · 2026-10-24 · Klaus** — The phone gives a game each message's events once, as the board does. *Why:* the
  review (D-199) found that the phone called the game's `update` again with the last events whenever the lobby
  changed or the page redrew, so a game could animate the same move twice; Klaus: "fix the phone repeating events
  like the board does". *Implementation (Claude):* `deck.js` marks a game message's events delivered once the game has
  them; later redraws pass `[]`. The developer guide says so. Check: `scripts/e2e/card_sling.py` wraps the phone's
  game module, counts the events each `update` gets, and toggles the sound twice after a draw: those redraws get none
  (with the old code they got the draw's event again).
- **D-202 · 2026-10-24 · Klaus** — Security hardening from a whole-repository review. *Why:* Klaus asked for a
  simplify pass over both repositories and to "take special care about security concerns"; the reviewers found these.
  *Implementation (Claude):*
  - **A phone could inject script into the table's board.** A sling gesture's `item` went to every board as the phone
    sent it, and the card kits (Card Sling here, Last Card in extra-games, E-029) put its values into SVG unescaped;
    the board page holds the table key. The host now passes only the sling's fields, each of its kind (`cleanGesture`),
    and both card kits draw only known colours and values.
  - **Board access in one place:** `boardAllowed` refuses requests over remote play itself, instead of every route
    remembering to; the routes' own checks go. Served files must be inside their folder (`root` plus a separator),
    not merely start like it.
  - **Connections and moves:** a socket that has not said hello is closed after 10 s, and at most 16 may wait; each
    connection may send 40 intents at once, then 20 a second ("Too many moves at once"), never logged. Remote play's
    virtual sockets get the same 64 KiB message limit as real ones.
  - **The service:** `same()` compares secrets as bytes and can no longer throw (a non-ASCII header of the right length
    made it fail, which told the admin token's length); an uploaded log's `run.json` is read with a 1 MB limit while it
    inflates, so a zip bomb is never held in memory; a table may hold 50 open invites; the per-address rate-limit maps
    drop expired entries once they grow large.
  - **Not changed here, for a decision:** remote play runs the table's board and game code on the service's own origin,
    beside the console (a separate host for the console, or for play, would isolate them); remote access is split over
    several lists with reads allowed by default (one route table with access per route would be one gate); the lobby
    state is filtered for remote clients by removing fields, not by listing what they may see; ticking an extra-game
    repository trusts its code fully on that table.
  - Checks: `tests/security.test.ts` (the compare, a zip bomb, the gesture fields); the browser checks for the sling,
    remote play, watchers, the board on another screen and a full table pass.
- **D-203 · 2026-10-24 · Claude** — Clean-ups from the same review, no change in behaviour: `GameRuntime.aiTakeover`
  (unused since D-159) and the AI worker's `busy` go; one `isInput` for replay and the move list; `close()` uses
  `unselect()`; one session-token helper and one join-token loop; *Ready* tapped twice no longer broadcasts the lobby;
  the sling's gesture payload is built in one place and its listeners come off with one `AbortController`;
  `playerColor` no longer reads `seatColors` (always empty since D-159); stale "EXPERIMENT" comments on the sling are
  gone; the website's lobby demo pauses its progress bar off screen, with one step length.
- **D-204 · 2026-10-24 · Klaus** — The console gets a host of its own, games-console.skylar.technology (`CONSOLE_URL`).
  With it set, the console, `/admin/api`, Google sign-in and the session cookie (`__Host-`, host-only) live only on
  that host; there `/` is a page with a Sign in link (where logout lands) and everything else answers 404. On the
  public host `/admin` and `/auth/*` redirect to the console's host and remove a session cookie left from before, a
  session is never accepted, and the website's *Admin* link points to the console's host. A cookie-authenticated
  change must come from the console's origin. `ADMIN_TOKEN` works on both hosts. `GOOGLE_REDIRECT_URI` must be the
  console's callback; `scripts/sync-secrets.sh` puts `CONSOLE_URL` into the `games-oauth` Secret, and the deploy's
  smoke test follows the redirect and checks the console's host the same way. Unset, nothing changes. The cookie
  stays `SameSite=Lax`: both hosts are the same site, so `Strict` would not separate them, and it would drop the
  cookie on the redirect back from Google. *Why:* an invite page runs the board and phone pages that the inviting
  table sends, game code from its extra-game repositories included, on the public host; with the console on the same
  origin that code could call the console's API with a signed-in admin's cookie. A separate host puts the session out
  of its reach; moving remote play instead would break every invite link, and hardening within one origin leaves
  ways around it.
- **D-205 · 2026-10-24 · Klaus** — Production runs with the console on games-console.skylar.technology (D-204): its
  DNS record, the Ingress host with its own certificate (kube-setup), the redirect URI in the Google client, and
  `CONSOLE_URL` in the `games-oauth` Secret. `scripts/sync-secrets.sh` now requires `CONSOLE_URL` and the console's
  callback as `GOOGLE_REDIRECT_URI`, and the documentation names the console's address where people approve a table.
  A local service still has its console at `/admin`, without `CONSOLE_URL`. *Why:* the switch is done; a `.env`
  without it would quietly put the console back on the public host.
- **D-206 · 2026-10-24 · Claude** — The cloud image creates `/data` owned by uid 1000, like the table host's image:
  a new Docker volume there was root's, and the service, which runs as uid 1000, stopped at start with `EACCES` on
  `/data/snapshots` (`deploy/docker-compose.yml`, and runbook Part C). The cluster's PVC hid it. The development
  compose file offers only the public extra games (`GAME_REPOS_FILE: none`, `GAME_REPOS`), like `deploy/local`, since
  a local service can't read the private repositories in `deploy/game-repos.json`. `scripts/local-table.sh` names the
  console's address for the live service and says nothing about pairing without one. *Why:* found by following the
  getting-started steps on a fresh machine.
- **D-207 · 2026-10-24 · Klaus** — `scripts/mac-table.sh`, the old name of `scripts/local-table.sh` (D-188), is gone.
  `local-table.sh` still reads `~/.gametable-mac`, so a table first set up under the old name keeps its identity and
  API key. *Why:* the alias only ran the other script; one name is clearer.
- **D-208 · 2026-10-24 · Klaus** — A Windows PC with Docker Desktop runs a table without WSL or Git Bash:
  - **`deploy/local/setup.ps1`** is the PowerShell twin of `setup.sh`. It writes the same `.env`: the address of the
    up adapter with a default gateway, Wi-Fi first, no virtual adapters (WSL, Hyper-V switches, Docker, VPN), else the
    source address of the route to the internet; a random
    table key; and `-Cloud`, `-LanIp`. The file is UTF-8 without a byte order mark, with LF line ends, and readable
    only by the user.
  - **`-Start`** also checks that Docker is running, runs `docker compose up -d --build`, waits for `/health` and
    opens the board.
  - **The scripts** are ASCII only, since Windows PowerShell 5.1 reads a file without a byte order mark in the
    system's code page.
  - **Windows CI:** a `windows` job in the PR checks runs `scripts/windows-check.ps1` on GitHub's Windows runner. It
    runs `setup.ps1` in Windows PowerShell 5.1 and PowerShell 7 (address, key, no byte order mark, LF, kept on a
    second run, `-Cloud -LanIp`, a wrong address refused), and has Docker Compose read the `.env` where the runner
    has Compose. It also starts the Table Host natively on Node and checks `/health`, the board, the shared files,
    the games, a simulation that replays exactly, and that backslashes in a request reach no file outside the served
    folders.
  - **Limit:** that runner has no Linux containers, so the images are built and run by the Linux jobs. The runbook
    has a section *On a Windows PC*; its other commands run in Git Bash.

  *Why:* Klaus asked for a Windows 11 PC, with Docker Desktop as the focus.
- **D-209 · 2026-10-24 · Klaus** — Relays for remote players from Cloudflare's TURN service:
  - **What happens:** with a Cloudflare TURN key (`CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN`, created in the Cloudflare
    dashboard), the service asks `rtc.live.cloudflare.com` for credentials that expire after a day. It keeps them,
    renews them when less than half their life is left, and asks once for connections that arrive together. Each
    connection's hello and offer carry them to the remote browser and to the table.
  - **What it leaves out:** URLs on port 53, which browsers refuse, so each one only adds a timeout. The key itself
    never leaves the service.
  - **When Cloudflare fails:** the current credentials are kept while they're valid; after that, the old STUN list
    is used (`ICE_SERVERS`, or Google's STUN), with a minute between attempts.
  - **Configuration:** `scripts/sync-secrets.sh` carries the key into `games-oauth`.
  - *Why:* an iPad on an iPhone hotspot could not connect to the table, while a remote player on another home ISP
    earlier the same day could, with the same connection code. The phone carrier's NAT blocks a direct WebRTC
    connection, and the service handed out only STUN. Cloudflare instead of coturn on the cluster: no ports to open
    at home and no new exposure there, credentials made by Cloudflare per request, a free allowance. WebRTC uses a
    relay only when the direct way fails.
- **D-210 · 2026-10-25 · Claude** — The deck's background gradient is painted once, then the felt colour it ends in.
  Repeated, it showed a seam, bright against dark, where a deck was taller than its window, e.g. the deck beside a
  remote player's board. *Why:* Klaus's screenshot of a remote deck in Backgammon.
- **D-211 · 2026-10-25 · Klaus** — Relays are documented as an option, and a key problem shows at start:
  - **Documentation:** `docs/runbooks/remote-play-relays.md` says when a relay is needed (a phone's hotspot or
    cellular data, some strict networks; not a table on one network, rarely home internet). It covers how
    Cloudflare's works, setting it up (including this cluster's `KUBECONFIG` and restart), checking it from the log
    and with a phone on cellular data, rotating or removing the key, another TURN server through `ICE_SERVERS`, and
    troubleshooting. The README, the cookbook, the glossary (*Relay*) and `llms.txt` link it, so agents find it.
  - **At start:** the service asks Cloudflare once, logging `Cloudflare TURN: relay credentials ready` or the
    failure, so a wrong or revoked key shows before the first remote player.
  - **Graceful degradation, unchanged:** without the key, or when Cloudflare fails, STUN only, as before D-209;
    remote play works wherever a direct connection does.

  *Why:* the hotspot test worked with the relay. Developers and other services without a Cloudflare account must
  not depend on it.
- **D-212 · 2026-10-25 · Claude** — Favicons for every browser:
  - **Files:** the board, the deck and the website's pages link, besides the SVG favicon, a 32 px PNG and a 180 px
    Apple touch icon, all rendered from the same SVGs.
  - **Routes:** the Table Host and the service answer `/favicon.ico` (16 and 32 px inside) and
    `/apple-touch-icon.png` at their root, where browsers ask without a link.
  - *Why:* Safari, on a Mac and an iPad, shows no SVG favicon, so a table at `localhost:8080` and the website had
    a blank icon there.
- **D-213 · 2026-10-25 · Claude** — Tests that play many moves from one deck play within the host's intent limit (D-202),
  and a test does not take the log's last entry for one it is waiting for.
  - **The flake:** the Pachisi test that plays a whole game through two decks sent intents in a tight loop of 400
    rounds. A deck sending faster than 20 a second got "Too many moves at once", and each refused intent still used a
    round; some games ran out of rounds unfinished, and waiting for the finished lobby state timed out ("timed out
    waiting for message", `tests/helpers.ts`). It failed on 2026-10-24 and 2026-10-25, and about one run in ten alone.
  - **The fix:** `Deck.intent()` sends a game intent and, when the limit refuses it, waits for the next token
    (`INTENT_RATE`, now exported) and sends it again. The Pachisi test counts only accepted moves and fails at once on
    any other refusal. Under CPU load the AI-options test in the lobby tests found an AI's move after the
    `aiOptions` note; it now looks for the last such note.
  - *Why:* the limit is the platform's and stays as it is; a test that plays faster than a person waits for it,
    rather than a longer timeout or more rounds.
- **D-214 · 2026-10-25 · Klaus** — The console shows who plays from elsewhere right now:
  - **What the table sends:** each table's heartbeat (every 15 s) carries counts: its remote players, how many of
    them are connected (a dropped one keeps the seat, away), and its watchers. No names.
  - **What the service does with them:** keeps them in memory, not in the database, and shows them only while the
    table is online. On the table's row: "2 remote players, 1 away · 1 watching". On the Overview: tiles for remote
    players and watchers connected now, over all online tables.
  - **Delay:** a drop shows within one heartbeat.
  - *Why:* the service saw only the handshake of a remote connection, not who stayed. Counts answer "how many play
    from elsewhere now" without storing who.
- **D-215 · 2026-10-27 · Klaus** — The board's settings window during a game:
  - **Locked values look locked:** the game's own settings, fixed once a game runs (D-090), are dimmed and marked
    "🔒 locked during the game".
  - **A game's switches show their change at once:** the window redraws on game updates as well as on lobby
    changes. Backgammon's *Undo (both players)* changed the game, but the open window kept showing the old choice
    until it was closed and opened again, because a game's change arrives as a game update, not a lobby state.
  - *Why:* Klaus switched Undo during a match, saw nothing change, and took the locked start value above it for the
    switch. Extra-games' Backgammon browser check now checks the switch shows *Off* right after the tap; it fails
    without this change.
- **D-216 · 2026-10-27 · Klaus** — Players go through the awards on the way to the results:
  - **The end screen:** a game that ended by itself shows one button, *Awards and Results ›*, where it showed
    *Show result* and *Statistics* side by side (D-140, D-149). It opens the statistics window, now titled
    "Awards and Results". Its *Done*, a tap beside it or Escape lead to the results in the lobby, as *Show result*
    did.
  - **Games without awards or a table** keep *Show result ›*, since there is nothing to show first.
  - **Elsewhere:** the button on the results page and in the Game Viewer is also *Awards and Results*; there,
    *Done* only closes the window.
  - Each board moves on by itself, as before (D-091).
  - *Why:* the awards were easy to skip; this way every table sees them.
- **D-217 · 2026-10-27 · Klaus** — *Awards and Results* sits in the game's corner of the board, where *Show result*
  sits, not 214 px in from it. It stood beside *Show result* when both were shown (D-149); since D-216 it is the only
  button there, and the gap looked like a misplaced button. Both buttons share one rule for the corner.
- **D-218 · 2026-10-27 · Klaus** — Play from the board (D-175): the deck beside the board no longer greets with
  "session expired; scan the QR code to join again". A session it saved in an earlier run (the table restarted, or the
  setting was off in between) is dropped quietly and the name form shows: that deck takes its seat with the table
  key, so there is no QR code to scan. A phone keeps the message.
- **D-219 · 2026-10-27 · Klaus** — The *Game Table service* group with the table's access code (D-113) moves from
  the board's settings to the Advanced window (the tools button), after *Developer*. A code is set up once, and the
  settings keep what is changed while playing. The waiting notice says "or enter an access code in Advanced".
- **D-220 · 2026-10-27 · Klaus** — When the table's access code has less than 3 hours of validity left, the lobby
  says so on the line of the table's name, on the right, in red: "Access code expires in 90 minutes". It counts down
  in minutes by the board's one 30-second tick (the same that counts the code down in Advanced). Past its end it says
  "Access code expired": the table keeps working until an admin disconnects it (D-113). The table's own board only;
  a remote player can do nothing about it.
- **D-221 · 2026-10-27 · Klaus** — A watcher's own board, which has no settings, gets two of them in the eye's window:
  *Your name* with *Change name* (the board's name pad; made unique as when they came in, also during a game, since a
  watcher is not a player) and *Fullscreen*. That window tells them how they could play — the table's board can let
  them take a free seat before a game or exchange a player for them during one — instead of pointing to Settings,
  which they don't have; the invite page's note points to the eye. `POST /api/v1/watching/name {name}` is for a
  watcher's own board only; their state carries `remote.watcherId`, so their board finds itself in `watchers`.
- **D-222 · 2026-10-27 · Klaus** — A player whose seat the board handed to an AI player (D-159, "Ann (AI)") gets it
  back by joining again with their name: during the game as an exchange does (the AI goes, the game goes on with them),
  after it straight away, with their colour. Before, D-172 gave the seat back only while it waited, and once an AI had
  it, joining as Ann found no seat or another one, under a name typed again. The AI player remembers whose seat it
  took (`standsInFor`). Beside the board (D-175), *Take your seat back* joins under the deck's last name without the
  name form; a phone is told to join with the same name. Someone with another name doesn't get the seat.
- **D-223 · 2026-10-27 · Klaus** — Exchanging the last player at the table (`developer.protectedPlayer`) for an AI
  player, a remote player or a watcher asks first, and says that without a player at the table the next game needs
  the developer setting *Games without a player at the table* (D-118): on the table's board the confirmed exchange
  switches it on (`allowNoLocalPlayer: true` with `POST /exchange`), so nobody has to find it under Advanced. A remote
  board can't change the developer setting, so its question says the table's board has to. The lobby's reason a game
  can't start names the setting too. *Why:* after the last player left, two ready AI players could not start, and it
  was not clear why.
- **D-224 · 2026-10-27 · Klaus** — A game's manifest may give its AI players a notice, `ai.notice` (plain text, up to
  600 characters, `https://` links become links), which the board shows under the AI player's options, where they
  are configured in the lobby and where an AI player's options are changed during a game. *Why:* Backgammon's
  strongest AI players use wildbg's networks (extra-games E-039), and their credit and licence belong where the
  strength is chosen. Older tables ignore the field.

- **D-225 · 2026-10-28 · Klaus** — Every label in the console explains itself on hover. A repository added in the
  console is marked *console*, not *until restart*: since D-114 it is kept across restarts, until removed.
  *Why:* the *until restart* label (from D-098) was wrong after D-114, and the status labels (table, access code,
  how a game ended, *sim*) had no explanation.
  *Implementation (Claude):* `admin.html` keeps the meanings in `TIPS` and adds them as `title` with `pillTip`;
  `scripts/e2e/extra.py` checks the new label and that no label in the console is without a tooltip.
- **D-226 · 2026-10-28 · Klaus** — An AI player's play style may be picked at random when it is added, and the
  board's settings window shows how each AI player plays, beside its name, with a tap to change it, also during a
  game. *Why:* a game with several AI characters: a table should meet a mix of them without anyone choosing, see which
  one is which, and change one during the game without going through the exchange window.
  *Implementation (Claude):* an AI option in the manifest may say `"random": true` (protocol `aiOptionSchema`); the
  table gives a new AI player a random one of its `values` when it is added with the game chosen, when the game is
  chosen, and on an exchange to an AI player (`pickRandomAiOptions`), and keeps it on the player, so the lobby, the
  settings and the log show it and choosing the game again doesn't change it. Simulations use the default unless the
  request gives options, so runs stay comparable. In the settings window's players, an AI player's row shows its
  option values as a button (`trader`; label and value on hover, cut short with an ellipsis when long): during a game it opens *How this AI player plays from its next move on*
  (the exchange window's form, now `editAiOptions`), before one the AI player's window. A remote board without board
  control shows the text only.
- **D-227 · 2026-10-28 · Klaus** — A game played from all four edges keeps the lobby's corner arrows during the game,
  and they face it toward any edge; it has no turn button, and its *Lobby* button moves beside its corner to make
  room. *Why:* in a game with players on every edge (four players around the table) each of them should be able to turn the
  board to them in one tap, and the north/south turn button doesn't help the players on the sides. Games with a front
  (Chess, Backgammon) keep north/south. *Implementation (Claude):* manifest `facing`: `north-south` (default) or
  `any`. For `any` the table reports its facing, any of the four, as `gameFacing` (so `info.frontEdge` and the phones'
  `boardEdge` follow); the board shows `#corners` during the game, hides the turn button, places Advanced as in the
  lobby, and gives the Lobby, Show result and Awards buttons the class `beside` (102 px from the corner, along the
  edge). The Duel test game uses it; `scripts/e2e/facing.py` checks the arrows, the missing turn button, that no
  platform button covers another, and that the east arrow turns the game.
- **D-228 · 2026-10-28 · Klaus** — In the lobby every game tile is as tall as the tallest of all the games, on any
  page, so paging through the games doesn't move the pager and the buttons below it.
  *Why:* the tiles took the height of their own text (a description of up to three lines, a hint that may wrap), so a
  page of short descriptions was lower and the pager jumped up or down while paging.
  *Implementation (Claude):* after the lobby is drawn, `sizeTiles` lays out all games' tiles once, unseen, at the
  grid's width, and sets the tallest as `--tile-min` (the tiles' `min-height`, at least 120 px as before). It measures
  again only when the tiles' text or the width changes (games added or removed, a game's hint as players come and go,
  a narrower remote board), not on every redraw. `scripts/e2e/play.py pages` pages through all games, before and after
  a player sits down: one tile height, the pager in one place.
- **D-229 · 2026-10-28 · Klaus** — A window that scrolls keeps its scrollbar inside its rounded corners. *Implementation
  (Claude):* Awards and Results keeps its head (title, Turn to, Done) fixed and scrolls the rest in an inner box, set
  in from the right and bottom edges; every overlay panel is clipped to its rounded shape and has the thin brass
  scrollbar.
- **D-230 · 2026-10-28 · Klaus** — In the lobby a selected player is deselected by a tap anywhere but a seat, its
  Configure and Remove buttons, or a window; and leaving an AI player's Configure window, any way, deselects it too.
  A tap on another seat still moves the selected player there (D-086).
- **D-231 · 2026-10-29 · Klaus** — Games should offer 12 or more awards. The developer guide (section 8 and the
  checklist) and the cookbook recommend it; the platform sets no limit and shows every award a game hands out.
  *Why:* an award shows only when someone stands out, so a game with few has a thin end screen; today the games offer
  between 0 and 15 (Roulette 15, Last Card 10, Chess and Loopy 8, Hold'em 7, Backgammon 6, Mexican Train and
  Starforge 5, Coin Flip 4, Pachisi and Liar's Dice none). A display cap of 12 was considered and not taken. Which
  games get more awards is decided per game later.
- **D-232 · 2026-10-29 · Klaus** — In the console, a repository's *Refresh* is disabled ("Refreshing…") from the click
  until the answer comes, so a double click starts one fetch. After 30 s without an answer (GitHub unreachable, for
  instance) the console stops waiting, says "Repository discovery for … didn't finish in 30 s (GitHub may be
  unreachable); try again", and *Refresh* works again; an error from the service shows the same way at once, and the
  next successful refresh replaces the message. *Add* waits at most 30 s the same way.
  *Implementation (Claude):* `admin.html` keeps the repositories being fetched in `repoBusy`, so the console's
  10-second redraw keeps their button disabled, and its `api()` takes a time-out (`AbortSignal.timeout`). The service
  already shares one fetch per repository and gives up on GitHub after 60 s. `scripts/e2e/extra.py` lets its fake
  GitHub hang: a double click makes one request, the button stays disabled through a redraw, the message comes after
  30 s with *Refresh* usable, and the next refresh succeeds.
- **D-233 · 2026-10-29 · Klaus** — Awards and Results opened from a game's last screen has **Back to game** beside
  *Done*: it closes the window and shows the game's last screen again, with *Awards and Results* still in its corner;
  *Done* still leads to the results in the lobby (D-216). Opened elsewhere (the results page, the Game Viewer), the
  window has only *Done*, as before.
- **D-234 · 2026-10-29 · Klaus** — In the lobby, an AI player's seat plate shows how it plays after *Ready*, on the same
  line: the values of the chosen game's AI options, such as a play style or a strength ("Ready · trader", Chess's
  "Ready · own engine · 1200"). *Why:* the table should see which AI player is which character or strength before the
  game starts, without opening the settings. *Implementation (Claude):* the same text as the settings window's
  players (D-226), from one helper (`aiPlays` in `board.js`), with each option's label and value on hover; a long
  value is cut short with an ellipsis inside the plate. A game without AI options shows *Ready* only.
  `scripts/e2e/ai_style.py` checks the plates.
- **D-235 · 2026-10-29 · Klaus** — **Badges** are a general idea for games: a small tab on a seat plate naming
  something lasting about that player, *Winner* first. For now it is a convention in the developer guide (*Badges on
  seat plates*: where, how it looks, from the view, keeping clear of it), with no common code until a second game
  uses one; then the platform draws them (an option of `seatPlates()`). The cookbook has the request to give a game
  one. *Why:* one game has a Winner badge; others should look and behave the same, without platform code built for a
  single user. *Implementation (Claude):* the guide's rules follow that first badge (a gold tab, 18 px above the
  plate's top edge, 22 px from its right end) and what it taught: boxes near the plates must leave room for a badge.
- **D-236 · 2026-10-30 · Klaus** — A table rule *A player away this long is replaced by an AI player*: off (the
  default), 3 or 5 minutes. With it on, a player of the running game, at the table or remote, whose phone or browser
  has been away that long (or who left the game) gets an AI player in their seat, as *Exchange › AI player* would.
  It amends D-159 for tables that choose it; off, a seat waits as D-159 says and replacing someone stays the table's
  choice. *Why:* a table that plays on without someone who went home should not have to stop and exchange them by
  hand. *Implementation (Claude):* table rules are set in the board's settings outside a game, like a game's
  settings, and kept in memory until a restart (`POST /rules {awayToAi: 0 | 3 | 5}`, state `rules`; remote boards
  with board control may change them too). A timer starts when the player goes away during a game and ends when
  they are back; when it fires and they are still away in the running game, the table calls the same exchange as the
  board ("Ann (AI)", standing in for Ann, so a person at the table who scans the code with that name takes the seat
  back, D-222). An exchange the board has open for that seat wins (the seat stays as it is). `AWAY_TO_AI_MINUTE_MS`
  shortens a minute for the tests.
- **D-237 · 2026-10-30 · Klaus** — A table rule *AI players get different play styles*, on by default: an AI option
  the game marks `random` (D-226) gets a value no other AI player at the table has, while any are left; when every
  value is taken, any of them. Values chosen by hand stay as chosen. *Why:* a table should meet a mix of characters,
  not the same one twice. *Implementation (Claude):* `pickRandomAiOptions` leaves out the other seated AI players'
  values (`POST /rules {distinctAiStyles}`, state `rules`), for a new AI player, for the game being chosen and for an
  exchange to an AI player.
- **D-238 · 2026-10-30 · Klaus** — A game's description may name its settings: `{key}` shows that setting's value, so
  a description that says "be the first to {target} points" says 8 when 8 is chosen. *Why:* a description with a fixed
  number contradicted the setting right beside it. *Implementation (Claude):* the board fills it in where it shows the
  description: the game's tile (the setting's default) and the window that chooses the game, which follows the fields
  as they change; a key that isn't one of the game's settings stays as written, and an on/off setting shows "on" or
  "off". Tables on an older release show the braces as written.

- **D-239 · 2026-10-30 · Klaus** — In Awards and Results, the award holders' names are in their players' colours, as
  the table has them now: a colour changed while the window is open changes the names too. *Implementation (Claude):*
  `openStatistics` takes `colorOf(seat)`; the board gives the current players' colours and recolours an open window on
  every state. The Game Viewer gives none (a past game keeps no colours), so its names stay brass.

- **D-240 · 2026-10-30 · Klaus** — Played from the board (D-175), the lobby's side panel is titled *Single local
  player* and says how to get the QR code back: "The deck beside the board is the one player at the table. Enable
  multiple local players and the local QR code in the Developer settings." It has no *Invite remote player…* of its
  own: the lobby's button row has one.

- **D-241 · 2026-10-30 · Klaus** — A board never shows a join code the table may no longer take. Every start of the
  Table Host makes a new code (D-066; codes have no time limit), so a board left open while the table stops or restarts
  (`scripts/local-table.sh` updates before it starts) hides its QR code, code and link and says it is connecting; the
  new code shows as soon as the table answers. A phone that scans an old code is told at once, before typing a name,
  that the table restarted or made a new code, and to scan the code the board shows now. *Implementation (Claude):*
  the board sets `body.offline` while its connection is closed; the deck reads the 403 of its seat check
  (`/j/<code>/seat`).

- **D-242 · 2026-10-30 · Klaus** — In Awards and Results, the "," and "and" between two or more award holders are white;
  the names stay in their players' colours (D-239), brass where there are none. The game's own table is titled
  *Results* (was *Statistics*), the moves and time *Statistics* (was *Moves and time*).

- **D-243 · 2026-10-31 · Klaus** — `scripts/local-table.sh` is checked end to end: an e2e check starts it as on a
  developer's computer and opens the address in the board's QR code on a phone page, which must show the name form.
  The script says that phones must be on the computer's WiFi, and warns when the QR code's address does not answer on
  the computer itself (a wrong address or port). A phone on another network, or a firewall, shows only on the phone.

- **D-244 · 2026-10-31 · Klaus** — Someone joining without a name starts with one: "Player N", the lowest N no one at
  the table has. A phone that scans the QR code finds it in its name field, and the board's invite dialog fills it in
  for a player (not a watcher); either can be changed before joining. A game's board settings may also show a line of
  text only (`type: "text"`), e.g. a board's seed. *Implementation (Claude):* `Table.suggestedName()`, in the lobby
  state and in the phone's seat check (`/j/<code>/seat`).

- **D-245 · 2026-10-31 · Klaus** — Settings that depend on others, numbers without a keyboard, and deck details.
  A game setting may apply only with certain values of others (`when`): otherwise it is disabled and blank in the
  window that chooses the game, left out of the settings window, and kept at its default by the table. An int with
  `random: true` gets a fresh value whenever it comes to apply (a board's seed when a random board is chosen). Whole
  numbers take digits only (no "e", ".", "-"), at most as many as the largest value has. One with a wide range is typed
  on the board's number pad (digits, Clear, Enter; it turns with the board, also while open), which a game's own
  settings can use too (`type: "number"`). On the deck, *Change name* opens at the top, clear of a phone's keyboard,
  and its field's frame shows whole; before a game is chosen *Leave* sits beside it; the deck beside the board starts
  with "Player N" too. "Another screen on this LAN" (was WiFi).

- **D-246 · 2026-10-31 · Klaus** — A choice can say what its options mean: a setting's `hints` (`{ value: text }`) show
  the chosen value's text under it, in the window that chooses the game (following the choice as it changes) and in the
  settings window; a game's own `choice` item takes a `hint` per option the same way. For boards with a name, e.g.
  "Six forests on strong numbers: wood in plenty."

- **D-247 · 2026-10-31 · Klaus** — Local play without the console, with every game at hand: `scripts/local-table.sh
  --offline` leaves the live service out (as `CLOUD_URL=`), and `--all-games [DIR]` adds every git checkout in DIR (by
  default the folder that holds games-service) with a games/ folder, each brought up to its branch's latest on GitHub
  unless `--no-pull` (one with changes of its own, or that can't fast-forward, is used as it is). Private game
  repositories stay unnamed here: the script finds them where they are checked out.

- **D-248 · 2026-10-31 · Klaus** — The board's pulldowns turn with their window: a native list opened upright on the
  screen, sideways or upside down on a board facing another edge. A cover over the select opens the options as buttons
  under it, inside the window (the select stays for keyboards). A setting that doesn't apply now (`when`) is hidden in
  the window that chooses the game, title and all, as in the settings window. A setting's `labels` (`{ value: text }`)
  say how its values read ("Beginner" for "beginner"); the game still gets the value.

- **D-249 · 2026-11-01 · Klaus** — A game's description can carry what a chosen setting means: `{key.hint}` shows the
  chosen value's `hints` text, so the window that chooses the game adds a paragraph about the board chosen, following
  the choice, and doesn't repeat it under the field. The tile leaves it out. The settings window shows the same text
  under the setting before the game; during it, the locked row leaves it out, so a game's own item can say what its
  value means now (any item takes a `hint`) without the text showing twice.

- **D-250 · 2026-11-01 · Klaus** — The board's pads for typing without a keyboard share one shell:
  - The pads are the name pad (letters, digits by a switch), the number pad (a seed) and the access-code pad.
  - The shell keeps one pad of a kind at a time, faces the front edge and turns with the board while open, and lies
    above the window it was opened from.
  - A tap beside a pad or Escape cancels it. A real keyboard types into it too: the number pad takes digits,
    Backspace or Delete and Enter; it takes at most the digits of the setting's maximum and answers only in range.
  - The window that chooses a game opens the number pad for a wide-range whole number (more than 1000 values, a
    seed), as the settings window does.
  - A future pad (letters and digits for a game's text setting) builds its keys in the same shell.

- **D-251 · 2026-11-01 · Klaus** — A table of `scripts/local-table.sh` says so on the board, once, after it starts
  (`LOCAL_TABLE=1`):
  - Without the service: only people here can join, by the QR code on this network. No remote players or watchers,
    no invites.
  - Games from git checkouts on this computer: their clones run as they are, not what GitHub or the service has.
    Each checkout is named with its branch, commit and whether it has changes not committed, and with its games.
  - *Got it* dismisses it for good on that browser. It comes back only when what it says changes (another branch or
    commit, the service back).
  - The table host finds the checkouts with git at start (`checkouts.ts`); games the service delivered don't count.
    Not on a remote board, and not on tables started otherwise (the tests).

- **D-252 · 2026-11-01 · Klaus** — Every number and every text field on the board is typed on the board's pads, which
  turn with the board: the board is a touchscreen without a keyboard.
  - Numbers (`int`, `number`) open the number pad, in the window that chooses a game, an AI player's window and the
    simulation (Advanced). It shows the range, takes nothing out of range, and has a decimal point for `number` and a
    minus for a negative `min`.
  - Text (`string`) opens the board's keyboard (the name pad), with the setting's `max` (48 by default) and no name
    rules.
  - A real keyboard types into either pad. The fields themselves take no typing.
  - Open dialogs now turn with the board as the pads do, so a pad and the window it came from always face the same
    way.
  - All the games' settings (built-in, extra-games, Loopy, Starforge, Traders) are whole numbers; no game draws an
    input of its own on the board. The settings window keeps − and + for narrow ranges and the pad for wide ones.

- **D-253 · 2026-11-01 · Klaus** — Players' names in the result tables show in their colours, as everywhere else: in
  Awards and Results (the game's Results and the Statistics), and on the finished-game screen. A row's first cell that
  is a seated player's name (from the summary's `players`, also with the * of a seat taken over) takes that seat's
  colour, and follows a colour changed while the window is open. The Game Viewer keeps no colours (D-239).

- **D-254 · 2026-11-01 · Klaus** — The deck's *At the table* list shows each name in that player's colour, with the
  coloured dot before it (a player without a seat stays plain), one's own name in bold, and the place as "South",
  "Southwest", "No seat" (no longer "south seat").

- **D-255 · 2026-11-01 · Klaus** — A Windows 11 computer runs a table from one script,
  `scripts/windows/game-table.ps1`, for playing and not for development
  ([`docs/runbooks/windows.md`](runbooks/windows.md)):
  - **Games:** it downloads games-service and extra-games, and asks for the names of the private game repositories
    the user's GitHub account can read. It remembers them for the next start.
  - **No service:** the table runs without the Game Table service. Any number of players here join by the QR code;
    there are no remote players.
  - **Tools:** it checks for what is needed and installs the missing ones into its own folder: Node.js 26, and the
    GitHub CLI when private repositories are named (it signs in to GitHub in the browser).
  - **Tested:** it is tested on GitHub's Windows hosts, as on a clean computer.
  - *Implementation (Claude):*
    - Everything lives in `%LOCALAPPDATA%\GameTable`, needs no administrator rights, and changes nothing
      system-wide.
    - Each repository's `production` branch comes as a zipball through the GitHub API, with the GitHub CLI's token
      for private ones. Git is not needed. A Node 26 on the PATH is used as it is. Otherwise Node comes from
      nodejs.org and the GitHub CLI from its latest release, each checked against its published SHA-256.
    - It runs `npm ci --omit=dev`, without the dev tools.
    - All games are copied into `table-games` inside games-service, because the built-in games reach the SDK by a
      relative path. A game in two repositories is taken from the later one.
    - The host starts with `CLOUD_URL` unset and `LOCAL_TABLE=1` (D-251). The QR code carries the default route's
      address, and the script warns when Windows sets that network to Public.
    - It leaves a starter (`game-table.cmd`) and a desktop shortcut. Each start brings the repositories up to date
      and copies the newest script from games-service.
    - `.github/workflows/windows-table.yml` runs it on `windows-11-arm` and `windows-latest` with node, gh and git
      taken off the PATH (`-SignIn` with the workflow's token takes the GitHub CLI path without a browser), then
      again with `-NoUpdate`. It runs only on request (`workflow_dispatch`), apart from the usual checks.

- **D-256 · 2026-11-01 · Klaus** — Game Table comes as a package for one computer: a Windows installer, a macOS
  `.pkg` and a Linux `.tar.gz`. Each brings the table host and its own Node.js, and downloads extra-games and the
  private game repositories the user names. It runs without the service and can join it later.
  - **Unsigned for now.** Windows shows SmartScreen's *More info › Run anyway*, and macOS needs *Open Anyway* in
    Privacy & Security. Klaus is an Apple developer, so the macOS package can be signed and notarized later through
    Actions secrets.
  - **Published** as the files of one GitHub release, `local-table`: one package per platform, each build replacing
    the last, no history.
  - **Install guides** for each system: [`docs/install/`](install/) (windows, macos, linux).
  - **Tests of the packages** are separate from the usual CI and run only on request. They install each package on
    a clean GitHub host and start it without the service.
  - **Versions (Klaus, 2026-11-01):** each package holds a manifest, `MANIFEST.json`. It lists the package's version
    and build time, the games-service commit, Node.js, and every built-in game with its version. The release also
    publishes it as `game-table-<os>.manifest.json`, and the release notes list the built-in games. Games downloaded at
    start are listed at each start in `games.json` in the user's folder, and `--version` prints them. Each entry gives
    the game's version, repository, branch, commit and download time. Public repositories appear as GitHub links,
    private ones by name only.
  - **Joining the service:** an installed table joins the Game Table service with `--service`, and needs no
    reinstall. The board shows a pairing code for the console, or `--code ABCD-EFGH` uses an access code (D-113).
    The table keeps its approval in its data folder.
  - *Implementation (Claude):*
    - **Launcher:** one launcher for all three systems, `scripts/package/launch.ts`, runs on the package's own Node:
      - On each new version it copies the package's runtime into the user's folder: `%LOCALAPPDATA%\GameTable`,
        `~/Library/Application Support/Game Table`, or `$XDG_DATA_HOME/game-table`. The package may be read-only, and
        the built-in games reach the SDK by a relative path.
      - It asks for the private repositories, and installs the GitHub CLI for them if needed, checked against its
        checksums.
      - It downloads each repository's `games/` from the branch's tarball (`readTarGz`), needing no git.
      - It starts the host with `LOCAL_TABLE=1`, the default route's address in `PUBLIC_URL`, and `APP_VERSION` set
        to the package's version.
    - **Build:** `scripts/package/build.ts` builds a platform's folder: the runtime from `npm ci --omit=dev` (pure
      JavaScript, the same everywhere) and Node.js 26 for x64 and arm64 from nodejs.org, checksums checked.
    - **Wrapping:**
      - Windows: Inno Setup (`scripts/package/windows.iss`), per user, with no administrator rights.
      - macOS: `pkgbuild`, with "Game Table.app" opening a Terminal for the table's log.
      - Linux: `tar`.
    - **Workflow:** `.github/workflows/local-table-packages.yml` (`workflow_dispatch`: ref, systems, publish) builds
      the packages and installs each on clean hosts:
      - Windows 11 arm64 and Windows Server, with node, gh and git off the PATH.
      - macOS on Apple silicon and Intel, with only the system's PATH.
      - Ubuntu x64 and arm64 in a bare `ubuntu:24.04` container. Node.js needs libatomic, which a bare system
        lacks: the Linux starter checks for it and says what to install, and the test checks that message before
        installing it.

      The smoke test runs on each, then again with `--no-update`. Only when all pass does it replace the release's
      files.
    - **The PowerShell script stays** for a Windows table without an installer (D-255).

- **D-257 · 2026-11-02 · Klaus** — The website's landing page shows the three packages for one computer, and suggests
  letting an AI agent do the installation by following the install guides.
  - **The section:** *Download it, start it, play* (`#download`), before the Docker section. It has a card for each
    system, linking to that system's install guide, a button to the release `local-table`, and a prompt to copy for
    an agent: *"Read https://games.skylar.technology/llms.txt and install the Game Table package on this computer by
    following the install guide for its system."*
  - **Other links:** the hero's *Play at home*, the gamers' path and the navigation now lead to it. The Docker
    section stays below it, as *Or with Docker*.
  - **For agents:** each install guide has a section *With an AI agent*: the commands to download and install, with a
    silent install where the system allows it, a check with `--smoke-test`, and the rules:
    - Stop and report when a check fails.
    - Never ask for or handle a GitHub token: the person signs in to GitHub in the browser.
    - Leave firewall and network settings to the person.
    - Report the board and phone addresses at the end.
  - *Implementation (Claude):*
    - The service serves the guides at `/docs/install/{windows,macos,linux}.md`, like the Docker runbook (D-174), and
      the cloud image copies `docs/install/`.
    - `llms.txt` names the packages and the three guides, ahead of the Docker runbook.
    - `tests/cloud.test.ts` checks the routes, the links from `llms.txt` and the page, and the agent section of each
      guide, and that the guides name no private repository (D-200).
  - **First real install (Linux, Debian x86_64, 2026-11-01, Klaus in #games-application):** it worked on the first
    start, with three private games. Its ten points are taken into all three guides where they apply:
    - The board on another screen needs `/board/screen?key=…`, because `/board/` from the network answers 403.
    - A private repository needs a `production` branch with `games/` in it, and `--branch` changes that.
    - Linux gets a `systemd --user` service.
    - The port isn't remembered, so it goes in menu entries and services.
    - Firewall examples now refer to the table's own port.
    - An existing `gh` sign-in is used silently; `gh auth status` shows which account.
    - `gh auth logout` ends the sign-in on removal.
    - *Where things are* lists `private-repos.txt`, `runtime` and the disk space (about 450 MB).
    - The guides list every option.
    - The launcher now checks the port before it downloads anything.
  - **First macOS test (Mac mini, Apple silicon, macOS 27.2, 2026-11-01, interim, in #games-application):** an unpacked
    copy passed `--smoke-test`, but the installer wasn't run yet. From its eleven points:
    - **Launcher and host fixes:**
      - The port check now tries both `0.0.0.0` and `::`. On macOS a listener on `::` can share a port held on
        `0.0.0.0`, so the start used to crash.
      - The table host turns `EADDRINUSE` into a plain message instead of a stack trace.
      - The launcher passes SIGHUP on to the table host, and stops the host when the launcher itself exits, so
        closing the Terminal window stops the table.
      - A local table's log says *players here only* instead of *development mode*.
      - The phones line says *the same network* rather than *WiFi*.
      - A `PUBLIC_URL` the user sets is kept, for a computer with a VPN.
    - **Release:** the notes give each package's SHA-256.
    - **Guides:**
      - The macOS install needs an administrator, which the guide now says, with the password prompts and `pkgutil
        --forget`.
      - Spotlight instead of Launchpad, and the firewall prompt only when the firewall is on.
      - A bare repository name means `klaushofrichter/…`.
      - Full paths in the service section, a direct download link with a checksum, and an optional *Check that it
        works*.
    - **Open:** an install without an administrator (a per-user package, or a zipped app) is Klaus's decision.
      Decided in D-258.
- **D-258 · 2026-11-02 · Klaus** — The macOS package installs without administrator rights: "Ideally we do not need
  admin right for installation". *Implementation (Claude):*
  - The `.pkg` stays the one macOS package, now a product archive (`productbuild`) whose distribution allows only the
    current user's home (`enable_currentUserHome`). The app lands in `~/Applications/Game Table.app`; the starter
    already found everything relative to itself and keeps its data in `~/Library/Application Support/Game Table`, so
    nothing else changed. Opened in Finder, the installer asks for no password; `installer -pkg … -target
    CurrentUserHomeDirectory` needs no `sudo`, which the agent section uses.
  - A zipped app was the other choice. It would need the app moved by hand and, unsigned, the same *Open Anyway* step,
    so the package stays: one download, one familiar installer, the same receipt (`pkgutil --volume ~`).
  - Each user of a Mac installs it for themselves. Packages before this one installed into `/Applications`; the guide
    says to install the new one and drop the old copy (which needs an administrator once).
  - Checks: the package test installs on both macOS hosts without `sudo`, into `~/Applications`, and checks that
    nothing went to `/Applications`.
  - Still to see on a real Mac: whether *Open Anyway* for the unsigned package asks a standard (non-admin) user for
    anything. Signing and notarizing (Klaus has an Apple developer account) would remove that step.
- **D-259 · 2026-11-02 · Klaus** — Landing page review.
  - *About* (*Human players first*) moves up, right after the three paths, as the introduction before *Made for the
    room*.
  - *Start here* moves from the game developers' card to the gamers' card, with the card's highlight.
  - Last Card is "a game in extra-games", no longer "the newest".
  - *Download it, start it, play* says that the packages have no remote players out of the box, because they connect
    to no game service with a public DNS name like games.skylar.technology; an access code (`--code`) or one's own
    game service (*Every table, one console*) adds them.
  - *Every table, one console* says that games.skylar.technology can host third-party tables: on request it issues an
    access code, with no guarantee of service. Requests go to a GitHub issue.
  - *Try it with your own AI agent* is gone: it repeated *For game developers*.
  - *Fork everything* counts again: 250+ decision records (258), 520+ automated tests (526 unit and integration tests,
    plus 34 browser checks).
  - *Implementation (Claude):* a review of the whole page against the code: every game's players, AI styles, awards
    and settings match their manifests and rules in games-service and extra-games; the Coin Flip manifest excerpt
    shows its current version; links to the guides, `llms.txt`, `llms-full.txt`, `/terms`, the release, the repositories
    and each game's folder answer. The company link stays `https://skylar.technology` (`tests/website.test.ts` pins it);
    the session's network couldn't reach it to check, while `www.skylar.technology` answers. The page names no private game repository.
- **D-260 · 2026-11-02 · Klaus** — Game repositories of other GitHub accounts and organizations work in the packages
  and the Windows script, and the install guides say how: a developer's organization, like `MyGameCompany/myGame`.
  *Implementation (Claude):*
  - Names were already `owner/name`, with a name alone meaning `klaushofrichter/…`; the starter's question now says
    so in its first line, and each install guide has a section *Repositories of another organization*: the full name,
    read access for the signed-in account, and an organization's approval of the GitHub CLI (OAuth app policy) or its
    single sign-on authorization. The agent sections ask for `owner/name`.
  - Downloads are kept by owner and name, so two owners' repositories with the same name no longer overwrite each
    other: the packages' starter (`scripts/package/launch.ts`) keeps `repos/<owner>/<name>` and `<name>.json` beside
    it, and moves a copy from the old `repos/<name>` once, so `--no-update` keeps working after an update. The Windows
    script keeps `repos\<name>` for klaushofrichter's repositories (games-service must stay at
    `repos\games-service`) and uses `repos\<owner>\<name>` for anyone else's.

## The website's game close-ups and screenshots, checked pair by pair (2 Nov 2026)

- **D-261 · 2026-11-02 · Klaus** — A game's close-up on the website shows a phone only for a game that has a phone
  screenshot, and never the phone of another game. *Why:* Klaus, with a screenshot of Chess on the website: "the
  Deck/Phone screenshot does not match Chess". *Implementation (Claude):* the close-up hides its phone image with
  `[hidden]`, but the page's `img { display: block }` outranks the browser's `[hidden]` rule, so for a game with no
  `phone` entry (Chess, Backgammon, Pachisi) the image kept the last phone shown, here Roulette's. `img[hidden] {
  display: none }` now comes right after it. `tests/website.test.ts` checks that the rule is there; a global rule
  that sets `display` on an element must not be allowed to undo `[hidden]` for it.
- **D-262 · 2026-11-02 · Klaus** — The website's board and phone screenshots of a game come from one game at one
  moment, and every game with a phone screen shows it. *Why:* Klaus: "Review all screenshots of the board and the
  associated Deck/Phone for accuracy. Perhaps renew screenshots the ensure that it follows the current release", then
  "regenerate everything". *Implementation (Claude):*
  - Every game has a phone screen (`deck.js`), but `scripts/site-screenshots.py` played Chess, Backgammon and Pachisi
    with AI players only, so they had no phone picture. A new `PHONE_ONLY` pass plays each of them once with Klaus at
    the table and takes the board and the phone from that game (the game waits at Klaus's first turn), so the names,
    seats, position, dice and timer in the two pictures agree. Chess plays four opening moves first by tapping on the
    board (e4, Nf3, Bc4, d3), so the position and the move list show something. The three phone screenshots are new
    (`chess-phone.webp`, `backgammon-phone.webp`, `pachisi-phone.webp`) and are in the close-up.
  - The first try took the phone of a fresh game next to the board of a finished AI game (different players, "No
    moves yet" beside a checkmate); that is what this decision rules out.
  - Every other screenshot was taken again from the current release and checked pair by pair: Hold'em, Roulette,
    Liar's Dice, Coin Flip, Mexican Train, Last Card, the lobby and the Last Card sling agree.
  - Open: in Mexican Train the board's seat plate for Klaus reads "Their turn" while his phone says "Now tap a train",
    probably the board's wording for the seat that is up; not changed.
- **D-263 · 2026-11-02 · Klaus** — The second install reviews (macOS and Linux, 2026-11-02, in #games-application)
  are taken in. Both installs worked, and every earlier point was confirmed fixed; the macOS package installed into
  `~/Applications` without `sudo` or a password. *Implementation (Claude):*
  - **Starter** (`scripts/package/launch.ts`):
    - `--smoke-test` fails when a named repository couldn't be downloaded (and isn't there from before), so an agent
      can't report success with a game missing.
    - `--smoke-test` never asks for the private repositories and never writes `private-repos.txt`: it uses the saved
      list, so the guides' check doesn't stop at a prompt and doesn't clear the person's list.
    - `--help` lists every option (`--smoke-test`, `--expect-games`, `--help`).
    - Output cut short (`--version | head -1`) ends quietly instead of with an `EPIPE` stack trace.
  - **Package versions:** the macOS receipt (`pkgutil`), the app's `CFBundleVersion` and the Windows installer carry
    the build time (`2026.11.02.1204`), and the release notes give the build time in UTC, so two builds on one day
    can be told apart.
  - **Guides:**
    - The agent sections download into a `mktemp -d` folder (macOS, Linux), print the SHA-256 to compare with the
      release notes before installing, say what to do when another program holds port 8080 (`--port` at every start),
      and what the check does. macOS: don't open the app or script Terminal to check.
    - macOS: the installer needs no administrator, but *Open Anyway* may still ask on a Standard account, with the
      Terminal route as the way around it; "Install for me only" is gone (the package offers only the home folder);
      Spotlight may need a moment; about 400 MB.
    - All: stop the table before removing it; the network rather than WiFi (Ethernet works); opening the board twice
      on the computer; the check's behaviour in *Check that it works* and in *Options*.
  - **Not changed:** the greyed-out *Invite remote player…* on a local table, and the join address wrapping in a
    narrow board window, are board details for a later change.
- **D-264 · 2026-11-02 · Klaus** — "Fix all fixable issues" after the install reviews and the website screenshots.
  - **A local table without the service has no invite button.** On a table started with `LOCAL_TABLE=1` (the
    packages, `scripts/local-table.sh`) and no Game Table service, the lobby leaves out *Invite remote player…* and
    Settings › Joining says remote players aren't on this table, instead of a greyed-out button right after the notice
    that there are no invites (macOS review, 2026-11-02). A host started without the service for development keeps the
    greyed-out button with its reason (D-169). `scripts/e2e/local_table.py` checks it.
  - **Links wrap between their parts.** The board's join and invite links break after `//`, before the port and
    before each `/` (`<wbr>`, `overflow-wrap: anywhere` instead of `word-break: break-all`), so a narrow window no
    longer splits the port number.
  - **Two e2e flakes (#311):** `play.py endings` checks in one look inside the page that Awards and Results are hidden
    while the coin is still spinning, instead of two checks the coin could land between. `play.py coinflip` waits for
    the AI's seat plate before choosing the game, and if the AI never shows Ready it fails with the seat plates, the
    players and the phase, so the cause can be read from the log. The cause of the one failure (a fresh Docker host)
    is not known yet; #311 stays open for it.
  - **Mexican Train** (extra-games E-046): the active player's seat plate reads *Now playing* instead of *Their turn*.
- **D-265 · 2026-11-02 · Klaus** — The first Windows test of the package (Windows 11 Pro, 2026-11-02, two reports in
  #games-application) is taken in. Install, checksum and `--smoke-test` passed; the first start with a private
  repository stopped at the GitHub sign-in. *Implementation (Claude):*
  - **A failed sign-in no longer blocks the table.** If the GitHub CLI can't be installed, doesn't start, or the
    sign-in doesn't finish, the starter says so and starts the table with the public games; the private repositories
    are reported as left out.
  - **The sign-in needs Enter.** `gh auth login --web` shows the code and waits for Enter before it opens the browser
    and checks for the approval; the starter's text and the guides now say to press Enter in the starter's window,
    also when the code is entered on another device.
  - **`--repos` is for one start.** Only the answer to the starter's question is saved in `private-repos.txt`;
    `--repos` (including `--repos none`) and `--smoke-test` leave it as it is.
  - **A checksum file on the release.** The publish step adds `game-table-SHA256SUMS.txt`, and the guides' agent
    sections check the download against it with one command that stops on a mismatch (`sha256sum -c`,
    `shasum -a 256 -c`, PowerShell `-ne`, which ignores the case of the hex digits). The package test runs the Windows
    lines on a sums file, with a right and a wrong sum.
  - **Guides:** a GitHub CLI that is installed but not signed in is used and signed in; the Windows agent section says
    the package installs a table, not a game service.
  - **Decided by Klaus** ("Checksums are good. Just one package per platform"):
    - The checksums stay in the release beside the packages (`game-table-SHA256SUMS.txt` and the release notes); not
      on the website, and the packages stay unsigned for now. They catch a damaged download, not a changed release.
    - `local-table` stays one moving release with one package per platform (D-256): no older builds to pin or go back
      to.
- **D-266 · 2026-11-02 · Klaus** — The packages for one computer are built and published by hand, when Klaus asks for
  it, not for every release: "We do installers only manually, not for every version." The workflow
  `local-table-packages` stays `workflow_dispatch` only (ref `production`, publish), and a release PR no longer asks
  for a publish after its deploy. The release notes' *Built from games-service production (…) on … UTC* line says
  which release a package comes from; games from extra-games and private repositories are downloaded at every start
  anyway.
- **D-267 · 2026-11-02 · Klaus** — The third and fourth Linux reviews (Ubuntu 24.04 in a headless container, and a
  Debian mini PC with a desktop; build 8049713, in #games-application) are taken in. Install, checksum and `--smoke-test` passed. *Implementation (Claude):*
  - **No desktop, no crash.** A plain start without `xdg-open` ended the starter with `spawn xdg-open ENOENT`: spawn
    reports a missing program as an `error` event, which nothing handled. The starter now handles it, and on Linux
    without `DISPLAY` or `WAYLAND_DISPLAY` doesn't try at all; either way it says where the board is and the table keeps
    running. Checked here, where there is no `xdg-open`, with and without `DISPLAY`.
  - **The starter's lines:** the phones line points to the `[table-host] join:` line, which has the address the QR code
    holds (`…/j/<code>`); *Games from …* leaves out the test games the board hides; `--help` has no decision number.
  - **The package's version names its release:** the build reads the release tag of its commit (`v2026.11.02.8`), so
    `--version` and the website's release link match; without a tag it keeps the build date. The Linux archive's files
    belong to root (`--owner=0 --group=0`), not to the build machine's user.
  - **Guides:** links that worked on GitHub but not on the website (`../runbooks/…`) point to the website's Docker
    runbook and to GitHub; the developer guide is linked; no decision numbers; `--expect-games` in *Options*; the
    agent reports the `[table-host] join:` line, tells the person that their first plain start asks for the private
    repositories, and (Linux) starts with `--no-open` on a computer without a desktop.
  - **The mini PC review** (Debian 13 with XFCE, the same build; the desktop was locked and the agent started the
    table from another session): the install, a game and the board worked, but `xdg-open` started a new Chrome on the
    locked desktop and the Chrome already running there went down, with no board window. Taken in:
    - On Linux the starter opens a browser only when one of this user's graphical sessions is active and not locked
      (`loginctl`; without it, as before), and otherwise says why it doesn't. Every start also prints *No board
      window? Open …/board/*.
    - A taken port: the starter asks the port's `/health` and says whether another Game Table holds it or another
      program; the guides say this isn't a failed check and what to do in each case.
    - The agent steps remove the download; the smoke test no longer says "Stop with Ctrl+C"; the lobby's hint names
      the path to Developer settings (the tools button › Advanced); the *Tap to turn the sound on* pill sits between
      the north seat plate and the centre instead of over the plate (measured at 1280×720, 1440×813 and 1920×1080).
    - Not changed: the phone has no Leave button on its result screen, and the board takes three steps back to the
      lobby after a game. That changes how every game ends, so it's for Klaus to decide.
  - **Not changed:** a phone's WebSocket in the test container was refused by the container's own network, not by the
    table (curl with the same headers got `101`); the *Board on another screen* link from the network address wasn't
    verified there and needs a real network.
- **D-268 · 2026-11-02 · Klaus** — The third macOS review (package 8049713, Mac mini, macOS 27.2, in
  #games-application, with a correction tested by hand) is taken in, and new packages follow once it ships. The upgrade
  worked and all seven points of review 2 were confirmed. *Implementation (Claude):*
  - **Closing the Terminal window asks first.** Terminal shows *Do you want to terminate running processes in this
    window?* and the table runs on until *Terminate*. The macOS guide and the starter's line say so ("close this
    window and click Terminate when Terminal asks"), and that the window shows *[Process completed]* afterwards.
  - **A program listening only on 127.0.0.1** let the port check pass on macOS (a listen on `0.0.0.0` still
    succeeds), and the table then answered on the other program's address. The check now also connects to
    `127.0.0.1:<port>`; an answer means the port is taken, with the message that says what holds it. Checked here.
  - **Stop before updating**, in all three guides, which also say the games, key and logs stay.
  - **The guide ahead of the package:** each guide says it describes the newest package on the release page and how
    to compare (`--version` and the release notes' *Built from …*). New packages are built after this release (D-266:
    Klaus asked for them).
  - **Logs sent later:** a local table keeps every game's log and queues it; the first start with `--service` sends
    the queued ones too. The guides now say so, with how to avoid it (delete `data/logs` first). Whether a table
    should rather drop or ask about logs from before it joined is open for Klaus.
  - Not changed: the empty `~/Applications` left after removing the app.
- **D-269 · 2026-11-02 · Klaus** — The wording points of the v2026.11.02.10 install tests (Windows, macOS, Linux, in
  #games-application; all three installed cleanly) are fixed: "details matter".
  - **A taken port, said exactly:** the check stops with *Port 8080 is in use …* and exit code 1, without
    `SMOKE TEST PASSED`; the agent sections say this one case isn't a failed installation and what to do for each
    holder, and *Check that it works* shows the check with `--port 8081`.
  - **What the agent reports:** the board's address and the network address phones use (the `phones:` line), not a
    join code: each start makes a new one, so the person's phones scan the QR code on the board. The starter's
    `phones:` line says so ("it holds http://… and a join code that is new at every start").
  - **The sign-in in the agent rules:** the person presses Enter in the starter's window, then enters the code in the
    browser (D-265).
  - **Versions that can be compared:** the release notes name the packages' version (`v2026.11.02.10 (22570a1)`),
    the same that `--version` shows, and the guides say to compare those two. The notes no longer show a decision
    number.
  - **Network, not WiFi,** on the website (the facts row, *Play at home*, the Docker section, the table's specs, the
    service section) and in `llms.txt`, as in the guides: a wired computer works too.
  - Backgammon's board text naming three AI strengths instead of six is fixed in extra-games (E-047).
- **D-270 · 2026-11-02 · Klaus** — Hints for AI agents that install Game Table, about the ports and the GitHub
  sign-in: "We want some hints for LLMs that try the installation. They need to take care of the ports and the github
  login." From the v2026.11.02.10 follow-ups with real phones and private games (#games-application): phones joined
  and private games played on all three platforms, but on Linux `ufw` kept the phone out while every check on the
  computer passed, and on Windows the agent started the GitHub sign-in in a terminal tab it couldn't type into, where
  the sign-in waited for Enter. *Implementation (Claude):*
  - **Each install guide** has *Hints for AI agents: ports and the GitHub sign-in* in its agent section: local checks
    don't prove that phones can reach the table; how to see whether a firewall is on (per system, without `sudo`);
    tell the person at handoff and leave the change to them; check from a phone with `/health`; a taken port means
    another port at every start; run in a normal shell of the person's user (a sandboxed agent shell showed an old
    `games.json` on Windows). For GitHub: `gh auth status` first, since a signed-in CLI is used silently; never start
    the sign-in in a window the person can't type into; let the person do the first start with private repositories
    themselves; never handle a token.
  - **`llms.txt`** says the same in one paragraph, with a pointer to the guides' hints.
  - **Troubleshoot** replaces *If phones can't join*, linked from *Start*: *Phones can't join* (the phone check, the
    firewall check, per system the fix; on Linux a rule for the home network only with how to undo it) and *GitHub
    sign-in* (Enter in the starter's window, an existing sign-in, a failed sign-in starts the public games, *no access*).
  - **The saved list** of private repositories is written only when the starter asked the question: a start without
    a terminal left an empty list behind.
  - The Windows report's `games.json` "possible bug" was withdrawn by the tester: the restricted shell showed an older
    copy of the file.
- **D-271 · 2026-11-03 · Klaus** — The packages' publish step can't fail on a shell syntax error again. Publishing
  v2026.11.02.12 (run 41566284606) built and tested all six packages, then failed in the publish step: the release
  notes' text from D-269 closed its quote one line early, so bash stopped with `syntax error near unexpected token
  '('`. Nothing was replaced; the release kept v2026.11.02.10. *Implementation (Claude):* the quote is fixed, and
  `tests/workflow-shell.test.ts` runs `bash -n` on every bash `run:` block of every workflow (GitHub expressions
  replaced, PowerShell steps left out), so a pull request fails on it before anything is published. Checked that the
  test fails with the old line.
- **D-272 · 2026-11-03 · Klaus** — From a Traders game on a local table (screenshots): the board's cards and windows
  around an away player, the Versions, and Live status. Platform changes; Traders itself is unchanged.
  - **Names in their colour** on the cards at a seat: *is away* (D-144), the game waiting for a player (D-119) and an
    AI player out of time (D-112). The coloured dot stays.
  - **The exchange offers an AI player again.** A board opened or reloaded during a game had no games list (it was
    fetched only in the lobby), so the exchange dialog didn't know the game has AI players and left the choice out.
    The board now fetches the list once when it has none, also during a game. When the player is the last one at the
    table and *Games without a player at the table* is off, the AI choice says that picking it switches the setting
    on (the confirmation already said so, D-223); with the setting on, it is offered plainly.
  - **Versions name the game being played.** During a game, Advanced › Versions starts with *This game*: its name
    and version, and where it runs from: *Local: ~/Development/traders-game* with branch and commit (a local
    checkout, D-251; the checkout's folder is now in the table's state, home as `~`), *from a game repository*, or
    *built in*.
  - **Live status reads calmly.** It is polled twice a second and was redrawn every time, with every AI answer's
    "… s ago" changing (an 11-hour-old answer read "39511.6 s ago") and the list jumping back to the top. The answers
    now show their clock time, the window is redrawn only when something changed, and the scroll position stays.
    The window stays: it shows what holds a game up (AI players, the board's pacing, phones held back) when a game
    seems stuck.
  - Checks: `scripts/e2e/exchange.py` reloads the board mid-game and finds the AI choice and *This game*, and reads
    the AI choice's note for the last player; `scripts/e2e/developer.py` reads clock times in Live status and checks
    that the idle window isn't redrawn.
- **D-273 · 2026-11-03 · Klaus** — The landing page's four numbers under the ticker read: *1 prompt* to build your
  own game, *9 games* playable out of the box, *8 players* to join, *0 lines* of lobby code in your game. *Implementation
  (Claude):* the unit after each number is smaller and stays on the number's line, so the four read evenly on a wide
  screen and in two columns on a phone; the other counters on the page ("250+") are unchanged.
- **D-274 · 2026-11-03 · Klaus** — The three captions under the landing page's table (*Everyone shares the board.*,
  *Everyone keeps their own hand.*, *Nobody looks at a TV.*) can be read when scrolling fast: "Show each text at least
  0.5 seconds". *Implementation (Claude):* the scroll position still says which caption is due, but the captions
  follow it one step at a time, each shown at least 1.2 s (its fade-in takes 0.6 s), so a fast scroll plays all three
  in turn instead of flashing the first two past; scrolling back up goes straight to the caption due, or none.
  Checked in a browser with one jump to the end of the hero: the captions came at 0.2 s, 1.5 s and 2.6 s.
- **D-275 · 2026-11-03 · Klaus** — On the landing page's package cards, the "g" of *.pkg* and *.tar.gz* lost its tail.
  *Implementation (Claude):* those titles are painted with a gradient clipped to the text, and the gradient covers
  only the element's box, which a line height of 1 ends above the descenders. The cards' titles (`.og b`, also *MIT*,
  *250+* and *AI* further down) get room below (`padding-bottom: .18em`), taken back with a negative margin so the
  layout doesn't move. Checked in screenshots of both card rows.
- **D-276 · 2026-11-03 · Klaus** — The notes of the release `local-table` say that the extra games are in a separate
  repository, linked, and are added automatically; and "The packages aren't signed, but there is a SHA-256 checksum
  available" instead of "The packages aren't signed yet." *Implementation (Claude):* the notes come from one script,
  `scripts/package/release-notes.sh`, which reads the packages' manifests and `game-table-SHA256SUMS.txt`: the version,
  the build, links to the three install guides on the website, a paragraph on extra-games
  (https://github.com/klaushofrichter/extra-games: downloaded and added at each start, no sign-in; private repositories
  the same way, with the sign-in), the signing sentence with the checksums, and the built-in games. The publish step
  uses it, and a run of `local-table-packages` with *notes_only* rewrites the notes from the release's own files
  without building, so the current packages keep their files and checksums.
- **D-277 · 2026-11-03 · Klaus** — A `/simplify` pass over games-service (four reviews: reuse, simplification,
  efficiency, altitude). The fixes that change nothing for players, taken in:
  - **Board control asked in one place.** The server sends a remote player's board `remote.boardControl` as it decides
    it (`remoteControlAllowed`: the table's switch and, during a game, the game's `remoteBoardControl`), and the board
    asks one helper, `viewOnly()`, instead of eight copies of the test. A game that refuses remote board control during
    play no longer shows remote boards buttons the server answers with 403 (no current game does).
  - **One test for a remote place** (`isRemotePlace`, `remotePlayers()` in table.ts) instead of four copies; one code
    alphabet in the table host (`TOKEN_ALPHABET`, also for access codes); one code generator in the cloud
    (`newCode(n)`).
  - **The invite dialog** fetches its QR code once (it fetched it twice when a name was suggested).
  - **The seat cards** (AI out of time, waiting for a player, away) share `seatCardOpen` and `whoLine`.
  - **Players are sent as an allow list of fields**, so a private field added later can't leak; `standsInFor` no
    longer goes to every board and phone.
  - **Smaller:** `TableConfig` fields that host.ts always fills are required, without a second set of defaults; the
    unused phase `loading` is gone; the cloud serves `favicon.svg` from its icon table; doc comments moved to the code
    they describe, and stacked ones merged (the protocol's `seatColors` note says it is sent empty now).
  - **Not taken (bigger changes, or a change in behaviour), noted for later:** one `syncPause()` deriving the pause
    from its inputs; a route table for remote API access; `running`/`requireRunning()` for the "game is running"
    test; a shared module for the remote board's edge; fewer full state broadcasts (batching `changed()`, not after
    every slower-AI move); not refetching the games list on every lobby message; redraws only for changed views; a
    cached Game Viewer replay; one replay instead of two at game end; the cloud's storage scan (it counts the files on
    disk on purpose, D-114); parallel downloads in the launcher; shared sound helpers and socket requests across games
    and pages; the join-code expiry only a test uses.
- **D-278 · 2026-11-03 · Klaus** — **Leaving after a game.** A phone's result screen has *Leave the game*, as the
  Ready screen does (D-158): a player can go home after a game without waiting for the board to get back to the lobby.
  The game is over, so leaving frees the seat for the next game and the result stays on the board and the other
  phones; a remote player's browser watches on (D-170). The board's way back to the lobby stays as it is (D-216).
  *Implementation (Claude):* `deck.js` shows the leave row in the finished phase too; the server already removed a
  player who leaves outside a running game. `scripts/e2e/play.py` (coin flip) leaves from the result.
- **D-279 · 2026-11-09 · Klaus** — Fixes from a `/code-review` of the whole repository ("fix all issues that are
  fixable"):
  - **A log sent again keeps its earlier copy when the new one can't fit.** The service dropped the stored log before
    the room check, so a re-upload refused as too large (507) lost both.
  - **Extra-game repositories:** a file directly in `games/` (a README) and hidden files (`.gitkeep`, `.DS_Store`) are
    left out of the bundle instead of failing the whole repository. A tar header whose size is not octal fails the
    download with a clear error instead of ending the archive early.
  - **Remote requests are bounded:** a remote browser has eight requests handled at once on the table; more wait
    their turn (up to 400, then 429), so a page that floods requests can't stall the game. A board's art still loads.
  - **AI options before a game is chosen** are checked for size: at most 16, each a short text, number or yes/no
    (a game's options are checked against its manifest as before).
  - **The invite page is never framed**, like every other page (`HTML_HEADERS`).
  - **The cloud's rate limiters** sweep a large map at most once a second instead of on every request.
  - The remote allowlist's comment now says what D-159 decided (remote boards with control change AI options).
- **D-280 · 2026-11-12 · Klaus** — **The game's corner buttons turn with a north-facing game on the table's own board.**
  Asked from the synth-game repository: Lobby, Show result and Awards and Results stayed upright for a south reader
  while the game and its seat plates faced north. They now stay in their corner (the manifest's `lobbyButton`) and turn
  180° in place when the game faces north (D-101), as on a remote board turned to a north seat (D-157), where they also
  move to that player's corner. The gear, the turn button and the tools stay as they are. *Implementation (Claude):*
  `cornerClass()` in `board.js` adds `turned` on the table's board when `gameEdge()` is north;
  `scripts/e2e/play.py` (roulette) checks the class and that turning the game does not move Lobby.
- **D-281 · 2026-11-12 · Klaus** — **synth-game is listed for tables.** The public repository
  `klaushofrichter/synth-game@production` joins `deploy/game-repos.json` beside extra-games, loopy-game and
  starforge-game (D-098), so the console has it after every deploy. It brings one game, *FM-1 Synth* (`fm1-synth`), an
  emulated FM-1 / SMK-37 for one player, played by touch on the board. Which tables get it stays a tick in the console
  (D-097). *Checked (Claude):* `production` at 87a1f51 packs as the cloud packs it (`packRepoTarball`/`decodeBundle`):
  one game, 16 files, 1.5 MB compressed; its largest file (`assets/emu/fm1_web.wasm`, 3.4 MB) is under the 5 MB file
  limit; the id clashes with no built-in game and no game of the other repositories.
- **D-282 · 2026-11-12 · Klaus** — **Solo games, player counts in words, and making room for a game.** From FM-1 Synth,
  a game for exactly one player without AI players:
  - **A one-seat layout** (Klaus: "add a 1 player option to the 2, 4, 6, 8 … enables solo games"): `seatLayouts` may
    list `1`, one seat at the south. The layout buttons show it when a game offers it; a game for one player picks it.
  - **Counts in words:** "1 player", "needs exactly one player", "needs exactly four players, one more", "takes at most
    four players"; never "1 players".
  - **A game the seated players don't fit can't be chosen** (as before: more players than it takes, or AI players in
    a game without them, D-078), but on the table's board its tile now says so with "tap to make room". Tapping it
    lists who is seated, each with *Remove* (an AI player goes, a person at the table leaves) or *Make a watcher* (a
    remote player keeps watching the board, D-167). Once the players fit, *Choose* goes on as a tap on the tile does.
    The last player at the table stays (D-118). The API's game list carries what is missing as `room`.
  - **AI players:** "+ AI player" stays hidden for a chosen game without AI players, and the table refuses one
    (unchanged); a game's `ai.supported` is the manifest entry for it.
  *Implementation (Claude):* `SeatLayout` 1 and `seatEdges(1)` in the protocol, `roomFor()` and the wording in
  table.ts, `makeRoom()` and `playersLabel()` in board.js; `tests/lobby.test.ts` plays a solo copy of Quartet (layout
  1, too many players, room, choose).
- **D-283 · 2026-11-12 · Klaus** — **A watcher's board keeps its orientation.** "When we have a watcher … and we use the
  rotate board button on the board during the game, the remote view also rotates. … The remote player or watcher
  should keep the orientation. The same for the orientation buttons for the lobby view." A remote player with a seat
  already faced their seat (D-157); a remote board without one (a watcher, or a remote player between seats) followed
  the table's facing. It now stays upright (south), in the lobby and in a game, whatever the table's turn and facing
  buttons do. *Implementation (Claude):* `viewEdge()` in `board.js`; `scripts/e2e/watch.py` turns the table's game north
  and checks that the watcher's view does not turn.
- **D-284 · 2026-11-12 · Klaus** — **synth-game is installed like extra-games, and the website shows FM-1 Synth.**
  "The synth game is a new category of single player games — it's actually not really a game, but a good use of the
  touch screen. … that particular repository which is now public should be part of the normal installation process,
  just like extra-games. We want to mention the one player capability and add a section in the examples specifically
  for the Synth game." *Implementation (Claude):*
  - **Installation:** the packages' starter (`scripts/package/launch.ts`) and the Windows script download
    `klaushofrichter/synth-game` at every start, no sign-in, beside extra-games; the package manifest, the release
    notes, the three install guides and the local Docker files (`GAME_REPOS`) name it; the package smoke tests expect
    `fm1-synth`. The hosted service lists it since D-281; which tables get it stays a tick in the console.
  - **Website:** the games grid has FM-1 Synth (one player, from synth-game, a *Solo* filter) with its board and phone;
    the heading says "Nine games, a synthesizer, and room for yours"; the seats feature says 1 to 8 seats, one for a
    solo game (D-282); a showcase *Not every table needs a crowd* shows the FM-1 and the SMK-37 and credits
    [fm1-emu](https://github.com/joakimeriksson/fm1-emu) by Joakim Eriksson, the only link the page makes outside
    Klaus's repositories and skylar.technology (`tests/website.test.ts`). Pictures from synth-game's own browser check.
- **D-285 · 2026-11-12 · Klaus** — **The console's Refresh button for a game repository has a tooltip.** It says what
  it does: "Fetch owner/name@ref from GitHub now and pack its games again. Tables ticked for it get the new bundle when
  they next check in, after a running game. The service also does this every hour." *Implementation (Claude):*
  `refreshTip()` in `apps/cloud/public/admin.html`; `scripts/e2e/extra.py` reads the title.
- **D-286 · 2026-11-12 · Klaus** — **The board's pulldown list has a light green frame.** With FM-1 Synth's *Device to
  start with* the open list showed two brass borders, the list's frame around the chosen option's. Klaus: the frame
  shows that it is the board's own pulldown (D-248), so it stays, in light green (the board's jade); only the chosen
  option is brass. Every pulldown on the board: game settings, AI options, board settings. *Implementation (Claude):*
  `.pick-menu` in `board.css`.
- **D-287 · 2026-11-12 · Klaus** — **A game tile names its repository, and a private one has a red border.** "What
  does the word extra mean? … I would prefer to refer to the repo where this is included … We can give private repos
  a red border." The lobby's tile shows the repository's name (extra-games, synth-game, loopy-game, …) where it said
  *extra*, on a line of its own under the players that wraps like the rest of the tile (no tooltip and no "…": the
  board is a touchscreen), with "· private" for a private one; built-in games show none. A game from a private repository has a red border. Board settings › Versions
  say the same. *Implementation (Claude):*
  - **The service** asks GitHub whether a listed repository is private when it fetches it (`GET /repos/owner/name`
    with its token; nothing when it can't tell) and tells tables with each bundle (`private`).
  - **The packages' starter** writes `.sources.json` beside the games (each game's repository, private unless it is
    one of the public ones it always downloads); **a local table** names a clone's games by its folder (private
    unknown, so no red border).
  - The game list (`/api/v1/games`) has `repo` and `private`; the tile's class `private`.
  - Checks: `tests/extra-games.test.ts` (a private repository's games, `.sources.json`), `scripts/e2e/extra.py`
    (the tile's name and red border).
- **D-288 · 2026-11-12 · Klaus** — **Play from the board is refused when the game is full.** "With a player on the
  board … and I enable the dev setting Play from the board, it shows the dialog to enter the player name despite no
  room on the table. We should not show that onscreen deck and show an error message: Game is full, first remove a
  player." Switching *Play from the board* (D-175) on is refused with exactly that message when no seat is free and
  nobody at the table could move to the board; the board stays as it was. A person already at the table still may: the
  deck beside the board takes over their seat under their name, which needs no free seat. *Implementation (Claude):*
  `setDeveloper` in table.ts (code `board-deck-full`); `tests/board-deck.test.ts`.
- **D-289 · 2026-11-12 · Klaus** — **A local table's notice names every repository its games come from.** "Can we
  show also the games that we bring in from the current repos, or is that not determined?" The notice of D-251 listed
  only the clones on this computer. It now also lists, each with its branch, short commit and games:
  - **Games from the Game Table service**: the repositories configured there (and ticked for this table), as GitHub
    has them now; a newer commit comes when the service has it. They arrive a moment after the board starts, so the
    open notice fills in as they come; until then it says that the other games come from the service.
  - **Games downloaded from GitHub** when the table started (the packages' starter).
  Dismissing still lasts until the clones, the service or the downloaded repositories and branches change, not a new
  commit. *Implementation (Claude):* the game list (`/api/v1/games`) says how a game came (`via`: `service` or
  `download`) with `branch` and `commit`; the starter's `.sources.json` carries the branch and commit of each
  download. Checks: `tests/extra-games.test.ts`, `scripts/e2e/extra.py` (a local table paired with the service).
- **D-290 · 2026-11-12 · Klaus** — **A local table's notice shows versions, not commits.** "When we show the local or
  repository games at launch, we should show the version id, not the hash." Each game in the notice (D-251, D-289) has
  its version after its name (Coin Flip 2026.10.23.1); a repository line has its branch, and games-service the
  platform's version when the table has one (the packages; a clone runs as "dev", so none). No commit hashes. Board
  settings › Versions keep the commit for a clone, where a developer looks for it. *Implementation (Claude):*
  `localNoticeBody()` in `board.js`; the platform's version from `GET /version`. Check: `scripts/e2e/extra.py`.
- **D-291 · 2026-11-13 · Klaus** — **ge150pro-game is listed for tables.** "There is a new public repo for a ge150
  game. It should show in the games service when ready." `klaushofrichter/ge150pro-game@production` joins
  `deploy/game-repos.json` (D-098) beside the others. It brings one game, *GE150 Pro*
  (`ge150-pro`): remote control of a Mooer GE150 Pro guitar pedal on the table's computer (USB, WebHID in the board),
  for one player (`seatLayouts: [1]`, D-282), no AI players. Which tables get it stays a tick in the console (D-097).
  *Checked (Claude):* `production` at 039e7e0 (public) packs as the cloud packs it (`packRepoTarball`/`decodeBundle`): one game, 9
  files, 49 KB compressed; its largest file 110 KB; the id clashes with no built-in game and no game of the other
  repositories.
- **D-292 · 2026-11-14 · Klaus** — **The website shows GE150 Pro.** "Add the ge150 game to the landing page. Mention
  that this requires a GE150 Pro device, that it's for electric guitar players. Mention that the phone/deck is an
  example for a second screen usage." The games grid has *GE150 Pro* (one player, from ge150pro-game, in the *Solo*
  filter with FM-1 Synth; the last row is FM-1 Synth, GE150 Pro and Coin Flip at normal width, so no row has a gap), and
  a showcase *A second screen — For electric guitar players: GE150 Pro* after FM-1 Synth's: the pedal it needs (USB to
  the table's computer, firmware 2.1.2 or newer), the board as its editor, the phone as a second screen on the music
  stand (an example of a phone that is more than a hand of cards), one player, open source and unofficial (not
  affiliated with Mooer; trademarks named). Klaus: "Refer to the specific ge150 game repo": the section, its list and the
  card name `klaushofrichter/ge150pro-game`, linked where text can link. The games headline names the guitar pedal. *Implementation (Claude):*
  `home.html` (`solo` flag on a game, the `solo` filter, `ge150` source); the pictures `ge150-pro.webp`,
  `ge150-pro-phone.webp` (Rhythm) and `ge150-pro-phone-play.webp` are screenshots of the game's own browser check with
  its simulated pedal; the Play tab with six saved sounds on its quick slots ("this one is pretty empty", Klaus). Check: `scripts/e2e/website.py` (the Solo filter and the close-up's link).
- **D-293 · 2026-11-14 · Klaus** — **A simplify pass over the whole repository.** "Do a /simplify … on the whole
  games-service repository." Four reviews (reuse, simplification, efficiency, altitude); the contained findings are
  fixed, nothing a player sees changes:
  - **The table's files have an ETag** (size and change time): boards and phones ask on every load as before
    (`no-cache`) and get 304 while a file is unchanged, instead of downloading `board.js`, `deck.js` and every game's
    files again. Pages the table fills in (the board's and Play from the board's) are always sent.
  - **An AI's answer redraws the lobby only when the board showed it thinking or the game waited for it**; the move
    itself reaches the boards as a game message, so an AI move no longer draws the board twice.
  - **The board leaves its seats alone during a game** (they are hidden), instead of rebuilding them on every lobby
    message.
  - **A local table knows its own checkout** (`platform` on a checkout, by its path), not by the folder name
    "games-service": a clone in another folder no longer labels the built-in games as another repository's (D-287,
    D-289).
  - **The service's rate limits share one per-minute counter** (`perMinute()`: invite lookups, hellos, wrong codes), with
    one sweep and one prune; a stale comment about the sweep went.
  - Smaller: the console's two copy buttons share `copyWith()`; the board's `skipTimer` uses `api()` with a quiet 409;
    `LogStore.finish` reuses `saveInterrupted`; the move texts name a seat through one `who()`; two comments about
    `seatColors` say it is always empty since D-159.
  A review of the pass: the ETag also matches weak tags and lists of tags; the own checkout is compared as a path
  (Windows spells it two ways); a skip that can't reach the table says "Could not skip" again; the seats' dead "in a
  game" branch went.
  **Then a correctness review of the whole repository** (table server, board and phone, service, games and scripts),
  fixed here:
  - **Service:** a table's metrics are numbers only, so no table can put markup into the console (it could run script
    there); an access code's edit is checked whole before anything changes; a log upload checks its owner again once
    its body is there and drops nothing (the earlier copy, the oldest logs) until the new file is written; a heartbeat
    looks its table up again after its body, so a table deleted meanwhile is not written back or given a code.
  - **Table Host:** a socket message that is JSON but not an object (`null`) no longer crashes the host; a game's error
    in a timer step is logged instead of ending the process; Save and exit gives up when the game ended while it saved;
    a phone's hello checks for room before its player counts as back, and a remote player's newer window replaces
    their older one (one deck per player, D-133, also for remote players); a refused exchange leaves *Allow games
    without a player at the table* as it was.
  - **Board and phone:** a remote board's exchange QR code loads (the service worker routes `/qr.svg`); the Game
    Viewer's Awards and Results no longer vanish at the next lobby message; a remote board shows no Continue or Save
    and exit (only the table's board may), and a view-only one no End game, Play again, Back to lobby or seat layout;
    the Lobby window closes when the game ends meanwhile; an invite window closed while its invite was being made
    leaves no listener behind; a double tap on *Use this window* opens one connection, and an older socket's close no
    longer says "open in another window".
  - **Games:** Roulette accepts only its own bet types (`constructor` was one) and its AI no longer tops a spot up past
    the maximum; Hold'em asks nobody to call a big blind that went all-in for less than the small blind (heads-up),
    and after a short all-in, players who had already acted may call but not raise again.
  - **Scripts:** the table PC's kiosk reads its port from `kiosk.env` (`.env` is root's, it holds the key); the
    Windows starter keeps the saved private repositories when `-Repos` is given for one start.
  *Not fixed:* a game whose own `onSeatJoined`/`onSeatChanged` throws can leave a seat with a player but no phone (the
  table changes its players before asking the game); a conditional enum or bool setting in the board's form (no game
  has one yet).
  *Not done, larger than a cleanup (each its own change if wanted):* one route table for what a remote board may do
  (server and board each keep a list now); one place where a game's origin is set (`source`, `from`); a game list
  fetched only when it can change; one replay at game over for the check and the move list, and a kept replay for
  stepping in the Game Viewer; a sidecar file for log metadata; the service's disk usage from its own log sizes and
  heartbeats that write only what changed; shared server helpers and access-code rules between the table and the
  service; the starter asking GitHub whether a repository is private. *Kept as it is:* an empty name still gets
  "Player N" counted from the number at the table (D-148; the suggestion of D-244 counts from 1), as the tests pin.
- **D-294 · 2026-11-15 · Klaus** — **No context menu on the table's board.** With the touch monitor on a Debian 13 PC, a
  two-finger touch opened a context menu. The table's board (and *Play from the board*'s page) cancels the browser's
  `contextmenu` event, which a long press, a right click or a two-finger tap the system turns into a right click all
  raise: no menu opens over a game. Nothing on the board needs that menu (links have copy buttons). A remote board is
  the player's own browser and keeps its menu; the phone is unchanged. A menu drawn by the desktop itself (outside the
  browser) would need a setting on that PC; the kiosk of `deploy/table-pc` has no desktop. *Implementation (Claude):*
  `board.js`, `play.html`. Checks: `scripts/e2e/board_screen.py` (cancelled), `scripts/e2e/remote.py` (kept).
- **D-295 · 2026-11-15 · Klaus** — **Swipe through the games in the lobby, round and round.** "Enable a swipe left/right
  gesture to change the games … the next three, ideally with an animation … an endless carousel, wrapping around. We
  keep the groups of three. Honour the board orientation." A swipe across the game tiles turns the page of three:
  toward the left the next three, toward the right the three before. The tiles follow the finger; let go past a fifth
  of their width (at most 80 px) and the next page slides in from that side, short of it they spring back. The pages
  go round: after the last page comes the first, by a swipe or the arrows (which are never greyed out now); a dot jumps
  to its page and slides the same way. The groups stay as they were (the last may hold fewer than three). Left and
  right are the lobby's own however it is turned, at the table's front edge or on a remote board turned to its player:
  the finger's movement is taken back through the tiles' on-screen transform. A swipe never chooses the tile it starts
  on; a tap still does. On every board, the table's and remote ones (paging is only looking). No slide with *reduce
  motion*. *Implementation (Claude):* `turnPage()`, the swipe handlers and `localFrame()` in `board.js`; `.games`
  slide keyframes in `board.css`. Checks: `scripts/e2e/layout.py` (a swipe on a board facing west, across it no turn,
  round the ends); the paging helpers in `play.py` and `extra.py` go by the dots.
- **D-296 · 2026-11-15 · Klaus** — **The mouse pointer can be hidden in fullscreen.** For the touchscreen: "disable the
  pointer when on the touchscreen in Fullscreen … but we want to be able to see the cursor when there is no touch
  screen, so we need an escape from the invisible cursor (ESC)". Settings › Display has *Hide the mouse pointer in
  fullscreen* (On/Off) right under Fullscreen. On: the pointer is hidden while the board is fullscreen, nowhere else;
  Esc leaves fullscreen and the pointer is back. Off: in fullscreen the pointer shows as the usual arrow. The setting
  belongs to the screen, kept in its browser (`gametable.hidePointer`): it depends on whether that screen is touched.
  Inside *Play from the board* it covers the page around the board and the deck's frame, not the deck's own page.
  *Implementation (Claude):* `applyPointer()` in `board.js` (`cursor: none` for every element while fullscreen and
  on). Check: `scripts/e2e/board_screen.py`.
  - *2026-11-18, Klaus:* "The mouse pointer should also be hidden in fullscreen mode on the deck, if that is shown on
    the screen." With Play from the board, the deck's page beside the board follows the same setting (it was left
    out: the board reached its own page and the frame around both, not the deck's). Check: `scripts/e2e/board_deck.py`.
- **D-297 · 2026-11-15 · Klaus** — **A master volume for each screen.** "We also need a master volume control slider in
  the settings." Settings › Display has *Volume of this screen*, 0–100 %, under *Sound effects*. It scales everything
  the board page plays: the platform's sound effects, a game's own Web Audio (several games connect straight to the
  speakers, FM-1 Synth's emulator too) and its `<audio>`: one gain in front of the speakers of every audio context the
  page makes (the board wraps `AudioNode.connect`/`disconnect` for the speakers), and the volume of media elements.
  Kept per screen in its browser (`gametable.volume`), like the pointer: the table's speaker and a remote player's
  laptop want different levels. *Sound effects* On/Off stays the table's (D-092); phones keep the phone's volume. The
  slider's value is set after a redraw, not in the markup, so a lobby message never interrupts a drag.
  *Implementation (Claude):* `setMasterVolume()` in `board.js`. Check: `scripts/e2e/board_screen.py` (a constant
  signal rendered offline comes out at the slider's value).

- **D-298 · 2026-11-15 · Klaus** — **A screensaver for the board.** "A screensaver option for the board. It should be on
  one hour before starting and it can be turned off in the settings. This is not for the full screen, but for the board
  window. When an input happens, the timer is reset … a dark fade of the whole board, perhaps with a large digital clock
  slowly floating … It should not increase power draw." After an hour without input the board's window fades to black
  (3 s) and shows a large, dim clock with the date, drifting slowly and turning back at the edges (it also keeps a still
  picture off the screen). The next touch, click, key, wheel or mouse movement brings the board back at once, and that
  input does nothing else: the tap that wakes the board presses no button under it (a mouse wakes it as it moves, so a
  press within 0.7 s after is part of waking). A move in the game, from a phone or an AI player, counts as input too, so
  a game played on the phones never goes dark. Light on power: once black, the board underneath is not painted
  (`visibility: hidden`), and the clock moves a few pixels once a second, with no animation. Settings › Display ›
  *Screensaver*, on by default, kept per screen in its browser (`gametable.screensaver`) like the pointer and volume;
  also in a watcher's window. Not inside Play from the board, where input on the deck beside it is not seen. It covers
  the board's window only; the computer's own screen blanking is its own setting.
  *Implementation (Claude):* `scheduleSaver()`/`showSaver()` in `board.js`. Check: `scripts/e2e/screensaver.py` (the
  page's clock is run forward).

- **D-299 · 2026-11-16 · Klaus** — **Fullscreen comes back after Play from the board is switched.** "When the board is
  on Full Screen and we activate or deactivate the Play from the board option … we lose the fullscreen. I would like to
  keep full screen or re-establish fullscreen." Switching it moves the board to another page (`board/play.html` and back,
  D-175), and a browser leaves fullscreen on every page change and lets a page enter it only on a tap or a key, so it
  can't simply be kept. The page that leaves in fullscreen notes it for this browser tab (`sessionStorage`
  `gametable.refullscreen`); the new page shows "⛶ Tap to return to fullscreen", and the next tap or key, on the board or
  on the deck beside it, goes fullscreen again and does nothing else (the layout changes size under the finger). A
  browser started in kiosk mode keeps its fullscreen across pages and never needs the tap.
  *Implementation (Claude):* `noteFullscreenForNextPage()` and the hint in `board.js`, `refullscreen()` in `play.html`.
  Check: `scripts/e2e/board_deck.py` (on and off in fullscreen).

- **D-300 · 2026-11-16 · Klaus** — **The games section's heading names the games only.** "Remove the synth and ge150 from
  the title 'Nine games, a synthesizer, a guitar pedal, and room for yours.' The items should stay in the section
  itself." The heading on the website (`apps/cloud/public/home.html`, #games) is now "Nine games, and more, and room for yours."
  (Klaus: "We could say Nine games, and more, and room for yours");
  the lede still introduces synth-game and ge150pro-game, and their cards stay in the grid (D-292).

- **D-301 · 2026-11-16 · Klaus** — **The GE150 Pro card without its last line.** "In the landing page … remove 'From
  the repository klaushofrichter/ge150pro-game; unofficial, not affiliated with Mooer.'" The card's text on the website
  (`apps/cloud/public/home.html`) ends with "…runs a click while you play." The section's lede still links
  ge150pro-game (D-292, D-300).

- **D-302 · 2026-11-17 · Klaus** — **Games keep data on the table: a store offered by the Table Host.** "There is a
  growing need for games to store some preferences, e.g. the favorite presets … per game PC … not per authentication
  code. I am not in favor to use the games-service, because it creates dependencies, and we want to be able to run
  local games without the games-service … a generic service offered by the local board, which games can use. The
  lobby may add a window to manage the local stored data per game … delete it or export it." Until now GE150 Pro and
  Synth kept such things in a phone's browser, where they went with the phone.
  - **Where:** the Table Host, the program on the table's computer, keeps one JSON file per game in
    `<DATA_DIR>/game-data/<gameId>.json` (`game-data.ts`). No cloud service is involved; nothing is uploaded; it
    follows the board to another screen and outlives a browser's storage. Written whole (a temporary file, then
    renamed); a file that can't be read is set aside as `….broken-<time>` and the game starts without data.
  - **For games:** a manifest with `storage: true` gets `ctx.store` in `board.js` and `deck.js`: `get`, `set` (null
    removes), `keys`, `all`, `onChange`. Messages on a `store` channel of the table's socket, one entry at a time, so
    each fits a message also over a remote player's connection; a change is told to every board and phone.
  - **Shared store only** (Klaus: "let's do shared store only at this time; if there is a strong need, we may
    expand"): one per game and table, no per-player part.
  - **Phones can write** (Klaus): the table's board and the phones of players with a seat; a remote board reads only.
  - **JSON/text only, 256 KB a game** (Klaus: "we don't do audio and images … 256 KB seems plenty"): 64 entries, 48 KB
    an entry (a message is at most 64 KB, D-202).
  - **Never in the rules:** rules stay deterministic and replayable; what they need comes as an intent and is logged.
  - **Advanced › Game data** on the table's own board: the games that keep something (entries, size, last change;
    "not installed", "in use by the running game"), **Export** as a download named with the date and time for
    uniqueness (`gametable-<gameId>-YYYY-MM-DD-HHMMSS.json`; Klaus: storing it elsewhere is up to the operator),
    **Import** of such a file ("if we have Export, we might as well do Import"), which replaces that game's data after
    showing what the file holds, and **Delete** after asking. A running game's data is neither replaced nor deleted.
  - **Display choices** (`prefs`, D-088) are kept in the same file, so they survive a restart; they were in memory.
  - **Older tables:** games use `ctx.store?.` and do without where it is missing.
  - Migration of GE150 Pro's configurations and Synth's favourites is each game's own change, on top of this.
  *Implementation (Claude):* `apps/table-host/src/game-data.ts`, `Table.storeSet` and the `gameData…` methods,
  `/api/v1/game-data`, `gameStore()` in `board-kit.js`, `openGameData()` in `board.js`. Checks:
  `tests/game-data.test.ts`, `tests/remote.test.ts` (a remote board), `scripts/e2e/game_data.py` with the test games
  Keeper and Forgetful (`tests/fixtures/store-games`).

- **D-303 · 2026-11-17 · Klaus** — **A second simplify pass, over games-service and every game repository.** "Do a
  /simplify and /code-review over games-service and all *-game repos." Four reviewers (reuse, simplification,
  efficiency, right depth) read all seven repositories; the game repositories record their own part. Here, mostly in
  the game data code of D-302:
  - **Taken:** `Table.gameDataList`/`assertNotRunning` use the `playing` getter; `storeKeys`/`storeGet` read through
    `GameData.keys`/`get` instead of copying a game's whole store for one entry; the reader's check lives in
    `storeGame`, and `storeSet(key, value, playerId?)` takes the player the way the readers do; a burst of changes to
    a game's data is one file write, not one per change; `store.all()` asks for its entries together; the Game data
    window reloads when a game starts or ends and after an import or delete, not on every lobby message; the lobby
    swipe takes the board's turn and scale once per swipe, not on every pointer move; the board's per-screen settings
    (pointer, volume, view, screensaver) share `stored()`/`keep()`; leftovers in `tests/game-data.test.ts` and
    `scripts/e2e/game_data.py`.
  - **Left for later, each a change of its own:** one test harness for all game repositories (today a copy in each,
    reaching into the runtime); the phone layout rule (D-065) of the browser checks in `scripts/e2e/common.py`
    instead of six copies; one "swallow the rest of this tap" for the screensaver and the return to fullscreen;
    Roulette's 5.2 s spin stated once.
  - **Left as it is:** GE150 Pro's and Synth's "the table keeps it, the board brings it" code stays two copies (fifteen
    common lines, everything else is each game's own); the import checks its file twice (once per import).

- **D-304 · 2026-11-17 · Klaus** — **Fix what the code review of games-service and the game repositories found.** "Do
  a /simplify and /code-review over games-service and all *-game repos." Ten findings, all confirmed, all in code of
  the last three days; the games record their own part (GE150 Pro, Synth, Starforge).
  - **The screensaver came only once per page** (D-298): the timer that showed it was never cleared, so the next
    input did not start the hour anew. Checked now a second time in `screensaver.py`.
  - **"Tap to return to fullscreen" did nothing for a finger** (D-299): a browser takes a mouse press or a key as
    the person's doing, but a touch only when the finger lifts; asked on the touch itself, fullscreen was refused,
    silently, and the hint went. Now a finger asks on `pointerup` (the board and `play.html`), the hint stays until
    fullscreen has come, and `board_deck.py` taps with a finger, as at the table.
  - **A game's data read as empty when it could not be read** (D-302): `store.get`, `keys` and `all` now throw when
    the table gives no answer, so a game can't write its empty start over what the table keeps; the guide says so.
  - **A screen that was away kept its old copy:** changes are not replayed to a board or phone that reconnects, so
    the store forgets what it held on every new connection and tells the game to read again (`onChange` with key
    null).
  - **A screen was told of its own change**, against the guide ("another screen changed an entry"): a game answering
    a change with a change would go round in circles. The table no longer tells the sender.
  - **An imported file could bring more display choices than the board may set** (20 keys, the key's shape): they
    could never be changed again. The file is held to the same rule.
  - **The master volume replaced a game's own audio levels** (D-297) for `<audio>` and `<video>`: every element
    played at the slider's value. It now multiplies the level the game gave the element, as the Web Audio path does.
  - **Closed audio contexts were kept** by the master volume for the life of the page; they are dropped when closed.
  *Checks:* `tests/game-data.test.ts` (no echo to the sender, a file's display choices), `scripts/e2e/screensaver.py`,
  `board_deck.py`, `game_data.py`.

- **D-305 · 2026-11-17 · Klaus** — **One advisory is let through the dependency check, for a month.** On 2026-11-17
  GHSA-fc5q-39xc-vjpf (picomatch, high: a slow regular expression in glob patterns) was published with every version
  affected and no fixed one; `npm audit --audit-level=high` failed in every repository and stopped every pull request
  and release. It reaches us through the test tools only (vitest, vite), on our own patterns; nothing a table or the
  service runs has it (`npm audit --omit=dev` is clean). Asked whether to check the runtime dependencies only, to let
  this one advisory through, or to wait for a fix, Klaus chose: "Ignore this one advisory."
  - The test jobs run `scripts/npm-audit.mjs` instead of `npm audit --audit-level=high`: the same check, minus the
    advisories in `scripts/npm-audit-allow.json`. An entry has the advisory's id, why, and a date (`until`); after it
    the advisory blocks again, and an entry that is no longer found is reported for removal. Everything else at high
    severity blocks as before.
  - One list for all repositories: the game repositories run `.games-service/scripts/npm-audit.mjs` from the
    checkout their checks already make.
  - The entry ends on 2026-12-17. Take it out sooner when a fixed picomatch (or a vitest without it) is released.

- **D-306 · 2026-11-18 · Klaus** — **The settings windows scroll for a finger.** "The scrollbar for the Settings and
  Dev Settings is difficult to use with a touch screen. See the solution for the synth-game: it has a wider scrollbar
  for the selection of the firmware … 3x width, I think 2x is good enough … Also enable 2 finger scroll, which is
  intuitive." The board's windows that scroll (Settings, Advanced, Game data, and every other one drawn the same way)
  get:
  - **a bar of their own,** 28 px wide (the browser's was 14, the Synth's firmware window has 44), at the right edge
    inside the window, with a thumb to drag and a track to tap for a page; the browser's own bar is gone there, and
    the window makes room so that nothing lies under the bar (Done stays clear of it);
  - **the content follows the fingers:** one finger or two dragged across the window scroll it (two fingers: their
    middle), with a short run-on after a flick. The board is turned to an edge of the table, so the fingers' movement
    is taken into the window's own frame: facing north, the content still goes where the fingers go. A drag that
    starts on a button does not press it; a tap does. Sliders, pulldowns and text fields keep their own touch. A
    touchscreen that reaches the browser as a mouse drags the same way.
  - The mouse wheel and the keyboard scroll as before.
  It is one function for any element, `touchScroll()` in the board kit (with `localFrame()`, which the lobby's swipe
  used already), so games can use it; the Synth's own bar stays as it is for now ("that is not the main aim here").
  *Implementation (Claude):* `touchScroll()` in `shared/board-kit.js`, called from `setPanel()`; `.scroll-bar` in
  `shared/theme.css`. Check: `scripts/e2e/touch_scroll.py` (the bar's width and place, thumb and track, one finger,
  two fingers, a drag from a button, the slider, facing north).

  - *Fix, same day:* the browser's thin scrollbar still showed beside the wide one on the table (two bars): the
    board's own style for its windows (`.overlay .panel`, thin and brass, D-229) won over the kit's "none". The kit's
    rule is now `!important`, since a window with the kit's bar never wants the browser's too. *Check:*
    `scripts/e2e/touch_scroll.py` reads the window's computed `scrollbar-width` (the old check measured the width the
    browser's bar takes, which is nothing where bars overlay the content).
  - *2026-11-18, Klaus:* "Use the thicker scrollbar for the Awards and Results screen." Its body (`.stats-body`) gets
    the same bar and finger scrolling, also turned to another edge. Check: `scripts/e2e/play.py`.
  - *2026-11-18, Klaus:* "Check for any other window that shows on the board with a possible standard scrollbar.
    Also one/two finger scroll needs to be enabled. We don't need the thick scrollbar on the phone/deck but we need
    the scroll with the finger."
    - **Board:** everything of the platform that scrolls gets the bar and the fingers: every window (also those not
      filled with `setPanel`; `findScrollers()` in `board.js` looks when a window is drawn), the finished screen's
      results table, the game logs' list, step and raw data, and Live status's trace. A list inside a window takes
      the fingers while it has something to scroll; wider content also moves sideways.
    - **Deck:** no wide bar. A phone scrolls by touch on its own, unchanged. The deck beside the board (*Play from
      the board*) is on the table's touchscreen, where a finger may reach the browser as a mouse and scroll nothing:
      there a drag scrolls the list under it or the page (`deck.js`), except on what a game moves itself
      (`touch-action: none`), text fields and sliders. *(Claude's reading of "scroll with the finger" on the deck.)*
    - **Games' own boards** are their repositories' matter (`touchScroll` from the board kit); Traders' and GE150
      Pro's lists follow there.
    Check: `scripts/e2e/touch_scroll.py` (a list inside a window), `board_deck.py` (the deck), `play.py`.
- **D-307 · 2026-11-18 · Klaus** — **A phone remembers its player's name.** "Can we use on the phone/deck local storage
  for the player name? If the player sets a name on the phone, it should be stored. When the platform sends a name
  suggestion, and there is a local storage name existing, that name should be silently inserted. We do not store the
  proposed name ever (Player 1, Player 2, …)." And: "the player name would be specific to the phone, which is great."
  - **Kept:** the name a player types when joining, or sets with *Change name*, once the table has taken it and as
    the table has it (trimmed, cut to twelve characters): in that phone's browser (`localStorage`
    `gametable.name`), for that table's address.
  - **Never kept:** the table's proposal. A player who joins as "Player 2" without touching the field, or names
    themselves like one, leaves nothing on the phone; what was kept before stays.
  - **Used:** the join form starts with the kept name instead of "Player N", without saying so; the proposal that
    arrives a moment later does not replace it. The player can still change it. If someone else at the table has
    that name, the form says so, as for any taken name (D-148).
  - **Not for** a remote player's page (the invite page keeps their name already) nor the deck beside the board
    (D-175: that is the table's computer, not a player's phone).
  *Implementation (Claude):* `ownName` in `deck.js`. Check: `scripts/e2e/names.py`.
- **D-308 · 2026-11-20 · Klaus** — **FreeCell, a built-in solitaire played on the board.** "A new single player game, to
  be part of the built-in games, FreeCell Solitaire … including drag-n-drop of the cards. We don't need to show
  something on the deck, and the game is to be played on the board. We should only have solvable puzzles. A hint
  button is good, and we want Awards as we have for any game. This is an example of a single player game for the
  board. Handle the board rotation similar to the GE150 Pro game."
  - **The game** (`games/freecell`): one seat (layout 1, D-282), north or south; the whole board turns to the player.
    Four free cells, four foundations, eight columns, all cards open. A card or a run is dragged to its place (the
    places it may go light up; dropped elsewhere it slides back) or tapped to go where it fits best. Runs move as far
    as free cells and empty columns allow. Cards nobody needs go to the foundations by themselves, and all of them
    once every column is in order. Buttons: Undo (unlimited), Hint, Start again, Give up (the last two ask once more).
    Our own look, with the platform's felt and cards; no other FreeCell's design, numbering or scoring.
  - **Only deals that can be solved:** a deal is its number (1–999999, from the game's logged random stream, shown on
    the board). At the start a solver (`engine.ts`: best-first over single-card moves, the same answer every time)
    looks for a way within 20000 positions, about a third of a second at worst; a deal it finds no way through is
    passed over for the next number (about one in fifteen: most of those could be solved by a longer search, a few
    not at all).
  - **Hint:** the next move of the way the solver found, while the player follows it; otherwise the solver looks again
    from where the game stands (30000 positions). No way found: the game says so and suggests taking moves back. The
    search runs in the rules, so it is logged and replays as any move.
  - **The phone** only says that the game is on the board. Every move is a board intent (D-102), so a remote player's
    own board plays it too.
  - **Awards:** sixteen offered, those earned are listed (solved, no undo, no hint, within three or five minutes, few
    moves, few free cells, …). The platform dropped an award "every player holds"; with one player that was every
    award, so the rule now applies to games with two or more players.
  - **Not in this version:** statistics kept on the table.
  *Implementation (Claude):* `games/freecell/` (`engine.ts`, `rules.ts`, `board.js`, `board.css`, `deck.js`),
  `checkAward()` in `stats.ts`. Checks: `tests/freecell.test.ts`, `tests/statistics.test.ts`,
  `scripts/e2e/freecell.py` (drag, tap, undo, hints to a solved game, facing north, awards).
  - *2026-11-21, Klaus, after trying it:* "Looks ok. Please ship to production. Add it to the landing page as example
    for a single player game." The website's games show FreeCell (built in, under *Solo* too; no phone picture, the
    phone shows nothing of the game); the heading counts ten games. And: "The deck's results table has a horizontal
    scrollbar. We can remove it by eliminating the Player column" — the table has no Player column, and no Result
    column either (Claude: the headline says who and how it ended), so five columns fit a phone.
  - *2026-11-21, Klaus:* "In the game settings I would like to enter the seed for the game to repeat one. Use the
    onscreen keyboard for this entry. Entering a seed will end the current game, please ask for confirmation." The
    board's settings window (the gear) shows **Deal number** during a game of FreeCell: a tap opens the board's number
    pad (1–999999); another number asks "Play deal #N? The game that is on ends without a result", and then deals it,
    with moves, time, undos and hints from zero. A number the solver finds no way through is refused in words (the
    game deals only what can be solved). For that, a game's `settings()` also gets the board's `confirm(title, text,
    okLabel)`. Check: `scripts/e2e/freecell.py`, `tests/freecell.test.ts`.
- **D-309 · 2026-11-21 · Klaus** — **A phone with an old or wrong join code can type the current one.** "If someone
  uses an old code or a wrong code … we could show a friendly message on the deck indicating that the code is not
  current, and offer an entry field for the correct code … Message plus code field only, go ahead." Until now the
  phone showed the table's refusal and nothing to do (D-241). Now the deck says *This code is no longer current* (the
  table restarted or made a new code) and takes the code the board shows, typed: the letters and digits at the end of
  the address under the QR code, in capitals or not. A wrong entry is said under the field, which stays; the right
  one opens the page as the QR code would, on to the name. A page opened without any code asks the same way.
  - **No camera in the page** (asked, and left out): a page may open the camera only on a secure address, and the
    table is reached as `http://…` on the home network. A photo of the code read by a bundled library would work, but
    takes longer than the phone's own camera, which scans the board in one step; the page says to do that.
  *Implementation (Claude):* `renderCode()` in `deck.js`, on the seat check's 403. Check: `scripts/e2e/join_restart.py`.
- **D-310 · 2026-11-21 · Klaus** — **FreeCell: a house rule and six card designs, both kept on the table.**
  - **House rule** ("allow to take cards back from the foundations to the other stacks; default is on"): a
    foundation's top card may be dragged to a column (where it fits) or a free cell. It is a move like any other, and
    Undo returns it; nothing goes to the foundations by itself after that move, so the card stays where it was put.
    A switch in the board's settings (the gear) during a game, *Cards may be taken back from the foundations*; it
    holds for the deals that follow. The solver and the hint never use it. A card taken back counts for a new award,
    *Second Look*.
  - **Card designs** ("five other card designs, with the current one as the default … selectable on the deck, with
    preview, and changeable during the game"): *Classic* (the table's own), *Plain* (large, no serifs, no decoration),
    *Mosaic* (after a green-and-gold deck Klaus showed: geometric letters, gold-edged pips, tiled court cards),
    *Botanical* (after a flower deck: a hand-coloured flower for every rank, its name below), *Linea* (after a
    line-art deck: a colour for each suit, outlined pips, court cards as line drawings; blue and green are the
    "black" suits, pink and orange the red ones) and *Speakeasy* (after a twenties caricature deck: old paper, slab
    letters, sketched court cards). Our own drawings in those manners, no deck copied, no maker's name. The phone
    shows the six, each with a king, a queen, an ace and a seven; a tap changes the board at once.
  - **The pictures** (22: thirteen flowers, three court figures each for Mosaic, Linea and Speakeasy) were made with
    an image generator from Klaus's Higgsfield account, as he offered, then trimmed and shrunk
    (`games/freecell/assets/designs/`, 0.7 MB). Number cards are drawn by the page. In every design the rank and suit
    stand side by side in the card's top strip, which is all a column shows of a covered card.
  - **Kept on the table** ("stored in the game's storage"): the game's data (D-302) holds `design` (the phone writes
    it, the board hears of it) and `rules` (`{ takeBack }`, written by the board's switch; the playing board applies
    it to a new game before the first move).
  *Implementation (Claude):* `isFoundation()` and places 12–15 in `engine.ts`, the `rule` intent in `rules.ts`,
  `assets/cards.js` and `cards.css` (shared by board and phone), `deck.js`, `deck.css`. Checks:
  `tests/freecell.test.ts`, `scripts/e2e/freecell.py` (each design on the board, kept across a reload; a card taken
  back, undone, refused with the rule off).
  - *2026-11-22, Klaus:* "The Linea card faces are nice, but in FreeCell it is important to know if a card is red or
    black … change at least the top left card value colour …, and we can keep the remainder of the face as it is."
    Linea's corner (rank and suit) is plain red for hearts and diamonds and black for spades and clubs; the pip or
    the drawing below keeps its suit's colour (blue, pink, orange, green). *(Klaus wrote "red or green"; Claude took
    it as red and black, the two a FreeCell player tells apart, and said so.)* The website's picture of Linea is new.
- **D-311 · 2026-11-21 · Klaus** — **The website shows FreeCell's card designs.** "A section in the landing page showing
  these cards as 'customized card designs can be selected in FreeCell', and that users can ask their LLM to add more.
  Mention [the model] … Show the designs in a soft and smooth animation, either time based or synced with scrolling."
  A showcase under *Build* (`#cards`), after the two single-player ones: five cards of each design as a fan, the six
  in one place, fading and settling into each other every 3.8 s while the section is in view (time based: it also
  runs for a reader who has stopped scrolling). The designs' names below it are buttons: a tap shows that one and
  stops the round. With reduced motion nothing moves by itself. Beside it: chosen on the phone, kept by the table,
  "ask your AI for more", and how the pictures were made.
  - **The model named** is *GPT Image 2.6*, as the generator's service (Higgsfield) reported for every picture
    (`gpt_image_2_6`); the service itself is not named, as Klaus asked.
  - The fans are drawn by the game's own card module (`scripts/site-screenshots.py freecell`), with transparency, so
    the website's pictures cannot drift from the game's cards.
  *Implementation (Claude):* `home.html` (`#cards`, `.cards-stage`), `apps/cloud/public/site/freecell-cards-*.webp`.
  Check: `scripts/e2e/website.py`.
  - *2026-11-21, Klaus:* "Do the card transitions on a timer of perhaps 3 seconds when the decks of cards are in
    view. Start with the flowers, and remember where you have been in a session, so when someone comes again to the
    section, other decks are shown." Every 3 s (was 3.8), Botanical first; where the round stands is kept for the
    visit (`sessionStorage`, `gametable.site.cards`), so coming back to the section, by scrolling or after loading
    the page anew, goes on to the next deck at once instead of starting over.
- **D-312 · 2026-11-21 · Klaus** — **The website's developers' part is a page of its own, `/build`.** "The landing page
  gets a bit full and heavy … Yes, separate the developer section to a second page. I think we have navigation on the
  top." Measured first: the page loaded fast (first content in 0.4–0.9 s, no layout shift, smooth scrolling), but was
  25,600 px tall on a desktop and 41,900 px on a phone. So the split is for reading, not for speed.
  - **`/build`** holds everything under *For game developers*: the one-prompt story, the three steps, the demo game,
    the sling, FM-1 Synth, GE150 Pro, FreeCell's card designs, *Test and debug*, the documents. Its own title and
    description. **The landing page** keeps a short way in at `#build` (the heading, three cards, a button) and is
    about 30 % shorter (17,900 px and 28,700 px).
  - **The top bar** is the same on both: *Build a game* leads to `/build` and is marked there; the other entries lead
    to the landing page's sections from either page. The foot too.
  - **Old links** to a part that moved (`/#debug`, `/#showcase`, `/#cards`, …) are taken to `/build` with their
    anchor; `/#build` shows the way in.
  - **One source file.** Both pages are cut from `home.html` by the service (`sitePage()`): comments mark what is the
    landing page's only and what the developers' page's only; the styles, the top bar, the foot and the script are
    shared, and each part of the script looks for its own elements first. No second copy of the look to keep in step.
  - **With it:** the service sends its pages' text compressed (gzip) to browsers that take it: the landing page was
    150 KB of text sent as it is, about 40 KB compressed. And the card designs' first picture, far down the page, is
    no longer loaded with the first screen. The hero's count of games is ten (FreeCell).
  *Implementation (Claude):* `home.html`, `sitePage()` and `sendHtml()` in `apps/cloud/src/server.ts`. Checks:
  `tests/website.test.ts`, `scripts/e2e/website.py` (both pages at two widths, the top bar both ways, an old link).
  - *2026-11-21, Klaus:* "Check all links in the landing page, I think /build#about has no target? … Can we build a
    test that verifies that all clickable links have a valid target?" Four links in the foot (*The table*, *Game
    service*, *Game repositories*, *About*) were written for the landing page only and led nowhere from `/build`; they
    are `/#…` now. And every link is checked from now on:
    - **Within the website**, with every change: `scripts/e2e/website.py` asks the page as the browser has it (so
      links the script writes count too), on the landing page, `/build` and the terms, at both widths: the page a link
      leads to answers, and its `#place` exists there. `tests/website.test.ts` checks the same from the pages' text.
    - **To other websites**, by hand: `node scripts/check-site-links.mjs` asks each one. Not part of the checks a
      change must pass: they depend on other people's servers and the network (Cluster's rule: no merge past a flaky
      check). *(Claude: a weekly run of it could be added as a workflow that blocks nothing.)*
- **D-313 · 2026-11-21 · Klaus** — **The Linux guide says how to make a computer the table's own.** Klaus asked for
  his game PC (Debian 13) to log in by itself at power-on and after a reboot, never to lock or log out, and to have an
  icon on the desktop that starts the table in production. Cluster, which reaches that PC, did it with Klaus (the PC
  runs XFCE with LightDM, not the GNOME this session had assumed) and sent the steps that worked; they are in
  `docs/install/linux.md` under *A table of its own*. Nothing in the platform changed. The starter plays the
  `production` branch by default, so the icon needs no option for it.
  - *Follow-up, from Cluster's script on that PC:* the guide's kiosk script also covers three cases that broke a
    simpler one: the table failing to start (the script waited forever; it now stops and keeps the message on
    screen), a kiosk browser left from an earlier start (it took the new window's address, the script thought the
    browser had closed and stopped the fresh table; it is ended first), and the icon tapped while a table runs (only
    the board is shown again).
- **D-314 · 2026-11-21 · Klaus** — **The starter's `--repos all`.** Asked by Klaus in Cluster's session and passed on:
  the Game Table PC starts from a desktop icon with a fixed list of repositories (`--repos "traders-game loopy-game
  …"`), so a new game repository would be missed. `--repos all` asks GitHub, at every start, for the repositories of
  `klaushofrichter` the sign-in can read and takes those named `…-game` or `…-games` (the convention all of them
  follow: traders-game, loopy-game, starforge-game, ge150pro-game, synth-game, extra-games), without the archived
  ones and without the public ones every table has anyway.
  - **By name, not by content:** telling a game repository by its `games/` folder would mean downloading every
    repository of the account at each start. One that carries the name but has no games on the branch is left out
    with a line, and is not a failure (also not for `--smoke-test`, which fails only for repositories named).
  - **Without GitHub** (no sign-in, no network, `--no-update`): the game repositories downloaded before.
  - It is for this start, like every `--repos`: the saved list (the answer to the question) stays as it is.
  - **Not changed:** `ge150pro-game` is public but not among the repositories every table downloads (extra-games,
    synth-game, D-284): it needs a pedal. `--repos all` brings it; so does naming it.
  *Implementation (Claude):* `allGameRepos()`, `downloadedGameRepos()` in `scripts/package/launch.ts`, which now starts
  a table only when run as the program (`import.meta.main`), so its parts can be tested. Check:
  `tests/launcher.test.ts`. The packages on the release *local-table* have it once they are built again.
- **D-315 · 2026-11-21 · Klaus** — **Quit the table from its board.** "The Cluster agent configured kiosk mode, so we
  will need an 'exit game' in the developer options or some other way to get out of Chrome. Esc does not work
  anymore." A page cannot close a kiosk window it did not open, so the way out ends at the table itself:
  - **Advanced › This computer › Quit the table…**, on the table's own board (never a remote board), asked first
    ("Game Table stops on this computer…; the game that is on ends"). The table closes as on a stop signal (logs and
    data written) and its program ends; the board says *Game Table has quit*.
  - **Only where the table was started for it:** `TABLE_QUIT=1`, which the packages' starter sets. A hosted table, a
    Docker table and a developer's `node …/main.ts` don't offer it (`POST /quit` answers 409).
  - **The browser** is closed by whatever started it. On Klaus's table PC that is Cluster's start script: it starts
    the starter and the kiosk Chrome, and when either ends it ends the other (agreed with Cluster, which also saw no
    conflict with that PC's CI runners: they are containers, the table's program is not).
  - **Later, if wanted:** a `--kiosk` option of the starter that opens and closes the kiosk browser itself.
  *Implementation (Claude):* `onQuit` in `HostOptions`/`ServerOptions`, `canQuit` in the lobby state, `quitTable()` in
  `board.js`, `TABLE_QUIT` in `main.ts` and `launch.ts`. Checks: `tests/quit.test.ts`, `scripts/e2e/quit.py`.
- **D-316 · 2026-11-22 · Klaus** — **A table that logs in by itself reads its private repositories with a token of its
  own.** Found on the game PC, by Cluster and Klaus: with automatic login the desktop's keyring stays locked, the
  GitHub CLI keeps its sign-in there, and the start with `--repos all` hung ("Can not connect") until the keyring's
  password was typed. There the start script now exports `GH_TOKEN` from a fine-grained, read-only token (Contents:
  read, the private game repositories) kept in a file of mode 600; the starter has always taken `GH_TOKEN` first.
  - **The guide** (`docs/install/linux.md`, *A table of its own*) says how.
  - **The starter** no longer waits without end for the GitHub CLI: after 30 seconds it says that the keyring may be
    locked, names `GH_TOKEN`, and starts with the public games, as for any failed sign-in (D-265).
  *Implementation (Claude):* `githubToken()` in `scripts/package/launch.ts`. In the packages once they are built again.
- **D-317 · 2026-11-22 · Klaus** — **A browser that shows nothing but the board counts as full screen.** From the game
  PC, by Klaus through Cluster: in Chrome's kiosk mode the board did not hide the mouse pointer (D-296). The board
  took "full screen" to mean that the page had asked for it (`fullscreenElement`); a kiosk browser, an installed app
  or F11 fills the screen without the page asking. The board is full screen now when the page asked, when the
  browser's display mode says so, or when its window is exactly as large as the screen (a browser with tabs and an
  address bar never is).
  - **The pointer** hides there with the setting on, and shows in a window, as before.
  - **Settings › Fullscreen** says "on: this browser shows nothing but the board" there instead of offering a button
    that cannot leave it, and the pointer's row no longer promises Esc.
  - **"Tap to return to fullscreen"** (D-299) is not shown there: the board is full screen already.
  *Implementation (Claude):* `isFull()`, `browserFull()` in `board.js`. Check: `scripts/e2e/board_screen.py` (a window
  on a larger screen, then a screen exactly its size). The test browser's screen is its window unless told
  otherwise, so the checks that use Fullscreen (`board_deck.py`, `watch.py`) give it a larger one.
- **D-318 · 2026-11-22 · Klaus** — **"Hide the mouse pointer in fullscreen" is on to begin with.** "The option should
  be per default on in the settings." It was off (D-296) and had to be switched on once in every browser, as on the
  game PC's kiosk browser. A board in fullscreen is nearly always a touchscreen; in a window the pointer shows as
  ever, and Esc leaves fullscreen and brings it back. A browser where it was switched off stays off; one where it was
  never touched now hides the pointer in fullscreen.
  *Implementation (Claude):* `hidePointer` in `board.js`. Check: `scripts/e2e/board_screen.py`.
  *Superseded by D-319: off to begin with again.*
- **D-319 · 2026-11-22 · Klaus** — **The table's screen can be set at the start: `--screensaver N`, `--pointer on|off`,
  `--sound N`. "Hide the mouse pointer" is off to begin with again.** "I now want to default again to be Off, but we
  want to add command line options so that we can launch it the way it is used on the game PC … Setting these
  options does not save the value, we only save the values when changed manually in the app settings. Commandline
  options overwrite settings that may be stored, but the indicator on the settings page shows the actual setting."
  - **`--screensaver N`:** the screensaver (D-298) after N minutes without input; 0: none. **`--pointer off`** hides
    the pointer on the board and the deck beside it in fullscreen (D-296, D-317), **`--pointer on`** shows it (also
    yes/no, show/hide). **`--sound X`:** the volume of the screen (D-297) in percent, 0 silent, 100 full. **`--help`**
    lists every option and ends.
  - **For the table's own screen, for this start.** The values travel in the lobby state (`screen`), and the board
    takes them over what its browser keeps, without writing them there. A remote board is someone else's screen and
    does not take them.
  - **The settings show what holds**, and can change it. A change made on the board is saved as always, and holds
    for the rest of that start (a reload included: the board remembers which settings were changed in which start).
    The next start begins with its options again. Without an option, what the browser keeps decides, as before.
  - **The pointer shows to begin with** (as before D-318, which this replaces): a table with a touchscreen is started
    with `--pointer off`, so nothing has to be switched once per browser. A browser where the switch was set keeps
    it. Switching the screensaver on at a table started with `--screensaver 0` gives the usual hour.
  - **In the starter and the table host alike:** `game-table --pointer off`, `npm run table -- --pointer off`, or
    `TABLE_SCREENSAVER`, `TABLE_POINTER`, `TABLE_SOUND` in the environment (the command line wins). A value that can't
    be read stops the start with what the option needs.
  - **Documented:** the Options table of the three installation guides, the README's environment table, `--help`. A
    test keeps the starter's options, its help and the guides in step.
  *Implementation (Claude):* `apps/table-host/src/screen-options.ts`, `screen` in `TableConfig`/`LobbyState`,
  `applyStartOptions()` in `board.js`, `launch.ts`, `main.ts`. Checks: `tests/start-options.test.ts`,
  `scripts/e2e/start_options.py`, `scripts/e2e/board_screen.py`.
- **D-320 · 2026-11-23 · Klaus** — **The website has a page of questions and answers, `/faq`.** "I would like to add
  a FAQ page to the landing page, as separate page. It can be a long list for now, with three sections: Getting
  started, Developer Knowledge, Gameplay - for specific games." Klaus gave the first questions and their answers
  (whether a game service is needed, joining the existing one, a local installation, whether a real table is needed;
  changing the games, pull requests, a new game mentioned on the site), and left it to Claude to add what users and
  developers may ask.
  - **A third page from the same file** (D-312): `<!--faq-->…<!--/faq-->` in `home.html`, with the shared styles, top
    bar and foot. "FAQ" is in the top bar of all three pages, "Questions and answers" in the foot.
  - **One long list**, three groups with a link to each at the top; every question has its own anchor (`#faq-…`), so
    an answer can be linked.
  - **Contact is a GitHub issue**, as elsewhere on the site (access codes, game repositories): no e-mail address on
    the page.
  - **Added by Claude:** phones need no app, what it costs, start options; what a game is, games in your own
    repository, testing alone, which AI agent; an away player, FreeCell's solvable deals and card designs, how a card
    is played in Last Card. Klaus's "all games can be used with a single player and AI" reads "most games", since
    FreeCell has no AI players.
  - **"What are the requirements for a game?"** (Klaus, the same day): "The answer should actually be in Github.
    Summarizing: comply with the platform (mandatory), make it touch-screen enabled (no keyboard or mouse can to be
    used) and softer: provide AI Players to allow single player mode, provide Awards/Results, and possibly others."
    And: "Another requirement: provide a rules file that is shown on the deck." The developer guide has it as
    *What a game needs* (required: follow the platform, touch alone, an orientation that works ("right, the
    orientation needs to work"), the platform's buttons visible at all times ("Keep the Lobby button and the three buttons (rotate, game settings,
    dev setting) visible at all times"), rules for players in `how-to-play.md`; expected: AI players, drag and drop
    on the board ("Another soft requirement: do drag/drop on the board where possible"), results and awards,
    settings, tests), and the page's answer sums it up and
    links there. The table itself starts a game without the rules file (D-099); the requirement is the guide's.
  - **A fourth group, "How to, with examples"** (Klaus, the same day): "We can add a developer section for How to
    with game examples: push cards from the deck to the board → Last Card; look-and-feel customization → Mexican
    Train." Each answer names the game to read and the guide's part. Added by Claude: keeping a choice for the next
    game, and a game for one player on the board (both FreeCell).
  - **"Can I build a game that may be under copyright?"** (Klaus, the same day): "such games can not be in the
    public repository. If you build something that is not to be distributed, use a private repository." The answer
    adds that nothing on the page is legal advice.
  - **The developer guide is made for an AI agent, and "What tech stack is used?"** (Klaus, the same day): the answer
    on changing the games says that the guide is written for an AI agent to read; the new question names the stack
    and begins with "you don't need to code, your LLM will handle any coding."
  *Implementation (Claude):* `SITE_PAGES`, `sitePage()` in `apps/cloud/src/server.ts`; `home.html`. Checks:
  `tests/website.test.ts` (the page, its groups, every inner link has its place), `scripts/e2e/website.py` (both
  widths, links).
- **D-321 · 2026-11-23 · Klaus** — **A third simplify pass**, over what changed since D-303 (FreeCell, the wide
  scroll bars, the start options, the website's pages, the starter). "Do a /simplify and /code-review over the
  games-service and extra-games repositories." Four reviewers (reuse, simplification, efficiency, depth of the fix);
  extra-games had 28 changed lines and nothing to simplify.
  - **Done.** FreeCell's solver remembers its answers by position (the rules search again at every replay: the check
    at a game's end, a restored game, each step in the Game Viewer; 6–480 ms a search), and a second Hint where no way
    was found does not search again. The search's depth is a field of its nodes. FreeCell's drag uses the kit's
    `localFrame` instead of its own mapping; `rank`/`suit` come from `cards.js`; the retry for the design stops with
    the game; the clock writes only a changed text. `touchScroll` moves only its thumb while the content scrolls
    (it measured the whole bar on every scroll event), and a window not drawn anew is not measured again at every
    lobby message. `sitePage` takes its markers from `SITE_PAGES`; the outside link check knows `/faq`.
  - **Not done, on purpose.** FreeCell's own shuffle stays (the SDK's would change which cards a deal number gives).
    The phone keeps a renamed player's name at once *and* with the table's next message: the reviewer took the first
    for redundant, `scripts/e2e/names.py` showed it is not. `!important` on `.touch-scroll` stays: it also holds
    against a game's own scroll bar styles.
  - **Left for a decision** (each changes behaviour or is a larger rebuild): `touchScroll` watching its own element,
    so that scanning the windows for scrollers goes; one drag core shared by `touchScroll` and the deck beside the
    board; a game's `settings()` given its running game (four games keep a module-level `live` for it); settings
    remembered per game by the platform (FreeCell's house rule is applied by the board today); a `--kiosk` start
    option instead of guessing full screen from the window's size; the start options driven by one table; the
    website's pages as files of their own.
- **D-322 · 2026-11-23 · Klaus** — **The code review that followed D-321** (the same range) found four things, all
  fixed:
  1. **A tap after a finger scrolled a window could be lost.** `touchScroll` remembered "that was a drag" until the
     next click, but a finger's pan ends without one, and a press on a field (checkbox, pulldown, slider) or in a
     scroller inside left the mark standing: the first tap there was swallowed. The mark now goes with the next press.
  2. **A board left open across a restart of the table kept the old start's options** (D-319): a start without
     options said nothing, so the pointer, the volume and the screensaver of the start before stayed until a reload.
     The board now goes back to what its browser keeps before it takes the new start's options.
  3. **FreeCell's phone page** could go on asking for the card design every 3 s after the game was gone (the board's
     copy of this was fixed in D-321).
  4. **`--repos all`** kept GitHub's spelling of the owner while the public list and the folders on disk use lower
     case: with another spelling a public repository would have been taken for a private one. One spelling now.
  Checks: `scripts/e2e/touch_scroll.py` (the tap after a pan; it fails without the fix), `scripts/e2e/start_options.py`
  (the board stays open over two restarts), `tests/launcher.test.ts`. extra-games: nothing found in its 28 lines.
- **D-323 · 2026-11-23 · Klaus** — **Each page of the website is a file of its own, in one shared shell.** "The
  landing page should be separate for smaller size, but these should share a consistent look." Until now all three
  pages were cut from `home.html` (D-312, D-320), and each carried the styles and the script of the other two.
  Replaces D-312's "One source file".
  - **`apps/cloud/public/site-pages/`**: `shell.html` is what every page shares: the head, the styles of the one look
    (colours, type, buttons, section heads, top bar, PREVIEW sash, foot, reveal on scroll, their media queries), the
    top bar, the foot, and the script every page uses (reveal on scroll, the top bar, the light under the pointer, the
    copy buttons). `home.html`, `build.html` and `faq.html` each begin with a comment that names the title and the
    description, then the styles only that page uses, its `<main>`, and behind it what goes after the foot: its own
    script, and on the landing page the games' close-up. `home.html` in `public/` is gone.
  - **What moved to a page:** a style rule whose selectors can match on that page only, judged by the classes and ids
    in each page's markup and those its script sets. A rule that two pages use stays in the shell, and so does the
    shared look even where one page alone uses it today (`.btn`). The order within each sheet is the order it had.
    The script's parts went the same way; the questions and answers need none of their own.
  - **The top bar's links are one list** in `server.ts` (`SITE_NAV`): a place is `#x` on the landing page and `/#x`
    elsewhere, and the page itself is marked. Before, each page had its own hand-written copy.
  - **The service** puts shell and page together once and keeps the result until one of the two files changes
    (`sitePage()`), then fills in what a request decides (admin link, signed-out note, PREVIEW sash, version) as before.
  - **Sizes**, text / compressed (gzip), in bytes: `/` 120,526 / 31,924 → 102,435 / 27,958; `/build` 115,822 / 31,641
    → 66,179 / 19,891; `/faq` 96,306 / 26,111 → 29,502 / 9,854.
  - **The look is unchanged:** full-page pictures of the three pages at 1440 and 390 px before and after are the same
    pixel for pixel, and so is every computed style of every element at four widths, with and without reduced
    motion, and with the close-up, the filters, the lobby demo and the code tabs used.
  - **Not touched:** `/terms` stays a page of its own (`terms.html`, D-197) with its own short copy of the colours
    and type; it has no top bar links and no foot to share. One dead rule is kept as it was, with a note: a stray
    line before `.center-mini .cap` makes browsers drop that rule, and removing the line would change the lobby
    demo's caption.
  *Implementation (Claude):* `apps/cloud/public/site-pages/`; `SITE_PAGES`, `SITE_NAV`, `siteNav()`,
  `assembleSitePage()`, `sitePage()` in `apps/cloud/src/server.ts`. Checks: `tests/website.test.ts` (the same styles,
  foot and shared script on every page, the top bar's links per page, no page with another's parts, upper bounds for
  each page's size), `scripts/e2e/website.py`.
- **D-324 · 2026-11-23 · Klaus** — **`--kiosk`: the starter opens and closes the kiosk browser, and the board is told
  that it fills the screen.** "Ok to add --kiosk option." D-315 named it as a later step; D-321 found the board guessing
  full screen from a window exactly as large as the screen (D-317), a guess that made three browser checks fake a
  larger screen.
  - **The table says it.** `--kiosk` (or `TABLE_KIOSK=1`) travels with the start's options (`screen.kiosk`, D-319):
    the board then counts as full screen without having asked, hides the pointer with `--pointer off` and offers no
    Fullscreen button. A browser's own full screen (F11, an installed app) is still read from the display mode. The
    window's size is no sign any more. Like the other start options: for the table's own screen, not a remote board.
  - **The starter opens the browser** with `--kiosk`: Chrome, Chromium or Edge (the first found; `GAME_TABLE_BROWSER`
    names another), in kiosk mode, with a profile of its own in the table's folder (`kiosk-browser`). The two belong
    together: the browser closes when the table ends (Quit the table, Ctrl+C), and the table ends when the browser is
    closed (Alt+F4). A kiosk browser left from a start that was cut off is ended first. Without such a browser, or
    without an active desktop, the board opens as usual and the starter says so.
  - **The Linux guide's start script goes**: its icon runs `game-table --kiosk --repos all --pointer off`.
  - **A kiosk browser started another way** (a script of one's own, as on the game PC until now) is no longer taken
    for full screen by itself: start the table with `--kiosk` (with `--no-open` if the script opens the browser).
  *Implementation (Claude):* `kiosk` in `screen-options.ts`, `browserFull()` in `board.js` (`coversScreen` and its
  `resize` listener are gone), `kioskBrowser()`, `kioskArgs()`, `openKiosk()` in `launch.ts`. Checks:
  `tests/start-options.test.ts`, `scripts/e2e/start_options.py` (a table started with `TABLE_KIOSK=1`; a window as
  large as its screen is no kiosk), and by hand with a stand-in browser: started with the board's address, ended by
  Quit the table, and the table ended when the browser was closed.
- **D-325 · 2026-11-23 · Klaus** — **A game's settings are remembered by the platform, with the game's data.**
  "Settings should be remembered persistently using the game platform's storage." D-321 had found FreeCell's board
  applying the kept house rule itself, by an intent before the first move.
  - **What:** the settings of the manifest a game was last started with on this table. The next time the game is
    chosen it begins with them; settings given with the choice win. Kept in the game's data file beside its display
    choices (`settings`, D-302), so they outlast a restart, travel with an export, and go with *Delete* in the Game
    data window.
  - **Not kept:** a setting with `"random": true` (a seed, drawn anew for every game). Kept settings that fit the game
    no longer (another version of it) are let go without a fuss.
  - **Changed during a game:** `POST /game/settings/remember` keeps settings of the manifest that a game lets change
    while it runs; a board's `settings()` gets it as `remember(patch)`. Checked like any setting.
  - **FreeCell:** *Cards may be taken back from the foundations* is a manifest setting (on to begin with), shown in the
    lobby; the switch in the settings window during the game stays (D-310), acts by the `rule` intent and asks the
    table to remember. The board's `applyKeptRule` and the `rules` entry in the game's data are gone; a table that
    had switched the rule off there starts with it on once.
  *Implementation (Claude):* `settings` in `GameDataFile`, `GameData.settings()`/`setSettings()`, `selectGame`,
  `rememberSettings`, `rememberGameSettings` in `table.ts`. Checks: `tests/remembered-settings.test.ts`,
  `scripts/e2e/freecell.py`.
- **D-326 · 2026-11-23 · Klaus** — **The settings window asks the running game for its items.** "Ok, do this
  optimization, but for all games for consistency. Make a note in the README if this is relevant for future game
  development. We may add a section about how to handle game platform and game specific settings. I believe that does
  not apply for the DevSettings."
  - **Before:** the board called `settings()` exported by the game's module, which is not the game that runs: it had no
    view, no way to act and no store. FreeCell, Backgammon, GE150 Pro and FM-1 Synth each kept their running game in a
    file-level variable for it.
  - **Now:** the object `mount` returns may have `settings({ info, setPrefs, confirm, remember })`, and the board asks
    it first. The module's export is still asked when no game is mounted, so nothing breaks; a table with an older
    platform asks only the export.
  - **An item may name a manifest setting** (`setting: "key"`): the locked row of that setting is then left out during
    the game, since the item is its control.
  - **All four games** move their items to the running game and drop the variable: FreeCell here, the three others in
    their repositories once tables have this platform (a table with an older one would show none of their items).
  - **Documented:** the developer guide's new part *Settings: the table's and the game's* (the table's settings, the
    game's manifest settings, the game's own items; where each is kept; the developer settings are the platform's
    alone), and a pointer at the top of the README.
  *Implementation (Claude):* `openSettings()` in `board.js`; `games/freecell/board.js`. Checks:
  `scripts/e2e/freecell.py` (the house rule's switch, the deal number), `scripts/e2e/play.py` settings.
- **D-327 · 2026-11-23 · Klaus** — **Three consolidations from D-321**, "OK with the three suggested consolidations."
  1. **`touchScroll` looks after its own element.** It watches the element it was called for, puts its bar back when
     the content was drawn anew and measures again when the content changes; one call lasts the element's life. The
     board still looks for new scrollers in its windows, but sets each up once and no longer measures all of them at
     every change in any window. (The room for the bar stays where it was, in each window's styles: moving it into
     the kit would change the look of games in other repositories that use `touchScroll`.)
  2. **One set of rules for a drag and a tap.** The kit's scroller and the deck beside the board (D-306) each had
     their own copy of how far a press may wander and still be a tap, what keeps its own touch (text fields, sliders,
     pulldowns), and the click swallowed after a drag. They are the kit's now (`SCROLL_SLACK`, `OWN_TOUCH`,
     `noTapAfterDrag`), used by both. The two scrollers stay two: one is an element with a bar, fingers, a fling and a
     turned board; the other finds whatever scrolls under a mouse on a page.
  3. **The start options from one list.** `SCREEN_OPTIONS` in `screen-options.ts` names each option once (its name,
     its environment variable, how its text is read); the table host, the starter and the test of the guides go by
     it. On the board, `screenSettings` holds for each setting what the browser keeps, what a start sets and how it
     shows; one loop applies a start. Another option is one line in each.
  Checks: `scripts/e2e/touch_scroll.py`, `board_deck.py`, `start_options.py`, `screensaver.py`, `freecell.py`,
  `viewer.py`; `tests/start-options.test.ts`.
- **D-328 · 2026-11-25 · Klaus** — **The phones at the table rest with the board.** "When the game board enters
  screensaver mode, and there are connected decks (phones), these should also show a screensaver: a similar clock,
  moving around, plus the notice that the board is in screensaver mode. When touching the deck, the phone screensaver
  goes away, but the board screensaver stays on, and the phone goes again into screensaver mode after a minute. When
  the board screensaver goes away, the phone screensavers should also go away."
  - **The board says it.** The table's own board tells the table when its screensaver (D-298) starts and ends
    (`POST /board/resting`); the lobby state carries `boardResting` to the phones. A board that was reloaded while the
    table thought it rested says it rests no more; when the table's last own board goes, it rests no more either. A
    remote board is someone's own screen and says nothing.
  - **The phone:** black, with a dim clock and the date drifting slowly across it (a few pixels a second, light on the
    battery) and the line "The board is resting. Touch the board to wake it, or this phone to use it." A touch wakes
    the phone only: the board stays dark, and the touch presses nothing under it. After a minute without a touch or a
    scroll, while the board still rests, the phone rests again. When the board wakes, every phone does.
  - **Not:** a remote player's phone (not at the table) and the deck beside the board (it is on the board's screen).
  - The phone's own screen lock is the phone's: a page cannot keep it on or turn it off.
  *Implementation (Claude):* `setBoardResting` in `table.ts`, `boardResting` in the lobby state, `tellResting()` in
  `board.js`, `phoneRests()` in `deck.js`, `#phone-rest` in `deck.css`. Checks: `tests/board-resting.test.ts`,
  `scripts/e2e/screensaver.py`.
- **D-329 · 2026-11-27 · Klaus** — **A page on building the table, `/build-the-table`, not linked yet.** "We now have
  a game table, mostly ready. I would like to prepare an extra page on the landing site that discusses how to build the
  table. Please prepare the page, but don't link it yet. The page will have a photo gallery (perhaps 10 pictures) …
  descriptions come later. We also replace the pics. We want to build a construction guide, and tool guide (what tools
  are needed). There is a component list, with links to Amazon - we are going to use links that link to Amazon as
  affiliate/partner link, so that we earn a bit. A disclaimer about that is needed."
  - **The page** (`site-pages/table.html`, one more file in the shared shell, D-323): a gallery of ten places (three
    photos of the table now, the rest "Photo to come"; captions empty until written; a photo opens large), the parts
    with a column for the shop link ("link to come" for now), the tools, the construction steps in outline (marked
    Draft: measurements and step photos to come), and the software (the package and the Linux guide's *A table of its
    own*, `--kiosk`).
  - **Not linked:** served at `/build-the-table` but in neither the top bar nor the foot nor any page, and marked
    `noindex` for search engines until it is linked (`SITE_UNLISTED`). Linking it later: add it to `SITE_NAV` or the
    foot, and drop the `noindex` line.
  - **Affiliate links:** a disclosure beside the parts list with the wording Amazon's Associates programme asks for
    ("as an Amazon Associate we earn from qualifying purchases"); each Amazon link is to carry `rel="sponsored
    noopener"` and open in a new tab (the test checks both). Which programme account and tag go into the links is
    Klaus's to give.
  - **Photos:** made smaller for the web (1600 px and 640 px WebP, `site/table-build-*.webp`), without the camera's
    metadata (place, device).
  Checks: `tests/website.test.ts` (served, unlinked, `noindex`, the disclosure, Amazon links marked, ten gallery
  places), `scripts/e2e/website.py`, and a look at 1440 and 390 px.
- **D-330 · 2026-11-27 · Klaus** — **The table page: the photos in a stack, and a banner.** "I would like the
  pictures in a stack with left/right navigation and swipe. We should have one of the pics as banner or hero image.
  Perhaps 1/2 height, I provide it later, you can put one of the existing pics in."
  - **The stack:** one photo at a time, as large as the column (4:3), with arrows left and right, dots to jump to
    one, "3 / 10", and the caption under it. A swipe moves the photo with the finger; past a fifth of its width, or a
    quick flick, it goes on, else it springs back (a short nudge stays). At the ends the photo gives a little and
    springs back. A swipe opens nothing; a tap opens the photo large, where the arrow keys go on too. The arrow keys
    work on the stack when it has the focus. A vertical drag scrolls the page as usual.
  - **The banner:** one photo across the page, half the window's height (at least 280 px), darker under the top bar so
    its links read, fading into the page below. The table from above for now; Klaus gives the real one later.
  - The smaller copies of the photos (D-329) are gone: the stack shows the large ones.
  Checks: `tests/website.test.ts`; by hand at 1440 and 390 px: arrows, a swipe, a short nudge, the dots, the large view
  and its keys.
- **D-331 · 2026-11-28 · Klaus** — **The table page's shop links carry the Amazon Associates tracking ID
  `game-table-20`.** "I now have a Amazon associate Store ID: klaushofricht-20", then: "I created a new tracking ID
  game-table-20 which I would like to use." The store (`klaushofricht-20`) is the account; a tracking ID is the `tag`
  in a link, and Amazon's reports are split by it, so the table page's earnings show apart. A link to a part is
  `https://www.amazon.com/dp/<ASIN>?tag=game-table-20` (or an `amzn.to` short link made with that ID in SiteStripe),
  with `rel="sponsored noopener noreferrer"` and `target="_blank"`; the page keeps an example in a comment above the
  parts list. `tests/website.test.ts` refuses an Amazon link without the ID, the rel or the new tab. The disclosure
  (D-329) stays beside the list. Neither ID is a secret: it is in every link. The parts Klaus named, with their
  links: the touchscreen (HP E24t G5), the mini PC (C3) and a second Samsung 8 GB memory module for it (16 GB in all), the table (Little Tree, 39 inches), adhesive rubber strips,
  the desk power grommet, a power strip, the USB volume knob (DROK), and right-angle DisplayPort, USB-B and IEC power
  adapters. The tools, with links: a RYOBI ONE+ HP compact router and a 24-piece bit set, a RYOBI ONE+ HP oscillating
  multi-tool, a Bosch 1191VSRK hammer drill, a Freud 1-1/2 inch Forstner bit and a LIBRATON set of files (the steps now say router, multi-tool
  and Forstner bit instead of the jigsaw and hole saws first guessed). Still to come: the aluminium trim, the phone stand, the screen's supports, cable clips. No product
  pictures from Amazon: its terms allow its images only through its own link tools; photos of our own parts instead.
  The software section lists the table computer's setup, from Cluster's inventory of the game PC (2026-11-28): Debian
  13 with XFCE and LightDM, automatic login and power-on after a power cut, no lock or sleep, single-tap icons and
  `game-table --kiosk`, Chrome from Google, `onboard` as the on-screen keyboard, the read-only GitHub token in a file,
  sound over DisplayPort, network, unattended security updates and SSH. Left out: the PC's other jobs, and anything
  secret or naming the house's network.
  Klaus, the same day: the mini PC is the one bought by that link (the page keeps its Amazon name; it may be sold
  under another brand, as Cluster read it), with a second 8 GB module for 16 GB; the DROK knob works plug and play;
  the sound comes from a Dell AC511 USB soundbar inside the table (added with its link). A fourth photo shows the
  table from underneath.
  And: the monitor's back cover is off, for air and so that two wooden bars across its back carry it in the middle;
  the rubber strips level the screen's edges with the top (the page says so, in the parts and the steps).
  And (Klaus): the opening is stepped — a screen-size pocket routed from the top down to a 1/8-inch rim, and a smaller
  opening from below that leaves a 1-inch ledge; the bars keep the weight off the ledge alone, and the rubber strips
  make up for the screen's narrower frame at left and right and make the bars carry. The table comes square with a
  two-half top; one half is used, two rails are shortened, and the Forstner bit drills their fresh ends for the legs.
  The top is a thin wood layer over a pressed wood-fibre core: stable and heavy, easy to rout, fine-tuned with the
  oscillating tool.
  The outlet's opening: a drilled pilot hole, then routed from the outside. The knob: a pocket routed from the inside
  for the unit, a small hole for its LED and shaft, and the detachable knob put on from the outside.
  The top is nearly as thick as the screen and the side panels are wide, so everything fits inside the table. The
  aluminium frame is sawn, filed by hand to 45 degrees, hot-glued (a RYOBI ONE+ glue gun; its link once Klaus names the
  model), and wide enough to hide an uneven cut.
  The glue gun is the RYOBI ONE+ P307 (B09MDLTYFX).
  The aluminium trim is 1/2 inch wide, from Home Depot. The knob's small hole is drilled with a Kreg KDG-6000 drilling
  guide, linked to Home Depot as a plain link (not an affiliate link, so not marked sponsored).
  Measurements (Klaus): the table is 39 1/2 by 19 3/4 inches and 30 inches high (to be shortened a little later); the
  top is 1 inch thick; the side panels are 4 1/2 inches high. The Bluetooth keyboard note is left out: the page says
  what is there, not what didn't work.
  Notes on choosing the parts (Klaus), under the parts list: the screen's size (24 inches; four players comfortable,
  six just fit, eight tight), its viewing angles face up (ours fades from top and bottom; OLED may do better), Full HD
  versus 4K, the back cover (HP's maintenance manual, linked plainly; the menu-button board lies on the computer), and
  the power button reached with a toothpick; the computer's fan (a fanless one is better but about twice the price);
  the outlet, the phone stand and the volume knob are optional, the knob recommended. The "Cut the opening" step says
  what the rim is: about 1/8 inch thick and 1 inch wide, carrying the screen on the rubber strips, stable thanks to the
  top's firm surface layer.
  Correction (Klaus): the top's surface is a thin wood-look-alike layer, not real wood; the page says so.
  Correction (Klaus, through Cluster): the opening is cut the other way round — first the smaller opening from below,
  right through, with a jig saw (RYOBI ONE+ HP PBLJS01, B09K5SKV61, now in the tools); then the router widens it from
  the top to the screen's size, leaving the 1-inch rim at the bottom. "Mark the opening" draws the smaller opening on
  the underside and the screen's outline on the top.
  The jig saw also cuts the two shortened rails (Klaus, through Cluster); the step and the tools say so.
- **D-332 · 2026-11-28 · Klaus** — **The table page's photos: Klaus's own, fourteen of them.** "I have new pictures.
  You can remove the pictures that are in the current carousel, but keep the hero. These are more pictures than
  planned, but for now put them all in."
  - The carousel holds fourteen photos (`/site/table-photo-01.webp` … `-14`), in the order Klaus sent them; the
    earlier `table-build-2..4` go, and `table-build-1` stays as the banner only.
  - Photos of every shape show whole in the carousel (contained on the dark ground, not cropped to 4:3).
  - WebP, 1280 px wide as sent, without their metadata (no place or camera details). Captions come from Klaus later;
    the alt texts say what each shows.
- **D-333 · 2026-11-28 · Klaus** — **The table page goes on the site: linked, its photos sorted, and no more
  PREVIEW / DRAFT.** Klaus, through Cluster's session, five changes:
  1. The carousel starts with photo 5 (the table from its end); photo 9 goes, page and file. Thirteen photos.
  2. The phone stand has its shop link (B07DBXZZN3, with the tracking ID, sponsored).
  3. The cable clips' "link to come" goes; the spot stays empty.
  4. "Remove the Preview/Draft badge from all pages": the PREVIEW / DRAFT sash (D-177) is off by default
     (`PREVIEW_BANNER=1` brings it back; the browser check turns it on to keep its place checked), and the table
     page's steps lose their "Draft" label (their note on what is still to come stays). The landing page's "In the
     workshop" tag goes with it, and its table section no longer says the guide comes "in a few weeks".
  5. "Build the table" is linked from the top bar (after "The table"), the landing page's table section (a button)
     and the foot (under Build). `SITE_UNLISTED` is empty.
  6. "Search engines can see the pages now": the table page's `noindex` goes; no other page had one. The site has
     no `robots.txt` (404, so nothing is blocked) and no sitemap, and none is added.
  7. The landing page's table section names the table's software as it is: Debian 13 and Game Table in kiosk mode
     (it said "Debian 12, Docker and a kiosk browser"; the table runs the app with `--kiosk`, no Docker). The table
     PC kit's own README, a Docker set-up, keeps its Debian 12 recommendation.
- **D-334 · 2026-11-28 · Klaus** — **A review of everything the site publishes, and the terms for the shop links.**
  Klaus: "review all public files for correctness and consistency". Three reviewers read the website's pages, the
  terms, the invite page, `llms.txt`, the developer guide, the local runbook and the install guides against the code;
  what they found, checked, is fixed here.
  - **Terms** (dated 28 November 2026): "no tracking across sites" becomes "Game Table itself does no tracking
    across sites", and a new section *Links to shops* says the Amazon links are affiliate links, that the shop's own
    terms, privacy policy and cookies apply there, and that Amazon reports only which purchases qualified.
  - **The table page:** the mini PC is an ORIGIMAGIC with an AMD Ryzen 5 3501U (4 cores, 8 threads; Cluster read it
    on the table; the shop's listing names an Intel processor); the table's height says that shorter legs make a
    coffee table and help the screen's colours (Klaus), and the screen's viewing-angle note points there; the
    support bars are screwed to the table's rails (not "the frame", which also meant the trim and the bezel); the
    tools add a straight edge and drill bits, and the hacksaw cuts the trim to length (no mitre box: the corners are
    filed); the last step no longer lays the screen in twice; a stale "not linked yet" comment goes.
  - **The landing page:** AI players for every game *for several players* (FreeCell, FM-1 Synth and GE150 Pro have
    none); Chess's clocks "from bullet to 30 minutes"; a seat sits *along* an edge; access codes also for a month;
    330+ decision records; Backgammon matches *of up to* 100 points; the table PC kit offered as "Prefer Docker?"
    (Debian 12), since the table itself runs Game Table in kiosk mode.
  - **Words of the glossary:** a player's phone is their own (private) screen, not their "hand"; the end-of-game
    window is *Awards and Results*; "hand the seat to an AI player", not "swap"; the invite page promises "your own
    phone screen", not cards. The FAQ's "the board's settings" stays: that is the board's menu's name.
  - **The guides:** the Linux guide creates the start script that reads the table's GitHub token and points the
    icon at it; the runbook names synth-game beside extra-games as the default repositories, lists FreeCell among
    the built-in games, says **Rules** on the phones, and *Developer settings*; the developer guide says a game
    without `how-to-play.md` shows no Rules button, that only the table's own rule hands a seat to an AI after a
    time, that `touchScroll()` is called once, lists the `number` item, links the runbook and guides by absolute
    URLs (its relative links broke on the website's copy), and says settings and Awards and Results; one menu path,
    *Advanced › This computer › Quit the table…*, in all three install guides; the glossary's seat layouts include 1.
- **D-335 · 2026-11-29 · Claude** — **The coin flip check waits for the third spin instead of sleeping.** Release #465's
  required `e2e` failed in the local Docker runbook's step: the board had played `coin-spin` twice, not three times,
  1.5 s after the last picks. The check slept a fixed time; on a slow runner the last pick, its flip and the sound can
  take longer. It now polls up to 15 s for the third spin and the landings, then asserts exactly three spins as
  before, so a spin that never comes (the D-092 bug) still fails. Not related to that release's text changes: the
  runbook step runs the same commands. Check: `scripts/e2e/play.py coinflip`.
- **D-336 · 2026-11-29 · Claude** — **The game-data check expects a reset connection across its restart.** Release
  #465's `e2e` failed in `scripts/e2e/game_data.py`: the check restarts the table under the open board and phone and
  already ignores the refused connections and dropped sockets that causes, but a request still in flight when the
  table stopped was reset instead (`net::ERR_CONNECTION_RESET`). That message joins the expected ones for this
  check's pages only; any other browser error still fails it.
- **D-337 · 2026-11-29 · Klaus** — **The table page's parts list stays short: the table's height moves to the notes.**
  "This is too much text for the parts section. Move the discussion about shortening the legs to the section below
  where we discuss the screen in a new table section." The Table row keeps its measurements (30 inches high); a new
  note *The table*, after *The screen*, says that shorter legs make a coffee table and help the screen's colours, and
  the screen's viewing-angle note points to it.
- **D-338 · 2026-11-29 · Klaus** — **The kiosk browser doesn't zoom.** "The board's Chrome window on the game PC
  responds to a 2-finger pinch and stretch, so it can be resized. Is there a Chrome kiosk setting to prevent that? We
  still need to support multi-touch." `--kiosk` (D-324) now starts the browser with `--disable-pinch` (pinch zoom
  off; touch events still reach the page, so two-finger gestures in games keep working) and
  `--overscroll-history-navigation=0` (a sideways swipe doesn't go back a page). Only the kiosk browser the starter
  opens; a board in someone's own browser is unchanged. Check: `tests/start-options.test.ts`.
- **D-339 · 2026-11-29 · Klaus** — **The starter names a repository's games and versions, not its commit.** "The
  startup script for the table on the game PC shows when it loads additional repositories. The hash is shown. Can we
  show instead the version string?" A repository has no version of its own; its games do (calendar versions). So
  the line for each repository it downloads now reads `owner/repo (branch): chess 2026.11.23.1, liars-dice
  2026.11.28.1, …` (test games left out), instead of `owner/repo (branch) at <commit>`. `--version` still lists every
  game with its commit. Check: `tests/start-options.test.ts`.
- **D-340 · 2026-11-29 · Claude** — **Approving a table twice in the console is no error.** Cluster, after Klaus approved
  the game PC's online table: a red "not found" showed right under the approval and worried him. The approval had
  worked; a second submit (Enter and a click) went out with the box already emptied, and an empty code matched no
  route. Now the console sends one approval at a time (the button waits for the answer), asks for the code when the
  box is empty, and ignores spaces and dashes in it; the service answers a code whose table is approved already with
  "approved already" (200, `already: true`, the table's name) and a malformed code with what a pairing code is (400).
  Also: the README says the packaged `game-table` starter takes an access code only as `--code` (it ignores
  `TABLE_CODE` in its environment), as Cluster found on the game PC. Check: `tests/cloud.test.ts`.
- **D-341 · 2026-11-29 · Klaus** — **Timeouts on every job and on the long steps.** "Timeouts on the tests": a hung
  job now fails in reasonable time instead of running for GitHub's default six hours. Every job in
  `.github/workflows/` has a `timeout-minutes` of about 2–3 times its longest successful run, rounded up, at least 10
  minutes; test suites, soaks, browser checks, browser installs and builds have a step limit of about 2–3 times their
  longest, at least 5 minutes. Measured from up to the last 50 successful runs of each workflow (GitHub's API: job and step
  times, the wait for a runner not counted, as GitHub does not count it either). Existing limits stay
  (`local-table-packages.yml`, `windows-table.yml`). The deploy has 30 minutes, 25 times its longest, since a deploy
  cut short is worse than a slow one; only its image build has a step limit (before anything reaches the cluster), not
  the steps from the manifest on (the rollout and smoke test wait by themselves, at most 5 and 2 minutes).

  | Job | Longest run (min) | Job limit (min) | Long steps: longest → limit (min) |
  | --- | --- | --- | --- |
  | production-checks: test | 1.5 | 10 | npm test 0.7 → 5; image build 0.4 → 5 |
  | production-checks: e2e | 16.1 | 45 | run-all.sh 14.8 → 40; Playwright install 0.8 → 5; Docker runbook 0.8 → 10 |
  | production-checks: windows | 1.1 | 10 | windows-check.ps1 0.6 → 5 |
  | production-checks: codeql-scan | 1.4 | 15 | analyze 0.9 → 10 |
  | production-checks: codeql | 0.1 | 10 |  |
  | build-push: test | 1.1 | 10 | npm test 0.8 → 5 |
  | build-push: images | 0.6 | 10 | build-push 0.4 → 5 |
  | deploy-production: deploy | 1.2 | 30 | image build 0.5 → 15 |
  | local-table-packages: build | 2.0 | 30 (kept) | package folder 0.6, Inno Setup 1.1, pkgbuild 0.4 → 10 |
  | local-table-packages: test-windows / -macos / -linux | 1.9 / 1.4 / 1.0 | 20 (kept) | install and start 1.4 → 10 |
  | local-table-packages: publish / notes | 0.5 / 0.2 | 10 |  |
  | windows-table: windows | 3.3 | 30 (kept) | install and start 2.9 → 10 |

- **D-342 · 2026-11-30 · Klaus** — **In the lobby, an AI player's name in the middle opens its window, like its seat's
  Configure.** Klaus: "after a game was selected, it is possible to tap a name card which lights up the "Configure
  Player" button when the player is an AI player, and configure that AI player or remove the AI Player. It is also
  possible to tap the player name in the middle, which brings up the "Remove" option, but not the Configure. I would
  like to use the same panel for Remove and Configure in both cases if it is an AI player". The chip of an AI player on
  the Up next screen opens the AI player's window (D-103: how it plays in the chosen game, and Remove); a person's chip
  still asks to remove them. The window's Remove now also says why when the developer setting protects that player
  (D-118), as the chip did. *Implementation (Claude):* `apps/table-host/public/board/board.js` (`playerChip`, the chip's
  tap, `configureAi`); `scripts/e2e/play.py` (an AI player's chip opens the window and removes it).

- **D-343 · 2026-11-30 · Klaus** — **Skat on the website.** Klaus: "Please add Skat to the list of games that is shown on
  the landing page. In the extra info about that game mention the large playing cards, consistent card fling." Skat
  (extra-games) joins the games on the landing page (3–4 players, extra-games), the marquee, the extra-games repository
  card, the build page's example repository and the README. Its text names the large cards on the board and in up to
  four rows on the phone, the fling that carries a card from the phone into the trick in one motion, landing where it
  stops (extra-games E-063), and the three AI styles. The board and phone screenshots come from
  `scripts/site-screenshots.py`: Klaus at the table passes in the bidding and plays from his phone until a trick lies on
  the board and tricks on the piles. *Implementation (Claude):* `apps/cloud/public/site-pages/home.html`, `build.html`,
  `README.md`, `scripts/site-screenshots.py`, `apps/cloud/public/site/skat.webp`, `skat-phone.webp`;
  `scripts/e2e/website.py` (six games under extra-games).

- **D-344 · 2026-11-30 · Klaus** — **A page for each public game, a game directory, and a shorter top bar.** Klaus: "I
  would like to create a page for each public game that we offer. Each page should have screenshots, the rules (ideally
  reusing the version of the rules shown on the Deck) and additional information, see below. There should also be a
  kind of score card that tells how many players can participate, and if the AI player offers multiple skill levels,
  and if there are game settings that are stored. Make a template for these game pages, that fits to the style of the
  existing landing site. Regarding screenshots: Take time with these: you can start mock games with AI only, have it
  play for a while, and take several screenshots that can be shown in a carrousel. You can take screenshots of
  settings, or of games with various number of users. Do not to less than three screenshots, and no more than 12 per
  game. Regarding additional information: For example, for Skat, there can be links to these websites that offer tips
  and tricks and good cheat sheets: https://www.thebluerings.com/skat-cheat-sheet-standard-deck/ and
  https://skatgame.net/intro/Reference2.pdf. We can offer links to Wikipedia about the respective game. For the Synth,
  we refer to the source repository for both FM-1 and SMK-37. For the GE150PRO we refer to the mooer site. For the
  GE150 page, we can also mention the Amazon link https://www.amazon.com/dp/B0FKH1X1YP/ref=dp_iou_view_item?ie=UTF8&th=1
  with the associate referral (mention that this is a sponsored link on that page). The game pages should be directly
  linked in the landing page where we mention the game, and there should be a top-menu item leading to another new
  page, the game directory. The game directory should show a link to each game with a screenshot or other hero image
  for that game. The main menu is getting crowded now. We can remove "The Lobby", "Docker" and "Build the table" from
  the top row, but keep these in the bottom menu selection. The "Admin" login can move to the bottom - there is only one
  single user of that." Later: links to Wikipedia and other pages about the games (rules, cheat sheets, makers, upstream
  repositories) need no further asking; Amazon links keep the tag, `rel="sponsored…"` and the disclosure (D-331), and
  every link is checked live before a release.
  - **One template, thirteen pages.** `/games/<id>` for the thirteen games of the landing page's list (no other game),
    all from `site-pages/game.html`: the game's name and a paragraph about it, a score card (*At a glance*), a carousel,
    the rules, *More about* links, and the previous and next game. `/games` is the directory: a card per game with its
    landing-page picture, the players and one line. Both are pages of the one shell (D-323); the words and links of each
    game are in `apps/cloud/src/site-games.ts` (`GAME_PAGES`).
  - **The rules are the phone's.** The service has no game folders, so `scripts/site-games.ts` renders each game's
    `how-to-play.md` with the phones' own renderer (`public/shared/markdown.js`, D-099) and writes it with the score
    card's data to `apps/cloud/public/site-games/<id>.json`, the rules' pictures to `public/site/rules/<id>/`; the text
    is taken as it is. The built-in games' copy is checked by `tests/site-games.test.ts`; the others are refreshed from
    checkouts of their repositories: `node scripts/site-games.ts --extra ../extra-games --synth ../synth-game --ge150
    ../ge150pro-game` (on their main branch).
  - **The score card comes from the manifest:** players (`players`), AI players (yes or no, and each AI option with its
    values or range, e.g. Skat's Basic, Strong, Expert, Chess's Elo 400–2200), the settings the table remembers (the
    manifest's settings except a random seed, by their labels), what the game keeps on the table (`storage`, in the
    page's words), the source folder with its version, and the licence.
  - **Screenshots:** 3 to 12 per game, real, from `scripts/site-screenshots.py ../extra-games pages`
    (`scripts/site_game_pages.py`): a Table Host with all thirteen games, games played by AI players (the developer
    setting) and by Klaus's phone; the settings window, the lobby, AI players' windows, boards at several moments and
    player counts, phones, Awards and Results, other looks (Skat's English pattern with the tournament colours and the
    Skylar back, FreeCell's designs, Mexican Train's backgrounds, Pachisi's icons). Pictures the other modes make are
    reused where they fit. FM-1 Synth's SMK-37 firmware comes from its author's GitHub repository when the author's site
    can't be reached (the same file); GE150 Pro runs against ge150pro-game's simulated pedal. Order and captions:
    `apps/cloud/public/site-games/shots.json`. The carousel is the page's own script: a row that scrolls with snap
    points (a swipe), buttons, dots and the arrow keys; no library.
  - **Links on the landing page:** each game card has a link to its page (the picture still opens the close-up, which
    links to the page too), the marquee's names, the awards' tabs, the repository cards, and the games named in the
    text; the build page's game headings too.
  - **Top bar:** How it plays, Games (`/games`), Build a game, Download, The table, FAQ. The lobby, Docker and Build the
    table are in the foot; the Admin sign-in moved from the top bar to the foot, beside the terms. Below 1080 px the top
    bar's links are a second row that scrolls sideways (before, they were hidden).
  - **Links to other websites** are the ones listed in `tests/site-games.test.ts` (`EXTERNAL`), checked live; the GE150
    Pro's Amazon link names the GE150 Pro Li, carries `tag=game-table-20` and `rel="sponsored noopener noreferrer"`,
    says it is a sponsored link and has the Associates disclosure under it. `scripts/check-site-links.mjs` follows the
    game pages too.
  *Implementation (Claude):* `apps/cloud/src/site-games.ts`, `apps/cloud/src/server.ts` (`SITE_NAV`, `siteNav`,
  `fillSitePage`, the `/games/<id>` route, nested `/site/` pictures), `apps/cloud/public/site-pages/{game,games,shell,
  home,build}.html`, `apps/cloud/public/site-games/`, `apps/cloud/public/site/games/`, `apps/cloud/public/site/rules/`,
  `scripts/site-games.ts`, `scripts/site-screenshots.py`, `scripts/site_game_pages.py`, `scripts/check-site-links.mjs`;
  `tests/site-games.test.ts`, `tests/website.test.ts`, `scripts/e2e/website.py`.

- **D-345 · 2026-11-30 · Claude** — **The game-data check also expects a socket gone across its restart.** The browser
  check of #483 (website pages, unrelated) failed in `scripts/e2e/game_data.py` on the board's "Failed to load resource:
  net::ERR_SOCKET_NOT_CONNECTED": a request made while the check restarts the table on purpose, which Chromium reports
  this way when the socket closed before the request was sent. Like D-336's reset, it is expected there; the check
  now ignores it during that check only. *Implementation (Claude):* `scripts/e2e/game_data.py`.

- **D-346 · 2026-11-30 · Klaus** — **Games in the top bar leads to the landing page's games; the directory opens in a
  browser that played remotely.** Klaus: "the "games" link does not work. https://games.skylar.technology/games - I
  think this should be https://games.skylar.technology/#games, and there should be a prominent link in the #games
  section to the Games directory ./games (the page that does not work), it shows "Open the invite link again to
  reconnect."", "I can't access the individual game pages?", and ""Free games" should be "Included Games" in the
  headline". *Why the pages failed:* a browser that was once a remote player keeps the remote service worker (scope
  "/", D-056), which sends every request under `/games` to the invite page, for the board's game files; with no invite
  page open it answered "Open the invite link again to reconnect." instead of the website's `/games` (D-344).
  - The worker leaves a page opened in the browser's own window alone (a top-level navigation); the board's and the
    deck's frames and their requests still go to the table. A browser with the old worker gets the new one on its next
    visit (it may take one more reload).
  - The top bar's Games goes to `#games` on the landing page; the directory and the game pages mark it as theirs.
    The games section has a button "Open the game directory →" under its lede, and its eyebrow reads "Included games"
    (its lede now says six games come from extra-games).
  *Implementation (Claude):* `apps/cloud/public/remote-sw.js`, `apps/cloud/src/server.ts` (`SITE_NAV`, `siteNav`),
  `site-pages/home.html`. Checks: `tests/website.test.ts` (the nav, the button, the eyebrow), `scripts/e2e/website.py`
  (with the remote worker installed, `/games` and `/games/skat` open as pages; it failed before the fix). Klaus: "add a
  test that checks the links in the landing page": in that same browser the check follows every link of the landing
  page to a page of the website (top bar, text, game cards and pages, foot), as a click would: each answers, is a page
  of the website, and has the place a link names; the links were only fetched before, which a service worker answers
  differently.

- **D-347 · 2026-11-30 · Claude** — **A simplify pass over the table host, board, deck and protocol.** Code quality, no
  change for players except where said. *Why:* checks written out by hand in many places (a game running, a plain
  object, settings that fit), copied player literals and AI code, and work done again on every lobby message.
  - **The last player at the table is exchanged inside the table (item 8).** `POST /exchange` with
    `allowNoLocalPlayer: true` (D-223) used to switch the developer setting on in the server, try the exchange, and
    switch it back when the exchange was refused. Now `Table.exchange(…, { lastLocalOk: true })` turns the setting on
    itself once nothing can refuse the exchange any more: no switching back and forth, and the state the exchange
    sends already carries it. A remote board still can't ask for it. As before: the setting stays on after the exchange.
  - **The deck renders on what it shows (item 11).** An `ack`, `reject` or `welcome` that only settles a request the
    deck made no longer redraws the deck: the caller acts on its answer (a refused move's toast, the rename form), and
    a welcome is followed at once by the lobby state, which redraws. Lobby, game and store messages, errors, removals
    and replacements redraw as before.
  - **`LobbyState.gamesKey` (item 12).** The board fetched `GET /api/v1/games` on every lobby state outside a game
    (several a second in a game of AI players' lobby). The state now carries `gamesKey`, an opaque text that changes
    whenever the games list may change: games installed or updated (extra games), a game running or not, the table
    offline with `REQUIRE_CLOUD`, the seat layout, the number of seated players, whether AI players or a player at the
    table are seated, and the developer setting. The board fetches the list again only when it changed (or it has
    none); remote boards get the key with their state. A state without it (none today) fetches as before.
  - **AI players wait for the board on its event (item 14).** An AI player whose move waits for the table's board to
    show the last game messages (D-141) polled every 50 ms; it now listens for the table's `boardShown` and looks
    again when the board has shown one more, with a timer for the rest of `boardPaceTimeoutMs` as before.
  - Table: `inGame`, `assertInGame()` and `activeRuntime()` for the phase checks; `newHuman`, `newAi` and
    `inheritColor` for new players and the colour a seat hands over; `plainObject` and `validSettings` for the 400s;
    `traceAnswer` and `playFallback` for the AI trace and the game's quick move; `intent` and `boardIntent` share
    `submitFor` (each keeps its own checks); `viewFor(playerId)`: `sendGame` makes only the views its targets get, and
    the board view only when a board is among them (a phone's hello no longer makes everyone's views).
  - Server: the hello handler's `welcomeState()` and `replaceOlderDecks()`; `POST /invites` no longer checks for the
    service twice (`newInvite` does; without the service a table with no free seat now says so first).
  - Protocol: `maxPlayers(m)` beside `allowedPlayerCounts`, and one `takesText` for "takes exactly/at most N players";
    `CODE_ALPHABET`, `ACCESS_CODE_LENGTH`, `normalizeAccessCode` and `IceServer`, shared by the table host and the
    service (the board keeps a copy of the alphabet for its keypad; a test checks it is the same).
  - Game data keeps each entry's size and their sum, instead of measuring all of a game's data on every change; games
    load in parallel and go into the list by folder name; `main.ts` reads `--code` with screen-options' `argValue`; one
    log-line parser (`parseLogLines`, a half-written last line is dropped) for the table and `scripts/game-log.ts`.
  - Board: the corner arrows and the pause layer are written only when their markup changed (`putHtml`, as the away
    layer was); one `removePlayer` for a player's chip and Remove, without a dead AI branch.
  - Exports used only in their own file are gone (table host, protocol); the SDK's stay, it is the games' API.
  *Implementation (Claude):* `apps/table-host/src/table.ts`, `server.ts`, `game-data.ts`, `games.ts`, `logs.ts`,
  `main.ts`, `screen-options.ts`, `cloud.ts`, `remote.ts`, `public/board/board.js`, `public/deck/deck.js`,
  `packages/protocol/src/index.ts`, `apps/cloud/src/access-codes.ts` (and the `IceServer` imports in `server.ts`,
  `turn.ts`), `scripts/game-log.ts`. Checks: `tests/lobby.test.ts` (gamesKey), `tests/access-codes.test.ts` (the
  board's alphabet), the unit tests and the browser checks as they were.

- **D-349 · 2026-11-30 · Klaus** — **Awards and Results turns with the board.** Klaus: "the awards had south
  orientation. The underlying board was looking east". The window faced the edge the board faced when it opened, and
  stayed so when the board was turned while it was open (the screensaver had come and gone in between). It now turns
  with the board on the table's own board, like the dialogs and the number pads (D-245, D-252); its own S/N/W/E
  buttons still turn it on its own until the board turns again. A remote board is unchanged (it faces its player).
  *Implementation (Claude):* `apps/table-host/public/board/stats.js` (`follow`), `board.js` (`render`). Check:
  `scripts/e2e/play.py endings` (the board turned east and back while the window is open; its own button in between).

- **D-348 · 2026-11-30 · Claude** — **A simplify pass over the cloud service, the website and its scripts.** No change
  in what anyone sees, except where said.
  - **One list of public games:** `scripts/site-games.ts`'s `PUBLIC_GAMES` is `GAME_PAGES` (`apps/cloud/src/site-games.ts`)
    with each source's repository (`SOURCE`), and it writes `SiteGameData`, the type the service reads. The screenshot
    scripts take the ids and repositories from `node scripts/site-games.ts --list` (`common.public_games()`) instead of
    their own lists. The landing page keeps its own card texts; a test now checks that its cards are `GAME_PAGES` in the
    same order, with the names, players and sources of the games' data. Chess's card said "or none, or none".
  - **Dead code:** `SITE_UNLISTED` (empty since D-333) is gone; functions used only in their own file are no longer
    exported.
  - **Storage:** the store counts the logs' bytes as they are written and deleted (and the databases set aside at
    start), so the console's metrics and an upload stat only the database and its snapshot instead of every log file.
  - **Heartbeats:** a heartbeat is written to the database only when it changes more than `lastSeen` (its metrics, its
    access code); `lastSeen` is kept in memory, where the console reads it, and written before each snapshot (hourly)
    and at shutdown.
  - **Website pages:** a release build makes each page once (no longer 20 file checks per request); development
    (`APP_VERSION` unset, "dev") still makes a page again when one of its files changes. The compressed copies are
    kept per page and per what a request fills in, not by the whole page's text.
  - **Persisted maps:** invites, download tokens and remote sessions are loaded (dropping expired ones) and removed
    through one helper.
  - **Repository fetch time:** `GAME_REPO_FETCH_MS` (default 60 s) is how long the service waits for GitHub; the console
    gives up after half (30 s by default, as before) and is told so by the service. `scripts/e2e/extra.py` sets 4 s and
    waits for what happens instead of sleeping 45, 12 and 15 s.
  - **Browser checks:** `scripts/e2e/common.py` has `table_api`, `players`, `pair_table`, `open_invite`, `start_game`,
    `join_url`/`join_phone` and `table_down()`: while a check stops or restarts a table on purpose (and 3 s after), the
    browser's `net::ERR_…`, WebSocket, "Failed to load resource" and "Failed to fetch" errors are expected; outside that
    window they fail the check as before (they were ignored for the whole check in game_data, join_restart, quit,
    seat_loss and start_options). `reset()` turns the table to face south with `/face`.
  - **CI:** the e2e job caches pip's downloads and Playwright's Chromium (per pinned version).
  - **Launcher:** `scripts/package/launch.ts` derives its public links from `PUBLIC_REPOS`, reads each repository's
    download information once, shares the desktop check of the kiosk and the browser, and its start is split into
    `fetchRepos`, `buildGamesFolder`, `buildEnv` and `smokeTest`.
  - **Not done:** the service's and the console's `esc()` stay their own: the cloud image has no `apps/table-host`, so
    board-kit's cannot be imported there.
  *Implementation (Claude):* `apps/cloud/src/{server,store,site-games,game-repos,main,auth,log-meta}.ts`,
  `apps/cloud/public/admin.html`, `apps/cloud/public/site-pages/home.html`, `scripts/site-games.ts`,
  `scripts/site-screenshots.py`, `scripts/site_game_pages.py`, `scripts/e2e/*.py`, `scripts/package/launch.ts`,
  `.github/workflows/production-checks.yml`; tests: `tests/site-games.test.ts`, `tests/store.test.ts` (a heartbeat
  that changes only `lastSeen` is not written, and `lastSeen` survives a restart; the logs' running total).

- **D-350 · 2026-11-30 · Klaus** — **The game directory lists the lobby and the common functions.** Klaus: "on the game
  directory page … I would like to see underneath the games list and screenshots a list of Lobby features and common
  functions, including: * all games offer AI players, so that a single participant on the table can always play, or so
  that games that require a minimum of players such Skat can be played with less humans. * Players can switch places
  by tapping the name cards * Game options include color selection if a game support this, and game specific
  settings. Players can leave the table and be exchanged with AI players * Developer options include control the
  connectivity and exit the application * Remote players can be invited to the board when the game service is enabled,
  and converted to watchers and vice versa * Most games support orientation of the game to any of the tables edges,
  nicknamed North, South, West and East. * ... and more? We should clarify that the AI players are not driven by LLMs
  but by a game engine in code, locally on the game board. Some games may offer external game engines, such as Chess."
  - **Where:** `/games` has a section *Lobby and common functions* under the game cards (`#common`): twelve short
    cards in the directory's style (a grid of three, two below 1080 px, one below 640 px; `.rv` reveals).
  - **Checked against the code; the wording differs from the draft where the code does:**
    - *All games offer AI players:* the ten games for several players do (manifest `ai.supported`); FreeCell, FM-1
      Synth and GE150 Pro are for one and have none. "A single participant can always play": a game needs one person at
      the table (D-004), and AI players (and remote players) take the other seats, so one person can play any game;
      AI players alone only with the developer setting (D-118).
    - *Not LLMs, locally on the game board:* the AI runs in the game's rules on the **Table Host**, the table's
      computer, not on the board (which may be an iPad, D-190). Backgammon's wildbg strengths are a neural network
      ported to TypeScript, run there too; Skat's strong and expert solve sample deals with a double-dummy solver.
      Chess's online engines (Stockfish at stockfish.online, the Lichess cloud) are the only calls out; its own engine
      moves after 10 s without an answer (its manifest's notice).
    - *Switch places by tapping the name cards:* in the lobby only, on the table's board: tap a player's seat plate,
      then another seat; the player moves, or the two swap (`onSeatTap`, `Table.moveSeat`). Not during a game (D-159),
      not on a remote board.
    - *Colour selection if a game supports this:* player colours are the board's, for every game (D-106, D-117), in
      its settings; picking a taken colour swaps. A game's own settings are set before it starts and remembered
      (D-325); AI players' styles can change during a game.
    - *Leave and be exchanged with AI players:* a seat that is left or whose phone goes waits; the table exchanges
      the player for a person at the table, a remote player, a watcher or an AI player (D-159), or by the table rule
      after 3 or 5 minutes away (D-236).
    - *Developer options: control the connectivity and exit the application:* *Advanced* (the tools button) has no
      connectivity switch; whether a table uses the Game Table service is chosen when it starts. It has simulations,
      game logs, game data, the developer settings (games without a player at the table, play from the board, live
      status), the table's access code for the service, versions, and *Quit the table* only where the table was
      started for it (`TABLE_QUIT`, D-315).
    - *Remote players … converted to watchers and vice versa:* invites need the Game Table service; a watcher can be
      given a seat, and a remote player who is exchanged or leaves stays on as a watcher (D-168); four remote places
      by default.
    - *Most games … any of the table's edges:* the lobby and its windows turn to any edge with the corner arrows
      (D-080); during a game the table's board faces north or south (D-101) except Skat, which turns to all four
      (`facing: "any"`, D-227); a remote player's board turns to them.
    - *… and more:* the rules on every phone, Awards and Results, game logs and the Game Viewer, sound and volume, the
      screensaver (D-298) and the board on another screen (D-190).
  *Implementation (Claude):* `apps/cloud/public/site-pages/games.html`. Checks: `tests/website.test.ts` (the section
  under the cards, its points), `scripts/e2e/website.py` (unchanged: no sideways scroll at 375 px, links).

- **D-351 · 2026-11-30 · Klaus** — **A game's page: the other games' links on top too, an endless carousel, and points of
  interest for developers.** Klaus: "on a game page like https://games.skylar.technology/games/holdem we have a
  left/directory/right navigation at the bottom. I also would like to see that navigation on the top of the page, just
  between the summary box and the screenshots carrousel." — "The carrousel should be an endless loop, right now when
  going next after the last screenshot is scrolls visibly through all screenshots to the first" — "I would like to add a
  section "Points of interest for Developers" at the end of each game page. This should be a simple list that points to
  some items that can be reused for other games. Example: coin-flip: one of the most simple games; supports eight
  players. skat: large cards on the board; card fling from the phone to the board. chess: integration of external
  player engines. Mexican Train: background animation; custom player name cards. ... etc. If there is nothing special
  or noteworthy this section can be left out." — "Freecell: Custom card faces to be selected during the game on the
  deck; A single player game. GE150PRO: integration of an actual hardware device via USB. Synth: Multitouch; Import of
  external data sources (Firmwares); game data storage (favorites)." — "The agent should consider additional 'special'
  items."
  - **On top:** the previous game, *All games* and the next game, the same links as at the end, between the hero (with
    the score card) and the carousel (`#pager-top`; the one at the end is `#pager-end`).
  - **Endless:** a copy of the last picture stands before the first and a copy of the first after the last (hidden
    from screen readers, inert). Next on the last picture moves one step onto the copy of the first and, once the track
    has settled, jumps without motion to the first; Previous on the first the same way to the last; a swipe past either
    end too. Dots, the arrow keys, Home/End and the counter count only the real pictures. With reduced motion every
    step, a wrap included, is a jump (`scroll-behavior: auto` on the track as well). No library.
  - **Points of interest for developers:** a section at the end of the page, before the links to the other games,
    headed *Points of interest for developers*: two to five points per game, each linked to the file or folder in the
    game's repository (`main`) and, where the platform has it, to its section of the developer guide. They are data:
    `dev` in `GAME_PAGES` (`apps/cloud/src/site-games.ts`); a game without points has no section (today every public
    game has some). Each point was checked against the game's code, manifest and decisions; where the code differs
    from the draft, the page follows the code:
    - Coin Flip: "1 to 8 players" (the manifest), and newcomers during a game get a seat and play along at once.
    - FreeCell: the card designs are chosen on the phone during the game and kept in the table's game data (the board
      changes at once); "a single player game" is said as a game for one, played on the board.
    - GE150 Pro: the pedal is on USB, and the board drives it over WebHID (not WebUSB).
    - FM-1 Synth: "import of external data" is the firmware catalogs taken from upstream fm1-emu and the firmwares
      downloaded from their authors' sites when chosen (gone ones left out); the "favorites" are the starred and the
      hidden (unliked) firmwares in the table's game data.
    - Mexican Train: the "custom player name cards" are the platform's seat plates restyled in the game's own CSS.
    - Added from the code (Klaus's last request): Hold'em's side pots, secret and shared cards, awards and *Next hand*;
      Roulette's simultaneous bets, joining during a game, awards and sounds made in code; Pachisi's tap on the board,
      tokens shared by board and phone, Game Viewer columns; Backgammon's wildbg port in a worker, the doubling cube
      and moves on the board; Liar's Dice's secret dice, the reveal's countdown and shared dice module; Chess's own
      engine, clocks on game time, moves on the board and its awards; Last Card's tap to play, hands on the board and
      sounds; Skat's PIMC AI with the double-dummy solver, seeded deals and facing all four edges; Mexican Train's music,
      layout and look settings; FM-1 Synth's emulator in WebAssembly; GE150 Pro's command queue, configurations in the
      table's game data and the protocol library with its simulated pedal.
    - Considered and left out: Hold'em's `saveGame` (rarely needed, not described in the guide), Skat's Pause/Resume and
      card designs (five points are enough), Backgammon's awards (twelve with the platform's two), language labels and
      badges (no game has them yet).
  *Implementation (Claude):* `apps/cloud/public/site-pages/game.html` (the top links, the section, the carousel),
  `apps/cloud/src/site-games.ts` (`dev`, `GUIDE`, `devLinkHref`, the section), `scripts/site-games.ts` (checks that
  the linked files are in the checkout it reads a game from). Checks: `tests/site-games.test.ts` (the top links on every
  game's page, the same as at the end and between the score card and the carousel; the section only with points, after
  the rules; every link a guide section that exists or a path; the built-in games' paths exist),
  `scripts/e2e/website.py` (both links' rows; Next from the last picture and Previous from the first wrap in one step,
  never showing the pictures between, with the dot and the counter right; keys and dots; no sideways scroll at 375 px;
  pictures of the section for Skat and GE150 Pro; `WEBSITE_PORT` picks the port).

- **D-354 · 2026-11-30 · Claude** — **The coin-flip check says why the third flip's sound is missing.** The local
  Docker runbook's `play.py coinflip` failed once more at "the third flip's spin and the landings" after its 15 s
  wait (D-335), on a release whose code had passed the same step before; ten runs here with the Docker settings
  (production, AI delay 800 ms) and under CPU load passed. The wait could not tell a game that never ended from a
  board that did not play the sound. It is now two waits, each naming its failure with the table's phase, the board's
  game text, the sounds played and the browser errors, plus a picture; and the board kit records a sound it drops,
  and why (no audio, or the audio context not running within a second), in `window.gameTableSoundsDropped`.
  *Implementation (Claude):* `scripts/e2e/play.py` (`coinflip`), `apps/table-host/public/shared/board-kit.js`
  (`playSound`).

- **D-352 · 2026-11-30 · Klaus** — **The exchange window chooses how an incoming AI player plays, and the game holds
  while the window is open.** Klaus: "This is probably a lobby item: * when exchanging a player with an AI player, we
  want to be able to select the level of the incoming AI player if the game supports it. * When there is an exchange,
  the game should not proceed until the Game setting window that allows for the selection of the exchange player is
  closed." It amends D-159 (the AI player came with the defaults, after a plain confirmation, and the game went on
  while the window was open).
  - **AI options.** In the exchange window (Settings › Players › a name, *Exchange …* on the away card or the
    player-wait card, the in-game Lobby), *An AI player* in a game with AI options opens a form with the manifest's
    `ai.options` (play style, level, …) and the game's `ai.notice` (D-224), preset as for a new AI player: the defaults,
    and for a `random` option a drawn value no other AI player at the table has while any is left (D-226, D-237);
    *Exchange* confirms it (with D-223's note for the last player at the table). A game without AI options keeps the
    plain confirmation. For a seat an AI player already has, *How … plays* (its current values on the button) opens the
    same form preset to its current values, and the window closes once saved. `POST /exchange {seat, kind: "ai",
    aiOptions}` takes them, checked like `POST /players/{id}/ai-options` (a 400 changes nothing); options left out are
    drawn or defaulted as before; for an AI seat they change its options (logged as `aiOptions`, from its next move),
    and without them that is still a 409. Remote boards follow board control as before.
  - **The hold.** While an exchange window is open during a game, the game holds: a pause with the reason
    `exchange` (no moves from phones or the board, no AI moves, timers stopped, game time stands still, `pause` and
    `resume` in the log like any pause; replay is unaffected). The board shows a card at the seat ("… is being
    exchanged"; the board that has the window open shows it under the window, which says "The game holds while this
    window is open"), and the phones a banner. Any other pause (the service, a player away, an AI over its time) gives
    way while it holds and is looked at again when it ends; *Continue* doesn't end it. The window ends the hold when it
    closes: exchanged, cancelled, closed, or the game ended. An exchange for a person (someone at the table, a remote
    player, a watcher) that waits for them holds while the window shows the code; its new *Close* closes the window and
    lets the game go on while the seat still waits for them (today's behaviour of an open exchange, D-159), and *Cancel
    the exchange* ends it. *Why the board renews it:* a hold must not outlive its window. The board posts
    `POST /exchange/hold {id, seat}` when the window opens and every 15 s while it is open, and `{id, open: false}`
    when it closes (also on `pagehide`, a reload). The table lets go when the board that holds goes (the last local
    board's connection, or a remote session's last board), or 60 s after the last renewal (a board gone without a
    word); several windows (another board) hold until the last one closes.
  *Implementation (Claude):* `apps/table-host/src/table.ts` (`exchange` with `aiOptions`, `checkAiOptions` shared with
  `setAiOptions`, `holdForExchange`, `releaseHold`, `applyHold`, `EXCHANGE_HOLD_MS`), `server.ts` (`/exchange`'s
  `aiOptions`, `/exchange/hold`, remote boards with control), `runtime.ts` (pause reason `exchange`), protocol `pause`
  (`reason: "exchange"`, `exchange: {seat, name}`), `moves.ts` and `log-format.md` (the move list's text), `board.js`
  (`openExchange`, `newAiOptions`, `renderExchangeHold`; the settings form no longer redraws a `random` enum option
  that has a value), `deck.js` (the banner); the developer guide's exchange row. Checks: `tests/exchange-hold.test.ts`
  (options set, invalid refused, an AI seat's options; the hold stops timers and AI moves and resumes with the time
  left; two windows; a board's disconnect and the lease release it; another pause takes over; it ends with the game;
  the log replays), `scripts/e2e/exchange_ai.py` (Roulette: the window holds the board and phone, the betting time
  stands still; Ann for an AI player with *erratic*; the AI seat's form shows its style and saves *aggressive*; Close
  keeps an open exchange; a reload lets go); `exchange.py`, `away.py` and `seat_loss.py` wait for the game to go on
  after the window closes.

- **D-353 · 2026-11-30 · Klaus** — **Tables age out of the game service.** Klaus: "We could age out tables from the
  service that are not touched for some time, e.g. a year or some shorter retention period." He approved the proposal
  with 180, 7 and 30 days:
  - **Period:** a table that was paired (approved, or disconnected by an admin), whatever its state now, is removed
    after **180 days** without contact, counted from its `lastSeen` (its last heartbeat; a table approved and never
    seen since counts from its first hello). A disconnected table sends no heartbeats, so it ages from the last one
    before its disconnect.
  - **Pairing requests** nobody approved are removed after **7 days** from their first hello, even one still asking
    (it then gets a new pairing code). The 10-minute rule for a request that has gone quiet stays.
  - **Warning:** from **30 days** before its removal the console's row says *will be removed on <date>*; a table that
    checks in again in the meantime is kept, since its `lastSeen` moves. The Tables section states the policy.
  - **On removal** the table's record goes, as with *Delete* (D-115): its access code is freed and stays valid until
    its own expiry (a disconnected table's code is revoked instead, below); its invites and remote sessions end. Its
    game logs stay and follow log retention.
  - **Coming back:** a removed table that connects again is a new table. With a still-valid access code it pairs again
    by itself; otherwise its board shows, where it shows the pairing code, "This table was removed from the service
    after 180 days without contact. Pair it again with pairing code ABC234 · or enter an access code in Advanced". The
    service remembers a removed table's id, when and after how many days (a `removed` record, nothing else) for a
    year, only for that message; approving the table again forgets it.
  - **The pass:** at start and every 24 h, on the service's clock (`now`, injectable for tests). It reads `lastSeen`
    from memory, which is newer than the database's (D-348: written hourly and at shutdown), and logs each removal to
    the service log with the table's id, name and last contact. The periods are constants in
    `apps/cloud/src/retention.ts`, overridable with `TABLE_RETENTION_DAYS`, `PAIRING_REQUEST_DAYS` and
    `TABLE_WARNING_DAYS` (whole days; the service refuses to start with a warning not shorter than the retention).
  - **A disconnected table's access code is revoked** when the pass removes it. Asked whether the pass should revoke
    the code of a table an admin had disconnected, so that it can't pair itself again, Klaus: "remove the code (yes)".
    The pass revokes the code bound to it the way *Revoke* in the console does, with a reason the console shows
    (*revoked when the disconnected table was removed after 180 days*), and its log line names the code. Back with
    that code, the table is refused and asks to be paired again, its board saying it was removed. A code an admin had
    revoked already keeps its date and gets no reason. A table that just went quiet (approved, not disconnected)
    keeps its code as before: freed, valid until its own expiry.
  - **Not covered:** a table's hello while disconnected is not contact (it does not move `lastSeen`).
  *Implementation (Claude):* `apps/cloud/src/{retention,server,main,store,access-codes}.ts` (the service's clock is
  one function, `clock()`, everywhere in `server.ts`; `startCloud()` returns `housekeeping()` for the tests;
  `revokeCode()` serves the console's *Revoke* and the pass; a code's `revokedReason`), `apps/cloud/public/admin.html`
  (the policy line, the row's note; "last seen" counts days past 48 hours; a code's revocation reason),
  `packages/protocol/src/index.ts` (`CloudStatus.removed`), `apps/table-host/src/{cloud,table,main}.ts`,
  `apps/table-host/public/board/board.js` (`cloudNotice()`; a revoked code's help no longer says an admin did it),
  README, cookbook, FAQ. Checks: `tests/table-retention.test.ts` (the warning window, removal at 180 days, also of a
  disconnected table, whose code is revoked with its reason and refused when it comes back, while an approved table's
  stays valid; a code an admin revoked kept as it was; pairing requests at 7 days, a check-in keeps a table, logs
  kept, back with a valid code and with an expired one, the memory of a removal for a year, the pass at start from
  the `lastSeen` written at shutdown, a table host removed while off pairing again with the board's notice, a
  disconnected one refused with its revoked code) and `scripts/e2e/retention.py` (a database aged by hand: the board's
  notice, the console's policy line and note, a disconnected table's code revoked with its reason and refused,
  approving it again).

- **D-355 · 2026-11-30 · Klaus** — **One cut-over of the game logs for every game: new logs record their format, older
  ones are no longer replayed.** Klaus: "I am OK to have breaking changes in the games logs, as long as these are
  homogeneous across all games", and later "you can cut-over regarding the logs any time today" / "go after the
  cut-over for the logs". Until now the platform and the games carried code only so that logs from earlier versions
  still replayed (inputs without game time, players leaving a running game, settings and state fields that older
  versions lacked). That code goes, the same day for every game, platform first; games in other repositories follow
  (Loopy, Starforge, Traders, the extra games). It amends D-032 and D-116 (every finished game is still replayed and
  verified, but only logs of the current format), D-090 (Coin Flip's `roundMs`), D-126 (logs without `gt`) and D-159
  (`seatLeft` records and `onSeatLeft`).
  - **The format.** `LOG_FORMAT = 3` in `packages/protocol` (with `isCurrentLogFormat`): every new log's `start`
    record has `logFormat: 3`, and its run.json `format: "gametable-log/3"` (`RUN_FORMAT`; 1 and 2 were run.json's
    earlier formats, D-116). A log without `logFormat`, or with an older one, is from before the change. Games never
    read it.
  - **What an old log still is:** listed (`GET /logs`, the Game Viewer's list, the console), downloaded as its zip,
    uploaded to the service and pruned as before.
  - **What it no longer is:** replayed (`replayLog` refuses it with `OldLogError`), verified (`POST /logs/{id}/verify`
    answers `ok: false` with the note as `reason`, `code: "old-log"`), opened in the Game Viewer (its row is dimmed,
    marked *old*, and a tap shows the note; `GET /history/{id}…` answers 409 with the note and `code: "old-log"`),
    turned into moves (`buildMoves` returns no rows and the note; a game the table stopped in before the update is
    packed at the next start without a replayed state or move list, `verify.skipped` the note), read move by move
    by `scripts/game-log.ts` (it stops with the note), or resumed as a saved game.
  - **The note**, the same for every game (`OLD_LOG_NOTE`): "This game was recorded before the log change of 30
    November 2026 and can't be replayed." For saves (`OLD_SAVE_NOTE`): "This game was saved before the log change of
    30 November 2026 and can't be resumed." `GET /saves` gives every save `resumable` and, for an old one, `note`;
    `DELETE /saves/{id}` deletes a save (resuming saves is not built yet, D-032's later phase; the flag is what it
    will check).
  - **Cut from the platform:** optional `gt` on inputs and replay's game time 0 for logs without it (D-126); the
    `seatLeft` record, `GameRuntime.seatLeft()`, its replay and the `seatLeft` end reason (D-159; nothing called it
    outside replay since); the `aiTakeover` record type and move-list kind (D-144, written only before D-159); the
    `seatLeft` row kind of move lists and statistics; the README's "only in older logs" passages.
  - **Cut from the built-in games** (each with a new version): `onSeatLeft` in Coin Flip, Hold'em, Pachisi, Roulette
    and Quartet (with Coin Flip's "player left" step description); Coin Flip's `roundMs` setting from before D-090;
    Hold'em's optional `callOnly` and `stats` (now always in the state); Quartet's `turn`, which was always
    `passes % players` (now derived). FreeCell and Card Sling had none. Gameplay is unchanged. The test game
    `partners` (`tests/fixtures/seat-games`) lost its `onSeatLeft` too.
  - **The SDK keeps `onSeatLeft` (and `SeatLeftEnd`, `StepInfo.kind` `"seatLeft"`) for one release, marked
    `@deprecated` and never called.** Games in other repositories type-check against games-service's `main`; removing
    the hook from `GameDefinition` would fail every game that still defines it (an excess property) until its own
    change lands. They drop it now; the next release removes it from the types.
  - **For game repositories:** drop `onSeatLeft` and any code kept only for old logs or saves (stand-ins for state
    fields, settings read only from old logs, `describe` branches for `seatLeft`); no game needs to read `logFormat`;
    a game's state may change shape freely with a new version. Simplify derivable state where it is clearly safe.
  - **Release note:** "Games from before the update can no longer be replayed or resumed; finish or delete saved games
    first."
  *Implementation (Claude):* `packages/protocol/src/index.ts`, `packages/sdk/src/index.ts`,
  `apps/table-host/src/{runtime,logs,game-log,moves,history,stats,table,server}.ts`, `log-format.md`,
  `apps/table-host/public/board/{viewer.js,board.css}`, `scripts/game-log.ts`, the games, the developer guide,
  `llms.txt`, the glossary, CHANGELOG. Checks: `tests/log-cutover.test.ts` (the format in every new log and run.json;
  an old log refused by replay, moves, a step's state, verify, every Game Viewer endpoint and the CLI, with the note,
  while it is still listed and downloaded; old and new saves in the list, deleting one; an interrupted old game packed
  without replay; an AI-only simulation of every built-in game that supports one verifies, Quartet played and
  replayed), `tests/game-time.test.ts`, `tests/game-viewer.test.ts`, the games' tests (FreeCell's replay checks);
  `scripts/e2e/logs.py`.

- **D-356 · 2026-12-01 · Klaus** — **A video box on Skat's page, linking to the video on YouTube.** Klaus: "You can
  embed a video to the Skat game page, https://www.youtube.com/watch?v=D-wh7wDRM4Q - put it into a box underneath the
  More about Skat box. When clicked, it goes to youTube." The video is his own, of Skat on the Game Table board: on
  YouTube it is titled only with the website's address, by Klaus Hofrichter, 1:51 long, with no speech and nearly no
  sound.
  - **Where:** in the side column of the rules section, directly under *More about Skat*, in the same style (a card
    with a brass heading, *Video*). The two now stand in one column (`.side-col`) that stays in view while the rules
    scroll, as the links alone did.
  - **What:** a 16:9 tile drawn by the page (the felt gradient, four faint card suits, a large brass play button, the
    length in a corner), the title *Skat on the Game Table* (YouTube's own title is just the address), and one line:
    "A 1:51 video by Klaus Hofrichter, no narration · Watch on YouTube". No language is named (there is no speech).
  - **One link, opening apart:** the whole box is one link to `https://www.youtube.com/watch?v=D-wh7wDRM4Q`
    (`target="_blank" rel="noopener noreferrer"`), labelled "Watch Skat on the Game Table, a 1:51 video, on YouTube";
    a focus ring as on the carousel; the play button's hover grows it, not with reduced motion.
  - **Nothing from YouTube until it is clicked:** no frame and no thumbnail, so opening the page makes no request to
    YouTube or any other website (no cookies, no consent needed). The YouTube link joins the checked list of outside
    links.
  - **Data:** `video` in `GAME_PAGES` (`apps/cloud/src/site-games.ts`): `youtubeId`, `title`, and optional `channel`,
    `length`, `detail` (a few words after them, here "no narration") and `note` (the link's words, "Watch on YouTube"
    when none). A game without `video` has no box; today only Skat has one.
  - Skat's page grew by about 3.4 KB (47 887 → 51 328 bytes, 15 432 compressed); its bound in
    `tests/website.test.ts` goes from 50 000 to 54 000 bytes (compressed unchanged, 16 000).
  *Implementation (Claude):* `apps/cloud/src/site-games.ts` (`GameVideo`, `youtubeUrl`, the box),
  `apps/cloud/public/site-pages/game.html` (the side column, the box's styles). Checks: `tests/site-games.test.ts`
  (the box only on Skat's page, right after *More about*, before the developers' section; one link with its address,
  target, rel and label; no frame or picture from anywhere; the YouTube link in the list of outside links, "Klaus,
  2026-12-01"), `tests/website.test.ts` (the page's size); `scripts/e2e/website.py` passes (no sideways scroll at
  375 px, no console errors, every link has a place).

- **D-357 · 2026-12-01 · Claude** — **Fixes from a code review of the table host, the service, the packages and CI.**
  Klaus: "fix them all and release when green". Each was checked first, fixed where it starts, with a test that failed
  before. No change for players beyond the fixes.
  1. **A remote board lets go of its exchange hold without board control (D-352).** Rita (remote, board control)
     exchanged her own seat for an AI player; her window's `POST /exchange/hold {id, open: false}` then needed board
     control, which she no longer had (403), and the game held until the 60 s lease. The same after she left from her
     phone, or when board control was switched off with her window open. Now `{open: false}` needs no board control
     (anything else still does), and the table lets go of a remote board's holds itself once that board can no longer
     act (looked at whenever the table changes). A board ends or renews only its own windows' holds: another board's
     close changes nothing, its renewal is refused (409).
  2. **A board that was replaced holds no more.** A local board replaced by another window (D-132, D-190) was taken
     off the list before its close event, so its holds stayed, and its window went on renewing them over HTTP with the
     table key. Each local board connection now has its own id, sent in its welcome (`board`); its windows name it in
     `POST /exchange/hold` (`board`), the table refuses a hold from a board that isn't connected (409,
     `board-replaced`) and ends a connection's holds when it is replaced or closes. The board closes its exchange
     windows (no more renewals, a last `open: false`) when it is told it was replaced or is shown elsewhere, and a
     remote board closes them when it loses board control.
  3. **A game's `onSeatChanged` that throws leaves the table consistent.** `takeSeat` had removed the old player and
     seated the newcomer when the runtime rethrew; the pause, the AI players and the state broadcast were skipped and
     `POST /exchange` answered 500 (also joins by an exchange's code or invite, and a seat taken back from an AI player,
     D-222). The error is now logged (`[game] onSeatChanged …`, and in the game log with the input, as D-116 does for
     every rules error) and the exchange goes through.
  4. **An away player waits while an exchange is open for their seat.** With the table's away rule (D-236), the timer
     replaced the player even while the board had an exchange open or an exchange window held for that seat. Now it
     waits, and looks again when the exchange is cancelled or the window closes.
  5. **An AI move cancelled while its worker loads never runs.** `AiWorker.cancel()` did nothing until the worker had
     loaded the rules, so a stale move ran first. Each move waiting for the worker can now be cancelled (AiCancelled);
     the thread loads on for the next move.
  6. **One unreadable saved game no longer breaks the saves list.** `GET /saves` (and `DELETE /saves/{id}`, which
     answers with the list) failed on bad JSON or a save without `savedAt`. Each save is listed by its file name; one
     that can't be read is `unreadable` with a note ("This saved game can't be read; it can only be deleted."), and a
     missing `savedAt` is the file's time.
  7. **An interrupted game with no records is old only by its run.json (D-355).** A game stopped before its first
     record was written was packed as one from before the log change; with no records, run.json's `format` decides.
  8. **CI: the local Docker runbook's step fails on every failing command.** `a && b && c` lists under `set -e` let a
     failing health check before the last command pass the step (no exit, no ERR trap), as in Part C's
     `up && ok 8081 && ok 8080`. The step is now `scripts/ci/local-docker-runbook.sh`, one command per line, otherwise
     the same.
  9. **Packages: publishing needs all three packages and tags what was built.** Publishing one platform failed at the
     checksums (all three files) and would have dropped the others' sums; the release was tagged at what the ref named
     at publish time. Now a publish with one platform stops at once, and the build passes the commit it checked out to
     the publish step, which tags that.
  10. **Packages: `--kiosk` with a snap Chromium, and a kiosk browser that closes at once.** A snap browser can't write
      its profile under `~/.local/share/…`, exited at once, and its exit ended the table. Its profile is now in
      `~/snap/<snap>/common/game-table-kiosk`; and a kiosk browser that ends within 10 s of its start never showed the
      board: the board opens in the usual browser and the table keeps running. Later, closing it ends the table as
      before.
  11. **Packages: on Windows a kiosk browser left from an earlier start is stopped** (by its profile in its command
      line), as `pkill` does elsewhere; the fallback of 10 covers a browser that hands off and exits.
  12. **Packages: the GitHub CLI on Windows only as `gh.exe`.** A `gh.cmd` on the PATH can't be spawned without a
      shell; the starter then installs its own.
  13. **Service: a JSON body that isn't an object is a 400.** `null` as the body of `/api/tables/hello` (anyone may
      send it) or any other request failed as a 500 with a stack in the log.
  14. **Service: the deck's Terms open again during remote play.** Since D-346 the remote service worker left every
      page opened in the window alone, so `/deck/terms.html` in a new tab was a 404. It now leaves only the website's
      pages alone (`/games`, `/games/<id>`).
  15. **Service: `LOG_RETENTION_DAYS` and `GAME_REPO_FETCH_MS` are checked at start.** An empty retention was 0 (every
      log pruned), a wrong one never pruned. Now retention is whole days, 1–3650 as in the console (empty: the default
      90), the download time whole milliseconds, 1000–600000; the service refuses to start otherwise.
  *Implementation (Claude):* `apps/table-host/src/{table,server,ai,logs,remote}.ts`, `public/board/board.js`;
  `apps/cloud/src/{server,main,retention}.ts`, `apps/cloud/public/remote-sw.js`; `scripts/package/launch.ts`;
  `scripts/ci/local-docker-runbook.sh`, `.github/workflows/{production-checks,local-table-packages}.yml`; the developer
  guide's exchange row, the install guides' `--kiosk`, README, CHANGELOG. Checks: `tests/exchange-hold.test.ts` (a
  board's connection id, a replaced board, another board's close and renewal, Rita's own exchange, board control off,
  a remote player leaving), `tests/away.test.ts` (the away rule waits for an open or held exchange; an `onSeatChanged`
  that throws, by an AI exchange and by a join), `tests/async-ai.test.ts` (a move cancelled while the worker loads),
  `tests/log-cutover.test.ts` (unreadable saves, an empty interrupted log), `tests/ci-scripts.test.ts` (the runbook
  script with stand-ins for docker and curl: a failing health check fails it; the publish job's conditions),
  `tests/launcher.test.ts`, `tests/cloud.test.ts`, `tests/table-retention.test.ts`, `tests/extra-games.test.ts` (the
  service refuses to start), `tests/remote-sw.test.ts`; `scripts/e2e/website.py` (the Terms routed to the table), `one_board.py` (the replaced
  board's exchange window closes and the game goes on), `remote.py` (Rita's exchange window closes when board control
  is switched off, and the game goes on).

- **D-358 · 2026-12-01 · Klaus** — **The Skat video box shows the video's thumbnail and no length.** Klaus: "can we embed
  it so that the thumbnail is visible?" and "remove the 1:51 duration, we may edit it without web page change". The
  tile shows the video's thumbnail from YouTube's image server (`i.ytimg.com/vi/<id>/hqdefault.jpg`, cropped to 16:9,
  loaded lazily and without a referrer), with the play button over it; still one link that opens the video on YouTube,
  no player frame. If the picture doesn't load it is removed and D-356's drawn tile shows. The length is gone from the
  tile, the line and the label ("A video by Klaus Hofrichter, no narration"). Opening the page now asks YouTube's
  image server for one picture when the box comes into view (changes D-356's "nothing from YouTube").
  *Implementation (Claude):* `apps/cloud/src/site-games.ts` (`youtubeThumb`, `videoBox`, Skat's `video`),
  `site-pages/game.html`; `tests/site-games.test.ts`.

- **D-359 · 2026-12-01 · Klaus** — **A game's page on a phone: no big gaps in the carousel, nothing hidden or moving
  while scrolling.** Klaus, with an iPhone screenshot of `/games/skat`: "The skat page has too large gaps in the
  screenshot area. Also, after that there is delayed loading: I scroll through empty space, then it loads and there is
  content above." The causes: on narrow screens a phone picture's frame was 3:4, and the carousel's slides all stand in
  one row as tall as the tallest, so each board picture sat at the top of a tall empty frame with its caption far
  below (about 360 px between a board picture and the dots at 390 px); the rules' pictures came without a width and
  height, so each had no height until it loaded (lazily, often after the reader had passed it) and pushed everything
  under it down by 160 to 520 px; and the rules and the carousel were each one block behind the reveal on scroll
  (`.rv`), which waited for 12 % of a block several screens tall to be in view and then faded it in over 0.9 s.
  - **The carousel:** every picture in the same 16:9 frame at every width, phones too (a phone picture stands in the
    middle of the frame at its height, `object-fit: contain`), so every slide is as tall as the others; the caption
    right under the picture, the buttons and dots right under the longest caption; a picture is placed in its frame,
    so its size never depends on whether it has loaded.
  - **Pictures keep their place:** every picture on a game's page has its width and height: the carousel's from
    `shots.json` as before, the rules' read from their files when the page is made (`sizedPictures`, an SVG's
    width/height or viewBox, a PNG's, GIF's or WebP's header), with their largest width on the page (at most 520 px
    high, never wider than the column); the video thumbnail's and the logo's too.
  - **The reveal never hides what is read:** it starts as soon as any part of an element comes within 40 px of the
    view (threshold 0), and anything already above the view (a jump down the page, a restored scroll position) shows
    at once; on a phone it is shorter (0.45 s) and smaller (14 px); with reduced motion there is none, as before. The
    carousel, the rules and the developers' list are no longer behind it, only their headings and the small boxes.
  - **Checked:** `scripts/e2e/website.py` at 375 and 1440 px and on an iPhone (390 × 844, its user agent, scale 3):
    between a picture's bottom and the dots at most 120 px (now 87 to 111 px at 390 px; before 353 to 365 px); with
    the pictures held back until the page has been scrolled to its end, nothing passed moves and the page's height
    stays when they come (before: 160 to 520 px taller), CLS under 0.05 (now 0; before 0.17 to 0.61), and no `.rv`
    element in view still hidden 0.4 s after scrolling to it.
  *Implementation (Claude):* `apps/cloud/public/site-pages/game.html` (the carousel's frame, the rules' pictures, no
  reveal on the big blocks), `site-pages/shell.html` (the reveal, the logo's size), `apps/cloud/src/site-games.ts`
  (`pictureSize`, `sizedPictures`, the thumbnail's size), `apps/cloud/src/server.ts` (the logo's size);
  `tests/site-games.test.ts`, `tests/website.test.ts`, `scripts/e2e/website.py`.
- **D-360 · 2026-12-01 · Klaus** — **A game's page on a phone: section spacing sized for a phone.** After D-359, Klaus
  checked `/games/skat` on his iPhone: "Looks ok. There is a large space above each headline, but that's manageable."
  The sections kept their desktop spacing on a phone: 90 px under the carousel plus 40 px above the rules (130 px of
  empty space between the dots and "How to play"), 90 px above "For developers", and 56 px gaps in the grids and under
  each section's head. Under 640 px the carousel and rules sections now have 16 px above and 36 px below, the hero
  36 px below, the grids' gaps 36 px, a section's head 28 px under it and "For developers" 56 px above; desktop is
  unchanged, and the page stays within its size budget (D-323). The space above each headline at 390 px is now 36–67 px (130 and 101 px before). `website.py`'s iPhone
  pass measures, on every game's page, the space from the last text, picture or button before each headline (or a
  card's edge, for a card's head) and fails above 90 px.
- **D-361 · 2026-12-01 · Klaus** — **The video box shows only the title.** Klaus, on the Skat page's video box, with the
  line under the title crossed out: "for the video on the Skat page, we don't need any text other than the title". The
  box keeps its "Video" head, the thumbnail with the play button and the title; the line "A video by Klaus Hofrichter,
  no narration · Watch on YouTube ↗" goes. The whole box stays the one link to YouTube, and its label for screen
  readers still says "Watch Skat on the Game Table on YouTube". `GameVideo` loses `channel`, `length`, `detail` and
  `note`, which only fed that line (the length was already unused, D-358).
- **D-362 · 2026-12-01 · Klaus** — **Game keys: released private games for people without GitHub access.** Klaus: "I
  would like to be able to provide a released version of the Private Game Repositories outside of Github. The idea is
  that I can issue a token that covers some or all private repositories, and a script that knows that token can create
  a game that has a local installation of the private repositories. The repos packages could be hosted at
  games.skylar.technology, but again, would be protected by a token. The tokens can be managed by the games console
  service. ... The intent is to allow private games for people who have no github access." His answers to the
  proposal:
  - "The token should have a scope, one, multiple or all private game repositories. "All" would include also game
    repositories that do not exist yet."
  - "The token enables the download, and it should expire after a month or 3 month, 6 month or one year. There is no
    forever. Default is one month. Once the token is expired, a user can not download anymore with that token, but the
    already downloaded games are still working beyond the validity of the download token."
  - "The token should be managed on the games console, and content can be hosted there. When we build a new
    installer, we want to update to content packages that are accessible. Older tokens allow for download of newer
    packages. We do not need to keep old packages available."
  - "The table launch script should be reporting the versions of the packages and that the private game version is
    locally installed, and not from the live sources."
  - "The download script can be integrated with the launch script, and operated independently. The token should be
    passed through ENV or commandline option or some other means."
  - "The scripts need to be executable by a local LLM like Claude code. Add enough --help information."
  - "We will need instructions in Github that informs how to use the tokens and how to get them (i.e. by asking
    Klaus), without revealing which private games are available."
  - He accepted the recommendations: game keys are separate from access codes (D-113); a key only allows downloads, it
    connects no table to the service (`--code` stays for that); a key may cover any private repository on the
    service's list; a key is long and random, shown once with a copy button and a ready command line, stored only as
    SHA-256, listed with a short prefix, last-used time and download count; its scope can be edited; revoking is
    immediate; rate limits and the same 401 for a wrong, expired or revoked key; downloads logged per key; the script
    downloads only bundles whose hash changed and keeps working offline with what it has.

  The name is **game key** (console section *Game keys*), apart from download tokens (logs, D-008/D-051), `TABLE_KEY`
  and access codes. *Implementation (Claude):*
  - **Keys.** `gtk_` and 32 random bytes in base64url (43 characters): safe unquoted on any command line and in an
    environment variable. The service keeps the SHA-256 (`gametable-game-key:` + key), the first nine characters
    (`gtk_AbC12`, the *prefix* in lists and the service's log), who it is for, the scope, the validity, created,
    expiry, revoked, last used, the download count and the last 20 downloads (repository, commit, time); store kind
    `gamekey` (D-114), so a copy of the volume grants nothing. Validity: 1, 3, 6 or 12 calendar months (UTC) from
    creation, one by default; any other value is refused, and it can't be edited (a new key for longer). At most 1,000
    keys; one expired or revoked more than a year ago is deleted by the housekeeping pass, as access codes are.
  - **Scope.** `all`, or one or more repositories by GitHub name, `owner/name` in lower case, whatever branch the
    list has them at: kept by name like table ticks and access codes (D-114), never by the console's short id, which
    is made at each start and changes (two owners' repositories of the same name swap ids when the deploy list's order
    does; a repository removed and added again gets a new one). So a key never comes to point at another repository;
    a removed one reaches nothing until it is listed again. Each name is resolved to its current bundle at every
    request. Only a repository whose current bundle GitHub calls private (D-287) can be chosen; a public one needs no
    key, and one not fetched yet can't be told apart, so both are refused with the reason. `all` is resolved at every
    request, so a private repository added later is covered at once; an edited scope counts from the next request.
  - **Console.** *Game keys*, below *Game repositories*: name, validity (default 1 month), scope (*all private
    repositories*, also ones added later, or ticked ones); the new key shown once with a copy button and two command
    lines with copy buttons (`game-table download-games --game-key … --save-game-key`, and a start that downloads
    first); the list with prefix, name, scope and what it reaches now, valid until (an expired key's row in red), last
    used, downloads (the last ones as its tooltip); *Edit* (name, scope), *Revoke*, *Delete*. Admin API under the
    console's sign-in and its Origin check (D-067): `GET/POST /admin/api/game-keys`,
    `PATCH/DELETE /admin/api/game-keys/<id>`, `POST /admin/api/game-keys/<id>/revoke`.
  - **Downloads.** Bearer key only, on the public host: `GET /api/game-keys/bundles` lists the current bundles the
    key reaches (repository id, `owner/name`, ref, commit, hash, bytes, fetch time, games with id, name and version)
    and the key's expiry; `GET /api/game-keys/bundles/<hash>` serves a bundle in the format tables already unpack
    (D-097), only if that hash is the current bundle of a repository in scope. Only current bundles exist (a refresh
    replaces them), so an older key always gets the newest released content. A wrong, expired or revoked key gets the
    same 401; a hash outside the scope gets the same 404 as an unknown one, so nothing says which repositories exist.
    120 requests a minute per client address, and after 10 refused keys in a minute every key from that address is
    refused (429) for the rest of the minute. Each download is counted on the key and logged with its prefix and name.
  - **The starter** (`scripts/package/launch.ts`, the client in `scripts/package/game-keys.ts`, both copied into the
    packages by `build.ts`): the key from `--game-key`, `--game-key-file` (first line not empty or a `#` comment),
    `GAME_KEY`, or the key saved with `--save-game-key` in `<home>/game-key` (mode 600; saved only once the service
    has accepted it, or couldn't be asked); `--forget-game-key` deletes it. `game-table download-games` downloads
    without starting a table; `game-table installed-games` reports what is installed without the network; both take
    `--json` (one object on stdout). Exit codes: 0 ok, 1 usage or no key, 3 key refused, 4 service unreachable or a
    package failed, 5 nothing installed. A start that knows a key downloads first, instead of asking for private
    repositories and signing in to GitHub (`--repos` still adds repositories through GitHub); `--no-update` downloads
    nothing. Only bundles whose hash changed are downloaded; each is checked against its hash and unpacked through a
    staging folder into `<home>/repos/<owner>/<name>/games`, where a private repository from GitHub goes, with
    `<name>.json` saying `"via": "game-key"`, the service, commit, hash and download time. Where the service lists one
    repository at two branches, the start's `--branch` wins. Nothing installed is ever removed by a refused key, an
    unreachable service or a failed package: the installed games are on the table at every start, also without a
    key; the starter says why nothing was downloaded in one line (for an expired key, when it expired, from the
    expiry the service gave last time, kept in `<home>/game-key.json` without the key).
  - **Reporting.** At start, each installed package in one line: repository, branch, commit, each game with its
    version, "installed package from games.skylar.technology (game key), downloaded …; not from the live GitHub
    sources". `games.json` and `--version` mark those games (`installed: "package"`, `source: "game key, …"`, hash);
    `.sources.json` gives the table host `"via": "package"`, and a local table's board notice (D-289) lists them under
    *Games installed from packages* of the service, as released when downloaded, not GitHub as it is now.
  - **Windows.** The installed package's `game-table.cmd` passes everything to the starter as before, and now ends
    with the starter's exit code (`exit /b`); it waits for a key press after a failure only for a person: not for
    `download-games` or `installed-games`, not in CI, not with `GAME_TABLE_NO_PAUSE` (an agent's run would otherwise
    hang on exit 3, 4 or 5). The Windows script `scripts/windows/game-table.ps1` (D-255), for people without the
    installer, supports game keys the same way: `download-games` and `installed-games` as its first word,
    `-GameKey`, `-GameKeyFile`, `GAME_KEY`, the saved key, `-SaveGameKey`, `-ForgetGameKey`, `-Json`, and the
    packages' spellings (`--game-key`, `--json`, `--no-update`, `--repos`, `--branch`, `--help`). It doesn't
    reimplement them: it downloads games-service as before and runs its starter (`scripts/package/launch.ts`) with
    node, in a process of its own so stdout (the JSON) and the environment pass through untouched, with `--home` its
    install folder and `--branch` its branch, and exits with the starter's code; with `-Json` its own words go to
    stderr. A start with a key downloads first through the same starter, skips the question and the GitHub sign-in,
    and puts the installed packages' games on the table (with a `.sources.json` saying `"via": "package"`), reported
    one line each as installed packages. Its own `game-table.cmd` ends like the package's. The help (`Get-Help`, and
    `docs/runbooks/windows.md`) says all of it. Until this change reaches games-service's `production` branch, which
    the script downloads, the script says that its games-service has no game keys yet.
  - **Docs.** `docs/install/private-games.md` (served at `/docs/install/private-games.md`, linked from the README,
    the three install guides, their option tables and `llms.txt`): what a key is, how to get one (ask Klaus
    Hofrichter), how to pass it, the standalone download, expiry, and a section for AI agents; it names no private
    game or repository. *Game key* is in the glossary; the Windows runbook lists the script's game-key options.
  - **Checks.** `tests/game-keys.test.ts` (validity 1/3/6/12 and the default, other values refused; scope one, several
    and all, a private repository added later, public and unknown ones refused; edit, revoke, delete; expired,
    revoked and wrong keys answered alike; out-of-scope and old hashes refused; a newer bundle for an older key; the
    counters; the rate limit; restart with no plain key on disk; the starter as a program against a service started
    in the test: first download into a temporary folder with the key saved (mode 600), unchanged hashes not
    downloaded again, a changed one downloaded, then with the service stopped (exit 4) and the key expired (exit 3) the
    installed games still listed; a wrong key, an access code and an empty scope; where the key comes from; a scope
    that stays with its repository when a restart swaps two repositories' ids and when one is removed and added again;
    the Windows script's parameters, the packages' spellings, its forwarding to the starter with `--home`, `--branch`
    and the exit code, ASCII only, and both Windows starters' exit and pause lines, read from the files);
    `scripts/e2e/admin.py` (the console creates a key with a private repository ticked by `owner/name`, copies the key
    and the command line, edits its scope, revokes it, and the key is refused afterwards); the packages' workflow
    (`local-table-packages.yml`, Windows) runs the installed `game-table.cmd` with `installed-games --json` (exit 5),
    and `download-games` with a refused key by option and by `GAME_KEY` against a stand-in service (exit 3), without
    `CI` set. The script itself was run with PowerShell 7 on Linux (a fake `node.exe` on the PATH): `download-games`
    and `installed-games` with `--json`, `-GameKey -SaveGameKey`, `GAME_KEY`, a wrong key (exit 3), an unknown option
    (exit 1), and a `-SmokeTest` start with the installed package's game on the table; Windows PowerShell 5.1 runs
    it in `windows-table.yml` once the change is on `production`.
- **D-363 · 2026-12-01 · Claude** — **The e2e job's apt step retries.** Installing Chromium's system libraries and fonts
  from apt timed out at 5 minutes twice on 2026-12-01 (Ubuntu's mirrors stalled on font packages from
  security.ubuntu.com), so release checks failed before any test ran. The browser itself stays cached per Playwright
  version and is installed without `--with-deps`. The system dependencies are now a step of their own: apt retries
  each file five times and gives up on a stalled connection after 30 s, and the install is tried up to three times
  (4.5 minutes each, with a short pause between) within 15 minutes. Only this setup is retried; a failing test still
  fails the job. Asked for by Cluster after the second failure.
- **D-364 · 2026-12-01 · Claude** — **The Windows package check of game keys ends cleanly.** The first installer build
  with game keys (D-362) failed on both Windows runners after every check had passed: GitHub ends each PowerShell step
  with `exit $LASTEXITCODE`, so the refused key's exit code 3, which the last check expects, failed the step. The step
  now resets `$LASTEXITCODE` once its checks have passed, and stopping the stand-in service ignores one that already
  ended. Every call of the starter is still checked at once with a throw, the expected exit 3 included, and
  `tests/ci-scripts.test.ts` fails if a call lacks that check or the reset comes before a call (with the two broken
  versions as its negative cases). Checked by running the workflow from the branch on Windows only, without publishing.
- **D-365 · 2026-12-01 · Klaus** — **GE150 Pro is a public game repository for the local table too.** Klaus: "it shows
  "private" in the board", then "I am OK with GE150 to be public. Ca nwe adjust the board display?"
  `klaushofrichter/ge150pro-game` has been public on GitHub since its E-016, but the packages' starter and the Windows
  script listed only extra-games and synth-game as public, so a local table marked GE150 Pro "private" on the board
  and fetched it only after a GitHub sign-in. It joins the public lists (`PUBLIC_REPOS` in `launch.ts`,
  `$PublicRepos` in `game-table.ps1`, the package's notes and the three install guides): downloaded without a sign-in
  and shown without "private". Game keys (D-362) are unchanged: they cover only repositories GitHub reports as
  private, which GE150 Pro already wasn't, so a key never carried it; a key holder now gets it with the public games.
  Tables on the service already showed it as public (the service reads GitHub's flag). `tests/launcher.test.ts`
  keeps the lists and guides in step.
- **D-366 · 2026-12-01 · Klaus** — **Videos for Backgammon, FreeCell and FM-1 Synth; short YouTube links.** Klaus: "here
  are more videos to embedd in the respective game pages per template: Backgammon: https://youtu.be/APWGqk_xbJU
  Freecell: https://youtu.be/DbE1e7w6mkA FM1-synth: https://youtu.be/1TUPg8MP-4A And we can replace the link that we have
  for skat with this shorter one: https://youtu.be/D-wh7wDRM4Q". Each gets Skat's box (D-356, D-358, D-361): under
  "More about", the thumbnail with the play button and only the title, "<game> on the Game Table", one link to
  YouTube. Every box now links to the video's short address, `https://youtu.be/<id>` (Skat's is the same video). The
  test requires each box's title to be its page's name followed by "on the Game Table". The four links were checked
  live before release (from outside this session's sandbox, which can't reach YouTube).
- **D-367 · 2026-12-01 · Klaus** — **Played from the board, a name is typed on the board's keyboard.** Klaus: "on the
  board, when the "no phone" option is enabled and the deck shows on the right side, we can not edit the player name
  with the onscreen keyboard. That is somewhat ok because that option is intended for players with a upright monitor,
  but we should have the onscreen keyboard if that is technically not complex." The deck beside the board (D-175) is a
  frame of its own, and its name fields counted on a phone's keyboard, which the table's touchscreen doesn't have. Now,
  played from the board, a tap on the deck's name field (the name to take a seat with, and Change name, which opens it
  at once) opens the board's name keyboard (D-148) on the board, titled "Your name": `play.html` passes the deck's
  request to the board and the board's answer back. "Use this name" fills the deck's field and submits it there, so a
  refusal shows in the deck as before; Cancel sends nothing. A real keyboard still types into the deck's field, and once
  that field is gone (saved, or its sheet closed) the board's keyboard closes too; a name keyboard the board opened for
  itself is never closed by the deck. Phones and remote players are unchanged. `scripts/e2e/board_deck.py` takes the
  seat, renames on the board's keyboard, renames on a real keyboard and closes the sheet, each closing the keyboard.
- **D-368 · 2026-12-01 · Klaus** — **Game keys reviewed: fixes from a code review and a simplify pass.** Klaus: "we
  still have a lot of tokens until the reset later today. Do you want to do a /code-review and a /simplify ?" Reviewed:
  game keys (D-362, D-364, D-365: the service's routes and admin API, the console's section, the starter, the Windows
  script, the packages' workflow, the tests and guides) and the e2e job's apt retry (D-363). The service side held: a
  key is looked up only by its hash and logged only by its prefix; wrong, expired and revoked keys get the same 401,
  checked before any 404; the scope is resolved at each request against private repositories still on the list;
  revoking, deleting and expiry count from the next request; months, scope names, name length and the 1,000-key cap
  are checked before anything is stored. *Implementation (Claude):* three fixes, each with a test that failed before.
  - **A newer package replaces the old one without a half-deleted moment.** The starter deleted the installed folder
    in place and then renamed the new one in. A deletion that stops half way (on Windows, a file another program holds
    open) left a half-deleted games folder, and since `<name>.json` still named the old hash, every later download
    took it for the installed package ("unchanged") and the broken game stayed. Now the old folder is moved aside in one
    rename and deleted afterwards (`swapIn` in `scripts/package/game-keys.ts`); if moving it fails nothing has changed,
    and a crash between the two renames leaves no folder, which the next download fills. Downloads from GitHub
    (`fetchGames` in `launch.ts`) use the same function instead of their own copy of the steps.
    `tests/game-key-install.test.ts` makes the old folder's deletion fail half way.
  - **`download-games --json` with a key file that can't be read** printed only a line on stderr, no JSON. It now
    answers as for no key: one object with `status: "no-key"`, `exitCode: 1` and the file's reason as `message`.
  - **The Windows script's wrong command lines went to stdout.** An unknown option or command, an option without its
    value, or `-Json` without a command was written with `Write-Host`, which a redirected `powershell -File` sends to
    stdout, so `-Json` callers got text where they expected JSON or nothing. They now go to stderr (`Stop-Usage`), as
    the starter's own do; checked with PowerShell 7 on Linux, and statically in `tests/game-keys.test.ts`.
  - **Simplified:** the console's scope check takes the private repositories from `forGameKey`, the one place that
    says which repositories a key can reach, instead of repeating its filter.
  - **Left as they are:** the per-address limits can be spread over many addresses (an IPv6 range), as for access
    codes (D-113); a 256-bit key can't be guessed anyway. A malformed list from the service (no `key`) ends the starter
    with an error instead of exit 4: only a broken service sends one. The apt retry could meet a `dpkg` interrupted by
    its time-out, which apt then refuses until `dpkg --configure -a`; the time-out falls in the downloads, which apt's
    own 30-second time-out ends first, so this was not seen and not changed.
- **D-369 · 2026-12-01 · Claude** — **Fixes from a code review and a simplify pass of the website's game pages and the
  board's name keyboard for the deck (D-356 to D-361, D-366, D-367).** Klaus: "we still have a lot of tokens until the
  reset later today. Do you want to do a /code-review and a /simplify ?" Each finding was checked first; what was fixed
  has a check that failed before.
  1. **The side column stays in view only where it fits.** Since D-356 the links and the video box stand in one column
     that sticks 96 px under the top while the rules scroll. Skat's column is 753 px tall, FM-1 Synth's 660 px: in a
     1366 × 768 window (and Skat and FM-1 Synth at 1280 × 720) its end stayed below the window, so the video's title
     and part of its picture could not be seen until the rules (about 4 000 px) were over. A few lines in `game.html`
     now let the column scroll with the page (`.side-col.tall`) when it is taller than the window under its top; where
     it fits (1440 × 900, or any game without a video) it stays as before. `scripts/e2e/website.py` checks every game's
     page at 1366 × 768, 1280 × 720 and 1440 × 900, halfway down the rules.
  2. **A picture's size from an SVG with only a width or a height.** `pictureSize` took the missing one from the
     viewBox as it was (`width="64" viewBox="0 0 300 120"` gave 64 × 120 instead of 64 × 26), so such a picture would
     have had the wrong place kept and moved when it came (no rules picture today has only one). The other now follows
     the viewBox's proportions; `tests/site-games.test.ts`.
  3. **A check that could no longer fail:** a page without a video was checked for "youtube", but since D-366 the links
     are `youtu.be` and the thumbnails `i.ytimg.com`; it now looks for those.
  - **Simplified, no change on the page:** `.video-card` and its head share `.side-card`'s box and heading styles, and
    the thumbnail and the drawn suits one placement rule (computed styles compared before and after); the video box's
    own "no transition with reduced motion" goes, as the site's rule for reduced motion already ends every transition;
    in `play.html` the comment on switching back to the board alone stands over its own listener again. Skat's page:
    52 384 → 52 466 bytes, 15 880 → 15 987 compressed, within its bounds (54 000 and 16 000, D-323) but with little
    room left compressed: the next addition to a game's page needs a look at the bound.
  - **Looked at, no change:** the escaping in `site-games.ts` (the video's address, thumbnail, label and title; the
    pictures' sizes are numbers); the phone-only CSS (all of it under `max-width: 640px`; the phone's shorter reveal is
    overridden by reduced motion, which comes later); the reveal's observer (threshold 0, what is above the view shows
    at once); the lazy pictures' width and height; the messages between the deck, `play.html` and the board (each
    checks the origin and the window it comes from; the deck's observer and listener go with its field; a keyboard the
    board opened itself is never closed by the deck).
- **D-370 · 2026-12-02 · Klaus** — **GE150 Pro's page: a video with a note, and the web editor in the links.** Klaus:
  "There is also a new video for the GE150-pro page https://youtu.be/iyQmCAJi84E In this case I will need some text
  under the video: "This video is showing that the connected GE150 PRO is responding to the input on the game table
  and the phone, without demonstrating how the guitar sound changes, or any other detail about the sound pipeline. ""
  and "you should also add the https://klaushofrichter.github.io/ge150pro-editor/ link to the link box: this is our
  GE150 Webapp". The page gets the video box of D-356/D-358 ("GE150 Pro on the Game Table") and, for this video only,
  his text under the title: `GameVideo` gains an optional `note`, styled as the links' notes (no new style, so the
  pages stay within their size budget, D-323); the other videos keep only their titles (D-361). The links start with
  "GE150 Pro web editor", the companion web app (already in the game's rules, ge150pro-game E-036). The video was
  checked live before release (public, by Klaus Hofrichter, thumbnail served). `tests/site-games.test.ts`: the five
  pages with a video, and a note on GE150 Pro's only.
- **D-371 · 2026-12-02 · Klaus** — **The landing page: "Install" on the gamers' card, a yellow Build the table button.**
  Klaus, with screenshots: "the "start here" badge (screenshot) should say "install"" and "the "build the table" button
  (screenshot 2) should be a yellow background button for higher attention". The Gamers card's badge reads **Install**,
  and the table section's **Build the table →** is the site's primary (brass) button, like Build a game and the game
  directory. `tests/website.test.ts` checks both.
- **D-372 · 2026-12-02 · Klaus** — **A picture in a game's rules enlarges when tapped.** Klaus: "in the rules for
  Starforge, we have images associated to the action cards. when the image is tapped, I would like to see a larger
  version, which goes away on a second tap." For every game, since the platform shows the rules: in the phone's Rules
  sheet and on the website's game pages, a tapped picture shows as large as the screen allows over a dimmed page; a
  tap anywhere closes it (Escape too, on the phone), and the sheet stays open. A picture inside a link stays a link.
  The Skat page's size budget (D-323) grows from 54 000 / 16 000 to 55 000 / 16 300 bytes for the few lines this takes,
  as D-369 foresaw. `scripts/e2e/play.py rules` taps the first picture of every game's rules, checks it is large and
  closes with a tap, leaving the sheet open.
- **D-373 · 2026-12-02 · Klaus** — **A choice can be shown as pictures, in a window of its own that turns; the window
  that chooses a game stays in the middle.** Klaus, about a game's long choice (a map): "in the settings before starting
  a … game, there is a pulldown that allows to select the "factory". The pulldown is our own, and it extends beyond the
  screen, and can't scrolled. Picking the factory is actually an important part of the game. can we open another window
  when touching the "factory" in the settings?", with "the window should be orientable to the four directions. It
  should show a set of cards with the name of the factory and the size … It should show a thumbnail of the factory
  layout, if that is possible … the window needs to be able to handle the number of factory layouts that we have, i.e.
  ensure that the field of factories can be scrolled when needed", and "a one/two finger scroll is good enough, we do
  not need a scrollbar. If we do the scrollbar, we want to use the "thick" scrollbar." And: "When the board is in
  East/West orientation, and we select [the game] in the lobby, we see the "settings". when then touching "factory",
  the window is not centered anymore."
  - **The picture choice, for any game** (agreed with Klaus as a platform feature, not one game's window): a setting
    of type `enum` with `pictures: { value: { image?, detail? } }`. On the board, in the window that chooses the game
    and in the settings window, the value chosen shows as a button with its picture, name and detail; a tap opens a
    window of cards, one per value: its picture (a path in the game's `assets/`), its name (`labels`) and a short
    detail (such as the size). A tap on a card picks it and closes the window; ✕, Escape or a tap beside it close it
    without a change. It starts facing the edge the board's windows face and follows the board while they do; four
    turn buttons, one on each side, turn the whole window to read from any edge, as a game's own explanation window already did, and
    from then on it keeps that edge (a remote board, upright for its player, has none). The cards scroll for one or two
    fingers, with the wide bar (D-306), when they don't fit. The settings' rules hold: a picture choice is set only
    before the start (an open window goes when the game starts, the game changes or the setting stops applying, and the
    row is then locked as any other), only while it applies (`when`, D-245), and a board that may only watch cannot open
    the window that chooses a game. The manifest checks that `pictures` is on an `enum`, names its values, and points
    inside `assets/`; a table with an older platform drops the field and shows the pulldown as before.
  - **The window that chooses a game stays in the middle of the screen and on it.** A long list opened from a pulldown
    (D-248) made the window taller than the screen: it could not scroll, and facing east or west, where its height lies
    across the screen, it moved out of the middle (the grid put an item taller than the screen at its start). It now
    keeps the middle whatever its size, is at most the screen's height (facing north or south) or width (facing east or
    west), and scrolls inside, for a finger with the wide bar.
  - *Implementation (Claude):* `apps/table-host/public/board/picture-choice.js` (what the cards say, the turn buttons;
    `tests/picture-choice.test.ts`) and `openPictureChoice` in `board.js`; `faceFront` marks a window lying across the
    screen (`faces-side`) for its CSS. `scripts/e2e/picture_choice.py` uses the test game Orchard
    (`tests/fixtures/picture-choice`) at all four edges: the window that chooses the game centred and on the screen,
    also with a 24-entry pulldown open; the window of cards centred, facing the board, its pictures loaded, scrolling
    with a drag in its own frame without picking, each turn button, picking; then the settings window (✕, Escape and a
    tap beside it change nothing, following the board until turned by hand, the dependent setting, the window gone and
    the row locked at the start).
- **D-374 · 2026-12-02 · Claude** — **The wide bar comes when the content grows, not only when the window does.** Release
  #536's e2e failed in `picture_choice.py`: "no wide bar on the window" with the game window's pulldown list open. The
  board kit's `touchScroll` (D-306) measured its bar again only when the scroller's own box changed size (a
  `ResizeObserver` on it); a list opened in a window already at its greatest height adds content without changing the
  window's size, so the bar stayed hidden until something else redrew the window (locally a redraw usually came in
  time, in CI not). It now measures again whenever content inside is added or taken away (a `MutationObserver`,
  childList and subtree, once per batch; adding its own rail settles after one round), and only towards more: when
  the content shrinks the bar is left to a change of size and the caller's own call, as before, since a window drawn anew
  in two steps has less content for a moment and hiding the bar then made it flicker (CI caught it in `touch_scroll.py`:
  the thumb gone right after the bar was measured). The check waits up to a second
  for the bar instead of looking at the instant of the click. `picture_choice.py` passed five times in a row with this,
  `touch_scroll.py` and the unit tests too.
- **D-375 · 2026-12-02 · Klaus** — **The e2e suite runs in 4 shards side by side.** Klaus: "It is suggested that you
  would split and parallelize some workflow. Go ahead with that." The review he forwarded: releases take about 18
  minutes of checks (41 at the slowest) with no wait for a runner; almost all of it is the e2e suite, about 37 browser
  scripts one after another, with setup under a minute; 11 release check runs failed that week, each costing a full
  re-run. Its advice: log how long each script takes, then run the suite as 3–4 parallel jobs on GitHub's machines
  (free for public repositories), from about 18 minutes to roughly 7, keeping the required check's name `e2e`.
  Measured from the logs of two green runs on `main` (jobs 143769375417 and 143679784092): the e2e job took 21.6 and
  21.2 minutes, its `run-all.sh` step 20.1, setup 0.8 and the Docker runbook 0.5; the 51 checks (`play.py` once per
  game) 1195 s in all. The `test` job takes about a minute and stays one job.

  | Seconds | Checks |
  | ---: | --- |
  | 402 | `website.py` |
  | 115, 73, 65, 59 | `codes.py`, `freecell.py`, `play.py pachisi`, `extra.py` |
  | 36–29 | `watch_lobby.py`, `remote.py`, `retention.py`, `admin.py` |
  | 19–10 | `layout.py`, `card_sling.py`, `away.py`, `next_hand.py`, `picture_choice.py`, `play.py roulette`, `seats_full.py`, `watch.py`, `touch_scroll.py`, `developer.py`, `one_board.py`, `exchange_ai.py`, `screensaver.py` |
  | under 10 | the other 30 |

  `scripts/e2e/run-all.sh --shard N/4` runs one shard: a table at its top lists every check with its shard and its
  seconds, in the order they ran before. Shard 1 is `website.py` alone (402 s, the floor for any split unless that
  script is split itself); shards 2–4 hold the rest at about 275 s each, the Docker runbook (31 s) counted in shard 4,
  where it runs. Shard 2 keeps all `play.py` games and `layout.py`, the checks on the dev Table Host, in their old
  order. Every shard repeats the setup and starts its own dev Table Host on 8090. Without `--shard` it runs every check
  as before; `--list` prints a shard's checks. Each check's seconds are printed after it and, as a table, into the
  job's summary and `times.md` in its screenshots. In `production-checks.yml` the job `e2e-shard` is a matrix named
  `e2e (1/4)` … `e2e (4/4)` (no fail-fast, 30 minutes, the script 20; apt retry (D-363), cache and `ubuntu-latest`
  kept), each uploading `e2e-screenshots-N`; the job `e2e` needs them, runs always and fails unless all succeeded, so
  `production`'s required check `e2e` is unchanged (as `codeql` for its matrix). `tests/e2e-shards.test.ts` fails
  when a script of `scripts/e2e/` is in no shard or a check in two, when the shards together differ from the whole
  run, or when the workflow's matrix differs from the table. A new check goes into the shortest shard; the times in
  the job summaries show when the table needs balancing again.

  The first run on the pull request failed in two shards for reasons the split only made likelier, and both were
  fixed rather than re-run: (1) in shard 1, apt's download outlasted the first 270 s attempt; `timeout` ended
  Playwright's installer but not the apt-get it had started as root, so both retries failed at once on dpkg's lock.
  apt now waits up to 5 minutes for that lock (`DPkg::Lock::Timeout`), so a retry takes over when the stalled one
  ends; four shards run this step four times as often. (2) In shard 3, `touch_scroll.py` found no box for the bar's
  thumb right after measuring the bar (the flicker D-374 describes: a window drawn anew takes the bar out until the
  next frame puts it back, D-327); it now waits up to 2 s for the thumb and the bar to show before taking their box.
- **D-376 · 2026-12-02 · Klaus** — **Release PRs don't test the same code twice.** Klaus approved the proposal ("Do
  all except 4"): "the release PR's checks confirm that the exact same code (compared by Git tree, so squash merges
  count) already passed on main, and report green within a minute. They run the full suite only when the code
  differs", with the required check names unchanged and a summary saying "already tested on <sha> (run <link>)" so
  Cluster, who merges releases, can verify it. Cluster's condition: "'Already tested' only when all required checks
  passed on exactly the same code and test setup, otherwise the full suite runs." *Why:* each change ran the full
  checks twice, on its PR into `main` and again on the release PR, usually on code that had just been tested.
  *Implementation (Claude):* `.github/scripts/already-tested.sh` (the same script as in the game repositories) is the
  step after checkout in `test`, each `e2e (n/4)` and `windows`. Every run records, as a notice annotation on its
  check run, the Git tree it tests and its setup: the digest of `node:26-bookworm-slim`, which both Dockerfiles and the
  Docker runbook build from, and the `production` commit of extra-games that the runbook adds (Part B). Both are
  resolved at the start of each job and used by its steps (the image is pulled by digest and tagged before the
  builds; `scripts/ci/local-docker-runbook.sh` checks out `EXTRA_GAMES_SHA`), so a run uses exactly what it records.
  On a release PR (a PR into `production`) the step looks at the PR head, main's commits with the release's tree and
  the heads of the PRs that produced them. When every gated check last passed there with the same tree and setup,
  each job writes "already tested on <sha> with node-image <digest>, extra-games <sha> (run <link>)" to its summary
  and skips its remaining steps; it still reports under its own name, and `e2e` still collects the shards. Anything
  else runs the full suite: another tree; a new base image or extra-games commit; a run that recorded no setup; a
  check that failed or was cancelled last on that code; a check that branch protection requires on `production` and
  that the gate neither covers nor always runs; any API error. The game-version check still runs on an
  already-tested release (it compares with `production`). `codeql` always runs. The same setup means the same tree
  (code, workflows, lockfiles, the pinned Playwright and Node) and the same recorded inputs; the runner images, the
  browser's system packages from apt and Playwright's own Python dependencies count as the runner's. PRs into `main`
  and pushes only record. Tests: `.github/scripts/already-tested.test.sh` (run by `test`), `tests/ci-scripts.test.ts`
  (the runbook's pinned commit), `tests/e2e-shards.test.ts` (every shard gated; the recorded image is the
  Dockerfiles').
- **D-377 · 2026-12-02 · Klaus** — **Failed checks of two weeks listed; the bar's flicker, the registry sign-in and the
  deploy's push fixed at their cause.** Klaus: "fewer failed runs: list every failed check of the last two weeks, sorted into real bugs and
  flaky tests, and fix the flaky ones the way we did today, with a root cause and a test, not more retries." The list,
  with every failed run of the Game Table repositories from 18 November to 2 December and what fixed it, is
  `docs/runbooks/ci-failures-2026-12.md` (private repositories named only as such). Here:
  1. **The wide bar hides only when there is still less to scroll a frame later.** After D-374, #538's CI still found
     the thumb with no box right after the bar was measured, and masked it with a 2 s wait (D-375). The cause is
     `touchScroll()`'s `update()`: it hid the bar the moment there was less to scroll, and a window drawn anew in two
     steps, or measured by its caller between them (`setPanel` calls `touchScroll(panel)` right after a redraw), has
     less content for a moment, so the bar went and came back. Now less to scroll hides the bar (and the `scrolls`
     class) only when that still holds one animation frame later; more shows it at once, as before. Opening and
     redrawing the settings window did not show it here even at 6× CPU throttling, so `touch_scroll.py` now checks it
     deterministically on a scroller of its own: every `hidden` set on the bar is recorded as it happens (a
     MutationObserver with old values) while the content is drawn anew at once, in two steps with the caller's
     `touchScroll` between them, and resized; and really less to scroll must still hide the bar within two frames.
     Before the change it failed 10 times out of 10 redraws; after it, the check passed six runs in a row, as did
     `picture_choice.py` and the unit tests. #538's wait is gone: the check takes the thumb's box at once and fails if
     there is none.
  2. **The main build signs in to ghcr.io up to three times.** `Build main` failed on 2 Dec at `docker/login-action`:
     ghcr.io answered "503 Service Unavailable" (the table host's image job was cancelled with it). The sign-in is now
     `scripts/ci/registry-login.sh`: three attempts, 15 and 30 s apart, then it fails. Only the sign-in is retried, not
     the build or the push. `tests/ci-scripts.test.ts` runs it with a stand-in `docker` that fails twice (signed in on
     the third), always (fails after three), and checks that `build-push.yml` uses it.
  3. **The production deploy pushes each image tag up to three times.** The deploy of 1 Dec failed at `docker push`:
     ghcr.io answered a layer upload with "unknown blob", and the run passed when re-run. Each `docker push` of
     `deploy-production.yml` (the SHA tags before the deploy, `v<version>` and `latest` after the smoke test) is now
     `scripts/ci/registry-push.sh`: three attempts, 15 and 30 s apart, then the step fails. Only the push is retried;
     pushing a tag again is safe, as the registry keeps the layers it has. `tests/ci-scripts.test.ts` runs it with a
     stand-in `docker` that answers "unknown blob" twice (pushed on the third) and always (fails after three), and
     checks that the workflow pushes only through it.
  *Implementation (Claude):* `apps/table-host/public/shared/board-kit.js` (`touchScroll`), `scripts/e2e/touch_scroll.py`,
  `scripts/ci/registry-login.sh`, `scripts/ci/registry-push.sh`, `.github/workflows/build-push.yml`,
  `.github/workflows/deploy-production.yml`, `tests/ci-scripts.test.ts`,
  `docs/runbooks/ci-failures-2026-12.md`.
- **D-378 · 2026-12-02 · Claude** — **The wide bar counts only what really scrolls.** extra-games release #167 failed in
  Skat's check beside the board: "the wide bar shows before the hint is open". Skat's page is cut off (overflow
  hidden) until its hint opens, and the board kit's `touchScroll` counted the cut-off content as something to scroll;
  before D-374 it measured only on its own calls and resizes, so the bar stayed hidden, but D-374/D-377 measure again
  whenever the content changes, and the bar came while the hint was still closed. `touchScroll` now counts content
  only while the element really scrolls (`overflow-y` auto, scroll or overlay). `scripts/e2e/touch_scroll.py` builds
  such a page, changes its content five times (no bar), then lets it scroll (the bar comes); it failed before this
  change and passed three times after, and extra-games' Skat check passes against it.
- **D-379 · 2026-12-03 · Klaus** — **Request to join, and shorter codes.** "It shows the deck when attempting to
  connect without a code. I would like to add a button "Request to join". The button should show only when the game
  board is in Lobby Mode and a new player can actually join. When tapped, it should show a subwindow that shows the
  name in an entry field (i.e. it can be changed), and there is a cancel and request button. If the name is already
  used in the game, the "request" button is disabled. If "request" is used, the game shows a pop-up window over the QR
  code that shows "Let <name> join the board?" with a "yes"/"no" option. If "no", the deck shows that this request is
  rejected and after "OK" on the deck we are back at the original place. If "yes", the board adds the player as usual
  with a code and the deck shows the usual screen as if one had joined with a code." And: "a four number code will be
  good enough for the local setup - this is a secure environment, no external access happens. For the remote access we
  should maintain the eight character code length. Generate that remote code with letters only, to simplify entry on
  a mobile device. I understand that this is a reduction in security, but accept it." And: "leave the console access
  codes as they are." This replaces D-026's format for the local join code and the remote invite code; the console's
  access codes (D-113) and the pairing codes keep the alphabet of D-033.
  - **Codes.** The local join code (on the board, in its QR code and in `/j/…`) and a local exchange's code (D-159)
    are 4 digits, 0000 to 9999, each equally likely (`randomInt` of `node:crypto`), and never the same as each other.
    The phone's code field opens the number pad (`inputmode="numeric"`, 4 digits) and says "Type the 4 digits the
    board shows". A remote player's invite code is 8 letters from A to Z without I and O (24 letters, about 36.7 bits
    instead of 40), so it is typed on a phone's letter keyboard and read aloud without "one or I?". Pairing (6) and
    access codes (8, `ABCD-EFGH`) are unchanged.
  - **Old codes.** An invite made before keeps working until it expires (a day at most): the service looks invites up
    by the hash of the code, whatever its letters. Remote sessions and the sessions phones keep are random tokens, not
    codes, and are unchanged. A local join code is new at every start of the table anyway (D-066); an old link
    (`/j/ABCD2345`) still opens the deck, which says the code is no longer current and asks for the 4 digits (D-309).
  - **Wrong codes.** 10 000 codes are few, so the table limits guessing (`code-guard.ts`), where before it did not
    limit it at all: a wrong 4-digit code from a phone's seat check (`/j/<code>/seat`) or its hello counts. 10 wrong
    codes from one address within 10 minutes lock it out for 10 minutes; 30 from all addresses together within 10
    minutes pause every code check for 10 minutes. While locked, a code is not compared, so the answer (429, with the
    reason and a pointer to *Request to join*) tells nothing. One address tries at most 10 codes per 20 minutes, about
    0.3 % of the codes an hour; all together at most 30 per 20 minutes, about 0.9 % an hour; and every start of the
    table makes a new code. Codes of another length (an old 8-character link, a typing slip) don't count. Request to
    join, phones already seated (their session) and the deck beside the board (the table key) are not affected. The
    service's invite lookups keep their limit (D-075, D-202).
  - **The phone.** On the code screen (a phone without a code, or with one that is not current) *Request to join*
    shows under *Join* only while the table is in the lobby (no game running or ending) with a seat free for a new
    player (D-129), and not while the table is played from its board (D-175); the page asks the table every 4 s, as
    for "no free seat". It opens a sheet with the remembered or suggested name (D-307, D-244) in a field, *Cancel* and
    *Request*. *Request* is disabled with the reason while the name is empty, taken at the table (any case, as
    joining), ends in "(AI)", or is the name of another phone's request; the table checks as the name is typed. Then the
    sheet says "Let <name> join the board?" and how many ask before; *Cancel request* takes it back. Yes: the table
    seats the player and hands this phone the session, which it keeps as after a join with the code, and the deck
    opens; a typed name is kept on the phone (D-307). No: "Your request was declined"; no answer in time: "Nobody
    answered"; the lobby closing or the seats filling: why. *OK* goes back to the code screen.
  - **The board.** The question lies over the QR code inside the join panel, so it faces the board's edge with the
    lobby (east and west too) and leaves the rest of the lobby free: "Let <name> join the board?", *No* and *Yes*, and
    how many more ask after it. Yes seats the player exactly as the code does (`join` with the current code: name rules,
    the free seat, the session; a player an AI player stood in for gets the seat back, D-222); if that is refused (the
    name taken meanwhile), the board shows why and the phone hears it. Only the table's own board: remote boards never
    get the request.
  - **Limits.** One request is asked at a time; up to 5 wait at once, oldest first, and more are refused until one
    ends. A phone (its address) asks at most once in 10 s and 4 times a minute; asking again ends its earlier request.
    A request ends unanswered after 2 minutes (`JOIN_REQUEST_TTL_MS` shortens it for the browser check). When a game
    starts or the last seat is taken, the requests still waiting end with the reason. A phone seated by Yes that does
    not connect within 30 s goes as an away phone would (D-192). Remote players can't ask: they keep their invites.
  - **API.** Unauthenticated, at the table only (never over remote play, only from a private address):
    `GET /join-requests/check[?name=]` → `{open, reason, name, nameError}`; `POST /join-requests {name}` → 201
    `{request, status, position, expiresAt}` (409 `closed`/`name-taken`, 429 `too-many`); `GET /join-requests/{request}`
    → `{status: "waiting", position}`, `{status: "accepted", sessionToken, name}` or `{status, message}` for declined,
    expired, ended and cancelled; `DELETE /join-requests/{request}`. The board answers with
    `POST /api/v1/join-requests/{id} {allow}` (the table key; refused to remote players); the lobby state carries
    `joinRequest: {id, name, expiresAt, waiting}` (null for remote clients).
  *Implementation (Claude):* `apps/table-host/src/join-requests.ts`, `apps/table-host/src/code-guard.ts`, `table.ts`
  (`requestToJoin`, `answerJoinRequest`), `server.ts`, `deck.js` (`renderCode`, `openAsk`), `board.js` (`joinAsk`),
  `packages/protocol` (`JOIN_CODE_DIGITS`, `INVITE_ALPHABET`), `apps/cloud/src/access-codes.ts` (`newInviteCode`).
  Checks: `tests/request-join.test.ts` (the lifecycle: Yes, No, expiry, a game starting, the seats filling, taken names,
  limits, the queue, remote refused; the code formats and the lock-out), updated code formats in
  `tests/lobby.test.ts`, `tests/away.test.ts`, `tests/cloud.test.ts`, `tests/service.test.ts`, `tests/remote.test.ts`,
  an old-format invite in `tests/store.test.ts`; `scripts/e2e/request_join.py` (new, shard 4), and the 4 digits in
  `scripts/e2e/join_restart.py` and `scripts/e2e/local_table.py`.
- **D-380 · 2026-12-03 · Claude** — **The coinflip check presses the bar's thumb where it is after the resize.**
  `play.py coinflip` failed in a full local run: "dragging the bar did not scroll Awards and Results". It sets a
  420 px high viewport, waits for the window's wide bar (D-306) and measures its thumb. Awards and Results already
  scrolls a little at 1080 px (885 px of content in 864 px here), so the bar was there before the resize and the wait
  passed at once; the thumb was measured with its size for the old window (827 px in an 848 px bar), and the bar's
  ResizeObserver sized it for the new one (90 px in 267 px) a frame later. The press landed below the bar, on the
  window's body, and nothing scrolled (an instrumented run logged the press's target, the thumb's box and `scrollTop`).
  In CI the window does not scroll at 1080 px, so the wait waited for the resize and the check passed. The product is
  right: the bar is measured again in the frame of the resize, before anyone can press it. The check now measures the
  bar once it is sized for the window as it is (its height is the window's less 16 px) and two measurements a frame
  apart are equal, and asserts that the thumb lies on the bar before it presses. Before: 7 of 10 runs failed locally;
  after: 10 of 10 passed.
  *Implementation (Claude):* `scripts/e2e/play.py` (`coinflip`), `docs/runbooks/ci-failures-2026-12.md`.
- **D-381 · 2026-12-03 · Claude** — **A window drawn anew keeps its panel.** PR #546's e2e (a change only to
  `play.py`) failed in `touch_scroll.py`: ".overlay.advanced .panel .scroll-thumb is not on the screen right after the
  bar was measured (D-377)". The bar never left the screen: the board's `setPanel` drew a window anew by replacing its
  whole markup, panel included, and Advanced is drawn anew about 30 ms after it opens, when the platform's version
  (`GET /version`) arrives. The new panel had its bar and thumb at once (checked in a MutationObserver right after each
  redraw: `scrolls` set, the bar shown, the thumb 279 px high), but the thumb the check had just found was the old
  panel's, out of the page by the time its box was asked for, so Playwright had no box. The same replacement is a
  real fault for a person: a finger dragging the window, or its thumb, when it is drawn anew loses the drag, since what
  it started on is gone. With `/version` held back by up to 300 ms in the browser, `touch_scroll.py` failed 8 times out
  of 20 with "one finger dragged up by 120 px scrolled by 15…90"; held back up to 60 ms, 3 of 20 with CI's message;
  without the delay 0 of 20 (and 0 of 20 at 4× CPU throttling), which is why CI rarely sees it.
  `setPanel` now keeps the panel element when the window is drawn anew: only what is inside it is replaced (the bar's
  rail stays where it is, so a thumb in hand is not let go), the panel takes the new markup's attributes and classes,
  and keeps the classes `touchScroll` and `faceFront` give it and its turn. `touch_scroll.py` checks that the Settings
  and Advanced windows keep the same panel while they are open, Advanced until its version has arrived; that fails
  every time without the change. After it: 0 of 20 runs plain, 0 of 20 with `/version` held back up to 60 ms and to
  300 ms, and 0 of 20 at 4× throttling with up to 100 ms; `picture_choice.py`, `settings_choice.py`, the exchange,
  watch, game data and layout checks, `play.py` and the unit tests passed. (`play.py coinflip`'s "dragging the bar did
  not scroll Awards and Results" fails now and then with and without this change; #546 deals with it, D-380.) No wait
  was added: the thumb's box is still taken at once.
  *Implementation (Claude):* `apps/table-host/public/board/board.js` (`setPanel`), `scripts/e2e/touch_scroll.py`.
- **D-382 · 2026-12-03 · Klaus** — **The lobby's pages of games move with the finger.** "In the lobby, there are three
  game squares, that show pages of games that are available. Users can use left/right or direct page access. They can
  also swipe. When swiping, it only shows the current page and reveals the new page with three squares when the swipe
  ends. I would like to keep the pagination, but the swipe should show the new page content while the swipe happens.
  So there are up to four game titles visible (two of three complete, and possibly a third and fourth partially). It's
  OK to "snap" to pages with an animation when the swipe movement ends in-between pages." The pages stay pages of
  three, round and round (D-295), with the arrows, the dots and the count. They are now a strip: the page shown in its
  grid and, while a finger drags it or a page slides in, the pages beside it, a grid's width apart (with the gap
  between two tiles), cut off at the grid's edges. The strip follows the finger 1:1 (in the lobby's own left and right,
  however the board turns, D-295), at most one page either way, so mid-swipe up to four titles show: two whole, two
  cut. Let go and it snaps, with a slide of 120–320 ms (the shorter the less is left), to the nearest page: past half a
  page turns it (D-295's fifth of the width, at most 80 px, is gone), short of it springs back; a quick flick (450 px a
  second or faster over the last 100 ms, the way it was dragged) turns the page however short the drag, and a flick
  back the other way returns to the page it started on. There is no end to clamp at: past the last page comes the first
  (D-295), so the page beside the last is the first. The arrows and the dots slide the same strip (a dot's later page
  comes in from the right, as before); the dots, and what a tap or the browser checks see, are the new page at once, the
  slide runs on top. The first movement decides (past 12 px): along the pages it is a swipe, up or down it never becomes
  one; either drag is not a tap, and a new press is never swallowed as the click of an earlier drag. With *reduce
  motion* the strip still follows the finger (that is the person moving it), but the arrows, the dots and a let-go
  swipe jump. A lobby message that redraws the lobby mid-drag keeps the strip under the finger; one mid-slide ends it at
  rest. Nothing is kept between drags: a resize, a turn of the board or a changed list of games is measured at the next
  drag. The strip moves by `translate3d` on one element. The phone has no pager; the website's photo stack (D-330)
  already follows the finger and its screenshot carousel (D-344) scrolls natively, so neither changed.
  *Implementation (Claude):* `apps/table-host/public/board/games-pager.js` (new: the page and snap arithmetic),
  `board.js` (`gameTiles`, `showPage`, `slideStrip`, `keepStrip`, the swipe handlers), `board.css` (`.games-view`,
  `.games-track`, `.games-peek`; the slide keyframes are gone). Checks: `tests/games-pager.test.ts`;
  `scripts/e2e/lobby_swipe.py` (new, shard 2: mid-drag the next page in sight and moving, four titles, a redraw
  mid-drag, past half, a short slow drag, flicks both ways and round the end, up-or-down first, arrows and dots, a tap
  and a drag on a tile, a resize, reduce motion); `layout.py`'s swipe on a board facing west passes unchanged.
- **D-383 · 2026-12-03 · Claude** — **The apt retry of the browser's system packages, hardened (D-375).** A review of
  D-375's step "Chromium's system dependencies" found: apt waited up to 300 s for dpkg's lock, longer than a try
  (`timeout 270`), so a try waiting for the lock of the try before it could never succeed; a try ended mid-install left
  dpkg interrupted, which apt refuses until `dpkg --configure -a`; the loop also waited after its last try; it always
  used `sudo`, though a job on a self-hosted runner can run as root; and the `e2e-shard` job's cap was below the step's
  worst case. Now apt waits at most 120 s for the lock (`DPkg::Lock::Timeout "120"`); each try is `timeout -k 10 270`
  (killed 10 s after its SIGTERM); before the second and third try the step waits 15, then 30 s and, as root, runs
  `dpkg --configure -a` and `apt-get -f install -y` (within `timeout -k 5 90`, failures ignored), so dpkg finishes what
  an ended try left, and the apt-get that try started as root, which `timeout` cannot end, is bounded by apt's own
  30-second time-outs while the next try waits for its lock; `sudo` is used only when not root
  (`SUDO=$([ "$(id -u)" = 0 ] || echo sudo)`). The worst case is 3 × 280 s + 45 s + 2 × 95 s, about 18 minutes: the
  step's cap goes from 15 to 20 minutes and the `e2e-shard` job's from 30 to 60, enough for the setup, the browser, this
  step and the browser checks with their own caps. The shards still run only on GitHub's runners; the step is the same
  as the game repositories'. Only this setup is retried, never a check. *Implementation (Claude):*
  `.github/workflows/production-checks.yml`.
- **D-384 · 2026-12-03 · Claude** — **A review of D-379 to D-382: an old code is not asked about again, a request
  cancelled on its way is taken back, and a twitch as the finger lifts is no flick.** A correctness review of the day's
  changes found three faults, each shown by a check that failed before the change and passes after:
  1. **A phone waiting for a seat stops asking with a code that no longer works.** A phone that scanned the code while
     the table was full asks every 4 s whether a seat is free (D-129). When the board made a new code, or the table
     restarted, it said "This code is no longer current" (D-309) but went on asking with the old code, and since D-379
     every one of those answers is a wrong code: the phone was locked out after 40 s, and three such phones paused every
     code at the table for 10 minutes. It now stops asking on a refused code (403) or a lock-out (429).
     `seats_full.py` makes a new code while a phone waits and allows it one refused answer in 9 s (it had three).
  2. **Cancel while the request is on its way takes it back.** *Cancel* (or Escape) on the Request to join sheet after
     *Request* but before the table answered closed the sheet; the answer then arrived, the request stayed on the board,
     the closed sheet asked about it every 1.5 s, and a Yes seated the phone that had cancelled. The request is now taken
     back as soon as it arrives. `request_join.py` holds Eve's request back, cancels, lets it go: before, the board
     still asked and her phone asked twice in 4 s; now neither.
  3. **A flick is measured from where the finger was 100 ms before it lets go** (D-382: "450 px a second or faster
     over the last 100 ms"). It was measured from the first position *inside* those 100 ms, so a finger held still
     that twitched a few pixels in the last milliseconds (a touchscreen's lift-off jitter) read as a fast flick and
     turned the page after a short slow drag (4 px in 4 ms: 1 px/ms; over the last 100 ms it is 0.04 px/ms).
     `tests/games-pager.test.ts` has the case.
  Also simpler, behaviour unchanged: `touchScroll`'s two MutationObservers (D-327 and D-374) are one; the pager's slide
  is a timer, not an object; the request sheet's two copies of its teardown are one; `code-guard.ts` words its minutes
  once. Looked at and left: the join code is compared as a string, not in constant time (4 digits behind the lock-out,
  over a network; nothing to learn from a few nanoseconds); answering a request as it expires (the lookup ends it first,
  so the board's Yes gets "ended already", quietly); the requests and the code guard's memory (bounded by the per-phone
  limits, the queue and the guard's 1000 addresses); `setPanel`'s merging (only `touchScroll`'s and `faceFront`'s
  classes are put on a panel by code, and kept; its turn is kept for `touchScroll`'s measuring before `faceFront`).
  *Implementation (Claude):* `apps/table-host/public/deck/deck.js` (`checkSeat`, `openAsk`),
  `apps/table-host/public/board/games-pager.js` (`releaseSpeed`), `apps/table-host/public/shared/board-kit.js`,
  `apps/table-host/public/board/board.js`, `apps/table-host/src/code-guard.ts`; checks `scripts/e2e/seats_full.py`,
  `scripts/e2e/request_join.py` (and its wait for 4 requests a minute), `tests/games-pager.test.ts`.
- **D-385 · 2026-12-03 · Klaus** — **FreeCell: cards going home by themselves are seen one after the other.** "In
  Freecell, when the cards are directly solveable without any movement, the game immediately shows the final stage
  with the four foundations filled up. I would like to see the solution, the game should move one card after another
  with a little delay, e.g. a quarter second. Right now the delay seems very short only". The rules still send every
  card that goes home by itself in the update of the move that set them off (deterministic, unchanged); the board
  paces them. Before, it started them 90 ms apart while each slide takes 230 ms, so they flew together, every card's
  sound played at once and "Solved!" with its fanfare showed before they arrived.
  - **A quarter second per card** (`HOME_PACE`, 250 ms): the first starts when the move's own card has landed, each next
    one when the one before has. This is every run home by itself, not only the last one that finishes the game: a
    move that sends three cards home in the middle of a game shows them in turn too (the same rule, as asked).
  - **Each card's sound when it starts to move; the win when the last has landed.** The fanfare, "Solved! …" and its
    look (`fc-won`) come 80 ms after the last card's slide is due to end (a browser starts a slide at its next frame);
    the *Home* count goes up as each card leaves. `whenIdle()` waits for the win, so a replay or a board catching up
    waits for the run.
  - **A new update that moves cards ends the run:** Undo, Start again, another deal or the next move clears the sounds
    and the win still to come; cards on their way go straight to their new place from where they are. An update that
    moves nothing (a hint, the house rule) leaves the run going.
  - **Input during a run:** the cards can't be picked up or tapped until the last has landed (the rules have moved them
    already; a card could otherwise be taken from where it is no longer). The buttons stay; what they ask, the rules
    decide (Undo mid-run takes the move back with its cards).
  - The board's slides don't follow *reduce motion* (no game does; only the lobby's pager, D-382), so neither does this.
    The deal is dealt out as before.
  *Implementation (Claude):* `games/freecell/assets/pace.js` (new: the schedule of an update's slides, sounds and win),
  `games/freecell/board.js` (`update`, `status`, the run's timers), `how-to-play.md` (and the website's copy,
  `apps/cloud/public/site-games/freecell.json`); FreeCell 2026.12.03.1. Checks: `tests/freecell-pace.test.ts` (new);
  `scripts/e2e/freecell.py`: the last move of deal 1 sends about a dozen cards home, each landing 250 ms after the one
  before, each one's sound a quarter second apart, "Solved" and its sound only after the last has landed; a tap on a
  card while four or more go home makes no move.
- **D-386 · 2026-12-05 · Klaus (cluster's rule)** — **The release notes start with a summary of the commits, as Tasker's.**
  The cluster's rule for every repository with a deploy workflow: the notes list the commits since the previous
  release, each subject in bold with its explanation (the commit message) below it, and a link comparing the two
  versions, at the top; then the existing "Verified at release". `scripts/release-notes.sh` now does that with Tasker's
  `section` (commits oldest first, merge commits and the Co-Authored-By, Claude-Session and Signed-off-by lines left
  out, matched in any case since squash merges write "Co-authored-by"): first "Changes to the tables and the site"
  (commits touching `apps/` or `games/`), then "Documentation and development", then the comparison. The curated
  CHANGELOG notes (D-173) follow under "Notes", then "Verified at release". `deploy-production.yml` already checks out
  the whole history (`fetch-depth: 0`). Tested by rendering v2026.12.03.2 and v2026.12.03.3 against their previous
  releases; existing releases keep their notes. *Implementation (Claude):* `scripts/release-notes.sh`.
- **D-387 · 2026-12-08 · Klaus** — **FreeCell: cards going home by themselves twice as fast, and seen one after the
  other at the end of a game too.** "regarding the Freecell auto-move to the Foundation: * make it 2x faster * when
  the final automove to the foundation happens, the game shows first all cards in the foundation, and then makes the
  sounds of the cards moving but there are no cards. Doublecheck the movement when the game is solved!"
  - **125 ms per card** (`HOME_PACE`, was 250 ms in D-385): each card starts when the one before is about halfway
    (a slide takes 230 ms), the first 125 ms after the move. The rest of D-385 holds: each card's sound as it starts,
    the win when the last has landed, a run in the middle of a game paced the same way.
  - **The cause:** the update with the winning move is followed at once by the table's state with the game finished;
    the platform's board then draws the game again (`update(view, [], info)`, as on every state message during a
    game). FreeCell's `draw()` gave every card its place again, and with it no delay: the delays of the cards still
    waiting were gone. Whether that showed depended on the browser and the timing: when the board had drawn no frame
    between the two messages (the state comes about 10 ms after the update), the browser started every card's slide
    with the last delay it was given, none, so all cards flew home together while the sounds, timed by the board,
    played on one after the other with nothing moving, and "Solved!" came seconds later. Recorded frame by frame:
    Firefox did this as the messages came; Chromium when the two messages reached the board before its next frame (both handed
    over in one go: all 28 cards of the winning move left at 69 ms and landed at 269 ms, the 27 home sounds came
    125 ms apart until 3.4 s, "Solved!" at 3.7 s). Any other state message during a run (a phone coming or going)
    could do the same in the middle of a game.
  - **The fix:** an update that moves no card leaves the cards that already have their place as they are: a card still
    waiting keeps the delay it was given and starts when it was to, whenever the browser draws its frame. An update
    that moves cards (Undo, Start again, another deal, the next move) still ends the run as before: every card is
    given its place again, what was still to come goes at once, its sounds and the win are not played.
  *Implementation (Claude):* `games/freecell/assets/pace.js` (`HOME_PACE`; `writes`: which cards an update writes,
  and with what delay), `games/freecell/board.js` (`draw`, `put`, the place each card was last given); FreeCell
  2026.12.07.1 (and its version on the website, `apps/cloud/public/site-games/freecell.json`). Checks:
  `tests/freecell-pace.test.ts`; `scripts/e2e/freecell.py`: the winning move now comes with the
  table's finished state handed to the board in the same task (as when both arrive before a frame; the games list the
  board fetches for that state is answered from the last one, so that its redraw stays in that task), and the check
  reads every card's position every frame: the cards of the last move leave and land one after the other, 125 ms
  apart, each one's sound within 60 ms of its card leaving, "Solved!" and its sound after the last has landed. On
  `main`'s board it fails (all 11 cards land within 17 ms of each other); with the fix it passes.
- **D-388 · 2026-12-12 · Klaus** — **Smart Box is a public game repository for every table.** Klaus: "Yes, add it."
  `klaushofrichter/smartbox-game` (public; the remote control for a SONICAKE QME-20 Smart Box pedal connected to the
  table by USB, built like GE150 Pro) joins GE150 Pro everywhere it is listed: the service's deploy-time list
  (`deploy/game-repos.json`, D-098, on its `production` branch), and for local tables the public lists of D-365
  (`PUBLIC_REPOS` in `launch.ts`, `$PublicRepos` in `game-table.ps1`, the package's notes and the three install
  guides): downloaded without a sign-in, shown without "private". The game needs nothing new from the platform: it
  reaches the pedal through Web MIDI in the board's browser, as GE150 Pro does (smartbox-game E-015). The website's
  game pages are left for later.
  *Implementation (Claude):* the lists above; `tests/extra-games.test.ts` and `tests/launcher.test.ts` updated.
- **D-389 · 2026-12-12 · Klaus** — **The board on another screen goes back to the table's computer from that screen,
  and does there what it does on the table's computer.** Klaus: "in the board lobby settings, I can select "board
  another screen" … When I transfer to that screen, and use the same option, the QR code is not showing, instead a
  "broken link" icon can be seen. But when we are already on another board, we should see a "go back to the original
  host screen" button, and not a redirect to another screen. Once back, the player can move to another screen
  again." And: "some other functions seem not to work on the transferred screen either: for example, the developer
  option "Quit Table". Probably everything that is targeting the original Host may not work?"
  - **Back to the table's computer.** A board that got the board through its link (D-190) is told so in its welcome
    (`screen: true`: the table's own board, not from the table's computer, not over remote play, and not where every
    device gets the board, `ALLOW_REMOTE_BOARD`, whose table's computer can't be told apart). Its settings › Display
    show *Back to the table's computer* in place of *Board on another screen…*: never the link or its QR code there.
    Pressed, the screen sends `system handback`; the table refuses it from any other connection (the table's
    computer, a phone, a remote board: 403), marks the board handed back, answers `system handedback {waiting}` and
    closes the screen's connection (4011). The screen then shows *The board went back to the table's computer*, with
    "The table's computer shows it again" when a window there waits for it, else that none is open there (open the
    board there, or start Game Table there again), and *Show the board here* to take it again.
  - **The window on the table's computer takes it over by itself** (it is often a kiosk or a touch table nobody
    touches). While it shows *The board moved to another screen* (replaced by a screen), or *The board is open in
    another window* about a screen (`elsewhere` now says `screen: true`, as when the table's kiosk opens while a screen
    has the board), it asks `GET /api/v1/board/home` at once and every 2 s; once the answer is `{takeBack: true}`
    (handed back, and no board connected) it connects with `takeover` as *Show the board here* does. That route
    answers only the table's computer: loopback with the table key; another device (even with the screen's cookie)
    and a remote player's channel get 403, and the window stops asking. A window that asked in the last 5 s counts as
    waiting. Nothing new listens on the network, and no launcher feature was added: a table whose window was closed
    gets its board as at start, by opening it there. The screen keeps its cookie, so the table's computer's link or
    QR code moves the board there again.
  - **Why the QR code was a broken image on the screen.** `/qr.svg?screen` (and every `/qr.svg`) answers only a board
    (`boardAllowed`): on a screen, only a request that carries the screen's cookie; without it, a 403 in JSON, which
    an `<img>` shows as a broken image. Nothing else on the screen depends on the cookie: the page's calls carry the
    table key. The cookie was `SameSite=Strict`, so a browser withholds it from any request of a chain that started on
    another site: opened from another app or site (a camera app's preview, a message, a mail), the link set the
    cookie and then the board itself was refused, also after a reload (reproduced in Chromium and WebKit; opened
    from the address bar it worked, which is why the browser check passed). The iPad's Safari itself could not be run
    here: the broken image says its request came without the cookie, and the Strict cookie is the one cause found
    (with it, both browsers here sent the cookie only when the whole chain began on the table's own site). It never affected the table's own computer
    (loopback needs no cookie), but it breaks the link's own use, so the cookie is now `SameSite=Lax`: sent on the
    link's redirect and on the board's own requests, still never to another site's frames or requests (the board and
    QR codes are only readable by the page itself; changes need the table key in a header). And with the item above
    the screen no longer asks for that QR code at all.
  - **Every function of the board, on the screen** (audited against the table's computer: each `api(…)` of the
    board, every route it loads, the board's WebSocket role):
    - *Worked, still works:* the board page and its WebSocket (the cookie, then the table key in the hello); every
      board action and window through `/api/v1` (seats, games, settings, table rules, colours, AI players, exchanges
      and their holds, invites, watchers, requests to join, the access code, the screensaver's `/board/resting`,
      Simulation, Game logs and the game viewer (`/history`), saves, Game data (export, import, delete), Developer
      settings, Live status (`/debug`), `/connections`, Versions): the API checks the table key, not the address;
      the join QR code, a local exchange's QR code and *Play from the board* (`/board/play.html`, its deck proves
      itself with the key): `boardAllowed`, with the cookie; game assets (no check); copying a link (over plain http
      the older copy command, D-094).
    - *Quit the table* worked (the table may be quit when it was started for it, `TABLE_QUIT`, D-315, wherever the
      board is), but said "stops Game Table on this computer" and "Start it again from its icon": on a screen it is
      now in a group *The table's computer*, "stops Game Table on the table's computer (this screen only shows its
      board)", and its question and the note after it say so. Kept rather than hidden: the screen is the table's
      board, a kiosk on the table's computer may have no way out but this, and the question says what happens.
    - *Was wrong on the screen:* a start's options for the table's own screen (`--kiosk`, `--pointer`, `--sound`,
      `--screensaver`, D-319) were applied to the screen too: with `--kiosk` its Fullscreen row said "on: this
      browser shows nothing but the board" and offered no Fullscreen, and the table's pointer, volume and screensaver
      replaced the screen's own. A screen keeps its own settings now, as in this browser.
    - *Was wrong on the screen:* *Board on another screen…* showed the table's link there (and the broken QR code);
      now *Back to the table's computer*.
  *Implementation (Claude):* `apps/table-host/src/server.ts` (`isScreen`, the welcome's and `elsewhere`'s `screen`,
  `system handback`, `GET /api/v1/board/home`, the cookie's `SameSite=Lax`), `apps/table-host/public/board/board.js`
  (`onScreen`, the settings row, `handBack`, `waitForHandBack`, the *back* panel, Quit's wording, no start options on a
  screen); README, `llms.txt`, `AGENTS.md`, the developer guide (section 14), the glossary and the cookbook. Checks:
  `tests/board-screen.test.ts` (the cookie is Lax and lets the screen have the board, its QR codes and Play from the
  board; the welcome's and `elsewhere`'s `screen`; the hand-back with a waiting window, which then takes the board,
  and without one; refused from the table's computer and a phone; `/board/home` refused to another device, a remote
  player and without the key); `scripts/e2e/board_screen.py`, extended: the link opened from another site, the
  screen's settings (Back, no link, its own volume while the table was started with `TABLE_SOUND=40`), the join QR
  code, Advanced (Quit under *The table's computer*, the developer setting on and off, Game logs, Game data, Live
  status), the API's reads and the exchange QR code's route from the screen, *Back to the table's computer* with
  the table's window taking the board untouched, the link moving it to the screen again, and Quit from the screen
  ending the table (`TABLE_QUIT=1`).

## The table PC's desktop images on the public website (12 Dec 2026)

- **D-390 · 2026-12-12 · Klaus** — **The website shows the table PC's desktop backgrounds on a page of their own,
  `/desktop-images`.** Klaus: "on the Games web app, in the section "The table, with the screen built in.", add a
  button after "Table PC kit on github" button, add a Button to a new page "Bonus: Game Table Desktop images", which
  leads to a page that shows the backgrounds we have in a carrousel, with option to do fullscreen and left/right
  cursor navigation. Add a note on the page that these images can be used as background for the Linux desktop. These
  are not shown during the game. Point to the automation to exchange the picture once a day or on demand. Also add
  the disclaimer that the images are AI generated, and that these clearly include AI "slob", e.g. oddly attached
  limbs (Skat) and sizes (Chess)." ("slob" is "slop", as the page says.)
  - **The button:** *Bonus: Game Table desktop images →* right after *Table PC kit on GitHub →* in the landing page's
    table section, in the same style; the page is also in the foot's *Build* column (*Desktop images*). Not in the
    top bar, which is full (D-344).
  - **The page:** *Game Table desktop images*, in the shell of every page (D-323). A carousel of the pictures of
    `docs/install/wallpapers/` with their captions: Previous and Next, the arrow keys anywhere on the page, a swipe,
    dots, "3 / 9", a *Full screen* button (the Fullscreen API on the carousel; Escape or the button leaves; the arrow
    keys go on there; hidden where the browser has no Fullscreen API, as on an iPhone) and a *Full size* link to the
    picture shown; below, every picture with its own *Full size* link. Then three notes: the pictures are desktop
    backgrounds for a Linux table PC (Full HD, the left part and the right edge kept dark for the icons) and are not
    shown during a game, when the board covers the screen; on Klaus's table PC a script picks one at random each
    night between midnight and 1 AM (a user timer) and a *New Background* icon on demand — they belong to that
    computer's own setup, not this repository, so the page links to the folder's README on GitHub and says in a
    sentence how to build one's own; and the disclaimer: AI generated (Higgsfield's image model, as the README says),
    clearly with AI slop, such as oddly attached limbs in the Skat court picture and odd sizes in the chess picture.
  *Implementation (Claude):* the folder stays the pictures' one source, with no copies: the cloud image already
  carries `docs/install` (`deploy/cloud.Dockerfile`), so `apps/cloud/src/site-wallpapers.ts` reads the README's
  table for the files and captions, fills the page's slides and list, and the service serves
  `/site/wallpapers/<file>.jpg` from that folder, only files the README lists. A new picture is a file and a row in
  the README. Page weight: the pictures are 0.2 to 0.5 MB each, so only the first two load with the page and the
  others as the carousel comes next to them (`data-src`). `apps/cloud/public/site-pages/desktop-images.html`,
  `SITE_PAGES` in `server.ts`, the foot in `shell.html`, `scripts/check-site-links.mjs`. Checks:
  `tests/website.test.ts` (the button after the kit's, the page, every picture of the folder in the README and on the
  page in its order with its caption as alt text, served as JPEG byte for byte, other paths refused, only two loading
  at first, the texts and the README link, the controls' labels); `scripts/e2e/website.py` (at a desktop and a phone
  width: the button leads there; Next, Previous and the arrow keys move the carousel and "n / 9", the caption and
  the full-size link follow; the next picture loads ahead; a swipe on the phone; full screen on and off with the
  arrow keys working in it and the picture filling the screen; every picture answers 200 and loads; the texts; no
  sideways scrolling; every link has a place to go).
- **D-391 · 2026-12-12 · Claude** — **FreeCell: the sounds of the cards going home are timed from when the cards'
  slides start, not from the update.** The browser check of D-387 failed now and then (PR #570's first run, e2e
  shard 4: "the home sounds are not played as their cards leave: [-53, -62, -53, -61, …] ms"; a re-run passed). The
  board was at fault, not the check: the offset was the same for every card, so every sound came about 57 ms before
  its card left, and "Solved" only 24 ms after the last card landed instead of 80 ms. The board started its timers
  (`setTimeout`) when the update came, but a slide starts with the browser's next frame after its card is given its
  place, and its `transition-delay` counts from there; when the board is busy after the update (here the winning update
  and the table's finished state redraw the board in one task), that frame comes later, and every sound, the count of
  cards home and the win came that much early. It happened locally too, without any load (once -53/-61 ms, once -31 ms).
  - **The fix:** after an update that plays sounds or sends cards home, the board asks the browser when the slides it
    set going start (`getAnimations()`: the new transform transition's `ready` and `startTime`, on the same clock as
    `performance.now()`) and times the sounds, the count and the win from there; without a slide, or when the browser
    can't say within half a second, from the update as before. A later update that ends the run before then still
    drops what was to come. The pace of D-385 and D-387 is unchanged.
  *Implementation (Claude):* `games/freecell/board.js` (`slidesStart`, `update`); FreeCell 2026.12.12.1 (also
  `apps/cloud/public/site-games/freecell.json`). Check: `scripts/e2e/freecell.py` keeps the board busy for 100 ms
  after handing it the winning update and the finished state (as a slow computer or a loaded runner would be) and
  prints each sound's offset from its card leaving; the ±60 ms tolerance is unchanged. On `main`'s board it fails
  every time (sounds 122 to 131 ms before their cards, "Solved" 29 to 45 ms before the last card landed); with the fix
  it passes (offsets −5 to +16 ms, "Solved" 85 ms after the last landed).

- **D-392 · 2026-12-13 · Klaus** — **The window that chooses a game sets how its new AI players start: each AI option
  a value or Random.** Klaus: "when selecting a game we see a window with settings for that game. I would like to set
  the default expert level and character of AI players. The choice should include "random". I still can do
  configuration change for AI player before starting the game. This may be a lobby change?" It amends D-226 (only the
  manifest said how a new AI player starts) and D-352 (the exchange window was preset to the manifest's).
  - **The window.** In the window a tap on a game's tile opens, a game with AI options (`ai.options`) has a group
    *New AI players* under its settings: one field per AI option, the same field the AI player's own window has, a
    choice with *Random* as its first value. It says: "How each AI player added from now on starts. AI players at the
    table follow, unless one was changed by hand; each one can still be changed in Settings." Under *Random* it says what
    that means ("A pick for each new AI player, one no other AI player has while any are left" with the table rule *AI
    players get different play styles*, D-237). A game without AI options shows no group. Remote boards follow the rule
    of that window (board control, D-057), since the starting values go with choosing the game.
  - **What they mean.** The table's starting values for the game's AI players, per table and per game: an AI player
    added while the game is chosen gets them; so do the AI players at the table when the game is chosen (as D-226 picked
    random values then), an exchange to an AI player (the exchange window is preset to them, D-352) and an away player
    replaced by an AI player (D-236). *Random* draws a value for each AI player as the manifest's `random: true` does,
    leaving out the other AI players' values while any are left when the table rule asks for different styles
    (D-237). Until the table chooses, the manifest's `random` and `default` are the starting values, so nothing changes
    for a table that never opens the group.
  - **AI players already at the table (Claude).** An option chosen by hand keeps its value: one changed in the AI
    player's own window (Settings, or its seat in the lobby; the window sends every option, and only a value that
    differs from the one the AI player had counts), or in the exchange window when it differs from a fixed starting
    value (under Random any value there is the draw). Every other option has the starting value, and follows it when the
    game is chosen with a different one: a new fixed value, or a new draw for Random. Choosing the game again with the
    same starting values changes nothing (D-226 kept that); an AI player that had another game's starting values takes
    this game's. *Why:* simple and predictable: a change of the starting values reaches every AI player nobody set by
    hand, and never undoes a choice someone made for one AI player.
  - **Kept.** With the game's data on the table (D-302: `<dataDir>/game-data/<game>.json`, `newAiOptions`), like the
    settings it was last played with (D-325), so they outlast a restart and go with an export; unlike those, they are
    kept when the window chooses the game, since the window is where they are set. Values that no longer fit a new
    version of the game are let go.
  - **Unchanged.** The AI player's own window (Settings › Players, the seat, during a game *How this AI player plays
    from its next move on*), the log (`start`'s `aiOptions` hold each AI player's values), simulations and the developer
    runtime (the manifest's defaults unless the request gives options).
  *Implementation (Claude):* `POST /game/select {gameId, settings, newAiOptions}`, `newAiOptions` per AI option a value
  the option takes or `{ "random": true }` (an enum's only), checked against the manifest (400, nothing changes); `GET
  /games` gives each game's `newAiOptions` as the window shows them. `apps/table-host/src/table.ts` (`newAiStart`,
  `checkNewAiOptions`, `fillAiOptions`, `restartAiOptions`, `startAiOptions`; a player's `aiByHand` and `aiStartOf`,
  not sent to boards or phones; `pickRandomAiOptions` stays for the manifest alone), `apps/table-host/src/game-data.ts`
  (`newAiOptions`, `setNewAiOptions`), `apps/table-host/public/board/board.js` (`newAiFields`, `chooseGame`, a group
  in `formDialog`, the exchange window's preset `newAiOptions`), `packages/protocol` (`GameAvailability.newAiOptions`).
  Checks: `tests/new-ai-options.test.ts` (the games list, refusals, kept across a restart, a new AI player, Random with
  D-237, following a change and keeping a change by hand, another game's AI players, an exchange, an away player's
  replacement, simulations), `scripts/e2e/ai_style.py` (no group for Coin Flip; Duel's group with Random first; Random
  and 2000: the AI player at the table follows, a new one starts with them, Settings shows both beside their names; one
  changed by hand there keeps its strength when Duel is chosen again with 1200, the other follows).

## Copper Pipes on the public website (13 Dec 2026)

- **D-393 · 2026-12-13 · Klaus** — **Copper Pipes is on the website, with a page of its own.** Asked: add Copper Pipes
  (extra-games `games/copper-pipes`, in production) everywhere the other public games appear, with its own page
  `/games/copper-pipes`, the same way as Skat (D-343, D-344) and Last Card; the screenshots taken now from the current
  game, and taken again once the work in progress in extra-games (more options, a new ranking) is released.
  - **Where:** the fourteenth game of `GAME_PAGES` (after Skat, with the other extra-games games), so its page, the
    game directory's card and the previous/next links come from the one template (D-344); the landing page's game card
    (1–8 players, extra-games, the board and phone pictures), both marquee lines, an awards tab (Master Plumber,
    Boiler Hero, Saboteur, Lucky Escape; the page and the game have all eighteen), the extra-games repository card,
    the build page's example repository, the games page's AI players sentence and count (fourteen, seven from
    extra-games), the README, and one question in the FAQ (how to place a fitting), as Last Card has one.
  - **The words** come from the game's rules for players, manifest and extra-games E-085 to E-092: an original game
    (E-085), so no other game is named or linked and the page has no *More about* links but its repository; one to
    eight players (the manifest's; alone it is for points); hidden fittings on the phone, turned before they are
    placed; the longest pipe, doubled in the Boiler, or the last front running; teams of two; four AI characters at
    three levels. The art and the sounds are said to be AI generated, made with Higgsfield (E-089), as the site says
    of its other AI art (D-390). Until the extra-games work in progress was released, nothing it might change was
    promised (no hand size, no tie rule, no gauge); once it was, the text took it in (below).
  - **Screenshots** of the real game, by the site's scripts: the landing pictures from `scripts/site-screenshots.py`
    (six players, Klaus by phone keeping his front in play until about thirty fittings lie on the board, then his turn
    with a fitting picked and its route on show; two fronts already sealed in the Boiler), and ten for the page's
    carousel from `scripts/site_game_pages.py` (the settings window, an AI player's window, the lobby with eight, the
    landing pictures, eight Hard AI players mid-game, teams of two with Klaus's phone showing the whole board and his
    partner, the end of a game with the winner's pipe glowing, Awards and Results; as taken again below). Copper Pipes
    alone is taken again with `python3 scripts/site-screenshots.py ../extra-games copper-pipes`, then `… pages
    copper-pipes`, then `node scripts/site-games.ts --extra ../extra-games copper-pipes` for its rules and score card.
  - **The counts and lists of games, made to stay right (Klaus: "yes").** The landing page said "Ten games, and more"
    and "10 games playable out of the box", left from before Last Card, Skat and Copper Pipes (and the games page
    "Thirteen"). What each counts: the headline, the number and the directory count every public game the website shows
    (`GAME_PAGES`: fourteen; a local table downloads all their repositories without a sign-in, D-365, so all are playable
    out of the box); "come with the platform" the built-in ones (five); "more come from extra-games" that repository's
    (seven). The headline now reads "Fourteen games, and room for yours." ("and more" stood for the synthesizer and
    the pedal, now among the fourteen). None is written in the pages any more: `{{gameCount}}`, `{{GameCountWord}}`,
    `{{builtInWord}}`, `{{extraWord}}` and their capitalised forms are filled from `GAME_PAGES` when a page is made
    (`gameCounts`, `fillGameCounts`). `llms.txt` named five games of extra-games ("five games", without Skat and Copper
    Pipes), and of the built-in games left out FreeCell; it now lists FreeCell, all seven of extra-games ("seven
    games"), and synth-game and ge150pro-game with their games. The lists that can't be computed (the marquee, the
    repository cards, the build page's example repository, the README's sentence, the games page's AI sentence and
    llms.txt's example games) are checked against `GAME_PAGES` and the games' manifests by a test, so a new game
    missing from any of them fails it.
  - **Copper Pipes 2026.12.13.3 (extra-games E-094 to E-099), taken again before merging.** The pictures and the page
    follow the released game: the settings window with *Boiler in the middle* and *Fittings in each hand*; *Who
    starts?* on the board (a tap on Klaus's plate, *Start with Klaus*), replacing the lobby picture; the landing
    picture in a game with 30 s per turn, Klaus on turn with the pressure gauge risen beside his plate (his phone
    helper now also keeps his front out of the Boiler, so that the picture is mid-game); eight AI players with the
    Boiler off; the end of a game of Longest pipe with the ranking beside the board and the brass *Awards and
    Results* button; the phone's whole board by a tap on the map (its buttons are gone). Ten pictures, as before. The
    text: the Boiler, the hand of two or three and the time per turn are game settings (the rules now mark such parts
    "if enabled in the game settings"), ties share the win, the board shows the ranking, and who starts is chosen on
    the board; the developers' points gain who starts (`skipTimers`, no one's move) and the gauge (`remainingMs`), in
    place of the shared geometry.
  *Implementation (Claude):* `apps/cloud/src/site-games.ts`, `apps/cloud/public/site-games/copper-pipes.json` and
  `shots.json`, `apps/cloud/public/site/copper-pipes*.webp`, `site/games/copper-pipes/`, `site/rules/copper-pipes/`,
  `site-pages/{home,games,build,faq}.html`, `README.md`, `llms.txt`, `scripts/site-screenshots.py`,
  `scripts/site_game_pages.py`; the counts in `gameCounts`/`fillGameCounts` (`site-games.ts`), filled by
  `fillSitePage` (`server.ts`). Checks: `tests/site-games.test.ts` (fourteen games; *the counts and lists of games*:
  each count as served, each list against `GAME_PAGES`), `scripts/e2e/website.py` (seven extra-games games, fourteen
  pages, the Copper Pipes awards tab).

## News on the public website (13 Dec 2026)

- **D-394 · 2026-12-13 · Klaus** — **The website has a News page, `/news`, with an RSS feed, `/news.xml`; its entries
  are written by Claude unless one says otherwise.** (D-394, not D-393: games-service PR #577, Copper Pipes on the
  website, takes D-393 and is not merged yet.) Klaus asked for a page that reads like a blog, newest entry first, on the
  relevant changes to Game Table, especially new pages and new games, with an RSS feed; public games only: no private
  game or repository is named. Each entry has a date (the day it reached production, America/Chicago as the releases'
  versions), a title, 5 to 20 sentences, a picture where one fits and at least one link to a page of the website or a
  place on GitHub. The page and the feed say that all entries are written by Claude unless an entry says otherwise;
  every entry has an author ("Claude" when none is given), shown on the page and in the feed.
  - **One place for an entry:** `NEWS` in `apps/cloud/src/site-news.ts`, a typed list, newest first, renders both the
    page (`site-pages/news.html`, one more page of the shell, D-323) and the feed. An entry's `id`
    (`<date>-<words>`) is its anchor on the page, its permalink `/news#<id>` and the feed item's link and guid, so it
    never changes once out.
  - **The feed:** RSS 2.0 at the stable address `/news.xml`, with `atom:link rel="self"`, the channel's description
    carrying the disclosure, and per item the title, link, `guid isPermaLink="true"`, `pubDate` (noon in Chicago on the
    entry's day), `dc:creator` (the author) and the entry as HTML in the description, its picture first; every link and
    picture absolute, from the service's `PUBLIC_URL`. Every page's head links it (`<link rel="alternate"
    type="application/rss+xml">`), so feed readers find it from any page; the news page has an *RSS feed* button.
  - **Where:** in the foot of every page, first in the *Play* column. Not in the top bar, which is full (D-344, D-390).
  - **Not out yet (Claude):** an entry with `draft: true` is on neither the page nor the feed. The Copper Pipes entry is
    written and marked so: its page and picture come with #577; once #577 is merged, a follow-up sets `draft` to
    false. *Why:* one flag, one line to change, and a test that drafts stay out; a date in the future would also hide
    it, but only if #577 happened to merge on that day.
  - **Pictures:** the website's own where they fit (the table's banner, Skat's and an AI player's window from the game
    pages, a desktop image); three new ones in `apps/cloud/public/site/news/` (WebP, served under `/site/news/`): the
    six FreeCell designs side by side, made from the website's pictures of the fans (D-311); the game directory, a
    screenshot of `/games`; and Smart Box's board with the simulated pedal, from smartbox-game's README (no vendor
    picture). Every picture has alt text.
  - **The first entries** (Klaus's list and his later additions), from `git log`, the decisions, the CHANGELOG
    and the production merges: FreeCell's card designs (21 Nov, D-310), the table page (28 Nov, D-329 to D-333), Skat
    (29 Nov, extra-games E-056; its pages D-343, D-344, D-356), a page for every game (30 Nov, D-344, D-350, D-351;
    videos D-366, D-370), request to join (2 Dec, D-379), release notes on GitHub (7 Dec, D-386, extra-games E-082),
    Smart Box (11 Dec, D-388), the board's hand-back (11 Dec, D-389), new AI players' starting values and Last Card's
    levels (12 Dec, D-392, extra-games E-093), the desktop images (12 Dec, D-390), smaller changes (D-328, D-362,
    D-365, D-372, D-373, D-382, D-385, D-387, D-391), and Copper Pipes (12 Dec, a draft until #577).
  - *2026-12-13, after #577 was merged:* the Copper Pipes entry is out (`draft: false`), brought up to the game in
    production (2026.12.13.4: who starts, two or three fittings in a hand, the Boiler as a setting, the pressure gauge
    with a time per turn, the ranking at the end), with the landing page's picture from #577. One more entry, dated
    13 Dec, the day of the release that brings this page: the move times in the statistics (D-395), the turn timers
    (D-396), *Play from the board* for one person at the table (D-397), and this page.
  *Implementation (Claude):* `apps/cloud/src/site-news.ts`, `apps/cloud/public/site-pages/news.html`, `SITE_PAGES`,
  the feed's route and `/site/news/` in `server.ts`, the head and the foot in `shell.html`,
  `scripts/check-site-links.mjs`. Checks: `tests/site-news.test.ts` (the entries' fields, 5 to 20 sentences, links,
  alt text, nothing private; drafts left out and the order; the feed well-formed, newest first, with every field and
  only absolute links, the disclosure; the page with every entry's date, author, anchor, links and pictures, the feed
  linked, the foot's link), `tests/website.test.ts` (the pages, sizes), `scripts/e2e/website.py` (at a desktop and a
  phone width: from the foot to the page, the entries newest first, every picture loads with alt text, a permalink
  lands on its entry, no sideways scrolling; the feed parsed by an XML parser).

## The time a move took, in the statistics (13 Dec 2026)

- **D-395 · 2026-12-13 · Klaus** — **A move's time in the statistics is the time the player had their move in front
  of them: it starts when their phone got it, and the time their phone was away is not counted.** For every game. It
  amends D-140 (a move's time ran from the game's previous step, less paused time). Klaus played Copper Pipes with
  seven AI players: the statistics said 5 moves, 70 s per move, longest 342 s, although each of his moves took a few
  seconds. Klaus: fix every game.
  - **Why it was wrong.** A move's time ran from the game's previous step (anyone's move, a timer, a seat change, the
    start) and left out only pauses. It counted (1) the time the mover's phone was away: a locked phone disconnects,
    and a game that goes on without a player waits for them without pausing (D-119, D-144); and (2) the board showing
    the moves before: after an AI player's move the phones get it only once the table's board has shown it (D-143), up
    to the 20 s pacing timeout (D-141). Reproduced: a phone away for 15 s while an AI player moved, back, a move within
    0.5 s, and the statistics said 15 s. Klaus's game reads exactly so: four moves of 2 s and one of 342 s, the phone
    locked while the AI players moved and back five and a half minutes later (`tests/statistics.test.ts` has it:
    1.8 s per move, longest 3.0 s now).
  - **What it measures now.** A move's time starts at the game's previous step, or later when the mover's phone got
    that step only then: after the board had shown it (D-143). From there to the move, the time the game stood paused
    and the time the mover's phone was away (from going away to coming back) are left out, counted once where they
    overlap (a game waiting for a player pauses while their phone is away, D-119). A phone that comes back gets the
    game as it is, so the move starts again then. A phone that goes silent without closing is noticed as away by the
    table's ping within 20 s; that much can still count. Time per move, longest move, *Quick Draw* and *Deep Thinker* all read
    these times; as before, times are shown for people only, from three moves on for the awards.
  - **Without the records** (an AI player, a seat with no phone of its own, a log written before this change): today's
    rule, the time since the previous step less the pauses; away time is left out wherever the log has it (it has
    since D-119). Not the board's display end: a seat without a phone has no record of when it saw its move, and
    logging every board message's display for it would add a record per step for little.
  - **Several players at once** (Coin Flip's guesses, a programming phase): each move still
    starts at the game's previous step, whoever made it, as before: the platform does not know whose turn it is, and
    a game's view is its own. A player's move in a simultaneous phase can look shorter than the time they had; a game
    that wants exact per-player times counts them itself (`ctx.now()`, as Chess's clocks). **Moves made on the board for
    a player** (`by: "board"`, D-102) count as that seat's moves, timed the same way: their phone, if they have one,
    caught up with the board when the board had shown the moves before.
  - **The log** gets one new record, additive, not an input (replay skips it; the log format stays 3):
    `{ t: "delivered", at, seat }`, the player's phone got the game's updates it was held back for while the board
    showed them (D-143). Written only when something was held, once per release, so games without AI players or
    without a board's pacing get none. `disconnected` and `reconnected` (D-119) were there already. The Game Viewer's
    move list shows no row for it.
  - **Old logs** are recomputed, not kept as they were: the statistics are always read from the log (the table's and
    the Game Viewer's, D-140), so a finished game shows the new times, without the time away its log records; their
    board delays stay counted, since those logs have no `delivered`. A log without any of these records gives the same
    statistics as before, without errors.
  - **Turn timers are unchanged** (statistics only). They have the same flaw, reported to Klaus and not changed
    without his say: a game's turn timer (Pachisi, Hold'em, Backgammon, Copper Pipes, Last Card) starts at the step on
    the table, so it runs while the board shows the moves before and the phone has not got its turn (up to 20 s), and
    while the phone is away. And the countdown a phone shows for a message held for the board (`remainingMs`, `info.now`
    is the host's clock when the message was made, not when it went out) shows that much more time than is left.
    *Fixed by D-396.*
  *Implementation (Claude):* `apps/table-host/src/stats.ts` (`paceOf`: the spans paused and away, `covered`, the
  phones' catch-up), `apps/table-host/src/runtime.ts` (the `delivered` record, `noteDelivered`), `table.ts`
  (`deckCaughtUp`), `server.ts` (`releaseShown` notes a phone that got what was held for it), `moves.ts` (no row);
  `apps/table-host/src/log-format.md`, the developer guide (section 8). Checks: `tests/statistics.test.ts` (a phone
  away during its turn and before it, the board's display delay, a pause and time away overlapping and a game waiting
  for the player, AI players and other seats untouched, old logs without the records and a seat taken over while
  away, Klaus's game with the pace awards), `tests/board-pacing.test.ts` (the `delivered` record when the board has
  shown an AI's move, and the human's move timed from it), `scripts/e2e/pace.py` (Coin Flip: Ann's phone goes away
  before her turn, the AI player guesses meanwhile, she comes back after 8 s and guesses at once: Awards and Results
  shows 3 moves, 0.0 s per move, longest 0.1 s; `main` showed 2.3 s and 6.9 s).

- **D-396 · 2026-12-13 · Klaus** — **A game's timers start when the phones show what came before: after an AI
  player's move the game's clock stands still until the phones have it, and a phone's countdown is the time really
  left.** For every game, with no change to any game. Klaus: "yes: fix the turn timers too, for every game." It
  follows D-395, which found the flaw, and amends D-126 (game time) and D-143.
  - **The flaw.** A turn timer (`ctx.setTimer` in the step that gives the turn) started on the table at that step. After
    an AI player's move the phones get it only once the table's board has shown it (D-143, up to the 20 s pacing
    timeout of D-141), so the next player lost that time before their phone showed the turn. And the countdown was
    wrong the other way: a message held for the board carried `now`, the host's clock when it was made, so the phone
    counted from then. Measured on `main` (`tests/board-clock.test.ts` against the old code): Coin Flip with 5 s rounds
    and the board taking 1.5 s over the flip, the phone said 5.0 s left while the table had 3.45 s; with 8 s rounds and a
    board taking 6 s (`scripts/e2e/pace.py`), the phone got round 2 with 2 s left.
  - **The game's clock waits for the board.** From an AI player's move, when the table's board paces the game (D-141:
    a local board, pacing on), until the board has shown it (its `idle`), the board has been silent for the pacing
    timeout, the board goes, or another change (a person's move, a timer, a seat change) sends the phones everything
    at once: the game's clock stands still, as in a pause. Timers keep their time (also those the AI's move sets, so a
    turn timer starts with the turn on the phone), and game time (`ctx.now()`, D-126) leaves it out, so clocks kept
    with it (Chess) don't charge the player for the board's showing either. Not a pause for anything else: nothing is
    logged, the board and phones show no pause, and it composes with a real pause (either one keeps the clock still).
    A timer waiting for the board can still be skipped from the board (*Next hand*, D-136). Without a local board,
    with pacing off (`BOARD_PACING=0`), in simulations and in replay, nothing is held: AI players and their timers are
    as before.
  - **Deterministic.** Replay never runs timers: it takes each firing and each input's game time (`gt`) from the log,
    which records them as they happened. So the hold needs no record of its own and every log replays as before.
  - **Countdowns.** A message held for the board gets the timers' deadlines and `now` when it goes out, not when it was
    made; a timer waiting for the board is not listed (as in a pause). When the clock goes on, boards and the phones
    that have everything get the new deadlines (`game timers {timers, now}`); the platform's board and deck call the
    game's `update` again with empty `events`. `remainingMs(info, id)` is unchanged and now right.
  - **A phone that is away: the timer runs** (Claude, checked against D-119, D-144, D-236 and the code). The platform
    does not know whose turn a timer is for: pausing timers for an away phone would stop every timer in the game (in
    Hold'em a folded player's locked phone would stop the table). A turn timer is the table's choice to keep the game
    moving: when it runs out the game plays for the player (Pachisi moves for them, Hold'em checks or folds, Coin Flip
    flips without them) and the seat waits for its phone as before (D-144), with the board's *Exchange* and the table
    rule that hands an away seat to an AI (D-236). A timer that never ran out would hold the table until someone
    exchanged the player. A game that can't go on without a player says so (`canContinueWithout`, D-119): that pauses
    the game, and its timers with it. The statistics leave the time away out (D-395).
  - **Games.** None needs a change. Checked: in games-service Pachisi (`turn`), Hold'em (`turn`, `next`), Coin Flip
    (`round`), Roulette (`betting`, `next`), Card Sling (`ai`), FreeCell (`ctx.now()` only, one player, no AI); in
    extra-games Backgammon (`turn`, `pass`, `autoroll`, `next`), Chess (`flag` and its clocks by `ctx.now()`), Copper
    Pipes (`turn`: the pressure gauge reads `remainingMs(info, "turn")` and fades in 2 s after the timer starts, so it
    now starts with the turn on the phone; `start`, picks), Last Card, Liar's Dice and Mexican Train (`turn`, `next`),
    Skat (`next`). Every countdown there reads `remainingMs` and shows nothing while a timer is not listed, as in a
    pause. In a phase where several players move at once, an AI player's move stops the clock while the board shows it
    (the phones don't have it either); that is short, since AI moves show at once there (D-143).
  *Implementation (Claude):* `apps/table-host/src/runtime.ts` (`holdForBoard`, `releaseForBoard`, `heldForBoard`: the
  clock's `stops`, a pause and the board; `skipTimer` while held), `table.ts` (`submitFor` holds before an AI's step,
  `holdClockUntil`, `releaseClock` on the board's `idle`, its timeout, the board going, or any other change; the event
  `timers`), `server.ts` (held views are stamped when they go out, `timingNow`, `game timers`), `public/board/board.js`
  and `public/deck/deck.js` (`game timers`); the SDK's comments, the developer guide (sections 5 and 9), the log
  format. Checks: `tests/board-clock.test.ts` (a turn timer set by a held move keeps its 10 s through 15 s on the board,
  game time leaves the hold out, nothing logged, replay the same; a hold and a pause together; skipping a held timer;
  on the table: Coin Flip's round timer set by an AI's guess waits 1.5 s for the board and the phone's countdown matches
  the table's within 150 ms; an away phone's round runs out and the game goes on; AI players without a board never
  hold), `scripts/e2e/pace.py` (a second part: the board's `idle` for the flip held back 6 s; the phone gets round 2
  with 8 s on its countdown and a guess when it says 3 s counts for round 2).

## Play from the board: one person at the table, on the board (13 Dec 2026)

- **D-397 · 2026-12-13 · Klaus** — **Play from the board can't be switched on while someone is at the table with a
  phone; while it is on, no phone joins at the table.** Klaus: with the lobby setting "Deck on the board, no phone"
  (*Play from the board*, Developer settings, `boardDeck`, D-175) the table has only one local player, the person playing
  on the board; so with a local player already at the table it can't be switched on: trying it shows an error that
  says why in plain words, and the setting stays off. The other way round, while it is on no further local player can
  be added or join, by any way. It amends D-175 and D-288, where one person at the table with a phone could stay and
  the deck beside the board took over their seat under their name.
  - **Who counts.** A *local player* in the code is a person with `kind: "human"` and `location: "local"` (AI players
    have `location: "local"` too, so the kind matters) still in the game (`localPeople()`: one who left a running game,
    D-158, has no session and doesn't count). Away phones count: the person is still at the table. The board's own player
    counts as local too, so the rule is "a person at the table other than the board's own": a player who joined from
    the deck beside the board (`onBoard`, private to the table) is not in the way, also after the setting was off and
    goes on again (they take their seat back on the board). A phone that takes that seat (back by name after leaving a
    game) makes them a phone's player again. **Remote players** don't count, also on a phone (an invite opened there):
    they are not at the table, so the deck beside the board stays private (D-175: "Remote players are OK, and so are
    watchers"); nor do AI players and watchers.
  - **Switching on is refused** (409, code `board-deck-local`, in `setDeveloper`, the table's own check: a remote
    board, the API and the board all go through it; a refused change leaves everything as it was) with: "Ann is at the
    table with a phone. Play from the board is for a single player at the table, the one on the board: remove Ann
    first." With more: "Ann and Ben are at the table with phones. … remove them first." The board shows it as it shows
    every refusal, in a toast; a toast now stays 50 ms per character, at least 3.5 s as before, so a reason that says
    why can be read. D-288's "Game is full, first remove a player." stays for a table without a free seat and without
    the board's own player. The setting's description in Advanced adds "Only while nobody is at the table with a phone."
  - **Joining while it is on**, every way checked (all were closed already, by `join()` and `joinRequestClosed()`):
    the join QR code and a typed code (`join`, 403 `board-deck`); Request to join (D-379: not offered, refused, a
    request waiting when the setting goes on ends, and the board's Yes can't seat it); an exchange for someone at the
    table (409, hidden on the board; an open one closes when the setting goes on, so its code stops working); a person
    who left a game, or whose seat an AI player took (D-222), coming back with their name on a phone; the board's
    add-seat controls (+ AI player, invites, the seat count) add no local player. What was missing was the phone's
    side: its seat check said "free", so a phone asked for a name before being turned away. Now `/j/<code>/seat`
    answers `{ free: false, boardDeck: true, message }` and the phone shows "Played from the board" with: "This table
    is played from its board right now: its one player at the table plays on the board, without a phone, so phones
    can't join here. Remote players join with an invite." (the same text for every refusal above), and looks again
    by itself, so it can join once the setting is off. The board needs no message of its own: nothing gets that far.
  - **Edge cases.** The board's player leaves: in the lobby the seat is free and the deck beside the board takes a
    name again; during a game the seat waits (D-158) for an AI player, a remote player, or the board's deck with that
    name, never a phone. The setting is in memory, on at start only with `BOARD_DECK=1`, when nobody is at the table
    yet, and kept from game to game; since it can't go on while a phone is at the table, a kept "on" never drops a
    seated player. *Board on another screen* (D-190, D-389): the screen's browser has the board's page and its deck
    has its own saved session, so taking the board there (or back to the table's computer) the deck takes over the
    board's player by name, as after a reload; still one person.
  *Implementation (Claude):* `apps/table-host/src/table.ts` (`setDeveloper`, `onBoard`, `boardDeckPhonesText`,
  `BOARD_DECK_NO_PHONES`), `server.ts` (the seat check), `public/deck/deck.js` (the page instead of the name form),
  `public/board/board.js` (the toast's time, Advanced's text). Checks: `tests/board-deck.test.ts` (refused with one
  phone, away or not, state unchanged; two; remote and AI players fine; the board's own player off and on again; every
  way to join while on; an exchange's code closed; the board's player leaving in the lobby and in a game; on from the
  start and over two games), `scripts/e2e/board_deck.py` (Ann on her phone: the toast with the reason, the board stays
  and the switch off; on: a phone by the QR code's link and one typing the code see "Played from the board" without a
  name form, and no Request to join).

## News: new features only, about weekly, with an archive (13 Dec 2026)

- **D-398 · 2026-12-13 · Klaus** — **The News page is for new features, not fixes; about one post a week; it shows
  the 15 latest entries, older ones move to an archive, `/news/archive`.** Klaus, on the live page of D-394. It
  follows D-394 (which stays as it was).
  - **What goes in:** new features for players and builders: new games, new pages of the website, new things on the
    platform. Not bug fixes, and not restrictions that only guard behaviour. So the 13 December entry (the move times
    in the statistics, D-395; the turn timers, D-396; *Play from the board* for one person, D-397) is gone, and so are
    the sentences about fixes in the others: FreeCell's sound timing (D-391) and Linea's red and black corners (D-310's
    follow-up), the board's two fixes on another screen (D-389), the GE150 Pro's "private" label (D-365). FreeCell's
    cards going home one after the other (D-385, D-387) is a feature and stays.
  - **Cadence, for the entries to come:** about one post a week, not one a day. One post may gather the week's new
    features; a week without one has no post; no post for fixes. The entries out today keep their dates.
  - **The archive:** `/news` and the RSS feed carry the **15 latest** entries (`NEWS_PAGE_SIZE`). Older ones are on
    `/news/archive`, newest first, from the same page file in the same look, with its own title ("Older news"); empty,
    it says so (today: 12 entries, nothing archived). Under the latest, while something is archived, *Older news*
    lists each archived entry, under its old id, with a link to `/news/archive#<id>` and *All older news →*; with
    nothing archived there is no link. An old permalink `/news#<id>` keeps working: it lands on that entry's line, and
    the page's script follows its link to the archive at once (without the script the line is a link). The feed's
    items link where each entry lives (`newsHref`); a moved entry has left the feed.
  - **The desktop images' entry, made complete** (Klaus): all ten pictures, the tenth (Copper Pipes, #575) added on
    13 December, in one strip of thumbnails (`/site/news/desktop-images.webp`, made from the folder's pictures); what
    each shows, from the README; for the Linux desktop, not shown during a game; the nightly and on-demand change;
    AI generated, slop included; the link to `/desktop-images`.
  *Implementation (Claude):* `apps/cloud/src/site-news.ts` (`NEWS_PAGE_SIZE`, `ARCHIVE_PATH`, `newsPages`, `newsHref`,
  `fillNews` for both pages), `site-pages/news.html` (the places for each page's words, *Older news*, the script),
  `SITE_PAGES` in `server.ts`, `scripts/check-site-links.mjs`. Checks: `tests/site-news.test.ts` (with 18 entries of
  test data and a draft: 15 on the page and in the feed, 3 on the archive, the link and each old id leading there; the
  live archive empty and saying so), `tests/website.test.ts`, `scripts/e2e/website.py` (the archive at both widths).
- **D-399 · 2026-12-13 · Klaus** — **A news entry about a game names the game in its title.** Klaus, on the News page
  (the entry "Fairer move times…" of D-394 named no game; D-398 removed it). It adds to D-398's guidance for entries.
  - **The rule:** an entry about a specific game has the game's name in its title. An entry is about a game when it
    links to the game's page (`/games/<id>`) or its folder in a repository (`…/tree/main/games/<id>`). A round-up of
    smaller features (`roundup: true`, like *Smaller changes since late November*) names the game in the bold heading
    of its item instead (there: **FreeCell**).
  - **Titles changed:** "New AI players start the way you choose" is now "New AI players start the way you choose,
    and Last Card gets levels". *A page for every game* is about all games: its example link to Backgammon's page goes,
    so it is tied to none. The others already named their game (Copper Pipes, Skat, FreeCell, Smart Box).
  *Implementation (Claude):* `roundup` in `NewsEntry` (`apps/cloud/src/site-news.ts`). Check: `tests/site-news.test.ts`
  (each game an entry links to, by its name from `public/site-games/<id>.json`, is in the title, or for a round-up in
  an item's heading; at least four such ties today, so the rule is checked, not skipped).

## Copper Pipes' website pictures, near final (13 Dec 2026)

- **D-400 · 2026-12-13 · Klaus** — **Copper Pipes' pictures and page taken again from 2026.12.13.6.** Klaus: "redo the
  Copper Pipes website screenshots; the game is close to final." The ten pictures of D-393 are taken again with its
  command, and the page's data regenerated, from Copper Pipes 2026.12.13.6 (extra-games production): the larger brass
  gauge on its pipe mount in the landing picture (30 s per turn, Klaus on turn), *Fittings in each hand* as a choice
  of 3 or 2 in the settings window, the phone's shorter status with *Place* in view, and the whole board on the phone
  by a double-tap on the map (it was a tap). The scripts give the hand as the choice `"3"`, and the double-tap; Start
  still works as before, since the scripts wait for Klaus's turn after the draw's 2.6 s. The page's text says the time
  per turn is at least 5 seconds, that a fitting may be picked and turned before one's turn, and that a double-tap
  shows the whole board. Klaus also asked for two more: **a finished game for eight** (Klaus and seven AI players of
  every character and three levels: the end text, the ranking of all eight beside the board, the winning pipe glowing
  and the brass *Awards and Results* button; it replaces the end of a game for four, and *Awards and Results* is now
  from this game) and **a game for one** (Klaus alone, for points; mid-game, his pipe winding over the board, chosen
  over the end, whose single short pipe shows less). Eleven pictures. A game for one also waits for *Start* on the
  board, so the script presses it. The board's "Tap to turn the sound on" (D-195), which a browser no one taps
  showed during the longer games, is hidden in the pictures, as the DEV tag is. The captions are shorter (at most about 110
  characters): the carousel's buttons and dots stand under its longest caption, and the longer ones left 158 px
  between a picture and the dots on a phone, over D-359's 120 px (`website.py` caught it).
  The News entry about Copper Pipes (D-394) shows the landing picture: its description follows the new one.
  *Implementation (Claude):* `scripts/site-screenshots.py`, `scripts/site_game_pages.py`, `apps/cloud/src/site-games.ts`,
  `apps/cloud/src/site-news.ts`,
  `apps/cloud/public/site-games/{copper-pipes,shots}.json`, `apps/cloud/public/site/copper-pipes*.webp`,
  `apps/cloud/public/site/games/copper-pipes/`. Checks: `tests/site-games.test.ts`, `scripts/e2e/website.py`.
- **D-401 · 2026-12-13 · Klaus** — **Copper Pipes' page shows its video.** Klaus's video of a game of Copper Pipes
  (`youtu.be/-mwuT5ypyHY`, public, uploaded from his Chrome by the pedal session) goes in the box under the page's links,
  as for Skat, Backgammon, FreeCell, FM-1 Synth and GE150 Pro (D-356, D-358, D-361, D-366): its title only, *Copper
  Pipes on the Game Table*, no length or other line. The video itself has an intro and an ending plate with a QR code
  to the website, and its gameplay is sped up from 1.2× to 2×, which its description says.
- **D-402 · 2026-12-13 · Klaus** — **News in the top bar.** Klaus: add the News page to the top menu. *News* is the
  last entry of the top bar, after *FAQ*, on every page, marked on `/news` and `/news/archive`; the foot keeps its link
  too. D-394 had left it out because the bar was full; on narrow screens the bar already scrolls sideways (D-344),
  and at desktop widths it still fits beside the GitHub link and the preview sash.

## Quiet intents: talking to the game without a move (14 Dec 2026)

- **D-403 · 2026-12-14 · Klaus** — **A game may declare intents that are not moves, `quietIntents` in its manifest:
  the phone (or the board, or an AI player) tells the game what its player is doing without making a move.** The rules
  handle them like any intent and they are logged and replayed exactly, but the statistics, the AI players, the
  board's pacing, the turn timers and the Game Viewer don't take them for moves. A general way for the deck and the
  game to talk. *Why:* Copper Pipes (extra-games) wants the phone to tell the game which fitting the player has picked
  and how it is turned, so that when the turn time runs out the table lays the player's own selection instead of an AI's
  choice. Until now every accepted intent was a move: the statistics counted it and restarted the next move's time
  from it (D-140, D-395), every one restarted the AI players' pause (a player turning a fitting kept them from moving),
  it let the phones and the game's clock past a held AI move (D-143, D-396), and the Game Viewer numbered it. Klaus
  also sees other uses: a tap on the phone that lights something on the board, or plays a sound there. Klaus approved it.
  - **Declared in the manifest, not flagged per send.** `"quietIntents": ["select"]`, names as in `boardIntents` (at
    most 10). The platform knows a quiet intent by its name alone, wherever it comes from (phone, board, AI player,
    replay, the log read without the rules), so the game opts in once, explicitly, and no client can make a move quiet
    or a quiet one a move: a per-send flag (`send(name, data, { move: false })`) would have needed checking against
    the manifest anyway, and replay and the statistics would have had to trust the flag in the log. The log's intent
    records say `quiet: true` as well, so the statistics, the move list and readers of a log need no manifest.
  - **The rules** get them in `onIntent` like any intent, from any seat at any time the game runs (the rules decide:
    the platform has no turn check); accepted, they change the state and announce events; refused, they change nothing
    and the phone shows the reason. Like moves, none go while the game is paused or held for an exchange.
  - **What they are not:** not moves in the statistics (not counted; a move's time runs from the step before, D-395);
    the AI players' pause and thinking go on undisturbed (`scheduleAi` is not called for someone else's quiet
    intent); an AI player that sends one is asked again for its move. The board gets the change at once with no
    message number (`seq` 0), so the AI players never wait for the board to show it (D-141); a phone still held for an
    AI player's move (D-143) gets it right after that move, in order (its view already holds that move), and it does
    not let the game's clock go on early (D-396) nor make it the seat's last move (the next AI move's pause). Timers
    are untouched unless the rules set them. The move list and Game Viewer show them as rows of their own kind,
    `quiet`, faint, marked *not a move*, unnumbered, left out by *Moves only*; `describe` gets `step.quiet`; `run.json`
    counts them apart (`counts.quiet`, only when there are any), and `counts.intents` stays the number of moves.
    Snapshots count inputs without them.
  - **Coalescing, exact by construction.** The record of an accepted quiet intent that drew no randomness and set or
    cleared no timer (the runtime watches its context) is kept back from the log on disk for up to a second
    (`QUIET_SETTLE_MS`; any other record, the game's end or the table shutting down writes it at once, in order). When
    the next quiet intent of the same name from the same seat comes meanwhile and qualifies too, the runtime runs it
    once more from a copy of the state before the kept one, with a context that draws no randomness and sets no timer
    and the same game time; if that gives the state the game has now (the same `stateHash`), its record takes the kept
    one's place. Replay then feeds only the later one, from the same state, at the same game time, with the random
    stream untouched: the same state, by the check itself. A player turning a fitting 200 times leaves about one record
    a second; a toggle (on, off) or a counter fails the check and keeps every record, so the platform never needs to
    know what a game's intent means. Refused ones are logged as before (a rule may draw randomness before refusing).
    At most the last second of selecting is lost when the table stops in the middle; the state never depends on it.
  - **Flooding.** Quiet intents take their tokens from a bucket of their own per connection, the size of the moves'
    (40 at once, then 20 a second, D-202), so turning fast never uses up a player's moves. The phone's `ctx.send` sends
    one at a time per quiet name, at most every 100 ms, the newest waiting one replacing an older one (which resolves
    `{ ok: true, replaced: true }` unsent): the last selection wins, and a phone stays far below the limit.
  - **Compatibility.** Games that declare none are untouched: no flag, no count, the same messages; old logs replay as
    before (no record has `quiet`). No SDK version or capability flag: the platform has added manifest fields with
    defaults before without one (`boardIntents`, `skipTimers`, `storage`), and an older table's manifest schema drops the
    unknown field, so there the game plays with its quiet intents as moves; the guide says so. The lobby state's game
    carries `quietIntents` for the phone.
  - **Example and docs.** A test game, `games/lamps` (hidden unless `SHOW_TEST_GAMES=1`): every player has a lamp on
    the board; from the phone they pick a colour (`pick`) and light their lamp (`light`, also by tapping it on the
    board) at any time, both quiet; on their turn they place their colour (the move), and when the turn time runs out
    the table places the colour they picked (or a random one). The developer guide's section 10 has *Talking to the
    game without a move* with the Copper Pipes sketch and the lamp; the glossary has *Quiet intent*.
  *Implementation (Claude):* `packages/protocol/src/index.ts` (`quietIntents`, the lobby state's game),
  `packages/sdk/src/index.ts` (`StepInfo.quiet`), `apps/table-host/src/runtime.ts` (`isQuiet`, the `quiet` record,
  `watchedCtx`, `quietRecord`, `replaces`, `settle`, `QUIET_SETTLE_MS`), `table.ts` (`submitFor`, `quietBy`,
  `isQuietIntent`, the change handler, `shutdown` settles), `server.ts` (`seq` 0, the held phones' queue, the bucket),
  `stats.ts`, `moves.ts`, `game-log.ts`, `logs.ts`, `scripts/game-log.ts`, `public/deck/deck.js` (`quietSender`),
  `public/board/viewer.js` and `board.css`; `games/lamps`; the developer guide, `log-format.md`, the glossary, the
  README. Checks: `tests/quiet-intents.test.ts` (a whole game with them replays; a refusal changes nothing; 200 picks
  share one record and replay; a toggle, randomness and timers are never coalesced; the record reaches the disk with
  the next one or after a second, in order; the turn timer is untouched and places the player's own pick; snapshots;
  an AI player's quiet intent then its move; the statistics and move list; a game without them unchanged; on the
  table: an AI player's move not put off by a player picking every 40 ms (it was, before), the board pacing and the
  held phone in order with the clock still held (both fail on the old handling), the bucket of their own, a finished
  game's statistics), `scripts/e2e/quiet.py` (a phone's tap lights its lamp on the board without a move; the picked
  colour placed at the timeout).
- **D-404 · 2026-12-14 · Klaus** — **The apt retry of the browser's system packages ends the last try's `apt-get`
  first (D-383).** extra-games found it (E-114): a try ended by its time-out left the `apt-get` it had started as root
  running; on a slow mirror it went on downloading for minutes and held dpkg's lock through both retries, so all three
  tries failed before any check ran. Before each retry `production-checks.yml` now ends a leftover `apt-get` (TERM, then
  KILL after 10 s) before dpkg finishes its work. Klaus: apply it here too. Test: `tests/e2e-shards.test.ts`.
- **D-405 · 2026-12-14 · Klaus** — **Phones join from anywhere with the board's one QR code.** Klaus: when a table
  is connected to the game service, a player joins with their phone as a normal player at the table without being on
  the local network; one QR code on the board, not two; a table that runs without the service says so beside the QR
  code ("If a game engine runs locally, without game service, there should be a notice in the board next to the QR
  code that this is a local network play only"); the command-line options stay as they are, so local tables work as
  before. Until now the QR code held the table's own address (`/j/<code>`), which a phone on mobile data can't open,
  and only an invite brought someone in through the service, as a remote player with a remote board (D-020).
  *Klaus's decisions:*
  - **One QR code, through the service, on a connected table.** It works on the Wi-Fi and from outside. Such a player
    is a player at the table (`location: "local"`): a phone only, no remote board, no remote place. Phones on the
    table's network and phones that came through the service sit at the same table in the same game.
  - **The table's own address stays on the board**, with the 4 digits, beside the QR code on a connected table too:
    phones on the local network open it, type the code or tap *Request to join*, as before (D-379).
  - **Request to join stays a local-network feature.** Through the service only the QR code's long code seats a
    player: the service's page offers no request, and the table refuses one that arrives that way.
  - **The 4 digits work on the local network only**; from outside, the code is long and unguessable.
  - **No fallback for the QR code when the internet is down.** On a connected table the QR code simply points at the
    service. When the internet is down, people restart the table as a local one. What that means for each way of
    starting a table: the packages (`game-table`, `game-table.cmd`, `game-table.command`) without `--service` and
    `--code`, which is their default; `scripts/local-table.sh --offline`; Docker and `npm run host` with `CLOUD_URL`
    unset (in the local Docker runbook: `deploy/local/setup.sh` without `--cloud`); `scripts/windows/game-table.ps1`
    never uses the service.
  - **The board warns when the connection to the service is lost**, in plain words, beside the QR code in the lobby
    and in a non-intrusive place during a game, fitted to what the board showed already; it goes by itself when the
    connection is back. Noticing the loss within **60 seconds** is fine: nothing is to be made faster for it, and no
    flapping matters more than speed.
  - **A table without the service is unchanged and says "Local network only".**
  *Claude's design, for Klaus to overrule:*
  - **The link:** `https://games.skylar.technology/t/<reference>#<key>` (`/t/`, next to an invite's `/i/`). The
    **reference** is 10 characters of the code alphabet (50 bits): the service finds the table by it, and keeps only
    its hash, as for every secret (D-114). The **key** is 16 characters (80 bits) and sits in the link's fragment,
    which a browser never sends to a server: the service's logs and proxies never see it, and the page hands it to
    the table alone, over the encrypted channel. The page takes it out of the address bar and the history at once
    and keeps it in the phone's browser, so a reload comes back. Both are made by the table, live in its memory, and
    are **new at every start of the table and with *New code***, like the join code (D-066), with which they change
    together: the old QR code ends at the service at once (the table tells its next reference right away), players
    already in stay in. No timed rotation: a code that changed under a party's QR code would be worse than one that
    lasts the evening, and the join code has none either.
  - **How the phone gets to the table.** The page opens the same brokered WebRTC connection a remote player's invite
    uses (D-020, D-055), with the relay as fallback (D-209), and the phone's deck is served over it by the invite
    page's service worker (`remote-sw.js`, which now also knows `/t/` pages and the seat check). ICE picks the path:
    on the table's own network the two connect directly (the packets never leave the Wi-Fi, no relay), from outside
    directly where the networks allow, else through the relay. **Then, if the connection itself proves that the phone
    is on the table's network** (the candidate pair in use ends at the very address the table gives phones for
    itself, a `host` candidate, with no relay on the phone's side), the page goes to the table's own address
    (`http://192.168.1.60:8080/j/<key>`, where the key counts as the code does), and the phone is from then on what a
    phone that scanned the old QR code was: plain HTTP and a WebSocket, nothing of the service in between. If that
    address does not open after all within 4 s, the page stops trying and stays on the connection it has, and does
    not try again for ten minutes. Only before the phone has a seat: one that is seated through the service stays
    there (its seat is kept under the service's address). *Why not the other ways:* an https page may not fetch
    `http://192.168.x.x` (mixed content; Chrome's local-network rules add a permission prompt), Chrome and Safari
    upgrade an image from such an address to https, so an image probe always fails there, and a blind redirect to the
    table's address ends on the browser's error page for everyone who is not on the Wi-Fi (or on another device that
    happens to have that address). The WebRTC connection is allowed everywhere, needs no permission, and says what
    the others can only guess. Tried in Chromium, with phones' mDNS-hidden addresses as they are by default
    (`join_anywhere.py`); iOS Safari and Android Chrome were reasoned from their rules, not run: where a browser
    gives no candidate addresses in its statistics, the phone simply stays on the brokered connection, which on the
    Wi-Fi is direct as well.
  - **What the service can and can't do.** It brokers: it knows which table a reference belongs to, hands the
    phone's offer to that table with the mark `join`, and carries the answer back. It can't seat anyone: the table
    seats a player only for the key (or an open local exchange's key), compared in constant time, in the phone's seat
    check and again in its hello, and refuses the 4 digits there with "typing the board's 4 digits works only on the
    table's own network". A `join` connection gets the deck's files, a game's files and its seat check from the table,
    and nothing else: no board, no API, no QR code, no request to join (`JOIN_PATHS`, in the gateway and again in the
    handler). A connection that shows neither the key nor a player's session within 45 s is dropped, a wrong key ends
    it at once, and such connections are counted apart from remote players' (12 at most, the oldest unproven one
    making room), so they never take an invite's place. Invites are untouched.
  - **Limits and expiry, as for invites.** The page (`/t/…`) and the signalling socket share the invites' limit of 20
    a minute per address (D-202). The page is the same for every reference, so asking the address tells nothing;
    whether a reference is current is said on the socket (`stale`: "This code is no longer current"; in the half
    minute after a start of the service: try again). A reference counts while its table is approved and was heard
    within 90 s; it lives in memory and comes back with the table's next heartbeat. A phone's session at the service
    lasts 12 hours from its last connection, is kept across a restart like an invite's, and brings the phone back
    after *New code*; a table holds 24 at most, the least recently used going first. The player's seat itself is the
    table's session token, as for every phone.
  - **Only a service on https takes the tables' QR codes** (`JOIN_LINKS=1` or `0` says otherwise): the page needs a
    service worker, which phones allow on https only, so the local Docker runbook's service on plain http leaves the
    QR code as it is. A service from before this decision says nothing, and the table keeps its own address.
  - **On when connected; off with `JOIN_ANYWHERE=0`** (the packages: `--no-join-anywhere`), for an owner who wants
    phones on their network only: the QR code is then the table's own address, with the local notice, and the table
    refuses every `join` connection. No setting on the board yet. *For Klaus to confirm.*
  - **How such a player counts.** As a phone at the table in every rule: `join()` seats them as it seats a phone
    with the code (names D-148, a seat that waits for a name D-172/D-222, exchanges D-159, where an exchange for
    someone at the table has a key of its own in its QR code); a game needs them or takes them as its player at the
    table (D-004, D-118); Play from the board refuses them and is refused while one is there (D-397); their phone
    going away is an away phone (D-119, D-144, D-236), and it comes back with its session through the service;
    statistics, turn timers and quiet intents go over the same socket handling (D-395, D-396, D-403). They use no
    remote place, are not in the table's presence counts, and get no board. Their deck is the phone's deck
    (`?anywhere=1`): it rests with the board (D-328), keeps the name (D-307), and says "Reconnecting…" itself while
    the path is gone; a refused key shows "This code is no longer current" with nothing to type.
  - **The relay.** `turn.ts` has no quota and no per-table limit: one set of Cloudflare credentials, renewed daily,
    for every connection; Cloudflare bills traffic, and a deck's is small (a page once, then a few hundred bytes a
    move). No extra cap: such players are bounded by the seats (eight), their connections by the 12 above.
  - **The lobby.** Connected: *Scan to join*, the QR code, "Scan to join from anywhere. On this Wi-Fi also the
    address below, with its code.", the table's address and the 4 digits. Without the service (also while a table
    waits for approval, or with `JOIN_ANYWHERE=0`): *Scan to join locally* and, in brass, **"Local network only:
    phones join on this Wi-Fi."** One line more than before in the panel; it fits all four facings (checked in
    `join_anywhere.py`). *Settings › Show join code* shows the same.
  - **The lost connection.** The table already asked the service every 15 s with 10 s to answer, and one failed
    answer made it "offline" at once: a game paused (D-015, D-049) and the lobby said "The table is offline". Now
    **two beats in a row must be missed** (`MISSED_BEATS`); the first good one brings it back. So the board knows
    after 15 to 50 s, inside Klaus's minute, and a hiccup or a restart of the service no longer pauses a game. The
    words, fitted to what was there: the lobby's line reads "No connection to the game service · new games start when
    it returns", and beside the QR code: **"No connection to the game service: phones can't join from outside.
    Restart as a local table to play on this Wi-Fi only."** During a game the pause window that was always shown
    (the game is paused then) adds one faint line: "Until then, phones can't join or come back from outside. To play
    on this Wi-Fi only, end the game and restart as a local table." The QR code stays the service's meanwhile; the
    address under it still takes phones on the Wi-Fi. A phone that is in through the service keeps its connection
    to the table (it needs the service only to connect again).
  *Implementation (Claude):* `packages/protocol/src/index.ts` (`joinAnywhere`, `JOIN_REF_LENGTH`, `JOIN_KEY_LENGTH`),
  `apps/table-host/src/table.ts` (`joinRef`, `setJoinService`, `qrLink`, `isJoinKey`, `serviceCodeOk`, the exchange's
  key), `server.ts` (`RemoteContext.join`, `serviceCode`, `JOIN_PATHS`), `remote.ts` (`MAX_JOIN_SESSIONS`,
  `PROVE_MS`, `proven`), `cloud.ts` (the reference in the heartbeat, `MISSED_BEATS`), `host.ts`, `main.ts`
  (`JOIN_ANYWHERE`, `CLOUD_HEARTBEAT_MS`); `apps/cloud/src/server.ts` (`joinRefs`, `/t/…`, `?join=` on
  `/api/remote/ws`, `JOIN_LINKS`), `apps/cloud/public/join.html`, `remote-sw.js`; `public/deck/deck.js`
  (`ANYWHERE`), `public/board/board.js` (`joinNote`), `board.css`; `scripts/package/launch.ts`
  (`--no-join-anywhere`). Checks: `tests/join-anywhere.test.ts` (the link and its rotation; a phone seated with the
  key as a player at the table, without a remote place, board or API; the 4 digits, a wrong key and a request to
  join refused; an unproven connection dropped; a game with one phone of each kind, away and back, back after *New
  code*; Play from the board; `JOIN_ANYWHERE=0`; a service on http; the limit per address; one missed beat and two),
  `scripts/e2e/join_anywhere.py` (a phone that can't reach the table's address joins through the service, plays Coin
  Flip with a phone on the table's network, goes away and comes back; the 4 digits and an old QR code from outside; a
  phone on the table's network handed over to the table's address; the warning when the service stops and its going
  when it is back; a table without the service with its notice in all four facings).
- **D-406 · 2026-12-14 · Klaus** — **A rules table's first column keeps a minimum width.** Klaus's screenshot from
  Safari on an iPhone: in Copper Pipes' rules on the phone, the table's first column ("Longest pipe (points)") had
  shrunk to one or two letters per line. The rules text allows a break anywhere (`.md { overflow-wrap: anywhere }`,
  for long words in narrow places), which lets a table cell's narrowest width be one letter, and Safari's table layout
  then gave that column almost nothing. Now the cells of a rules table wrap between words only, and the first column
  keeps at least 28% of the width (and at least 6.5em); a table that still doesn't fit scrolls sideways as before.
  The website's game pages get the same first-column minimum. Every game's rules tables benefit. Test:
  `tests/rules-table.test.ts`.
- **D-407 · 2026-12-14 · Klaus** — **The console counts how much the relay is used.** Klaus: he wants to see how
  much the TURN relay (Cloudflare's, D-209) is used, to keep an eye on what it costs. The design is Claude's:
  - **What can be known.** The service sees no relayed traffic: it goes through Cloudflare, and a direct connection
    goes from the browser to the table. But each end of a WebRTC connection knows the pair of addresses it uses, and
    whether one of them is a relay's, and counts the bytes on it. So the **table** counts: it is enrolled and its
    heartbeat is authenticated, it has every remote connection in `remote.ts`, and it is still there when a browser
    page has gone. A browser's own report would be untrusted and often missing.
  - **What a table counts,** for every connection whose data channel opened (remote players and watchers from
    invites, and phones that came with the board's QR code, D-405): when it began and ended, whether it was on a
    relayed path, for how long, and the bytes the table sent and received, apart for direct and relayed paths. It
    reads them from its own peer connection's statistics (werift's `getStats()`: the transport's selected candidate
    pair, the candidates' `candidateType`, each pair's `bytesSent` and `bytesReceived`) when the channel opens, before
    each heartbeat and once more when the connection has closed. A pair is relayed when its local **or** its remote
    candidate is a relay's. The code makes no ICE restarts (a browser that lost its connection makes a new one, which
    is a new connection here), but ICE may move to another pair by itself: each reading counts the time since the
    last one for the path that reading showed, and every pair's bytes for its own kind of path.
  - **The estimate.** *Relayed data* is, for relayed paths, the sum of what the table sent and what it received.
    It is **our estimate, not Cloudflare's meter**: it leaves out the packet headers and TURN's own framing, the last
    seconds of a connection whose table stopped, and tables that do not report; and Cloudflare may bill only one
    direction of it. The billed numbers are in Cloudflare's dashboard (*Realtime › TURN*).
  - **The limit of the detection.** The far end's candidate type is what its offer said. A browser gathers its
    candidates for at most 4 s before it sends the offer; a relay candidate that comes later would show at the table
    as a peer-reflexive address and count as direct. The table's own relay candidate is always known, and where a
    relay is needed (a carrier's NAT) both ends usually have one.
  - **How it reaches the service: with the heartbeat, numbers only** (D-214's rule: a table puts no text on the
    console). `relay: { conns: [...] }`, one record per connection: a random number as its `id`, `kind` (0 a remote
    player, 1 a watcher, 2 a phone with the QR code), `ms`, `relayMs`, `direct`, `relayed`, `relay` (1 when it used
    the relay at any time) and, when it ended, `ended` (how long ago, so the table's clock does not matter). Every
    open connection is in every report, with its counts so far; an ended one is sent until the service's answer
    names it (`relay: { done: [ids] }`).
  - **Restarts and lost messages count nothing twice.** The counts are cumulative per connection and the service
    adds only what is new since the last report it counted, so a report that is lost or sent twice changes nothing,
    and no counter goes back. A **table that restarts** has lost its connections; the browsers that come back are new
    connections with new ids, and the old ones, missing from its next report, end at their last report (what they
    carried after it, 15 s at most, is not counted). A **service that restarts** goes on from what it had counted of
    each open connection: that is stored with the totals in one transaction (`Store.transaction`), so the two always
    match, also after a crash. A connection that began or ended is written at once; the time and bytes of open ones
    every minute, before each snapshot and at shutdown (a heartbeat alone still writes nothing, D-348).
  - **What is checked.** A record is refused unless every field is a whole number in its range (40 days and 10 TB
    at most, no more relayed time than time, no relayed bytes without the relay, no more than 1 Gbit/s); a
    connection's time can't grow faster than the service's clock; a report has 160 records at most (a table has 28
    connections at most and keeps 100 that ended), and a table brings 60 new connections a minute at most, the rest
    with later reports.
  - **What is kept:** per table and for the whole service, **monthly totals** (UTC months, the current one and
    twelve before it): connections, how many used the relay, connected time, relayed time, bytes direct and bytes
    relayed; besides, the connection offers the service itself passed on to each table, which it knows also for a
    table that reports nothing. A connection is counted in the month the service first hears of it, its time and
    bytes in the months they are reported in. And **the last 50 connections that ended** (table, kind, begin, end,
    path, time, bytes) for troubleshooting. No address, no name of a player, nothing a table wrote. A table's record
    goes with the table (Delete, and the 180 days of D-353), and its connections leave the list; the service's
    totals keep what it counted.
  - **Older tables** send no report: nothing breaks, nothing is counted for them, and the console says "no data
    from this table's version" on their row, with the offers the service passed on to them. An older service
    ignores the report, and the table keeps at most 100 ended connections for it.
  - **The console** has a section *Relay use* after *Tables*: whether the relay is set up and works right now (what
    the log says at start, D-211: "Cloudflare TURN is working", its credentials' expiry, the reason of a failure
    such as `HTTP 401`, "STUN only", or a TURN server from `ICE_SERVERS`, which the service can't check); this
    month's connections, how many used the relay (count and percent), relayed time and estimated relayed data;
    "Estimated X of 1000 GB this month"; the kept months as a table; and, folded, *By table* and *Latest
    connections*. `GET /admin/api/relay-use`, for admins like the console's other routes. Looking at it also renews
    Cloudflare's credentials when they are due, so the state is today's, not the last remote player's.
  - **The allowance is a setting, not a fact in the code:** `RELAY_FREE_GB` (default 1000), shown as "set as
    Cloudflare's free allowance (check Cloudflare's pricing)". No price is in the code.
  - **A relayed path in the checks.** The classification is tested with statistics made up for the purpose
    (direct, the table's relay, the far end's relay, a path that changed); the real connection in the unit tests and
    in the browser check is direct, since no TURN server runs there. A relayed connection counted from end to end
    is seen first on the live service, with a phone on mobile data (the runbook's check).

  *Implementation (Claude):* `apps/table-host/src/remote.ts` (`pathOf`, `Use`, `relayReport`, `relayAck`),
  `cloud.ts` (the heartbeat's `relay`), `host.ts` (`isWatcher`); `apps/cloud/src/relay-use.ts` (`RelayUse`,
  `parseConn`, `relayFreeGbFromEnv`), `turn.ts` (`RelayState`), `store.ts` (`transaction`, the `relay` records),
  `server.ts` (the heartbeat, `/admin/api/relay-use`, `brokered`), `main.ts` (`RELAY_FREE_GB`),
  `apps/cloud/public/admin.html`. Checks: `tests/relay-use.test.ts` (the path from statistics; months and their
  roll-over; a restart of the table and of the service; bad reports; the limit on new connections; older tables;
  a removed table; the relay's state; the endpoint's sign-in; a real connection from a paired table to the count
  and its end), `scripts/e2e/join_anywhere.py` (the phone's connection on the console, an older table's row, the
  counts after the service's restart).
- **D-408 · 2026-12-14 · Claude; items 8 and 9 Klaus** — **A review of D-389 to D-406: a move never overtakes a quiet intent, a phone
  without a seat stops reconnecting, a table that is off for a moment is not called an old code.** Klaus asked for a
  code review and a simplify pass over the platform changes of the last days (D-389, D-392, D-395 to D-397, D-403 to
  D-406). The review found these faults; each is shown by a check that failed before the change and passes after:
  1. **A move went before a quiet intent still waiting** (D-403). The phone sends a quiet intent at most every 100 ms
     per name and holds a newer one meanwhile, but any other intent went at once: a fitting turned and placed within
     100 ms was placed as it was turned before. A move now goes after the quiet intents still waiting.
     `intentSender` in `public/shared/board-kit.js` (the deck's copy goes); `tests/quiet-sender.test.ts`.
  2. **A phone without a seat connected again and again** (D-405). After its connection dropped, the page behind the QR
     code skipped the key check, so the table dropped the connection after 45 s as unproven and the page made a new
     one, forever (a new signalling socket, WebRTC connection and rate-limit hit each time); with an old key it never
     said why. Every connection without a seat now shows the key first; an old one ends with "This code is no longer
     current". `apps/cloud/public/join.html`; `scripts/e2e/join_anywhere.py` (a phone on the name form, *New code*,
     its connection dropped).
  3. **A table off for a moment was "no longer current"** (D-405). A reference whose table had not been heard for
     90 s was answered `stale`, and the page wiped the key and gave up, though the code was the table's current one.
     The service keeps a table's reference while it is approved, so it now answers `offline` ("The table is not
     connected to the game service right now") and the page tries again; an unknown reference is still `stale`.
     `tests/join-anywhere.test.ts`.
  4. **Signalling sockets that never offered stayed open** (D-405), each holding one of a table's 24 phone sessions:
     anyone who had seen the reference (no key needed) could fill them, and new phones were told "busy". A phone's
     signalling socket for a QR code now closes after 60 s; bringing a connection takes seconds.
     `tests/join-anywhere.test.ts`.
  5. **The QR code kept pointing at the service when the service stopped taking it** (D-405: `JOIN_LINKS=0` set
     there later, or a service rolled back). A heartbeat answer without `join` now makes it the table's own address
     again, with the board's "Local network only". `apps/table-host/src/cloud.ts`; `tests/join-anywhere.test.ts`.
  6. **An AI player's quiet intent restarted the other AI players** (D-403 says their pause and thinking go on): it
     asked all of them again. Now only that AI is asked again, after the usual pause as before (`askAiAgain`).
     `tests/quiet-intents.test.ts`.
  7. **The key in the deck frame's address** (D-405): `/deck/?…&t=KEY` on the service's own address; a load the
     service worker does not take (a forced reload) would send it to the service and its logs. It now goes in the
     frame's fragment, which is never sent.
  Also: `joinAnywhere`'s comment said it is never sent to phones; the phones on the table's network get it, as
  `joinUrl` (they can scan the QR code anyway). The developer guide's `ctx.send` says that a move goes after the
  quiet intents still waiting. Simpler, behaviour unchanged: `JOIN_PATHS` once (`server.ts`, used by `remote.ts`);
  the moves' and the quiet intents' rate limits share one `take()`; join.html's "Scan the QR code" stop is one.
  **Klaus's decisions** (asked after the review, approved by Klaus): two parts of D-405 the review questioned.
  8. **Joining from anywhere has limits of its own** (D-405 had it share invites' 20 a minute per address, D-202, and
     the phones of one Wi-Fi reach the service from one address: a party scanning at once, with reconnects after
     unlocking, came near it). A phone's reconnect with its valid session counts against no address; requests without
     a session (the `/t/` page, a connection with an unknown or a current reference) count per address, 40 a minute,
     apart from invites; new sessions count per table, 60 a minute (a refusal says "Many phones are joining this
     table right now", and the page tries again); each session's own reconnects, 30 a minute. Unknown references
     stay limited per address, and wrong keys too: the table checks a key only on a connection that cost a new
     session. Invites keep their limit as it was. `tests/join-anywhere.test.ts`: ten phones behind one address scan
     within a minute and all come back twice; without a session the address is still refused, with the page, a
     current and an unknown reference; a session's own reconnects are limited.
  9. **A full table makes room with a session the table never answered** (D-405 dropped the one connected longest
     ago that was not connecting: that was often a phone that was playing, since its signalling socket closes once
     it is connected). When a table's 24 phone sessions are full, a session the table never answered goes first
     (its socket, if open, is closed), the one connected longest ago; only without one, a session not connecting
     now, active least recently. A session whose phone is at the table (the table answered it) is never dropped
     while a never-answered one is there. The service notes the table's answer on the session (`answered`, kept
     across its restart). `tests/join-anywhere.test.ts`: Ann seated, 23 sessions that never offered, a 25th phone:
     one of those goes, Ann's session stays.
  Looked at and left: the key is compared in constant time, the 4 digits and Request to join are refused through
  the service, the key leaves the address bar, the hand-over goes only to an http(s) address that the connection in
  use ends at, join.html writes text only (no markup from the service or the table); coalesced quiet intents replay
  exactly (same state, game time, no randomness) and reach the disk in order, also at the game's end and shutdown;
  quiet intents are left out of the statistics, snapshots, the viewer, the CLI and `run.json`'s moves; the clock's
  hold for the board composes with pauses and *Next hand*; D-397's `onBoard` on every way back; D-389's hand-back
  poll stops. As for invites, the service carries both ends' connection offers, so a service that was itself
  compromised could stand in the middle; the AI options window shows *Random* only for enums, which every game's
  random AI option is. The test game Lamps says its AI is asked again "at once" after a pick; it waits the usual
  pause (left, to keep the game's version).
  *Implementation (Claude):* `apps/table-host/public/shared/board-kit.js`, `public/deck/deck.js`,
  `apps/cloud/public/join.html`, `apps/cloud/src/server.ts` (`tableForRef`, `joinSignalMs`, `joins`, `answered`), `apps/table-host/src/`
  `cloud.ts`, `table.ts` (`askAi`, `askAiAgain`), `server.ts` (`take`, `JOIN_PATHS`), `remote.ts`,
  `packages/protocol`, the developer guide. Checks: `tests/quiet-sender.test.ts`, `tests/quiet-intents.test.ts`,
  `tests/join-anywhere.test.ts`, `scripts/e2e/join_anywhere.py`.
- **D-409 · 2026-12-15 · Klaus** — **The local address's QR code on a connected table's lobby.** Klaus: on a
  connected table's lobby, where the QR code (the service's link, D-405) shows with the table's local address under it,
  tapping the local address opens a small window on top of the QR code with a QR code of the local address, the
  table's own `http://<address>:<port>/j/<4 digits>`, the same QR code a local-only table shows; a short text says it
  is the table's local address, for phones on the same network as the game PC; an X closes it, and so does a tap on
  its QR code, and the service's QR code shows again. It works in all four lobby facings, turning with the QR panel;
  the address looks tappable; it is a button (aria-label, focusable, Enter and Space). Only the table's own board
  shows it. *Klaus's asks, as built:*
  - **The window** lies inside the join panel over the QR code, as Request to join does (D-379), so it turns with the
    lobby and fits its space: upright the QR code (250 px, as the panel's) above the text; facing east or west the
    QR code on the left and the words beside it, as in the panel. Its words: *Scan to join locally* (the eyebrow a
    local-only table has), the QR code, **"Local address: for phones on the same Wi-Fi as this table"**, and the
    address. ✕ in its corner.
  - **What it encodes:** exactly what a table without the service puts in its QR code, `currentJoin().url`, with the
    current 4 digits. The table draws it (`/qr.svg?local`, for the table's own board only, like `/qr.svg`: a remote
    board is refused, a phone that came through the service gets 404); the picture's address carries the link it is
    for, so a new code draws it again.
  - **The address** under the service's QR code is a button with a small QR icon and a dotted underline, a brass
    colour on hover and focus; the copy button beside it stays.
  *Claude's choices, for Klaus to overrule:*
  - **It closes by itself after 60 s** (`LOCAL_QR_MS` in `public/board/local-qr.js`), so the board doesn't stay on
    the local QR code once the person walked away: Klaus didn't ask for it. Setting `LOCAL_QR_MS` to 0 drops it.
  - **A tap beside it and Escape close it** too, as for the board's other windows. A tap elsewhere does what it does
    as well (a seat, a game): the window is no barrier. Opened from the keyboard, ✕ takes the focus; closed, the focus
    goes back to the address.
  - **Changes while open:** *New code* updates its QR code and address in place. It is offered only while the table
    is connected (the service's QR code shows, `joinAnywhere` and the service online): when the connection is lost
    the window closes and the address is plain text again (the board's warning shows, the service's QR code stays,
    D-405); a table without the service already shows the local QR code; no free seat (no address shows), Play from
    the board and a game starting close it too. A remote board has no lobby QR code: nothing changes there. The join
    code window from the settings during a game (D-130) is left as it is: Klaus asked for the lobby.
  - The panel itself keeps its size, so `layout.py`'s clearances (D-080) are unchanged; the window is checked to stay
    inside it, clear of seat plates and corner buttons, in all four facings.
  *Implementation (Claude):* `apps/table-host/public/board/local-qr.js` (`localQrOffered`, `localQrSrc`,
  `localQrWindow`, `LOCAL_QR_MS`), `board.js` (`localLinkLine`, `localQrPanel`, the click, Escape and focus handling),
  `board.css`; `apps/table-host/src/server.ts` (`/qr.svg?local`). Checks: `tests/local-qr.test.ts` (when it is
  offered; the timeout, by hand and by itself; the picture equals the `qrcode` package's for the table's join link,
  a local-only table's QR code, and follows *New code*; refused over remote play), `scripts/e2e/join_anywhere.py`
  (tap the address: the window's QR code, read back from the picture the board shows by a small decoder,
  `common.qr_text`, holds the table's join link; the text; ✕, a tap on the QR code, a tap beside it, Enter, Space and
  Escape; *New code* while open; all four facings; the minute, on the board's clock; the board on another screen, a
  browser that reaches the table from 127.0.0.2 through `common.device_relay`, now shared with `board_screen.py`).

## Copper Pipes' website pictures from 2026.12.14.6 (15 Dec 2026)

- **D-410 · 2026-12-15 · Klaus** — **Copper Pipes' pictures and page taken again from 2026.12.14.6.** Klaus asked for
  the pictures of D-400 to be taken again from the current game (extra-games production 2026.12.14.6), the video box
  (D-401) left as it is. The same eleven pictures, by the same command, now show what the game gained since
  2026.12.13.6 (extra-games E-107 to E-116): the player scales beside the hex with their lamps lit in the players'
  colours and the leader's dial framed in gold (the landing picture and the eight AI players), *Time per turn* as a
  choice from No limit to 120 seconds in the settings window, the fitting about to be placed standing out on the
  phone's map, utilization in the end status beside the ranking of eight, and the game for one begun at once, the pile
  thermometer beside its single scale. The captions say so and stay within about 110 characters (D-400, D-359).
  - *The scripts:* the time per turn is given as a choice, a string (`"30"`, `"0"`); a game for one no longer presses
    *Start* on the board, since a player alone begins at once (E-111); a game of two or more still chooses who
    starts on the board, and the phone still shows the whole board by a double-tap on the map. No selector for the
    phone map's old buttons was left to remove.
  - *The page:* the text adds clockwise play, a player alone beginning at once, the scales and the pile thermometer
    beside the board, utilization at the end, the highlighted fitting on the phone, the time per turn from 5 to 120
    seconds, and the table placing the player's own pick when the time runs out; a point for developers shows that
    pick as a quiet intent (D-403). The landing card mentions the scales. The page's data (rules, settings) comes from
    2026.12.14.6.
  *Implementation (Claude):* `scripts/site-screenshots.py`, `scripts/site_game_pages.py`, `apps/cloud/src/site-games.ts`,
  `apps/cloud/public/site-pages/home.html`, `apps/cloud/public/site-games/{copper-pipes,shots}.json`,
  `apps/cloud/public/site/copper-pipes*.webp`, `apps/cloud/public/site/games/copper-pipes/`. Checks:
  `tests/site-games.test.ts`, `scripts/e2e/website.py`.

## Every website picture taken again (15 Dec 2026)

- **D-411 · 2026-12-15 · Klaus** — **The website's pictures taken again from the current platform and games.** Klaus:
  "Update all screenshots." The platform changed visibly since the last full retake (D-344's pages, the landing
  pictures from 2 November): the lobby's join panel (D-405, D-409), the new AI players' part of the window that chooses
  a game (D-392), and more; the games too. Copper Pipes, taken again for D-410 a day before, is left as it is: nothing
  of the platform in its eleven pictures changed since.
  - **The lobby shows a connected table** (Claude's choice, for Klaus to overrule): one QR code, *Scan to join from
    anywhere*, and under it the table's local address (tappable, with the QR icon) and its 4 digits, as a table
    connected to games.skylar.technology shows them. That is what the landing page says beside it ("Scan the QR code
    and you have a seat") and what the FAQ says of a connected table; a local table's "Local network only" would
    picture the exception. `scripts/site-screenshots.py lobby` starts a service and a table of its own for it, paired
    as the console does (the service at `http://games.skylar.technology`, since an https address needs Google
    sign-in); the picture's alt text names the QR code to join from anywhere, the local address and the code.
  - **Retaken** (`apps/cloud/public/site/`): the lobby; the board and phone of Hold'em, Roulette, Pachisi, Coin Flip,
    Chess, Backgammon, Liar's Dice, Mexican Train (and its lava look), Last Card (and the sling, board and phone),
    Skat and FreeCell; Awards and Results after Hold'em; the admin console; GE150 Pro's board, its Preset tab with six
    favorite presets (the build page's picture; the phone has no quick slots on that tab any more, they are on
    *Config*) and its Rhythm tab with the click running; FM-1 Synth's SMK-37. Every game page's carousel but Copper
    Pipes' (`site/games/<id>/`, `site-games/shots.json`), and the pages' data (`site-games/<id>.json`, the versions of
    the extra-games games). The board and phone of a game are one moment, so both are new where the board is.
  - **Kept:** Copper Pipes' pictures (D-410); the Game Viewer and the lobby's phone (the retakes were the same
    picture); FreeCell's six card fans (the same bytes); FM-1 Synth's FM-1 board and phone (its default firmware,
    Felucca, comes from thefirmwarehub.com, which the network here can't reach; nothing of the platform in them
    changed). The YouTube boxes, the desktop images and the News pictures are not screenshots of this kind and are left.
  - **The scripts:** the board looks as on a table without the developer setting (D-118): besides the DEV tag, the
    tools button's brass is hidden too (`HIDE_DEV`; the AI-only games still need the setting); `lobby` as a mode of
    its own; Last Card's phone draws when its status says it is Klaus's turn (`.lcd-status.go`, the text changed), so
    the sling picture is taken again; Liar's Dice's Klaus bids when he opens, so the board shows a bid and the page's
    call happens (it showed "Klaus opens" before); the console's top picture goes down to the end of its Tables section
    (its longer text had pushed the tables out of the fixed 640 px), and its Liar's Dice game is short enough to end
    in time; Roulette's spin is taken when the board says *No more bets*; Chess's clocks after some eight moves (the
    engines now finish a game in under a minute); Hold'em's eight players after the flop; Skat's one-hand game presses
    *Final result* (no time set between hands) and shows the hand's result, then Awards and Results; a settings
    window taller than its 1280 × 720 frame gets a larger 16:9 frame; GE150 Pro's pictures for the landing and build
    pages are taken by `site_game_pages.py` (`Game.landing`), with favorites and six configurations made on the phone
    and the board, and its carousel shows the Config tab instead of a second Rhythm picture; FM-1 Synth's SMK-37
    landing picture likewise.
  - **Words:** the settings windows' captions name the new AI players' part (within D-400's 110 characters for
    D-359's gap); Skat's one-hand caption and GE150 Pro's phone captions follow their pictures; the build page's alt
    texts for GE150 Pro's phone and the sling's phone, and the landing page's lobby alt text.
  *Implementation (Claude):* `scripts/site-screenshots.py`, `scripts/site_game_pages.py`, `apps/cloud/public/site/`,
  `apps/cloud/public/site-games/`, `apps/cloud/public/site-pages/{home,build}.html`. Checks: `tests/site-games.test.ts`,
  `tests/website.test.ts`, `scripts/e2e/website.py`.
- **D-412 · 2026-12-15 · Klaus** — **Skat's page links two rules videos; Copper Pipes' video is the new cut.**
  - *Skat:* Klaus: two YouTube videos explain the rules well (`watch?v=M4OmJ8wgQ8Y`, `watch?v=3SIyFzfDPHc`); they
    go into the page's "More about Skat" links as plain links, not as embedded videos (the video box stays for the
    game's own video, D-356). Their titles couldn't be read from here (YouTube is outside this session's network), so
    the labels are plain ("Skat rules explained (video 1/2)", noted as YouTube); Klaus may rename them.
  - *Copper Pipes:* Klaus's new video (1:56, the updated board, two bells) replaced the old one on YouTube, which was
    deleted; the page's video box points at `youtu.be/SheDK7SQtLQ` (D-401). The page's rules are taken again from
    Copper Pipes 2026.12.15.1 (time per turn from 7 seconds, E-117).

- **D-413 · 2026-12-15 · Klaus** — **A game's page can show a picture about the game; Copper Pipes' shows its AI
  study.** Klaus, on Copper Pipes' AI study (extra-games E-118, E-119): offer the infographic on the game's page itself,
  not as a link to the GitHub page, so it is duplicated but more accessible.
  - `GamePage.picture` (`apps/cloud/src/site-games.ts`): a box in the side column under the video, styled like it: a
    heading, a small copy of the picture (at most 420 px high on the page, the rest cut off), a title and a note. The
    whole box is one link to the whole picture on this website, in a new tab. Both files are in
    `public/site/games/<id>/`; the small copy's width and height are given, so nothing moves when it loads (D-359).
  - Copper Pipes: `ai-study-small.webp` (720 × 1001, 82 KB) and `ai-study.webp` (2400 × 3336, 374 KB), from the
    study's 2x picture; "AI players compared", "Which AI character wins?".
  - The box's styles are on every game's page: Skat's page, the size test's example, is 16 553 bytes compressed, over
    its 16 500 bound; the bound is now 17 000.

- **D-414 · 2026-12-15 · Klaus** — **Game Table on a USB stick.** Klaus: a USB stick that a user writes, plugs into an
  Intel or AMD PC, starts from, and the board runs full screen with nothing to set up; the PC unchanged afterwards. His
  choices:
  - *Base:* a Debian stable (trixie) live image built with live-build by a workflow of games-service
    (`.github/workflows/table-iso.yml`, on request like `local-table-packages`), later published beside the
    installers; for now a workflow artifact only. Fixed versions: built again from time to time, like the installers.
  - *Start:* straight into the board in Chromium's kiosk mode (LightDM logs the user `table` in by itself; its session
    is the Linux package's starter with `--kiosk`), no login, no desktop, no screen blanking. UEFI with Secure Boot on
    (Debian's signed shim, GRUB and kernel) and legacy BIOS; isohybrid, so dd, Etcher and Rufus write it. Started
    once from the computer's boot menu (HP: Esc, F9), never by changing the boot order; Secure Boot stays on, since
    switching it off makes BitLocker ask for its recovery key. The first real test computer is Klaus's HP laptop
    with Windows 11 and BitLocker: firmware for Intel/Realtek/MediaTek Wi-Fi and Bluetooth, Intel graphics and SOF
    sound is on the stick; the lid does nothing (no suspend, never hibernation).
  - *Offline:* Node.js and the table (`scripts/package/build.ts`, Linux), the platform's games and the public game
    repositories extra-games, synth-game and ge150pro-game (`production`), filled in by the package's own starter
    (`scripts/iso/prefill.sh`: `--smoke-test` into the home the stick's starter uses), so nothing is downloaded at the
    start and the games are updated from GitHub when the internet is there. No private repository, no sign-in. The
    starter's new `GAME_TABLE_PUBLIC_REPOS` names the public repositories a start downloads (it can only leave some
    out); the stick names these three.
  - *Network:* Ethernet with DHCP by itself (NetworkManager). Wi-Fi: a page of the computer (`computer-page.mjs` on
    127.0.0.1:8090: networks, password with an on-screen keyboard, forget, the keyboard's layout, power off, restart)
    that the board links to: the table host's new generic `TABLE_COMPUTER_PAGE` (and `_LABEL`), a page on this computer
    only (http on localhost or 127.0.0.1), offered on the table's own board in Advanced › *This computer*, never on a
    remote board or another screen. Chosen over a Wi-Fi picker in the board itself: the computer's network is not the
    table's business and only the stick has one to choose; the board only links. The PC's own hotspot is a later option.
  - *Memory between starts:* at the first start a partition labelled `persistence` (live-boot) in the free space of the
    boot stick only, keeping `/home` (the table's data, games, browser profile, keyboard) and
    `/etc/NetworkManager/system-connections` (Wi-Fi); then one restart. Its script refuses (and the table runs without
    memory) unless the disk behind `/run/live/medium` is removable, on USB, starts with this image (ISO 9660 volume
    `GAMETABLE`) with the image's own MBR (not protecting a GPT, partitions inside the image, a free entry) and has 256 MB free after
    it; it never touches another device, and a stick that has the partition is left as it is.
  - *Join from anywhere:* off (a local table, no service configuration, no secrets on the stick).
  - *Safety, Klaus's first requirement:* the stick never mounts, writes, changes or depends on the computer's disks or
    settings, in layers: the live medium by its label only (`live-media=/dev/disk/by-label/GAMETABLE`, and live-boot's
    `find_livefs` patched in the image so that a named medium is never followed by a scan that mounts the computer's
    disks), `persistence-media=removable-usb persistence-storage=filesystem`,
    `noswap noresume systemd.swap=0 systemd.gpt_auto=0`, `RESUME=none`; swap, hibernation, the hibernation location,
    boot random seed, boot counting and TPM units masked; efivarfs read-only; no GRUB, os-prober, efibootmgr,
    udisks2, automounter, RAID or LVM tools in the running system; polkit refuses udisks2 and hibernation; no time
    synchronisation and no hwclock (the RTC is never written; Windows keeps it in local time, so the stick's clock may
    be off by the time zone). The workflow starts the image in QEMU with a virtual internal disk whose Linux file
    system is flagged as needing journal recovery (a read-only mount would write it): UEFI with Secure Boot from a
    USB stick offline (memory partition made, table answers, screenshot), again online (games updated, memory kept),
    legacy BIOS from a CD; the disk's sha256 must be unchanged.
  *Implementation (Claude):* `scripts/iso/` (`build-iso.sh`, `prefill.sh`, `boot-test.py`, `config/`),
  `.github/workflows/table-iso.yml`, `scripts/package/launch.ts` (`publicRepos`), `scripts/package/build.ts`,
  `apps/table-host/src/{main,host,table,server}.ts` (`computerPageOf`), the board's Advanced, `docs/install/usb-stick.md`.
  Checks: `tests/usb-stick.test.ts`, `tests/launcher.test.ts`.

- **D-415 · 2026-12-15 · Klaus** — **The table follows the computer's network address.** Klaus's first test of the
  USB stick (D-414) on a Samsung Galaxy laptop: the table started before there was a network, so the board's QR code
  and local address held 127.0.0.1; after Wi-Fi was connected on the computer page (192.168.1.40) they stayed so.
  Fixed at the root, for every table, since laptops with the installers change networks too:
  - Without `PUBLIC_URL` the table host asks for the computer's address every 5 seconds (`apps/table-host/src/lan.ts`:
    the interface of the default route, found without sending a packet, else the first IPv4 address that isn't
    loopback or link-local) and, when an address appears, changes or goes, updates the join link: the board's QR
    code, the address under it, the local QR window (D-409), a phone's way home over the service (D-405) and the link
    for another screen, without a restart. The join code stays. `PUBLIC_URL` as given is never followed (Docker,
    hosted tables, a VPN). The packages' starter and `scripts/local-table.sh` no longer fix the address at the start.
  - Without an address (`noNetwork` in the state) the board shows no QR code of 127.0.0.1: the join panel and the join
    window say *This computer is not on a network*, with a button to the computer's page where the start gives one
    (`TABLE_COMPUTER_PAGE`, the stick's Wi-Fi page), else "connect it to a Wi-Fi or a network cable"; the QR code
    appears by itself once it is connected. A table connected to the service keeps the service's QR code.
  - On the stick, a start with a remembered Wi-Fi or a plugged-in cable waits up to 20 seconds for the network (for
    the updates and the first QR code), and with neither waits for nothing; the board never waits longer.
  - The guide: macOS writes the stick in Terminal first (`diskutil list external`, `dd` to `/dev/rdiskN`, Eject when
    macOS says the disk isn't readable), with Raspberry Pi Imager or an older balenaEtcher as alternatives (recent
    Etcher fails on macOS with *requestMetadata is not a function*); the Samsung laptop in *Tested on*.
  *Implementation (Claude):* `apps/table-host/src/{lan,host,table}.ts`, the board's join panel and join window,
  `scripts/package/launch.ts`, `scripts/local-table.sh`, `scripts/iso/config/…/session`, `docs/install/`. Checks:
  `tests/lan.test.ts`.

- **D-416 · 2026-12-15 · Klaus** — **The USB stick is built, tested and published with the installers.** Klaus: rebuild
  and publish the stick's image together with the installers, and put the guide on GitHub as soon as it is merged.
  - `.github/workflows/local-table-packages.yml` builds the image from the same ref (job `stick`: the Linux package,
    the games, live-build) and starts it in QEMU (job `stick-test`, `scripts/iso/boot-test.py`), with os `all` and with
    the new os `usb-stick` (the image alone, never published). With `publish`, `game-table-usb-stick.iso` goes on the
    release `local-table` beside the packages, and its checksum into the same `game-table-SHA256SUMS.txt`; the other
    assets keep their names. Publishing needs every package and the stick built and tested, from the same commit; a
    failed or skipped stick leaves the release as it is. The release notes name the stick (from the checksums file, so
    a notes-only run of an older release doesn't). `table-iso.yml` (D-414) is gone: the installers' workflow replaces it.
  - The stable download: https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-usb-stick.iso.
    `docs/install/usb-stick.md` names it and the checksums file; Windows, macOS and Linux guides and the README link
    the stick ("or start without installing"). The website is not changed here (it serves its own list of guides).
  - The stick's start (Klaus measured 140 s to the board on a slow stick, 65 s of it between X and Chromium): the kiosk
    browser now opens at once on a "Game Table is starting…" page of the stick's own server and goes to the board when
    the table answers, so Chromium loads while the starter updates the games and starts the table; the starter runs
    with `--kiosk --no-open`. The session log has the stages (uptime marks, `systemd-analyze`), printed by the test.
  *Implementation (Claude):* `.github/workflows/local-table-packages.yml`, `scripts/package/release-notes.sh`,
  `scripts/iso/`, `docs/install/`, `README.md`. Checks: `tests/usb-stick.test.ts`, `tests/ci-scripts.test.ts`.

- **D-417 · 2026-12-15 · Klaus** — **Private games with a game key on the USB stick.** Klaus: the stick takes a game
  key (D-362) on its computer page, so private games come to a stick table without GitHub.
  - The computer page (Advanced › This computer, D-414) has a *Private games* part: the saved key's first characters
    and expiry, the installed packages, a field for the key, **Download** with its progress and answer (the games that
    came, or the starter's one-line reason), **Restart the table with the games** after a download, and **Forget the
    key**. Without memory it says that the key and the games last until power off.
  - The work is the table's starter's own: `download-games --save-game-key --json` with the key in `GAME_KEY` (never
    on a command line), `installed-games --json`, `--forget-game-key`. The key is saved where the starter keeps it, on
    the memory partition. The restart: the page leaves a file for the session and ends the starter; the session starts
    the table again instead of powering off. The board's notice for packages installed with a game key is the
    platform's (D-362).
  - Typing a 47-character key on a touch screen is hard: **Type it on a phone…** shows a QR code of a one-time page
    on the computer's network address (port 8091, open only while a code is shown): a random 144-bit token in its
    address, valid five minutes and only while the computer page shows it (leaving the page or *Close* ends it), for
    one key in the `gtk_` format (anything else is refused without using the token), 12 requests a minute per
    address, private, link-local and loopback addresses only. It never shows the key back in full (only `gtk_AbC12…`),
    and nothing logs it. It is the stick's own small server, not the table host's: the table host has no reason to
    know keys, and it serves phones from anywhere through the service.
  - Checks: `tests/game-key-page.test.ts` (the key's format, the token's expiry and single use, the rate limit, the
    network check, the key only in `GAME_KEY`, never in a page or log); the installers' workflow runs the page with
    the real starter against the real service and a made-up key (`scripts/iso/game-key-check.mjs`: refused, the
    page shows the service's answer, the key nowhere); the QEMU test checks that the page runs on the stick with its
    QR codes. No real key is used anywhere in the checks.
  - *Forget removes the games (Klaus, 2026-12-16):* **Forget the key…** asks first, naming the games ("Forget the key
    and remove its N games from this stick?"), then deletes the key and removes the packages that key downloaded, and
    the table restarts without them. The starter does it, for every installed table: `--forget-game-key
    --remove-games` (alone, `--remove-games` is refused) removes the packages installed with a game key, found by
    their own records (`<repos>/<owner>/<name>.json` with `"via": "game-key"` naming that same folder), and the key's
    state (`game-key.json`); never a repository downloaded from GitHub. `--forget-game-key` alone still keeps the
    games. Before handing a stick on: Forget the key, or write the image again to leave nothing (Wi-Fi, logs).
    Checks: `tests/remove-key-games.test.ts` (only key packages go, public ones stay, a record that names another
    folder stays, the key and its state are gone, the key is never printed), the page's confirmation and restart in
    `tests/game-key-page.test.ts`, and the real starter's option in `scripts/iso/game-key-check.mjs`.
  - *Where a key comes from (Klaus, 2026-12-16):* the guides say it: players ask whoever runs the service (for
    games.skylar.technology, Klaus); whoever runs it makes the key in the console (games-console.skylar.technology,
    *Game keys*: a name, 1 to 12 months, all or some private repositories), where it is shown once (the service keeps
    only its hash, `hashKey`), and revokes it there. The stick's page says where keys come from under its field, and
    the console's *New game key* note names the stick's place for it (Advanced › This computer › Private games).
  - *The clock (Klaus's test on the Samsung laptop, US Central, 2026-12-16):* the key went in from the phone, but the
    download failed with CERT_NOT_YET_VALID: the stick read Windows' local-time RTC as UTC, 6 hours behind, and never
    set its clock. Now, keeping Klaus's rule that the RTC is never written, the system clock follows the network:
    `clock-sync` (`game-table-clock.service`, its state in `/run/game-table-clock`) measures the offset against
    Klaus's well-known servers with `chronyd -Q` (measure only; `2.debian.pool.ntp.org`, `time.cloudflare.com` with
    NTS and `nocerttimecheck 1`, no `rtcsync`) and steps the clock with `date` however far off (the `makestep 1 -1`
    behaviour), again every 15 minutes; where NTP is blocked, once from the plain-HTTP `Date` header of
    games.skylar.technology and github.com (two answers within 2 minutes, after the image's build time). No chrony
    daemon: the first QEMU run showed that chronyd, even without `rtcsync`, marks the kernel's clock synchronised
    ("System clock synchronized: yes"), and with `CONFIG_RTC_SYSTOHC=y` (the build notes print it) the kernel then
    writes the RTC every 11 minutes; `date` (settimeofday) leaves it unsynchronised. chrony's units are masked, and
    the workflow refuses an image where they aren't. Plain HTTP for the fallback, not HTTPS with certificates
    unchecked: the header is no less trustworthy, and nothing disables certificate checks (CodeQL). The session waits up to 30 s
    for it before the starter's GitHub update, a key's download up to 20 s. A certificate time error now says the
    computer's clock seems wrong, in the starter for every table (`clockWrong`) and on the stick's page (it corrects
    itself once online; Download again). A key the service couldn't be asked about stays saved (the starter's rule:
    only a refused key isn't kept), and the page says so. The QEMU test starts B with the RTC 6 hours behind and a
    made-up saved key: the clock is set, the GitHub update works, the key gets the service's refusal (not a TLS
    error), the kernel's clock is not marked synchronised, and QEMU's RTC is still 6 hours behind after power off.
  - *Advanced › This computer (Klaus):* on the stick its button reads *Wi-Fi, private games (game key), keyboard and
    power*. On every table the group has a *Private games* line: the saved key's first characters and expiry, the
    games that came with it, or without a key a link to the guide; read-only, the table's own board only. The starter
    passes a summary (`TABLE_PRIVATE_GAMES`: the key's first 9 characters, never the key); the table host keeps only a
    prefix of at most 9 characters and never gives it to a remote board (`privateGamesOf`, `forClient`).
  *Implementation (Claude):* `scripts/package/{launch,game-keys}.ts` (`--remove-games`, `removeKeyPackages`,
  `privateGamesSummary`, `clockWrong`), `apps/table-host/src/{main,host,table,server}.ts` and the board's Advanced
  (`privateGamesOf`, the Private games line), `scripts/iso/config/` (chrony.conf, `clock-sync`, `http-date.mjs`),
  `apps/cloud/public/admin.html` (the new key's note),
  `scripts/iso/config/includes.chroot/usr/lib/game-table-iso/{game-key-page,computer-page}.mjs`,
  its `session`, `scripts/iso/game-key-check.mjs`, `scripts/iso/boot-test.py`, `.github/workflows/local-table-packages.yml`,
  `docs/install/{usb-stick,private-games}.md`.

- **D-418 · 2026-12-16 · Klaus** — **The USB stick's sound, keys and hardware.** Klaus's test on the Samsung Galaxy
  laptop: the stick works well (a private game with a game key; Wi-Fi and key kept across a restart), but the sound is
  barely audible at a game's full volume, and the Fn keys (volume, brightness) do nothing: nothing handles media keys
  without a desktop.
  - *Sound:* at the start of the board's session the sound card's own controls (Master, Speaker, PCM, …) go to 100 %
    and unmuted (Headphone 80 %), then the board's PipeWire output to at least 90 %, unmuted (`alsa-utils`, `wpctl`).
    Turned down later it stays so until the next start.
  - *Keys:* `triggerhappy` reads the keyboards directly (no desktop needed) and runs `keys` for KEY_VOLUMEUP/DOWN,
    KEY_MUTE and KEY_BRIGHTNESSUP/DOWN, pressed and held: the board's sound as the user `table` (5 % steps, at most
    100 %), the backlight with `brightnessctl` (10 % steps, never below 5 %). It runs as root (a drop-in without
    `--user nobody`). Keys that send no event on this kernel stay without effect; the page's sliders do the same.
  - *The computer page:* *Sound* (a volume slider, mute, a test tone) and *Screen brightness* (only with a backlight);
    *About this computer* (`about`: DMI model and firmware, kernel, UEFI/Secure Boot or BIOS, graphics driver, sound
    cards and codecs, the sound output and its volume, the speaker controls, the backlight, the Wi-Fi chip and driver,
    the keyboards, the last keys), for a photo when hardware doesn't work. Read only. The session's log has it too.
  - *A hiss after a game had ended* was Copper Pipes' own 2-second sound (Klaus; looked at in extra-games), not the
    sound hardware: the sound device's power saving stays as Debian has it. About this computer shows it.
  - *Generic, not per model (Klaus):* the laptop is a Samsung NP950XCJ (Galaxy Book2 Pro, 15"); it is a data point,
    not a target: no per-model quirks, only choices that help many computers.
  - *Kernel:* the image keeps Debian 13's kernel (6.12). Some Samsung Galaxy Book models' speaker amplifiers (e.g.
    MAX98390) need newer kernel quirks, and their Fn keys the `samsung-galaxybook` platform driver (6.14 and later):
    a newer kernel from trixie-backports is a possible next step, decided once *About this computer* from the real
    laptop shows its sound hardware and codec, not switched blindly.
  - Checks: `tests/stick-hardware.test.ts`; the QEMU test adds an Intel HD Audio card and presses the media keys
    through QEMU's keyboard: the output starts at 90 % or more, unmuted, each volume-down press turns it down by
    5 %, mute mutes and unmutes, and About this computer names the machine.
  *Implementation (Claude):* `scripts/iso/config/` (packages, `triggerhappy` triggers and drop-in, `keys`, `about`,
  the session, the computer page), `scripts/iso/boot-test.py`, `docs/install/usb-stick.md`.

## The USB stick on the website (15 Dec 2026)

- **D-419 · 2026-12-15 · Klaus** — **The website offers the USB stick: a part of the download section, and a News
  entry for 17 December.** (D-419: D-414 to D-418 are taken by the USB stick's pull requests #621, #623 and #624.)
  Klaus: once the stick of D-414 is published beside the installers, the website should
  offer it as the easy start.
  - **Download section** (`/#download`, its own place `/#usb-stick`): *Easy start: a USB stick*, a box under the
    packages: what it is in three sentences (no installation, a PC or laptop starts from it, everything on the stick,
    offline, the games brought up to date when online; for trying Game Table, a party at a friend's, a spare laptop),
    the file, its size (about 835 MB), the PCs it is for and the stick it needs; *Download the USB stick* at the stable
    address `…/releases/download/local-table/game-table-usb-stick.iso` and *The full guide*
    (`/docs/install/usb-stick.md`, the website's copy, as the packages' cards link theirs). The three steps: write it (Rufus or balenaEtcher on Windows, `dd` in
    Terminal on a Mac, since recent balenaEtcher fails there with *h.requestMetadata is not a function*, `dd` on
    Linux), start from it with the PC's one-time boot menu, connect (a cable, or Wi-Fi once under *Advanced › This
    computer*). The safety promise in one line; what isn't on the stick yet (join from anywhere, private games).
  - **The checksum** is where the installers' is: the section shows no checksum of its own for the packages, it links
    to the release, whose notes and `game-table-SHA256SUMS.txt` carry them; so the stick's box links the release page
    for its checksum too, and no checksum is copied into the website (it would go stale with each build).
  - **Short mentions** where the website points to installing: the gamers' card on the landing page ("or start any PC
    from a USB stick"), the FAQ's *Can I install it locally to try it out?*, and the table page's software part (to
    try a computer first). Each links `/#usb-stick`.
  - **The guide on the website:** the cloud service serves `docs/install/usb-stick.md` at `/docs/install/usb-stick.md`
    beside the four install guides (`INSTALL_GUIDES`), so the Linux guide's relative link to it works on the website
    too. The file comes with #621; the route reads it per request, so nothing is needed at build time, and the
    service's check of it passes once #621 is on main. The News entry links the guide on GitHub, as the other entries
    link the install guides.
  - **News:** an entry dated 2026-12-17, *Game Table from a USB stick: no installation*, with `draft: true` until
    Klaus publishes it; its picture is the board from the stick's boot test (`/site/news/usb-stick-board.webp`,
    1280 × 800).
  - The landing page grows by about 4.2 KB (1.2 KB compressed: 109 452 to 113 683 bytes); its size bounds grow from 112 000 to 116 000 bytes
    (30 500 to 31 500 compressed), still below the one page for all of D-323.
  - **Order:** the pull request merges only after #621 is merged and the image is published at the stable address;
    until then the download link would answer 404.
  *Implementation (Claude):* `apps/cloud/public/site-pages/{home,faq,table}.html`, `apps/cloud/src/site-news.ts`,
  `apps/cloud/public/site/news/usb-stick-board.webp`, `INSTALL_GUIDES` in `apps/cloud/src/server.ts`. Checks:
  `tests/website.test.ts` (the sizes), `tests/site-news.test.ts`, `tests/cloud.test.ts` (the guide served and linked).
  - *Use at your own risk* (Klaus): a short notice under the box's safety line and at the top of the stick's guide:
    provided as is, without warranty (the Terms), back up first, the BitLocker recovery key at hand, writing the stick
    erases it.

## The screensaver's QR code and the phones' time zone (17 Dec 2026)

- **D-420 · 2026-12-17 · Klaus** — **The screensaver shows the join QR code; a phone wakes the board and gives the USB
  stick its time zone.** Klaus's Samsung laptop with the stick (D-414): the board's screensaver showed 1:01 AM on
  Thursday at 7 PM Central, since the stick runs in UTC. His choices:
  - *The QR code on the screensaver, every table:* under the screensaver's clock (D-298), small, the lobby's own join
    QR code with *Scan to join*: the same address and code (D-405, D-408, D-415): on a table connected to the service
    the service's join link, else the local one; none without a network address, without a free seat, when played from
    the board, or on a remote board, as the lobby. It drifts with the clock (the same anti-burn-in movement, a few
    pixels a second) and is dimmed (a grey square, not a white one: scanned well, no bright patch on the black), about
    a sixth of the screen's height at most. It follows the state (a new code, a network that comes or goes).
    `apps/table-host/public/board/saver.js` (`saverQr`, `clockZone`, `clockText`).
  - *A phone wakes the board:* when a phone opens the join page (the deck's first look for a seat, `/j/<code>/seat?
    opened=1`, with a right code, on the table's network or through the service's QR code), joins (hello with the code
    or the service's key), or asks to join (D-379), the table host sends the table's own boards `system/wake`, and the
    board treats it as a touch: the screensaver ends, and comes back after the usual time without input. Never on a
    phone's heartbeat, a reconnect with its session, the join page's look again while no seat is free (every 4 s), a
    wrong code, a remote player's invite or the deck beside the board; at most one wake a second.
  - *The phones' time zone:* a phone says its time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) on the
    join page's first look and when it joins or asks to join; nothing else is taken, and it never leaves the computer.
    The table host takes only an IANA name Node.js knows (`validTimeZone`: at most 64 characters, the names' letters,
    Node's list or an alias in one of tzdata's areas, such as Asia/Kolkata). It never changes the computer's time
    zone: a start may give a page of the computer for it, `TABLE_TIME_ZONE_URL` (like `TABLE_COMPUTER_PAGE`, http on
    127.0.0.1 or localhost only): the table host POSTs each new zone to `…/report` and asks the page (GET, every 30 s)
    which zone the computer uses and where it came from; the table's own boards get it in the lobby state
    (`timeZone: { name, source }`, never remote boards) and their clock uses it where it was set. Without such a page
    (an installed table: the time zone is the computer's business) a phone's zone is written to the table's log, once
    per zone, and nothing else happens.
  - *The stick takes the first phone's zone:* its computer page is that page. When no zone is kept, the first phone's
    becomes the system's (`timedatectl set-timezone`: `/etc/localtime` only) and is kept on the stick's memory
    (`~/.config/game-table-iso/time-zone`, with its source), set again at each start before the browser opens (the
    page sets it before it answers, and the session waits for the page). Later phones don't change it. The hardware
    clock is never touched: `/etc/adjtime` says UTC, so timedated doesn't write the RTC on a zone change, and the NTP
    clock without the RTC of D-417 stays as it was. polkit lets the user `table` change the zone only, and refuses
    everyone setting the time, the RTC's mode (`set-local-rtc`) or NTP through timedated. The page's report path
    takes a POST without an Origin (the table host is a program; a browser always sends an Origin with a POST, so no
    web page can use it); every other form still needs the page's own Origin.
  - *The zone in use is shown:* the screensaver's date line ends with the zone's short name (*CST*, *UTC*); the
    computer page's *Time zone* part says *Central Time (America/Chicago), from a phone at this table*, *…, set here*,
    or *Not set: UTC. The first phone that opens the join page (or joins) sets it.*
  - *A choice on the stick's computer page:* an area (UTC, Africa, America, … Pacific) and a zone in it (tzdata's own
    list, `zone.tab`, with each zone's general name and offset: "Chicago · Central Time, GMT-6"), large selects for a
    touch screen; *Use* keeps it (it wins over the phones until changed); *Use the phones' time zone* goes back: the
    latest phone's zone at this start, or UTC until the next phone says one.
  - No new release for this alone (Klaus): it comes with the next installers' release.
  *Implementation (Claude):* `apps/table-host/src/{time-zone,server,host,main,table}.ts`, `packages/protocol`
  (`LobbyState.timeZone`), `apps/table-host/public/board/{saver.js,board.js,board.css}`,
  `apps/table-host/public/deck/deck.js`, `scripts/iso/config/` (the computer page's *Time zone*, its session's
  `TABLE_TIME_ZONE_URL`, the polkit rule), `scripts/iso/boot-test.py` (B: a phone-like look at the join page with
  America/Chicago sets the stick's zone, the RTC still 6 hours behind after power off; a new start D offline: the zone
  kept and set before the browser, `timedatectl` says *RTC in local TZ: no*, the RTC still in UTC), `README.md`,
  `docs/install/`. Checks: `tests/screensaver-qr-timezone.test.ts`, `scripts/e2e/screensaver.py`.
- **D-421 · 2026-12-17 · Klaus** — **`scripts/local-table.sh` finds a free port.** Klaus: on his Mac another service
  runs on 8080, and the script started the table there anyway. The script now checks the port before it starts (Node
  tries to listen on it, the way the host does; `lsof` names the program that holds it):
  - A port in use moves the table to the next free port up to 50 above, says which program holds the port, and the
    board's address, the QR code's address and the opened browser use the new port.
  - `--force-port` stops the program that holds the port (TERM, and KILL after five seconds) and takes the port; it
    stops with a message when no holder is found or the port stays in use.
  *Implementation (Claude):* `scripts/local-table.sh`, `README.md`, the developer guide, section 14. Tried on Linux
  with a listener on the port: without the option the table took the next port; with it the listener was stopped and
  the table took the port.
- **D-422 · 2026-12-17 · Klaus** — **Built-in games and extra-games: nothing moves; making the better games easier to
  reach is for later.** Klaus asked why public games live in one place or the other: the early, simpler games are built
  in (some mostly of developer interest, such as Coin Flip, rarely played), while the better ones, such as Copper
  Pipes, are in extra-games, and having those on a first install would make it more interesting. Moving a game is
  simple in code, but many places name the built-in games: the platform's tests and browser checks use Hold'em,
  Pachisi, FreeCell, Roulette and Coin Flip, as do the USB stick's build check, the installer workflows and the
  website. Decided for now:
  - No game moves. The built-in games stay the platform's reference and test games (small, each showing a part of the
    SDK); extra-games stays the showcase for the games people want to play, released apart from the platform.
  - Later, not now: make the better games easier to reach. Ideas noted: the lobby's game selection (the showcase games
    first, developer examples such as Coin Flip last or under a heading of their own), the website saying
    "Developer example" instead of the player-facing split between built-in and extra games, and bundling extra-games
    in the installers so a first start without a network offers them too (the USB stick already has them).
- **D-423 · 2026-12-17 · Klaus** — **`scripts/local-table.sh`: a port is free only when nothing answers on it.** On
  Klaus's Mac, myHarmony held 8080 on 127.0.0.1; D-421's check (can Node listen on the port?) said free, because macOS
  lets a program listen on all addresses while another holds 127.0.0.1 on the same port. The table started on 8080 and
  the browser's `localhost:8080` reached myHarmony. The check now also asks `lsof` for any program listening on the
  port and tries to connect to 127.0.0.1 and ::1; any of the three makes the port taken, so the table moves to the next
  free port, or `--force-port` stops the holder. A holder that `lsof` can't see (another user's program) still moves
  the table; `--force-port` then says to stop it by hand.
  *Implementation (Claude):* `scripts/local-table.sh`. Tried on Linux with a listener on 127.0.0.1 only: the next port
  is taken, `--force-port` stops the listener, and the check alone (without `lsof`) finds it taken.
- **D-424 · 2026-12-17 · Klaus** — **Awards & Results: a header on one line.** With a long game name, such as
  Nebula Express, the window's header wrapped: "Nebula Express · Awards and Results", "Turn to" with S N W E, *Back to
  game* and *Done*. Klaus: the title reads "<Game> · Awards & Results", and the visible "Turn to" goes (the turn
  buttons keep their names for screen readers, "Turn to the north edge"). The corner button, the game's last screen
  and the Game Viewer read *Awards & Results* too. A narrower window (sideways on the table's board it is 950 px wide;
  a smaller browser window) takes a smaller title and tighter buttons, so the header stays on one line down to about
  780 px; narrower still the buttons wrap under the title as before.
  *Implementation (Claude):* `apps/table-host/public/board/{stats.js,index.html,viewer.js,board.js,board.css}` (a
  container query on the window). Measured with "Nebula Express" at 1920 × 1080: one line facing south (1100 px) and
  east (950 px); `scripts/e2e/play.py`.
- **D-425 · 2026-12-17 · Klaus** — **The lobby lists the better games first.** Following D-422 (make the better games
  easier to reach): the lobby's games come in three places, `featured`, `standard` and `example`, by name within each;
  before, built-in games came first by folder name, then the extra games in their repositories' order.
  - Featured games come first, in a brass frame with *Featured* above the name: the games people should find first.
    Copper Pipes and Nebula Express, from extra-games.
  - Developer examples come last, marked *Developer example*, their names quieter: games mostly of interest to
    developers. Coin Flip only: it shows the smallest simultaneous game of the SDK and is rarely played. Roulette,
    Pachisi, Hold'em and FreeCell are played and stay standard. Test games (shown only with `SHOW_TEST_GAMES`) come
    after all of them, unmarked.
  - A game says its place in its manifest, `lobby` (optional). Without it the platform's own list decides,
    `LOBBY_DEFAULTS` in `packages/protocol` (Copper Pipes and Nebula Express featured, until extra-games' manifests
    carry the field), else `standard`: private and other repositories work unchanged, and an older table ignores the
    field. The platform names no private game.
  - The lobby keeps its pages of three tiles (D-295) without headings, which would break the pages; the marks say
    the place. No "recently played first": the lobby doesn't know the last games played without reading the logs, and
    an order that moves would make the tiles harder to find. The phones have no game list.
  *Implementation (Claude):* `packages/protocol` (`manifestSchema.lobby`, `lobbyPlace`, `LOBBY_DEFAULTS`,
  `GameAvailability.lobby`), `apps/table-host/src/table.ts` (`availability()` sorts), the board's `board.js` and `board.css`,
  `games/coin-flip/manifest.json` (`"lobby": "example"`), the developer guide (section 4).
  Checks: `tests/lobby.test.ts`, `tests/lobby-place.test.ts`. Follow-up in extra-games: `"lobby": "featured"` in
  Copper Pipes' and Nebula Express's manifests.
- **D-426 · 2026-12-18 · Klaus** — **Local previews: experiments only on tables started with `scripts/local-table.sh`.**
  A game being tried out, not ready for anyone else, may sit in a games repository beside finished ones; Klaus wants to
  see it on his own table without it reaching anybody else's.
  - A game whose manifest says `"lobby": "preview"` (D-425's field gains a fourth place) is an experiment. Its lobby
    tile is marked *Local Preview*, with a dashed outline and no fill, so nobody takes it for a finished game, and it
    is listed last, after test games.
  - Only tables started with `scripts/local-table.sh` show it: the script sets `SHOW_PREVIEW_GAMES=1` (its default;
    `SHOW_PREVIEW_GAMES=0` hides previews there too), and the table host lists previews only with it. Nothing else
    sets it: the mini PC, Docker, the packages (macOS, Linux, Windows) and the USB stick hide previews even when the
    game's folder is installed there; the packages' starters set `SHOW_PREVIEW_GAMES=0` outright, as they do for test
    games. A hidden preview is also refused by its id (`/game/select` answers "no such game"), and the starters' list
    of a repository's game versions leaves it out.
  - The website never lists one: its game pages come from its own list (`GAME_PAGES`), and `scripts/site-games.ts`
    refuses to write a page for a manifest that says `preview`.
  - A table or game service from before this decision finds `"lobby": "preview"` invalid: the table skips the game
    (never shows it), the service refuses the bundle of the whole repository. So a preview goes to a repository's
    released branch only once both run this version; until then it stays on a branch or on the developer's computer.
  *Implementation (Claude):* `packages/protocol` (`manifestSchema.lobby`, `LobbyPlace`), `apps/table-host/src/table.ts`
  (`showPreviewGames`, `visibleGames()`, `availability()` sorts, `selectGame` refuses a hidden preview), `host.ts`
  (off unless asked for), `main.ts` (`SHOW_PREVIEW_GAMES`, the start's games line), the board's `board.js`
  (`PLACE_MARK`) and `board.css`, `scripts/local-table.sh`, `scripts/package/launch.ts`, `scripts/windows/game-table.ps1`,
  `scripts/site-games.ts`, the developer guide (section 4), README, cookbook. Checks: `tests/lobby.test.ts`,
  `tests/lobby-place.test.ts`, `tests/site-games.test.ts`, `tests/start-options.test.ts`.

## Nebula Express on the public website (18 Dec 2026)

- **D-427 · 2026-12-18 · Klaus** — **Nebula Express gets a page on the website: a draft for Klaus to
  review.** Klaus, through the coordinating session: "you can start drafting the games page for the Nebula express,
  with some screenshots which we can replace later. But the game rules seem to settle." So Nebula Express (extra-games
  `games/nebula-express`, extra-games E-121 to E-143) is added everywhere the other public games appear, the way
  Copper Pipes was (D-393), as a draft pull request: nothing is published until Klaus has read the words and kept or
  replaced the pictures.
  - **Where:** the fifteenth game of `GAME_PAGES`, after Copper Pipes with the other extra-games games, so its page
    `/games/nebula-express`, the game directory's card and the previous/next links come from the one template (D-344);
    the landing page's game card (2–8 players, extra-games, the board and phone pictures), both marquee lines, an
    awards tab (Space Tycoon, Toll Baron, Grand Tour, Claim Jumper; the page and the game have all eighteen), the
    extra-games repository card, the build page's example repository, the games page's AI players sentence, the
    README, `llms.txt` ("eight games") and one question in the FAQ (how to give an order). The counts follow
    `GAME_PAGES` (D-393): "Fifteen games", eight from extra-games.
  - **The words** come from the game's rules for players, manifest and the extra-games records: an original game
    (E-121), so no other game is named or linked and the page has no *More about* links but its repository; two to
    eight players; orders chosen at once in secret (Build, Fly, Recruit, Refit, Pass when booked out), carried out by
    kind (Fly, then Recruit and Pass, then Build, then Refit), the first company first and keeping its place for two
    rounds; lanes and tolls; 45 passengers with wishes; space events announced a round ahead; Smiles; a passenger's
    card flung onto the board; three maps and the other game settings; five AI characters at three levels; the art
    and sounds AI generated with Higgsfield (E-123), as the site says of Copper Pipes'. The developers' points: the
    simultaneous orders with quiet intents, the AI characters and the simulation tool, the board that faces any edge,
    the flung card through the platform's sling, and who goes first with `skipTimers` and the round's gauge from
    `remainingMs`. No video and no picture box yet.
  - **Screenshots, placeholders** of the real game (2026.12.18.7) by the site's scripts: the landing pictures from
    `scripts/site-screenshots.py` (four companies on the Donut Ring, Klaus by phone; in round 7 he opens Build and picks
    a lane), and the page's carousel from `scripts/site_game_pages.py`: the settings window, an AI player's window, the
    first pick's light show, the landing pictures, eight companies on the Pinwheel Spiral mid-game, the phone's orders,
    a passenger's card, the card flung onto the board, the winner's announcement and Awards and Results (eleven
    pictures). Klaus may replace any of them; taken again alone with `python3 scripts/site-screenshots.py
    ../extra-games nebula-express`, then `… pages nebula-express`, then `node scripts/site-games.ts --extra
    ../extra-games nebula-express` for the rules and score card.
  - *Open for Klaus:* the words of the lede, the card and the FAQ answer; which pictures to keep; whether to wait for
    a video or an AI study picture as Copper Pipes has (D-401, D-413); a News post when the page is published.
  *Implementation (Claude):* `apps/cloud/src/site-games.ts`, `apps/cloud/public/site-games/nebula-express.json` and
  `shots.json`, `apps/cloud/public/site/nebula-express*.webp`, `site/games/nebula-express/`,
  `site/rules/nebula-express/`, `site-pages/{home,games,build,faq}.html`, `README.md`, `llms.txt`,
  `scripts/site-screenshots.py`, `scripts/site_game_pages.py`. Checks: `tests/site-games.test.ts` (fifteen games,
  eight from extra-games; every list against `GAME_PAGES`), `scripts/e2e/website.py` (eight extra-games games,
  fifteen pages, the Nebula Express awards tab).
- **D-428 · 2026-12-18 · Klaus** — **A game's page can show more than one video.** Klaus made two videos of Nebula
  Express: a minute of play (https://youtu.be/NzCv5gDJVOI) and how to play (https://youtu.be/tRYmU8O3peA), and asked
  for both on its page. `GamePage.video` takes one video or a list; each gets its own box in the side column, in order,
  the first with the anchor `video` (as before), the next `video-2` and so on. The first video's title keeps the
  pattern "<game> on the Game Table"; the others have their own titles. Every other page is unchanged.
- **D-429 · 2026-12-18 · Klaus** — **Nebula Express's one-minute video is the narrated cut.** Klaus replaced the first
  gameplay video with a new one: the explainer's narrators and music, a 3-, a 6- and an 8-player game, and QR codes to
  the game's page. The page's first video box links to it (https://youtu.be/pH4uM5NaCMs); the old video is deleted.
- **D-430 · 2026-12-18 · Klaus** — **A game can have questions and answers of its own on the website; Nebula
  Express is the first.** Klaus approved fifteen questions about Nebula Express in two groups, *On your phone* and *On
  the board*, from what players asked while playing. They are a page of their own, `/games/<id>/faq`, made from one
  template (`site-pages/game-faq.html`) for any game whose `GamePage` has a `faq` (questions, answers as small HTML,
  an optional small picture with its size and alternative text); the words live in `apps/cloud/src/site-faq.ts`. The
  page looks like the general FAQ (`.qa` blocks, `<h4>` questions, pills for the groups); every question has an anchor
  that its heading links to, so it can be linked from anywhere. The game's page lists it first under "More about"
  (*Questions and answers*, the same tab, no arrow), and the page leads back to the game and to `/faq`; the general
  FAQ's Nebula Express question links to it. Four small screenshots from the current game stand beside the answers
  they show (no route yet, Warp drive in use, sending back, the board's key to the rings), webp under
  `site/games/nebula-express/faq/`. A game without a `faq` has no such page (404). The website has no sitemap, and
  llms.txt lists no game pages, so neither changes.
- **D-431 · 2026-12-19 · Klaus** — **A running game goes on when the table loses the game service.** Klaus: "Keep the
  games running when the service is lost for some reason." A game on the table PC had stopped with the pause window
  suggesting to end the game and restart as a local table; "once a game is established, with phones connected and the
  game running, a loss of connectivity to games.skylar.technology should not stop the game continuity." Until now a
  lost service connection paused the running game (D-015, D-049; after two missed heartbeats since D-405) until it
  returned. Nothing in a running game needs the service: the rules, the AI players, the timers and the board run on the
  table's computer; phones on its network talk to it directly; phones that joined through the service (D-405) and
  remote players are on WebRTC connections the service only brokered, direct or through the relay, which stay up
  without it. Only a new connection through the service (joining with the QR code from outside, coming back after a
  phone went away, a remote player's invite) needs it.
  - **Nothing pauses for the service.** Losing it changes nothing in the game: no pause, timers run, moves are taken,
    the AI players go on thinking. An AI's pause (D-112), a player's away phone (D-119) and an exchange window (D-352)
    pause as before, offline too, and end as before: the game goes on when the player is back, also while the service
    is still gone. The pause reason `cloud` is gone, with the pause window, its *Continue* (`POST /game/resume`, which
    resumed nothing else) and its *Save and exit* button; `POST /game/save` stays.
  - **Disconnected by an admin (revoked) is the same** *(Claude's choice, for Klaus to overrule)*: the game in
    progress finishes; the lobby says why the table is disconnected, and a new game needs the service again
    (`requireCloud`, as before). A revoke is about the table's future, not the people playing on it.
  - **The board says it, without stopping anything.** During a game, on the table's own board, a small note beside
    the buttons on the south edge (after the gear, the turn button and the tools, where the gear stays during a game,
    D-127), its words turned to the way the game faces: **"No connection to the game service: phones can't join or
    come back from outside until it returns."** Taps go through it. It goes by itself when the connection is back.
    The lobby keeps D-405's words beside the QR code; remote boards don't show it. A phone's deck shows nothing new
    (its own connection says "Reconnecting…" when it is the one that drops).
  - **The table logs its connection** (Klaus): one line in the table's console for each change, never one per
    heartbeat, and never a token, code or address: `lost the connection to the game service: 2 heartbeats missed
    (heartbeat 502; fetch failed: ECONNREFUSED); running games go on, …` (`console.warn`), `connected to the game
    service after 3 min 12 s without it` (`console.log`), `the game service disconnected this table (revoked); …`,
    `waiting for an admin to approve this table …`, and `can't reach the game service (…)` at a start without it. A
    single missed beat, the hiccup D-405 tolerates, gets a quiet `console.log` of its own (`missed a heartbeat to the
    game service (…); still connected`), so a flaky line shows in the log before it costs anything.
  - Logs from before this decision keep their `cloud` pauses; the move list and the statistics read them as before.
  *Implementation (Claude):* `apps/table-host/src/table.ts` (`setCloud` no longer pauses; `pauseGame` and `resumeGame`
  gone; a player pause and an exchange hold no longer turn into a cloud pause), `server.ts` (no `/game/resume`),
  `runtime.ts` (`PauseReason`, `ResumeReason` without `cloud`; `LogRecord` keeps it for old logs), `moves.ts`,
  `cloud.ts` (`logChange`, `missReason`), `packages/protocol/src/index.ts` (`pause.reason`),
  `public/board/board.js` (`placeServiceNote`, `renderPause`), `index.html`, `board.css`, `public/deck/deck.js`;
  `docs/developers/game-development.md`, `log-format.md`, the install guides, `deploy/table-pc/README.md`, `README.md`.
  Checks: `tests/pause.test.ts` (a game goes on offline and revoked, its AI players play, no pause in the log, with
  the real service gone too), `join-anywhere.test.ts` (the game goes on through two missed beats; the console's lines
  for a missed beat, the loss with its reasons, and the return with its time, once each and without secrets),
  `async-ai.test.ts`, `seat-loss.test.ts`, `seat-corners.test.ts`, `exchange-hold.test.ts`, `game-viewer.test.ts`
  (old `cloud` pauses still read), `scripts/e2e/service_lost.py` (the service stops during a game: the game goes on,
  the phone stays in and its pick counts; the note inside the board and clear of the buttons with the game facing
  south and north; it goes when the service is back).
- **D-432 · 2026-12-19 · Klaus** — **A new game needs the game service on a table set up with it; a local table plays
  without it.** Klaus, after D-431: "Yes, games should finish. New games may not be started without the connection to
  the game service. Local games without game service will work." Until now a table blocked new games while offline
  only when it was started with `REQUIRE_CLOUD=1`, which only the mini PC's `env.example` set: the packages (Windows,
  macOS, Linux), Docker, `scripts/local-table.sh` and a table without the switch started new games with the service
  gone, and a table with it also refused them while it waited for an admin's approval.
  - **Who waits.** A table started with the service (`CLOUD_URL`, `--service`) starts a new game only while it is
    connected to it: while it is **offline** (two missed heartbeats, D-405), **disconnected by an admin** (revoked) or
    not heard from yet since its start, a new game waits. **A local table** (no service; the board's status
    `disabled`) is not affected. **A running game** goes on to its end either way (D-431), and so does everything in
    it (an away phone coming back on the table's network, an exchange).
  - **Waiting for an admin's approval (pending) does not stop new games** *(Claude's choice, for Klaus to
    overrule)*: as on the packages until now. A new table is played with before an admin gets to it, and its pairing
    code is on the board meanwhile; the table is not cut off, only not approved yet. (The mini PC refused games then,
    with `REQUIRE_CLOUD`; it no longer does.)
  - **What waits is the start, not the choice.** The lobby's games stay choosable, players join on the table's network,
    AI players sit down and everyone taps Ready; only **Start game** waits, so a short loss doesn't drop a chosen
    game, and the game starts as soon as the connection is back. The table says it as one more of the game's needs
    (the same list as "needs one more player"): **"needs the connection to the game service"**, first in the list.
    The board shows it as every need: on each tile of the lobby ("Needs the connection to the game service", where
    "Ready to play" stood), and on the Up next screen with *Start game* greyed out: **"Needs the connection to the
    game service. *Start game* works once it returns."** (with other needs: "… · needs one more player. Scan the code
    to join …"). `POST /game/start` refuses with "Coin Flip needs the connection to the game service" (409).
  - **The lobby's line** keeps D-405's "No connection to the game service · new games start when it returns"; a
    disconnected table's two lines add "new games start then" ("This table was disconnected by an admin. It reconnects
    by itself once an admin presses Reconnect in the console; new games start then."). The hint beside the QR code
    stays as it is ("… Restart as a local table to play on this Wi-Fi only.", D-405): it is the way to new games
    without the service. The table's console lines (D-431) add that new games wait.
  - **`REQUIRE_CLOUD` is gone** (`TableConfig.requireCloud`, `main.ts`, the README's table, the mini PC's
    `env.example`): the rule follows from the table's own setup now, with no case left for a table that has the
    service and starts games without it. A `REQUIRE_CLOUD` left in an old `.env` is ignored.
  - Simulations (*Advanced*, AI players only, D-007) are not table games and run as before.
  *Implementation (Claude):* `apps/table-host/src/table.ts` (`usesService`, `newGamesWait`, `SERVICE_NEED` first in
  `needsFor`, `gamesKey`; no service check in `blockersFor`/`roomFor`), `host.ts` (`usesService` from `cloudUrl`),
  `main.ts`, `cloud.ts` (the console's lines), `public/board/board.js` (`renderReady`, `cloudNotice`); `README.md`,
  `deploy/table-pc/env.example`, `deploy/table-pc/README.md`, `docs/developers/game-development.md`, the install
  guides, `docs/runbooks/local-docker.md`. Checks: `tests/new-games-service.test.ts` (a local table starts; offline,
  revoked and not yet connected: choosable, the need first, start refused, the selection kept, and it starts once
  online; pending starts; the games list's key changes; a running game finishes offline and the next one waits),
  `cloud.test.ts` (with the real service: pending, online, revoked and reconnected; a service that can't be reached),
  `scripts/e2e/service_lost.py` (the game finishes without the service; Up next's words and the greyed-out *Start
  game*, the refusal, the lobby's tiles and line; the next game starts once the service is back).
- **D-433 · 2026-12-20 · Klaus** — **The landing page's game cards open the game's own page; the close-up window is
  gone.** Klaus: "when clicking on a game, we go to a pop-up window with some info. In the meantime we have the
  dedicated game pages. We should go to that page for the game directly, and eliminate the windows that pop up."
  Each card in *… games, and room for yours* (`/#games`) is a link to `/games/<id>` (D-344); the close-up (D-179: the
  board's picture, the phone's, the description and links) and its styles and script are removed. The filters stay.
- **D-434 · 2026-12-20 · Klaus** — **The phone's sheets have no Close button at the bottom; ✕ top right closes them.**
  Klaus: "on the phone, when looking at the Rules, there is a (X) on top and a (close) at the bottom. I think we can
  remove the (close) and still be able to close the rules display … we can do that for all games and gain more phone
  space for the rules." The sheet of D-099 and D-108 (the rules, the terms, Change name) keeps ✕, the backdrop and
  Escape; its body takes the button's room. The yes/no question of D-158 keeps its two buttons (*Stay* and the
  confirming one), now added by that question itself. Changes: `public/deck/deck.js` (`openSheet`, `confirmSheet`).
  Checks: `scripts/e2e/play.py rules` (no button below the rules; ✕, the backdrop and Escape close them).
- **D-435 · 2026-12-20 · Klaus** — **A second screensaver: the desktop pictures, with a small clock in the upper left.**
  Klaus: "Not specific to a game: I would like to try another screensaver: it should show the desktop backgrounds,
  changing every 30 minutes randomly, with a soft transition using fade-in/fade out over 5 seconds. The time and date
  should be smaller, in the upper left, perhaps 20% of the screen size, with some motion to avoid burnin. The clock
  should be readable regardless of the background, so perhaps use white font with a dark border."
  - *Chosen beside the first:* Settings › Display › *The screensaver shows* **Clock** | **Pictures**, under the
    *Screensaver* switch (D-298) while it is on; kept per screen in its browser (`gametable.screensaverStyle`) like
    the switch, also in a watcher's window. **Clock**, the dark screensaver of D-298, stays the default: Klaus wants to
    try the other. When it comes, how it ends, the start's `--screensaver N` (D-319), the join QR code and a phone
    waking the board (D-420), the phones resting with the board (D-328): all as before, for both.
  - *The pictures:* the eleven desktop backgrounds of `docs/install/wallpapers/` (D-390). The board's window fades into
    a picture over five seconds (it waits for the picture to be decoded, so the board turns into it, not into black);
    every half hour another one, at random, fades in over the last in five seconds, and the last goes once covered:
    never black between. The next is never the one showing nor one of the last half shown. The board's own look, not a
    game's rules: the browser's randomness. The pictures stand still (no slow zoom), so the screen does no work
    between the changes, as D-298 asked ("It should not increase power draw").
  - *The clock:* the time and the date (with the zone, D-420) and under them the join QR code, in the upper left of
    the player the board faces (another corner when it faces north, east or west), the time about a fifth of the
    screen wide. White, with a dark outline (text stroke painted under the letters) and a dark shadow, so it reads on
    the light castle sky as on the black-and-white club. Against burn-in it wanders slowly in a small box there (a few
    percent of the screen, half a pixel a second, turning back at the box's edges); with *reduce motion* set on the
    computer it doesn't drift but jumps to another place in that box as the minute turns.
  - *The pictures come with the table host:* a table runs offline, so they can't come from the website. The table
    host serves WebP copies at `/board/wallpapers/` (`apps/table-host/public/board/wallpapers/`, made from the JPEGs by
    `scripts/wallpapers-webp.sh`, ffmpeg's libwebp at quality 80): 1.5 MB for all eleven at 1920×1080, against 3.9 MB
    for the JPEGs, in every package, image and USB stick, since they all carry `apps/table-host`. Serving
    `docs/install/wallpapers/` itself would have meant adding that folder (and its README) to every package and the
    Docker image, at two and a half times the size. The JPEGs and the README stay the one source: a new picture is a
    file and a row there (D-390), then the script and its name in `WALLPAPERS` (`board/saver.js`);
    `tests/screensaver-pictures.test.ts` fails until the three agree.
  *Implementation (Claude):* `apps/table-host/public/board/{saver.js,board.js,board.css}` (`showPictureSaver()`,
  `nextWallpaper()`, `screenPoint()`, `driftStep()`). Checks: `tests/screensaver-pictures.test.ts`,
  `scripts/e2e/screensaver_pictures.py` (the choice and its default, the picture and the board not painted under it,
  the clock's place, size and outline, its drift, the next picture fading in over the first after half an hour, a tap
  ending it, no drift with reduced motion), `scripts/e2e/screensaver.py`.
- **D-436 · 2026-12-20 · Klaus** — **A game's settings can be put in groups, each with a heading and a line between
  them.** Klaus, for Mahjong: "On the settings, we should separate the Solo from the multi-player game … have a line
  separating the solo, multiplayer, and general". Generic: a manifest setting may carry `group: { id, title, note? }`,
  which starts a group; the group runs to the next one, in the manifest's order (settings keep that order), and a later
  setting may name it again by its `id` or the same object. Settings before the first group stay at the top without a
  heading. The manifest is refused when a group starts twice, its settings don't stay together, a setting names a group
  that isn't running there, or two groups share a title. Parsing gives every setting of a group the whole group, so
  boards and phones draw a heading where the group changes: the window that chooses the game (the look of its *New AI
  players* group, D-392, which follows the game's groups; a heading goes while none of its settings applies, D-245),
  the board's settings (*<Game> · game settings*: the title, the note while the settings can change, a line above every
  group but the first) and the phone's Rules sheet (*At this table*, D-099: a short heading row; `settingsShown` gets
  the group's `title`). Remote boards draw the same. AI options take no groups. A table with an older platform ignores
  the field (the schema drops unknown keys), so a game can use it before every table has it; games without groups look
  as before. The website's game pages list no settings by group (their score card names only the remembered ones).
  Changes: `packages/protocol` (`group`, `checkGroups`, `resolveSettingGroups`, `settingsShown.group`),
  `apps/table-host/src/table.ts`, `public/board/board.js` (`formDialog`, `openSettings`), `board.css`,
  `public/board/setting-groups.js` (`groupHeads`), `public/deck/deck.js` (`openRules`), `deck.css`; the developer
  guide (section 9, *Groups of settings*) and the glossary. Checks: `tests/setting-groups.test.ts` (validation,
  resolving, where headings go, the phone's list), `scripts/e2e/setting_groups.py` with the test games Lantern and
  Plain Lantern (`tests/fixtures/setting-groups`: the headings in the window, the settings and the phone's sheet; a
  game without groups unchanged); `scripts/e2e/play.py rules` counts the sheet's settings without heading rows.
  Two display fixes with it, Klaus's for the release: the window that chooses the game drew a setting with `when` that
  didn't apply when it opened as a text box (a choice or switch stayed one once it applied, a switch reading "true");
  it now keeps its kind, disabled, hidden and at its default, and goes back to its default when it stops applying.
  And *At this table* showed a choice's stored value ("hk", "5", "0"): `settingsShown` adds `text`, the value's
  `labels` entry ("Hong Kong", "5 seconds", "No limit"), which the phone shows in the text's own font; switches stay
  On/Off and numbers as they are. The board's settings already showed labels. Checks: the same unit test and browser
  check (the kinds of fields that don't apply yet; the sheet's values).
- **D-437 · 2026-12-20 · Klaus** — **A test game's lobby tile says *Test game*.** Klaus: "In the lobby, when we include
  "test" games such as "quartet", we want to show a text like "Developer Example" but reading "Test Game", or
  "Prerelease" or whatever is the right characteristic." The manifest's word is `test` (a game for checking the
  platform or a game before its release, listed only on tables that show test games, `SHOW_TEST_GAMES=1`), so the mark
  is *Test game*, in the small faint eyebrow of *Developer example* (D-425); it takes the place of any other mark. The
  games list carries `test: true` for such a game. Changes: `table.ts` (the games list), `packages/protocol` (the
  type), `public/board/board.js` (`placeMark`), `board.css`, the developer guide. Checks: `tests/lobby.test.ts` (the
  three built-in test games, and only they, carry the flag), `scripts/e2e/lobby_swipe.py` (the last page: the test games marked *Test game*, no other tile).
- **D-438 · 2026-12-20 · Klaus** — **Nothing on the board selects as text.** Klaus: "cards on the board should not allow
  text selection." The board is a touch screen: a long press or a drag on a card, a name or a game's own drawing
  should never start a text selection or its loupe. `board.css` turns selection off for the whole board page (local
  and remote boards, every game's layer) and keeps it for fields that take typing. Checks:
  `scripts/e2e/lobby_swipe.py` (a drag across the lobby's tiles leaves no selection; `user-select` is `none` on a tile).
- **D-439 · 2026-12-20 · Klaus** — **The sling tells the game where a card left the phone; Card Sling lands it left or
  right, and a card can be dragged back from the pile.** Klaus: "There is a test game 'Card Sling'. The test should
  include placement of a card on the board depending on the angle that it is pushed. With Angle I mean if the card is
  more on the left or the right when leaving the phone, it should then land more to the left or right on the board.
  You could also add 'drag back' from the board into the players box, and then the card replaces one on the phone,
  perhaps also with animation?"
  - *The platform:* `slingDeck`'s `onSling(id, { direction, x, aim })` gets, besides `direction`, `x`: where the
    thing's middle left the top edge (−1 the left corner … 1 the right), and `aim`: the same with the flick's sideways
    speed added (×0.6, as `direction` reads it), both clamped and rounded to hundredths; let go above the release line
    (D-193), `aim` is `x`. A game sends what it needs in its own intent, so the rules check it like any payload and
    replay stays exact. Nothing changes for games that ignore it; the gestures to the boards are as before.
  - *Card Sling, landing:* `play` takes `{ id, aim? }`: absent is the middle, a number is clamped to −1…1 and rounded,
    anything else is refused (state unchanged). The pile card keeps its `aim`; the board puts it `aim` × 300 px from
    the pile's middle along the player's edge (their seat's turn), plus the small thrown offset as before, so left is
    the player's own left at any edge, and the flight goes there. AI players aim at random (`ctx.randomInt` in `ai()`).
  - *Card Sling, drag back:* on the board, a person the board may act for (`info.controlSeats`: everyone at the table
    on the table's board, a remote player on theirs) drags any card shown on the pile onto their own seat plate (its
    middle within 200 px of the plate's; a dashed ring shows the plate that will catch it); let go elsewhere and it
    slides back. A board intent `take { id }`: the card goes back to the hand **in place of a card picked at random**
    (`ctx.randomInt`), which goes to the pile where the taken card lay (same aim and offset, a fresh angle). *Why a
    swap:* Klaus said the card "replaces one on the phone"; the hand keeps its size (no 12-card limit to run into, no
    refusal while full), and a random card, not the oldest, keeps it from always being the leftmost. Not a play:
    `played` stays. On the board the taken card flies from where it was let go into the plate and slips off the edge
    (`sling.toSeat` with its face), and the replaced card flies from the seat to the pile (`sling.fly`); the root has
    `cs-taking` meanwhile, and `whenIdle` waits for both. On the phone the replaced card leaves through the top
    (`csd-leaving`) and the taken one comes in there, in its place (`sling.receive`, `csd-arrive`).
  *Implementation (Claude):* `apps/table-host/public/shared/sling.js`, `games/card-sling/` (rules, board, phone,
  how to play), the developer guide. Checks: `tests/card-sling.test.ts` (the aim's reading, clamping and refusal; the
  swap; refusals leave the state; replay), `scripts/e2e/card_sling.py` (a push from the left lands left of one from
  the right, x compared; a drag back: the ring, the flight into the plate, the card coming in on the phone).
- **D-441 · 2026-12-20 · Klaus** — **The screensaver shows the desktop pictures by default.** Klaus: "the default
  screensaver should now be the clock + images". A board that keeps no choice of its own now shows *Pictures* (D-435):
  the desktop pictures with the small clock and QR code in the upper left. A board where someone picked *Clock* keeps
  it, since the choice is kept per screen. Changes: `public/board/saver.js` (`saverStyle`). Checks:
  `tests/screensaver-pictures.test.ts`, `scripts/e2e/screensaver_pictures.py` (Pictures at first, Clock kept after a
  reload), `scripts/e2e/screensaver.py`.
- **D-440 · 2026-12-20 · Klaus** — **Mahjong on the website, and its news: a draft for Klaus.** Klaus, through the
  coordinating session: "We are getting ready for Mahjong: … Prepare a game page and make screenshots of both the solo
  and the group game. Developer highlights: music, 'drag back' from the table, two games in one selected by player
  number. Prepare a news article for Tuesday". Mahjong (extra-games `games/mahjong`, E-163 to E-196; on every table
  since E-190, featured in the lobby since E-196) is added everywhere the other public games appear, the way Nebula
  Express was (D-427).
  - **Where:** the sixteenth game of `GAME_PAGES`, after Nebula Express with the other extra-games games: its page
    `/games/mahjong`, the game directory's card, the landing page's card (1–4 players, as the platform counts a game
    for one or four; the words say alone or four), both marquee lines, an awards tab (Biggest Hand, Iron Wall,
    Purist, Cheater; the game has twenty-six), the extra-games repository card, the build page's example repository,
    the games page's AI players sentence, the README, `llms.txt` ("nine games") and one question in the FAQ. The
    counts follow `GAME_PAGES` (D-393): "Sixteen games", nine from extra-games. The website has no sitemap; nothing
    else lists the pages.
  - **The words** come from the game's rules for players, manifest and the extra-games records; three Wikipedia links
    (Mahjong solitaire, Mahjong, Hong Kong mahjong scoring rules). The points for developers, Klaus's three first: two
    games in one chosen by the number of players (`seatLayouts: [1, 4]`); the music made live on the board with Web
    Audio, no audio files, never repeating; *drag back from the table*, read as pulling on the board (E-170): the lit
    end of the wall or a claimable discard dragged into your box sends `draw` or `claim` for your seat, the opposite way
    of a tile slung from the phone; then the fair claim window, and solitaire deals built backwards so they can always
    be cleared (at most five points, D-351).
  - **Screenshots** of the real game (2026.12.20.10) by `scripts/site_game_pages.py`'s new recipe, which also takes
    the landing pictures (`mahjong.webp`, `mahjong-phone.webp`): the Turtle on Jade felt, the solo phone, Peek, the
    Pyramid, the Dragon and Bridges in other tiles and backgrounds, *No way through* on the phone; with four, the deal,
    a pull from the wall, Claim on the phone, a claimed set, Awards and Results (twelve, the most a carousel takes).
    Taken again alone with `python3 scripts/site-screenshots.py ../extra-games pages mahjong`, then
    `node scripts/site-games.ts --extra ../extra-games mahjong`.
  - **News:** an entry dated 2026-12-22, "Mahjong: two games with one set of tiles", with a picture of both games side
    by side (`/site/news/mahjong.webp`). Like every change to the news, it waits for Klaus's OK before it is merged.
  - **Videos** (Klaus, after publishing them: "include the links with the game page on the web site"): the page shows
    *Mahjong solitaire on the Game Table* (https://youtu.be/IyGeMJ0ZEXk) and *Mahjong for four on the Game Table*
    (https://youtu.be/vhQdmEQTrg8) in two video boxes (D-428), and the news entry links to both. A video's title is
    the page's name and "on the Game Table", or, for a game with two kinds of play, the page's name, the kind shown and
    "on the Game Table" (`tests/site-games.test.ts`).

- **D-442 · 2026-12-20 · Klaus** — **The USB stick starts on a dark screen that says what it is doing.** Klaus: "when
  booting from the stick I see a white screen for a long time. I think this is when it downloads game updates. Can we
  show a message like 'stay tuned' or some updates like 'downloading xxx'?"
  - *The white screen* was Chromium's own window before its first page drew. Since D-416 the session opens the kiosk
    browser at once, while the starter downloads the three public repositories and writes them to the stick's memory
    partition; on a slow stick Chromium loads from the same stick, so its window stood white (Chromium's colour for a
    page that hasn't drawn) for as long as that took. Klaus's measurement in D-416 already had "Chromium's white
    window" for 15 s; in QEMU's fast disk it is too short to see. A second way to white: the starting page was served by
    the computer page, and when that wasn't answering yet (it waits for nothing longer than 5 s) Chromium showed its
    white error page. The updates themselves are unchanged: what is downloaded, and when, stays as it was.
  - *Dark from the first frame:* the session paints X's background in the board's felt (`xsetroot -solid '#0a1d19'`)
    before anything else, Chromium starts with `--force-dark-mode` (its window is dark grey until a page draws;
    measured with Chrome under Xvfb: white without it, dark with it; the board and every game set their own colours,
    none asks for the system's), and the first page is `starting.html`, a file of the stick (`file://`) with its
    background in its first line, so it shows without waiting for any server.
  - *What it says:* *Game Table is starting…* and "Stay tuned: the board appears by itself", a brass spinner, the line
    of what happens now (*Connecting to the network…*, *Connected. Setting the clock…*, *Looking for new versions of
    the private games…*, *Downloading extra-games (1 of 3)…* with a bar, *Starting the table…*, *Almost there: opening
    the board…*), three steps (network, games, table) with ticks, and a note: *No internet: starting with the games on
    the stick.*, or that GitHub did not answer for a repository. It names only the stick's public repositories
    (`GAME_TABLE_PUBLIC_REPOS`); anything else is "private games". The seconds since the page opened, small, in a
    corner. Nothing from anywhere else (no fonts, no pictures).
  - *How:* the session writes its steps (`## network 20`, `## online`, `## offline`, `## starter`, `## attempt 2`) and
    the first 400 lines of the starter's output of each start into `$XDG_RUNTIME_DIR/game-table-iso-progress` (memory,
    not the stick); the starter prints `Downloading owner/repo (i of n) ...` before each download (every package's
    terminal shows it too). The computer page reads the file (`boot-progress.mjs` `bootStatus`) and answers
    `/boot-status.json` (allowed to any origin, since a `file://` page's origin is "null"), which the page fetches
    every 0.7 s and reads as data, never running it as code (CodeQL js/functionality-from-untrusted-source); the
    page asks the table's `/health` every 0.5 s and replaces itself with the board when it answers.
  - *The packages:* not changed. Their starter opens the kiosk browser only after the table answers, and the updates
    show in its terminal window, so there is no long wait in a white window there.
  *Implementation (Claude):* `scripts/iso/config/includes.chroot/usr/lib/game-table-iso/{session,starting.html,
  boot-progress.mjs,computer-page.mjs}`, `scripts/package/launch.ts` (`downloadingLine`), `scripts/iso/boot-test.py`
  (start B looks at the screen every few seconds: never white, the felt colour before the table answers, and the page
  asked for the progress), `docs/install/usb-stick.md`. Checks: `tests/usb-stick.test.ts`,
  `scripts/e2e/stick_starting.py` (the page at 1920 × 1080 through a sequence of progress files, then the board).
- **D-443 · 2026-12-20 · Klaus** — **A touch on a resting phone wakes the board too.** Klaus: "when the game goes into
  screensaver and sets the phone also into screensaver: different than before, when the phone leaves the screensaver
  because I touch it, the board should also come out of screensaver." This changes D-328, where a touch woke the phone
  only and the board stayed dark.
  - *How:* the touch that ends a phone's rest (D-328) is still only that (it presses nothing under it), and the phone
    tells the table so (`system/woke` on its connection). The table host sends its own boards the wake of D-420, as when
    a phone opens the join page: the board takes it as a touch, its screensaver ends, it says it rests no more
    (`POST /board/resting`), and with that every phone at the table wakes. The board's usual time without input (an
    hour, or the start's `--screensaver N`) starts again from the touch; at most one wake a second, as in D-420.
  - *Only a phone that rests with the board:* the table wakes its board only while the board rests, and only for a
    person's phone at the table (seated or not, on the table's network or through the service's QR code, D-405): not a
    remote player's phone (it doesn't rest, D-328), not an AI player, not the deck beside the board, and never anyone
    without a seat's connection (a watcher has a remote board, a visitor on the join page has no connection yet; the
    join page's own wake, D-420, is as before).
  - *Not a move:* nothing in the game or the lobby changes but the board's resting. A game played on the phones goes
    on as before (D-298: a move counts as input anyway).
  - *Remote boards are not woken:* a remote board is someone's own screen elsewhere; its screensaver is its own, and it
    never put the phones to rest (D-328). The wake goes to the table's own boards only, as D-420's.
  - The phone's line now reads "The board is resting. Touch this phone or the board to wake them." If the board doesn't
    hear (it went away), the phone rests again after a minute without a touch, as before.
  *Implementation (Claude):* `phoneInput()` in `apps/table-host/public/deck/deck.js`, `wakeBoards()` and the `woke`
  message in `apps/table-host/src/server.ts`, `phoneWakesBoard()` in `table.ts`; `docs/install/` (the `--screensaver`
  rows, the USB stick's screensaver). Checks: `tests/board-resting.test.ts`, `scripts/e2e/screensaver.py` (a touch on
  the resting phone wakes both, presses nothing, the phone doesn't rest again while the board is awake, the board's
  hour starts again from the touch, then both rest).
- **D-444 · 2026-12-20 · Klaus** — **The board page is dark from its first paint.** Following D-442 (Klaus: "when booting
  from the stick I see a white screen for a long time"): the stick's boot test still caught one frame 80 % white at
  the moment the starting page handed over to the board, before the board's style sheets had arrived. The board's
  page now has the felt colour and `color-scheme: dark` on its `<html>` tag and a `color-scheme` meta, so the browser
  paints it dark from the first frame, on the stick and on every table. Changes: `public/board/index.html`. Checks:
  `tests/board-first-paint.test.ts`; the stick's boot test (`scripts/iso/boot-test.py`, no white frame).
- **D-445 · 2026-12-21 · Klaus** — **The USB stick's first start: quick, said on the screen, and mended when it was cut
  short.** Klaus, after two sticks: one "crashed after login, and on the second start it stuck on a grey screen"; the
  other "ended on the login, and did not proceed. I restarted manually … It also lost the network config … Do we create
  any partition at first boot?" Klaus: "fix stick".
  *What happened (Claude):* the first start makes the memory partition (D-414). `mkfs.ext4` with its defaults discards
  the whole partition and writes a journal of up to 1 GB, minutes on a large or slow stick, while tty1 shows a
  `login:` prompt; then the computer restarts, which looks like a crash. A start switched off meanwhile left the
  partition entry without a file system (every later start refused: "already has a Linux partition") or a file system
  without `persistence.conf`, so the stick ran without memory from then on and a restart forgot the Wi-Fi, the game
  key and the games.
  *Implementation (Claude):*
  - `make-persistence`: `mkfs.ext4 -N 262144 -J size=64 -E nodiscard,lazy_itable_init=0` (about 130 MB written, no
    discard, no inode tables zeroed in the background at the next starts); `persistence.conf` written last, by a
    rename. A partition cut short is made again at the next start, only when it is the Linux entry the script adds
    (the last, at the 1 MiB-aligned start right after the image) and holds no file system, or an ext4 one labelled
    `persistence` without `persistence.conf`; anything else is refused as before. A labelled partition with
    `persistence.conf` that live-boot did not use is left alone (no restart loop). The unit's timeout is 30 minutes.
  - The screen: `getty@tty1` starts after the memory script, so the console shows its lines ("preparing the stick's
    memory: do not switch off or unplug; the computer restarts by itself when it is done") instead of `login:`.
  - The journal is kept (`/var/log/journal union` in `persistence.conf`, at most 64 MB, `journald.conf.d`), so the
    next failure can be read from the stick. Sticks made before keep their two lines.
  - The computer page warns under *Power* when the stick has no memory: a restart forgets the Wi-Fi, the key and the
    games.
  - Test: `boot-test.py`'s new start E wipes the memory partition's file system after A, B and D, as a first start cut
    short; the start makes it again, the table answers, and the memory is there. `docs/install/usb-stick.md`.
- **D-446 · 2026-12-21 · Klaus** — **Writing the USB stick: the Raspberry Pi Imager or the Terminal on a Mac, step by
  step on its own page.** Klaus: "The etcher seems not to work. Add a text to https://games.skylar.technology/#usb-stick
  about how to do it on mac. Say that the alternative to the Etcher is in fact the RaspberryPi imager or the terminal.
  Explain what needs to be done on a Github page that is linked from and to the web page. Show the link to the Github
  page in the "Write it to disk" section. Explain it in github for Mac, Windows and Linux."
  *Implementation (Claude):* `docs/install/write-usb-stick.md` (new): download and check, then writing on a Mac
  (Raspberry Pi Imager: *Use custom*, no OS customisation; or `dd` to `/dev/rdiskN`, with the forced unmount when
  Spotlight holds the stick), on Windows (Rufus in DD Image mode, or the Raspberry Pi Imager) and on Linux (`dd`, GNOME
  Disks, or the Raspberry Pi Imager); it links back to the website's `#usb-stick` and to the stick's guide. The website's
  step *Write it to the stick* says balenaEtcher doesn't work on a Mac, names the Raspberry Pi Imager and the Terminal,
  and links the page on GitHub. `docs/install/usb-stick.md`'s *Write the stick* now summarises and links the page.
  balenaEtcher is no longer recommended anywhere.
- **D-447 · 2026-12-21 · Klaus** — **The picture screensaver's clock moves by a whole QR code.** Klaus: "for the
  screensaver, where we move the clock and date: I would like to move to so that black and white pixels are actually
  consistently altering. do we move it enough? I think we should have a movement space of the width and height of the
  QR code."
  *Implementation (Claude):* it didn't: the clock's centre (with the date and the QR code under it) wandered in a box of
  6 % of the screen's width and 8 % of its height (D-435), about 115 × 86 px on a 1080p screen, smaller than the QR code
  (11 % of the height, 72–130 px, about 119 px there). The box is now exactly as wide and as high as the QR code as
  shown (`driftBox`, `saverQrSize` in `saver.js`; the image's own width, or the CSS size when no code shows). The speed
  stays (half a pixel a second across, a third down), so it crosses the box in about four minutes. Test:
  `tests/screensaver-pictures.test.ts`; `scripts/e2e/screensaver_pictures.py` still finds the clock in the upper left.
- **D-448 · 2026-12-22 · Klaus** — **A game repository may hold 1,000 game files, up from 500.** Klaus, on whether
  extra-games can take many more games: "where does the 500 file limit come from?", and to raising it: "ok, with the
  next release".
  *Implementation (Claude):* 500 was a round number from D-097, with no calculation behind it. extra-games has 399 files
  and 12.8 MB of games. `BUNDLE_LIMITS.files` is 1000; the size limits stay (5 MB a file, 20 MB a bundle), and they are
  what bounds the memory. The service checks the limit when it packs and the table when it unpacks (`bundle.ts`), so a
  table on an older version refuses a bundle of more than 500 files: every table is updated before a repository grows
  past 500. Test: `tests/bundle-limits.test.ts`.
- **D-449 · 2026-12-22 · Klaus** — **Settings: no input from the empty space under a field, and only settings that apply on
  the phone.** Klaus, on the window before a game: "when I tap underneath the "rounds" … it also shows me the input panel …
  I think it's too much of space for that"; and on the phone's list: "we want to avoid the linewrap in the left column".
  *Implementation (Claude):* the field's label filled its whole row, so the space beside a neighbour with a longer hint
  belonged to it; a label is now as high as its own name, field and hint (`board.css`). The phone's *At this table* list
  showed settings whose `when` (D-245) doesn't hold, such as a latitude nobody chose; the table now sends only those that
  apply (`settingApplies` in `games.ts`), as the board's settings window does. The shorter label texts are the game's own.
  Tests: `tests/setting-groups.test.ts`, `scripts/e2e/setting_groups.py`.
- **D-450 · 2026-12-22 · Klaus** — **Two desktop pictures for Lights On.** Klaus: "We can prepare a screensaver desktop image
  by Higgsfield. remember to make sure that there is room for the clock or the icons", and of four: "Use pictures 3 and 4".
  *Implementation (Claude):* `game-table-lights-on.jpg` (the line worker) and `game-table-lights-on-stargazer.jpg` (the
  stargazer and the cat) in `docs/install/wallpapers/`, with WebP copies and names for the board's screensaver (D-435). The
  left 430 px and the upper left stay dark for icons, the clock and the QR code. Released with the game's public
  launch.
- **D-451 · 2026-12-22 · Klaus** — **Lights On on the website, ahead of the game's launch.** Klaus: "we
  can start preparing the games page for Lights on. Do a draft with current screenshots."
  *Implementation (Claude):* Lights On (extra-games `games/lights-on`, E-209 on) is added everywhere the other public
  games appear, the way Mahjong was (D-440): the seventeenth game of `GAME_PAGES`, after Mahjong, with its page
  `/games/lights-on`, the landing page's card, both marquee lines, an awards tab (Lamplighter, Blackout, Good Neighbour,
  Stargazer), the extra-games repository card, the build page's example repository, the games page's AI players
  sentence, the README, `llms.txt` ("ten games") and one question in the FAQ. "Seventeen games", ten from extra-games.
  - **Public before the game.** The game is still a hidden test game (`"test": true`), and nothing on the website looks at that
    flag: a page is live as soon as its entry is in `GAME_PAGES` and released. It was to wait for the launch; then Klaus:
    "You can publish the game mini-site already and show that as a QR code in the videos."
  - **The words** describe the game to people who see it for the first time. Credits: the pictures and sounds (made with
    Higgsfield) and the star data (d3-celestial, BSD 3-Clause), linked under *More about*. No other game is named. No
    video yet; its place is marked in `site-games.ts`.
  - **Screenshots** by `scripts/site_game_pages.py`'s new recipe, which also takes the landing pictures: six players over
    two rounds, Klaus and Emma by phone. What a deal brings can't be chosen, so each picture is taken when its moment
    comes while the table waits for one of them, and at most three games are played. The stars are Greenwich's, on
    22 December 2026 at 22:00 UTC (a fixed clock on the board), so no real table's place shows. The table of the
    recipes shows test games (`SHOW_TEST_GAMES`); only public games are linked there. Taken again with
    `python3 scripts/site-screenshots.py ../extra-games pages lights-on`, then
    `node scripts/site-games.ts --extra ../extra-games lights-on`.
- **D-452 · 2026-12-22 · Klaus** — **Two videos on the Lights On page.** Klaus: "once you get the URLs insert these to the game
  mini site". *Lights On: crew or stargazer? A game for the Game Table*
  (https://youtu.be/xE0yD8Jhhy4) and *Lights On: how it works, on the Game Table*
  (https://youtu.be/ZB4vYdwE3lo), in two video boxes (D-428); each video's description links to the other.
- **D-453 · 2026-12-22 · Klaus** — **A new version of Lights On's first video.** Klaus wants YouTube's card for the other video at
  the end, in the upper right, so the closing card keeps that area free (x 1256–1878, y 140–490 of 1920 × 1080). YouTube can't
  replace a video's file: the page now links to https://youtu.be/6BEIutSw_3U, and the first upload (D-452) goes away. Closing
  cards of later videos leave the same area free.
- **D-454 · 2026-12-22 · Klaus** — **News entries appear by themselves on their date at 9:00 AM US Central, with a preview.** Klaus, on the
  articles for 24 and 25 December: "ok, lets schedule both", then "I prefer 9AM Central time release, instead of midnight. Also,
  ideally I would be able to do a preview, with a secret URL perhaps."
  *Implementation (Claude):* an entry whose time is still to come is on neither the page nor the feed; it appears without a release
  (`publishedNews`, `newsDay`; the server makes the news pages anew when the news day changes). `draft: true` still holds an entry back
  altogether. The preview, `/news/preview/<secret>`, shows the scheduled entries and the drafts as they will look, each with its time.
  The secret is made from the service's cookie secret (HMAC), so it is in no repository, stays the same, and changes only with that secret;
  signed-in admins get to it by *News preview* in the console's top bar. It is never cached or indexed. An entry's text itself
  is in the public repository from the day it is merged.
- **D-455 · 2026-12-23 · Klaus** — **Questions and answers for Lights On.** Klaus: "We can start a FAQ for the lights on with this clarification: these
  places do not pipe through power. Another question: how to discard a "new fuse" tile." `/games/lights-on/faq`, like Nebula Express's (D-430),
  with these two and a third he asked before: why there are no new cards near the end of a round.
  Then a fourth from him: with eight players a small phone doesn't show them all, and the list scrolls. The phone has the short way he missed: tap the
  card, then *Throw away* (extra-games E-228 puts it into the rules, too).
- **D-456 · 2026-12-23 · Klaus** — **The Lights On articles with the Hard level.** Klaus asked for smarter AI players (extra-games E-229), which became a third level.
  Friday's article and the picture on the game's page show the new study of 240,000 rounds with three levels, instead of the one with two; the
  announcement for 24 December says three levels.
- **D-457 · 2026-12-23 · Klaus** — **The Lobby window during a game: players' colours, and the way it faces on top.** Klaus, with a photo of it: "This lobby view doesn't have the player colors on it … Also, the view about the north, east, west might be on top."
  Each player has a dot in their colour before the name, as in the settings window, and *View* comes before *Players*: whoever can't read the window turns it first.
- **D-458 · 2026-12-23 · Klaus** — **Minor Games: a second public repository of games.** Klaus: Last Card, Liar's Dice and Mexican Train go "into a new repository that is called Minor Games"; "they are not that great and may not be played very often".
  [`klaushofrichter/minor-games`](https://github.com/klaushofrichter/minor-games) joins the lists: the service's own (`deploy/game-repos.json`), what the installers and the USB stick download without a sign-in, the local Docker setup and the website. The games leave extra-games only
  after tables and installers have this: until then both repositories have them in the same versions, and a table takes one. An installed table on an older version loses the three games when they leave, until it is updated.
- **D-459 · 2026-12-23 · Klaus** — **A game may add to the developer settings.** Klaus, about lines that show how a race track's spaces are connected: "it's more a debug thing or visualization of how it is done internally. I expect that in the developer setting". A `toggle` or `button` item of a game's `settings()` with `developer: true` is shown in
  Advanced › Developer settings while the game runs, under the game's name, and no longer behind the gear; not on remote boards. Older tables ignore the mark and show it behind the gear.
- **D-460 · 2026-12-23 · Klaus** — **Three desktop pictures of Orbit Burn, before the game itself is out.** Klaus: "we pick 1, 2, 4 as release … you can publish now". The Broken Moon, the Iron Ring and the asteroid belt join the desktop images
  and the screensaver. The game stays a hidden test game without a page of its own; three more pictures wait in extra-games, `art/orbit-burn/desktop/`.
- **D-461 · 2026-12-24 · Klaus** — **The phones say who won once the board has shown it.** Klaus, about a race: "I get the winning announcement … before the win is announced on the board itself … delay the winning announcement on the phone until it's shown on the board". When a game ends by itself, its phones show "The end: watch the last moves on the board"
  until the table's own board has shown everything (`whenIdle`, D-134); then the result, as before. Neither the last view of the game nor the summary goes to a phone earlier. A board that does not answer is waited for three times as long as for a move (a minute), since it may have a whole round to replay. A game ended from the lobby, or a table without a
  board or without pacing: at once, as before. Remote boards show the end at their own pace.
- **D-462 · 2026-12-24 · Klaus** — **Orbit Burn on the website.** Klaus: "Make Orbit Burn public" and "We also want to create a game page for the website"; the videos' QR code leads to it.
  *Implementation (Claude):* Orbit Burn (extra-games `games/orbit-burn`, E-230 on; on every table since E-266) is added everywhere the other public games appear, the way Lights On was (D-451): the eighteenth game of `GAME_PAGES`, after Lights On, with its page
  `/games/orbit-burn`, the landing page's card, both marquee lines, an awards tab (Ace Pilot, Comeback, Stuck in Traffic, Last Drop), the extra-games repository card, the build page's example repository, the games page's AI players sentence, the README, `llms.txt` and one question in the FAQ.
  - **Screenshots** by a new recipe in `scripts/site_game_pages.py`: Klaus and Emma by phone with two AI pilots over three races, then eight ships on the largest track. Again with `python3 scripts/site-screenshots.py ../extra-games pages orbit-burn`, then `node scripts/site-games.ts --extra ../extra-games orbit-burn`.
  - **Two videos** in two boxes (D-428): *Orbit Burn: a space race with no manners* (https://youtu.be/NcUQeGGW5jk) and *Orbit Burn: how it flies* (https://youtu.be/DNGN2SpsXXc). They become public once the page is live.
  - **An article** announces the game on Monday, 28 December at 9:00 AM Central (D-454); Klaus: "We should schedule it for Monday."
  - The landing page grows by about 1.6 KB; its size bounds go from 116 000 to 119 000 bytes (31 900 to 32 700 compressed).
- **D-463 · 2026-12-24 · Claude** — The Lights On page and its questions and answers say how a card is thrown away by dragging it below the hand (extra-games E-267, Klaus's wish); its rules are those of Lights On 2026.12.24.1.
- **D-464 · 2026-12-24 · Klaus** — **The questions and answers say that Orbit Burn's ships differ only in their looks.** Klaus: "it's just for optics". On the FAQ page, and in the rules on the game's page (extra-games E-269).
- **D-465 · 2026-12-24 · Klaus** — **Orbit Burn's page shows every card.** Klaus: "on the website … we should have pictures of all the cards that we play and explain them with the card picture … And also explain the options that you have for play without cards or with one card that is used or with replenish". Both are in the game's rules (extra-games E-271), which the page shows; the phones have them too.
- **D-466 · 2026-12-24 · Klaus** — **Two articles about simulated games, for 29 and 30 December.** Klaus: "Let's prepare the statistics analysis for Orbit burn for Tuesday", and for Wednesday "how do we use the statistics", with Orbit Burn and Nebula Express as examples where a rule was changed after simulations. The study's picture is on Orbit Burn's page (D-413), the numbers are in extra-games (E-273, `docs/orbit-burn-ai.md`).
  A small change of a rule needs no new study (Klaus).
- **D-467 · 2026-12-24 · Klaus** — **No white flash when the USB stick starts.** The stick's boot test caught a white screen twice in a row on 24 December (issue #738); Klaus: "Fix the issue". Chromium's window can be white for a moment before its first page is drawn, also with `--force-dark-mode` (D-442): some 40 ms here, in some starts only, longer on a slow stick; the test looks every two seconds and had missed it.
  Now the session puts a felt-coloured window over the whole screen before it opens the browser (`cover.mjs`, plain X11 from Node, no further package). It comes to the top again when another window opens, and goes when the starting page says that it is drawn (two frames after the first), or after 45 s. The browser runs with `--disable-backgrounding-occluded-windows`, as it draws nothing under a full cover otherwise.
  The boot test stays as strict as it was.
- **D-468 · 2026-12-25 · Klaus** — **Hold'em on a night train.** Klaus: "let's see if we can spice up existing games … great graphic, custom look, board drag/drop, content sling to and from the board, phone drag/drop, sounds". Of three settings (night train, riverboat, back room of a jazz club) he took the train. It is the same Hold'em, for two to eight, played for points.
  - *Large cards before decoration* (Klaus: "We can have less decoration and theme in favor of larger cards"): the table fills the board, the shared cards are 160 px wide (104 before), a player's 106 (62). The train is what is left around the name plates: windows with four landscapes from dusk to sunrise. A setting closes the blinds.
  - *Four card faces* (Klaus): Classic, Modern (large signs, four colours), Travel posters, Night sky. The table's choice is a pref of the board, and the phones show the same.
  - *Hands on* (Klaus: "Drag/drop interactions are appreciated to involve human players more"): on the phone the cards lie face down, a held finger lifts their edge, a tap turns them over; cards pushed up fold, chips pushed up call or raise, two knocks check. On the board the player to act drags chips or cards, knocks, or lays out chips one by one; the winner drags the pot home. Everything has a button too.
  - *Who won, and why:* the result names the hand and what it beat ("beats Mia's pair of kings", or the card beside an equal pair), once for each long side of the table; the winning five are lit. The phones say the same.
  - *Help on the phone* (Klaus): the cards sorted by value or suit, what one has, what it may become with its chance, which cards help. Computed on the phone from the player's own cards and the shared ones only (`assets/odds.js`); a table setting turns it off for everybody. A window lists the players by rank; places are on the plates.
  - *Betting as usual* (Klaus: "we want to follow popular rules"): fixed bets of one and two units with a bet and three raises a round; free bets from one big blind, a raise at least as large as the last, a smaller all-in opens nothing; blinds 1 to 2, rising 1, 2, 3, 4, 6, 8 times as in tournaments; the phone's steps are one big blind.
  - *After Klaus's first test:* no time limit unless one is set (0, "wait"), and it can be changed during the game, as can the time a result stays (0: until **Next hand**); *Closer look* holds the result and lists all shown hands; the train's loudness in five steps; the characters stand still unless somebody taps one or a setting lets them move ("a bit of distraction"); card backs are one quiet colour that goes with the card design, the train picture is a choice; the players' "calls"/"raises" lie on their cards, clear of the pot and the message.
  - *After his second test:* AI players are chosen by how they play (Selective, Aggressive, Calculating, Conservative, Bluffer, Adaptive, Easygoing, Unpredictable), not by a character's name: "the user doesn't know what a tenor is". The bets that count stand on a sign for both sides at the start and at every station, and the corners say when they go up ("Bet 10 · 20 in 3 hands"). On the board one's chips go to the right of the cards to call and to the middle to raise (his idea); the places light up and say what they do. With free bets the middle offers four sizes; laying chips out one by one stays for any other. Whose turn it is and the pot are in the middle, for both long sides. Next hand and Lobby look like the train.
  - *After his third test* (Klaus): the next hand and the sign with the bets wait for a tap by default (0), the sign with a choice of times, for the board or any phone; the rules hold the game meanwhile, and AI players alone go on. Everybody's cards are shown after a round, folded ones marked ("maybe interesting"; a setting). Folded cards lie in a pile beside the shared ones, which moved to the right for it. The row of cards runs from low to high, the best hand first; the closer look shows all seven. Every person begins with a portrait. The phones have the table's cards ("it breaks a little bit the continuity"). One line of words between the cards and the brass line, none on it; wider corner signs with the next station; chips closer to their player; the places for one's chips are the whole middle and a wide round at the bet, a soft glow instead of boxes, and a railway sign says what letting go does; characters change their pose softly.
  - *After his fourth test* (Klaus): the sign and the result go on when **every person** has said so on their phone, or at once with a tap on the table's board; a remote player's own board speaks for them alone, AI players do not count, and the table's board goes on without somebody whose phone is away. The end of a hand is the same on both long sides, buttons included. While chips or cards are in the finger a soft light lies on the felt, under everything and without an edge, and small plates say what each place does; a sign says what letting go does. The spot beside one's cards also checks, and a plate tells of the two knocks. Cards may be folded onto the folded ones; they grow on the way, land where they will lie, and never move again ("once they're … on the stack of folded cards, they should just stay there").
  - *From every side* (Klaus): the table's board faces north or south; a remote player at a short side sees it turned by a quarter, with the shared cards in a column and the words below. `scripts/e2e/holdem_turned.py` checks all four.
  - *New options:* free bets (no limit; fixed stays the default) and bets that go up at the stations (on by default, about every four hands: 1, 2, 3, 4, 6, 8 times).
  - *AI players:* eight characters instead of two styles, no levels (Klaus: "they should always play as strong as possible"); the character is a small nudge, one of them (the Detective) adapts to what players do. Chosen or by chance, set as they sit down (a quiet intent, `sit`) and kept for the game. **Their little gestures come by chance and never hint at their cards** (Klaus). Every character is a man and a woman, so the picture suits the name (Klaus); with sixteen more portraits there are 32 pictures, each used once in a game, and people choose theirs from all of them (`people.ts`). An AI player gives its picture up to a person who asks for it and takes another that suits it (Klaus); one that a person has is taken. How they think and how strong they are: [`holdem-ai.md`](holdem-ai.md).
  *Pictures and sounds* are AI generated, made with Higgsfield.
  - *Fifth round of comments* (Klaus, with two phones and eight players). **Clockwise:** play, blinds and the dealer button go from neighbor to neighbor; seat numbers do not go around the table with six and eight seats, so the turns jumped across it. **Steps in their order:** bets lie a moment, glide to the pot together, and only then its number grows; no picture of the end is drawn before its steps; a dealt card stays where it lands. **The end:** the words about who won stand in their place from the first moment, the pot lies where the folded cards were and is named in the corners. **Phones:** only a tap turns the cards over ("touching shows nothing"), with a flip; the sign lists the whole journey; who is missing is named; the pot and the order of the cards stand between the shared cards and the help. **Order:** high to low everywhere, as hands are written (changes "low to high" of the third round). The frame around a picture is the player's color with a darker shade of it, no gold ("slightly confusing"), and pulses with the chips. Whether the players should know the AI players' styles is open: later.
  - *Sixth round of comments* (Klaus, two phones and eight players). **Heaps of chips:** "the amount itself should also be represented here. So don't optimize"; what somebody owns lies there as a loose heap, about 26 chips for an even share and up to 72, clear of the wooden frame at every seat (`scripts/e2e/holdem_turned.py` checks it for everybody in turn); bets stay neat piles. Winnings go onto the heap, not to the phone. **Phones:** one's two cards have one place and one size whatever happens around them; new cards always lie face down; pushed up they come together, and the buttons play the same movement as the finger. **Out:** at the end of the hand, not at the next deal; nobody waits for them. **All in:** the missing cards first, the hands "at the very, very end". Folded hands stay secret by default (changes the second round). **The end:** the last hand is cleared away, the train stands at the station, the winner is announced to both sides, with *Replay*; everybody's curves are on the phones only. **Awards & Results** wears the train's looks, with the holders' pictures, and has five more awards (Klaus: "I prefer 12").
- **D-469 · 2026-12-25 · Klaus** — **A library of playing cards.** Klaus: "we have several games that have card faces. Does it make sense to build a library of those?", then "Let's build a library. Make sure that … all cards are present. And it's parameterized … a game with 32 cards or 52 … add their own special card, maybe a joker … And also, not every game should have every card face. The game should enable or specifically pick them".
  - `/shared/cards.js` and `cards.css` with `cardSet({ deck, without, designs, ratio, extras, replace, backs, read })`. **Every design has all 52 cards**; the deck is 52, 36, 32, 24 or 20 cards or chosen ranks, and the SDK's `newDeck` makes the same ones for the rules. **A game must pick its designs**: there is no default, and an id it did not pick becomes its standard. Its own cards take the design's frame. It may leave out ranks or cards, and give a usual card another look (Klaus: "a game can exchange specific cards or add a card, such as a Joker … or remove the 2s and the 3s").
  - *Ten designs* (Klaus: "use the opportunity now and create all cards, 52 each set, and also add a joker"): Hold'em's Classic, Modern, Travel posters and Night sky (D-468); Skat's English and Berlin pattern, completed with 2 to 6; FreeCell's Mosaic, Botanical, Linea and Speakeasy (D-310). FreeCell's Classic and Plain are left out, as Modern and English do the same. Each has a joker in its own style, a second one in black and grey. [`docs/cards/`](cards/README.md) shows every card, a page for each design (Klaus: "a GitHub page that shows all cards … perhaps multiple pages").
  - It has Skat's two backs (blue lattice, Skylar Technology) beside the plain one (Klaus: "The backside of the cards could be also part of the library"). Backs are picked like designs; a game adds its own.
  - **One game at a time** (Klaus: "don't change all at once"): Hold'em, not released yet, is the first. FreeCell and Skat keep their own cards and pictures until they move to the library.
  - It lives in the platform and not in a game, because games of other repositories need it, too; so a correction reaches all games at once, and `scripts/e2e/cards.py` draws every card of every design in two shapes and compares them.
  - *Picture backs* have an ivory rim and a gold line, round at the corners: "it looks like it's an open corner … it should be all across the card, and it should be rounded" (Klaus).
  - *Three shapes, nothing distorted* (Klaus: "make sure that the images, also the backs, are not distorted, I would be OK to provide only limited number of aspect ratios"): 1.4, 1.5 and 1.56 times as high as wide (poker, Skat, bridge); anything else is refused. Pictures are cut at the edges to fit. The check compares each picture as drawn with its file; it found Classic's figures 14 % too narrow and the backs up to 9 % too wide.
  - *No drag* (Klaus: "be sure that it's not a performance drag"): it runs only in the browsers, and only in games that load it. Measured with Chromium at a sixth of its speed, all 32 cards at once: drawn anew in 9 to 20 ms by design (cards that are single pictures: 6; the first four designs), and 59 to 61 frames a second while all of them fly. A design loads at most 340 KB of pictures, once.
  - A news article about it comes once a second game uses it (Klaus; D-471).
- **D-470 · 2026-12-25 · Claude, for Hold'em** — **Three small things for all games.** `sling.push(id)`: a button moves its thing off the phone as a finger does. `result(summary, ctx)` in a game's `deck.js`: something of its own above the phone's result table. And a phone's page starts anew when a game comes in another version than the one it has shown: old and new files mixed (Klaus's phone had the new Hold'em with the old styles). Not on remote players' pages, which live in the invite page.
- **D-471 · 2026-12-25 · Klaus** — **The website shows the new Hold'em, and only that.** Klaus: "lets do the game page to replace the existing page with new content. We don't need to refer to the current game there, this is all about the new experience." New words, new pictures (also on the landing page), and the introduction video once it is on YouTube. The page goes live with the release of the game.
  - *North and south at once* is a point for developers (Klaus: "we always show text to south and north, reducing the need for 'Rotate' on the game table. There is still orientation to east and west, and north/south, but the latter has little effect").
  - *The card library* is another one, "even when it's not used elsewhere yet". Its news article waits for a second game that uses it (Klaus).
  - Most pictures come from a game with chosen cards, so that they show what the page tells; `site_game_pages.py` keeps them (`keep`) and takes the lobby and the settings window.
  - Seen while filming, and mended: the best hand of all is called "royal flush" at the end, too, and not "straight flush"; turning one's cards over no longer says that one may check; the pot keeps its distance from *Sort* on the phone.
- **D-472 · 2026-12-26 · Klaus** — **FreeCell plays with the card library.** Klaus: "You can start to use the card face library for freecell. We can use all of the cards faces, to be selectable in the phone." It is the second game with the library (D-469).
  - All ten designs are on the phone, each with a king, a queen, an ace and a seven; a new design of the library comes to FreeCell by itself. A table that had chosen one keeps it. FreeCell's own Classic is the library's Classic now, with painted court cards, and its Plain is Modern (D-469 left both out).
  - *Cards in columns* (Claude): of a covered card only its top strip shows. `cardSet({ strip: true })` puts number and suit side by side there in every design, always in red or black, as FreeCell needs it read at a glance (D-310). Modern has two colours then instead of four.
  - FreeCell's own card drawings are gone from the game (0.7 MB); they live in the library.
  - *Website:* "Build a game" shows the ten designs of the library, FreeCell's page has pictures in more of them.
  - The library's news article can be written now: a second game uses it (D-471).
  *Checks:* `scripts/e2e/cards.py` looks at every card in a column, too; `scripts/e2e/freecell.py` tries every design.
- **D-473 · 2026-12-26 · Klaus** — **Travel posters: every face can be seen.** After playing FreeCell with them: the heads of the king of clubs, the jack of hearts and the queen of diamonds lay under the signs in the corner, the queen of spades' partly. "perhaps flip left/right?" Those four pictures are turned around, in the library's sheet itself, so they are right in every game. A picture for a whole card keeps its upper left corner free of faces: number and suit side by side cover about half of the width there and a third of it in height.
- **D-474 · 2026-12-25 · Klaus** — **Hold'em speaks to one side; both sides are a setting.** Klaus, after playing alone against AI players: everything in the south and in the north at once is "a little bit annoying when you're playing alone against AI players only. So I want to have a setting per default off that would show the north and south side at the same time."
  - *Words to both long sides*, off at first, in the board's settings; the table keeps it (a pref, `bothSides`). Off: one corner with the hand and the bets, one line below the cards, one half of the sign and of the ending, all toward the side the board faces, so turning the board turns them, too. The middle lies 35 px higher then, between both brass lines ("the big middle panel a little bit more up"); the line of words stands in the middle of the room below the cards ("a little bit more distance between the cards and the text").
  - The ending has the winner's picture on top then, and the others on both sides of the words.
  - Remote players' boards follow the same setting; from a short side there never was a second line.
- **D-475 · 2026-12-25 · Klaus** — **Hold'em's heaps are worth their points, and larger with more of them.** "The 500-point stack looks kind of the same as a 600-point stack"; then: "use the correct chip denominations, but at the same time have the higher value piles also look physically larger." Until now a heap had 26 chips for what everybody began with, and up to 72, in colours by chance.
  - The chips add up to the points: white 1, red 5, blue 10, green 50, black 100, purple 500. The higher ones lie on top.
  - Their number and the heap's width grow with the points: with 500 at the start 100 points are 6 chips, 500 are 16, 1000 are 24, 2000 are 32, and 4000, all there is with eight players, are 47. (A first version had only as many chips as the values ask for, 12 to 31: right, but all heaps were of one size.)
  - Seen on the way, and mended: a board page opened just while a result was shown could tell who won in tiny letters.
- **D-476 · 2026-12-25 · Klaus** — **The board brings its own symbols.** On his table every award of Hold'em had an empty white circle ("Why is there a white circle on every award?"): its Linux has no font for emoji, and the sign for a missing letter was as ivory as the circle. In other games such a table shows a box instead.
  - The board has Noto Color Emoji with it now (SIL Open Font License, 2 MB) and loads it only where the computer has none of its own, and only when a symbol is shown. The USB stick and phones have their own.
  - Suits, arrows and other signs that text fonts draw in the colour of the words stay as they are.
- **D-477 · 2026-12-25 · Klaus** — **Hold'em gives back what nobody matched.** After a hand he lost ("Why did I win 20 here?"): the log of that game shows 120 points of his against 100 of an AI player who was all in, and the game paid him the difference as a pot of his own, "wins 20". Now what a player put in beyond everybody else goes back before the pot is shared out: not a win, not part of the pot, and not counted for hands won or the biggest pot. It holds as well when everybody else folds. The board and the phones say "20 back to Klaus: nobody matched them" after a showdown.
  - A side pot that a folded player had paid into, too, is still won.
  - Two winners with different hands stand on two lines, one each, without the reasons (Klaus: "the text is too long. Perhaps it would need to be two Lines?"); the closer look has all hands.
- **D-478 · 2026-12-25 · Klaus** — **Hold'em tells two hands of the same name apart.** "Hand 9 is also odd … why is the win distributed like this?" An AI player, all in, won 645 with a pair of eights, and he won the 170 beside it with a pair of eights and a lower card. The points were right, but the board took hands with the same words for equal ones and said that both share the pot.
  - Only hands that are equal share. A win beside a better hand is called a side pot, on the board, in the closer look and on the phones.
  - Why somebody won is told against the best hand that is worse, also if that one won a side pot. With two winning hands of the same name each line names the card that makes the difference: "a pair of eights and a ten", "a pair of eights and a seven".
- **D-479 · 2026-12-25 · Klaus** — **Hold'em explains a hand with several winners.** "When we have a case with multiple winners, we may want to offer an explanation, perhaps in a extra window that opens because of a button 'explanation' on the 'Closer Look' panel?" The closer look has the button **Explanation** when there is more than one winner or pot, or when points went back; a plain hand has none.
  - It takes the place of the hands in the same window and goes pot by pot: who paid how much (folded players, too), who could win it, who was all in with what, and who won it with which hand against which.
- **D-480 · 2026-12-25 · Klaus** — **The explanation of a hand is on the phones, too.** "Add the explanation to the phones too." *All hands* has the button **Explanation** in the cases of D-479, with the same words as the board (`games/holdem/assets/explain.js` writes them for both).
- **D-481 · 2026-12-26 · Klaus** — **The card library has four suit colors, for Skat.** Klaus: Skat "should use the library now", with the card faces it has today, "no change". It is the third game with the library (D-469).
  - Skat's setting *Suit colors: Tournament* needs clubs black, spades green, hearts red and diamonds orange. `card(c, { four: true })` draws them so in Classic, English and Berlin. The figures of the English pattern have the sign of their suit in the picture, so its spades and diamonds have a second sheet (`english-four.webp`, loaded only with these colors).
  - The licence notice of the English figures lives here now: Skat's own copies of the cards go.
  - Seen on the way, and mended: a pale line across the figures of the Berlin pattern, where their halves meet.
- **D-482 · 2026-12-26 · Klaus** — **Hold'em: at a station everything outside the windows stands still.** Klaus, at the last station: "in the south side, I still have a black bar moving". From the second station on, the board forgot the poles on the south side, so they went on at half speed. `scripts/e2e/holdem_turned.py` goes through four stations now and looks at both sides.
- **D-483 · 2026-12-26 · Klaus** — **What the code review of the platform found is fixed.** Klaus: "Fix issues that are identified". Each has a test (`tests/review-fixes.test.ts`; the phone's two in `scripts/e2e/names.py` and `card_sling.py`):
  - A message that is no WebSocket frame, or a connection that breaks, ends that connection only. It ended the whole service or table, and nobody had to sign in for it.
  - A remote board never gets the table's join code or the QR code's link, in no answer of the API: they were in the answers to actions, and in the one a watcher may send.
  - An empty table key is none: the starter and the table make a new one. After a power cut the file could stay empty, and an empty key was then the right one.
  - A table keeps the extra games it has while the service can't say what they are (it has just started, or GitHub doesn't answer; `gameBundlesPending`), and the version it has until a newer one is there. Games whose new folder can't take its place in the packages stay too.
  - A table whose approval got lost on the way gets another token with its next hello, as long as it has never used one. Until now the token was handed out exactly once. An answer to a hello that is no approval is a missed beat, not "disconnected by an admin".
  - On the phone, a second tap on *Take a seat* does nothing while the first is on its way, and a card whose drag the system ends (a gesture from the edge, a call) comes back instead of being played.
- **D-484 · 2026-12-26 · Klaus** — **Simplified after the review, and the documents for game authors checked against the code.** Klaus: "a full repo /code-review and subsequent /simplify", and "check the documentation for compatibility, specifically the LLMs.txt files".
  - The service and the package starter ask GitHub whether a game repository has changed (ETag) and download it only then (`tests/repo-etag.test.ts`).
  - The hook `onSeatLeft`, unused since D-355, is gone from the SDK, the guide and `llms.txt`. A game that still has it fails its typecheck; none of ours does.
  - A finished game is replayed once for its check and its move list, not twice. The log is written to disk without holding up the game, and safely at the end.
  - `llms.txt`, the developer guide, the Docker runbook and the USB stick's documents: about thirty statements corrected or added, among them settings without a `default`, how long the table waits for `whenIdle()`, the phone's vibration, saved games that nothing resumes, the platform's own `paused` and `resumed` events, the limits of a game repository, and the games of extra-games. `write-usb-stick.md`, linked from the USB stick's page, is served by the website too.
- **D-485 · 2026-12-26 · Klaus** — **`llms.txt` says how to run a game of your own without our help.** Klaus, about a game another language model shall write: "the LLM should be able to run a local game, without our support in games-service". Tried with a fresh public clone: the table starts with one command, but a game copied from Coin Flip was skipped, since the built-in games import the SDK by a path inside this repository. `llms.txt` now gives the command and says which import to use.
- **D-486 · 2026-12-26 · Klaus** — **What another AI taught us: the guide after Gemini's Tic-Tac-Toe, and a news article about it.** Klaus gave Gemini Neon (high) one prompt with a link to `llms.txt`; it wrote a playable game in a repository of its own ([tictactoe-game](https://github.com/klaushofrichter/tictactoe-game)), with a list of what was unclear (`docs/guide-feedback.md` there). Klaus: "it was a success", "apply the fixes in our code".
  - *The guide* says where a cover picture goes, that a game for two against an AI player has `"players": [2]`, what `rt.summary` and `rt.submit` give in a test, how a test makes a move on the board, that `deck.js` may export `result()`, and names `--offline` as the one way to run a table without the service. `seatInfo` has one name and all its fields.
  - *The board:* a window still choosing a game closes when a game is started from elsewhere, over the board control API or on another board (`scripts/e2e/choosing.py`). It stayed open over the running game.
  - *The news:* an entry for 7 January 2027, the next free week after the card library's. The game is not taken into the collection, so it has no page and no place in the lists of games; the entry links to its repository.
- **D-487 · 2026-12-26 · Klaus** — **A game's own result knows the looks, and a board knows whether it is remote.** From the second game another AI wrote with our guide (Four in a Row by Gemini, `docs/guide-feedback.md` in its repository): the phone's result page gave a game no display choices, so after a reload its picture fell back to the standard looks, and a game that turns its field to the player to move had to guess whether it was on the table's board. `result()` gets `prefs`, a board's `info` has `remote`, and the guide says how a game turns its field itself.
- **D-488 · 2026-12-26 · Klaus** — **The guide says how wide a game is on the phone.** Klaus: "You may provide guidance about margins on the phone?" Gemini's Four in a Row drew its small field with a fixed width, and on the result page it ran over the edge of its card. The guide asked to design for 360 px, but not that the platform's margins and a card leave 282 to 302 px of them. It has a table of the real widths now, says that nothing gets a fixed width and how a field scales, and which sizes to look at.
- **D-489 · 2026-12-26 · Klaus** — **What a second code review found, by Gemini, is fixed.** Klaus: "Fix confirmed findings". Each was reproduced or read in the code first; `tests/second-review.test.ts` and `scripts/e2e/stale_windows.py` have most of them.
  - *The table key:* the table's own computer is known by its address **and** the name it was asked by: an IP address, `localhost`, a name without a dot, `.local`, `.lan`, `.home`, `.internal`, `.home.arpa`, or the host of `PUBLIC_URL`. A web page whose own name points to 127.0.0.1 gets no board page and no key. Phones are not concerned.
  - *Files:* the table's identity, its list of extra games, saved games and game data are written whole or not at all. Display choices are measured in bytes when they are set, as when they are read. A damaged snapshot of the service's database is passed over for the one before.
  - *Connections:* a connection to the service that no longer answers is dropped and opened again. A connection says hello once. A board that took over while another was still being asked stays.
  - *On screen:* questions open in the lobby close as cancelled when a game starts. The board reports ready only when the game's board has loaded, so AI players wait for it. "Your deck is open in another window" shows from the Table tab too. The Game Viewer shows the answer to the last tap.
  - *Rules text:* `_` and `*` in an address or beside a link are no emphasis.
  - *Service and scripts:* a repository known as private stays so while GitHub can't say; a download token keeps its choice of simulations or games; `sync-secrets.sh` removes its temporary files when it fails, too.
  - *Manifests:* an enum without values, min above max and a key used twice are refused with the reason.
  - *Not done:* hiding the key from games (they are trusted code, and could fetch the page), dropping a slung card's move when the screen changes under it (the player had let go), and splitting the largest files.
- **D-490 · 2026-12-26 · Klaus** — **The rest of the second review.** Klaus: "Fix remaining findings", after the medium and low ones were checked too.
  - *Seats:* whoever joins during a game of fixed players, while a seat is free, gets it when the table goes on after that game. They stayed without one until someone tapped a seat for them.
  - *Another version of a game:* a board that has shown a game loads its page anew for the next version of it, as the phones do (D-470); files shared by both versions stayed the old ones. Remote boards don't, as remote phones.
  - *Taps:* the lobby's seats stay the same elements, and its middle is drawn only when it changed, so a tap under way is not lost.
  - *Screen readers:* a phone says the turn and a wait, not every change of the page; windows on the board say that they are windows, with their title; seats are buttons, also by keyboard.
  - *Small:* the news feed's time in summer, a phone's time zone that could not be handed on, the daily clean-up and a save deleted meanwhile, the join counters, temporary files of three scripts, the sign-in's state cookie (`__Host-`), and what `newDeck` and `bestHand` say about impossible input.
  - *Left as it is:* claiming an approved table's token needs its secret id in the seconds before its next hello; connection offers and simulations are open only to invited people and to who has the table's key.
- **D-491 · 2026-12-26 · Klaus** — **Four in a Row is a built-in game, and Coin Flip moves to minor-games.** Klaus: 'we should move the "coin-flip" to the minor-games, and "import" the four-in-a-row into the build-in games'.
  - *Four in a Row* was written by Gemini from a prompt and our guide ([four-in-a-row-game](https://github.com/klaushofrichter/four-in-a-row-game), which stays; from now on the game is kept here). It was reviewed twice, and its author fixed what was found: the win waits for the disc, a full column says so once, a finger put down early counts, the phone's field fits every width. Taken as it is but for the SDK's import, with its rules tests; the browser check is new (`play.py fourinarow`).
  - *Coin Flip* is unchanged in [minor-games](https://github.com/klaushofrichter/minor-games) (M-005), still the smallest complete game and the one to read first; the guide, `llms.txt` and the website link there. A table has it when minor-games is ticked for it. minor-games is released first: while both have it, a table takes the built-in one.
  - The rules on a game's page take JPEG pictures, too: their size was not read, so the page would have moved while loading.
  - *The tests* keep a copy in `tests/games/`, since some seventy of them play it for want of a simpler game with one to eight players. It is no built-in game: no table, package or image gets it. A Table Host takes several game folders (`gamesDir`) for that.
- **D-492 · 2026-12-27 · Klaus** — **Three desktop backgrounds of Leeward.** Klaus asked for proposals with "the island, bridge, tropical, fish, lighthouse theme" and took three of four: the islands in the evening, the shoal under the bridge, and the sea chart that comes alive; not the night, "because we don't have a night scene in the game". They are in `docs/install/wallpapers/`, so on the website and in the screensaver, too. With nineteen pictures the WebP copies may take 3 MB together instead of 2.5.
- **D-493 · 2026-12-27 · Klaus** — **Leeward on the website.** Klaus: "move it to public. It's okay", and a page with questions and answers, pictures and the videos. For developers the page names what Klaus finds of interest: a map larger than the table that shrinks and then scrolls, tiles that change when they are laid ("a benefit of an electronic board game versus a real board game where this can't happen"), the animation, and the platform's parts in the game's look. Two videos are linked from the page; the news follows.
  *Implementation (Claude):* Leeward (extra-games `games/leeward`, E-284) is added everywhere the other public games appear, the way Orbit Burn was (D-462): the twentieth game of `GAME_PAGES`, after Orbit Burn, with `/games/leeward`, its questions and answers (D-430), the landing page's card, both marquee lines, an awards tab, the repository card, the README, `llms.txt` and one question in the FAQ.
  - **How many players?** The study's picture and the first group of questions say what 1,100 simulated games with two to six showed: three or four is best (extra-games `docs/leeward-players.md`).
  - **The pictures** come from the recording of the videos: a whole game for three, recorded eight times slower than it is played, so that the moving sea is smooth on a computer without a graphics card.
- **D-494 · 2026-12-27 · Klaus** — **Two news articles about Leeward**, "next week", after the game and its page are out: the game on 5 January 2027, and on the 8th the study of the number of players ("also interesting to see").
- **D-495 · 2026-12-27 · Klaus** — **The news preview is in the order of the News page** (changes D-454). Klaus looked for January's articles and didn't find them below four long ones of December: "make the order in the way that it is later in the real site". The newest stands first, and a list of all that waits, with the days, stands above them. On 28 January 2027 an article of its own about Four in a Row, written by Gemini and now built in: "an extra article about that, so don't integrate it with the tic-tac-toe". Its page says who wrote it and that it was taken as it was, and links that article and Tic-Tac-Toe's ("we can refer to the article about tic-tac-toe and the release announcement"): a game page names its articles (`news`), and each link appears by itself on the day the article does.
- **D-496 · 2026-12-27 · Klaus** — **Every news article has a permalink**, the old ones too. Klaus: "introduce permalinks for all articles and ideally going backwards as well", shown in the line with the date and the author "so that people can copy that link", good "even when it's expired and out of view", and a clear message for one that does not work.
  *Implementation (Claude):* the address is `/news/<id>`, a page with that one article, the same while it is on News and once it is in the archive; the ids never change. "Permalink" stands behind the author, with a button that copies the address. The page names the article's title, beginning and picture for the preview that messengers show of a link. Game pages, the archive's list and the feed link there. The older addresses (`/news#<id>`) still work, and the feed's guids stay as they were, so no feed reader shows an article twice.
  - *A link that leads nowhere* (removed, mistyped) is answered with status 404 and a page that says the article is not available, with the latest ones. A scheduled article gets the same answer: nobody learns from it that something waits.
- **D-497 · 2026-12-27 · Klaus** — **Two articles get new days** (changes D-494 and D-495): Four in a Row appears on 8 January 2027 instead of the 28th, the day after Tic-Tac-Toe's, and the study of Leeward's players on 11 January instead of the 8th. Neither was out yet, so their addresses take the new days, too.
- **D-498 · 2026-12-27 · Klaus** — **Leeward's page tells developers that the game needs no phone:** "can be played completely without using the phone. It's not always the case, but in this case, it is." It stands among the points for developers, of which a game may have six now instead of five.
- **D-499 · 2026-12-27 · Klaus** — **A long press starts the game without waiting for everyone's Ready.** Klaus: "when the 'start game' button on the board is disabled because not every player used 'ready', a long press could show a dialog 'force start?' and if confirmed, it tells the phones that we are starting."
  - *On the board:* a tap on the grey button says who it waits for and that it can be held; a long press (0.6 s) names those who have not tapped Ready and those whose phones are away, and asks. Phones that were not ready say "The game was started at the table".
  - *An away phone* no longer holds up the start: its seat waits as in a running game (D-144), the board offers to exchange it at once, and the phone comes back by itself.
  - *Not forced:* what the game itself needs (players, seats, the connection to the service). And only the table's own board can do it, not a remote one.
  - *For whoever calls the table:* `POST /game/start` takes `{"force": true}`. Games need nothing new.
- **D-500 · 2026-12-27 · Klaus** — **The prompts Gemini got are on the website.** Klaus: "we can add the specific prompt that we used to the news articles. And in case of 4 in a row, we can also add it to the game page." Word for word, folded away under "The prompt, word for word": in the two articles of 7 and 8 January, and on Four in a Row's page under the points for developers. News itself only links to it, so that the page stays light. The game page no longer calls the prompt short: Four in a Row's fills a page.
- **D-501 · 2026-12-27 · Klaus** — **Three more questions for Leeward's FAQ**, all asked at the table: whether a flag just cashed in can be planted in the same turn ("add that to the FAQ"), what the circle round a flag means, and whether two flags in one place pay twice. The answers about the size of the tiles and about whose flags stand where know the magnifier and the name boxes now.
- **D-502 · 2026-12-28 · Klaus** — **Installed tables update the platform itself, and a game may be in two packages.** Klaus, thinking of moving Chess, Backgammon, Mahjong and Skat to the built-in games: "prepare the platform for a move of games in general, so that the stick can update the platform itself, including the games", and "when a game is in 2 packages, the newer version will survive". Until now a package or a stick kept the platform it was built with, and only the game repositories were brought up to date: a game taken out of a repository would have vanished from every stick in use. No game moves with this.
  - *Published:* after every deploy of production, `table-platform.yml` builds the platform as one file (no Node.js, the same for every system, about 22 MB), tries it on Linux, Windows and macOS (`scripts/package/platform-check.ts`) and puts it on the release `table-platform`.
  - *At a start with the internet* the package's starter asks for its description, downloads a newer one (checksum, paths and size checked), keeps it in `<home>/platform/<commit>/` and hands the start over to the starter in it. It never goes to an older commit, and a newer package installed later wins again. `--no-update` downloads nothing and uses what is there.
  - *The way back:* the package's own platform stays. A downloaded one that ends before its table answers is left at once for the one before it, and given up after three such starts.
  - *Not updated this way:* Node.js and the start file of a package, and the stick's Linux, browser and Wi-Fi page. A platform that needs more than the package has says so (`node`, `starter`).
  - *A game in two packages:* the newer version is used and the older one left out; with the same version the built-in one, then the first repository listed. The same rule in the packages' starter (before: the last repository), on tables with games from the service (before D-502 a built-in game always won, D-097) and between two repositories (before: the first). So a repository an administrator ticks can now replace a built-in game with a newer version. Tried with the test game Quartet, built in and in minor-games.
  - *Once:* packages and sticks from before this don't have it and must be installed or written once more. Before a game leaves a repository, they need time to do so.
- **D-503 · 2026-12-28 · Klaus** — **An article asks everybody to renew their stick or installation once, on 29 December; every waiting article moves on by one slot.** Klaus: "prepare a news article about this, advising users to update the USB stick, reinstall locally with a installer or rebuild their platform", and "the article should tell what the changes are" (D-502). The study of Orbit Burn's pilots appears on 30 December, the simulations on the 31st, Texas Hold'em on 4 January, the card library on the 5th, Leeward on the 7th, Tic-Tac-Toe on the 8th, Four in a Row on the 11th, and Leeward's players on the 12th (new). None was out yet, so their addresses take the new days, too. The article asks for 2026.12.29.1 or newer, although 2026.12.28.1 is the first that updates itself: "we should recommend versions after 2026.12.28.x to be safe". So the packages and the stick are built again from a release of 29 December before the article appears at 9:00.
- **D-504 · 2026-12-28 · Klaus** — **The Settings window names the game**, as "Leeward: Settings", as soon as one is chosen. Klaus, during a game: "when we tap settings in the game, it should identify the game that's actually running in the title. Right now there's nowhere to see that it's Leeward or anything else." Without a chosen game it says "Settings" as before.
- **D-505 · 2026-12-28 · Klaus** — **The website's games: titles for developers, a new order, Smart Box, and Leeward's five players.**
  - *Each point of interest for developers has a title*, "like animations or something, a short word", on every game's page (Klaus asked for Leeward's).
  - *Leeward's box "How many players?"* and its picture say that six were tried and decided against: "in reality we are doing 2 to 5, and 6 is an outcome that we don't do". The picture's six rows read "6 (tried)".
  - *The order* on the landing page and in *Games*: Hold'em stays first; Roulette, Liar's Dice, Pachisi, Mexican Train and Last Card, "those that didn't get a special treatment yet from us", go to the bottom, after the music and Coin Flip.
  - *Smart Box has its page and its card* (D-388 had left them for later), from smartbox-game's own rules and its screenshots with the simulated pedal.
- **D-506 · 2026-12-28 · Klaus** — **The stick's *Restart the table with the games* takes you to the board, and its touchpad scrolls the other way.** Klaus, after entering a game key on the HP laptop: "I clicked it, but nothing happened … Make it a button that actually restarts when I touch it." It did restart the table, but the page stayed where it was and never opened the board again, although it said so. Now the starting page (D-442) takes its place, shows the restart from its beginning and opens the board; it waits until the table of before has stopped. If the restart fails, the page says it.
  *The touchpad:* "the scroll direction for me when I go up and down is counterintuitive … Only if it's safe to do so". One option of the stick's X server, for touchpads only: the page follows the fingers. Mouse wheels and touchscreens stay as they are; the computer's own system isn't touched. Both are part of the stick's system, so they need a newly written stick (D-502).
- **D-507 · 2026-12-28 · Klaus** — **The stick's boot menu shows Game Table, not Debian.** Klaus: "replace the Debian boot picture with something referring to the game table". The picture behind both menus (GRUB with UEFI, isolinux with legacy BIOS) is the table's felt as a glow on black, with the two cards and the name; the lower half stays dark for the menu's lines.
  - *Only the picture files are replaced*, under the names live-build's menus already ask for (`scripts/iso/config/boot-pictures/`, drawn from `picture.html`; the hook of D-414's menus copies them). No further package, no boot splash in the system: between the menu and the starting page (D-442) the screen stays dark, as before. The signed boot loaders are untouched, so Secure Boot stays on.
  - *The build stops* if live-build keeps its picture elsewhere, and the boot test holds both menus open and looks for the picture (start M).
  - The picture is mostly black, not felt, on purpose: the boot test's look for the starting page's felt (D-442) must not be satisfied by the menu.
- **D-508 · 2026-12-28 · Klaus** — **A second look for the lobby, the showcase, to try on a real table; off by default.** Klaus asked for "an alternative for the current lobby … more advertising of the games that we have … some information about that game, maybe a background or some graphics … maybe not groups of 3, maybe not pages", with no change to any game or to the platform, and said "Ok" to having it in the main version switched off.
  - *What it shows:* the game in view large (its picture, the goal from its rules for players, description, players, what it still needs, *Choose this game…*) over a ribbon of all games that follows the finger and goes round; left alone for 25 seconds it shows the games one after another. Seats, QR code, AI players, settings and the choosing window are the classic ones.
  - *Switch:* `/board/?lobby=showcase` on the table's own board; the browser keeps it, `?lobby=classic` goes back. Without it nothing of the showcase is drawn and the classic lobby is unchanged (D-382's pages stay the default; whether the showcase replaces them is open until Klaus has tried it). Remote boards keep the classic lobby.
  - *Only what the platform has:* names, descriptions and players from the games list, the goal and a `cover` picture from the rules for players, the table's desktop pictures by name; games without a picture get one of four house pictures.
  - *Open:* not yet seen on a touchscreen or the table's PC; two public games' pictures are assigned by name in the showcase's code (a declared cover in the manifest would end that); no duration or tagline per game.
- **D-509 · 2026-12-28 · Klaus** — **The showcase is the lobby now, and games bring their own posters.** Klaus, after trying D-508 on his MacBook: "I like the new lobby showcase. Make it the default, we do not need to maintain the current version … we want the games to provide their own artwork as part of the manifest, and part of the contract with the lobby, but we want to be backwards compatible".
  - *One lobby:* the pages of three (D-295, D-382) and the switch `?lobby=` of D-508 are gone; remote boards show the same lobby, without the buttons a watcher may not use. The lobby's order, marks, rooms and the choosing window are as before.
  - *The contract* (developer guide, *The poster*): `poster: { wide, square, card, tagline }` in the manifest, every part optional. *Wide* (16:9) for north and south, *square* (1:1) for east and west, where the words lie over its lower half; *card* for the ribbon; the *tagline* instead of the first sentence of the rules. Without any of it the lobby makes its own from the rules for players or a house picture, so older games and games by others need no change; tables from before ignore the field. A wrong poster is left out and logged, never the game.
  - *4K, some day:* the contract is shapes, not pixels. The sizes asked for are twice what a Full HD board shows, which is what a 4K board needs, so nothing about the games has to change then.
  - *Everything fits:* on Klaus's empty table the words "Needs at least one player at the table (or games without one: …)" pushed the button out of the frame. The frame now says needs and blocks in a few words ("4 too many at the table"; the explanation stays on the chosen game's screen), its facts keep to one line, and the description and the line give way before the button does. `scripts/e2e/lobby_fits.py` looks at every game on all four edges at an empty table, without a player at the table, with eight seated, with a player selected, played from the board, and with a remote player, there and on the remote board.
  - *Artwork* for the platform's five games and all of Klaus's own repositories, made with Higgsfield (the wide ones mostly the pictures the games had); minor-games stays without on purpose, as the test of what the lobby makes itself, and other people's games are theirs to do.
- **D-510 · 2026-12-28 · Klaus** — **A game's update waits until its end has been seen.** Klaus updated Leeward on the table while a game was on: "when I put down the last tile of the game, it showed the lobby 'finished' results. We did not see the winning animation". The table held the update back during the game (D-097), but put it in place the moment the game ended; the board saw another version, loaded its page anew (D-490), and a page that starts on a finished game shows the results. The phones do the same (D-470), and files the ending still needed could already be gone.
  - The update, or a game's removal, now waits as long as the finished game is on the table, and takes effect when the table goes back to the lobby or chooses a game. One that arrives while the end is shown waits as well.
- **D-511 · 2026-12-28 · Klaus** — **The QR codes in our videos lead to a page of their own, `/scan`.** Klaus, about the video of the lobby: the codes "could go to the game web site, or better, a page made for this video with more information about why people land there, and what it would do on the real game table". The page says so first, in the size of a phone's screen: the code is a table's, there is no table behind a video, and what it would have done in four steps; then the lobby's picture and the ways to a table of one's own. It is general, so that other videos can use it. No link on the website leads there.
- **D-512 · 2026-12-28 · Klaus** — **The lobby after a first day on the table: swipe the big picture, a player's buttons beside their name, a quieter tour.**
  - *The game in view follows the finger*, with its neighbour in the ribbon's order beside it: "I would like to be able to swipe the big game picture as well". A quarter of the way or a flick goes on, less goes back; its button is pressed as ever, and with reduce motion it changes at once when let go.
  - *A selected player's Configure and Remove* stood in a second row under the ribbon, touching the first. Klaus: "We could open a window next to the name box of the one that is to be configured? Make sure it works with different orientations." A small window now opens on the inner side of the plate, turned as the lobby is, for whoever sets the table up; the lobby keeps its place. The same for an AI player on the chosen game's screen. It closes with a second tap on the plate or a tap elsewhere (D-230).
  - *The tour's line* is thin dark green instead of brass, and a game stays 18 seconds instead of 9: "good, but too visible … slow it down, perhaps 2x".
- **D-513 · 2026-12-28 · Klaus** — **The website starts a download at once, and shows the guides as pages of its own.** Klaus, about the boxes for Windows, macOS and Linux: "when I click on .exe or .pkg or .targz, I would like to start the download right away", and about the guides behind them: "it's MD markdown and doesn't show well … the original is the MD, you generate an HTML that shows here".
  - *The boxes:* the large `.exe`, `.pkg` or `.tar.gz` and *Download* start the newest package's download; *How to install* opens the guide, whose page has the download, too. *Versions and checksums* leads to the release page.
  - *The pages:* `/docs/install/windows` and the other guides the website serves (installing, the USB stick, private games, Docker, the developer guide), each at its Markdown's address without `.md`, in the website's look, with its sections beside it. The same places work as on GitHub (`#options`). Links between guides stay on the website.
  - *Compiled when the website is built*, Klaus: "the HTML should be part of the website and not loaded from GitHub. So we compile when we deploy the website". The game service's image compiles them in a build step of its own, so the Markdown library (`marked`, MIT) isn't in the image; a service started from a checkout compiles on request.
  - *The Markdown stays* at its `.md` addresses for AI agents and in `llms.txt`.
- **D-514 · 2026-12-28 · Klaus** — **The installers stay unsigned for now; the guides say how to open them anyway, at your own risk, or to build them yourself.** Klaus saw *Microsoft Defender SmartScreen prevented an unrecognized app from starting*: "we leave it unsigned for now, but I think we should make a note in the documentation how to launch it anyway, and obviously put a disclaimer … and people can build themselves". The guides for Windows and macOS have a section for each, and the website's download section links them. For later, looked at: Microsoft's Artifact Signing (individuals in the USA and Canada, a monthly fee, an identity check) and SignPath Foundation (free for open source, its name as the publisher).
- **D-515 · 2026-12-28 · Klaus** — **The version to renew to is 2026.12.28.5, not 2026.12.29.1.** The number of D-503 could only exist after midnight, so the release, the installers and the stick had to wait for it. Klaus: "Change the number and do it right away." The article of 29 December and the guides name the release made this evening, which has everything of D-502 and the new lobby (D-509); the article still appears on the 29th.
- **D-516 · 2026-12-28 · Klaus** — **A game key can be entered on the board of every installed table, as on the USB stick.** Klaus, on his Windows PC: "on the memory stick … there is this convenient way to pass the key to the engine through phone UI. Can we do that for other PCs as well? For the Windows installer and also the Mac installer? It could be an option in settings", and "we should do the same thing as we do on the stick".
  - *Where:* **Settings › Private games**, and the row *Private games* in **Advanced › This computer**, which had only a link to the guide and a command. The button opens a page of this computer in the board's window; the table's own board only, never a remote one or a second screen.
  - *What it does* is the stick's (D-417), from one shared file: paste the key, or send it from a phone by a one-time code; download; **Restart the table with the games**; forget the key with its games. The starter runs the page on a free port of this computer, for its own forms only. The phone's page answers on the network only while its code is shown.
  - *The restart:* the starter ends the table as *Quit* does, puts the games together again without a download, and starts it; the page opens the board when it answers. No new window, no new start by hand.
  - *The link* "how to get one" leads to the website's page of the guide (D-513), not to its Markdown.
  - Tables that update themselves get it without a new installer (D-502). Docker tables don't have it: they have no starter.
- **D-519 · 2026-12-28 · Klaus** — **A table that is one player short says so where you look.** Klaus had four players, chose Four in a Row, removed three in *Make room*, and was alone: "I see switch to ready on the phone. I press the button, but it does not make it start." The game takes exactly two; only a small line on the board said that one was missing, and *Make room* said "The players fit now".
  - *Make room* says how many more are needed once too many were removed, and has **+ AI player** itself.
  - *The phone* says under the ready switch why the game can't start yet, in the board's words.
  - *The chosen game's screen* shows **+ AI player** in brass while a player is missing.
  - *Start game*, tapped or held while something is missing, says what it is instead of nothing, and offers the AI player. Klaus: "when … someone long presses start game, which I did, nothing happened, then we should show, hey, player is missing".
- **D-518 · 2026-12-28 · Klaus** — **The installed Game Table has its own icon.** Klaus, on his Windows PC: "it reads game table, and there are two gear wheels on it. Is there a way to customize the icon that is shown on the desktop? If so, let's do that and use the icon we have for the game table". The gear wheels are Windows' picture for a script, which is what the shortcut starts. The website's icon (the felt tile with the die) is now on the Windows shortcuts, the installer and the list of apps, on the macOS app, and beside the Linux starter for a menu entry. Drawn by `scripts/package/icons/make.py`. The shortcut is the installer's, so an installation from before gets the icon with the next installer, not by updating itself.
- **D-517 · 2026-12-28 · Klaus** — **A switch in the settings always shows what it switched.** Klaus, in Mahjong alone: "I tried to do from on to off in the settings, and it did it, but when I clicked again, it didn't toggle." The window drew itself anew only when the table's state or the game's view changed. A choice that a game keeps in its data (its looks, Mahjong's *Highlight free tiles*) changes neither, so the switch went on showing *On*, and every further tap switched off what was off. Now the settings and the game's tools in *Advanced* draw anew after every use, and when another screen changes what the game keeps.
- **D-520 · 2026-12-28 · Klaus** — **Leeward's pictures on the website are taken anew, by a script.** Klaus: "We may need to redo the screenshots … at least on the game page." The market tiles, the zoom button, the lighter mist and the end without flags had come after the old ones. `scripts/site_leeward.py` plays Leeward on a table of its own until each picture's moment has come (a long map, a shared island, a lighthouse's sign, the end, and the phone's), so the next change of its looks needs no hunting. The captions have the new pictures' numbers.
- **D-521 · 2026-12-29 · Klaus** — **Leeward's page, questions and news speak of three AI strengths and today's numbers.** Klaus asked for a stronger AI player overnight, and then "we will need to redo the analysis about the strength". Expert is there (extra-games E-317), so the study was made anew under the current rules: its picture (page and news), the answers about two players, who begins and the AI players, and the two news entries to come (7 and 12 January) have its numbers. It goes live only together with the Leeward that has Expert.
- **D-522 · 2026-12-29 · Klaus** — **The news in a new order: Leeward on 30 December, Tic-Tac-Toe on the 31st, the others move on.** Klaus: "move the Leeward article from January 7 to tomorrow, and Tic-Tac-Toe the day after, and everything else shifts." The days stay the same (D-503): the study of Orbit Burn's pilots is on 4 January, the simulations on the 5th, Texas Hold'em on the 7th, the card library on the 8th; Four in a Row (11th) and Leeward's players (12th) stay where they are. None of the moved ones was out yet, so their addresses take the new days, too.
- **D-523 · 2026-12-29 · Klaus** — **How an AI player plays is chosen in the small window beside its seat; the AI player's own window goes.** Klaus: "I think we can eliminate the window and put it right there into this little pop-up that shows when I tap on the player box". Changes D-512 and D-103.
  - The small window has a line for each of the game's AI options (a pulldown, a switch, pictures) with what the choice means under it, a game's notice, and Remove, which still asks first. A choice reaches the table as it is made: no Save, no Configure. The window stays for the next choice, and a tap elsewhere closes it.
  - *A number* (Chess's Elo) is typed on the board's number pad: "it still can't use a keyboard. We need to use the on-screen keyboard."
  - *The name buttons under the chosen game's banner are gone:* "these are redundant information … and it's inconsistent that we don't have it before we select the game". The boxes round the table say who is ready or away. A tap on a person's box offers Remove now, too, as the button did (changes D-106 and D-342).
  - The window grows with an open list, moves along the edge where it would cover another seat or a corner button, and keeps its tip at the seat; checked for all eight seats from all four sides.
  - *Swap seats* is a button there, for people and AI players: then a tap on the other seat, taken or open, swaps. Before, a tap on another seat did it at once, which was easy to do by mistake now that one goes from box to box: "switching seats is rare … there is a selection swap seats. And then … you pick the other seat". A tap on another player's box shows that player's window instead. The name has the player's colour dot, as in the box.
  - In a running game, and from the settings, an AI player is changed in the form as before (D-159).
- **D-524 · 2026-12-29 · Klaus** — **Every game calls it Level and Character, says what each value means, and a character can be drawn.** Klaus: "if there are levels, give an explanation", "I think character and style are synonymous. But in the manifest, it should be one … character is better", and "one of the options should be random. And then we can see which was chosen when we look at the name card".
  - *Two keys:* `level` is how strong an AI player is, `character` how it likes to play at any level. Roulette's `style` is `character` now; Texas Hold'em's *Way of playing* and Four in a Row's *Strength* have the common labels. The other repositories follow the same way (extra-games E-319). A table's starting value for a renamed option starts anew.
  - *Hints everywhere:* each value has its sentence. A number's `hints` hold from their value up to the next one, which Chess's Elo needs. Tables with an older platform show them only at the exact value.
  - *Random* is in a character's list, in the small window (D-523) and in the form during a game. It draws at once, another one than the player has and, with the table's rule, one nobody else has (D-237).
- **D-525 · 2026-12-29 · Klaus** — **The board's short messages face the side the board faces.** Klaus, about "Klaus is the last player at the table …": "these warnings are great. I would like to have them following the orientation though." They stood at the bottom of the screen, whichever way the board was turned. Now they stand at the edge the board faces and are read from there, and turn with the board while they show. On a remote player's board they stay at the bottom, as everything there.
- **D-526 · 2026-12-29 · Klaus** — **News entries go to Instagram as well** ([games.skylar.technology](https://www.instagram.com/games.skylar.technology/)). Klaus: "it's good to reformat it so that it fits the Instagram format. We want to make a posting that is faithful to the original date, not covering what happened afterwards." One entry is one post: its own picture alone, set upright (1080 × 1350) under its title, and its text word for word with its date. `scripts/instagram-post.py` makes both from the entry; an entry longer than Instagram's 2,200 characters ends after a whole paragraph and names the website. Posted by hand for now; Meta's API may do it later, after Klaus's OK for each post.
- **D-527 · 2026-12-29 · Klaus** — **An Instagram post names its entry's own address.** Klaus: "we should refer to the perma-link for the related post on the website." The caption that `scripts/instagram-post.py` writes ends with `games.skylar.technology/news/<entry>` instead of the news page and "link in bio" (D-526).
- **D-528 · 2026-12-29 · Klaus** — **"How we built our table" shows the table from its end.** Klaus: "the suggested image is cleaner." The news entry of 28 November, and its Instagram post, take the first photo of the build page's carousel (`table-photo-05.webp`) instead of the one from above with the cables on the floor. The build page keeps its own.
- **D-529 · 2026-12-29 · Klaus** — **The website links to its Instagram account**: in the foot that the pages share, below News, and as a button beside the RSS feed on the news page and its archive.
- **D-530 · 2026-12-29 · Klaus** — **The foot also links to Bluesky** ([@skylar-technology.bsky.social](https://bsky.app/profile/skylar-technology.bsky.social)), and so does the news page, beside Instagram (D-529). Klaus: "The leftside column gets long": *The lobby* and *The table* leave the foot; both are sections of the landing page, and *Build the table* stays.
- **D-531 · 2026-12-29 · Klaus** — **A repository's games may be 25 MB together, not 20.** Leeward's newest pictures and sounds took extra-games to within 100 KB of the limit. Klaus: "For now, let's raise the limit to 25, but we need to find a way, so probably a second repository collection." The limits for a file (5 MB) and for the number of files (1000) stay. A table with an older platform refuses a bundle over 20 MB, so extra-games should grow past that only once tables have updated themselves (D-502).
- **D-532 · 2026-12-30 · Klaus** — **Chess is a built-in game, and stays in extra-games for now.** Klaus: "start moving chess as a lonely game into the platform. Let's keep it in extra games for now, so we have 2 versions of it, and then we do some maintenance on the built-in platform and see if it actually deploys"; if that works, "we can remove it from extra games". The first game to use what D-502 prepared.
  - *The copy* is extra-games' Chess 2026.12.29.1 with its tests, its browser check and `scripts/chess-ladder.ts`; only the import of the SDK differs. With the same version the built-in one is used. Later changes are made here, with a newer version, so tables take that one. References like E-035 in its files are decisions of extra-games.
  - *The website* shows Chess among the built-in games, since that is the copy tables use.
  - *Two copies elsewhere:* `scripts/local-table.sh --extra` follows the same rule (the newer one), but takes the named checkout when they are the same, as somebody may be working there. The Docker runbook copies the built-in games last.
  - *The soak* plays Chess at two Elo levels with its own engine, never the online ones.
- **D-533 · 2026-12-30 · Claude** — **Chess marks the last move plainly.** The tint was close to the light squares' own colour, so on a light square the last move was hard to see. Now the square a piece came from is yellow and the one it went to is yellow with a frame, on light and dark squares alike. The first change to the built-in Chess (D-532): its version, 2026.12.30.1, is newer than extra-games', which keeps the old marks, so the board shows which copy a table plays.
- **D-534 · 2026-12-30 · Klaus** — **The board on another screen gets an analysis before anything changes: `docs/board-on-another-screen.md`.** Klaus played on an iPad with the table on a mini PC, and got stuck twice: "the browser was closed in the meantime, and I did not know how to open a browser on the Mini PC again", and, moved during a game, he "could not go back to the lobby on the tablet". He asked for "a document that illustrates the use case", scenarios, whether "we want to prevent certain movements, and how to recover from accidental closing of the browser window on either side", test cases that "may not run for EVERY deployment", and the load on the hosting PC, beside remote players and watchers. "Start with the analysis and use case documentation."
  - The page says for each statement whether it was tried, is covered by a test, was read in the code or is open. Tried here with WebKit at an iPad's size; an iPad itself could not be used.
  - Found: no way back to the board on the table's computer without its address (the starter refuses a second start); the computer's window doesn't notice that the screen is gone; the table's own buttons are small on a tablet; after a restart it is chance who gets the board. Proposals are on the page; none is built or decided. Klaus's second problem (Leeward's end on the iPad: "the Lobby button did nothing, I could go back to 'Awards and Results'. It was not about the size of the button") did not show here with AI players only; it stays open. The buttons' size on a tablet stays as it is: "it is designed for the size, and we don't do extra effort for small screens."
- **D-535 · 2026-12-30 · Klaus** — **The board's moves get a browser check of their own, on demand and weekly: `scripts/e2e/board_moves.py`.** Klaus: "we may not investigate deeper, but focus on the test cases identified. Then we do heuristic testing and may rediscover issues. We want to address ideally all cases so that nothing gets stuck. Come up with test cases scenarios and implement them."
  - *Eleven scenarios* (lobby, game, end, handback, closed, both, returns, restart, remote, windows, quit), each on a table of its own, with Chromium as the table's computer, WebKit at a tablet's size as the screen, and a phone as a player. After every step each board window must show the board or offer *Show the board here*, and the board must not show twice.
  - *Known gaps* (the findings of D-534 that are not built) are listed and don't fail the run; one that is gone does, so the check follows what is built.
  - *Not with every release* ("these test cases may not run for EVERY deployment"): the workflow *Board moves* runs by hand, every Monday and for a pull request that changes the check. `tests/e2e-shards.test.ts` knows it as a check outside the shards.
  - It found one more fault, harmless: a screen that loses the board to a second screen asks the table's computer's question and is refused once (finding G). The relay of the checks (`common.device_relay`) now survives a table that is down for a moment.
- **D-536 · 2026-12-30 · Klaus** — **The check of the board's moves (D-535) also runs when the installers and the USB stick are built.** Klaus: "we can also run the test when we build the installers. That may not happen for every platform release, but it happens from time to time." `local-table-packages.yml` calls the workflow *Board moves*, when all packages are built; it checks the branch the workflow runs from (normally main), not a ref somebody names, since the check's workflow also runs on a schedule. It reports and does not hold the packages back: it is a search for what gets stuck, not a gate. The analysis page now ends with a recommendation of what to build first.
- **D-537 · 2026-12-30 · Klaus** — **The check of the board's moves also plays with a remote player and a watcher, and the changes between the two.** Klaus: "I also want to test remote player and remote watcher, including transitions from watcher to player and vice versa." Three scenarios in place of `remote`: `watcher` (stays while the board moves; one invited from the screen), `player` (keeps seat, board and deck while the board moves and while it is shown nowhere) and `transitions` (a watcher takes a seat and goes back to watching, once on the screen and once on the table's computer, the board moving while she plays). Thirteen scenarios now; all pass.
- **D-538 · 2026-12-30 · Klaus** — **Nobody gets stuck between the table's computer and another screen: five changes.** Klaus: "yes, build the recommended changes" (those of `docs/board-on-another-screen.md`, D-534).
  - **A second start opens the board.** Started while a Game Table runs on its port, the starter opens that table's board and leaves the table as it is, instead of stopping with "Port 8080 is in use". Klaus's case: the board's window on the mini PC was closed, and the desktop icon was all he had. With `--no-open`, for a check or with another program on the port it stops as before.
  - **The screen asks before it hands the board to nobody.** *Back to the table's computer* with no board window waiting there asks first ("the board would show nowhere"), and names what to do on the computer: start Game Table again, or open `http://localhost:<port>/board/`. *Hand back anyway* does it. The notice after a hand-back says the same.
  - **The table's computer notices that the screen is gone.** A window waiting there learns from the table when no board is connected any more without a hand-back (the tablet's browser closed, or it sleeps): after 30 seconds it says *The other screen is not connected any more*, after 2 minutes it takes the board by itself, as it does at once for a board handed back. A screen that comes back in time has the board again without a question; later, it asks for it with *Show the board here*. `SCREEN_GONE_SAY_S` and `SCREEN_GONE_TAKE_S` set the times, for the checks.
  - **A window on a screen never asks the computer's question.** The table tells a window on a screen so (`home: false` in `replaced` and `elsewhere`); it was refused once (403) when a second screen took the board.
  - *Check:* `tests/board-screen.test.ts`, `tests/launcher.test.ts`; in `scripts/e2e/board_moves.py` the known gaps A, B and G are steps that must pass now (`handback`, `closed`, `returns`). Not built: remembering the screen over a restart (finding D), a word on the phones (E).
- **D-539 · 2026-12-30 · Klaus** — **A guide for people who run a table: `docs/screens-and-remote-play.md`.** Klaus: "We should have a document on github first that explains the various options for remote player and watcher, as well as local transfer of the display to another device and back to the game table … eventually we want a feature page on the web site that explains it to users in a more approachable way", with illustrations of "how to setup a PC running with engine with a tablet and other scenarios", and two news articles: one on the board on another screen, one on remote players. This is the first step: the guide on GitHub, in plain words, with what to do when something was closed (as built in D-538). The website's page and the articles come after Klaus has read it; an article's day is his to choose.
- **D-540 · 2026-12-30 · Klaus** — **A stick that does not get to the board can be read on another computer.** A fresh stick on the Samsung laptop showed no start picture and stayed on a grey screen with a pointer that moved, keys without effect, the stick's light blinking in bursts every 5 seconds; a restart changed nothing. Klaus: "can we add log data and write it to the partition, and then I would extract that log data using the … Linux PC to transfer to you for analysis?"
  - *Already there:* the session's, the starter's and the computer page's logs and the journal are on the memory partition (D-445). Missing was a way to get them off, and anything about a start whose session never runs: the display manager's and the X server's logs are not in the journal.
  - *`scripts/iso/stick-logs.sh`,* run on another Linux computer with the stick plugged in: finds the stick, mounts the memory partition read-only, and writes one `tar.gz` with the logs, the journal of the last five starts as text, how full the partition is and the partition table. No Wi-Fi passwords, no game key, no browser profile. Works with sticks as they are today.
  - *Diagnostics on the stick* (`/usr/lib/game-table-iso/diagnostics`, new sticks): a snapshot of the start from inside, written 45 s into a start, every 2 minutes for 15 minutes, and at shutdown (the power button's, too): disks and space, failed units, the display manager's and X's logs, the windows on the screen (`x11-utils` is new on the image), the session's log, kernel warnings. One file per start, six kept. The stick's QEMU test looks for it.
  - The cause on the Samsung laptop is not known yet: the logs of that stick are the next step.
- **D-541 · 2026-12-30 · Klaus** — **A stick whose browser never loads its page starts the browser again, the second time with software drawing; and the browser's own words are kept.** The logs of the stick on the Samsung laptop (D-540; Cluster read them off the stick and sent them): a PNY stick of 124 GB, the image of 29 December, v2026.12.29.5, no network, the laptop's clock reset. Both starts: the table answered after 28 and 34 seconds, the browser was started, and **the starting page never asked the computer page for anything**, in 92 minutes of one start (`computer-page.log` has no "starting page: on the screen"). So the browser ran and loaded nothing: Klaus's grey screen is its empty window (`--force-dark-mode`). The browser's own output went to `/dev/null`, so the logs do not say why. The same image starts in the workflow's virtual PC; the laptop has Intel graphics (i915), the virtual PC none.
  - *The browser's output* goes to `browser.log` (the last start's and the one before), with `--enable-logging=stderr`.
  - *A watchdog in the session:* the computer page writes a file when the starting page first asks (`--asked`). Without it after 150 s (a slow stick took 100 s to start the browser at all), the browser is started anew as it was; after 90 s more, once more with `--disable-gpu`. A computer that needed software drawing is remembered by its model on the stick's memory and gets it at once. Never `--no-sandbox`. While the browser is started anew, its end is not the table's end.
  - *The diagnostics* (D-540) also hold the browser's processes and the end of its log and of the computer page's.
  - *The clock's service* wrote "offline" to the journal every 2 seconds (2,725 lines that evening): now once.
  - **Not known:** why the browser loaded nothing there, and whether software drawing is the cure. The boot menu's picture, which Klaus did not see, is not in any log. Both need a stick built from this and another try on that laptop.
- **D-542 · 2026-12-30 · Klaus** — **No USB stick is published before a person has started it on a real computer, and what is published is exactly what was tried.** The image of 29 December passed the workflow's test in a virtual PC and showed a grey screen on a laptop (D-541). Klaus: "make the real-hardware boot a fixed step - the test needs to be run by me, so I would test on at least one device and confirm before we publish."
  - *Two runs* of `local-table-packages`. The first builds and tests the installers and the stick, publishes nothing, and keeps the commit they were built from as the artifact `tested-commits` (only when every job passed and the stick is from the packages' commit). The second, with `publish`, builds nothing: it takes `from_run` (that run's number) and `stick_confirmed` (who started the stick on which computer, and when), refuses without either, checks that the run is one of this workflow, succeeded and has `tested-commits`, downloads its files and publishes them. Before, *publish* built and published in one run, with no place for a person.
  - *Why not an approval on a job* (a GitHub environment with a reviewer): it needs a repository setting, and an environment that is named in the workflow but not set up lets the job through without asking. This way the gate is in the workflow itself and tested (`tests/ci-scripts.test.ts`).
  - *The installers* wait with the stick: they are published together, with one checksum file (D-416).
  - *What to look at* on the computer is in `docs/install/usb-stick.md` (*Before a stick is published*): the boot menu's picture, the starting page and the board, the memory, a Wi-Fi and a phone, a second start, the end.
- **D-543 · 2026-12-30 · Klaus** — **A slow stick says that it is starting, and reads itself into memory where there is memory to spare.** Klaus: "It is OK when the stick is slower, but we should try to keep the user informed that something is happening. I also noted slower loading times for games"; and: "We will NOT offer installation on a local HDD as we don't want to toch the PC. But we could consider a RAM disk if the hosting PC has sufficient RAM? You could add some measurements about the hardware that is used to the logging and we can experiment with that idea?"
  - *The cover says it:* "Game Table is starting" with three moving dots, drawn by the cover itself (dots for letters; no font and no browser is needed, so it shows exactly when the browser does not). Below it, what the session writes to a file: after 40 s that a slow stick can take minutes, each new start of the browser by the watchdog (D-541), and at the end, lasting, that the browser did not start and what to do. With words the cover stays up to 7 minutes instead of 45 s, and leaves two rows of pixels to the browser so that a covered browser keeps drawing.
  - *Memory, not a RAM disk:* `/usr/lib/game-table-iso/warm` reads the stick's packed system and the table's games once, 30 s after the board is up, at the lowest priority. The kernel keeps what was read and gives it back when programs need memory, which a RAM disk would not; nothing is copied, and the computer's disks stay untouched. Only when 3 GB stay free afterwards (Klaus assumed 12 to 16 GB for the table; it uses far less, and the stick is about 2 GB, so a computer with 8 GB gains too). `GAME_TABLE_WARM=off` switches it off.
  - *Measured:* the session's log has the computer's memory, what was read, how long and how fast; the diagnostics (D-540) have the model, the processor, the memory, the USB port's speed and a 32 MB read straight from the stick.
  - **Not known:** how much faster games open with it, and how long the reading takes on the Samsung laptop's stick. Both come from the logs of the next start there; the reserve is a first guess to be adjusted with them.
- **D-544 · 2026-12-30 · Klaus** — **The USB stick says that it restarts and that it still writes, and carries only games that need nothing else.** Klaus, after the first good start on the Samsung laptop: "We might want to put out a notice 'the host will restart after USB stick preparations'"; at the end "the screen goes dark quickly. But the USB stick had the blinking lights for a while (15+ seconds) … show a notice 'please wait' if that is possible at all"; and "we should remove the GE150 PRO and synth from the preinstalled games: this can be loaded once we have networking? Or we add smartbox as well, for consistency."
  - *Notices on the text screen* (`/usr/lib/game-table-iso/notice`), as there is no window then: at the first start "Preparing the stick … The computer restarts by itself", then "The stick is ready. The computer restarts now." for eight seconds, with what to do when Windows starts instead; and once the board has gone, "Game Table is switching off. The stick is still being written to." (or "restarting"), from a unit that is stopped after the display manager. The stick's test looks for both.
  - *Nothing else on that screen:* an HP laptop showed eleven lines of "ACPI BIOS Error (bug)" above ours, its firmware's own harmless faults, and Klaus sent a photo of them. Kernel lines below "critical" no longer go to the screen (`loglevel=3`), nor the memory script's log lines; both are in the journal.
  - *Games:* the image has the built-in games, extra-games and minor-games. FM-1 Synth, GE150 Pro and Smart Box, which was missing, come with the first start that has the internet, and stay on the stick. Sticks already written get Smart Box with their next update of the platform, as the list comes with it (D-502).
  - *The start on a real computer* (D-542) has fixed steps, which Klaus named: the picture, the restart, the lobby, network and game key, the private games, and a second start with both still there. Each stick's result is written into a table in the guide.
  - *The key for a darker screen* did nothing on the HP, and never could anywhere: the lowest brightness was given to `brightnessctl` in a form it takes for a command. Louder, softer, mute and brighter worked.
  - *The dots* on the starting cover are only a sign of life. Real progress is on the starting page.
  - **Not known:** whether every graphics driver shows the text screen in time at the end; to be seen on the laptop.
- **D-545 · 2026-12-30 · Klaus** — **The USB stick can be published alone.** Klaus started the stick of run 52790448264 on the Samsung laptop, and it reached the board: "you should publish this ISO because the current one is not working. We can update again later." Publishing took only a run with all packages (D-542), and that run had built the stick only. Now *publish* with os *usb-stick* replaces the image on the release with the one of a run that built and tested it; the run's number and the confirmation of a start on a real computer are asked for as before. The installers there stay; the checksums are written anew and the release's text names the stick's commit when it is newer.
- **D-546 · 2026-12-30 · Claude** — **The stick's browser works in the computer's memory.** The logs of Klaus's test (D-545, read off the stick by Cluster) explain the grey screen of D-541. At the first start the browser hung again; the watchdog started it anew after 150 s, and it came two seconds later. In that time the stick could hardly be written to: the diagnostics, a small text file, took 31 s, and 0.5 s two minutes later. Chromium's own helpers gave up "after 15 seconds with no connection" to a browser that was waiting for its files on the stick. Reading is not the problem (897 MB in 7 s).
  - *Its folder is in `/tmp`,* which is memory. At the start `browser-memory load` brings what is kept on the stick, at the end `game-table-browser.service` writes it back, once the browser has gone: settings, cookies, and what pages keep (the synth's memory, the board's choices). No caches, no history. The place on the stick is the same as before.
  - *The table's folder with all games* is in `/tmp` too (`GAME_TABLE_GAMES_FOLDER`). The starter writes it anew at every start, and on an HP ENVY, the second laptop, where the browser hung at the first start as well (it came after 153 s), that copy alone took 52 s. It is probably most of what the stick was busy with.
  - *The price:* a computer that loses its power without a shutdown forgets what pages kept since the start. The table's own data is not in the browser and is written as before.
  - *The watchdog* stays, and now acts after 90 s instead of 150 s.
  - *The cover* goes 1.2 s after the page says it is drawn: with the faster browser the stick's test caught its first picture on the screen in pieces, white between them.
  - **Not known:** whether anything else waits for a stalled stick at a first start. The next stick's logs will show it.
- **D-547 · 2026-12-30 · Klaus** — **Two fingers on a trackpad move the lobby's big picture too.** Klaus, on a laptop with the USB stick: the line of games "will scroll when I do a 2-finger swipe, but it will not scroll in the big game hero image. I need to click drag … it's an inconsistency between those two scrolling methods". Two fingers sideways over the picture now do what a finger on the screen does (D-512): it follows, a quarter of the way brings the next game or the one before, less goes back. One move brings one game, however long the trackpad runs on. Up and down does nothing there, as before.
- **D-548 · 2026-12-30 · Klaus** — **Boards are made for Full HD and 16:9; vectors where possible, pictures as they are.** An HP laptop with a screen of 2560 × 1600 looked sharper than one with Full HD, as the board is drawn at the screen's size: text and vectors are sharp, pictures are enlarged, and a strip stays empty above and below. Klaus: "leave both as they are. We are targeting Full HD, and the 16:9 aspect ratio. When possible, we should use vector SVG graphics to take advantage of the higher resolution, but images stay as they are." A 4K touch screen with a stronger PC may come one day: "for now we don't need to support higher fidelity". Looking through the existing games for what a higher resolution needs waits until then, too. The developer guide says it; the lobby's pictures (D-509) keep the sizes asked for.
- **D-549 · 2026-12-30 · Claude** — **The guitar pedals on the USB stick.** Klaus asked where Smart Box stands on the stick. Its game was missing there and comes with the network from now on (D-544); its pedal is a USB MIDI device, which Linux gives to the board's user by itself. The GE150 Pro's game was there, but its pedal could never connect: it is a HID device, and Linux needs a rule for it, which that game's README names and the image did not have. The image now has the rule, and a policy for Chromium so that the board doesn't ask which device to use at each start. The session's log also says the screen's size.
  - **Not tried:** either pedal on a stick; there is none in the virtual PC. To be tried with the real ones.
- **D-550 · 2026-12-30 · Klaus** — **Two fingers move the page the way one finger does, on the Samsung too.** Klaus: dragging with one finger "grabs" the page, but two fingers up move the scrollbar to the top, "so this is opposite of the one-finger". D-506 had turned the touchpad's direction, and the X server's log shows the option on. The same touchpad is there twice, though, as *Touchpad* and as *Mouse*, and only the first was turned. Both are now (a mouse on USB or Bluetooth stays as it is), and the session's log lists the pointers with their direction.
  - Not turned in the lobby: on a Mac or in Windows the direction is right already, and there it would become wrong.
  - Klaus tried it on the Samsung the same day: the direction is right now, sideways as well as up and down (sideways it moves fast, which may stay).
- **D-551 · 2026-12-30 · Klaus** — **The notice of a local table says how many games are here, not where each came from.** Klaus, on the USB stick without a network: "The last shot is a bit confusing. These games are already there. They are updated, but so are the build in games (?)" Right on both: it said "Games downloaded from GitHub when this table started" of games that came with the stick, and left out the built-in ones, which are kept up to date the same way (D-502). With a game key it had grown to nine paragraphs. Now: no service, so no remote players; the number of games on this computer, and that a start with the internet looks for newer versions. The list with the versions unfolds with a tap; a branch is named only when it isn't *production*. Tables run from checkouts, or with the service, say what they said before (D-251, D-289).
- **D-552 · 2026-12-30 · Klaus** — **A video of a whole match of Leeward, with commentary, and an article about it on 31 December.** Klaus wanted "a kind of sports announcer type of voiceover", "not … overly sensational, more fact base, but with some engagement", with the rules explained for people who don't know the game, the players' last flags and some awards. A match of four AI players, chosen from 900 simulated ones and recorded off screen; https://youtu.be/YgQ2HXuFt4E, the third video on the game's page, without a card at its end ("We do not do a YouTube card"). Its article follows the game's announcement by a day, and "shoot the rest to the next slot": Tic-Tac-Toe goes to 4 January, Orbit Burn's study to the 5th, the simulations to the 7th, Hold'em to the 8th, the card decks to the 11th, Four in a Row to the 12th, and Leeward's number of players to the 14th. None of them was out yet, so their ids moved with the days.
- **D-553 · 2026-12-30 · Klaus** — **A page with the ways to set up a table, and one article about it.** After reading the guide (`docs/screens-and-remote-play.md`), Klaus asked for "a news article about the different configurations, and that should refer to a page on the website that has a shorter version of what we have on GitHub". The page is `/screens`: five ways (everybody around one screen, the board on a tablet, a phone from anywhere, a friend who plays from afar, a friend who looks on) and all of them at once, each with a drawing, what to tap and whether it needs a game service. The drawings are SVG in the page (D-548). It is linked from the foot of every page, not from the top bar. One article instead of the two planned before; it comes "at the end of the current lineup", on 15 January.
- **D-554 · 2026-12-30 · Klaus** — **Match videos with commentary for Copper Pipes and Lights On, too.** After Leeward's (D-552) Klaus asked for "a similar gameplay video for copper pipes … 4 players, and full game", "also … one for lights on", and to "install the videos in the game pages as well". Both are made the same way: a game of AI players, chosen among some 7 000 simulated ones for its ending, recorded move by move, with the same two commentators, who explain the rules as they come up. Copper Pipes: https://youtu.be/9J8blBodSqc, the second video on its page. Lights On: https://youtu.be/Iq3e5jkBL_w, the third; five players there, so that two of them are stargazers, and the commentators don't know who. No card at the end of either.
- **D-555 · 2026-12-30 · Klaus** — **Match videos for Orbit Burn and Nebula Express as well.** Made like Copper Pipes' and Lights On's (D-554), each the third video on its game's page. Orbit Burn: https://youtu.be/WurSKieK65c, a race of four over two laps; Klaus wanted "the option with cards replenish. And explain the cards", so the film stops at every modifier card that is played, and names the two that were not. Nebula Express: https://youtu.be/0hDpkBniQ6s, a game of three on the map made for three players, ten rounds. No card at the end of either.
- **D-556 · 2026-12-30 · Klaus** — **The page with the ways to set up a table is linked where people ask for it.** `/screens` (D-553) was linked from the foot only. Klaus: "refer to the page with details" in the FAQ, "and add the the How it plays with a link saying 'details here'". So the home page's box about somebody who couldn't make it ends with *Details here*, and the FAQ has a question about the board on another screen and friends far away. The top menu stays as it is.
- **D-557 · 2026-12-30 · Klaus** — **The home page: a secret screen, and a tablet for the touch experience.** Under *Made for the room*, "Your phone is your own screen" is now "Your phone is your secret screen", in Klaus's words, and a fourth point, "Use a tablet for the touch experience", leads to the board on a tablet on `/screens` (D-553), besides the link in the box below it (D-556).
- **D-558 · 2026-12-30 · Klaus** — **A video of Leeward with tips instead of a match.** Klaus: "I really like Leeward, so I would like another video with 'advanced strategies and tips' … We don't need a continuous story, we can do chapters or sections." *Good to know* (https://youtu.be/eVEuPirtDTM, 2:41) shows eleven things most players only find out later, each in its own chapter, and is the fourth video on Leeward's page. A second one about strategy follows.
- **D-559 · 2026-12-30 · Klaus** — **A second Leeward video, about strategy.** Klaus: "We could also add some game strategy tips, such as merging islands and where to place lighthouses. This may possibly deserve it's own video?" *Playing to win* (https://youtu.be/ZI6bMpnMEts, 2:13) is the fifth video on Leeward's page. Its numbers come from 228 simulated games between AI players: on average a flag on a lighthouse brought 11.5 points, on a fishing ground 7.6, on an island 5.2 and on a bridge 4.3.
- **D-560 · 2026-12-30 · Klaus** — **"Details here" on the home page goes straight to the friend far away.** The note *Someone couldn't make it?* linked to the top of `/screens` (D-556). Klaus: "link the section 'details here' directly to … 'A friend plays from far away'". It now opens `/screens#remote-player`; the FAQ, which asks about both ways, keeps the whole page.
- **D-561 · 2026-12-31 · Klaus** — **Leeward: where the points come from, as an info chart and a news article.** Klaus: "where the points came from, and where the points from winners came from is actually interesting. I think I would like to make a news article about it", with "an info chart about the winning opportunities" like the one with the number of players, "at the end of our schedule". 4,000 simulated games (extra-games `docs/leeward-points.md`, E-330): islands bring the most points, but winners differ from the others by their lighthouses, 30 points against 15 with four players. The chart is the second picture on Leeward's page, below the first: a game's page may show several (`picture`, D-413). The article waits for 18 January 2027, after the last one planned. Leeward's question *Is there a best way to win?* had numbers from before the rules for fishing changed (E-309) and now has the new ones.
- **D-562 · 2026-12-31 · Klaus** — **People and AI players can be invited into a running game.** Klaus asked whether Roulette really let players join late, and for "some kind of invite dialogue": "remote players or local players or AI players can come and join during the game". Until now a phone that scanned the code got a free seat in a game with `dynamicPlayers`, but nothing on the board said so, and neither AI players nor invites were possible then. Now the table names the free seats (`openSeats`), and a game's board offers them with `ctx.invite(seat)`: a window of the platform brings in somebody at the table (QR code and digits), a remote player (an invite), a watcher, or an AI player with its character. Whoever comes in sits on the seat that was tapped. The game goes on meanwhile. The settings' *Invite* works in such a game, too. For any game with `dynamicPlayers`; Casino is the first to use it.
- **D-563 · 2026-12-31 · Klaus** — **Casino: a new roulette for eight, beside the old one.** Klaus: "The current game is boring and old compared to what we have now … a complete rethink". A built-in game of its own (`games/casino`), "so we can have both in parallel, eventually maybe retire roulette". What was decided from a playable sketch:
  - *Two looks, a switch in the game:* **Velvet**, a private salon on the Riviera in the sixties, and **Silver screen**, a night club in a film of the forties, black and white, where the players' chips are the only colour. Chosen before the game or in the board's settings at any time. No names, faces or music of real films.
  - *A test game at first* (Klaus: "go to main … with a test flag so that I can actually use it on the game table"): in main, but listed only on tables that show test games (`SHOW_TEST_GAMES=1`), until he has tried it on the big screen with touch.
  - *The wheel stays where it is* and has "a good spin". The ball's run is worked out beforehand (`assets/physics.js`): friction on the track, eight stops, frets, hops. The rules draw the number; runs are tried until one comes to rest there by itself, so nothing pushes the ball. Over thousands of runs no pocket is favoured (a test says so). The old wheel has deep pockets with high frets, metal numerals and an art deco inlay; that low pockets came later is documented, its ornaments are ours.
  - *Hands on the board, a yes on the phone* (Klaus): "yes, you can move the chips by drag and drop, so multiple at the same time … until you confirm on the phone that this is what you want to do". Chips are dragged or tapped from a player's tray onto the cloth, from bet to bet, and off again, by several hands at once. What a hand did waits in a pulsing ring, and the phone of the player whose chips they are asks *Move 50 from Black to Red?* Until the yes all stays as it was; at *No more bets* whatever has no yes goes back. So nobody can bet for another. A player may turn the question off for themselves. For the table it is a setting of three (Klaus): *Automatic* asks only when more than one person sits there (AI players and remote players don't count), *Yes* always, *No* never. At most eight questions of a player wait at a time (Klaus). A refused move is told in the player's own name field, with a soft sound of the look.
  - *The numbers on the cloth* are printed once, "as close as we can to the real world" (Klaus), and face as the board is turned; when people sit both north and south, every number twice, which no real table does. AI players don't count. The board's settings can also fix it: always north and south, always north, or always south.
  - *The cloth is as large as the table allows* (Klaus): the name cards stand close to the board's edge, the rim is narrow, and a number's field is 62 × 150 px.
  - *All bets of a European table* (one, two, three, four and six numbers, dozens, columns, even chances); the old game had no bets on lines.
  - *Whoever runs out* is lent half the starting points, taken off at the end, so that nobody only looks on. A setting.
  - *Sixteen guests for each look*, eight women and eight men, in evening dress or in the clothes of the forties. An AI player's picture suits its name and its character; people get one that suits theirs and may choose any that is free, on the phone.
  - *Eight characters for the AI players, no levels* (Klaus): nobody plays roulette better.
  - *The phone* bets, too, by a tap or by dragging a chip, and shows what the wheel did, everybody's points as a graph, and who won what. *Spin* stands at its top, always in view: it says yes to what is open from the board and that the player is ready. A tap on an own bet shows who is on that field and takes it back; a tap on any field of the board shows the same.
  - *No bets against each other* (Klaus: "I always win and I always lose … just confusing the board"): red with black, odd with even, low with high, all three dozens, all three columns. Real tables mostly take them; here they would only hide the others' chips. Taking back and moving is free until *No more bets*, as at a real table.
  - *What the spin brought* (Klaus) slides out from under the golden frame, beneath the chips of whoever sits there, over the wheel: every bet, or each player's result. Meanwhile the cloth looks back: "the current bets go away and the previous situation is revived … when the panel goes away, the bets that have been placed already come back". The game goes on unseen; a hand that reaches for chips, the last bets and the ball end the look back, and so does the next round when nobody touched the slip. A tapped line's chip comes to the top of its pile. The next spin waits while somebody reads; the slip has no *Next spin* of its own (Klaus). An arrow plays the spin again; the cross opens the next round. While the cloth looks back the name fields say what each player won or lost; a tapped line's chip gets a white ring if it won and a black one if not, and the player's name field lights up.
  - *The ball is the clock* (Klaus: "how are the rules in real games", "the ball itself is the clock"): bets are taken while the ball runs, for about eight seconds, as at a real table; then *No more bets* or *Rien ne va plus*, without a countdown. What has no yes by then is not bet, and the phone says so. The number is drawn when the bets close, never before.
  - *AI players take their time* (Klaus): up to ten seconds, one chip after the other, and now and then one is moved or taken back; faster when everybody else is ready or the ball runs. While people take their time one of them has second thoughts every few seconds, ever more seldom the longer it takes (Klaus: "from time to time, more often"). The system player never does, nor on the last spin those who go for the win.
  - *One chip for each player on a field* (Klaus), with all they bet there on it, whatever chips it was put down with. Piles of real chips, and a small tag with their sum, were tried: "too complicated … when we have so many players, too many numbers".
  - *A player's evening* slides out from under the frame after a tap on the portrait and faces that player: the points after each spin as a graph with a scale (Klaus), best spin, hits.
  - *The end of the evening* (Klaus): a panel from the right with the winner, everybody's points and what the house won or lost; it can be put away and called back, and leaves by itself when nobody touches it. Its title shows everybody's points after each spin in one graph, each in their colour (Klaus).
  - *An empty hand on the phone* (Klaus): the chosen chip can be put down again, so that a tap only looks.
  - *One orientation:* the slip, the note about a field and the wheel's middle turn with the board, also while they are open (Klaus: "let's rotate everything"). Players' cards face their players.
  - *Chips never jump* (Klaus): they stay under the finger as they were taken, glide on from where they are let go, gathering speed and slowing down, and glide back when they can't lie there. After a spin the wheel turns ever slower, about once round, and stands after some ten seconds.
  - *A hand on the wheel* (Klaus: "while this is illegal in the real game … just for fun, but moderate speed … physics"): while no ball runs, the ring with the numbers and pockets can be grabbed and pushed; it goes on as fast as the hand went, up to a moderate speed, and stands a few seconds later. The house shows with a sound that it doesn't like it. Only that board shows it, and it has nothing to do with the number.
  - *Music and the room* (Klaus: "for the theme we would like to have contemporary music or background effects … slower is better … it should be background, so volume not too high"): three slow pieces for each look, one fading into the next: cool jazz, a slow bossa nova and a saxophone for the sixties; a piano, a late dance and a violin for the forties, these in mono and narrow as on an old record; under them the voices of the room. The music quieter than the room, lower still while the ball runs, off with the table's sound; the board's settings have one volume for the music and one for the room, each also off (Klaus). All new pieces; one that resembled a known song was replaced.
  - *The last spin* (Klaus: "you can add this last spin, maybe not for all characters"): red or black, the system player, the high roller, the follower and the superstitious one go for the win: whoever is behind bets what overtakes the leader, each in their own way, and whoever leads bets the least. The number hunter and the wheel reader, who won most evenings without it, and the cautious one don't. In 5,000 simulated evenings of ten spins with all eight, each of the seven others wins 7 to 21 % (4 to 24 % before; 6 to 23 % in 2,100 evenings since they change their minds); the cautious one 1 %, but it hardly ever comes last.
  - The pictures, the music and the rooms' voices were made with Higgsfield; so was the wood under the rolling ball; the other sounds are made in the browser.
- **D-564 · 2026-12-31 · Klaus** — **The screensaver is silent.** Klaus: "When the screensaver kicks in, the sound should be 0 … and when the screensaver goes away, restore the sound." While the screensaver (D-298, D-435) shows, everything the board's page plays is silent, the platform's sounds and a game's own, Web Audio and `<audio>`; it fades out as the board does and is back at once with the first touch. The master volume of the screen (D-297) stays as it is set, also after a reload in between. A game doesn't notice: it plays on, unheard. Moves count as input, so no game is silenced while it is played; music that plays with nobody at the board or on a phone is, after the usual hour. *Implementation (Claude):* `hush()` in `board.js`, called when the screensaver comes and goes. Check: `scripts/e2e/screensaver.py`.
- **D-565 · 2026-12-31 · Claude** — **A game may say itself why a move on the board is refused.** `ctx.act(seat, name, payload, { quiet: true })` sends without the platform's toast; the game shows the reason where it belongs. Klaus wanted Casino's in the player's own name field, since a message in the middle of the board doesn't say whom it is for. Without the option all stays as it was. Also: in the board's settings a row of choices is never cut off by a long hint beside it.
- **D-566 · 2026-12-31 · Klaus** — **A second roulette picture for the desktop, in colour.** Klaus: "We already have a black and white one. Now I want a desktop that is colorful. It has the theme of the velvet theme." `game-table-roulette-velvet` shows the salon of Casino's look Velvet (D-563) just after everybody has left, red gloves and a white carnation still on the table, with the wheel in front and a calm curtain on the left for the icons. No people in it (Klaus, after a first one with five guests). As the others it is in `docs/install/wallpapers/`, on the website's page of desktop images, and among the screensaver's pictures. Its caption names no game while Casino is a test game. Made with Higgsfield.
- **D-567 · 2026-12-31 · Klaus** — **Approved social posts go out from GitHub, on a schedule.** Until now a timer on Claude's cloud computer sent them; a restart in the middle of the day lost it. Klaus agreed to a small scheduled job. `.github/workflows/social-posts.yml` runs a few times around 15:30, 17:30, 19:30 and 21:30 UTC and posts on Bluesky and Instagram what is approved and due, on each account that doesn't have it yet, up to twelve hours late. Nothing is posted without Klaus' approval: the list (`social/approved.json` on the branch `feat/social-posts`) holds approved posts only, with their time and both texts; the pictures are on `instagram-pictures`. The accounts' keys are the repository's secrets. *Implementation (Claude):* `scripts/social-post.ts`, `tests/social-post.test.ts`.
- **D-568 · 2026-12-31 · Klaus** — **Casino is on every table** (it was a test game, D-563), beside the old Roulette, after a last round of comments. Its page on the website and a news entry follow.
  - *The note about a field says who won.* While the cloth looks back, a tapped field shows for each bet what it brought: *won 350* or *lost*. "We know what came out of it … we should also show if it won or not." The phone says the same until the next round.
  - *A gentler start of the ball* ("I still think it's too fast in the beginning"): it is set going as by a hand and stays at about two thirds of the speed it had.
  - *One Spin* (Klaus): "the spin on the board, the spin on the phone, and the check mark should be all the same. It should initiate this countdown." Any of them sets the ball going, and everybody, also whoever tapped it, has the same eight seconds for last bets. Until now the phone and the tray said *I'm ready*, and with everybody ready the bets closed at once. The tray's check mark is a *Spin* now, and nobody is *ready* any more. If eight seconds turn out too long, a shortcut comes later. AI players alone have the wheel spun when all have bet.
  - *The wheel turns evenly* ("sometimes uneven when other graphics actions are … if we can give it higher priority"): the wheel, the ball and its shadow are layers of their own now, and their whole way is handed to the browser beforehand, so the graphics move them while the page is busy with chips and slips. On a page kept busy four fifths of the time the wheel gets 241 pictures in five seconds instead of 104, 17 ms apart, where it had pauses of 150 ms before.
- **D-569 · 2026-12-31 · Klaus** — **Casino's page on the website.** "Also prepare a new game page for it." The twenty-second public game, after Leeward in the lists, with its card, its place in the band of names, in the repository's list and among the games with AI players. For developers the page begins with what Klaus named: "the background music. And yeah, the smoothness of the wheel", and "how we protect the board movements … with the confirmation on the phone, but still the action is on the board". Ten or so pictures of a real evening in both looks, by the new recipe in `scripts/site_game_pages.py`. The old Roulette keeps its page. No video yet.
- **D-570 · 2026-12-31 · Klaus** — **Roulette moves to minor-games.** Klaus: 'now that we shipped Casino, we can move the original Roulette to "minor-games"'. As with Coin Flip (D-491):
  - *The game* is unchanged in [minor-games](https://github.com/klaushofrichter/minor-games) (M-007), which is released first. A table has it when minor-games is ticked for it; Casino is the roulette every table has. Its page stays on the website, under minor-games.
  - *The tests* keep a copy in `tests/games/`, since some fifty of them and several browser checks use it: a game for one to six where everybody plays at once, with timers and AI characters. No table, package or image gets it. Its rules tests went along; `tests/all-at-once.test.ts` keeps what the platform does.
  - Where the docs and scripts for a real table named it (the local Docker runbook, the guide's reference games), they name Casino.
- **D-571 · 2026-12-31 · Klaus** — **A one-minute video about Casino**, linked on its page: https://youtu.be/DRfDKwZBevI. Klaus: "Just a feature overview, and gameplay, including phone and board usage, and the winner with stats and awards", in the velvet look, "with a short reveal of the b/w at the end". A real evening of two people and six AI players, filmed from the board's and a phone's browser; the numbers of the first two spins were set for the film. The voice and the music are made with AI.
- **D-572 · 2026-12-31 · Klaus** — **The news in a new order, with Casino's announcement on 6 January.** Klaus: Texas Hold'em on the night train on the 5th, "the new Casino game announcement" on the 6th, the study of Orbit Burn's pilots on the 7th, the simulations on the 8th. None of the moved ones was out yet, so their addresses take the new days, too. The announcement also says where the smaller Roulette went (D-570).
- **D-573 · 2026-12-31 · Klaus** — **A case study of Casino's making, with the times.** Klaus: "Put this timeline, specifically the durations into a doc and create an Infograph. We can store it in GitHub in docs as case study for a new game development." It is [`docs/case-studies/casino.md`](case-studies/casino.md), with its picture and the script that draws it. It says which times are measured and which are estimated.
- **D-574 · 2027-01-01 · Klaus** — **Casino's slip has the standings, too.** Klaus: "where we have the results and the bets after a spin, I would like to add a third option, which is standings, which would be the ranking of the people after the spin in terms of money they have." Everybody by their points, without what the house lent and with what lies on the cloth again by now, as at the evening's end; players with the same points share a place. Under the name: how many places up or down since the spin before, and what the spin brought. A tap shows the player's bets, as in the results. The slip keeps its width ("a little bit wider when needed" was allowed): wider it would cover *Spin*.
  - *Every Spin does the same* (Klaus asked to check): the wheel's, the tray's and the phone's. Last bets at once, *No more bets* after 8 seconds, the number after 22; measured on a table in both looks, and a test holds it.
  - *The look can be changed when the evening is over, too* (Klaus: "I can't change between velvet and silver screen … why?"). It is part of the game, which the phones share, and the table takes no moves after a game's end. What is chosen then is this board's, and the next game begins with it.
- **D-575 · 2027-01-01 · Klaus** — **The computer page stays where one is.** Klaus, testing the USB stick: after *Type it on a phone* "it scrolls towards the top of the screen, and I need to scroll down to see the QR code. Ideally, the QR code is immediately visible". The page is long, and every form led back to its top. Now each leads back to its own part, where its answer stands, and the phone's button to the QR code. The page is part of the stick's image, so it comes with the next one; the installers' page for a game key does the same. Check: `scripts/e2e/computer_page.py`.
- **D-576 · 2027-01-01 · Klaus** — **Casino's panels end at the frame's rim.** Klaus, with a photo of the corner: "the stacking order of this panel … is not right. There is 1 pixel too much to overlapped from the board". The frame still curves where the slip's corner is, so the corner lay on its bright rim, and further down two pixels of felt showed between them. What slides out is now cut to the felt's own outline. Shifted in for a player at the east side, the evening's panel covers the cloth's edge, of which a thin line had shown.
- **D-577 · 2027-01-01 · Klaus** — **In Casino one thing at a time is chosen.** Klaus: "when we tap on the board and there was a prior selection from the panel, it should go away … so that there's not two selections on the board at the same time". A tap on a field takes off what was tapped in the slip, its chips' rings, the numbers and the player's light; a tap in the slip puts the field's note away, as before.
- **D-578 · 2027-01-01 · Klaus** — **Six more guests in each of Casino's looks.** Klaus: "I would like to see more ethnic characters, so non-white, so at least 4, maybe 6 additional each". Three women and three men for each look, from Africa, Asia, Polynesia and Mexico by their looks, between twenty-five and seventy, dressed as well as the others. They are the second picture of six characters, two of which half of the names get, so they sit down as AI players as often as the first ones; the phone offers all twenty-two. Invented people, like nobody known; made with Higgsfield.
- **D-579 · 2027-01-01 · Klaus** — **Make room asks before a person goes.** Klaus: "If you remove an AI player, that should be going just like this. If you remove a real player, remote or local on the game, I would like to see a confirmation dialog." In the window *Make room for …* (D-282) *Remove* of a person at the table asks, as the window beside a name does, and says that the phone has to scan the code again; *Make a watcher* of a remote player asks, and says that they keep watching. AI players go at once.
- **D-580 · 2027-01-01 · Claude** — **A phone may type its name while a seat waits for somebody.** Found in a review of the whole repository: with every seat taken, a phone saw *No free seat* and no name field, so whoever had left a game (D-172), or had an AI player in their seat (D-222), could not come back with their name as they are told to. `GET /j/{code}/seat` now answers `{free: true, held: true}` then, and another name is refused under the field. After the game's end, too, whoever left it joins with their name as long as their place is kept.
- **D-581 · 2027-01-01 · Claude** — **The Windows script, too, uses the newer one of two copies of a game.** Found in the same review: `scripts/windows/game-table.ps1` took a game that is in two repositories from the later one, so its tables played the older Chess of extra-games instead of the built-in one (D-532). It follows D-502 now, as the packages' starter, `local-table.sh` and the tables do.
- **D-582 · 2027-01-01 · Klaus** — **Simplified after the third review.** Klaus: "a full repository /code-review and /simplify on the games-service and all games repositories". Behaviour stays, but for one fault found on the way: the exchange window and the one for a free seat say a game's note about its AI players again (Chess has one). Facts that were written twice live once: Casino's characters, pictures and times (`assets/table.js`), Chess's clock text, how the pictures' sizes are read (`packages/protocol/src/picture-size.ts`), the list of public repositories. A start without the internet no longer waits six seconds for nothing after each repository's last try, and the way Casino's ball takes is found in a third of the time.
- **D-583 · 2027-01-02 · Klaus** — **After a spin in Casino the chips stay and say who won, and go once.** Klaus: "all the chips are taken away from the cloth, but then they are put back on the cloth and we show the results. I think this taking away and put back is confusing. Can we keep it out there and take them all away when the results are in? And somehow I think we need to show who won." When the ball lies, nothing moves: chips that won glow and lie a little apart, so that everybody's colour is seen; those that lost are pale. What a field pays is said once at the field ("1 : 1", as the cloth prints it), however many chips lie there ("So what we do when multiple chips are on one field on the cloth and they all win"); what a player won or lost in all is in the name field. Whoever won most has a gold frame, and the signs say "Mia wins 350", "Mia and Otto win 350", or "The house wins" when nobody is ahead. When the slip is put away, somebody takes a chip or the next round begins, everything goes at once: what is lost to the bank, the rest to its players with what it won. The look back later, from the tab, is as before: the last spin's chips come and go.
- **D-584 · 2027-01-02 · Klaus** — **In Casino the house wins the evening when nobody is ahead.** Klaus: "if there is no one above water and the house wins everything, we shouldn't declare the least loser a winner. We'd say there's no winner, the house wins." A winner has more points than everybody had at the start (without what the house lent). Else nobody has the badge: the panel says "The house wins tonight" and how much, then everybody in their order, with four sinking tones and no rain of chips; *Awards & Results* says it, too, and the highlights have no winner. The rules decide it (`winnersOf`), and the board shows what they say.
- **D-585 · 2027-01-02 · Klaus** — **The local address's QR code in every window with a code to join; two faults on phones.** Klaus, adding a player during Casino: in the lobby a tap on the local address shows its QR code, and "it should happen here as well". It does now wherever the board shows a code to join, in any game: the window of a free seat (D-562), *Show join code* and an exchange for somebody at the table, which has an address of its own (`/qr.svg?local&exchange`). ✕, a tap or Escape close the code, and the window stays. A game has nothing to do for it. And:
  - *The pictures to choose from follow the look.* Casino's "Who are you tonight?" kept the old look's pictures when the look was switched while it was open.
  - *The phone said "not connected" and stayed at it.* The message of a tap without a connection goes after three seconds, but not if the phone had connected again meanwhile. It goes then, too, at once with the connection, and it says "No connection to the table just now. Trying again…".
- **D-586 · 2027-01-02 · Klaus** — **AI players can be removed from a running game, if the game allows it.** Klaus: "When we can add players dynamically during the game, we also might want to remove players during the game. And I think the place to do it is in settings", and not for people at the table or remote ones, "because they can remove themselves through the phone". And: "that should be a conscious decision of the game, because maybe the player has some cards, some assets, or you need 4 players … These are maybe 2 different things." So:
  - *A choice of its own.* `removablePlayers` in the manifest, `false` unless the game says otherwise, apart from `dynamicPlayers` (joining). The game's `onSeatLeft` takes the seat out of its state; without it nothing is offered, and never below what `players` allows.
  - *Where.* Settings › Players › the AI player's name: *Remove*, below the exchanges. At once, without a question, as in *Make room* (D-579). The seat is free then, and can be taken again in a game with `dynamicPlayers`.
  - *Casino allows it.* The player goes with the chips on the cloth, and its spins leave the standings and the graphs; the house keeps what it won or lost against it. Nobody waits for it.
  - The log has a new input, `seatLeft`, which replays as the others do. Older tables ignore the manifest's field.
- **D-587 · 2027-01-02 · Klaus** — **An article about players who come and go.** Klaus: adding and removing players "is a special function of the game", so "write up an article in GitHub first that explains what this means … and what the game needs to do to allow that. And we might make a news article out of that." It is [`docs/developers/players-come-and-go.md`](developers/players-come-and-go.md), linked from the developer guide and from Casino's page, among its points for developers.
- **D-588 · 2027-01-02 · Klaus** — **The panel at a seat says why nobody is there, also at several seats at once.** A person who leaves a game on their phone keeps the seat waiting, also in a game that could free it ("Keep the seat waiting", Klaus), "so that the players on the board can decide to replace this player … It is disruptive, but I think that is ok". The panel names the reason: *left the game*, at once, or *connection lost*, after 15 seconds (it said "is away"). The seat's name plate says "Left the game", too, where it said "Reconnecting…" (`players[].left`). Each seat has its own panel; with more than one they stand straight before their seats, so that none covers another, even with all eight players gone.
- **D-589 · 2027-01-02 · Klaus** — **AI models find the article on players who come and go, and it becomes news.** Klaus: "make this article part of the llms.txt, or otherwise make sure that LLMs find it when needed. Lets also make a news article out of it, to be posted at the next free slot, including social media."
  - *For AI models:* `llms.txt` says when to read it and links it, `llms-full.txt` contains it, and the website serves it as `/docs/players-come-and-go` and `.md`. The index's key rule that a running game always keeps all its players was out of date and names the two exceptions now.
  - *News:* on 13 January, the next weekday without an entry, for players first, with the article on GitHub as "developer interest". Its picture, a salon where one guest arrives and one leaves while the others play on, is AI generated.
- **D-590 · 2027-01-02 · Klaus** — **The picture of the players who come and go shows Casino's own guests.** Klaus: "We want to show diversity … do another with more, possibly reusing headshots that we already have." Eight of the characters a player can be in Casino's velvet look (D-578) sit at the table, get up or sit down. It is the picture of the news entry, of its posts, and at the top of the article. AI generated, like the portraits.
- **D-591 · 2027-01-02 · Klaus** — **Seven pieces of music for each of Casino's looks, in a random order.** There were three, each two minutes long, always in the same order, so each came back after six minutes. Klaus: "add four more tracks for each look, and pick a random order. The styles are good, low intensity, calm, subdued." New in the salon: a guitar, a vibraphone, a piano trio and a flute; in the night club a clarinet, a cello, a waltz and a muted trumpet, in mono and narrow as the others there. As loud as the first ones, and the livelier four evened out. The order is drawn anew each time all have been heard; none comes again before that, nor twice in a row. AI generated.
