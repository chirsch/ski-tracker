import { describe, expect, it } from "vitest";
import bolton from "../../fixtures/bolton/bolton-valley-20261219.html?raw";
import { parseBoltonConditions, repairJson } from "./bolton.ts";
import { getAdapter } from "./index.ts";

describe("parseBoltonConditions", () => {
  const r = parseBoltonConditions(bolton);

  it("reads the browser's view of the hand-templated JSON", () => {
    expect(r.reportUpdatedAt).toBe("2026-12-19T11:51:00.000Z");
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      2, 6, 2, 71,
    ]);
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([8, 12]);
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      1, 9, 18,
    ]);
    expect(r.surfacePrimary).toBe("Machine Groomed");
  });

  it("parses lifts and trails", () => {
    expect(r.lifts).toHaveLength(6);
    expect(r.lifts[0]).toEqual({
      name: "Mid Mountain",
      type: "Double",
      status: "open",
      hours: null,
    });
    const open = r.trails.filter((t) => t.status === "open");
    expect(open).toHaveLength(2);
    expect(open.every((t) => t.groomed)).toBe(true);
    expect(
      r.trails.filter((t) => t.features.includes("Terrain Park")),
    ).toHaveLength(3);
    expect(r.trails.filter((t) => t.difficulty === "Expert Only")).toHaveLength(
      4,
    );
  });

  it("drops the template's empty list items", () => {
    expect(
      JSON.parse(repairJson('{"a": [ , {"b": 1}, , {"c": 2}, ]}')),
    ).toEqual({
      a: [{ b: 1 }, { c: 2 }],
    });
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("bolton")).toBe(parseBoltonConditions);
    expect(() =>
      parseBoltonConditions("<html><body>nope</body></html>"),
    ).toThrow();
  });
});
