# Write the Game Table USB stick

How to put [game-table-usb-stick.iso](https://github.com/klaushofrichter/games-service/releases/download/local-table/game-table-usb-stick.iso)
on a USB stick, on a Mac, on Windows and on Linux. Back to the website:
[Easy start: a USB stick](https://games.skylar.technology/#usb-stick). Starting a PC from the stick, and what it keeps:
[Game Table on a USB stick](usb-stick.md).

The image must be written to the **whole stick**, byte for byte: not copied onto it as a file, and not by a tool that
makes its own "bootable stick" from it (such as UNetbootin). **Everything on the stick is erased.** A stick of 2 GB or
more.

**balenaEtcher:** recent versions fail on a Mac with *Error opening source … requestMetadata is not a function* (a fault
of Etcher, not of the image). Use the Raspberry Pi Imager or the Terminal instead, as below.

## 1. Download and check

Download the image and the checksums from the
[release page](https://github.com/klaushofrichter/games-service/releases/tag/local-table):
`game-table-usb-stick.iso` (about 900 MB) and `game-table-SHA256SUMS.txt`. The check proves the download is complete
and unchanged; its result must be the line for `game-table-usb-stick.iso` in `game-table-SHA256SUMS.txt`.

| System | Check (in the download folder) |
| --- | --- |
| Mac (Terminal) | `shasum -a 256 game-table-usb-stick.iso` |
| Windows (PowerShell) | `Get-FileHash .\game-table-usb-stick.iso` |
| Linux | `grep ' game-table-usb-stick.iso$' game-table-SHA256SUMS.txt \| sha256sum -c -` (it says OK) |

## 2. Write it

### Mac

**With the Raspberry Pi Imager** (free, recommended):

1. Install the [Raspberry Pi Imager](https://www.raspberrypi.com/software/) and plug in the stick.
2. Open it. Under the device, any choice will do (*No filtering* if it is offered).
3. Under the operating system, scroll to the end and choose **Use custom**, then `game-table-usb-stick.iso`.
4. Under storage, choose the USB stick: check its name and size.
5. Go on; when it asks about **OS customisation**, choose **No** (that is for Raspberry Pi systems only).
6. Confirm that the stick is erased, and type your Mac password when asked. It writes, then verifies.
7. When it is done, macOS may say *The disk you inserted was not readable by this computer*. That is expected (the
   stick holds Linux): click **Eject**.

**With the Terminal** (no app needed): find the stick **by its size** (and name) as `/dev/diskN`. The disk you name is
erased completely, so never take one whose size you don't recognise.

```sh
diskutil list external
diskutil unmountDisk /dev/diskN
sudo dd if=game-table-usb-stick.iso of=/dev/rdiskN bs=4m status=progress
diskutil eject /dev/diskN
```

`rdiskN` (with the r) writes much faster than `diskN`. If `unmountDisk` says *Unmount was dissented by … mds_stores*,
Spotlight is reading the old stick: `diskutil unmountDisk force /dev/diskN` is safe here, as the stick is erased
anyway. Then the same *not readable* message as above: **Eject**.

### Windows

**With Rufus** (free):

1. Download [Rufus](https://rufus.ie) and plug in the stick.
2. Under *Device*, choose the stick: check its name and size.
3. *SELECT* `game-table-usb-stick.iso`, then *START*.
4. When Rufus asks how to write an *ISOHybrid* image, choose **Write in DD Image mode**. Confirm that the stick is
   erased.
5. Windows may then offer to format the stick, or say it can't read it: choose **Cancel**.

**Or with the Raspberry Pi Imager**, the same steps as on the Mac (it asks for administrator rights instead of a
password).

### Linux

**With the Terminal:** `lsblk` shows the stick as `/dev/sdX`; check its size and model, as the disk you name is erased.

```sh
lsblk
sudo dd if=game-table-usb-stick.iso of=/dev/sdX bs=4M conv=fsync status=progress
```

**Or with GNOME Disks:** choose the stick, then the ⋮ menu, **Restore Disk Image…**, and `game-table-usb-stick.iso`.
**Or with the Raspberry Pi Imager** (often in the distribution's packages as `rpi-imager`), the same steps as on the
Mac.

## 3. Start a PC from it

Plug the stick into the PC and choose it in the PC's one-time boot menu at power-on (HP: Esc, then F9; Dell and
Lenovo: F12). Let the first start finish on its own: it prepares the stick's memory and restarts once. All the details:
[Game Table on a USB stick](usb-stick.md#start-the-computer-from-the-stick).
