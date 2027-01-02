#!/usr/bin/env bash
# Runs the browser end-to-end checks, as the `e2e` job in production-checks.yml does: a dev Table Host on port 8090
# for the game and layout checks, then the admin portal, remote play and lobby checks (each starts its own cloud
# service or table host). Each check's time is printed at its end, and a table of them all at the end of the run
# (also into $GITHUB_STEP_SUMMARY when set, as in CI).
#   scripts/e2e/run-all.sh out/               every check, one after another
#   scripts/e2e/run-all.sh --shard 2/4 out/   only the checks of shard 2 of 4 (CI runs the 4 shards side by side, D-375)
#   scripts/e2e/run-all.sh --list [--shard 2/4]   the checks it would run, without running them
# Needs: node, python3 with `playwright` and Chromium (pip install playwright && playwright install chromium).
set -euo pipefail
cd "$(dirname "$0")/../.."

# Every check, in the order it runs, with its shard (D-375): the shards are balanced by these times, the seconds each
# check took in CI (the mean of two green runs before the split). A new check goes into the shard that is shortest
# then; tests/e2e-shards.test.ts fails while a script of scripts/e2e/ is in no shard or in two.
# shard  seconds  check (python3 scripts/e2e/<check> OUT)
CHECKS=(
  "2   17  play.py roulette"
  "2   65  play.py pachisi"
  "2   10  play.py holdem"
  "2    9  play.py coinflip"
  "3   20  play.py fourinarow"
  "2  150  casino.py"
  "2   14  chess.py"
  "2    9  play.py endings"
  "2    9  play.py dialogs"
  "2    4  play.py rules"
  "2    3  play.py tabs"
  "2   19  layout.py"
  "4   29  admin.py"
  "3  115  codes.py"
  "3   31  retention.py"
  "2   31  remote.py"
  "4   13  watch.py"
  "3   36  watch_lobby.py"
  "3    8  invite_name.py"
  "4   59  extra.py"
  "2    7  ai_wait.py"
  "3    4  ai_style.py"
  "4    6  table_rules.py"
  "4    2  facing.py"
  "3    9  logs.py"
  "2   12  developer.py"
  "4    8  board_deck.py"
  "2   18  card_sling.py"
  "3    8  board_screen.py"
  "2   10  screensaver.py"
  "4   18  screensaver_pictures.py"
  "3   13  touch_scroll.py"
  "4   79  freecell.py"
  "2    3  quit.py"
  "3    5  start_options.py"
  "4    3  game_data.py"
  "2    6  sound_hint.py"
  "4   10  seat_names.py"
  "1  402  website.py"
  "3    5  seat_loss.py"
  "3   25  seats_full.py"
  "2    2  rejoin.py"
  "4    3  names.py"
  "3   18  away.py"
  "2   25  away_several.py"
  "4    6  force_start.py"
  "4    4  exchange.py"
  "3   10  exchange_ai.py"
  "2    8  exchange_remote.py"
  "2    5  viewer.py"
  "4   10  one_board.py"
  "2    4  settings_choice.py"
  "3    4  choosing.py"
  "3    8  make_room.py"
  "3    5  computer_page.py"
  "3    5  stale_windows.py"
  "3    9  result_looks.py"
  "2   17  picture_choice.py"
  "4   18  next_hand.py"
  "3    3  join_restart.py"
  "4    5  local_table.py"
  "3   30  game_key_page.py"
  "4   72  request_join.py"
  "2   45  lobby.py"
  "4   60  lobby_fits.py"
  "2   28  pace.py"
  "3   20  quiet.py"
  "3   62  join_anywhere.py"
  "4   10  local_qr_windows.py"
  "2   15  service_lost.py"
  "4    8  setting_groups.py"
  "4    6  stick_starting.py"
  "2    8  stick_cover.py"
  "3   30  holdem_train.py"
  "4   25  holdem_turned.py"
  "3   10  cards.py"
)
SHARDS=4

SHARD="" LIST=""
while (($#)); do
  case "$1" in
    --shard) [ $# -ge 2 ] || { echo "::error::--shard takes N/M, e.g. 2/$SHARDS"; exit 2; }; SHARD="$2"; shift 2 ;;
    --list) LIST=1; shift ;;
    *) break ;;
  esac
done
if [ -n "$SHARD" ]; then
  [[ "$SHARD" =~ ^([0-9]+)/([0-9]+)$ ]] || { echo "::error::--shard takes N/M, e.g. 2/$SHARDS (got '$SHARD')"; exit 2; }
  N="${BASH_REMATCH[1]}"; M="${BASH_REMATCH[2]}"
  [ "$M" = "$SHARDS" ] || { echo "::error::run-all.sh has $SHARDS shards, not $M"; exit 2; }
  ((N >= 1 && N <= SHARDS)) || { echo "::error::no shard $N of $SHARDS"; exit 2; }
fi
selected=()
for entry in "${CHECKS[@]}"; do
  read -r shard _ check <<<"$entry"
  if [ -z "$SHARD" ] || [ "$shard" = "$N" ]; then selected+=("$check"); fi
done
# --list prints the checks it would run, one per line, and runs none (tests/e2e-shards.test.ts).
if [ -n "$LIST" ]; then printf '%s\n' "${selected[@]}"; exit 0; fi
((${#selected[@]})) || { echo "::error::no checks in shard $SHARD"; exit 1; }
OUT="${1:-e2e-out}"
mkdir -p "$OUT"
DATA="$(mktemp -d)"
mkdir "$DATA/games" && ln -s "$PWD"/games/* "$PWD"/tests/games/* "$DATA/games/" # the tests' own games too (D-491)

PORT=8090 TABLE_KEY=devkey AI_DELAY_MS=300 PUBLIC_URL=http://127.0.0.1:8090 SHOW_TEST_GAMES=1 DATA_DIR="$DATA" GAMES_DIR="$DATA/games" \
  node apps/table-host/src/main.ts >"$OUT/table-host.log" 2>&1 &
HOST=$!
trap 'kill $HOST 2>/dev/null || true; wait $HOST 2>/dev/null || true; rm -rf "$DATA"' EXIT
for _ in $(seq 1 60); do curl -fs http://127.0.0.1:8090/health >/dev/null && break; sleep 0.5; done
curl -fs http://127.0.0.1:8090/health >/dev/null || { echo "::error::the dev Table Host did not start"; cat "$OUT/table-host.log"; exit 1; }

failed=()
times=()
total=0
for check in "${selected[@]}"; do
  read -ra words <<<"$check"
  echo "::group::python3 scripts/e2e/$check"
  start=$SECONDS
  result=ok
  if ! python3 "scripts/e2e/${words[0]}" "${words[@]:1}" "$OUT"; then failed+=("$check"); result=FAILED; fi
  took=$((SECONDS - start))
  total=$((total + took))
  times+=("$check|$took|$result")
  echo "::endgroup::"
  echo "$check: ${took} s, $result"
done

{
  echo "### e2e${SHARD:+ shard $SHARD}: ${#times[@]} checks, $total s"
  echo
  echo "| Check | Seconds | Result |"
  echo "| --- | ---: | --- |"
  for t in "${times[@]}"; do IFS='|' read -r c s r <<<"$t"; echo "| \`$c\` | $s | $r |"; done
} >"$OUT/times.md"
cat "$OUT/times.md"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "$OUT/times.md" >>"$GITHUB_STEP_SUMMARY"; fi

if ((${#failed[@]})); then
  printf '::error::e2e failed: %s\n' "${failed[@]}"
  exit 1
fi
echo "all e2e checks passed${SHARD:+ (shard $SHARD)}"
