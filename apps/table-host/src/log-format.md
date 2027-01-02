# Game Table log

This zip is the complete record of one game, or of one AI-only simulation run, on a Game Table
(https://github.com/klaushofrichter/games-service). It is written to be read without the platform: to find out what
happened in a game, why a rule misbehaved, or why an AI made a move.

## Files

| File | What it is |
| --- | --- |
| `README.md` | This description. |
| `run.json` | Metadata: which game and version, which table, when, who played, settings, how it ended, counts, verification. |
| `game-001.jsonl` | Every record of game 1, one JSON object per line, in order. A simulation has `game-002.jsonl` and so on. |
| `game-001.state.json` | The game's complete state when the log ended (the rules' own state object). Absent if it could not be rebuilt. |
| `game-001.moves.jsonl` | The move list: every record of game 1 as a readable row, player moves numbered (see *Moves* below). Absent in simulations. |

## run.json

- `format`: `gametable-log/3` (the log format, as in the `start` record's `logFormat`). `kind`: `game` (people at the
  table) or `simulation` (AI players only).
- `id`, `tableName`, `tableId` (null without the service), `platform` (`version` of the table software, `protocol`).
- `gameId`, `gameName`, `gameVersion`, and `gameSource` for a game from another repository (repository, commit, bundle).
- `startedAt`, `endedAt` (ISO 8601, UTC), `durationMs`, `timeZone` of the table (for local times of day).
- `settings`: the game's settings, as the rules received them. `seed`: the simulation's seed (each game's own seed is
  in its `start` record).
- `developer`: present only when a developer setting was on when the game started, e.g. `allowNoLocalPlayer` (the game
  could start without a player at the table: remote and AI players only, or AI players only).
