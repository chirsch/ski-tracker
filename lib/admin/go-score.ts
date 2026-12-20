// Inputs for the admin go-day score simulator: for each mountain, exactly
// what the app feeds the score, so the simulator can re-score them in the
// browser with other weights. Pure.

import type { GoDayCurrent, GoDayForecastDay } from "@ski/core";
import type { CompareRows } from "@/lib/compare/assemble";
import { localDate } from "@/lib/dashboard/format";
import { goDayCurrent, goDayForecastDay } from "@/lib/go-day";
import { forecastWeek } from "@/lib/mountain/assemble";

export interface SimMountain {
  slug: string;
  name: string;
  state: string;
  /** The mountain's local date, `YYYY-MM-DD`. */
  today: string;
  current: GoDayCurrent | null;
  forecast: GoDayForecastDay[];
}

export function simMountains(rows: CompareRows, now: Date): SimMountain[] {
  return rows.conditions.map((c) => {
    const today = localDate(now, c.timezone);
    const week = forecastWeek(
      rows.forecasts.filter((f) => f.mountain_id === c.mountain_id),
      today,
    );
    return {
      slug: c.slug,
      name: c.name,
      state: c.state,
      today,
      current: goDayCurrent(c),
      forecast: week.map(goDayForecastDay),
    };
  });
}
