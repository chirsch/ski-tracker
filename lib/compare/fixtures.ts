// Sample rows for the weekend planner's tests: seven mountains covering the
// cases the page must handle. Monday 2026-11-30, so "this weekend" is Dec 5–6.
//
// - Belleayre: open, steady cold week, no new snow.
// - Gore: never scraped (no report), forecast only.
// - Whiteface: open, a big storm on Friday, so Saturday is the pick.
// - Hunter: open, but no forecast at all.
// - Stowe: reports nothing open (closed).
// - Okemo: open, forecast only covers the next three days.
// - Mount Snow: open, rain on Saturday.
import { addDays } from "@/lib/dashboard/format";
import type { LatestConditionsRow } from "@/lib/dashboard/types";
import type { CompareForecastRow, CompareRows } from "./assemble";

export const COMPARE_NOW = new Date("2026-11-30T15:30:00Z"); // 10:30 AM Eastern, Monday
export const COMPARE_TODAY = "2026-11-30";
const FETCHED = "2026-11-30T14:00:00Z";

function conditions(
  partial: Partial<LatestConditionsRow> &
    Pick<LatestConditionsRow, "mountain_id" | "slug" | "name">,
): LatestConditionsRow {
  return {
    region: "Northeast",
    state: "NY",
    timezone: "America/New_York",
    snapshot_id: null,
    observed_at: null,
    report_updated_at: null,
    next_report_expected_at: null,
    lifts_open: null,
    lifts_total: null,
    trails_open: null,
    trails_total: null,
    base_depth_min_in: null,
    base_depth_max_in: null,
    new_snow_24h_in: null,
    new_snow_7d_in: null,
    season_total_in: null,
    base_temp_f: null,
    summit_temp_f: null,
    wind: null,
    surface_primary: null,
    surface_secondary: null,
    last_run_at: null,
    last_run_status: null,
    ...partial,
  };
}

const open = (
  id: number,
  lifts: [number, number],
  trails: [number, number],
): Partial<LatestConditionsRow> => ({
  snapshot_id: 100 + id,
  observed_at: "2026-11-30T12:00:00Z",
  report_updated_at: "2026-11-30T11:45:00Z",
  lifts_open: lifts[0],
  lifts_total: lifts[1],
  trails_open: trails[0],
  trails_total: trails[1],
  new_snow_24h_in: 0,
  new_snow_7d_in: 2,
  surface_primary: "Machine Groomed",
});

interface Day {
  snow?: number;
  hi?: number;
  lo?: number;
  wind?: number;
  code?: number;
}

/** Base rows (and summit wind) for consecutive days from today. */
function week(
  mountainId: number,
  days: readonly Day[],
  { summit = true }: { summit?: boolean } = {},
): CompareForecastRow[] {
  return days.flatMap((d, i) => {
    const date = addDays(COMPARE_TODAY, i);
    const base: CompareForecastRow = {
      mountain_id: mountainId,
      fetched_at: FETCHED,
      elevation: "base",
      forecast_date: date,
      hi_f: d.hi ?? 28,
      lo_f: d.lo ?? 14,
      snowfall_in: d.snow ?? 0,
      precip_prob: 10,
      wind_max_mph: (d.wind ?? 12) - 8,
      weather_code: d.code ?? 2,
    };
    if (!summit) return [base];
    return [
      base,
      {
        ...base,
        elevation: "summit",
        hi_f: base.hi_f! - 8,
        lo_f: base.lo_f! - 8,
        wind_max_mph: d.wind ?? 12,
      },
    ];
  });
}

const steady: Day[] = Array.from({ length: 7 }, () => ({}));

export const COMPARE_ROWS: CompareRows = {
  conditions: [
    conditions({
      mountain_id: 1,
      slug: "belleayre",
      name: "Belleayre",
      ...open(1, [5, 8], [30, 50]),
    }),
    conditions({ mountain_id: 2, slug: "gore", name: "Gore" }),
    conditions({
      mountain_id: 3,
      slug: "whiteface",
      name: "Whiteface",
      ...open(3, [7, 11], [60, 90]),
    }),
    conditions({
      mountain_id: 4,
      slug: "hunter",
      name: "Hunter",
      ...open(4, [6, 13], [40, 67]),
    }),
    conditions({
      mountain_id: 5,
      slug: "stowe",
      name: "Stowe",
      state: "VT",
      ...open(5, [0, 12], [0, 116]),
    }),
    conditions({
      mountain_id: 6,
      slug: "okemo",
      name: "Okemo",
      state: "VT",
      ...open(6, [10, 20], [80, 121]),
    }),
    conditions({
      mountain_id: 7,
      slug: "mount-snow",
      name: "Mount Snow",
      state: "VT",
      ...open(7, [12, 20], [60, 86]),
    }),
  ],
  forecasts: [
    // An older Belleayre fetch with a fake blizzard, which must be ignored.
    ...week(1, [{}, {}, {}, {}, {}, { snow: 30 }, { snow: 30 }]).map((r) => ({
      ...r,
      fetched_at: "2026-11-30T08:00:00Z",
    })),
    ...week(1, steady),
    ...week(2, steady, { summit: false }),
    ...week(3, [{}, {}, {}, {}, { snow: 14, hi: 22 }, { snow: 2, hi: 24 }, {}]),
    ...week(5, steady),
    ...week(6, [{}, {}, {}]),
    ...week(7, [{}, {}, {}, {}, {}, { hi: 44, lo: 34, code: 63 }, { hi: 30 }]),
  ],
};
