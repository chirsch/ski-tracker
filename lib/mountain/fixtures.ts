// Sample rows shaped like the live `ski` tables and views, for tests.
import type { ChangesRows } from "./changes";
import type { MountainDetailRows } from "./data";
import type { DailyRow, LatestConditionsRow } from "./types";

export const DETAIL_NOW = new Date("2026-11-29T15:30:00Z"); // 10:30 AM Eastern
export const DETAIL_TODAY = "2026-11-29";

export function daily(day: string, partial: Partial<DailyRow> = {}): DailyRow {
  return {
    day,
    lifts_open: null,
    lifts_total: null,
    trails_open: null,
    trails_total: null,
    max_lifts_open: null,
    max_trails_open: null,
    base_depth_min_in: null,
    base_depth_max_in: null,
    new_snow_24h_in: null,
    max_new_snow_24h_in: null,
    base_temp_f: null,
    summit_temp_f: null,
    ...partial,
  };
}

const latest: LatestConditionsRow = {
  mountain_id: 2,
  slug: "whiteface",
  name: "Whiteface",
  region: "Adirondacks",
  state: "NY",
  timezone: "America/New_York",
  snapshot_id: 11,
  observed_at: "2026-11-29T15:07:00Z",
  report_updated_at: "2026-11-29T14:00:00Z",
  next_report_expected_at: null,
  lifts_open: 2,
  lifts_total: 11,
  trails_open: 2,
  trails_total: 94,
  base_depth_min_in: 6,
  base_depth_max_in: 12,
  new_snow_24h_in: 1.5,
  new_snow_7d_in: 4,
  season_total_in: 9,
  base_temp_f: 28,
  summit_temp_f: 19,
  wind: "NW 10-15 mph",
  surface_primary: "Machine Groomed",
  surface_secondary: "Packed Powder",
  last_run_at: "2026-11-29T15:07:00Z",
  last_run_status: "ok",
};

const day = (n: number, p: Partial<DailyRow>) =>
  daily(`2026-11-${String(n).padStart(2, "0")}`, {
    lifts_total: 11,
    trails_total: 94,
    ...p,
  });

/**
 * Whiteface: reports on Nov 24-26, a two-day gap (27-28), then today.
 * Last season has Nov 25-29 of 2025.
 */
