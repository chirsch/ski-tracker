import { describe, expect, it } from "vitest";
import burke from "../../fixtures/burke/burke-20261220.html?raw";
import { parseBurkeConditions } from "./burke.ts";
import { getAdapter } from "./index.ts";

describe("parseBurkeConditions", () => {
  const r = parseBurkeConditions(burke);

  it("reads the headline cards", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      1, 5, 3, 41,
    ]);
    expect([r.baseDepthMinIn, r.baseDepthMaxIn]).toEqual([5, 30]);
    expect([r.newSnow24hIn, r.newSnow7dIn, r.seasonTotalIn]).toEqual([
      1, 9, 15,
    ]);
    expect(r.reportUpdatedAt).toBeNull();
  });

  it("parses lifts from the Open / Closed columns", () => {
    expect(r.lifts.map((l) => [l.name, l.status])).toEqual([
      ["Mid-Burke Express", "open"],
      ["Sherburne Express", "closed"],
      ["T-Bar", "closed"],
      ["J-Bar", "closed"],
      ["Magic Carpet", "closed"],
    ]);
  });

  it("parses trails, glades and parks but not uphill routes", () => {
    expect(r.trails.find((t) => t.name === "Upper Willoughby")).toEqual({
      name: "Upper Willoughby",
      difficulty: "More Difficult",
      status: "open",
      area: null,
      groomed: true,
      snowmaking: true,
      features: ["Groomed", "Snowmaking"],
    });
    expect(r.trails.find((t) => t.name === "Binney Lane")?.difficulty).toBe(
      "Easier",
    );
    expect(r.trails.find((t) => t.name === "Lew's Leap")?.difficulty).toBe(
      "Most Difficult",
    );
    expect(r.trails.find((t) => t.name === "Enchanted Forest")?.area).toBe(
      "Glades",
    );
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(3);
    expect(r.trails.some((t) => /uphill/i.test(t.area ?? ""))).toBe(false);
  });

  it("is registered and rejects other pages", () => {
    expect(getAdapter("burke")).toBe(parseBurkeConditions);
    expect(() => parseBurkeConditions("<html></html>")).toThrow();
  });
});
