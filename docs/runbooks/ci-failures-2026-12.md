# Failed CI checks, 18 November to 2 December 2026

Klaus: "fewer failed runs: list every failed check of the last two weeks, sorted into real bugs and flaky tests, and
fix the flaky ones the way we did today, with a root cause and a test, not more retries." The week before this list,
11 release check runs failed, each costing a full re-run.

## How it was collected

The list covers the Game Table repositories games-service, extra-games, ge150pro-game, synth-game and the three
private game repositories.

1. Failed runs from `GET /repos/{owner}/{repo}/actions/runs?status=failure&created=>=2026-11-18` (paginated).
2. Runs that passed on a re-run (`run_attempt > 1`): their failed attempts come from `.../runs/{id}/attempts/{n}/jobs`.
3. Each failed job's log from `.../actions/jobs/{id}/logs`.
4. Each failure was then traced to the commit that changed it (see Class below).

Failures in the private repositories are named only as "a private game repository", without games or details.

The classes:

- **real bug:** fixed later in code.
- **flaky:** passed on re-run with no code change, or a timing race.
- **infrastructure:** runner, network, apt, registry or a third party's outage.
- **cancelled or superseded.**

In total there were 47 failed runs: 41 runs that ended failed, 5 failed first attempts of runs that passed on a re-run,
and 1 sharding run on 2 Dec.

| Class | Runs |
| --- | ---: |
| Real bug | 15 |
| Flaky | 23 |
| Infrastructure | 10 |

The sharding run of 2 Dec failed for two causes, one flaky and one infrastructure, and counts in both rows. Every flaky or infrastructure failure that can
still happen is fixed at its cause. The one latent real bug the list found, in a private game (row 37), is fixed in that repository.

## Every failure

Dates are UTC. "Release" is a release check: a `main` → `production` pull request, or the push to `production`.

