// The local address's QR code on a connected table's lobby (D-409): the board's QR code is a link on the game service
// (D-405), and the table's own address under it opens a small window over the QR code with a QR code of that address,
// the one a table without the service shows. What decides whether it is offered, and the window's state with its
// timeout; board.js draws it.

/**
 * The window closes by itself after this long, so the board doesn't stay on the local QR code once the person walked
 * away (Claude's default, not Klaus's ask). 0 keeps it open until it is closed.
 */
export const LOCAL_QR_MS = 60_000;

/**
 * Whether the board offers the local address's QR code: only the table's own board (a remote board has no QR code),
 * in the lobby's join panel and the windows with a code to join (D-585) of a table whose QR code goes through the game service while it is connected. Not while
 * the connection is lost (the service's QR code stays, with its warning), not on a table without the service (its QR
 * code is the local one already), not while no seat is free (no address shows), not when played from the board.
 * `seat`: for a window that has a seat for who comes (an exchange, also in a full game).
 */
export function localQrOffered(state, { remote = false, seat = false } = {}) {
  if (remote || !state?.joinUrl) return false;
  return !!state.joinAnywhere && state.cloud?.status === "online" && (seat || !state.noSeat) && !state.developer?.boardDeck;
}

/**
 * The picture of the local address on the table (`/qr.svg?local`, the board's only): the table draws its current join
 * link, `http://<address>:<port>/j/<4 digits>`, or that of the open exchange (`exchange`, D-585). The address it is
 * drawn for is in the picture's own address, so a new code loads a new picture.
 */
export const localQrSrc = (joinUrl, { exchange = false } = {}) => `/qr.svg?local${exchange ? "&exchange" : ""}&u=${encodeURIComponent(joinUrl)}`;

/**
 * The window's state: open or closed, closed by itself after `ms` (0: never). `onClose` is told when it closes by
 * itself, to draw the board again; `sync(offered)` closes it without telling when what the board shows no longer
 * offers it (it is drawing then).
 */
export function localQrWindow({ ms = LOCAL_QR_MS, onClose = () => {}, setTimer = (f, t) => setTimeout(f, t), clearTimer = (id) => clearTimeout(id) } = {}) {
  let open = false;
  let timer = null;
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const close = () => {
    stop();
    const was = open;
    open = false;
    return was;
  };
  return {
    isOpen: () => open,
    open() {
      stop();
      open = true;
      if (ms > 0) timer = setTimer(() => ((timer = null), close() && onClose()), ms);
    },
    close,
    sync(offered) {
      if (!offered) close();
      return open;
    },
  };
}
