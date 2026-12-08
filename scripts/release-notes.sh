#!/usr/bin/env bash
# Prints a release's notes, in the order the cluster's requirements set (D-386): the summary of the commits since the
# previous release tag (each subject in bold with its message, as Tasker's), the curated CHANGELOG [Unreleased] notes
# (dropped when empty), and "Verified at release": what the deploy itself observed. Run by deploy-production.yml after
# the smoke test passed; render it locally with stub values:
#   TAG=v2026.10.12.1 SERVED=2026.10.12.1 PAGE_CODE=200 ADMIN="302 https://games.skylar.technology/" \
#   CHECKED_AT=2026-10-12T21:00:00Z GITHUB_RUN_ID=1 GITHUB_REPOSITORY=klaushofrichter/games-service scripts/release-notes.sh
set -euo pipefail
: "${TAG:?}" "${SERVED:?}" "${PAGE_CODE:?}" "${ADMIN:?}" "${CHECKED_AT:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_REPOSITORY:?}"
BASE="${BASE:-https://games.skylar.technology}"
SERVER="${GITHUB_SERVER_URL:-https://github.com}"
cd "$(dirname "$0")/.."

# PREV: the previous release, by default the newest tag but this one (set it to render an older release's notes again).
prev=${PREV:-$(git tag --list 'v*' --sort=-creatordate | grep -vx "$TAG" | head -1 || true)}

# The curated notes: the [Unreleased] lines of CHANGELOG.md that were added since the previous release, so each note is
# published once, even when the section is not emptied after a release (D-173). Without a previous release: all of it.
section=$(awk '/^## \[Unreleased\]/{on=1; next} /^## /{on=0} on' CHANGELOG.md 2>/dev/null || true)
if [ -n "$prev" ]; then
  added=$(git diff --unified=0 "$prev" HEAD -- CHANGELOG.md | grep '^+' | grep -v '^+++' | cut -c2- || true)
  curated=$(awk 'NR == FNR { if ($0 != "") a[$0] = 1; next } ($0 in a)' <(printf '%s\n' "$added") <(printf '%s\n' "$section"))
else
  curated=$section
fi
curated=$(printf '%s\n' "$curated" | sed '/./,$!d')

# The summary (as Tasker's scripts/release-notes.sh): every commit since the previous release, oldest first, its subject in
# bold with its message below it; the Co-Authored-By, Claude-Session and Signed-off-by lines and merge commits left
# out. Commits that change what runs (apps/, games/) first, then documentation and development; then the comparison.
range=${prev:+$prev..}HEAD
section() { # $1 = title, $2 = "app" or "other"
  local out="" sha kind subject body
  while read -r sha; do
    [ -n "$sha" ] || continue
    if git diff-tree --no-commit-id --name-only -r "$sha" | grep -qE '^(apps|games)/'; then kind=app; else kind=other; fi
    [ "$kind" = "$2" ] || continue
    subject=$(git log -1 --format=%s "$sha")
    body=$(git log -1 --format=%b "$sha" | grep -viE '^(Co-Authored-By|Claude-Session|Signed-off-by):' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}' || true)
    out+="- **${subject}**"$'\n'
    if [ -n "$body" ]; then out+=$(printf '%s\n' "$body" | sed -e 's/^/  /' -e 's/^  $//')$'\n'; fi
  done < <(if [ -n "$prev" ]; then git log --no-merges --reverse --format=%H "$range"; else git log --no-merges --reverse --format=%H -n 30 HEAD; fi)
  if [ -n "$out" ]; then printf '### %s\n\n%s\n' "$1" "$out"; fi
  return 0
}
section "Changes to the tables and the site" app
section "Documentation and development" other
if [ -n "$prev" ]; then
  printf '[Compare %s...%s](%s/%s/compare/%s...%s)\n' "$prev" "$TAG" "$SERVER" "$GITHUB_REPOSITORY" "$prev" "$TAG"
else
  printf 'First release.\n'
fi
if [ -n "$(printf '%s' "$curated" | tr -d '[:space:]')" ]; then printf '\n### Notes\n\n%s\n' "$curated"; fi
printf '\n### Verified at release\n\n'
printf -- '- Rollout: deployment/games-cloud reached its new generation with every replica available\n'
printf -- '- `GET %s/health` -> 200, reported version `%s`, matching the build this run stamped\n' "$BASE" "$SERVED"
printf -- '- `GET %s/` -> %s, version label `%s` present\n' "$BASE" "$PAGE_CODE" "$SERVED"
printf -- '- `GET %s` without a session -> `%s` (sign-in enforced)\n' "${ADMIN_URL:-$BASE/admin}" "$ADMIN"
printf -- '- Checked at %s by [run %s](%s/%s/actions/runs/%s)\n' "$CHECKED_AT" "$GITHUB_RUN_ID" "$SERVER" "$GITHUB_REPOSITORY" "$GITHUB_RUN_ID"
