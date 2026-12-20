import { describe, expect, it } from "vitest";
import magic from "../../fixtures/magic/magic-20261219.html?raw";
import { getAdapter } from "./index.ts";
import { magicOpen, parseMagicConditions } from "./magic.ts";

describe("parseMagicConditions", () => {
  const r = parseMagicConditions(magic);

  it("reads the SnowReport record (before opening day)", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-18T22:14:20.344Z");
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0,
      5,
      0,
      null,
    ]);
    // week "2-4", seasonTotal '7"'.
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([0, 4, 7]);
    expect(r.trails).toEqual([]);
  });

  it("parses the lift list without the lengths", () => {
    expect(r.lifts.map((l) => l.name)).toEqual([
      "Red Summit Chair",
      "Black Summit Quad",
      "Green Mid-Mtn Chair",
      "Abracadabra Area Tow",
      "Learn-to-Ski Lift",
    ]);
    expect(r.lifts[0]).toMatchObject({
      type: "Fixed Grip Chairlift",
      status: "closed",
    });
  });

  it("reads the free-text open field", () => {
    expect(["", "  ", "No", "closed", "X"].map(magicOpen)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(["✓", "Yes", "Open", "9am"].map(magicOpen)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("magic")).toBe(parseMagicConditions);
    expect(() => parseMagicConditions("<html></html>")).toThrow();
  });
});
