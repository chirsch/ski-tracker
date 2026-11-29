import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays, localDate } from "@/lib/dashboard/format";
import { DETAIL_FORECAST_DAYS } from "./assemble";
import { earliestNeeded } from "./history";
import type {
  DailyRow,
  DetailForecastRow,
  DetailWeatherRow,
  LatestConditionsRow,
  LiftRow,
  MountainRow,
  TrailRow,
} from "./types";

const HOUR = 60 * 60 * 1000;
const WEATHER_WINDOW_MS = 6 * HOUR;
const FORECAST_WINDOW_MS = 12 * HOUR;

export interface MountainDetailRows {
  mountain: MountainRow;
  latest: LatestConditionsRow | null;
  lifts: LiftRow[];
  trails: TrailRow[];
  weather: DetailWeatherRow[];
  forecasts: DetailForecastRow[];
  daily: DailyRow[];
}

export type MountainDetailResult =
  | { ok: true; rows: MountainDetailRows; now: Date; today: string }
  | { ok: false; notFound: true }
  | { ok: false; notFound: false; message: string };

function rowsOf<T>(
  label: string,
  res: { data: unknown; error: { message: string } | null },
): T[] {
  if (res.error) {
    console.error(`${label} failed:`, res.error.message);
    return [];
  }
  return (res.data ?? []) as T[];
}

/**
 * Loads one mountain's detail page as the signed-in user (RLS applies).
 * Only the mountain itself is required; every other read degrades to empty.
 */
export async function loadMountainDetail(
  slug: string,
): Promise<MountainDetailResult> {
  const supabase = await createClient();
  const ski = supabase.schema("ski");
  const now = new Date();

  const m = await ski
    .from("mountains")
    .select(
      "id, slug, name, region, state, timezone, base_elev_ft, summit_elev_ft, conditions_url",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (m.error) {
    console.error("mountains failed:", m.error.message);
    return {
      ok: false,
      notFound: false,
      message: "Couldn't load this mountain.",
    };
  }
  if (!m.data) return { ok: false, notFound: true };
  const mountain = m.data as MountainRow;
  const today = localDate(now, mountain.timezone);

  const [latest, weather, forecasts, daily] = await Promise.all([
    ski
      .from("latest_conditions")
      .select("*")
      .eq("mountain_id", mountain.id)
      .maybeSingle(),
    ski
      .from("weather_observations")
      .select(
        "observed_at, elevation, temp_f, feels_like_f, wind_mph, gust_mph, weather_code",
      )
      .eq("mountain_id", mountain.id)
      .gte(
        "observed_at",
        new Date(now.getTime() - WEATHER_WINDOW_MS).toISOString(),
      )
      .lte("observed_at", now.toISOString()),
    ski
      .from("forecasts")
      .select(
        "fetched_at, elevation, forecast_date, hi_f, lo_f, snowfall_in, precip_prob, wind_max_mph, weather_code",
      )
      .eq("mountain_id", mountain.id)
      .gte(
        "fetched_at",
        new Date(now.getTime() - FORECAST_WINDOW_MS).toISOString(),
      )
      .gte("forecast_date", today)
      .lte("forecast_date", addDays(today, DETAIL_FORECAST_DAYS - 1)),
    ski
      .from("daily_conditions")
      .select(
        "day, lifts_open, lifts_total, trails_open, trails_total, max_lifts_open, max_trails_open, base_depth_min_in, base_depth_max_in, new_snow_24h_in, max_new_snow_24h_in, base_temp_f, summit_temp_f",
      )
      .eq("mountain_id", mountain.id)
      .gte("day", earliestNeeded(today))
      .lte("day", today)
      .order("day"),
  ]);

  const latestRow = latest.error
    ? (console.error("latest_conditions failed:", latest.error.message), null)
    : (latest.data as LatestConditionsRow | null);

  let lifts: LiftRow[] = [];
  let trails: TrailRow[] = [];
  const snapshotId = latestRow?.snapshot_id;
  if (snapshotId != null) {
    const [l, t] = await Promise.all([
      ski
        .from("lift_status")
        .select("id, name, type, status, hours")
        .eq("snapshot_id", snapshotId)
        .order("id"),
      ski
        .from("trail_status")
        .select(
          "id, name, difficulty, status, area, groomed, snowmaking, features",
        )
        .eq("snapshot_id", snapshotId)
        .order("id"),
    ]);
    lifts = rowsOf<LiftRow>("lift_status", l);
    trails = rowsOf<TrailRow>("trail_status", t);
  }

  return {
    ok: true,
    now,
    today,
    rows: {
      mountain,
      latest: latestRow,
      lifts,
      trails,
      weather: rowsOf<DetailWeatherRow>("weather_observations", weather),
      forecasts: rowsOf<DetailForecastRow>("forecasts", forecasts),
      daily: rowsOf<DailyRow>("daily_conditions", daily),
    },
  };
}
