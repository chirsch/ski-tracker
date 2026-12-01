import { describe, expect, it } from "vitest";
import { ratingsSeries } from "./ratings";

describe("ratingsSeries", () => {
  const days = [
    { id: 2, mountain_id: 1, day: "2027-01-31", rating: 2 },
    { id: 1, mountain_id: 1, day: "2026-11-01", rating: 4 },
    { id: 3, mountain_id: 2, day: "2026-12-01", rating: null },
  ];

  it("places rated days along the range, oldest first", () => {
    const s = ratingsSeries(days, "2026-11-01", "2027-04-30");
    expect(s.points.map((p) => [p.day, p.rating])).toEqual([
      ["2026-11-01", 4],
      ["2027-01-31", 2],
    ]);
    expect(s.points[0].x).toBe(0);
    expect(s.points[1].x).toBeCloseTo(91 / 180);
    expect(s.unrated).toBe(1);
    expect(s.average).toBe(3);
  });

  it("ticks each month start inside the range", () => {
    const s = ratingsSeries(days, "2026-11-01", "2027-04-30");
    expect(s.ticks.map((t) => t.label)).toEqual([
      "Nov",
      "Dec",
      "Jan",
      "Feb",
      "Mar",
      "Apr",
    ]);
    expect(ratingsSeries(days, "2026-10-15", "2026-12-31").ticks[0].label).toBe(
      "Nov",
    );
  });

  it("has no average without ratings", () => {
    expect(ratingsSeries([], "2026-11-01", "2027-04-30").average).toBeNull();
  });
});
