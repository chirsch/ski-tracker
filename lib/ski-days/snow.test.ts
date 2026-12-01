import { describe, expect, it } from "vitest";
import { baseOf, snowChart, type SnowDay } from "./snow";

const snow = (
  day: string,
  max: number | null,
  min: number | null = null,
): SnowDay => ({
  mountain_id: 1,
  day,
  base_depth_min_in: min,
  base_depth_max_in: max,
  max_new_snow_24h_in: 2,
});

describe("snowChart", () => {
  const rows = [
    snow("2026-12-01", 20),
    snow("2026-12-02", 24),
    // Dec 3 missing: the line breaks.
    snow("2026-12-04", 30),
    snow("2026-12-05", null, 18),
    { ...snow("2026-12-01", 99), mountain_id: 2 },
  ];
  const days = [
    { id: 1, mountain_id: 1, day: "2026-12-02", rating: 4 },
    { id: 2, mountain_id: 1, day: "2026-12-10", rating: null },
    { id: 3, mountain_id: 2, day: "2026-12-01", rating: 5 },
  ];

  it("breaks the base depth line on missing days", () => {
    const c = snowChart(1, rows, days, "2026-12-01", "2026-12-31");
    expect(c.runs.map((r) => r.length)).toEqual([2, 2]);
    expect(c.ticks).toEqual([0, 10, 20, 30]);
    expect(c.runs[0][1]).toEqual({ x: 1 / 30, y: 24 / 30 });
    expect(c.runs[1][1].y).toBeCloseTo(18 / 30);
  });

  it("marks only this mountain's days, on the line when reported", () => {
    const c = snowChart(1, rows, days, "2026-12-01", "2026-12-31");
    expect(c.skiDays).toEqual([
      {
        id: 1,
        day: "2026-12-02",
        x: 1 / 30,
        y: 24 / 30,
        base: 24,
        newSnow: 2,
        rating: 4,
      },
      {
        id: 2,
        day: "2026-12-10",
        x: 9 / 30,
        y: null,
        base: null,
        newSnow: null,
        rating: null,
      },
    ]);
  });

  it("uses the reported end when only one is given", () => {
    expect(baseOf(snow("2026-12-01", null, 12))).toBe(12);
    expect(baseOf(snow("2026-12-01", null, null))).toBeNull();
  });
});
