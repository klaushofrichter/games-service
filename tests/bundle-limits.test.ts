// How many files one game repository may bring (D-097, D-448): checked by the service and again by the table.
import { describe, expect, it } from "vitest";
import { BUNDLE_FORMAT, BUNDLE_LIMITS, decodeBundle, encodeBundle } from "../packages/protocol/src/bundle.ts";

const bundle = (n: number) =>
  encodeBundle({
    format: BUNDLE_FORMAT, repo: "o/r", ref: "main", commit: "abc1234", games: [{ id: "g", name: "G", version: "2026.12.22.1" }],
    files: Object.fromEntries(Array.from({ length: n }, (_, i) => [`games/g/assets/f${i}.txt`, Buffer.from("x")])),
  });

describe("a bundle's number of files (D-448)", () => {
  it("is at most 1000; the sizes stay as they were", () => {
    expect(BUNDLE_LIMITS).toMatchObject({ files: 1000, fileBytes: 5 * 1024 * 1024, totalBytes: 20 * 1024 * 1024 });
  });
  it("a table unpacks 1000 files and refuses 1001", () => {
    const full = bundle(1000);
    expect(Object.keys(decodeBundle(full.payload, full.hash).files)).toHaveLength(1000);
    const over = bundle(1001);
    expect(() => decodeBundle(over.payload, over.hash)).toThrow(/too many files/);
  });
});
