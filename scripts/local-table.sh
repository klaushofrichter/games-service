#!/usr/bin/env bash
# Run a Table Host on this computer (macOS or Linux) against the live Game Table service, without containers, for
# development and testing.
#   scripts/local-table.sh              update to the latest main, start it, and open the board in the browser
#   scripts/local-table.sh --branch production            the same with another branch, e.g. production or
#   scripts/local-table.sh --branch experiment/card-sling   an experiment (also -b NAME)
#   scripts/local-table.sh --no-pull    start this checkout as it is: no fetch, no switching branches
#   scripts/local-table.sh --extra ../extra-games      also the games of another checkout, as it is (repeatable);
#                                                      with CLOUD_URL= the live service adds none of its own
#   scripts/local-table.sh --all-games   also every game checked out next to this one (D-247): each git checkout in the
#                                        folder that holds games-service with a games/ folder, updated like this one
#                                        unless --no-pull (also --all-games DIR for another folder)
#   scripts/local-table.sh --offline    without the live service and its console: a table on its own (CLOUD_URL=)
#   scripts/local-table.sh --offline --all-games   every game you have checked out, played here alone
#   scripts/local-table.sh --no-open    start it without opening the board
#   scripts/local-table.sh --code ABCD-EFGH    approved at once with an access code from the console (D-113)
#   scripts/local-table.sh --force-port   stop whatever listens on the port (PORT, default 8080) and use it; without
#                                         it, a port in use moves the table to the next free one (D-421)
# Updating (D-188) switches to the branch and fast-forwards it to GitHub's; it stops instead when this checkout has
# changes of its own or the local branch has commits GitHub doesn't. No containers are built: Node runs the code.
# Overrides (environment): TABLE_NAME, PORT, CLOUD_URL (empty = no cloud), JOIN_ANYWHERE (0 = phones join on this
# network only, also with the service, D-405), PUBLIC_URL, SHOW_TEST_GAMES, SHOW_PREVIEW_GAMES (default 1: games
# whose manifest says "lobby": "preview" are listed last, marked Local Preview; 0 hides them; no other table shows
# them, D-426), DATA_DIR, TABLE_CODE (an access code; the same as --code).
#
# The table's identity (tableId, and its token once approved) and its board API key live in DATA_DIR (default
# ~/.gametable-local, or ~/.gametable-mac where an older table lives), so a restart is the same table and needs no new
# approval; the service keeps its pairings across its own restarts too (D-114).
set -euo pipefail

# Switching branches rewrites this file while bash is still reading it: run from a copy, with the checkout's path.
if [ -z "${LOCAL_TABLE_REPO:-}" ]; then
  repo="$(cd "$(dirname "$0")/.." && pwd)"
  copy="$(mktemp "${TMPDIR:-/tmp}/local-table.XXXXXX")"
  cp "$0" "$copy"
  LOCAL_TABLE_REPO="$repo" LOCAL_TABLE_CWD="$PWD" exec bash "$copy" ${1+"$@"} # ${1+...}: bash 3.2 with set -u and no arguments
fi
case "$0" in "${TMPDIR:-/tmp}"/local-table.*) rm -f "$0" ;; esac # bash has it open; the copy goes when it ends
cd "$LOCAL_TABLE_REPO"

OPEN=1
PULL=1
BRANCH=main
EXTRA=()
NEXTRA=0 # bash 3.2 (macOS) calls an empty array unbound under set -u: count instead
ALLDIR=""
OFFLINE=0
FORCE_PORT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --no-open) OPEN=0 ;;
    --no-pull) PULL=0 ;;
    --branch | -b) [ $# -ge 2 ] || { echo "$1 needs a branch, e.g. --branch production" >&2; exit 2; }; BRANCH="$2"; shift ;;
    --branch=*) BRANCH="${1#--branch=}" ;;
    --extra) [ $# -ge 2 ] || { echo "--extra needs a checkout, e.g. --extra ../extra-games" >&2; exit 2; }; EXTRA+=("$2"); NEXTRA=$((NEXTRA + 1)); shift ;;
    --extra=*) EXTRA+=("${1#--extra=}"); NEXTRA=$((NEXTRA + 1)) ;;
    --code) [ $# -ge 2 ] || { echo "--code needs a value, e.g. --code ABCD-EFGH" >&2; exit 2; }; TABLE_CODE="$2"; shift ;;
    --code=*) TABLE_CODE="${1#--code=}" ;;
    --offline) OFFLINE=1 ;;
    --force-port) FORCE_PORT=1 ;;
    --all-games)
      # The folder that holds this checkout, or the one given (D-247).
      if [ $# -ge 2 ] && [ "${2#-}" = "$2" ]; then ALLDIR="$2"; shift; else ALLDIR="$(dirname "$LOCAL_TABLE_REPO")"; fi ;;
    --all-games=*) ALLDIR="${1#--all-games=}" ;;
    *) echo "unknown option: $1 (use --branch NAME, --extra DIR, --all-games [DIR], --offline, --force-port, --no-pull, --no-open, --code ABCD-EFGH)" >&2; exit 2 ;;
  esac
  shift
