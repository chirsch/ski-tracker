// Shapes app rows into go-day score inputs, so the dashboard badge and the
// detail page's 7-day row score today from exactly the same numbers.

import {
  crowdWeek,
  goDayWeek,
  type CrowdDay,
  type GoDayCurrent,
  type GoDayDay,
  type GoDayForecastDay,
} from "@ski/core";

/** One day's forecast at base and, where known, summit. */
export interface GoDayForecastCells {
  date: string;
  base: {
    hiF: number | null;
    loF: number | null;
    snowfallIn: number | null;
    windMaxMph: number | null;
    weatherCode: number | null;
  } | null;
  summit: { windMaxMph: number | null; weatherCode: number | null } | null;
}

/**
 * Base temperatures, snow and weather (rain at the base is what spoils the
 * day), with the summit's wind where there is one, since that's what puts
 * the lifts on hold.
 */
export function goDayForecastDay(d: GoDayForecastCells): GoDayForecastDay {
  return {
    date: d.date,
    hiF: d.base?.hiF,
    loF: d.base?.loF,
    snowfallIn: d.base?.snowfallIn,
    windMaxMph: d.summit?.windMaxMph ?? d.base?.windMaxMph,
    weatherCode: d.base?.weatherCode ?? d.summit?.weatherCode,
  };
}

/** The latest report's fields the score uses, from `ski.latest_conditions`. */
export function goDayCurrent(
  l: {
    new_snow_24h_in: number | null;
    new_snow_7d_in: number | null;
    lifts_open: number | null;
    lifts_total: number | null;
    trails_open: number | null;
    trails_total: number | null;
    surface_primary: string | null;
    snapshot_id: number | null;
  } | null,
): GoDayCurrent | null {
  if (!l || l.snapshot_id == null) return null;
  return {
    newSnow24hIn: l.new_snow_24h_in,
    newSnow7dIn: l.new_snow_7d_in,
    liftsOpen: l.lifts_open,
    liftsTotal: l.lifts_total,
    trailsOpen: l.trails_open,
    trailsTotal: l.trails_total,
    surface: l.surface_primary,
  };
}

export function goDayDays(
  current: GoDayCurrent | null,
  forecast: readonly GoDayForecastCells[],
  today: string,
): GoDayDay[] {
  return goDayWeek(current, forecast.map(goDayForecastDay), today);
}

/** Crowd estimates for the same days, with today's live average wait if any. */
export function crowdDays(
  current: GoDayCurrent | null,
  forecast: readonly GoDayForecastCells[],
  today: string,
  liveWaitMinutes: number | null,
): CrowdDay[] {
  return crowdWeek(
    current,
    forecast.map(goDayForecastDay),
    today,
    liveWaitMinutes,
  );
}
