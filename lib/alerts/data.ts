import "server-only";
import { createClient } from "@/lib/supabase/server";
import { groupAlerts } from "./format";
import type { ActiveAlertRow, AlertsByMountain } from "./types";

/**
 * Active NWS winter alerts for every mountain the user can see (RLS applies).
 * Any error, for example the migration not applied yet, gives no alerts, so
 * the pages render as before.
 */
export async function loadActiveAlerts(): Promise<AlertsByMountain> {
  // Reading the auth cookies first makes the page dynamic, so the clock is
  // read at request time rather than at build.
  const supabase = await createClient();
  const now = new Date();
  const { data, error } = await supabase
    .schema("ski")
    .from("active_weather_alerts")
    .select("id, mountain_id, event, severity, headline, onset, ends");
  if (error) {
    console.error("active_weather_alerts failed:", error.message);
    return new Map();
  }
  return groupAlerts((data ?? []) as ActiveAlertRow[], now);
}
