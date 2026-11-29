import { describe, expect, it } from "vitest";
import {
  accuracyStats,
  formatSignedInches,
  formatSignedTemp,
  hasAnyStats,
  MIN_DAYS_FOR_STATS,
  recentAccuracy,
} from "./accuracy";
import type { AccuracyRow } from "./types";

const TODAY = "2026-12-20";

function row(
  day: string,
  lead: number,
  partial: Partial<AccuracyRow> = {},
): AccuracyRow {
  return {
    day,
    elevation: "summit",
    lead_days: lead,
    forecast_snowfall_in: null,
    forecast_hi_f: null,
    model_snowfall_in: null,
    model_hi_f: null,
    reported_snow_in: null,
    ...partial,
  };
}

// Dec 10-16 at lead 1, with Dec 13 missing entirely (no fetch that day).
// Forecast / reported snow: 10: 4/2, 11: 0/0, 12: 2/0.5, 14: 0/3, 15: 1/1, 16: 6/null.
const LEAD1: AccuracyRow[] = [
  row("2026-12-10", 1, {
    forecast_snowfall_in: 4,
    reported_snow_in: 2,
    model_snowfall_in: 3,
    forecast_hi_f: 25,
    model_hi_f: 23,
  }),
  row("2026-12-11", 1, {
    forecast_snowfall_in: 0,
    reported_snow_in: 0,
    model_snowfall_in: 0,
    forecast_hi_f: 30,
    model_hi_f: 31,
  }),
  row("2026-12-12", 1, {
    forecast_snowfall_in: 2,
    reported_snow_in: 0.5,
    model_snowfall_in: 1,
    forecast_hi_f: 28,
    model_hi_f: 27,
  }),
  row("2026-12-14", 1, {
    forecast_snowfall_in: 0,
    reported_snow_in: 3,
    model_snowfall_in: 2,
    forecast_hi_f: 20,
    model_hi_f: 20,
  }),
  row("2026-12-15", 1, {
    forecast_snowfall_in: 1,
    reported_snow_in: 1,
    model_snowfall_in: 1,
    forecast_hi_f: 22,
    model_hi_f: 19,
  }),
  // No resort report the next day.
  row("2026-12-16", 1, {
    forecast_snowfall_in: 6,
    reported_snow_in: null,
    model_snowfall_in: 5,
    forecast_hi_f: 18,
    model_hi_f: null,
  }),
];

describe("accuracyStats", () => {
  it("averages forecast minus actual per lead time, skipping missing pairs", () => {
    const [l1] = accuracyStats(LEAD1, "summit", TODAY);
    expect(l1!.lead).toBe(1);
    // Diffs vs reported: 2, 0, 1.5, -3, 0 (Dec 16 has no report).
    expect(l1!.snowVsReported!.n).toBe(5);
    expect(l1!.snowVsReported!.meanError).toBeCloseTo(0.1);
    expect(l1!.snowVsReported!.meanAbsError).toBeCloseTo(1.3);
    // Diffs vs model: 1, 0, 1, -2, 0, 1.
    expect(l1!.snowVsModel).toMatchObject({ n: 6 });
    expect(l1!.snowVsModel!.meanError).toBeCloseTo(1 / 6);
    // Hi diffs: 2, -1, 1, 0, 3 (Dec 16 has no model high).
    expect(l1!.hiVsModel!.n).toBe(5);
    expect(l1!.hiVsModel!.meanError).toBeCloseTo(1);
  });

  it("scores snow day yes/no at 1 inch", () => {
    const [l1] = accuracyStats(LEAD1, "summit", TODAY);
    // 10: yes/yes ✓, 11: no/no ✓, 12: yes/no ✗, 14: no/yes ✗, 15: yes/yes ✓.
    expect(l1!.snowDay).toEqual({ n: 5, hits: 3, rate: 0.6 });
  });

  it("needs MIN_DAYS_FOR_STATS paired days before showing a stat", () => {
    const few = LEAD1.slice(0, MIN_DAYS_FOR_STATS - 1);
    const stats = accuracyStats(few, "summit", TODAY);
    expect(stats.map((s) => s.lead)).toEqual([1, 3, 5]);
    expect(stats.every((s) => !s.snowVsReported && !s.snowDay)).toBe(true);
    expect(hasAnyStats(stats)).toBe(false);
    expect(hasAnyStats(accuracyStats(LEAD1, "summit", TODAY))).toBe(true);
  });

  it("leaves out today, days outside the window and the other elevation", () => {
    const rows = [
      ...LEAD1.slice(0, 4),
      row(TODAY, 1, { forecast_snowfall_in: 9, reported_snow_in: 0 }),
      row("2026-11-01", 1, { forecast_snowfall_in: 9, reported_snow_in: 0 }),
      row("2026-12-17", 1, {
        elevation: "base",
        forecast_snowfall_in: 9,
        reported_snow_in: 0,
      }),
    ];
    expect(accuracyStats(rows, "summit", TODAY)[0]!.snowVsReported).toBeNull();
  });

  it("is empty-safe", () => {
    const stats = accuracyStats([], "summit", TODAY);
    expect(stats).toHaveLength(3);
    expect(hasAnyStats(stats)).toBe(false);
  });
});

describe("recentAccuracy", () => {
  const rows = [
    ...LEAD1,
    row("2026-12-14", 3, {
      forecast_snowfall_in: 1,
      reported_snow_in: 3,
      model_snowfall_in: 2,
    }),
    row("2026-12-14", 5, { forecast_snowfall_in: 0.5, reported_snow_in: 3 }),
    // Lead 2 isn't shown.
    row("2026-12-18", 2, { forecast_snowfall_in: 3 }),
  ];

  it("lists finished days newest first with each lead's forecast", () => {
    const days = recentAccuracy(rows, "summit", TODAY);
    expect(days.map((d) => d.day)).toEqual([
      "2026-12-16",
      "2026-12-15",
      "2026-12-14",
      "2026-12-12",
      "2026-12-11",
      "2026-12-10",
    ]);
    expect(days[2]).toEqual({
      day: "2026-12-14",
      forecast: { 1: 0, 3: 1, 5: 0.5 },
      reported: 3,
      model: 2,
    });
    expect(days[0]).toMatchObject({
      forecast: { 1: 6, 3: null, 5: null },
      reported: null,
    });
  });

  it("limits the number of days", () => {
    expect(recentAccuracy(rows, "summit", TODAY, 2)).toHaveLength(2);
    expect(recentAccuracy([], "summit", TODAY)).toEqual([]);
  });
});

describe("signed formats", () => {
  it("shows a sign and rounds", () => {
    expect(formatSignedInches(1.24)).toBe("+1.2 in");
    expect(formatSignedInches(-0.36)).toBe("−0.4 in");
    expect(formatSignedInches(0.02)).toBe("0 in");
    expect(formatSignedTemp(2.6)).toBe("+3°F");
    expect(formatSignedTemp(-1.6)).toBe("−2°F");
    expect(formatSignedTemp(0.2)).toBe("0°F");
  });
});
