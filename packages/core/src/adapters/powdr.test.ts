import { describe, expect, it } from "vitest";
import killington from "../../fixtures/powdr/killington-20261201.html?raw";
import pico from "../../fixtures/powdr/pico-20261201.html?raw";
import { getAdapter } from "./index.ts";
import { liftStatus, parsePowdrConditions } from "./powdr.ts";

const opts = { timezone: "America/New_York" };

describe("parsePowdrConditions: Killington (open)", () => {
  const r = parsePowdrConditions(killington, opts);

  it("takes trail counts from the status bars", () => {
    // "Open Trails 8/155"; the lift bar says "Scheduled Lifts 3/19", so
    // nothing is running yet.
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 19, 8, 155,
    ]);
  });

  it("reads the snow report", () => {
    // "Updated November 29, 2026 5:45 AM"
    expect(r.reportUpdatedAt).toBe("2026-11-29T10:45:00.000Z");
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      0, 5, 10,
    ]);
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([null, null]);
  });

  it("lists each lift once, with type and hours", () => {
    expect(r.lifts).toHaveLength(19);
    expect(r.lifts[0]).toEqual({
      name: "North Ridge Quad",
      type: "Quad",
      status: "closed",
      hours: "9am – 4pm",
    });
  });

  it("parses trail rows with area, difficulty and features", () => {
    expect(r.trails.find((t) => t.name === "East Fall - Upper")).toEqual({
      name: "East Fall - Upper",
      difficulty: "More Difficult",
      status: "open",
      area: "North Ridge Area",
      groomed: true,
      snowmaking: false,
      features: ["Groomed"],
    });
    expect(r.trails.find((t) => t.name === "Rime")?.snowmaking).toBe(true);
    expect(r.trails.some((t) => t.features.includes("Terrain Park"))).toBe(
      true,
    );
    expect(r.trails.some((t) => t.difficulty === "Expert Only")).toBe(true);
  });

  it("leaves out uphill routes", () => {
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(9);
    expect(r.trails.length).toBeLessThan(179);
  });
});

describe("parsePowdrConditions: Pico (closed)", () => {
  const r = parsePowdrConditions(pico, opts);

  it("reads the bars and rows", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 7, 0, 58,
    ]);
    expect(r.lifts).toHaveLength(7);
    expect(r.trails.every((t) => t.status === "closed")).toBe(true);
    expect(r.trails.find((t) => t.name === "Doozie")?.features).toEqual([
      "Glades",
    ]);
  });
});

describe("powdr helpers", () => {
  it("maps lift statuses", () => {
    expect(liftStatus("open")).toBe("open");
    expect(liftStatus("expected")).toBe("closed");
    expect(liftStatus("hold")).toBe("hold");
    expect(liftStatus("weird")).toBeNull();
  });

  it("is registered", () => {
    expect(getAdapter("powdr")).toBe(parsePowdrConditions);
  });

  it("rejects a page without the report", () => {
    expect(() =>
      parsePowdrConditions("<html><body>hi</body></html>", opts),
    ).toThrow();
  });
});
