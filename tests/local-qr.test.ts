// The local address's QR code on a connected table's lobby (D-409): when the board offers it, the window's timeout,
// and the picture the table draws for it, which holds exactly what a table without the service puts in its QR code.
import { afterEach, describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";
import { fakeRequest, fakeResponse } from "../apps/table-host/src/remote.ts";
// @ts-expect-error plain browser module without type declarations
import { LOCAL_QR_MS, localQrOffered, localQrSrc, localQrWindow } from "../apps/table-host/public/board/local-qr.js";
import { testHost } from "./helpers.ts";

const connected = {
  joinUrl: "http://192.168.1.60:8080/j/4821",
  joinAnywhere: { url: "https://games.skylar.technology/t/ABCDEFGHJK#ABCDEFGHJKLMNPQR" },
  cloud: { status: "online" },
  noSeat: null,
  developer: { boardDeck: false },
};

describe("when the board offers the local address's QR code", () => {
  it("on a connected table's own board", () => {
    expect(localQrOffered(connected)).toBe(true);
  });

  it("not on a remote board, a table without the service, a lost connection, with no free seat or played from the board", () => {
    expect(localQrOffered(connected, { remote: true })).toBe(false);
    expect(localQrOffered({ ...connected, joinAnywhere: null })).toBe(false);
    expect(localQrOffered({ ...connected, cloud: { status: "disabled" }, joinAnywhere: null })).toBe(false);
    for (const status of ["offline", "pending", "revoked"]) expect(localQrOffered({ ...connected, cloud: { status } }), status).toBe(false);
    expect(localQrOffered({ ...connected, noSeat: "All seats are taken" })).toBe(false);
    expect(localQrOffered({ ...connected, developer: { boardDeck: true } })).toBe(false);
    expect(localQrOffered(null)).toBe(false);
  });

  it("in an exchange's window also while no seat is free: its seat is for who comes (D-585)", () => {
    const full = { ...connected, noSeat: "All seats are taken" };
    expect(localQrOffered(full, { seat: true })).toBe(true);
    expect(localQrOffered(full, { seat: true, remote: true })).toBe(false);
    expect(localQrOffered({ ...full, cloud: { status: "offline" } }, { seat: true })).toBe(false);
  });

  it("draws the open exchange's own address in its window (D-585)", () => {
    expect(localQrSrc("http://192.168.1.60:8080/j/x7", { exchange: true })).toBe("/qr.svg?local&exchange&u=http%3A%2F%2F192.168.1.60%3A8080%2Fj%2Fx7");
  });

  it("draws a new picture for a new code", () => {
    expect(localQrSrc(connected.joinUrl)).toBe("/qr.svg?local&u=http%3A%2F%2F192.168.1.60%3A8080%2Fj%2F4821");
    expect(localQrSrc("http://192.168.1.60:8080/j/0007")).not.toBe(localQrSrc(connected.joinUrl));
  });
});

describe("the window", () => {
  afterEach(() => vi.useRealTimers());

  it("closes by itself after a minute, and says so", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const w = localQrWindow({ onClose });
    expect(LOCAL_QR_MS).toBe(60_000);
    w.open();
    vi.advanceTimersByTime(LOCAL_QR_MS - 1);
    expect(w.isOpen()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(w.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closed by hand, its timer goes with it; opened again, it has a minute again", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const w = localQrWindow({ onClose });
    w.open();
    vi.advanceTimersByTime(30_000);
    expect(w.close()).toBe(true);
    expect(w.close()).toBe(false);
    w.open();
    vi.advanceTimersByTime(59_000);
    expect(w.isOpen()).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(w.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes, without telling, when the board no longer offers it; stays while it does", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const w = localQrWindow({ onClose });
    w.open();
    expect(w.sync(true)).toBe(true);
    expect(w.sync(false)).toBe(false);
    vi.advanceTimersByTime(LOCAL_QR_MS);
    expect(onClose).not.toHaveBeenCalled();
    expect(w.sync(true)).toBe(false); // offered again, it stays closed until it is opened
  });

  it("without a timeout (0) it stays open until closed", () => {
    vi.useFakeTimers();
    const w = localQrWindow({ ms: 0 });
    w.open();
    vi.advanceTimersByTime(10 * LOCAL_QR_MS);
    expect(w.isOpen()).toBe(true);
  });
});

describe("the picture on the table, /qr.svg?local", () => {
  const cleanup: (() => unknown)[] = [];
  afterEach(async () => {
    for (const c of cleanup.splice(0)) await c();
  });
  const svg = (text: string) => QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#111111", light: "#ffffff" } });

  it("holds the table's own join link with the current 4 digits, as a table without the service's QR code does", async () => {
    const t = await testHost({ publicUrl: "http://192.168.1.60:8080" });
    cleanup.push(() => t.close());
    const url = t.host.table.currentJoin().url;
    expect(url).toMatch(/^http:\/\/192\.168\.1\.60:8080\/j\/\d{4}$/);
    // A table without the service: its QR code is this same link.
    expect(t.host.table.qrLink()).toBe(url);
    const local = await fetch(`${t.base}/qr.svg?local&u=x`);
    expect(local.status).toBe(200);
    expect(local.headers.get("content-type")).toBe("image/svg+xml");
    expect(await local.text()).toBe(await svg(url));
    expect(await (await fetch(`${t.base}/qr.svg`)).text()).toBe(await svg(url));
    // New code: the picture follows.
    await t.ok("POST", "/join/new");
    const next = t.host.table.currentJoin().url;
    expect(next).not.toBe(url);
    expect(await (await fetch(`${t.base}/qr.svg?local`)).text()).toBe(await svg(next));
  });

  it("only for the table's own board: never over remote play", async () => {
    const t = await testHost();
    cleanup.push(() => t.close());
    const ask = (remote: { session: string; join?: boolean }) =>
      new Promise<number>((resolve, reject) => {
        const res = fakeResponse((status) => resolve(status));
        t.host.gateway.handler(fakeRequest("GET", "/qr.svg?local", undefined, remote), res).catch(reject);
      });
    expect(await ask({ session: "a-remote-board" })).toBe(403);
    expect(await ask({ session: "a-phone-from-the-qr-code", join: true })).toBe(404);
  });
});
