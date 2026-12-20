import "server-only";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import {
  seasonRange,
  type DayConditions,
  type MountainRef,
  type SkiDayRow,
} from "./season";
import type { SnowDay } from "./snow";

const DAY_COLUMNS = "id, mountain_id, day, rating, note";
const SNOW_COLUMNS =
  "mountain_id, day, base_depth_min_in, base_depth_max_in, max_new_snow_24h_in";
const CONDITION_COLUMNS =
  "mountain_id, day, lifts_open, lifts_total, trails_open, trails_total, base_depth_min_in, base_depth_max_in, new_snow_24h_in, surface_primary";

export type MySeasonResult =
  | {
      ok: true;
      days: SkiDayRow[];
      /** Every day the user has logged, any season, for the season picker. */
      allDays: string[];
      mountains: MountainRef[];
      conditions: DayConditions[];
      /** Every recorded day this season at the mountains the user skied. */
      snow: SnowDay[];
      /** Every member's days this season (RLS lets members read them all). */
      everyone: { user_id: string; mountain_id: number; day: string }[];
      /** Members' display names; empty until ski.profiles exists. */
      names: { user_id: string; display_name: string }[];
      me: string;
    }
  | { ok: false; message: string };

/**
 * The signed-in user's days in one season, with the conditions recorded on
 * each. RLS lets members read everyone's days, so this filters to the user.
 */
export async function loadMySeason(
  season: number,
  /** Someone else's season (RLS hides their days unless they share them). */
  ownerId?: string,
): Promise<MySeasonResult> {
  const signedIn = await getCurrentUser();
  if (!signedIn) return { ok: false, message: "Sign in to see your season." };
  const user = { id: ownerId ?? signedIn.id };
  const ski = (await createClient()).schema("ski");
  const { from, to } = seasonRange(season);

  const [days, all, mountains, everyone, names] = await Promise.all([
    ski
      .from("ski_days")
      .select(DAY_COLUMNS)
      .eq("user_id", user.id)
      .gte("day", from)
      .lte("day", to)
      .order("day", { ascending: false }),
    ski.from("ski_days").select("day").eq("user_id", user.id),
    ski.from("mountains").select("id, slug, name").order("name"),
    ski
      .from("ski_days")
      .select("user_id, mountain_id, day")
      .gte("day", from)
      .lte("day", to),
    ski.from("profiles").select("user_id, display_name"),
  ]);
  for (const [label, res] of [
    ["ski_days", days],
    ["ski_days (all)", all],
    ["mountains", mountains],
  ] as const) {
    if (res.error) {
      console.error(`${label} failed:`, res.error.message);
      return { ok: false, message: "Couldn't load your ski days." };
    }
  }

  const dayRows = (days.data ?? []) as SkiDayRow[];
  let conditions: DayConditions[] = [];
  let snow: SnowDay[] = [];
  const ids = [...new Set(dayRows.map((d) => d.mountain_id))];
  if (ids.length) {
    // One query per mountain keeps each under the API's row cap.
    const [c, ...perMountain] = await Promise.all([
      ski
        .from("daily_conditions")
        .select(CONDITION_COLUMNS)
        .in("mountain_id", ids)
        .in("day", [...new Set(dayRows.map((d) => d.day))]),
      ...ids.map((id) =>
        ski
          .from("daily_conditions")
          .select(SNOW_COLUMNS)
          .eq("mountain_id", id)
          .gte("day", from)
          .lte("day", to)
          .order("day"),
      ),
    ]);
    if (c.error) console.error("daily_conditions failed:", c.error.message);
    else conditions = (c.data ?? []) as DayConditions[];
    for (const res of perMountain) {
      if (res.error) console.error("season snow failed:", res.error.message);
      else snow = snow.concat((res.data ?? []) as SnowDay[]);
    }
  }

  return {
    ok: true,
    days: dayRows,
    allDays: (all.data ?? []).map((r) => r.day),
    mountains: (mountains.data ?? []) as MountainRef[],
    conditions,
    snow,
    everyone: everyone.error
      ? (console.error("ski_days (everyone) failed:", everyone.error.message),
        [])
      : (everyone.data ?? []),
    names: names.error
      ? (console.error("profiles failed:", names.error.message), [])
      : (names.data ?? []),
    me: signedIn.id,
  };
}

/**
 * The signed-in user's days at one mountain from `from` on, newest first, or
 * null when they can't be read (for example before the migration is applied).
 */
export async function loadMyDaysAt(
  mountainId: number,
  from: string,
): Promise<SkiDayRow[] | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await (
    await createClient()
  )
    .schema("ski")
    .from("ski_days")
    .select(DAY_COLUMNS)
    .eq("user_id", user.id)
    .eq("mountain_id", mountainId)
    .gte("day", from)
    .order("day", { ascending: false });
  if (error) {
    console.error("ski_days failed:", error.message);
    return null;
  }
  return data as SkiDayRow[];
}
