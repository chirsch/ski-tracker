import { describe, expect, it } from "vitest";
import { daily, DETAIL_ROWS, DETAIL_TODAY } from "./fixtures";
import {
  buildHistory,
  daysBetween,
  difficultyHistory,
  earliestNeeded,
  niceTicks,
  parseCompare,
  parseRange,
  rangeBounds,
  seasonStart,
  segments,
  yearEarlier,
} from "./history";

describe("parsing", () => {
  it("falls back to 30 days for unknown ranges", () => {
    expect(parseRange("7d")).toBe("7d");
    expect(parseRange(["season", "7d"])).toBe("season");
    expect(parseRange("1y")).toBe("30d");
    expect(parseRange(undefined)).toBe("30d");
  });
  it("only treats compare=1 as on", () => {
    expect(parseCompare("1")).toBe(true);
    expect(parseCompare("true")).toBe(false);
    expect(parseCompare(undefined)).toBe(false);
  });
});

describe("dates", () => {
  it("starts the season on Oct 1, counting summer toward the next season", () => {
    expect(seasonStart("2026-11-29")).toBe("2026-10-01");
    expect(seasonStart("2027-03-15")).toBe("2026-10-01");
    expect(seasonStart("2027-08-01")).toBe("2027-10-01");
  });
  it("moves a day back a year, Feb 29 to Feb 28", () => {
    expect(yearEarlier("2026-11-29")).toBe("2025-11-29");
    expect(yearEarlier("2028-02-29")).toBe("2027-02-28");
  });
  it("lists days inclusively, across a month end", () => {
    expect(daysBetween("2026-11-29", "2026-12-02")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });
  it("fetches back far enough for last season's comparison", () => {
    expect(earliestNeeded("2026-11-29")).toBe("2025-10-01");
    // Early in the season the 30-day window reaches before Oct 1.
    expect(earliestNeeded("2026-10-10")).toBe("2025-09-11");
  });
});

describe("rangeBounds", () => {
  it("covers 7 and 30 days ending today", () => {
    expect(rangeBounds("7d", DETAIL_TODAY, [])).toEqual({
      from: "2026-11-23",
      to: DETAIL_TODAY,
    });
    expect(rangeBounds("30d", DETAIL_TODAY, []).from).toBe("2026-10-31");
  });
  it("starts the season at its first reported day, ignoring last season", () => {
    expect(rangeBounds("season", DETAIL_TODAY, DETAIL_ROWS.daily)).toEqual({
      from: "2026-11-24",
      to: DETAIL_TODAY,
    });
  });
  it("falls back to a week when the season has no data", () => {
    expect(rangeBounds("season", DETAIL_TODAY, []).from).toBe("2026-11-23");
  });
});

describe("buildHistory", () => {
  it("leaves missing days as nulls instead of filling them", () => {
    const h = buildHistory(DETAIL_ROWS.daily, "7d", DETAIL_TODAY);
    expect(h.days).toHaveLength(7);
    expect(h.daysWithData).toBe(4);
    expect(h.current.map((p) => p.trailsOpen)).toEqual([
      null, // 23rd
      1,
      2, // the 25th's peak, not its last report
      2,
      null, // 27th
      null, // 28th
      2,
    ]);
    expect(h.current[2]!.snowIn).toBe(2.5);
  });

  it("lines last season up on the same calendar days", () => {
    const h = buildHistory(DETAIL_ROWS.daily, "7d", DETAIL_TODAY);
    expect(h.lastSeason!.map((p) => p.trailsOpen)).toEqual([
      null,
      null,
      12,
      14,
      null,
      null,
      20,
    ]);
  });

  it("has no last season when those days are empty", () => {
    const rows = DETAIL_ROWS.daily.filter((r) => r.day!.startsWith("2026"));
    expect(buildHistory(rows, "7d", DETAIL_TODAY).lastSeason).toBeNull();
  });

  it("works with a single day of data", () => {
    const h = buildHistory(
      [daily(DETAIL_TODAY, { trails_open: 3 })],
      "season",
      DETAIL_TODAY,
    );
    // The season range starts at its first reported day: today.
    expect(h.days).toEqual([DETAIL_TODAY]);
    expect(h.current.map((p) => p.trailsOpen)).toEqual([3]);
    expect(h.daysWithData).toBe(1);
  });
});

describe("segments", () => {
  it("splits at nulls and keeps lone points", () => {
    expect(segments([1, 2, null, 3, null, null, 4, 5])).toEqual([
      [
        [0, 1],
        [1, 2],
      ],
      [[3, 3]],
      [
        [6, 4],
        [7, 5],
      ],
    ]);
    expect(segments([null, null])).toEqual([]);
    expect(segments([0])).toEqual([[[0, 0]]]);
  });
});

describe("niceTicks", () => {
  it("rounds to clean steps", () => {
    expect(niceTicks(0, 94)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(0, 12)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(18, 33)).toEqual([15, 20, 25, 30, 35]);
  });
  it("keeps counts whole", () => {
    expect(niceTicks(0, 2, 4, true)).toEqual([0, 1, 2]);
    expect(niceTicks(0, 10, 4, true)).toEqual([0, 5, 10]);
    expect(niceTicks(0, 94, 4, true)).toEqual([0, 25, 50, 75, 100]);
  });
  it("handles a flat series", () => {
    expect(niceTicks(0, 0)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    const t = niceTicks(12, 12);
    expect(t[0]).toBeLessThan(12);
    expect(t[t.length - 1]).toBeGreaterThan(12);
  });
});

describe("difficultyHistory", () => {
  const days = daysBetween("2026-11-24", "2026-11-29");

  it("lays each difficulty out on the days, with gaps as nulls", () => {
    const s = difficultyHistory(DETAIL_ROWS.difficultyDaily, days)!;
    expect(s.map((x) => x.label)).toEqual([
      "Easier",
      "More Difficult",
      "Most Difficult",
      "Expert Only",
    ]);
    expect(s[0]!.values).toEqual([1, 2, 3, null, null, 4]);
    expect(s[1]!.values).toEqual([0, 2, 4, null, null, 6]);
  });

  it("is null when no day has data", () => {
    expect(difficultyHistory([], days)).toBeNull();
    expect(
      difficultyHistory(DETAIL_ROWS.difficultyDaily, ["2026-11-27"]),
    ).toBeNull();
  });
});
