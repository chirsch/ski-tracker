// Sample rows shaped like the live `ski` views, for tests. The three mountains
// match the seed migration. Belleayre is pre-season: it has a snapshot but no
// snow numbers, weather, forecast or prices. Gore has never been scraped.
import type { DashboardRows } from "./assemble";
import type { LatestConditionsRow } from "./types";

export const FIXTURE_NOW = new Date("2026-11-29T15:30:00Z"); // 10:30 AM Eastern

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

export const FIXTURE_ROWS: DashboardRows = {
  conditions: [
    conditions({
      mountain_id: 1,
      slug: "belleayre",
      name: "Belleayre",
      snapshot_id: 10,
      observed_at: "2026-11-29T15:07:00Z",
      report_updated_at: null,
      next_report_expected_at: "2026-12-05T13:00:00Z",
      lifts_open: 0,
      lifts_total: 9,
      trails_open: 0,
      trails_total: 50,
      last_run_at: "2026-11-29T15:07:00Z",
      last_run_status: "ok",
    }),
    conditions({
      mountain_id: 2,
      slug: "whiteface",
      name: "Whiteface",
      snapshot_id: 11,
      observed_at: "2026-11-29T15:07:00Z",
      report_updated_at: "2026-11-29T14:00:00Z",
      lifts_open: 2,
      lifts_total: 11,
      trails_open: 2,
      trails_total: 94,
      base_depth_min_in: 6,
      base_depth_max_in: 12,
      new_snow_24h_in: 1.5,
      base_temp_f: 28,
      surface_primary: "Machine Groomed",
      last_run_at: "2026-11-29T15:07:00Z",
      last_run_status: "ok",
    }),
    conditions({ mountain_id: 3, slug: "gore", name: "Gore" }),
  ],
  // Last snapshots before midnight: Belleayre's latest is still yesterday's
  // (unchanged today); Whiteface opened a lift and a trail this morning.
  baselines: [
    { id: 10, mountain_id: 1, lifts_open: 0, trails_open: 0 },
    { id: 7, mountain_id: 2, lifts_open: 0, trails_open: 1 },
  ],
  weather: [
    {
      mountain_id: 2,
      observed_at: "2026-11-29T14:00:00Z",
      temp_f: 24.6,
      weather_code: 3,
    },
    {
      mountain_id: 2,
      observed_at: "2026-11-29T15:00:00Z",
      temp_f: 26.2,
      weather_code: 73,
    },
    // A future hour must not count as "current".
    {
      mountain_id: 2,
      observed_at: "2026-11-29T18:00:00Z",
      temp_f: 31,
      weather_code: 0,
    },
  ],
  forecasts: [
    // An older fetch, which must be ignored.
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T14:07:00Z",
      forecast_date: "2026-11-29",
      hi_f: 99,
      lo_f: 99,
      snowfall_in: 0,
      weather_code: 0,
    },
    // The newest fetch; the 28th (yesterday) and the 2nd (day 4) fall outside the 3 days.
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T15:07:00Z",
      forecast_date: "2026-11-28",
      hi_f: 20,
      lo_f: 10,
      snowfall_in: 0,
      weather_code: 3,
    },
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T15:07:00Z",
      forecast_date: "2026-12-01",
      hi_f: 22,
      lo_f: 9,
      snowfall_in: 4.2,
      weather_code: 75,
    },
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T15:07:00Z",
      forecast_date: "2026-11-29",
      hi_f: 29.4,
      lo_f: 18,
      snowfall_in: 1,
      weather_code: 73,
    },
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T15:07:00Z",
      forecast_date: "2026-11-30",
      hi_f: 25,
      lo_f: 15,
      snowfall_in: 0,
      weather_code: 2,
    },
    {
      mountain_id: 2,
      fetched_at: "2026-11-29T15:07:00Z",
      forecast_date: "2026-12-02",
      hi_f: 30,
      lo_f: 20,
      snowfall_in: 0,
      weather_code: 0,
    },
  ],
  // Whiteface's latest snapshot. "Mixing Bowl" is listed twice, as on the live
  // page; the cross-country row stays out of the alpine breakdown.
  trails: [
    {
      snapshot_id: 11,
      name: "Boreen",
      difficulty: "Easier",
      status: "open",
      area: "Main Valley Area",
    },
    {
      snapshot_id: 11,
      name: "Mixing Bowl",
      difficulty: "Easier",
      status: "open",
      area: "Lower Mountain",
    },
    {
      snapshot_id: 11,
      name: "Mixing Bowl",
      difficulty: "Easier",
      status: "open",
      area: "Terrain Parks",
    },
    {
      snapshot_id: 11,
      name: "Excelsior",
      difficulty: "More Difficult",
      status: "open",
      area: "Little Whiteface",
    },
    {
      snapshot_id: 11,
      name: "Upper Valley",
      difficulty: "More Difficult",
      status: "closed",
      area: "Little Whiteface",
    },
    {
      snapshot_id: 11,
      name: "Cloudspin",
      difficulty: "Most Difficult",
      status: "closed",
      area: "Whiteface Summit",
    },
    {
      snapshot_id: 11,
      name: "The Slides",
      difficulty: "Expert Only",
      status: "closed",
      area: "Glades and Slides",
    },
    {
      snapshot_id: 11,
      name: "Nordic Loop",
      difficulty: "Easier",
      status: "closed",
      area: "Cross Country Trails",
    },
  ],
  tickets: [
    {
      mountain_id: 2,
      ski_date: "2026-11-28",
      price_usd: 50,
      product: "adult_1day",
    },
    {
      mountain_id: 2,
      ski_date: "2026-12-06",
      price_usd: 115,
      product: "adult_1day",
    },
    {
      mountain_id: 2,
      ski_date: "2026-12-02",
      price_usd: 86,
      product: "adult_1day",
    },
    {
      mountain_id: 2,
      ski_date: "2026-12-01",
      price_usd: 86,
      product: "adult_1day",
    },
    {
      mountain_id: 2,
      ski_date: "2026-12-01",
      price_usd: 60,
      product: "adult_1day_window",
    },
  ],
  // Belleayre and Whiteface checked this morning; Gore's checks have been
  // failing since yesterday afternoon.
  health: [
    {
      mountain_id: 1,
      last_success_at: "2026-11-29T15:07:00Z",
      open_incidents: [],
    },
    {
      mountain_id: 2,
      last_success_at: "2026-11-29T14:07:00Z",
      open_incidents: [],
    },
    {
      mountain_id: 3,
      last_success_at: "2026-11-28T19:00:00Z",
      open_incidents: [
        { kind: "repeated_errors", opened_at: "2026-11-28T21:00:00Z" },
        { kind: "no_recent_run", opened_at: "2026-11-29T14:00:00Z" },
      ],
    },
  ],
};
