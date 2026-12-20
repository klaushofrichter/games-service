#!/usr/bin/env bash
# The screensaver's pictures (D-435): WebP copies of the desktop backgrounds in docs/install/wallpapers/, for the table
# host to serve at /board/wallpapers/ (a table runs offline too, so the pictures come with the table host). Run it after
# adding or changing a picture there, then add the picture's name to WALLPAPERS in apps/table-host/public/board/saver.js;
# tests/screensaver-pictures.test.ts fails until both agree with the README's table.
#   scripts/wallpapers-webp.sh
# Needs: ffmpeg with libwebp.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=docs/install/wallpapers
DEST=apps/table-host/public/board/wallpapers
mkdir -p "$DEST"
for f in "$SRC"/*.jpg; do
  out="$DEST/$(basename "$f" .jpg).webp"
  ffmpeg -loglevel error -y -i "$f" -c:v libwebp -quality 80 -compression_level 6 "$out"
  echo "$out $(stat -c %s "$out" 2>/dev/null || stat -f %z "$out") bytes"
done
