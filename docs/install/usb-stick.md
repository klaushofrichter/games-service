# Game Table on a USB stick

A USB stick that turns an ordinary PC or laptop into a table for one evening: plug it in, start the computer from it,
and the board fills the screen. Players join with their phones by the QR code on the board, as on any table. Nothing
is installed on the computer, and **the computer's own disks are never used**: power off, take the stick out, and the
computer is as it was (D-414).

> **Use at your own risk.** The stick is provided as is, without warranty (see the
> [Terms](https://games.skylar.technology/terms)). It is built and tested not to change the PC, but every PC is
> different: back up anything important first, and if the PC uses BitLocker, have its recovery key at hand. Writing
> the stick erases everything on it.

- **For:** Intel or AMD PCs and laptops (x86-64, 64-bit) of the last ten years or so, with UEFI (Secure Boot on or
  off) or a legacy BIOS. Not for Apple computers with Apple chips, not for ARM computers (a Raspberry Pi: see
  [Linux](linux.md)).
- **Inside:** Debian Linux (stable, "trixie"), Chromium, Node.js 26 and the table (the [Linux package](linux.md)),
  with its built-in games and the games of [extra-games](https://github.com/klaushofrichter/extra-games) and
  [minor-games](https://github.com/klaushofrichter/minor-games), as they were on their `production` branch when
  the stick's image was built. Nothing needs to be downloaded: the table starts without the internet. With the
  internet, it brings these games up to date from GitHub at every start.
- **With the internet also:** FM-1 Synth from [synth-game](https://github.com/klaushofrichter/synth-game), GE150 Pro from
  [ge150pro-game](https://github.com/klaushofrichter/ge150pro-game) and Smart Box from
  [smartbox-game](https://github.com/klaushofrichter/smartbox-game), which need a device or firmware. The first start
  that has the internet downloads them (or the restart of the table after a game key is entered); from then on they are
  on the stick.
- **Local only:** the table runs without the Game Table service, as a local table does: players here, on the same
  network, no remote players and no join from anywhere. No account, no secrets are on the stick.
- **It updates itself:** at a start with the internet the stick downloads new versions of the games and of Game Table
  itself, with its built-in games, and keeps them in its memory. If a new version of Game Table doesn't start, the stick
  goes back to the one before it. The system round the table (Linux, the browser, the Wi-Fi page) stays as it was
  written: a newer one means writing the stick again (which starts its memory afresh). Sticks with a version
  before 2026.12.28.5 (on the board: *Advanced*, *Platform*) update only the downloaded games; write them again once.

## What you need

- A USB stick of **2 GB or more**: the image is about 900 MB, and the memory needs at least 256 MB after it; a bigger
  stick leaves more room for the table's data and game updates. Everything on it is replaced. A USB stick that the
  computer counts as *removable* is best: only on such a stick does the table keep its memory (see
  [What is kept](#what-is-kept-and-where)). Almost all USB sticks are; some USB SSDs and card readers aren't.
- The image, about 900 MB, on the release page beside the installers:
  [game-table-usb-stick.iso](https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-usb-stick.iso), and the checksums of all downloads,
  [game-table-SHA256SUMS.txt](https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-SHA256SUMS.txt).
- A network for the phones: the computer's Ethernet cable to the router, or a Wi-Fi network you choose on the board.

## Write the stick

Check the download, then write the image to the whole stick (not to a partition, not as a file on it). Step by step for
a Mac, Windows and Linux: **[Write the Game Table USB stick](write-usb-stick.md)**. In short: on a Mac with the
[Raspberry Pi Imager](https://www.raspberrypi.com/software/) or `dd` in the Terminal (recent balenaEtcher fails there
with *requestMetadata is not a function*); on Windows with [Rufus](https://rufus.ie) in **DD Image mode** or the
Raspberry Pi Imager; on Linux with `dd`, GNOME Disks or the Raspberry Pi Imager.

## Start the computer from the stick

Plug the stick in, then start the computer **once** from it with the computer's boot menu. Don't change the saved
boot order in the firmware settings: the next normal start is the computer's own system again.

| Computer | Boot menu at power-on |
| --- | --- |
| HP | Esc, then F9 |
| Dell | F12 |
| Lenovo | F12 (some: the Novo button) |
| ASUS | F8 or Esc |
| Acer | F12 (it may need to be switched on in the BIOS: *F12 Boot Menu*) |
| MSI, Gigabyte, ASRock | F11, F12 or F8 |
| Windows 11, any computer | Settings › System › Recovery › Advanced startup › *Restart now*, then *Use a device* |

Choose the USB stick (on UEFI computers it is often named *UEFI: <the stick's brand>*). The boot menu of the stick
shows for 3 seconds and starts *Game Table* by itself (the other entry, *Game Table without memory*, is
below).

- **Secure Boot can stay on.** The stick starts with Debian's boot loader and kernel, which are signed for Secure Boot
  (Microsoft's UEFI CA). Don't switch Secure Boot off for it: on a Windows computer with BitLocker (most new laptops),
  changing Secure Boot makes Windows ask for the BitLocker recovery key at its next start. Starting once from the
  boot menu changes nothing that BitLocker checks.
- **The first start** takes a minute longer: the stick makes its memory partition and starts again by itself. Then
  the board appears. Meanwhile the screen shows *preparing the stick's memory: do not switch off or unplug*; let it
  finish. A first start that was switched off anyway makes the memory again at the next start. Later starts take 30 to 90 seconds, depending on the stick and the computer: most of it is
  reading the system from the stick, so a fast USB 3 stick (in a USB 3 port, often blue) starts much faster than a
  slow or USB 2 one. While the table starts (and brings its games up to date when the internet is there), the screen
  stays in the board's dark green and says *Game Table is starting…* with what happens now: *Connecting to the
  network…*, *Downloading extra-games (1 of 4)…*, *Starting the table…*, or *No internet: starting with the games on
  the stick*. Private games are never named there. The board replaces it by itself (D-442).

## Playing

The board is the table's board, full screen. Phones scan its QR code; they must be on the same network as the
computer (its Wi-Fi, or the Wi-Fi of the router its cable goes to). The screen never blanks while the board runs,
also on a laptop's battery. Closing a laptop's lid does nothing: the board keeps running (keep it open to see it).

**Sound and brightness.** The sound starts at 90 % (the sound card's speaker and master controls up and unmuted),
since laptops often start low or muted. The laptop's volume and brightness keys work (often Fn with F-keys), also
without a desktop; and on the board, **Advanced › This computer › Wi-Fi, private games (game key), keyboard and
power** has *Sound* (a volume slider, mute, a test sound) and *Screen brightness* (where the screen has a backlight).
A game's own volume comes on top of the computer's.

**The screensaver** (after an hour without input, as on every table) shows the desktop backgrounds (D-435, the
default since D-441): a new one every half hour, fading in over the last, with a small white clock and the table's
join QR code with *Scan to join* in the upper left, drifting slowly so that nothing burns into the screen. They come
with the table, so they show offline too. A phone that scans it (opens the join page) or joins wakes the board, as a
touch does, and so does a touch on a phone at the table that rests with the board (D-443): the board and every phone
come back; it goes dark again after the usual time. Settings › Display › *The screensaver shows* **Clock** has a dim
clock on black instead.

**The time zone.** The stick starts in UTC (it can't know where it is), so its clock first shows UTC. The first phone
at the table that opens the join page or joins says its time zone, and the stick takes it: the board's clock and
screensaver show the local time with the zone's short name (*CST*), and the zone is kept on the stick for the next
starts. Later phones don't change it. On the board, **Advanced › This computer › Wi-Fi, private games (game key),
keyboard and power**, part *Time zone*, says which zone is in use and where it came from (*Central Time
(America/Chicago), from a phone at this table*, *set here*, or *Not set: UTC*); choose an area and a zone there to set
one by hand (it then wins over the phones), or *Use the phones' time zone* to go back. Only the time zone is taken
from a phone, and it stays on the computer. It changes only the system's zone setting: the computer's hardware clock
stays as it is (below, *Safety*).

**About this computer**, at the end of that page, lists the computer's model, the Linux kernel, the graphics, sound
and Wi-Fi hardware with their drivers, the backlight, the keyboards and the last keys pressed: if something doesn't
work on a computer (no sound, keys that do nothing), a photo of that list tells what to fix.

## Network and Wi-Fi

- **Ethernet** works by itself: plug the cable in (before or after the start).
- **Wi-Fi:** on the board, open **Advanced** (the hammer-and-wrench button beside the gear), then under *This
  computer* **Wi-Fi, private games (game key), keyboard and power › Open…**. The page lists the Wi-Fi networks nearby: choose one, type its
  password (with the keyboard, or with the keyboard on the screen) and *Connect*. The network is kept on the stick and
  used at every start from then on. *Back to the board* returns to the board. The same page forgets saved networks.
- **Keyboard:** the page also sets the keyboard's layout (English US at first), for typing passwords. It is kept too.
- **The QR code follows the network.** Without a network the board says *This computer is not on a network* (with a
  button to this page) instead of a QR code; once Wi-Fi or a cable connects, the QR code and the address under it
  appear by themselves, within a few seconds. A remembered Wi-Fi or a plugged-in cable is given up to 20 seconds at
  the start, so the first board usually has it already.
- If the phones can't join: check that they are on the same network, not on mobile data or a guest Wi-Fi.

Why a page of its own, not part of the board's settings: choosing a Wi-Fi network is the computer's business, not the
table's, and only this stick can do it. The table only links to the page (`TABLE_COMPUTER_PAGE`, a generic link any
table's starter can set), and the page uses NetworkManager, Debian's own network manager.

## Private games with a game key

A game key (`gtk_…`) downloads the private games it covers from games.skylar.technology, without a GitHub account.
It comes from whoever runs the Game Table service: for games.skylar.technology, ask Klaus, who makes it in the console
under *Game keys* ([how a key is made](private-games.md#for-whoever-runs-the-service-making-a-key)). On the board: **Advanced › This computer › Wi-Fi, private games (game key), keyboard and power**, part *Private games*. (Advanced › This computer also has a line *Private games*: the
saved key's first characters and until when it downloads, and the games that came with it.)

1. Type the key into the field (with the keyboard, or the keyboard on the screen) and press **Download**. Or press
   **Type it on a phone…**: the page shows a QR code; scan it with a phone on the same Wi-Fi, paste the key there and
   send it. That page works once, for five minutes, only while the computer page shows its QR code, and only from
   the table's own network.
2. The page shows the answer: the games that came, or why not (a wrong, expired or revoked key; no internet).
3. **Restart the table with the games** puts them on the board (a game that is on ends). The board's notice says
   they came as installed packages with a game key.

The key is saved where the table's starter keeps it (`game-key` in its folder, readable by the table's user only), on
the stick's memory partition, so every start with the internet brings newer versions by itself. **Without memory**
the key and the games last until power off. **Forget the key…** asks first, naming the games (*Forget the key and
remove its 3 games from this stick?*), then deletes the key and removes the games that came with it, only those, and
the table restarts without them. The page never shows the key again in full, only its first characters
(`gtk_AbC12…`), and nothing logs it. Like the Wi-Fi passwords, the saved
key is on the stick unencrypted: whoever has the stick can read it.

**Before handing the stick on:** *Forget the key…* removes the key and its games. The stick's memory also holds the
Wi-Fi networks with their passwords, the table's name, settings and game logs: to leave nothing of yours, write the
image to the stick again (that starts its memory afresh).

## What is kept, and where

At the first start, the stick makes a second partition, labelled `persistence`, in its free space after the image
(live-boot's *persistence*). Kept there, from start to start:

| What | Where (on the running system) |
| --- | --- |
| The table: its name, settings, game data, game logs, the games updated from GitHub | `/home/table/.local/share/game-table` |
| What the board and the games keep in the browser, written at the end (the browser itself works in the computer's memory) | `/home/table/.local/share/game-table/kiosk-browser` |
| The keyboard's layout, the stick's own logs | `/home/table/.config/game-table-iso`, `/home/table/.local/share/game-table-iso` |
| Wi-Fi networks and their passwords | `/etc/NetworkManager/system-connections` |
| A game key, and the private games it downloaded | `/home/table/.local/share/game-table` (`game-key`, `repos/`) |
| The system's journal (at most 64 MB), to find out what went wrong at a start | `/var/log/journal` |

That is all (`persistence.conf`: `/home union`, `/etc/NetworkManager/system-connections union` and
`/var/log/journal union`; sticks made before D-445 keep only the first two). Everything else
is the image as it was built, fresh at every start. The Wi-Fi passwords are on the stick unencrypted: whoever has the
stick can read them.

- **Without memory:** on a stick that isn't *removable* (some USB SSDs), from a CD or DVD, or when the stick has less
  than 256 MB free, no memory partition is made: the table runs, and forgets everything when the computer is off.
- **A start without memory, once:** in the stick's boot menu (it shows for 3 seconds), choose *Game Table without
  memory (nothing is kept)*: nothing is read from or written to the memory partition.
- **To forget everything:** write the image to the stick again.

## The computer stays as it was

Klaus's first requirement: starting from this stick must never write to, mount, change or depend on the computer's
own disks or settings. It is enforced in several layers:

1. **Finding the live system** by its own name only: the kernel's command line says
   `live-media=/dev/disk/by-label/GAMETABLE`, and the stick's live-boot is changed so that it waits for that device and
   never goes on to search the computer's disks (it would mount them read-only to look, and a read-only mount of a
   Linux file system that wasn't shut down cleanly still writes its journal).
2. **Memory only on the stick:** `persistence-media=removable-usb` and `persistence-storage=filesystem` (live-boot's
   strictest): it looks for the memory partition only on removable USB disks, and only as a partition, never as a
   file inside some disk's file system.
3. **No swap, no hibernation:** `noswap`, `noresume`, `systemd.swap=0` on the command line, `RESUME=none` in the
   initramfs, swap and hibernation switched off in systemd (masked units, `sleep.conf`), polkit refuses hibernation.
   The live system never uses a swap partition of the computer and never resumes a hibernated system from it.
4. **No automatic partitions or mounts:** `systemd.gpt_auto=0` (systemd doesn't mount partitions it recognizes), no
   `/etc/fstab` entry for any disk, no udisks2, no file manager, no automounter; polkit refuses every udisks2 action,
   and a udev rule hides the computer's disks from any disk manager. No fsck runs (there is nothing in fstab to check).
   No RAID or LVM tools are on the stick, so nothing is assembled.
5. **No boot loader installation, no firmware variables:** no GRUB packages in the running system (only the image's
   own boot loader, on the stick), no `os-prober`, no `efibootmgr`; the firmware's variables
   (`/sys/firmware/efi/efivars`) are mounted read-only; systemd's units that write them (boot random seed, boot
   counting, hibernation location) or the TPM are masked. The boot order is never changed: you start from the stick
   with the boot menu.
6. **The hardware clock is never written; the system clock follows the network.** Windows keeps the computer's
   hardware clock (RTC) in local time, and the stick reads it as UTC: in US Central its clock starts 6 hours behind,
   and secure connections (GitHub, the game key service) fail because their certificates look not yet valid. So,
   once online, the stick sets its **system** clock from the network: it measures the offset against well-known NTP
   servers (`2.debian.pool.ntp.org`, and `time.cloudflare.com` with NTS, with `chronyd -Q`, which only measures) and
   steps the clock with `date` at once however far off, again every 15 minutes; where a network blocks NTP, once from
   the `Date` header of two web servers (plain HTTP, checked against each other and the image's build time). The
   hardware clock is never written: setting the clock this way leaves the kernel's clock marked unsynchronised, so the
   kernel never writes the RTC (its 11-minute mode, `CONFIG_RTC_SYSTOHC`); no time daemon runs (chrony's and
   systemd-timesyncd would mark it synchronised), no `hwclock`, and `/etc/adjtime` says UTC. Windows' clock is right afterwards. The table waits up to 30 seconds for the clock before
   it updates its games, and a game key's download up to 20 seconds. The computer page shows the clock's state
   (*Network*); offline, the clock is the hardware clock read as UTC. The time zone (from the first phone, or chosen
   on the computer page) is only the system's setting (`timedatectl set-timezone`, `/etc/localtime`): with
   `/etc/adjtime` in UTC it never touches the hardware clock, and polkit lets the board's user change the zone only,
   never the time, the hardware clock's mode or time synchronisation.
7. **The memory partition** is made by a script that refuses unless everything checks out: it takes the disk the
   live system was started from (the device behind `/run/live/medium`), requires it to be removable and on USB,
   requires it to start with this image (its ISO 9660 volume `GAMETABLE`) and to have the image's own partition table
   (an MBR that doesn't protect a GPT, only partitions inside the image, a free entry; the image's hybrid GPT, which
   Linux doesn't use, stays as it is), and at least 256 MB free after the image. Then it
   writes one 16-byte partition entry and formats the new partition; it never touches another disk. Otherwise it
   says why in the journal (`journalctl -u game-table-persistence`) and the table runs without memory. A stick whose
   memory partition live-boot uses is left as it is. A partition cut short at an earlier first start (its entry without
   a file system, or a file system without `persistence.conf`) is made again, only when it is the entry the script
   adds (the last, right after the image) and holds no file system or the script's own (D-445). The computer page
   warns under *Power* when the stick has no memory.

**Tested:** the installers' workflow (*local-table-packages*) builds the image with the packages and starts the image in QEMU five times with a virtual internal disk (GPT with a
Linux file system flagged as needing journal recovery, so that even a read-only mount would write to it, a swap
partition and an EFI system partition): UEFI with Secure Boot and Microsoft's keys from a USB stick without the
internet (the memory partition is made, the table answers), the same stick with the internet (the games are updated,
the memory is kept, a phone-like request with a time zone sets the stick's zone), the same stick again offline (the
zone is kept, the hardware clock is still in UTC), the same stick with its memory partition's file system wiped (as a
first start switched off half way: the memory is made again), and legacy BIOS from a CD. The internal disk's sha256 is the same
before and after.

## Leave

Power off: **Advanced › Wi-Fi, private games (game key), keyboard and power › Power off**, or **Advanced › Quit the table…** (the computer
powers off after the table quits; so does closing the board's browser with Alt+F4), or press the computer's power
button briefly. Wait until it is off, then take the
stick out. The next start is the computer's own system.

## Limits

- **Drivers:** Debian's kernel and the firmware for common Intel, AMD, Realtek, MediaTek, Atheros and Broadcom Wi-Fi
  and graphics, and Intel's SOF sound, are on the stick. Very new hardware may need a newer kernel; a Wi-Fi adapter
  without a free driver (some Broadcom ones) won't work: use Ethernet or a USB Wi-Fi adapter.
- **NVIDIA graphics** run with the free `nouveau` driver (no NVIDIA driver on the stick): fine for the board, but some
  new cards show only a basic picture.
- **Secure Boot** works with Microsoft's third-party UEFI key (*Microsoft UEFI CA*), which almost all PCs trust. Some
  computers sold as *Secured-core PCs* trust only Windows' own key by default: there the stick doesn't start until
  *Allow Microsoft 3rd party UEFI CA* is switched on in the firmware settings (on such a computer with BitLocker,
  have the recovery key at hand first).
- **Touch screens** work as a mouse does, through libinput. Typing a Wi-Fi password without a keyboard: the computer
  page has its own keyboard on the screen.
- **Sound** comes through PipeWire; FM-1 Synth and the games' sounds play on the computer's speakers. Some laptops'
  speaker amplifiers need a newer Linux kernel than the stick's (Debian 13's 6.12): some Samsung Galaxy Book models
  stay very quiet or silent there, and their Fn keys need the `samsung-galaxybook` driver (kernel 6.14 and later).
  *About this computer* shows the kernel and the sound hardware.
- **Keys** that send no key event at all on this kernel (some laptops' Fn keys go through a vendor driver) do nothing;
  the computer page's sliders do the same.
- **Private games** come with a game key only ([below](#private-games-with-a-game-key)); the stick never signs in to
  GitHub.
- **Join from anywhere** (the Game Table service) is off: there is no way on the stick yet to connect the table to the
  service.
- **The computer's clock** is the network's once online. Offline it is the hardware clock read as UTC, so it may be
  off by the time zone (Windows): the game logs' times then are too; nothing else on the board depends on it.
- **The time zone** is UTC until a phone at the table opens the join page or joins (or one is chosen on the computer
  page); a stick that travels keeps the first zone until it is changed there.

## When the stick does not get to the board

The stick keeps what it knows about its starts on its memory partition, and another Linux computer can read it
(D-540). Plug the stick in there, and run:

```sh
curl -fsSLO https://raw.githubusercontent.com/klaushofrichter/games-service/main/scripts/iso/stick-logs.sh
sudo bash stick-logs.sh
```

It finds the stick, mounts its memory partition read-only, changes nothing on it, and writes
`game-table-stick-logs-<date>.tar.gz` into the folder you are in. Send that file with your report. In it:

| File | What it holds |
| --- | --- |
| `game-table-iso/session.log`, `starter.log`, `computer-page.log` | The board's session, the table's starter and the computer page, start by start |
| `game-table-iso/browser.log` | What the browser itself said at the last start, and at the one before (`browser.log.1`). On sticks made from 31 December 2026 on |
| `game-table-iso/diagnostics/` | A snapshot of each of the last six starts, from inside: the disks and how full the memory is, what failed, the display manager's and the X server's logs, the windows on the screen, the kernel's warnings. Written 45 seconds into a start, then every 2 minutes for 15 minutes, and once more at shutdown (also by the power button). On sticks made from 31 December 2026 on |
| `journal-start0.txt` … | The system's journal of the last five starts |
| `memory-partition.txt`, `stick.txt`, `file-system-check.txt` | How full the memory partition is, its largest folders, the stick's partition table |

Left out: Wi-Fi passwords, a saved game key, the browser's profile, game logs and game data. The journal can name
Wi-Fi networks the stick saw.

**A screen that stays dark or grey** while the table has started (D-541): the browser did not load its first page.
The stick notices after a minute and a half (two and a half on sticks before 31 December 2026) and starts the browser again; if that does not help, once more
with software drawing, which needs nothing of the computer's graphics driver. A computer that needed it gets it at
once at its next starts. So wait five minutes before you switch off, and send the logs either way.

**What the screen says while it starts** (D-543): *Game Table is starting*, with three dots that move, from the
moment the board's session begins until the starting page is drawn. After 40 seconds it adds that this can take a
few minutes on a slow stick, and it says so when the browser is started again. If the browser never comes, the
words stay: switch off with the power button and send the logs.

The dots only show that the computer is alive; they don't measure anything. How far the start is, the starting page
says, with its steps, as soon as the browser draws it.

**The other two moments without a board** (D-544) have a notice in the middle of the dark screen: at the very first
start, that the stick is being prepared and the computer restarts by itself; and at the end, that the stick is still
being written to. **Take the stick out only when the computer is off** (its own light is out, and the stick's too).

**Games from memory** (D-543): a stick reads far slower than a disk, which shows when a game opens for the first
time. Once the board is up, the stick reads its system and its games into the computer's memory, quietly, if at
least 3 GB stay free for the table afterwards; from then on games open from memory. Nothing is copied to the
computer's disks, and the memory is given back by itself when programs need it. `session.log` says what it did
(`memory: 31824 MB in this computer, … read into memory in 95 s (21 MB/s)`), and the diagnostics hold the
computer's processor and memory, the speed of the USB port the stick is in, and how fast the stick read 32 MB.

A stick **without** a memory partition (it is made at the first start) has kept nothing; the script says so, which
is itself worth knowing. By hand, without the script: the partition is labelled `persistence`, and the logs are in
`home/rw/table/.local/share/game-table-iso/` and `var/log/journal/rw/` on it.

## Tested on

| Computer | Firmware | Result |
| --- | --- | --- |
| QEMU/KVM, OVMF (UEFI, Secure Boot on, Microsoft keys), USB stick | UEFI | the workflow's test: board, memory partition, internal disk unchanged |
| QEMU/KVM, SeaBIOS, CD | legacy BIOS | the workflow's test: board, no memory partition, internal disk unchanged |
<<<<<<< HEAD
| Samsung Galaxy Book2 Pro 15", NP950XCJ (Klaus) | UEFI | boots from a 2 GB stick, memory partition and all (slowly: a slow USB stick), the board and the built-in phone work, Wi-Fi through the computer page works. Found: the QR code stayed on 127.0.0.1 after Wi-Fi was connected (the table started without a network); fixed by D-415, the QR code now follows the network. A restart with a saved Wi-Fi and the internet: the Debian logo after 12 s, a black screen with the pointer (X) after 60 s, Chromium's white window after 125 s, the board's *Pick a game* after 140 s; then the QR code had 192.168.1.40 and phones joined. *Quit the table* powers off within seconds. (Measured before the browser opened at once on a starting page; to be measured again.). Later stick (2026-12-16): works well; a private game played with a game key entered from the phone, and after a restart the Wi-Fi and the game key were kept. The clock is set from the network (the CERT_NOT_YET_VALID of the stick before is gone) |
| HP ENVY 16-h1xxx, 32 GB, Windows 11, BitLocker (Klaus) | UEFI, Secure Boot on | the image of 2026-12-30: the first start after one restart of its own (USB is first in its boot order), Wi-Fi, private games with a game key, phones, sound keys. Still to be seen: Windows starts afterwards without the recovery key and with the right time |
=======
| Samsung Galaxy Book2 Pro 15", NP950XCJ (Klaus) | UEFI | boots from a 2 GB stick, memory partition and all (slowly: a slow USB stick), the board and the built-in phone work, Wi-Fi through the computer page works. Found: the QR code stayed on 127.0.0.1 after Wi-Fi was connected (the table started without a network); fixed by D-415, the QR code now follows the network. A restart with a saved Wi-Fi and the internet: the Debian logo after 12 s, a black screen with the pointer (X) after 60 s, Chromium's white window after 125 s, the board's *Pick a game* after 140 s; then the QR code had 192.168.1.40 and phones joined. *Quit the table* powers off within seconds. (Measured before the browser opened at once on a starting page; to be measured again.). Later stick (2026-12-16): works well; a private game played with a game key entered from the phone, and after a restart the Wi-Fi and the game key were kept. The clock is set from the network (the CERT_NOT_YET_VALID of the stick before is gone). The image of 2026-12-30 (D-541, D-543), after the one of 29 December had stayed grey there: the boot picture, one restart to prepare the memory, *Game Table is starting*, the lobby; Wi-Fi and a game key entered and private games downloaded quickly; the power button switches it off (the screen is dark at once, the stick is written to for some 15 s more); the next start works as expected |
| HP laptop, Windows 11, BitLocker (Klaus) | UEFI, Secure Boot on | pending: boot menu (Esc, F9), board, Wi-Fi, sound, touchpad, memory after a restart, Windows starts afterwards without the recovery key and with the right time |
>>>>>>> origin/main

## Before a stick is published: one start on a real computer

The workflow starts every image in a virtual PC. That is not enough: the image of 29 December 2026 passed there and
showed nothing but a grey screen on a laptop (D-541). So no image is published before a person has started it on at
least one real computer (D-542; Klaus does this for games.skylar.technology).

1. **Build and test:** Actions › *local-table-packages* › Run workflow, with os *all* and without *publish*. The
   run's summary names its number.
2. **Start that run's stick on a real computer:** download the artifact `package-usb-stick` from the run (kept for 7
   days), write it to a stick, and start a computer from it. Look at:

   | Step | What to do and see |
   | --- | --- |
   | **First start** | |
   | 1 | Game Table's picture shows (the boot menu) |
   | 2 | The screen says that the stick is prepared; the computer restarts by itself, once |
   | 3 | The picture again, *Game Table is starting*, then the lobby |
   | 4 | Enter the Wi-Fi and a game key (*Advanced › This computer*); the table restarts |
   | 5 | The private games are in the lobby |
   | 6 | The power button: the screen says that the stick is still written to; the computer goes off and the stick's light stops |
   | **Second start** | |
   | 7 | The lobby after a while, without entering anything: the private games are there |
   | 8 | The network is on: the board's QR code brings a phone to the table |

   If anything is wrong, run `stick-logs.sh` on the stick ([above](#when-the-stick-does-not-get-to-the-board)) and
   send the file; nothing is published.
3. **Publish:** Run workflow again with *publish*, *from_run* = the number of the run of step 1, and
   *stick_confirmed* = who started it on which computer, and when (for example `Klaus, Samsung NP950XCJ, 31 Dec`).
   This run builds nothing: it publishes the files of the run that was tried, the installers with the stick. Without
   the run's number or the confirmation it refuses.

<<<<<<< HEAD
**Write the result down** in this table, also when a step failed, and the computer in [Tested on](#tested-on) when it is new.

*How fast do games open?* (optional, for the reading into memory): in the first start open Leeward once, not counted. In
the second, open it as soon as the lobby shows and count the seconds. In the third, wait ten minutes, then the same.
The restarts between are needed: a game opened before opens faster anyway.

| Date | Image (run) | Computer, by whom | Steps seen | Remarks |
| --- | --- | --- | --- | --- |
| 2026-12-30 | 52790448264 | Samsung NP950XCJ, Klaus | 1 to 5, 7 and 8 good; 6: off, but without a notice (not in this image) | The restart of step 2 came without an explanation on the screen; the private games were downloaded very fast; the stick's light went on for some 15 s after the screen was dark. All three led to D-544. From the logs: the browser hung at the first start and came at the second try, after 156 s (D-546); 897 MB were read into memory in 7 s |
| 2026-12-30 | 52790448264 | HP ENVY 16-h1xxx, Klaus | 1 to 5, 7 and 8 good; 6: off, without a notice (not in this image) | Harmless firmware errors on the screen at the first start (D-544). The key for a darker screen did nothing (fixed, D-544), sound keys good. Two fingers did not move the lobby's big picture (D-547). From the logs: the browser hung at the first start here too and came at the second try, after 153 s; copying the games took 52 s (D-546) |
=======
**The stick alone** (D-545): the same three steps with os *usb-stick* in both runs. The packages on the release stay as
they are; the release's text names the stick's own commit.

Add the computer and what was seen to [Tested on](#tested-on).
>>>>>>> origin/main

## For developers

The image is built with the installers by `.github/workflows/local-table-packages.yml` (jobs *stick* and *stick-test*;
os *usb-stick* builds and tests it alone) from `scripts/iso/`: `prefill.sh` (the starter's home with
the games, made by the package's own starter), `build-iso.sh` (live-build in a Debian container), `config/` (package
lists, the chroot hook, the session, the memory partition's script, the computer page, the starting page) and
`boot-test.py` (QEMU).

The start's screen (D-442): the session paints X's background in the felt colour (`xsetroot`) and opens Chromium
with `--force-dark-mode` (its window is dark until a page draws, not white) on `starting.html`, a file of the stick,
so it shows before any server answers. The session writes its steps (`## network 20`, `## online`, `## offline`,
`## starter`) and the starter's first lines (`Downloading owner/repo (1 of 4) ...`) into
`$XDG_RUNTIME_DIR/game-table-iso-progress`; the computer page turns them into what the page shows
(`boot-progress.mjs`, served as JSON at `/boot-status.json`), naming only the public repositories of `GAME_TABLE_PUBLIC_REPOS`.
Chromium's window can still be white for a moment before its first page, so `cover.mjs` (D-467) keeps a felt-coloured
window on top of everything until the page says that it is drawn (`/boot-status.json?drawn=…`; the computer page writes
`$XDG_RUNTIME_DIR/game-table-iso-drawn`), at most 45 s; check: `scripts/e2e/stick_cover.py` (needs Xvfb).
The page goes to the board as soon as the table answers `/health`. Browser check: `scripts/e2e/stick_starting.py`;
`boot-test.py` looks at the screen while start B runs (never white, the felt colour before the table answers).
`tests/usb-stick.test.ts` checks the sources: only these public repositories, the boot options, no forbidden
packages. Decision: D-414.
