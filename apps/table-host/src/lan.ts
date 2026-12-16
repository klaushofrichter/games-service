// The table's address on its network, followed while it runs (D-415): a laptop joins a Wi-Fi after the table started,
// changes networks, or loses its network. Without PUBLIC_URL the QR code and the local address are always the current
// address; without any address the board says the table is not on a network instead of showing 127.0.0.1.
import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";

/**
 * The computer's address for phones on its network: the one of the interface the default route uses (no packet is
 * sent: a UDP "connection" only picks the route), else the first IPv4 address of an interface that isn't loopback or
 * link-local (169.254.x.x: no DHCP answered), else null: not on a network.
 */
export async function lanAddress(): Promise<string | null> {
  const viaRoute = await new Promise<string | null>((done) => {
    const s = createSocket("udp4");
    s.on("error", () => (s.close(), done(null)));
    s.connect(53, "192.0.2.1", () => {
      let a: string | null = null;
      try {
        a = s.address().address;
      } catch {}
      s.close();
      done(a);
    });
  });
  if (usable(viaRoute)) return viaRoute;
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && usable(a.address)) return a.address;
  }
  return null;
}

/** An address phones can reach: IPv4, not unspecified, not loopback, not link-local. */
export function usable(a: string | null | undefined): a is string {
  return !!a && /^\d+\.\d+\.\d+\.\d+$/.test(a) && a !== "0.0.0.0" && !a.startsWith("127.") && !a.startsWith("169.254.");
}

/**
 * Asks `find` every `ms` (and once at once) and calls `onChange` when the answer is new: an address that appears,
 * changes or goes (null). Returns a function that stops it. The timer doesn't keep the process alive.
 */
export function watchLan(find: () => Promise<string | null>, onChange: (address: string | null) => void, ms = 5000): () => void {
  let last: string | null | undefined;
  let busy = false;
  let stopped = false;
  const look = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const a = await find().catch(() => null);
      if (!stopped && a !== last) {
        last = a;
        onChange(a);
      }
    } finally {
      busy = false;
    }
  };
  void look();
  const timer = setInterval(() => void look(), ms);
  timer.unref();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