| # | Date | Repository | Workflow / job | Branch or PR | Failing script or test: error | Class | Fixed by |
|--:|---|---|---|---|---|---|---|
| 1 | 11-18 | games-service | PR checks / e2e | `one-scroll-bar` | `board_deck.py:154` `assert #fullscreen-hint count == 0`: read at the instant of the tap | flaky | #409 waits for the hint to go |
| 2 | 11-21 | games-service | PR checks / e2e (×2 runs) | `freecell-site` | `website.py:63` "four built-in games": FreeCell made five | real bug | in the branch |
| 3 | 11-21 | games-service | PR checks / e2e | release #408 | `board_deck.py:176`: as row 1 | flaky | #409 |
| 4 | 11-21 | games-service | PR checks / e2e | `site-cards-timer` | `website.py:107` "Linea": the card round moved on before it was read | flaky | #413 reads it before the cards come into view |
| 5 | 11-21 | games-service | PR checks / codeql | `site-build-links` | `js/bad-tag-filter`, `js/incomplete-multi-character-sanitization` | real bug | in the branch |
| 6 | 11-22 | games-service | local-table-packages / test-macos (attempt 1) | `production` | smoke test: extra-games and synth-game "could not be downloaded (fetch failed)" | infrastructure (GitHub download) | passed on re-run; the starter already tries each download 3 times |
| 7 | 11-23 | games-service | PR checks / e2e | `refactor/simplify-3` | `board_deck.py:162` "Leave fullscreen" read before the settings were drawn anew | flaky | #440 waits for it |
| 8 | 11-23 | games-service | PR checks / codeql | `refactor/consolidate` | `js/bad-tag-filter` | real bug | in the branch |
| 9 | 11-23 | games-service | PR checks / test | `refactor/consolidate` | `extra-games.test.ts` CONSOLE_URL: "expected null to be 1" (a random port was another test's server) | flaky | #441 asks the system for a free port |
| 10 | 11-28 | games-service | PR checks / codeql (×3 runs) | `feat/amazon-tag` | `js/incomplete-multi-character-sanitization` (`<!--`) | real bug | in the branch |
| 11 | 11-28 | games-service | PR checks / e2e, Local Docker runbook | release | `play.py coinflip`: two spins, not three, after a fixed sleep | flaky | D-335 |
| 12 | 11-29 | games-service | PR checks / e2e | release | `game_data.py`: `ERR_CONNECTION_RESET` across its own restart | flaky | D-336 |
| 13 | 11-30 | games-service | PR checks / e2e | `feat/site-game-pages` | `game_data.py`: `ERR_SOCKET_NOT_CONNECTED` across its restart | flaky | D-345 |
| 14 | 11-30 | games-service | PR checks / e2e, Local Docker runbook | release | `play.py coinflip`: "timed out waiting for the third flip's spin" | flaky | D-354 (diagnostics); not seen since |
| 15 | 11-30 | games-service | PR checks / test | `site/refresh-game-rules` | `site-games.test.ts`: an external link not on the list | real bug | #500 |
| 16 | 11-30 | games-service | PR checks / test | `feat/table-retention` | `exchange-hold.test.ts`: `log.at(-1)` was the AI player's next move | flaky | in the branch (D-357): records found by kind |
| 17 | 12-01 | games-service | PR checks / e2e (attempt 1) | release #513 | `playwright install --with-deps`: apt connections timed out | infrastructure (apt) | D-363 |
| 18 | 12-01 | games-service | Deploy production / deploy (attempt 1) | `production` | `docker push`: "unknown blob" | infrastructure (registry) | **D-377**: each push is tried up to 3 times |
| 19 | 12-01 | games-service | PR checks / e2e (attempt 1) | release #517 | `playwright install --with-deps` timed out after 5 min (apt) | infrastructure (apt) | D-363 |
| 20 | 12-01 | games-service | local-table-packages / test-windows (×2 jobs) | `main` | game-key step: `exit $LASTEXITCODE` with the expected 3 | real bug (CI script) | D-364 |
| 21 | 12-02 | games-service | Build main / images (cloud), table-host cancelled | `main` | `docker/login-action`: ghcr.io "503 Service Unavailable" | infrastructure (registry) | **D-377**: the sign-in is tried up to 3 times |
| 22 | 12-02 | games-service | PR checks / e2e | release #536 | `picture_choice.py` "no wide bar on the window" | flaky | D-374 |
| 23 | 12-02 | games-service | PR checks / e2e | `fix/touchscroll-content` | `touch_scroll.py`: the thumb had no box (D-374's first version) | flaky | D-374 |
| 24 | 12-02 | games-service | PR checks / e2e (3/4) | `ci/e2e-shards` (#538) | `touch_scroll.py:68`: the thumb had no box right after the bar was measured | flaky | **D-377**; #538's 2 s wait is removed |
| 25 | 12-02 | games-service | PR checks / e2e (1/4) | `ci/e2e-shards` (#538) | apt: "Could not get lock /var/lib/dpkg/lock-frontend" (held by the previous attempt's `apt-get`, which `timeout` did not end) | infrastructure (apt) | #538 (`DPkg::Lock::Timeout`) |
| 26 | 11-23 | extra-games | PR checks / e2e | release | `last_card.py:256` "the hand is -3 px under the buttons": measured while it moved | flaky | #114 waits for what it reads |
| 27 | 11-23 | extra-games | PR checks / e2e | release | `chess.py:206` "Your move" read before the view | flaky | #114 |
| 28 | 11-23 | extra-games | PR checks / e2e | `fix/chess-check-wait` (#114) | `last_card.py:256` "-27 px under the buttons" | flaky | in that PR |
| 29 | 11-29 | extra-games | PR checks / e2e | `feat/skat` | `skat.py` "the small phone never announced a game": random deals | flaky | in the branch: a fixed seed (E-056) |
| 30 | 11-29 | extra-games | PR checks / e2e | `production` | `last_card.py` "the line does not light up with a card above it" | flaky | **E-080** |
| 31 | 11-30 | extra-games | PR checks / e2e (attempt 1) | `refactor/simplify` (#144) | as row 30 | flaky | E-069 (in part), **E-080** |
| 32 | 11-30 | extra-games | PR checks / test | release | `backgammon-host.test.ts` worker thread: "expected +0 to be 1" (a random game, 25 s deadline) | flaky | **E-080** |
| 33 | 11-30 | extra-games | PR checks / e2e | `feat/skat-last-hand` | `skat.py` Pass: "element is not stable / detached" | flaky | in the branch (the one-hand Skat check) |
| 34 | 12-01 | extra-games | PR checks / test | `fix/skat-final-wording` | `skat-hint.test.ts`: `hint.js` not rebuilt | real bug | in the branch |
| 35 | 12-01 | extra-games | PR checks / e2e | release | `last_card.py` "the dragged card's middle (340) is not above the line (184)", after E-069 | flaky | **E-080** |
| 36 | 12-01 | extra-games | PR checks / e2e | `production` | `playwright install --with-deps`: apt connections timed out | infrastructure (apt) | **E-080** (as D-363) |
| 37 | 11-23 | a private game repository | PR checks / e2e (weekly, games-service `main`) | `main` | layout rule: two choice buttons 35 px high, under 40 px; only in games that need that choice | real bug | that repository: the choice buttons are 40 px high, checked on every run |
| 38 | 11-30 | a private game repository | PR checks / codeql-scan | release | CodeQL `run-queries` killed (exit 137, out of memory on a self-hosted runner) | infrastructure (runner) | the repository's CodeQL memory and runner changes |
| 39 | 11-30 | another private game repository | PR checks / codeql-scan | release | as row 38 | infrastructure (runner) | not changed here (CodeQL workflows) |
| 40 | 12-01 | another private game repository | PR checks / test | release | typecheck: a test compared with an event kind removed by the log cut-over | real bug | that repository's next PR |
| 41 | 11-18 | ge150pro-game | PR checks / e2e | `feat/confirm-switch` | `ge150_pro.py:201` `.gp-discard` not found: the feature was half done | real bug | the branch's next push |
| 42 | 11-23 | synth-game | PR checks / emulator (×2 runs) | `upstream-merge-2026-11-23` | `cargo test`: two `fm1-soc` tests need upstream's new `fm1-sid` submodule | real bug (CI) | the branch: the submodule is checked out |
| 43 | 11-23 | synth-game | PR checks / e2e | `upstream-merge-2026-11-23` | `fm1_synth.py` "dragging the bar moved the list from 7739 to 7739 px only": a fling still running | flaky | in the branch: it waits for the fling to settle |
| 44 | 11-23 | synth-game | PR checks / e2e | `production` | `fm1_synth.py` browser error: a firmware site answered 503 (every step passed) | infrastructure (third-party site) | **synth-game E-029** |

## What was fixed at its cause (2 Dec)

### games-service, D-377

- **The wide bar no longer flickers during a redraw.**
  - *Cause:* `touchScroll()` hid the bar the moment there was less to scroll. A window drawn anew in two steps, or
    measured by its caller between them, has less content for a moment.
  - *Proof:* a check in `touch_scroll.py` records every `hidden` set on the bar. It failed on `main` 10 times out of
    10 redraws.
  - *Fix:* less to scroll hides the bar only if that still holds one frame later.
  - *Runs:* the check passed 6 times in a row without #538's 2 s wait, which is removed.
- **The main build's registry sign-in is tried up to 3 times** (`scripts/ci/registry-login.sh`, tested with a
  stand-in `docker`). Only the sign-in is retried.
- **The production deploy's pushes are tried up to 3 times** (`scripts/ci/registry-push.sh`, tested with a stand-in
  `docker` that answers "unknown blob"). Only the push is retried.

### extra-games, E-080

- **Last Card dragged a card that was still coming in.**
  - *Cause:* the incoming card's animation held its transform, so the drag did not move it. This was the cause of
    rows 30, 31 and 35. E-069 had fixed where the card is held.
  - *Fix:* the check waits until no card is coming in, and asserts that a card it drags is not moving.
- **Last Card has a seed for the deals,** as Skat has.
  - The check plays the same two rounds every run, with every assertion kept.
  - It took 64–65 s in four runs in a row, where an unseeded game took 48 to 442 s.
- **Backgammon's worker test plays a fixed-seed game against the average AI.**
  - It is the same 87-record game every run.
  - It took 1.1–1.6 s in eight runs, where a random game took 2–13 s against a 25 s deadline.
- **Chromium's system packages from apt are retried**, as in games-service D-363 and D-375.

### synth-game, E-029

- **A firmware site's 5xx is a download that failed, as a 404 is.** The game passes over that firmware.
- The check's own refused download now answers 503, so every run exercises an outage.

### games-service, D-380 (3 Dec)

- **`play.py coinflip` pressed the thumb of Awards and Results where it was before the resize** (a full local run;
  not seen in CI). The window already scrolls at 1080 px, so the wait for its bar passed before the 420 px viewport
  reached the bar; the check now measures the bar once it fits the window and holds still for a frame. Before: 7 of
  10 local runs failed; after: 10 of 10 passed.

## Still open

- **Rows 38 and 39** are CodeQL on self-hosted runners. They are left to those repositories' CodeQL settings.
