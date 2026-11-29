// Shapes rows for the weekend planner: one model per mountain with a go-day
// score and the forecast for each of the next seven days. Pure.

import {
  rankPlanner,
  type GoDayScore,
  type PlannerResult,
  type SkiDatabase,
} from "@ski/core";
import { goDayCurrent, goDayDays } from "@/lib/go-day";
import { localDate } from "@/lib/dashboard/format";
import { defaultView, type View } from "@/lib/follows/view";
import type { LatestConditionsRow } from "@/lib/dashboard/types";
import { forecastWeek } from "@/lib/mountain/assemble";
import type { DetailForecastRow } from "@/lib/mountain/types";

export const DEFAULT_TIMEZONE = "America/New_York";

export type CompareForecastRow = DetailForecastRow &
  Pick<SkiDatabase["ski"]["Tables"]["forecasts"]["Row"], "mountain_id">;

export interface CompareRows {
  conditions: LatestConditionsRow[];
  /** Base and summit forecasts, possibly from several fetches. */
  forecasts: CompareForecastRow[];
}

export interface CompareDay {
  date: string;
  score: GoDayScore | null;
  /** Base forecast. */
  snowfallIn: number | null;
  hiF: number | null;
  loF: number | null;
  /** The summit's max wind where there's a summit forecast, else the base's. */
  windMaxMph: number | null;
  weatherCode: number | null;
}

export interface CompareMountain {
  id: number;
  slug: string;
  name: string;
  state: string;
  timezone: string;
  hasReport: boolean;
  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;
  /** From the mountain's local today on; days without a forecast are left out. */
  days: CompareDay[];
}

/** The planner's "today": the first mountain's local date (all are Eastern for now). */
export function plannerToday(
  mountains: readonly { timezone: string }[],
  now: Date,
): string {
  return localDate(now, mountains[0]?.timezone ?? DEFAULT_TIMEZONE);
}

export function assembleCompare(
  rows: CompareRows,
  now: Date,
): CompareMountain[] {
  const byMountain = new Map<number, CompareForecastRow[]>();
  for (const r of rows.forecasts) {
    const list = byMountain.get(r.mountain_id);
    if (list) list.push(r);
    else byMountain.set(r.mountain_id, [r]);
  }
  return rows.conditions.map((c) => {
    const today = localDate(now, c.timezone);
    const week = forecastWeek(byMountain.get(c.mountain_id) ?? [], today);
    const scores = new Map(
      goDayDays(goDayCurrent(c), week, today).map((d) => [d.date, d.score]),
    );
    const days: CompareDay[] = week.map((d) => ({
      date: d.date,
      score: scores.get(d.date) ?? null,
      snowfallIn: d.base?.snowfallIn ?? null,
      hiF: d.base?.hiF ?? null,
      loF: d.base?.loF ?? null,
      windMaxMph: d.summit?.windMaxMph ?? d.base?.windMaxMph ?? null,
      weatherCode: d.base?.weatherCode ?? d.summit?.weatherCode ?? null,
    }));
    // Today can still be scored from the report alone.
    const todayScore = scores.get(today);
    if (todayScore && !days.some((d) => d.date === today)) {
      days.unshift({
        date: today,
        score: todayScore,
        snowfallIn: null,
        hiF: null,
        loF: null,
        windMaxMph: null,
        weatherCode: null,
      });
    }
    return {
      id: c.mountain_id,
      slug: c.slug,
      name: c.name,
      state: c.state,
      timezone: c.timezone,
      hasReport: c.snapshot_id != null,
      liftsOpen: c.lifts_open,
      liftsTotal: c.lifts_total,
      trailsOpen: c.trails_open,
      trailsTotal: c.trails_total,
      days,
    };
  });
}

/** Ranks the mountains over a range's dates. */
export function rankCompare(
  mountains: readonly CompareMountain[],
  dates: readonly string[],
): PlannerResult {
  return rankPlanner(
    mountains.map((m) => ({
      id: m.id,
      name: m.name,
      scores: new Map(m.days.map((d) => [d.date, d.score])),
    })),
    dates,
  );
}

/**
 * What the page shows: the followed mountains (or all of them, the default
 * for someone following none), ranked over the range. `view` is null when
 * follows can't be read or the user follows nothing, so there's no toggle.
 */
export function planCompare(
  mountains: readonly CompareMountain[],
  dates: readonly string[],
  followedIds: ReadonlySet<number> | null,
  requestedView: View | null,
): {
  shown: CompareMountain[];
  planner: PlannerResult;
  view: { current: View; fallback: View } | null;
} {
  const following = followedIds
    ? mountains.filter((m) => followedIds.has(m.id))
    : [];
  const fallback = defaultView(following.length);
  const current: View =
    followedIds && following.length > 0 ? (requestedView ?? fallback) : "all";
  const shown = current === "following" ? following : [...mountains];
  return {
    shown,
    planner: rankCompare(shown, dates),
    view: following.length > 0 ? { current, fallback } : null,
  };
}