export const DETAIL_ROWS: MountainDetailRows = {
  mountain: {
    id: 2,
    slug: "whiteface",
    name: "Whiteface",
    region: "Adirondacks",
    state: "NY",
    timezone: "America/New_York",
    base_elev_ft: 1220,
    summit_elev_ft: 4386,
    conditions_url: "https://whiteface.com/mountain/conditions/",
  },
  latest,
  lifts: [
    {
      id: 1,
      name: "Cloudsplitter Gondola",
      type: "Gondola",
      status: "closed",
      hours: null,
    },
    {
      id: 2,
      name: "Face Lift",
      type: "Quad",
      status: "open",
      hours: "08:30 AM - 04:00 PM",
    },
    { id: 3, name: "Bear Den", type: "Triple", status: "hold", hours: null },
    {
      id: 4,
      name: "Kids Kampus",
      type: "Surface Lift",
      status: "open",
      hours: null,
    },
  ],
  trails: [
    {
      id: 1,
      name: "Paron's Run",
      difficulty: "Easier",
      status: "open",
      area: "Main Face",
      groomed: true,
      snowmaking: true,
      features: [],
    },
    {
      id: 2,
      name: "Skyward",
      difficulty: "Expert",
      status: "closed",
      area: "Main Face",
      groomed: false,
      snowmaking: false,
      features: [],
    },
    {
      id: 3,
      name: "Excelsior",
      difficulty: "More Difficult",
      status: "open",
      area: "Main Face",
      groomed: true,
      snowmaking: true,
      features: [],
    },
    {
      id: 4,
      name: "Lower Valley",
      difficulty: "Easier",
      status: "closed",
      area: "Bear Den",
      groomed: false,
      snowmaking: false,
      features: [],
    },
    // Listed a second time under another area, as Whiteface does with park runs.
    {
      id: 5,
      name: "Excelsior",
      difficulty: "More Difficult",
      status: "open",
      area: "Terrain Parks",
      groomed: false,
      snowmaking: false,
      features: ["Freestyle Area"],
    },
  ],
  webcams: [
    {
      id: 1,
      label: "Summit",
      page_url: "https://whiteface.com/mountain/webcams/",
      image_url: null,
    },
    {
      id: 2,
      label: "Legacy Lodge",
      page_url: "https://whiteface.com/mountain/webcams/",
      image_url: null,
    },
  ],
  // Trails open by difficulty on the days with reports (none on Nov 27-28).
  difficultyDaily: [24, 25, 26, 29].flatMap((d, i) =>
    (
      [
        ["easier", i + 1, 26],
        ["more_difficult", i * 2, 44],
        ["most_difficult", 0, 21],
        ["expert", 0, 9],
        ["nordic", 0, 3],
      ] as const
    ).map(([difficulty, max_open, total]) => ({
      day: `2026-11-${d}`,
      difficulty,
      max_open,
      total,
    })),
  ),
  weather: [
    {
      observed_at: "2026-11-29T15:00:00Z",
      elevation: "base",
      temp_f: 26.2,
      feels_like_f: 18,
      wind_mph: 8,
      gust_mph: 15,
      weather_code: 73,
    },
    {
      observed_at: "2026-11-29T14:00:00Z",
      elevation: "base",
      temp_f: 24.6,
      feels_like_f: 17,
      wind_mph: 7,
      gust_mph: 12,
      weather_code: 3,
    },
    {
      observed_at: "2026-11-29T15:00:00Z",
      elevation: "summit",
      temp_f: 14.4,
      feels_like_f: 1,
      wind_mph: 22,
      gust_mph: 35,
      weather_code: 75,
    },
    // A future hour must not count as "current".
    {
      observed_at: "2026-11-29T18:00:00Z",
      elevation: "summit",
      temp_f: 40,
      feels_like_f: 40,
      wind_mph: 0,
      gust_mph: 0,
      weather_code: 0,
    },
  ],
  forecasts: [
    // An older summit fetch, which must be ignored.
    {
      fetched_at: "2026-11-29T14:07:00Z",
      elevation: "summit",
      forecast_date: "2026-11-29",
      hi_f: 99,
      lo_f: 99,
      snowfall_in: 0,
      precip_prob: 0,
      wind_max_mph: 0,
      weather_code: 0,
    },
    ...Array.from({ length: 8 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 10, 29 + i))
        .toISOString()
        .slice(0, 10);
      return [
        {
          fetched_at: "2026-11-29T15:07:00Z",
          elevation: "base",
          forecast_date: date,
          hi_f: 30 + i,
          lo_f: 18 + i,
          snowfall_in: i === 2 ? 3.5 : 0,
          precip_prob: 40,
          wind_max_mph: 12,
          weather_code: i === 2 ? 75 : 2,
        },
        {
          fetched_at: "2026-11-29T15:07:00Z",
          elevation: "summit",
          forecast_date: date,
          hi_f: 20 + i,
          lo_f: 8 + i,
          snowfall_in: i === 2 ? 6 : 0,
          precip_prob: 50,
          wind_max_mph: 30,
          weather_code: i === 2 ? 75 : 3,
        },
      ];
    }).flat(),
  ],
  daily: [
    daily("2025-11-25", {
      trails_open: 10,
      max_trails_open: 12,
      base_depth_min_in: 10,
      base_depth_max_in: 20,
    }),
    daily("2025-11-26", {
      trails_open: 14,
      base_depth_min_in: 10,
      base_depth_max_in: 22,
    }),
    daily("2025-11-29", {
      trails_open: 20,
      base_depth_min_in: 12,
      base_depth_max_in: 24,
      new_snow_24h_in: 5,
    }),
    day(24, {
      lifts_open: 1,
      trails_open: 1,
      base_depth_min_in: 4,
      base_depth_max_in: 8,
      new_snow_24h_in: 0,
      base_temp_f: 30,
      summit_temp_f: 22,
    }),
    day(25, {
      lifts_open: 1,
      trails_open: 1,
      max_trails_open: 2,
      base_depth_min_in: 4,
      base_depth_max_in: 10,
      new_snow_24h_in: 2,
      max_new_snow_24h_in: 2.5,
      base_temp_f: 27,
      summit_temp_f: 18,
    }),
    day(26, {
      lifts_open: 2,
      trails_open: 2,
      base_depth_min_in: 6,
      base_depth_max_in: 12,
      new_snow_24h_in: 0,
      base_temp_f: 33,
      summit_temp_f: 25,
    }),
    day(29, {
      lifts_open: 2,
      trails_open: 2,
      base_depth_min_in: 6,
      base_depth_max_in: 12,
      new_snow_24h_in: 1.5,
      base_temp_f: 28,
      summit_temp_f: 19,
    }),
  ],
};

const trailRow = (
  id: number,
  name: string,
  status: string,
  extra: Partial<MountainDetailRows["trails"][number]> = {},
): MountainDetailRows["trails"][number] => ({
  id,
  name,
  difficulty: "Easier",
  status,
  area: "Main Face",
  groomed: false,
  snowmaking: false,
  features: [],
  ...extra,
});

/**
 * Whiteface's last report before midnight, against DETAIL_ROWS: Face Lift
 * opened, Bear Den went on hold, Excelsior (listed as "Excelsior Trail"
 * yesterday) opened, Lower Valley closed and Old Road dropped off the page.
 */
export const DETAIL_CHANGES: ChangesRows = {
  mode: "yesterday",
  baseline: {
    id: 7,
    observed_at: "2026-11-28T14:05:00Z",
    report_updated_at: "2026-11-28T13:30:00Z",
    lifts_open: 1,
    trails_open: 1,
  },
  baselineLifts: [
    {
      id: 1,
      name: "Cloudsplitter Gondola",
      type: "Gondola",
      status: "closed",
      hours: null,
    },
    { id: 2, name: "Face Lift", type: "Quad", status: "closed", hours: null },
    { id: 3, name: "Bear Den", type: "Triple", status: "open", hours: null },
    {
      id: 4,
      name: "Kids Kampus",
      type: "Surface Lift",
      status: "open",
      hours: null,
    },
  ],
  baselineTrails: [
    trailRow(1, "Paron's Run", "open", { snowmaking: true }),
    trailRow(2, "Skyward", "closed"),
    trailRow(3, "Excelsior Trail", "closed"),
    trailRow(4, "Lower Valley", "open", { area: "Bear Den" }),
    trailRow(5, "Old Road", "closed"),
  ],
};
