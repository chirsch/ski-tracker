// Supabase-backed store for the digest function. Uses the service role, which
// bypasses RLS; it only ever runs inside the Edge Function.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, OUTLOOK_DAYS, type ConditionsRow, type ForecastRow, type WeatherAlertRow } from "./digest.ts";
import type { DigestStore, DueDigest } from "./run.ts";

// deno-lint-ignore no-explicit-any
type Client = SupabaseClient<any, "ski">;

/** Only forecasts this fresh are used, like the site. */
const FORECAST_WINDOW_MS = 12 * 60 * 60 * 1000;

function check<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

export function supabaseDigestStore(db: Client, now: () => Date = () => new Date()): DigestStore {
  return {
    async claim() {
      return (check(await db.rpc("claim_due_digests", {}), "claim") ?? []) as DueDigest[];
    },
    async release(userId, date) {
      check(await db.rpc("release_digest", { p_user: userId, p_date: date }), "release");
    },
    async forUser(userId) {
      const rows = (check(await db.rpc("digest_for_user", { p_user: userId }), "settings") ?? []) as DueDigest[];
      return rows[0] ?? null;
    },
    async unsubscribe(token) {
      return check(await db.rpc("unsubscribe_digest", { p_token: token }), "unsubscribe") === true;
    },
    async load(mountainIds, today) {
      const since = new Date(now().getTime() - FORECAST_WINDOW_MS).toISOString();
      const [conditions, alerts, ...forecasts] = await Promise.all([
        db
          .from("latest_conditions")
          .select(
            "mountain_id, slug, name, timezone, snapshot_id, report_updated_at, lifts_open, lifts_total, trails_open, trails_total, base_depth_min_in, base_depth_max_in, new_snow_24h_in, new_snow_7d_in, surface_primary",
          )
          .in("mountain_id", mountainIds),
        db.from("active_weather_alerts").select("mountain_id, event, severity").in("mountain_id", mountainIds),
        // One query per mountain: hourly fetches at two elevations add up fast,
        // and one big query would hit the API's per-request row cap.
        ...mountainIds.map((id) =>
          db
            .from("forecasts")
            .select("mountain_id, elevation, fetched_at, forecast_date, hi_f, lo_f, snowfall_in, weather_code, wind_max_mph")
            .eq("mountain_id", id)
            .in("elevation", ["base", "summit"])
            .gte("fetched_at", since)
            .gte("forecast_date", today)
            .lt("forecast_date", addDays(today, OUTLOOK_DAYS)),
        ),
      ]);
      // A missing forecast or alert list still leaves a useful email.
      const soft = <T>(r: { data: unknown; error: { message: string } | null }, what: string): T[] => {
        if (r.error) {
          console.error(`${what} failed: ${r.error.message}`);
          return [];
        }
        return (r.data ?? []) as T[];
      };
      return {
        conditions: (check(conditions, "latest_conditions") ?? []) as ConditionsRow[],
        alerts: soft<WeatherAlertRow>(alerts, "active_weather_alerts"),
        forecasts: forecasts.flatMap((f) => soft<ForecastRow>(f, "forecasts")),
      };
    },
  };
}
