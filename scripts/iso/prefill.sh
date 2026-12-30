#!/bin/bash
# The starter's home for Game Table's USB stick (D-414), filled the way the table fills it at a start, so the stick
# has every game without the internet and still updates them from GitHub when it is there:
#   scripts/iso/prefill.sh PACKAGE_DIR HOME_DIR
# It runs the package's own starter once (--smoke-test: downloads the public game repositories of PUBLIC_REPOS into
# HOME_DIR/repos/<owner>/<name>, copies the runtime, starts the table, checks it, stops), then removes what belongs to
# one computer only: the table's key and logs (data/), tools, the saved lists.
set -euo pipefail
pkg="$1"
home="$2"
# The public game repositories on the stick, from their production branch. Only these: never a private one.
PUBLIC_REPOS="klaushofrichter/extra-games klaushofrichter/minor-games"
# Games that must be on the stick's table (built in, and one or more from each repository).
EXPECT="holdem,four-in-a-row,backgammon,chess"
rm -rf "$home"
# (The platform stays the image's own here; the stick updates it itself at its starts, D-502.)
GAME_TABLE_NO_PLATFORM_UPDATE=1 GAME_TABLE_PUBLIC_REPOS="$PUBLIC_REPOS" "$pkg/game-table" --smoke-test --repos none --branch production --home "$home" --expect-games "$EXPECT"
# (Also the folder with all games: the stick makes it in memory at every start, D-546.)
rm -rf "$home/runtime/table-games" "$home/data" "$home/tools" "$home/private-repos.txt" "$home/game-key" "$home/game-key.json"
# Exactly the public repositories named above, nothing else.
got="$(cd "$home/repos" && find . -mindepth 2 -maxdepth 2 -type d | sed 's|^\./||' | sort | tr '\n' ' ')"
want="$(printf '%s\n' $PUBLIC_REPOS | sort | tr '\n' ' ')"
[ "$got" = "$want" ] || { echo "the stick's repositories are '$got', not '$want'"; exit 1; }
echo "prefilled $home: $got"
du -sh "$home"/* | sort -h
