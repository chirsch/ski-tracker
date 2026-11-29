// Shapes the detail page's weather, forecast and terrain rows. Pure functions.

import { dedupeTrails } from "@ski/core";
import { addDays } from "@/lib/dashboard/format";
import type {
  CurrentWeather,
  DetailForecastDay,
  DetailForecastRow,
  DetailWeatherRow,
  Elevation,
  ForecastCell,
  LiftRow,
  TrailRow,
} from "./types";

export const DETAIL_FORECAST_DAYS = 7;

/** The newest observation at an elevation that isn't in the future. */
export function currentWeather(
  rows: readonly DetailWeatherRow[],
  elevation: Elevation,
  now: Date,
): CurrentWeather | null {
  let best: DetailWeatherRow | null = null;
  for (const r of rows) {
    if (r.elevation !== elevation) continue;
    const t = Date.parse(r.observed_at);
    if (t > now.getTime()) continue;
    if (!best || t > Date.parse(best.observed_at)) best = r;
  }
  if (!best) return null;
  return {
    observedAt: best.observed_at,
    tempF: best.temp_f,
    feelsLikeF: best.feels_like_f,
    windMph: best.wind_mph,
    gustMph: best.gust_mph,
    weatherCode: best.weather_code,
  };
}

function cell(r: DetailForecastRow): ForecastCell {
  return {
    hiF: r.hi_f,
    loF: r.lo_f,
    snowfallIn: r.snowfall_in,
    precipProb: r.precip_prob,
    windMaxMph: r.wind_max_mph,
    weatherCode: r.weather_code,
  };
}

/** Rows from the newest fetch at one elevation, keyed by date. */
function newestFetch(
  rows: readonly DetailForecastRow[],
  elevation: Elevation,
): Map<string, DetailForecastRow> {
  const at = rows.filter((r) => r.elevation === elevation);
  const out = new Map<string, DetailForecastRow>();
  if (at.length === 0) return out;
  const newest = Math.max(...at.map((r) => Date.parse(r.fetched_at)));
  for (const r of at) {
    if (Date.parse(r.fetched_at) === newest) out.set(r.forecast_date, r);
  }
  return out;
}

/**
 * The next `DETAIL_FORECAST_DAYS` days from `today`, at base and summit, each
 * from its own newest fetch. Days neither elevation covers are left out.
 */
export function forecastWeek(
  rows: readonly DetailForecastRow[],
  today: string,
): DetailForecastDay[] {
  const base = newestFetch(rows, "base");
  const summit = newestFetch(rows, "summit");
  const out: DetailForecastDay[] = [];
  for (let i = 0; i < DETAIL_FORECAST_DAYS; i++) {
    const date = addDays(today, i);
    const b = base.get(date);
    const s = summit.get(date);
    if (!b && !s) continue;
    out.push({
      date,
      base: b ? cell(b) : null,
      summit: s ? cell(s) : null,
    });
  }
  return out;
}

const STATUS_ORDER: Record<string, number> = { open: 0, hold: 1, closed: 2 };

/** Open first, then on hold, then closed; the resort's own order within each. */
export function sortByStatus<T extends LiftRow | TrailRow>(
  rows: readonly T[],
): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        (STATUS_ORDER[a.r.status ?? ""] ?? 3) -
          (STATUS_ORDER[b.r.status ?? ""] ?? 3) || a.i - b.i,
    )
    .map(({ r }) => r);
}

export interface TrailArea {
  /** Null when the resort doesn't split trails into areas. */
  area: string | null;
  trails: TrailRow[];
  open: number;
}

/** Groups trails by area in first-seen order, each sorted by status. */
export function groupTrails(rows: readonly TrailRow[]): TrailArea[] {
  const groups = new Map<string | null, TrailRow[]>();
  for (const r of rows) {
    const key = r.area?.trim() || null;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  return [...groups].map(([area, trails]) => ({
    area,
    trails: sortByStatus(trails),
    open: trails.filter((t) => t.status === "open").length,
  }));
}

/**
 * One row per trail. Snapshots stored before the parser de-duplicated still
 * list some trails twice (Whiteface's park runs); the first listing is kept,
 * with the more open status and every feature of both.
 */
export function uniqueTrails(rows: readonly TrailRow[]): TrailRow[] {
  return dedupeTrails(rows, (kept, dup) => ({
    ...kept,
    groomed: kept.groomed || dup.groomed,
    snowmaking: kept.snowmaking || dup.snowmaking,
    features: [...new Set([...kept.features, ...dup.features])],
  }));
}

/**
 * The resort's home page, from its conditions page URL:
 * "https://www.belleayre.com/mountain/conditions/" → href "https://www.belleayre.com/",
 * label "belleayre.com". Null if the URL doesn't parse.
 */
export function websiteUrl(
  conditionsUrl: string | null | undefined,
): { href: string; label: string } | null {
  if (!conditionsUrl) return null;
  try {
    const u = new URL(conditionsUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return { href: `${u.origin}/`, label: u.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}