done

if [ "$PULL" = 1 ]; then
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "This checkout has changes of its own; commit or stash them, or start it as it is with --no-pull:" >&2
    git status --short --untracked-files=no >&2
    exit 1
  fi
  echo "Updating to origin/${BRANCH}..." # braces: bash 3.2 (macOS) may read non-ASCII text after a name as part of it
  git fetch origin "$BRANCH" || { echo "No branch \"$BRANCH\" on GitHub (git fetch failed)." >&2; exit 1; }
  if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
    git checkout --quiet "$BRANCH"
    git merge --ff-only --quiet FETCH_HEAD || { echo "Local $BRANCH has commits GitHub doesn't; push them, or start with --no-pull." >&2; exit 1; }
  else
    git checkout --quiet -b "$BRANCH" --track "origin/$BRANCH" 2>/dev/null || git checkout --quiet -b "$BRANCH" FETCH_HEAD
  fi
fi
echo "Running $(git rev-parse --abbrev-ref HEAD) at $(git log -1 --format='%h %s' | cut -c1-80)"

# Every game checked out next to this one (D-247): each git checkout in ALLDIR with a games/ folder of games (a
# manifest.json each), updated to its branch's latest on GitHub unless --no-pull; one with changes of its own, or
# that can't fast-forward, is used as it is.
if [ -n "$ALLDIR" ]; then
  case "$ALLDIR" in /*) ;; *) ALLDIR="${LOCAL_TABLE_CWD:-$PWD}/$ALLDIR" ;; esac
  [ -d "$ALLDIR" ] || { echo "--all-games $ALLDIR: no such folder" >&2; exit 1; }
  here="$(pwd -P)"
  for d in "$ALLDIR"/*/; do
    d="$(cd "$d" && pwd -P)"
    [ "$d" = "$here" ] && continue
    ls "$d"/games/*/manifest.json >/dev/null 2>&1 || continue
    if [ "$PULL" = 1 ] && [ -d "$d/.git" ]; then
      if [ -n "$(git -C "$d" status --porcelain --untracked-files=no)" ]; then
        echo "$(basename "$d"): changes of its own, used as it is"
      elif ! git -C "$d" pull --ff-only --quiet 2>/dev/null; then
        echo "$(basename "$d"): could not update (offline, or commits GitHub doesn't have), used as it is"
      fi
    fi
    EXTRA+=("$d")
    NEXTRA=$((NEXTRA + 1))
  done
  [ "$NEXTRA" -gt 0 ] || echo "--all-games: no other checkout with games in $ALLDIR"
fi
# Without the live service and its console (D-247): a table on its own.
[ "$OFFLINE" = 1 ] && CLOUD_URL=""

major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$major" -lt 26 ]; then
  echo "Node 26 is needed (found: $(node --version 2>/dev/null || echo none)). With nvm: nvm install 26 && nvm use 26" >&2
  exit 1
fi
# Install the dependencies when package-lock.json differs from the one they were installed for (a new branch may need
# others).
lock=$(git hash-object package-lock.json)
if [ ! -d node_modules ] || [ "$(cat node_modules/.local-table-lock 2>/dev/null)" != "$lock" ]; then
  npm ci
  echo "$lock" > node_modules/.local-table-lock
fi

if [ -z "${DATA_DIR:-}" ]; then
  DATA_DIR=$HOME/.gametable-local
  [ -d "$HOME/.gametable-mac" ] && [ ! -d "$DATA_DIR" ] && DATA_DIR=$HOME/.gametable-mac # the same table as before the rename
fi
mkdir -p "$DATA_DIR"
chmod 700 "$DATA_DIR"
KEY_FILE="$DATA_DIR/table-key"
if [ ! -s "$KEY_FILE" ]; then
  (umask 077 && openssl rand -hex 16 > "$KEY_FILE")
fi

PORT=${PORT:-8080}
# A port in use (D-421, D-423): another program, or a table already running. The port is free only when nothing
# listens on it (lsof), nothing answers on 127.0.0.1 or ::1 (the browser's "localhost"), and Node can listen on it
# the way the host does. Listening alone is not enough: macOS lets a program listen on all addresses while another
# holds 127.0.0.1 on the same port, and the browser then reaches the other program.
port_free() {
  [ -z "$(port_holders "$1")" ] || return 1
  node -e '
    const net = require("net"), port = +process.argv[1];
    const answers = (host) => new Promise((ok) => {
      const c = net.connect({ host, port }); const done = (v) => { c.destroy(); ok(v); };
      c.once("connect", () => done(true)); c.once("error", () => done(false)); c.setTimeout(500, () => done(false));
    });
    Promise.all([answers("127.0.0.1"), answers("::1")]).then(([a, b]) => {
      if (a || b) process.exit(1);
      const s = net.createServer(); s.once("error", () => process.exit(1));
      s.listen(port, () => s.close(() => process.exit(0)));
    });' "$1" 2>/dev/null
}
port_holders() { command -v lsof >/dev/null 2>&1 && lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | sort -u; }
if ! port_free "$PORT"; then
  holders="$(port_holders "$PORT" || true)"
  if [ "$FORCE_PORT" = 1 ]; then
    [ -n "$holders" ] || { echo "Port $PORT is in use, and no process that holds it was found (lsof); stop it yourself (it may belong to another user: sudo lsof -nP -iTCP:$PORT -sTCP:LISTEN) or pick another PORT." >&2; exit 1; }
    for pid in $holders; do echo "Port $PORT: stopping $(ps -o comm= -p "$pid" 2>/dev/null || echo '?') (pid $pid)"; done
    kill $holders 2>/dev/null || true
    for _ in $(seq 1 20); do port_free "$PORT" && break; sleep 0.25; done
    if ! port_free "$PORT"; then
      kill -9 $holders 2>/dev/null || true
      sleep 0.5
    fi
    port_free "$PORT" || { echo "Port $PORT is still in use; stop the program yourself (or run as its owner)." >&2; exit 1; }
  else
    used="$PORT"
    for p in $(seq $((PORT + 1)) $((PORT + 50))); do
      port_free "$p" && { PORT=$p; break; }
    done
    [ "$PORT" != "$used" ] || { echo "Ports $used to $((used + 50)) are all in use; set PORT to a free one." >&2; exit 1; }
    who=""
    for pid in $holders; do who="$who $(ps -o comm= -p "$pid" 2>/dev/null || echo '?') (pid $pid)"; done
    echo "Port $used is in use${who:+ by$who}: this table uses port $PORT. --force-port stops that program and takes $used."
  fi
fi
# The QR code carries the address phones on the WiFi can reach: the table host asks which interface the default route
# uses, and follows it when the network changes (D-415). PUBLIC_URL, when set, is used as it is.

default_name="$(hostname -s 2>/dev/null || echo "Game Table")"
[ "$(uname)" = "Darwin" ] && default_name="$(scutil --get ComputerName 2>/dev/null || echo "$default_name")"

# Extra games from other checkouts (D-188): this repository's games and theirs, linked into one folder.
if [ "$NEXTRA" -gt 0 ]; then
  GAMES_DIR="$DATA_DIR/games"
  rm -rf "$GAMES_DIR"
  mkdir -p "$GAMES_DIR"
  for g in "$PWD"/games/*/; do ln -s "${g%/}" "$GAMES_DIR/"; done
  for dir in "${EXTRA[@]}"; do
    case "$dir" in /*) ;; *) dir="${LOCAL_TABLE_CWD:-$PWD}/$dir" ;; esac
    [ -d "$dir/games" ] || { echo "--extra $dir: no games/ folder there" >&2; exit 1; }
    for g in "$dir"/games/*/; do
      id="$(basename "$g")"
      # A game in two places while it moves from one to the other (D-502, D-532): the newer version is used, the
      # checkout named here if they are the same, since that one may be at work.
      if [ -e "$GAMES_DIR/$id" ]; then
        use="$(node -e '
          const { readFileSync } = require("node:fs");
          const { compareVersions } = require(process.argv[1]);
          const [had, here] = process.argv.slice(2).map((d) => JSON.parse(readFileSync(d + "/manifest.json", "utf8")).version);
          const other = compareVersions(had, here) > 0;
          console.log((other ? "other" : "here") + " " + (other ? had + ", newer than " + here : here + " (the other one is " + had + ")"));
        ' "$PWD/packages/protocol/src/game-version.ts" "$GAMES_DIR/$id" "${g%/}")" || use="here version unknown"
        case "$use" in
          other*) echo "$id is in two places: the built-in or earlier one is used, ${use#other } in $dir"; continue ;;
          *) echo "$id is in two places: the one from $dir is used, ${use#here }" ;;
        esac
      fi
      ln -sfn "$(cd "$g" && pwd)" "$GAMES_DIR/"
    done
    echo "Extra games from $dir ($(git -C "$dir" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')): $(cd "$dir/games" && ls -d */ | tr -d / | tr '\n' ' ')"
  done
  export GAMES_DIR
