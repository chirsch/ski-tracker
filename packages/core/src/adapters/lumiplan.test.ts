import { describe, expect, it } from "vitest";
import saddlebackPage from "../../fixtures/lumiplan/saddleback-20261220.html?raw";
import { getAdapter } from "./index.ts";
import { lumiplanStatus, parseLumiplanConditions } from "./lumiplan.ts";

// The fixture is what the collector sends: Chromium's <pre> view of the JSON.
const saddleback = /<pre[^>]*>([\s\S]*)<\/pre>/
  .exec(saddlebackPage)![1]!
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");

describe("parseLumiplanConditions: Saddleback", () => {
  const r = parseLumiplanConditions(saddleback);

  it("takes counts from the feed's own totals", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 6, 14, 73,
    ]);
  });

  it("reads snow numbers in inches", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-19T12:05:00.000Z");
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([15, 15]);
    // Season total is stored in cm with an inch countryValue.
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      1, 19, 23,
    ]);
  });

  it("lists lifts and only the trails the resort counts", () => {
    expect(r.lifts.map((l) => l.name)).toContain("Rangeley");
    expect(r.lifts[0]).toEqual({
      name: "Cupsuptic",
      type: "Surface Lift",
      status: "closed",
      hours: "08:30 - 15:50",
    });
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(14);
    expect(
      r.trails.some(
        (t) => /^(upper|lower) /i.test(t.name) && t.name === "Lower Doodlebug",
      ),
    ).toBe(false);
    expect(
      r.trails.filter((t) => t.difficulty === "Expert Only").length,
    ).toBeGreaterThan(0);
  });

  it("reads Chromium's view of the JSON", () => {
    expect(parseLumiplanConditions(saddlebackPage)).toEqual(r);
  });

  it("maps statuses", () => {
    expect(
      ["OPEN", "DELAYED", "FORECAST", "OUT_OF_PERIOD", "CLOSED", "?"].map(
        lumiplanStatus,
      ),
    ).toEqual(["open", "hold", "closed", "closed", "closed", null]);
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("lumiplan")).toBe(parseLumiplanConditions);
    expect(() => parseLumiplanConditions("{}")).toThrow();
  });
});
