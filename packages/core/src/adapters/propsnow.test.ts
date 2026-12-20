import { describe, expect, it } from "vitest";
import jay from "../../fixtures/propsnow/jay-peak-20261219.html?raw";
import waterville from "../../fixtures/propsnow/waterville-20261219.html?raw";
import { getAdapter } from "./index.ts";
import { parsePropsnowConditions } from "./propsnow.ts";

const opts = {
  timezone: "America/New_York",
  now: new Date("2026-12-20T03:30:00Z"),
};

describe("parsePropsnowConditions: Jay Peak", () => {
  const r = parsePropsnowConditions(jay, opts);

  it("reads the headline numbers", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      4, 9, 8, 82,
    ]);
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([12, 36]);
    // "4 " - 6 "" reads as its upper end.
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      6, 13, 27,
    ]);
    expect(r.surfacePrimary).toBe("Machine Groomed");
    expect(r.surfaceSecondary).toBe("Variable Conditions");
  });

  it("fills in the year the page leaves out", () => {
    // "Saturday December 19 at 7:37 AM" Eastern.
    expect(r.reportUpdatedAt).toBe("2026-12-19T12:37:00.000Z");
    const january = parsePropsnowConditions(jay, {
      ...opts,
      now: new Date("2027-01-02T12:00:00Z"),
    });
    expect(january.reportUpdatedAt).toBe("2026-12-19T12:37:00.000Z");
  });

  it("parses lifts", () => {
    expect(r.lifts).toHaveLength(9);
    expect(r.lifts[0]).toEqual({
      name: "Aerial Tram",
      type: "Aerial Tramway",
      status: "closed",
      hours: "8:30am - 4:00pm",
    });
    // Captured after closing: the list shows every lift closed while the
    // morning report's headline still says 4 / 9.
    expect(r.lifts.filter((l) => l.status === "open")).toHaveLength(0);
  });

  it("parses trails with difficulty from the section icon", () => {
    expect(r.trails.find((t) => t.name === "Chalet Meadow")).toEqual({
      name: "Chalet Meadow",
      difficulty: "Easier",
      status: "open",
      area: "Beginner",
      groomed: true,
      snowmaking: false,
      features: ["Groomed"],
    });
    const partial = r.trails.find((t) => t.name === "Kangaroo Trail");
    expect(partial?.status).toBe("open");
    expect(partial?.features).toContain("Partially Open");
    const glade = r.trails.find((t) => t.area === "Advanced Glade");
    expect(glade?.difficulty).toBe("Most Difficult");
    expect(glade?.features).toContain("Glades");
    expect(r.trails.filter((t) => t.area === "Terrain Park")).toSatisfy(
      (parks: typeof r.trails) =>
        parks.every(
          (t) => t.difficulty === null && t.features.includes("Terrain Park"),
        ),
    );
  });
});

describe("parsePropsnowConditions: Waterville Valley", () => {
  const r = parsePropsnowConditions(waterville, opts);

  it("counts totals from the lists when the page shows only open counts", () => {
    // "4 Lifts", "22 Trails"; totals leave out the terrain park.
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      4, 10, 22, 62,
    ]);
  });

  it("reads the dated report time and snow numbers", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-19T19:30:00.000Z");
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([35, 40]);
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      2,
      null,
      10,
    ]);
    // The surface rows are commented out of the page.
    expect(r.surfacePrimary).toBeNull();
  });

  it("reads expert trails and snowmaking", () => {
    expect(r.trails.filter((t) => t.difficulty === "Expert Only")).toHaveLength(
      3,
    );
    expect(r.trails.some((t) => t.snowmaking)).toBe(true);
    expect(r.lifts.find((l) => l.name === "Exhibition T-Bar")?.type).toBe(
      "Surface Lift",
    );
  });

  it("is registered", () => {
    expect(getAdapter("propsnow")).toBe(parsePropsnowConditions);
  });

  it("rejects other pages", () => {
    expect(() => parsePropsnowConditions("<html></html>", opts)).toThrow();
  });
});
