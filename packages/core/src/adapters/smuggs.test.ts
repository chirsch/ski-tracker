import { describe, expect, it } from "vitest";
import smuggs from "../../fixtures/smuggs/smuggs-20261219.html?raw";
import { getAdapter } from "./index.ts";
import { parseSmuggsConditions } from "./smuggs.ts";

const opts = { timezone: "America/New_York" };

describe("parseSmuggsConditions", () => {
  const r = parseSmuggsConditions(smuggs, opts);

  it("reads the headline totals and snow", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-19T11:10:00.000Z");
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      1, 8, 2, 78,
    ]);
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([12, 28]);
    expect([r.newSnow24hIn, r.seasonTotalIn]).toEqual([1, 22]);
    expect(r.surfacePrimary).toBe("Machine Groomed");
    expect(r.surfaceSecondary).toBe("Variable Conditions");
  });

  it("parses lifts by mountain table, skipping uphill routes", () => {
    expect(r.lifts).toHaveLength(8);
    expect(r.lifts[0]).toEqual({
      name: "Mogul Mouse's Magic Lift",
      type: null,
      status: "closed",
      hours: "9:00 am - 4:00 pm",
    });
    expect(r.lifts.filter((l) => l.status === "open")).toHaveLength(1);
  });

  it("parses trails with area, difficulty and conditions", () => {
    expect(new Set(r.trails.map((t) => t.area))).toEqual(
      new Set(["Morse", "Sterling", "Madonna"]),
    );
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(2);
    expect(r.trails.filter((t) => t.snowmaking)).toHaveLength(5);
    expect(
      r.trails
        .filter((t) => t.features.includes("Terrain Park"))
        .every((t) => t.difficulty === null),
    ).toBe(true);
    expect(
      r.trails.find((t) => t.name === "Curley's Cutback")?.difficulty,
    ).toBe("Easier");
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("smuggs")).toBe(parseSmuggsConditions);
    expect(() => parseSmuggsConditions("<html></html>", opts)).toThrow();
  });
});