fi
export PORT DATA_DIR
export TABLE_KEY="$(cat "$KEY_FILE")"
export TABLE_NAME="${TABLE_NAME:-$default_name}"
export CLOUD_URL="${CLOUD_URL-https://games.skylar.technology}"
export SHOW_TEST_GAMES="${SHOW_TEST_GAMES:-0}"
export SHOW_PREVIEW_GAMES="${SHOW_PREVIEW_GAMES:-1}" # experiments ("lobby": "preview"): only tables started here show them (D-426)
export LOCAL_TABLE=1 # the board says once that it is a local table, and where its games come from (D-251)
[ -n "${PUBLIC_URL:-}" ] && export PUBLIC_URL
[ -n "${TABLE_CODE:-}" ] && export TABLE_CODE

# Where to approve a pairing code: the live service has its console on a host of its own (D-204).
# Plain variables, not a multi-line ${var:+...} in the text below: macOS's bash 3.2 can't parse that.
case "$CLOUD_URL" in
  "") approve="" ;;
  https://games.skylar.technology) approve="https://games-console.skylar.technology" ;;
  *) approve="$CLOUD_URL/admin" ;;
esac
pairing=""
if [ -n "$approve" ]; then
  pairing="If the board shows a pairing code, approve it in the console at $approve, or give the table an