- `players`: `seat`, `name`, `kind` (`human` or `ai`), `location` (`local` at the table, `remote` over the internet,
  null for AI players) and `aiOptions` (AI players' level, character and similar).
- `endReason` (one game) or `endReasons` (a simulation: how many games ended each way): `finished` (the game ended by
  its rules), `terminated` (ended from the lobby, saved and exited, or stopped by the simulation), `interrupted` (the
  table stopped during the game; the log was closed at its next start). `result`: the end-of-game text.
- `counts`: `intents` (moves sent, accepted or not), `rejected` (moves the rules refused), `timers` (timer firings),
  `errors` (exceptions thrown by the game's code), and `quiet` (quiet intents, accepted or not; only when there were any).
- `verify`: the log was replayed after the game: `checked` games, `ok` games that replayed to the same final state,
  `failed` (game numbers that did not), or `skipped` with the reason. A failure means the rules are not deterministic
  (randomness or the clock used outside `ctx.random()`), or the log is incomplete.

## Records (`game-NNN.jsonl`)

Every record has `t` (its type) and `at` (milliseconds: epoch time in a played game, virtual time from 0 in a
simulation). Inputs (`intent`, `timer`, `seatJoined`, `seatChanged`, `seatLeft`) also have `gt`: the game time the rules saw, ms
since the start with paused time left out, and the time the board showed an AI player's move before the phones got it (D-396; games use it for clocks; replay uses it). Seats are numbers from 0; the `start` record maps them to players, and `run.json` lists the players.

- `start`: `logFormat` (3: the format described here), `gameId`, `version`, `seed` (all randomness in the rules comes from it), `settings`, `seats` (`seat`,
  `playerId`, `name`, `kind`, `edge` of the board), `aiOptions` per seat, `simulation`.
- `intent`: a move. `seat`, `by` (`human` from a phone, `board` by touching the board, `ai`), `intent` (`name`,
  `payload`), `accepted`. A refused move has `reason`. An accepted one has `events` (what the game announced, e.g. a
  die roll, for animations and sounds). AI moves may carry `ai`: `ms` thinking time, `fallback` (the game's quick move
  was played because the AI ran out of time or failed), `worker`, `error`. A move the rules threw on has `error`
  (`message`, `stack`) and `accepted: false`; the game went on without it. `quiet: true` marks a quiet intent (D-403):
  one of the game's `quietIntents`, the player telling the game what they are doing (a piece picked and turned, a lamp
  lit) without a move. It is an input like any intent, but not a move: the statistics leave it out, and the move list
  shows it without a number. Several in a row of the same name from the same seat may have left only the last one's
  record: the table let it take the place of the one before when, replayed alone from the state before that one, it
  gives the same state, with no randomness and no timers in either; so replay is exact.
- `timer`: a timer the game set fired (`id`), with `events`, or `error`.
- `seatJoined`: a player took a seat during the game (`seat` as in `start`, `aiOptions` when it is an AI player). People never leave a
  running game: who plays a seat is exchanged instead (`seatChanged`).
- `seatLeft`: an AI player was taken out of the game on the board (D-586; `seat` as in `start`), with the game's
  `events` (its `onSeatLeft`) or `error`. The seat is free; somebody else may take it later (`seatJoined`).
- `seatChanged`: another player took over a seat (D-159, the board's exchange): `seat` as in `start` with the new
  player's `playerId`, `name` and `kind`, `aiOptions` when the new player is an AI, and the game's `events` (its
  `onSeatChanged`) or `error`. The seat's cards and score stay.
- `aiOptions`: an AI player's options changed during the game (`seat`, `aiOptions`), from its next move. Not an input.
- `error`: an exception in the game's code outside a move, e.g. while drawing a player's view (`where`: `view`,
  `boardView`, `isOver`, `canContinueWithout`; `seat` if it was one player's view). Only the first 20 are recorded; `counts.errors` has all.
- `disconnected`: a player's phone went away (`seat`); `waiting` is the game's text when it could not go on without
  them (the game was paused until they were back). `reconnected`: the phone came back. Not inputs; replay skips them.
- `delivered`: a player's phone (`seat`) got the game's updates it was held back for while the table's board showed
  them (D-143, D-395): from then the player had the move in front of them. Written only when something was held. Not
  an input; replay skips it, and the move list has no row for it. The statistics time moves with it and with
  `disconnected`/`reconnected`.
- `pause`: the game stood still, `reason` `ai` (an AI player, `seat`, ran over its time), `player` (waiting for a player
  who went away) or `exchange` (the board's exchange window was open, D-352). `resume`: it went on, `reason` `ai` (the
  AI answered), `playNow` (the AI's quick move was played), `player` (everyone is back) or `exchange` (the exchange
  window was closed). Not inputs; replay skips them. Logs from before D-431 can also have `reason` `cloud` (the
  connection to the service was lost, and back for the `resume`): a running game no longer pauses for the service.
- `snapshot`: the complete state after `inputs` accepted inputs, quiet intents not counted (only if the table was set to take snapshots).
- `end`: `reason` as above, `summary` (`text` and `highlights`, the game's own result; null when interrupted) and
  `stateHash` (a fingerprint of the final state; null if it could not be rebuilt).

## Reading a log

The state after any record can be rebuilt exactly: start the game's rules with the `start` record's seed, settings
and seats, and feed the `intent`, `timer`, `seatJoined`, `seatChanged` and `seatLeft` records in order (the refused ones too). The
table does this to verify every log. To understand a game without the rules, follow the records: who moved what, what
was refused and why, which events followed, and compare with `game-NNN.state.json` at the end.

**Older logs.** A log whose `start` record has no `logFormat` (run.json `gametable-log/1` or `/2`) was written before
the log change of 30 November 2026. Its records may differ from this description (inputs without `gt`, `seatLeft` and
`aiTakeover` records); the table keeps it as a file, but no longer replays, verifies or shows it move by move.

## Moves (`game-NNN.moves.jsonl`)

The same game as rows a person or an LLM can follow, one JSON object per line, as the table's Game Viewer shows it.
**Player moves are numbered from 1** (`n`), refused ones too, in the order they were sent: "move 43" means the row with
`n: 43`. Every other record (a quiet intent, a timer, a player joining or taking over a seat, a pause) is a row with `n: null` between the moves.
Each row has:

- `line`: the record's line in `game-NNN.jsonl` (the `start` record is line 1), to find the raw record.
- `kind`: `move`, `quiet` (a quiet intent: not a move), `timer`, `seatJoined`, `seatChanged`, `seatLeft`, `disconnected`, `reconnected`, `aiOptions`, `pause`, `resume`, `error`,
  `snapshot`, `start`, `end`, or `gap`: no record for at least two minutes without a pause to explain it (its `line` is
  the record after the silence).
- `at` (as in the record) and `t` (milliseconds since the start); `seat` and `player` (name); for moves `by`, `intent`,
  `accepted`, `reason`, `ai` as in the record; `error` (the message) if the rules threw; `events` (how many).
- `text`: what happened, in words. Games describe their own steps (`flags` has `described`); otherwise it is a generic
  line made from the record.
- `columns`: game-specific values for the viewer's columns (e.g. round, die, card), `details`: more from the game.
- `steps`: what happened within this row for other players or by the rules alone, e.g. a coin flipped once everyone
  had guessed, a move a turn timer made, a forced move; `auto: true` marks a move nobody chose.
- `flags`: `rejected` (refused), `error`, `fallback` (an AI's quick move), `auto` (the rules moved by themselves).

`node scripts/game-log.ts <zip> move 43` in the games-service repository prints a move in full, with the state before
and after it rebuilt by replay (`moves 40-45` for a range, `info` for an overview).
