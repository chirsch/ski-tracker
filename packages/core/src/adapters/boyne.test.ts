import { describe, expect, it } from "vitest";
import loon from "../../fixtures/boyne/loon-20261201.json?raw";
import sugarloaf from "../../fixtures/boyne/sugarloaf-20261201.json?raw";
import sundayRiver from "../../fixtures/boyne/sunday-river-20261201.json?raw";
import { liftStatus, parseBoyneConditions } from "./boyne.ts";
import { getAdapter } from "./index.ts";

/** What Chromium's page.content() returns for a JSON URL. */
const asBrowserPage = (json: string) =>
  `<html><head><meta name="color-scheme" content="light dark"></head><body><pre style="word-wrap: break-word; white-space: pre-wrap;">${json
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")}</pre></body></html>`;

describe("parseBoyneConditions: Sugarloaf", () => {
  const r = parseBoyneConditions(sugarloaf);

  it("takes counts from resortwide", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 15, 4, 176,
    ]);
  });

  it("reads the report time and snow numbers", () => {
    expect(r.reportUpdatedAt).toBe("2026-11-30T20:51:51.000Z");
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([0, 0]);
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([0, 0, 0]);
    expect(r.surfacePrimary).toBe("Machine Groomed");
    expect(r.surfaceSecondary).toBe("Variable Conditions");
  });

  it("parses lifts and trails", () => {
    expect(r.lifts).toHaveLength(15);
    expect(r.lifts.find((l) => l.name === "Moose-calator")).toEqual({
      name: "Moose-calator",
      type: "Magic Carpet",
      status: "closed",
      hours: null,
      waitMinutes: null,
    });
    expect(r.trails.find((t) => t.name === "Gin Pole")).toEqual({
      name: "Gin Pole",
      difficulty: "More Difficult",
      status: "open",
      area: "SuperQuad",
      groomed: true,
      snowmaking: false,
      features: ["Groomed"],
    });
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(4);
  });
});

describe("parseBoyneConditions: Loon", () => {
  const r = parseBoyneConditions(loon);

  it("reads skierWaitTime as the lift's wait", () => {
    expect(r.lifts.every((l) => l.waitMinutes === null)).toBe(true);
    const busy = loon.replace('"skierWaitTime":null', '"skierWaitTime":8');
    expect(
      parseBoyneConditions(busy).lifts.filter((l) => l.waitMinutes === 8),
    ).toHaveLength(1);
  });

  it("leaves out Nordic and uphill routes", () => {
    expect([r.trailsOpen, r.trailsTotal]).toEqual([0, 73]);
    expect(r.trails).toHaveLength(73);
    expect(r.trails.some((t) => t.area === "Nordic")).toBe(false);
    // Nordic trails are open; alpine isn't yet.
    expect(r.trails.every((t) => t.status === "closed")).toBe(true);
  });

  it("uses the alpine location's snow numbers and labels tree skiing", () => {
    expect(r.baseDepthMinIn).toBe(0);
    expect(r.surfacePrimary).toBeNull();
    expect(r.trails.find((t) => t.name === "Bucksaw")?.features).toEqual([
      "Tree Skiing",
    ]);
  });

  it("parses the browser's view of the JSON too", () => {
    expect(parseBoyneConditions(asBrowserPage(loon))).toEqual(r);
  });
});

describe("parseBoyneConditions: Sunday River", () => {
  const r = parseBoyneConditions(sundayRiver);

  it("reads counts, hours and difficulty", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 19, 3, 144,
    ]);
    expect(
      r.lifts.find((l) => l.name === "Little White Cap Quad #11")?.hours,
    ).toBe("09:00 - 16:00");
    expect(r.trails.find((t) => t.name === "Bear Paw")?.difficulty).toBe(
      "Easier",
    );
    expect(r.surfacePrimary).toBe("Variable Conditions");
  });
});

describe("boyne helpers", () => {
  it("maps statuses", () => {
    expect(liftStatus("Open")).toBe("open");
    expect(liftStatus("On Hold")).toBe("hold");
    expect(liftStatus("Scheduled")).toBe("closed");
    expect(liftStatus(null)).toBeNull();
  });

  it("is registered", () => {
    expect(getAdapter("boyne")).toBe(parseBoyneConditions);
  });

  it("rejects something that isn't the report", () => {
    expect(() =>
      parseBoyneConditions("<html><body>Access denied</body></html>"),
    ).toThrow();
    expect(() => parseBoyneConditions('{"hello":1}')).toThrow();
  });
});
