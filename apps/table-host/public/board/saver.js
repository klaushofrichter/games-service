// The screensaver's join QR code and clock (D-420); board.js draws the screensaver (D-298).

/**
 * The QR code the screensaver shows, or null: the lobby's own (D-405, D-408, D-415), the same address and code. On a
 * table connected to the service the service's join link, else the table's local one. None on a remote board (no
 * QR code there), when played from the board (no phone joins, D-175), while no seat is free (D-129), and without a
 * network address, as the lobby (D-415).
 */
export function saverQr(state, { remote = false } = {}) {
  if (remote || !state?.joinUrl || state.developer?.boardDeck || state.noSeat) return null;
  const offNetwork = !!state.noNetwork && !(state.joinAnywhere && state.cloud?.status === "online");
  if (offNetwork) return null;
  return { src: `/qr.svg?u=${encodeURIComponent(state.joinAnywhere?.url ?? state.joinUrl)}`, anywhere: !!state.joinAnywhere };
}

/** Whether this browser knows `name` as a time zone. */
function knownZone(name) {
  if (typeof name !== "string" || !name) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/**
 * The time zone the board's clock uses: the computer's, where a page of it said one was set (the USB stick, D-420:
 * from a phone or chosen there), else the browser's own (undefined).
 */
export function clockZone(state) {
  const z = state?.timeZone;
  return z && z.source !== "none" && knownZone(z.name) ? z.name : undefined;
}

/**
 * The clock's words at `now` in `timeZone` (undefined: the browser's): the time, the date, and the zone's short name
 * ("CST", "UTC"; "GMT-6" where the language has no short name), so the zone in use is never a guess.
 */
export function clockText(now, timeZone, locales = []) {
  const o = timeZone ? { timeZone } : {};
  const time = now.toLocaleTimeString(locales, { ...o, hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString(locales, { ...o, weekday: "long", day: "numeric", month: "long" });
  let zone = "";
  try {
    zone = new Intl.DateTimeFormat(locales, { ...o, timeZoneName: "short" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {}
  return { time, date, zone };
}
