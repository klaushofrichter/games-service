#!/usr/bin/env bash
# Collects the logs of a Game Table USB stick into one file, on another Linux computer (D-540): for a stick that
# does not start as it should. Plug the stick in, then:
#
#   sudo bash stick-logs.sh              # finds the stick's memory partition (label "persistence") by itself
#   sudo bash stick-logs.sh /dev/sdb     # or: this stick
#   bash stick-logs.sh --dir /mnt/stick  # or: a memory partition that is mounted already
#
# It mounts the partition read-only, changes nothing on the stick, and writes game-table-stick-logs-<date>.tar.gz into
# the folder it was started in. In it: the stick's own logs (the session, the starter, the computer page, what the stick
# noted about a start), the system's journal of the last starts as text, how full the partition is, and the stick's
# partition table. Left out: Wi-Fi passwords, a saved game key, the browser's profile, game logs and game data.
# The journal can name the Wi-Fi networks the stick saw.
set -euo pipefail

say() { printf '%s\n' "$*" >&2; }
dir="" dev=""
while (($#)); do
  case "$1" in
    --dir) dir="${2:?--dir needs a folder}"; shift 2 ;;
    -h | --help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    /dev/*) dev="$1"; shift ;;
    *) say "unknown option: $1 (see --help)"; exit 2 ;;
  esac
done

out="$PWD/game-table-stick-logs-$(date +%Y%m%d-%H%M%S).tar.gz"
work="$(mktemp -d)"
mnt=""
cleanup() {
  [ -z "$mnt" ] || umount "$mnt" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
mkdir "$work/logs"
note() { printf '%s\n' "$*" >>"$work/logs/README.txt"; }
note "Game Table USB stick logs, collected $(date -u +%FT%TZ) by stick-logs.sh on $(uname -sr)"

if [ -z "$dir" ]; then
  [ "$(id -u)" = 0 ] || { say "Run it with sudo: mounting the stick's partition needs it."; exit 1; }
  # The stick: the disk given, or the one disk that carries the image (its volume is labelled GAMETABLE).
  if [ -z "$dev" ]; then
    mapfile -t found < <(lsblk -rno PKNAME,LABEL | awk '$2 == "GAMETABLE" { print "/dev/" $1 }' | sort -u)
    [ "${#found[@]}" -gt 0 ] || { say "No Game Table stick found (no volume labelled GAMETABLE). Is it plugged in? Or name it: sudo bash $0 /dev/sdX"; lsblk -o NAME,SIZE,LABEL,TRAN >&2; exit 1; }
    [ "${#found[@]}" -eq 1 ] || { say "More than one Game Table stick: name one, e.g. sudo bash $0 ${found[0]}"; exit 1; }
    dev="${found[0]}"
  fi
  say "The stick: $dev"
  { echo "## lsblk"; lsblk -o NAME,SIZE,TYPE,FSTYPE,LABEL,TRAN,MODEL "$dev"; echo; echo "## partition table"; (sfdisk -l "$dev" 2>&1 || fdisk -l "$dev" 2>&1 || true); } >"$work/logs/stick.txt"
  part="$(lsblk -rno PATH,LABEL "$dev" | awk '$2 == "persistence" { print $1 }' | head -n 1)"
  if [ -z "$part" ]; then
    note "NO MEMORY PARTITION: the stick has no partition labelled 'persistence'. It is made at the first start; without it nothing is kept, also no logs."
    say "This stick has no memory partition (it is made at the first start): there are no logs on it. That itself is worth knowing."
  else
    mnt="$work/mnt"
    mkdir "$mnt"
    # Read-only, and without replaying the file system's journal: nothing on the stick changes.
    mount -o ro,noload "$part" "$mnt" 2>/dev/null || mount -o ro "$part" "$mnt"
    dir="$mnt"
    (fsck.ext4 -n "$part" 2>&1 || true) | tail -n 5 >"$work/logs/file-system-check.txt"
  fi
fi

if [ -n "$dir" ]; then
  [ -d "$dir" ] || { say "$dir is not a folder"; exit 1; }
  { echo "## persistence.conf"; cat "$dir/persistence.conf" 2>&1 || true; echo; echo "## space"; df -h "$dir" 2>&1 || true; echo; echo "## the largest folders";
    (cd "$dir" && du -xm --max-depth=6 . 2>/dev/null | sort -rn | head -n 40) || true; } >"$work/logs/memory-partition.txt"
  # The stick's own logs (live-boot keeps a folder's changes under <folder>/rw).
  own="$dir/home/rw/table/.local/share/game-table-iso"
  [ -d "$own" ] || own="$dir/home/table/.local/share/game-table-iso"
  if [ -d "$own" ]; then
    mkdir "$work/logs/game-table-iso"
    # Logs and notes only, each at most its last 5 MB.
    (cd "$own" && find . -type f \( -name '*.log' -o -name '*.txt' -o -path './diagnostics/*' \) -size -200M -print0) | while IFS= read -r -d '' f; do
      mkdir -p "$work/logs/game-table-iso/$(dirname "$f")"
      tail -c 5000000 "$own/$f" >"$work/logs/game-table-iso/$f"
    done
  else
    note "No folder of the stick's own logs on the memory partition ($own): the board's session never started with the memory in use."
  fi
  # The system's journal of the last five starts, as text.
  j="$dir/var/log/journal/rw"
  [ -d "$j" ] || j="$dir/var/log/journal"
  if [ -d "$j" ] && command -v journalctl >/dev/null; then
    journalctl -D "$j" --list-boots --no-pager >"$work/logs/journal-starts.txt" 2>&1 || true
    for b in 0 -1 -2 -3 -4; do
      journalctl -D "$j" -b "$b" --no-pager -o short-monotonic 2>/dev/null | tail -c 8000000 >"$work/logs/journal-start$b.txt" || true
      [ -s "$work/logs/journal-start$b.txt" ] || rm -f "$work/logs/journal-start$b.txt"
    done
  else
    note "No journal on the memory partition, or no journalctl on this computer."
  fi
fi

tar -czf "$out" -C "$work" logs
[ -z "${SUDO_UID:-}" ] || chown "$SUDO_UID:${SUDO_GID:-$SUDO_UID}" "$out"
say "Written: $out ($(du -h "$out" | cut -f1))"
say "Send this file. It has no passwords and no game key; the journal can name Wi-Fi networks near the stick."
