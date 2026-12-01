import { describe, expect, it } from "vitest";
import stratton from "../../fixtures/alterra/stratton-20261201.html?raw";
import sugarbush from "../../fixtures/alterra/sugarbush-20261201.html?raw";
import { parseAlterraConditions, status } from "./alterra.ts";
import { getAdapter } from "./index.ts";

describe("parseAlterraConditions: Stratton", () => {
  const r = parseAlterraConditions(stratton);

  it("takes counts from the stats widget", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 14, 0, 99,
    ]);
  });

  it("reads the Base card", () => {
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([0, 0]);
    expect(r.seasonTotalIn).toBe(6);
    expect(r.newSnow24hIn).toBe(0);
    expect(r.newSnow7dIn).toBeNull();
    expect(r.surfacePrimary).toBe("Natural");
    // The widget only says "Updated 5 minutes ago".
    expect(r.reportUpdatedAt).toBeNull();
  });

  it("parses lifts with type and hours", () => {
    expect(r.lifts).toHaveLength(14);
    expect(r.lifts[0]).toEqual({
      name: "Cub Carpet",
      type: "Carpet",
      status: "closed",
      hours: "9:00 AM - 4:00 PM",
    });
    // "9:00 AM—4:00 PM • 9 min ride"
    expect(r.lifts.find((l) => l.name === "Tamarack")?.hours).toBe(
      "9:00 AM - 4:00 PM",
    );
  });

  it("parses trails by area and leaves out uphill travel", () => {
    expect(r.trails.find((t) => t.name === "Buck Shot")).toEqual({
      name: "Buck Shot",
      difficulty: "More Difficult",
      status: "closed",
      area: "Glades",
      groomed: false,
      snowmaking: false,
      features: ["Glades"],
    });
    expect(r.trails.some((t) => /uphill/i.test(t.area ?? ""))).toBe(false);
    expect(r.trails.some((t) => t.difficulty === "Expert Only")).toBe(true);
  });
});

describe("parseAlterraConditions: Sugarbush", () => {
  const r = parseAlterraConditions(sugarbush);

  it("counts lift rows when there's no Open Lifts stat", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 16, 0, 111,
    ]);
    // "Closed—Closed" isn't an opening time.
    expect(
      r.lifts.find((l) => l.name === "Valley House Quad")?.hours,
    ).toBeNull();
  });

  it("treats N/A conditions as unknown and marks snowmaking", () => {
    expect(r.surfacePrimary).toBeNull();
    expect(r.seasonTotalIn).toBe(16);
    expect(r.trails.find((t) => t.name === "Jester")?.snowmaking).toBe(true);
  });
});

describe("alterra helpers", () => {
  it("maps statuses", () => {
    expect(status("Open")).toBe("open");
    expect(status("On Hold")).toBe("hold");
    expect(status("Scheduled")).toBe("closed");
    expect(status("")).toBeNull();
  });

  it("is registered", () => {
    expect(getAdapter("alterra")).toBe(parseAlterraConditions);
  });

  it("rejects an unrendered page", () => {
    expect(() =>
      parseAlterraConditions('<html><body><div id="root"></div></body></html>'),
    ).toThrow(/not rendered/);
  });
});
