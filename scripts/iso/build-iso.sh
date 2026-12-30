#!/bin/bash
# Builds Game Table's USB stick image (D-414) with live-build, as root in a Debian trixie container:
#   scripts/iso/build-iso.sh PACKAGE_DIR PREFILLED_HOME OUT_DIR
# PACKAGE_DIR: the Linux package's folder (scripts/package/build.ts --os linux: dist/linux/game-table);
# PREFILLED_HOME: the starter's home with the games already downloaded (scripts/iso/prefill.sh).
# Writes OUT_DIR/game-table-usb-stick.iso, its package list and the build's notes (boot menus, live-boot's options).
# The installers' workflow .github/workflows/local-table-packages.yml (job "stick") runs it in `docker run --privileged debian:trixie`.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
pkg="$(cd "$1" && pwd)"
prefill="$(cd "$2" && pwd)"
mkdir -p "$3"
out="$(cd "$3" && pwd)"

# The kernel's command line (D-414), each word a layer of "never touch the computer's own disks":
#   live-media=…GAMETABLE      the live system is found by this image's own volume name only: live-boot (patched by
#                              the chroot hook) never mounts the computer's disks to look for it
#   persistence-media=removable-usb, persistence-storage=filesystem
#                              the memory partition only on a removable USB disk, only a partition (never a file on
#                              some disk's file system)
#   noswap, noresume, systemd.swap=0, systemd.gpt_auto=0
#                              no swap space of the computer's, no hibernation image resumed, no partition of the
#                              computer's mounted or used by systemd's automatic discovery
#   overlay.redirect_dir=on    the table's starter can replace folders that came with the image (its game updates)
#   consoleblank=0             the screen never blanks
#   quiet loglevel=3           no kernel lines on the screen below "critical": many laptops' firmware has harmless
#                              errors (ACPI), which look like a fault of the stick (D-544); they are in the journal
BOOTAPPEND="boot=live live-media=/dev/disk/by-label/GAMETABLE persistence persistence-label=persistence persistence-media=removable-usb persistence-storage=filesystem noswap noresume systemd.swap=0 systemd.gpt_auto=0 overlay.redirect_dir=on consoleblank=0 quiet loglevel=3"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends live-build debootstrap xorriso squashfs-tools dosfstools mtools ca-certificates cpio fdisk >/dev/null
echo "live-build $(dpkg-query -W -f '${Version}' live-build)"

work="$(mktemp -d /var/tmp/game-table-iso.XXXXXX)"
trap 'cd /; rm -rf "$work"' EXIT # several GB, also when the build fails (D-490)
cd "$work"
lb config \
  --mode debian \
  --distribution trixie \
  --architectures amd64 \
  --archive-areas "main contrib non-free-firmware" \
  --linux-flavours amd64 \
  --binary-images iso-hybrid \
  --bootloaders "syslinux,grub-efi" \
  --uefi-secure-boot enable \
  --debian-installer none \
  --memtest none \
  --apt-recommends false \
  --apt-indices false \
  --firmware-chroot false \
  --firmware-binary false \
  --security true \
  --updates true \
  --chroot-squashfs-compression-type xz \
  --iso-volume GAMETABLE \
  --iso-application "Game Table" \
  --iso-publisher "Game Table (games-service)" \
  --bootappend-live "$BOOTAPPEND"

# This image's configuration over live-build's defaults (its package lists, hooks and files).
cp -a "$here/config/." config/
# The table's package, Linux x64 only (no arm64 Node.js on an x64 stick), and the starter's home with the games.
mkdir -p config/includes.chroot/opt config/includes.chroot/home/table/.local/share
cp -a "$pkg" config/includes.chroot/opt/game-table
rm -rf config/includes.chroot/opt/game-table/node/linux-arm64
cp -a "$prefill" config/includes.chroot/home/table/.local/share/game-table

lb build 2>&1 | tee "$out/build.log" | grep -E '^(P:|E:|W:)|error' || true
iso="$(ls live-image-amd64.hybrid.iso 2>/dev/null || true)"
[ -n "$iso" ] || { tail -100 "$out/build.log"; echo "no image built"; exit 1; }

mv "$iso" "$out/game-table-usb-stick.iso"
cp live-image-amd64.packages "$out/game-table-usb-stick.packages"
{
  echo "== live-build $(dpkg-query -W -f '${Version}' live-build)"
  echo "== kernel command line: $BOOTAPPEND"
  echo "== partition table of the image"
  sfdisk -d "$out/game-table-usb-stick.iso" || true
  xorriso -indev "$out/game-table-usb-stick.iso" -report_el_torito plain 2>/dev/null || true
  for f in binary/boot/grub/grub.cfg binary/boot/grub/theme.cfg binary/boot/grub/live-theme/theme.txt binary/isolinux/live.cfg binary/isolinux/menu.cfg binary/isolinux/stdmenu.cfg binary/isolinux/isolinux.cfg; do
    [ -f "$f" ] && { echo "== $f"; cat "$f"; }
  done
  echo "== EFI files"; find binary/EFI binary/boot/grub -maxdepth 3 -name '*.efi' -o -maxdepth 3 -name '*.EFI' 2>/dev/null | sort
  echo "== live-boot's options (man live-boot)"
  zcat chroot/usr/share/man/man7/live-boot.7.gz 2>/dev/null | sed 's/\\-/-/g; s/\\f[BIRP]//g' | grep -E -A4 '^\.IP .*(live-media|persistence|noswap|noresume)' || echo "(no man page)"
  echo "== live-boot: how it finds the medium and the memory partition"
  sed -n '/^find_livefs ()/,/^}/p' chroot/usr/lib/live/boot/9990-misc-helpers.sh || true
  grep -n -B3 -A6 'find_livefs' chroot/usr/lib/live/boot/9990-main.sh || true
  grep -n -B2 -A8 'PERSISTENCE_MEDIA' chroot/usr/lib/live/boot/9990-misc-helpers.sh | head -60 || true
  grep -rn -i 'noswap\|NOSWAP' chroot/usr/lib/live/boot/ | head -5 || echo "(noswap: not a live-boot option)"
  echo "== grub config.cfg"; cat binary/boot/grub/config.cfg 2>/dev/null || true
  echo "== the clock (D-417): the kernel's RTC writing, chrony's features and configuration"
  grep -h 'CONFIG_RTC_SYSTOHC\|CONFIG_RTC_HCTOSYS' chroot/boot/config-* || true
  chroot chroot chronyd -v 2>/dev/null || true
  grep -v '^#' chroot/etc/chrony/chrony.conf | grep . || true
  echo "chrony.service: $(readlink chroot/etc/systemd/system/chrony.service || echo not masked)"
  echo "== the kernel and the keys (D-418)"
  ls chroot/boot | grep vmlinuz || true
  sed -n '/^\[Service\]/,$p' chroot/usr/lib/systemd/system/triggerhappy.service 2>/dev/null || true
  cat chroot/etc/systemd/system/triggerhappy.service.d/game-table.conf 2>/dev/null || true
} > "$out/build-notes.txt"
cd /
ls -l "$out"
