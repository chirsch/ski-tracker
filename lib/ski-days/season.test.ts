import { describe, expect, it } from "vitest";
import {
  isDate,
  parseSeason,
  parseSkiDayForm,
  seasonLabel,
  seasonRange,
  seasonsWithDays,
  seasonTotals,
  seasonYear,
  withConditions,
  type DayConditions,
  type SkiDayRow,
} from "./season";

const WF = { id: 1, slug: "whiteface", name: "Whiteface" };
const GORE = { id: 2, slug: "gore", name: "Gore" };
const BEL = { id: 3, slug: "belleayre", name: "Belleayre" };

let nextId = 1;
function day(
  mountain_id: number,
  date: string,
  rating: number | null = null,
): SkiDayRow {
  return { id: nextId++, mountain_id, day: date, rating, note: null };
}

describe("seasons", () => {
  it("puts summer and fall days in the coming season", () => {
    expect(seasonYear("2026-12-20")).toBe(2026);
    expect(seasonYear("2027-03-01")).toBe(2026);
    expect(seasonYear("2027-06-30")).toBe(2026);
    expect(seasonYear("2027-07-01")).toBe(2027);
  });

  it("labels and bounds a season to match seasonYear", () => {
    expect(seasonLabel(2026)).toBe("2026–27");
    expect(seasonLabel(2099)).toBe("2099–00");
    const r = seasonRange(2026);
    expect(r).toEqual({ from: "2026-07-01", to: "2027-06-30" });
    expect(seasonYear(r.from)).toBe(2026);
    expect(seasonYear(r.to)).toBe(2026);
  });

  it("parses ?season= and falls back to the current season", () => {
    expect(parseSeason("2025", "2026-12-01")).toBe(2025);
    expect(parseSeason(["2024", "x"], "2026-12-01")).toBe(2024);
    for (const bad of [undefined, "", "abc", "1999", "2027", "20261"]) {
      expect(parseSeason(bad, "2026-12-01")).toBe(2026);
    }
  });

  it("offers each season with days plus the current one, newest first", () => {
    expect(
      seasonsWithDays(["2025-01-10", "2023-12-01", "2025-02-01"], "2026-12-01"),
    ).toEqual([2026, 2024, 2023]);
  });
});

describe("seasonTotals", () => {
  it("is empty with no days", () => {
    expect(seasonTotals([], [WF])).toEqual({
      totalDays: 0,
      distinctDays: 0,
      mountains: 0,
      avgRating: null,
      byMountain: [],
    });
  });

  it("totals days by mountain with average ratings", () => {
    const t = seasonTotals(
      [
        day(1, "2026-12-20", 4),
        day(1, "2026-12-21", 5),
        day(1, "2027-01-02"),
        day(2, "2027-01-05", 3),
        day(3, "2027-01-05"),
      ],
      [WF, GORE, BEL],
    );
    expect(t.totalDays).toBe(5);
    expect(t.distinctDays).toBe(4);
    expect(t.mountains).toBe(3);
    expect(t.avgRating).toBe(4);
    expect(t.byMountain.map((m) => [m.mountain.slug, m.days])).toEqual([
      ["whiteface", 3],
      ["belleayre", 1],
      ["gore", 1],
    ]);
    expect(t.byMountain[0].avgRating).toBe(4.5);
    expect(t.byMountain[0].lastDay).toBe("2027-01-02");
    expect(t.byMountain[1].avgRating).toBeNull();
  });

  it("orders ties by the most recent visit", () => {
    const t = seasonTotals(
      [day(1, "2026-12-20"), day(2, "2027-01-03")],
      [WF, GORE],
    );
    expect(t.byMountain.map((m) => m.mountain.slug)).toEqual([
      "gore",
      "whiteface",
    ]);
  });

  it("leaves out days on unknown mountains", () => {
    const t = seasonTotals(
      [day(1, "2026-12-20", 2), day(9, "2026-12-21", 5)],
      [WF],
    );
    expect(t.totalDays).toBe(1);
    expect(t.avgRating).toBe(2);
  });
});

describe("withConditions", () => {
  it("sorts newest first and attaches that day's conditions", () => {
    const c: DayConditions = {
      mountain_id: 1,
      day: "2026-12-20",
      lifts_open: 8,
      lifts_total: 11,
      trails_open: 60,
      trails_total: 94,
      base_depth_min_in: 18,
      base_depth_max_in: 30,
      new_snow_24h_in: 4,
      surface_primary: "Powder",
    };
    const out = withConditions(
      [day(1, "2026-12-20"), day(2, "2026-12-20"), day(1, "2027-01-01")],
      [c],
    );
    expect(out.map((d) => [d.mountain_id, d.day])).toEqual([
      [1, "2027-01-01"],
      [2, "2026-12-20"],
      [1, "2026-12-20"],
    ]);
    expect(out[2].conditions).toBe(c);
    expect(out[0].conditions).toBeNull();
    expect(out[1].conditions).toBeNull();
  });
});

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("parseSkiDayForm", () => {
  const TODAY = "2026-12-20";

  it("reads a new day", () => {
    expect(
      parseSkiDayForm(
        form({ mountain_id: "3", day: TODAY, rating: "4", note: "  Fun  " }),
        TODAY,
      ),
    ).toEqual({
      ok: true,
      value: { id: null, mountainId: 3, day: TODAY, rating: 4, note: "Fun" },
    });
  });

  it("reads an edit with no rating or note", () => {
    expect(
      parseSkiDayForm(
        form({
          id: "12",
          mountain_id: "3",
          day: "2026-12-01",
          rating: "",
          note: " ",
        }),
        TODAY,
      ),
    ).toEqual({
      ok: true,
      value: {
        id: 12,
        mountainId: 3,
        day: "2026-12-01",
        rating: null,
        note: null,
      },
    });
  });

  it("rejects bad input", () => {
    const ok = { mountain_id: "3", day: TODAY };
    const bad: [Record<string, string>, string][] = [
      [{ ...ok, id: "x" }, "Unknown ski day."],
      [{ ...ok, mountain_id: "0" }, "Unknown mountain."],
      [{ ...ok, day: "2026-02-30" }, "Pick a date."],
      [{ ...ok, day: "" }, "Pick a date."],
      [{ ...ok, day: "2026-12-21" }, "That date hasn't happened yet."],
      [{ ...ok, day: "1999-12-31" }, "Pick a later date."],
      [{ ...ok, rating: "6" }, "Rating is 1 to 5 stars."],
      [{ ...ok, rating: "2.5" }, "Rating is 1 to 5 stars."],
      [{ ...ok, note: "x".repeat(501) }, "Keep the note under 500 characters."],
    ];
    for (const [fields, message] of bad) {
      expect(parseSkiDayForm(form(fields), TODAY)).toEqual({
        ok: false,
        message,
      });
    }
  });
});

describe("isDate", () => {
  it("accepts only real dates", () => {
    expect(isDate("2028-02-29")).toBe(true);
    expect(isDate("2027-02-29")).toBe(false);
    expect(isDate("2027-1-01")).toBe(false);
  });
});
