import "server-only";
import { startOfLocalDay } from "@ski/core";
import { loadFollowedIds } from "@/lib/follows/data";
import { loadMountainGroups } from "@/lib/groups/data";
import { createClient } from "@/lib/supabase/server";
import {
  LIVE_WAIT_WINDOW_MS,
  type LiftWaitObservation,
} from "@/lib/lift-waits";
import { assembleDashboard, FORECAST_DAYS, TICKET_PRODUCT } from "./assemble";
import { addDays, localDate } from "./format";
import type { MountainGroup } from "./filter";
import type { MountainHealthRow } from "./freshness";
import type {
  BaselineRow,
  DashboardMountain,
  ForecastRow,
  LatestConditionsRow,
  TicketRow,
  TrailStatusRow,
  WeatherRow,
} from "./types";

const HOUR = 60 * 60 * 1000;
/** Ingest runs hourly, so a few hours of observations always holds the latest one. */
const WEATHER_WINDOW_MS = 6 * HOUR;
/** Only forecasts this fresh are shown; older fetches are kept for history but skipped here. */
const FORECAST_WINDOW_MS = 12 * HOUR;
/** Prices observed longer ago than this may have changed, so they aren't shown. */
const TICKET_WINDOW_MS = 3 * 24 * HOUR;
/** The cheapest price is looked for over the next two weeks. */
export const TICKET_LOOKAHEAD_DAYS = 14;

export type DashboardResult =
  | {
      ok: true;
      mountains: DashboardMountain[];
      now: Date;
      /** The user's followed mountain ids; null if follows couldn't be read. */
      followedIds: Set<number> | null;
      /** Mountain groups to filter by; null if they couldn't be read. */
      groups: MountainGroup[] | null;
    }
  | { ok: false; message: string };

/**
 * Loads every card on the dashboard, as the signed-in user (RLS applies).
 * Weather, forecast and prices are optional: if one of those reads fails, the
 * cards still render without it.
 */
export async function loadDashboard(): Promise<DashboardResult> {
  const supabase = await createClient();
  const ski = supabase.schema("ski");
  const now = new Date();

  const [conditions, followedIds, groups] = await Promise.all([
    ski.from("latest_conditions").select("*").order("name"),
    loadFollowedIds(),
    loadMountainGroups(),
  ]);
  if (conditions.error) {
    console.error("latest_conditions failed:", conditions.error.message);
    return { ok: false, message: "Couldn't load mountain conditions." };
  }
  const rows = conditions.data as LatestConditionsRow[];
  if (rows.length === 0)
    return { ok: true, mountains: [], now, followedIds, groups };

  const ids = rows.map((r) => r.mountain_id);
  const snapshotIds = rows
    .map((r) => r.snapshot_id)
    .filter((id): id is number => id != null);
  // Day bounds in UTC, widened by a day either side; assembleDashboard trims
  // them to each mountain's own local "today".
  const utcToday = now.toISOString().slice(0, 10);

  const [weather, forecasts, trails, baselines, health, liftWaits, ...tickets] =
    await Promise.all([
      ski
        .from("weather_observations")
        .select("mountain_id, observed_at, temp_f, weather_code")
        .in("mountain_id", ids)
        .eq("elevation", "base")
        .gte(
          "observed_at",
          new Date(now.getTime() - WEATHER_WINDOW_MS).toISOString(),
        )
        .lte("observed_at", now.toISOString()),
      // One query per mountain. Forecasts are fetched hourly at two
      // elevations, so twelve hours of them for every mountain is thousands
      // of rows: a single query was cut off at the API's per-request row cap,
      // and mountains past the cut scored today from an old fetch (or none).
      Promise.all(
        ids.map((id) =>
          ski
            .from("forecasts")
            .select(
              "mountain_id, elevation, fetched_at, forecast_date, hi_f, lo_f, snowfall_in, weather_code, wind_max_mph",
            )
            .eq("mountain_id", id)
            // Summit rows too: the go-day score uses the summit's wind.
            .in("elevation", ["base", "summit"])
            .gte(
              "fetched_at",
              new Date(now.getTime() - FORECAST_WINDOW_MS).toISOString(),
            )
            .gte("forecast_date", addDays(utcToday, -1))
            .lte("forecast_date", addDays(utcToday, FORECAST_DAYS)),
        ),
      ),
      // One query per latest snapshot (about a hundred rows each), so a
      // growing mountain list never runs into the API's per-request row cap.
      Promise.all(
        snapshotIds.map((id) =>
          ski
            .from("trail_status")
            .select("snapshot_id, name, difficulty, status, area")
            .eq("snapshot_id", id)
            .order("id"),
        ),
      ),
      // Each mountain's last snapshot before its local midnight, for the
      // "since yesterday" line. One row per mountain.
      Promise.all(
        rows
          .filter((r) => r.snapshot_id != null)
          .map((r) =>
            ski
              .from("condition_snapshots")
              .select("id, mountain_id, lifts_open, trails_open")
              .eq("mountain_id", r.mountain_id)
              .lt(
                "observed_at",
                startOfLocalDay(
                  localDate(now, r.timezone),
                  r.timezone,
                ).toISOString(),
              )
              .order("observed_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(1),
          ),
      ),
      ski
        .from("mountain_health")
        .select("mountain_id, last_success_at, open_incidents")
        .in("mountain_id", ids),
      // The last run or two of live lift waits: a few hundred rows at most.
      ski
        .from("lift_waits")
        .select("mountain_id, lift_name, wait_minutes, observed_at")
        .in("mountain_id", ids)
        .gte(
          "observed_at",
          new Date(now.getTime() - LIVE_WAIT_WINDOW_MS).toISOString(),
        ),
      // One small query per mountain: the cheapest row only, instead of every
      // observation of every date.
      ...rows.map((r) => {
        const today = localDate(now, r.timezone);
        return ski
          .from("ticket_prices")
          .select("mountain_id, ski_date, price_usd, product")
          .eq("mountain_id", r.mountain_id)
          .eq("product", TICKET_PRODUCT)
          .not("price_usd", "is", null)
          .gte(
            "observed_at",
            new Date(now.getTime() - TICKET_WINDOW_MS).toISOString(),
          )
          .gte("ski_date", today)
          .lte("ski_date", addDays(today, TICKET_LOOKAHEAD_DAYS - 1))
          .order("price_usd", { ascending: true })
          .order("ski_date", { ascending: true })
          .limit(1);
      }),
    ]);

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

  return {
    ok: true,
    now,
    followedIds,
    groups,
    mountains: assembleDashboard(
      {
        conditions: rows,
        weather: rowsOf<WeatherRow>("weather_observations", weather),
        forecasts: forecasts.flatMap((f) =>
          rowsOf<ForecastRow>("forecasts", f),
        ),
        trails: trails.flatMap((t) =>
          rowsOf<TrailStatusRow>("trail_status", t),
        ),
        tickets: tickets.flatMap((t) => rowsOf<TicketRow>("ticket_prices", t)),
        health: rowsOf<MountainHealthRow>("mountain_health", health),
        liftWaits: rowsOf<LiftWaitObservation & { mountain_id: number }>(
          "lift_waits",
          liftWaits,
        ),
        baselines: baselines.flatMap((b) =>
          rowsOf<BaselineRow>("condition_snapshots", b),
        ),
      },
      now,
    ),
  };
}
