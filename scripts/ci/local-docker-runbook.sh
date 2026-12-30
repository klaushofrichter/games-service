#!/usr/bin/env bash
# The local Docker runbook (docs/runbooks/local-docker.md, D-165), as written: its setup script and compose file, the
# image built from this checkout, the board and a phone over plain http on the runner's LAN address, more games from a
# folder (Part B), and the cloud profile (Part C). Run from the repository's root by production-checks.yml.
#
# One command per line (D-357): under `set -e` a failure before the last command of an `a && b && c` list neither
# stops the script nor fires the ERR trap, so a health check that failed there passed the step.
# tests/ci-scripts.test.ts runs this script with stand-ins for docker, curl, git and python3.
set -euo pipefail
# Job logs are not always at hand: name the failing line in an annotation.
trap 'echo "::error::local Docker runbook: line $LINENO: $BASH_COMMAND (exit $?)"' ERR
echo "::notice::$(docker --version); $(docker compose version 2>&1 | head -1); ip: $(command -v ip || echo none)"
C="docker compose -f deploy/local/docker-compose.yml"
ok() { for i in $(seq 1 60); do curl -fs "$1" > /dev/null && return 0; sleep 1; done; $C logs; return 1; }
deploy/local/setup.sh
set -a; . deploy/local/.env; set +a
case "$PUBLIC_URL" in http://127.*|http://localhost*) echo "::error::setup.sh chose $PUBLIC_URL"; exit 1;; esac
$C up -d --build
ok http://localhost:8080/health
ok "$PUBLIC_URL/health"
curl -fs -H "X-Table-Key: $TABLE_KEY" -X POST "$PUBLIC_URL/api/v1/simulation" \
  -d '{"gameId":"four-in-a-row","players":2,"games":20,"seed":42}' | grep -q '"endReasons":{"finished":20},"verified":true'
BASE="$PUBLIC_URL" python3 scripts/e2e/play.py fourinarow e2e-out/local-docker
# Part B: more games from a folder.
git clone -q --depth 1 -b production https://github.com/klaushofrichter/extra-games ../extra-games
# The production commit the check recorded at its start (EXTRA_GAMES_SHA, D-376), even when production moved since.
if [ -n "${EXTRA_GAMES_SHA:-}" ]; then
  git -C ../extra-games fetch -q --depth 1 origin "$EXTRA_GAMES_SHA"
  git -C ../extra-games checkout -q FETCH_HEAD
fi
mkdir -p ../table-games
cp -r ../extra-games/games/* ../table-games/
cp -r games/* ../table-games/
echo "GAMES=\"$(cd ../table-games && pwd)\"" >> deploy/local/.env
$C up -d
sleep 3
ok "$PUBLIC_URL/health"
games=$(curl -fs -H "X-Table-Key: $TABLE_KEY" "$PUBLIC_URL/api/v1/games" | grep -o '"id":"[a-z-]*"' | tr '\n' ' ')
for g in four-in-a-row holdem pachisi roulette backgammon chess skat; do
  case "$games" in *"\"$g\""*) ;; *) echo "::error::$g missing: $games"; exit 1;; esac
done
# Part C: the cloud profile.
$C down
rm deploy/local/.env
deploy/local/setup.sh --cloud
$C up -d --build
ok http://localhost:8081/health
ok http://localhost:8080/health
$C down -v
