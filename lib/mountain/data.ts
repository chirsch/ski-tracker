import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays, localDate } from "@/lib/dashboard/format";
import {
  LIVE_WAIT_WINDOW_MS,
  type LiftWaitObservation,
} from "@/lib/lift-waits";
import { ACCURACY_LEADS, ACCURACY_WINDOW_DAYS } from "./accuracy";
import type { MountainHealthRow } from "@/lib/dashboard/freshness";
import { DETAIL_FORECAST_DAYS } from "./assemble";
import {
  baselineCutoff,
  DEFAULT_CHANGES_MODE,
  type BaselineSnapshot,
  type ChangesMode,
  type ChangesRows,
} from "./changes";
import { earliestNeeded, seasonStart } from "./history";
import type {
  AccuracyRow,
  DailyRow,
  DetailForecastRow,
  DifficultyDailyRow,
  DetailWeatherRow,
  LatestConditionsRow,
  LiftRow,
  MountainRow,
  TrailRow,
  WebcamRow,
} from "./types";

const HOUR = 60 * 60 * 1000;
const WEATHER_WINDOW_MS = 6 * HOUR;
const FORECAST_WINDOW_MS = 12 * HOUR;

export interface MountainDetailRows {
  mountain: MountainRow;
  latest: LatestConditionsRow | null;
  lifts: LiftRow[];
  /** Recent ski.lift_waits rows; optional, empty where none are published. */
  liftWaits?: LiftWaitObservation[];
  trails: TrailRow[];
  weather: DetailWeatherRow[];
  forecasts: DetailForecastRow[];
  daily: DailyRow[];
  /** Trails open per difficulty per day; empty if the view isn't there yet. */
  difficultyDaily: DifficultyDailyRow[];
  /** In display order; empty if there are none or the table isn't there yet. */
  webcams: WebcamRow[];
  /** Summit forecast vs actual rows; empty if the view isn't there yet. */
  accuracy?: AccuracyRow[];
  /** The "What changed" baseline; absent if it wasn't loaded. */
  changes?: ChangesRows;
  /** ski.mountain_health for the freshness badge; null if it couldn't be read. */
  health?: MountainHealthRow | null;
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

const PAGE = 1000;

/**
 * This season's (or the last 30 days') trails open by difficulty. Up to six
 * rows a day, so it is read in pages to stay under the API's per-request row
 * cap. Any error (for example the view not applied yet) gives an empty list.
 */
async function loadDifficultyDaily(
  ski: ReturnType<Awaited<ReturnType<typeof createClient>>["schema"]>,
  mountainId: number,
  from: string,
  to: string,
): Promise<DifficultyDailyRow[]> {
  const out: DifficultyDailyRow[] = [];
  for (let page = 0; page < 5; page++) {
    const res = await ski
      .from("daily_trail_difficulty")
      .select("day, difficulty, max_open, total")
      .eq("mountain_id", mountainId)
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("difficulty")
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (res.error) {
      console.error("daily_trail_difficulty failed:", res.error.message);
      return [];
    }
    const rows = (res.data ?? []) as DifficultyDailyRow[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

/**
 * The newest snapshot observed before `before` (the latest snapshot itself
 * counts in "yesterday" mode when nothing changed today). Null if there is
 * none or the read fails.
 */
async function loadBaseline(
  ski: ReturnType<Awaited<ReturnType<typeof createClient>>["schema"]>,
  mountainId: number,
  before: string,
): Promise<BaselineSnapshot | null> {
  const res = await ski
    .from("condition_snapshots")
    .select("id, observed_at, report_updated_at, lifts_open, trails_open")
    .eq("mountain_id", mountainId)
    .lt("observed_at", before)
    .order("observed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (res.error) {
    console.error("condition_snapshots failed:", res.error.message);
    return null;
  }
  return (res.data as BaselineSnapshot | null) ?? null;
}

/**
 * Loads one mountain's detail page as the signed-in user (RLS applies).
 * Only the mountain itself is required; every other read degrades to empty.
 */
export async function loadMountainDetail(
  slug: string,
  changesMode: ChangesMode = DEFAULT_CHANGES_MODE,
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

  const [
    latest,
    weather,
    forecasts,
    daily,
    difficultyDaily,
    webcams,
    accuracy,
    health,
    liftWaits,
  ] = await Promise.all([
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
    loadDifficultyDaily(
      ski,
      mountain.id,
      seasonStart(today) < addDays(today, -29)
        ? seasonStart(today)
        : addDays(today, -29),
      today,
    ),
    ski
      .from("mountain_webcams")
      .select("id, label, page_url, image_url")
      .eq("mountain_id", mountain.id)
      .order("sort")
      .order("id"),
    ski
      .from("forecast_accuracy")
      .select(
        "day, elevation, lead_days, forecast_snowfall_in, forecast_hi_f, model_snowfall_in, model_hi_f, reported_snow_in",
      )
      .eq("mountain_id", mountain.id)
      .eq("elevation", "summit")
      .in("lead_days", [...ACCURACY_LEADS])
      .gte("day", addDays(today, -ACCURACY_WINDOW_DAYS))
      .lt("day", today)
      .order("day"),
    ski
      .from("mountain_health")
      .select("mountain_id, last_success_at, open_incidents")
      .eq("mountain_id", mountain.id)
      .maybeSingle(),
    ski
      .from("lift_waits")
      .select("lift_name, wait_minutes, observed_at")
      .eq("mountain_id", mountain.id)
      .gte(
        "observed_at",
        new Date(now.getTime() - LIVE_WAIT_WINDOW_MS).toISOString(),
      ),
  ]);

  const latestRow = latest.error
    ? (console.error("latest_conditions failed:", latest.error.message), null)
    : (latest.data as LatestConditionsRow | null);

  const terrainOf = async (id: number) => {
    const [l, t] = await Promise.all([
      ski
        .from("lift_status")
        .select("id, name, type, status, hours")
        .eq("snapshot_id", id)
        .order("id"),
      ski
        .from("trail_status")
        .select(
          "id, name, difficulty, status, area, groomed, snowmaking, features",
        )
        .eq("snapshot_id", id)
        .order("id"),
    ]);
    return {
      lifts: rowsOf<LiftRow>("lift_status", l),
      trails: rowsOf<TrailRow>("trail_status", t),
    };
  };

  let lifts: LiftRow[] = [];
  let trails: TrailRow[] = [];
  let changes: ChangesRows = {
    mode: changesMode,
    baseline: null,
    baselineLifts: [],
    baselineTrails: [],
  };
  const snapshotId = latestRow?.snapshot_id;
  if (snapshotId != null && latestRow?.observed_at) {
    const [current, baseline] = await Promise.all([
      terrainOf(snapshotId),
      loadBaseline(
        ski,
        mountain.id,
        baselineCutoff(
          changesMode,
          latestRow.observed_at,
          today,
          mountain.timezone,
        ),
      ),
    ]);
    lifts = current.lifts;
    trails = current.trails;
    if (baseline) {
      const older =
        baseline.id === snapshotId ? current : await terrainOf(baseline.id);
      changes = {
        mode: changesMode,
        baseline,
        baselineLifts: older.lifts,
        baselineTrails: older.trails,
      };
    }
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
      difficultyDaily,
      webcams: rowsOf<WebcamRow>("mountain_webcams", webcams),
      accuracy: rowsOf<AccuracyRow>("forecast_accuracy", accuracy),
      changes,
      liftWaits: rowsOf<LiftWaitObservation>("lift_waits", liftWaits),
      health: health.error
        ? (console.error("mountain_health failed:", health.error.message), null)
        : (health.data as MountainHealthRow | null),
    },
  };
}
