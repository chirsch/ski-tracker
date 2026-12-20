import { describe, expect, it } from "vitest";
import goreHtml from "../fixtures/orda/gore-20261129.html?raw";
import { parseOrdaConditions } from "./adapters/orda.ts";
import { contentHash } from "./contentHash.ts";
import { sha256Hex } from "./hash.ts";

const base = parseOrdaConditions(goreHtml, { timezone: "America/New_York" });

describe("contentHash", () => {
  it("is stable for the same report", () => {
    const again = parseOrdaConditions(goreHtml, {
      timezone: "America/New_York",
    });
    expect(contentHash(again)).toBe(contentHash(base));
    expect(contentHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ignores volatile fields and row order", () => {
    const noisy = {
      ...base,
      nextReportExpectedAt: "2026-11-30T14:00:00.000Z",
      baseTempF: 12,
      summitTempF: 3,
      wind: "NW 20 mph",
      lifts: [...base.lifts].reverse(),
      trails: [...base.trails].reverse(),
    };
    expect(contentHash(noisy)).toBe(contentHash(base));
  });

  it("ignores lift wait times, so a busy lift line isn't a new report", () => {
    const waiting = {
      ...base,
      lifts: base.lifts.map((l, i) => ({ ...l, waitMinutes: i * 3 })),
    };
    expect(contentHash(waiting)).toBe(contentHash(base));
    const nulls = {
      ...base,
      lifts: base.lifts.map((l) => ({ ...l, waitMinutes: null })),
    };
    expect(contentHash(nulls)).toBe(contentHash(base));
  });

  it("changes when the report content changes", () => {
    expect(contentHash({ ...base, trailsOpen: 3 })).not.toBe(contentHash(base));
    expect(
      contentHash({ ...base, reportUpdatedAt: "2026-11-29T14:05:00.000Z" }),
    ).not.toBe(contentHash(base));
    const lifts = base.lifts.map((l, i) =>
      i === 0 ? { ...l, status: "open" as const } : l,
    );
    expect(contentHash({ ...base, lifts })).not.toBe(contentHash(base));
  });
});

describe("sha256Hex", () => {
  it("matches known test vectors", () => {
    expect(sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256Hex("a".repeat(1000))).toBe(
      "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3",
    );
    // multi-byte UTF-8
    expect(sha256Hex("Pete’s ❄")).toBe(
      "f0f3a5cb4cf1910213f1e42fecd16e76bb8f9d0bb667e3421d99e4e53a7e688e",
    );
  });
});
