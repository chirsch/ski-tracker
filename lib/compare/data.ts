import "server-only";
import { addDays } from "@/lib/dashboard/format";
import type { LatestConditionsRow } from "@/lib/dashboard/types";
import type { MountainGroup } from "@/lib/dashboard/filter";
import { loadFollowedIds } from "@/lib/follows/data";
import { loadMountainGroups } from "@/lib/groups/data";
import { DETAIL_FORECAST_DAYS } from "@/lib/mountain/assemble";
import { createClient } from "@/lib/supabase/server";
import {
  assembleCompare,
  type CompareForecastRow,
  type CompareMountain,
  type CompareRows,
} from "./assemble";

/** Forecasts older than this are skipped, as on the dashboard. */
const FORECAST_WINDOW_MS = 12 * 60 * 60 * 1000;

export type CompareResult =
  | {
      ok: true;
      mountains: CompareMountain[];
      now: Date;
      /** The user's followed mountain ids; null if follows couldn't be read. */
      followedIds: Set<number> | null;
      /** Mountain groups to filter by; null if they couldn't be read. */
      groups: MountainGroup[] | null;
    }
  | { ok: false; message: string };

/** The raw rows behind the planner, also used by the admin score simulator. */
export async function loadCompareRows(): Promise<
  { ok: true; rows: CompareRows; now: Date } | { ok: false; message: string }
> {
  const supabase = await createClient();
  const ski = supabase.schema("ski");
  const now = new Date();
  const conditions = await ski
    .from("latest_conditions")
    .select("*")
    .order("name");
  if (conditions.error) {
    console.error("latest_conditions failed:", conditions.error.message);
    return { ok: false, message: "Couldn't load mountain conditions." };
  }
  const rows = conditions.data as LatestConditionsRow[];
  const utcToday = now.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - FORECAST_WINDOW_MS).toISOString();

  const forecasts = await Promise.all(
    rows.map((r) =>
      ski
        .from("forecasts")
        .select(
          "mountain_id, fetched_at, elevation, forecast_date, hi_f, lo_f, snowfall_in, precip_prob, wind_max_mph, weather_code",
        )
        .eq("mountain_id", r.mountain_id)
        .in("elevation", ["base", "summit"])
        .gte("fetched_at", since)
        // Widened by a day either side; assembly trims to local dates.
        .gte("forecast_date", addDays(utcToday, -1))
        .lte("forecast_date", addDays(utcToday, DETAIL_FORECAST_DAYS)),
    ),
  );

  return {
    ok: true,
    now,
    rows: {
      conditions: rows,
      forecasts: forecasts.flatMap((f) => {
        if (f.error) {
          console.error("forecasts failed:", f.error.message);
          return [];
        }
        return (f.data ?? []) as CompareForecastRow[];
      }),
    },
  };
}

/**
 * Every mountain's latest report and the next week of forecasts, as the
 * signed-in user (RLS applies). Forecasts are read in one query per mountain
 * so a long mountain list never hits the API's per-request row cap.
 */
export async function loadCompare(): Promise<CompareResult> {
  const [result, followedIds, groups] = await Promise.all([
    loadCompareRows(),
    loadFollowedIds(),
    loadMountainGroups(),
  ]);
  if (!result.ok) return result;
  return {
    ok: true,
    now: result.now,
    followedIds,
    groups,
    mountains: assembleCompare(result.rows, result.now),
  };
}
