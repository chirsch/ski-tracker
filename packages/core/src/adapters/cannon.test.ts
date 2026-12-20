import { describe, expect, it } from "vitest";
import cannon from "../../fixtures/cannon/cannon-20261219.html?raw";
import { parseCannonConditions } from "./cannon.ts";
import { getAdapter } from "./index.ts";

describe("parseCannonConditions", () => {
  const r = parseCannonConditions(cannon);

  it("reads the mountain report", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-19T21:04:15.000Z");
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([5, 16]);
    expect([r.newSnow24hIn, r.seasonTotalIn]).toEqual([1, 19]);
    expect([r.baseTempF, r.summitTempF]).toEqual([25, 15]);
    expect(r.wind).toBe("NW 5-10 mph");
    expect(r.surfacePrimary).toBe("Machine Groomed");
  });

  it("counts lifts and trails from the lists", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      4,
      9,
      11,
      r.trails.length,
    ]);
    expect(r.lifts[0]).toEqual({
      name: "Cannonball Quad Chair",
      type: null,
      status: "open",
      hours: null,
    });
  });

  it("reads trail flags, difficulty and area", () => {
    const open = r.trails.filter((t) => t.status === "open");
    expect(open).toHaveLength(11);
    expect(open.some((t) => t.snowmaking && t.groomed)).toBe(true);
    expect(new Set(r.trails.map((t) => t.area))).toEqual(
      new Set([
        "Upper Mountain",
        "Tuckerbrook",
        "Mid Mountain",
        "Front Five",
        "Mittersill",
        "Glades",
      ]),
    );
    expect(
      r.trails
        .filter((t) => t.area === "Glades")
        .every((t) => t.features.includes("Glades")),
    ).toBe(true);
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("cannon")).toBe(parseCannonConditions);
    expect(() => parseCannonConditions("<html></html>")).toThrow();
  });
});