access code from the console: start with --code ABCD-EFGH, or type it in the board's settings.
"
fi
cat <<EOF
Game Table host on this computer
  board:     http://localhost:$PORT/board/   (only from this computer)
  phones:    scan the QR code on the board${PUBLIC_URL:+ ($PUBLIC_URL)}; on this computer's WiFi, not mobile data
  service:   ${CLOUD_URL:-none (development mode)}
  data:      $DATA_DIR   (API key: X-Table-Key from $KEY_FILE)
If the system asks whether "node" may accept incoming connections, allow it, or phones cannot join.
${pairing}Stop with Ctrl-C.

EOF

# Once it runs: the address in the QR code must answer, from this computer at least; a wrong address or port would
# not (D-243). A phone on another network, or a firewall, only shows from the phone.
if [ -n "${PUBLIC_URL:-}" ]; then
  ( for _ in $(seq 1 60); do
      kill -0 $$ 2>/dev/null || exit 0 # the table (this script's process, below) has stopped
      if curl -fs "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
        curl -fs --max-time 3 "$PUBLIC_URL/health" >/dev/null 2>&1 ||
          echo "WARNING: $PUBLIC_URL (the address in the QR code) does not answer on this computer; set PUBLIC_URL to an address phones can reach." >&2
        exit 0
      fi
      sleep 0.5
    done ) &
fi

opener=""
[ "$(uname)" = "Darwin" ] && opener=open
[ -z "$opener" ] && command -v xdg-open >/dev/null 2>&1 && opener=xdg-open
if [ "$OPEN" = 1 ] && [ -n "$opener" ]; then
  # Open the board once the host answers (in the background, so the host's log stays in this terminal).
  ( for _ in $(seq 1 60); do
      kill -0 $$ 2>/dev/null || exit 0 # the table (this script's process, below) has stopped
      curl -fs "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && { "$opener" "http://localhost:$PORT/board/" >/dev/null 2>&1; exit 0; }
      sleep 0.5
    done ) &
fi

exec node apps/table-host/src/main.ts
