import {
  crowdWeek,
  netOpenChange,
  trailBreakdown,
  type NetOpenChange,
} from "@ski/core";
import { goDayCurrent, goDayDays } from "@/lib/go-day";
import { currentWaits, type LiftWaitObservation } from "@/lib/lift-waits";
import { addDays, localDate } from "./format";
import { freshness, type MountainHealthRow } from "./freshness";
import type {
  BaselineRow,
  CheapestTicket,
  DashboardMountain,
  ForecastDay,
  ForecastRow,
  LatestConditionsRow,
  TicketRow,
  TrailStatusRow,
  WeatherRow,
} from "./types";

export const FORECAST_DAYS = 3;
export const TICKET_PRODUCT = "adult_1day";

export interface DashboardRows {
  conditions: LatestConditionsRow[];
  /** Base-elevation observations, any order. */
  weather: WeatherRow[];
  /** Base (and optionally summit) forecasts, possibly from several fetches. */
  forecasts: ForecastRow[];
  /** Adult 1-day prices, any order. */
  tickets: TicketRow[];
  /** Trail rows of the mountains' latest snapshots; optional. */
  trails?: TrailStatusRow[];
  /** Each mountain's last snapshot from before today; optional. */
  baselines?: BaselineRow[];
  /** ski.mountain_health rows; optional (the badge is left out without them). */
  health?: MountainHealthRow[];
  /** Recent ski.lift_waits rows; optional (crowds are estimated without them). */
  liftWaits?: (LiftWaitObservation & { mountain_id: number })[];
}

function groupBy<T>(
  rows: readonly T[],
  key: (r: T) => number,
): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return out;
}

/** Newest observation that isn't in the future. */
function latestWeather(
  rows: readonly WeatherRow[] | undefined,
  now: Date,
): WeatherRow | null {
  let best: WeatherRow | null = null;
  for (const r of rows ?? []) {
    const t = Date.parse(r.observed_at);
    if (t > now.getTime()) continue;
    if (!best || t > Date.parse(best.observed_at)) best = r;
  }
  return best;
}

/** Rows of the newest fetch at one elevation (no elevation means base). */
function newestFetch(
  rows: readonly ForecastRow[],
  elevation: "base" | "summit",
): ForecastRow[] {
  const at = rows.filter((r) => (r.elevation ?? "base") === elevation);
  if (at.length === 0) return [];
  const newest = Math.max(...at.map((r) => Date.parse(r.fetched_at)));
  return at.filter((r) => Date.parse(r.fetched_at) === newest);
}

/**
 * The next `FORECAST_DAYS` days, starting today, from the newest base fetch,
 * with the summit's max wind from the newest summit fetch where there is one.
 */
function forecastDays(
  rows: readonly ForecastRow[] | undefined,
  today: string,
): ForecastDay[] {
  if (!rows?.length) return [];
  const summitWind = new Map(
    newestFetch(rows, "summit").map((r) => [
      r.forecast_date,
      r.wind_max_mph ?? null,
    ]),
  );
  const last = addDays(today, FORECAST_DAYS - 1);
  return newestFetch(rows, "base")
    .filter((r) => r.forecast_date >= today && r.forecast_date <= last)
    .sort((a, b) => a.forecast_date.localeCompare(b.forecast_date))
    .map((r) => ({
      date: r.forecast_date,
      hiF: r.hi_f,
      loF: r.lo_f,
      snowfallIn: r.snowfall_in,
      weatherCode: r.weather_code,
      windMaxMph: summitWind.get(r.forecast_date) ?? r.wind_max_mph ?? null,
    }));
}

/** Today's go-day score from the report and today's forecast. */
function todayScore(
  c: LatestConditionsRow,
  forecast: readonly ForecastDay[],
  today: string,
) {
  const f = forecast.find((d) => d.date === today);
  const cells = f
    ? [
        {
          date: f.date,
          base: f,
          // windMaxMph is already the summit's where known.
          summit: null,
        },
      ]
    : [];
  return (
    goDayDays(goDayCurrent(c), cells, today).find((d) => d.date === today)
      ?.score ?? null
  );
}

/** Cheapest upcoming adult 1-day price; the earliest date wins a tie. */
function cheapestTicket(
  rows: readonly TicketRow[] | undefined,
  today: string,
): CheapestTicket | null {
  let best: CheapestTicket | null = null;
  for (const r of rows ?? []) {
    if (
      r.price_usd == null ||
      r.product !== TICKET_PRODUCT ||
      r.ski_date < today
    ) {
      continue;
    }
    if (
      !best ||
      r.price_usd < best.priceUsd ||
      (r.price_usd === best.priceUsd && r.ski_date < best.skiDate)
    ) {
      best = { priceUsd: r.price_usd, skiDate: r.ski_date };
    }
  }
  return best;
}

/** Open-count change since the end of yesterday, or null without a baseline. */
function sinceYesterday(
  c: LatestConditionsRow,
  baseline: BaselineRow | undefined,
): NetOpenChange | null {
  if (c.snapshot_id == null || !baseline) return null;
  if (baseline.id === c.snapshot_id) return { lifts: 0, trails: 0 };
  return netOpenChange(baseline, c);
}

/** Joins the raw rows into one card model per mountain. */
export function assembleDashboard(
  rows: DashboardRows,
  now: Date,
): DashboardMountain[] {
  const weather = groupBy(rows.weather, (r) => r.mountain_id);
  const forecasts = groupBy(rows.forecasts, (r) => r.mountain_id);
  const tickets = groupBy(rows.tickets, (r) => r.mountain_id);
  const trails = groupBy(rows.trails ?? [], (r) => r.snapshot_id);
  const baselines = new Map(
    (rows.baselines ?? []).map((b) => [b.mountain_id, b]),
  );
  const health = new Map((rows.health ?? []).map((h) => [h.mountain_id, h]));
  const waits = groupBy(rows.liftWaits ?? [], (r) => r.mountain_id);

  return rows.conditions.map((c) => {
    const today = localDate(now, c.timezone);
    const w = latestWeather(weather.get(c.mountain_id), now);
    const forecast = forecastDays(forecasts.get(c.mountain_id), today);
    const trailRows =
      c.snapshot_id != null ? trails.get(c.snapshot_id) : undefined;
    return {
      id: c.mountain_id,
      slug: c.slug,
      name: c.name,
      region: c.region,
      state: c.state,
      timezone: c.timezone,
      hasReport: c.snapshot_id != null,
      reportUpdatedAt: c.report_updated_at,
      checkedAt: c.observed_at,
      nextReportExpectedAt: c.next_report_expected_at,
      liftsOpen: c.lifts_open,
      liftsTotal: c.lifts_total,
      trailsOpen: c.trails_open,
      trailsTotal: c.trails_total,
      trailBreakdown: trailRows?.length ? trailBreakdown(trailRows) : null,
      baseDepthMinIn: c.base_depth_min_in,
      baseDepthMaxIn: c.base_depth_max_in,
      newSnow24hIn: c.new_snow_24h_in,
      newSnow7dIn: c.new_snow_7d_in,
      surfacePrimary: c.surface_primary,
      currentTempF: w?.temp_f ?? c.base_temp_f,
      weatherCode: w?.weather_code ?? null,
      forecast,
      cheapestTicket: cheapestTicket(tickets.get(c.mountain_id), today),
      goDay: todayScore(c, forecast, today),
      crowd:
        crowdWeek(
          goDayCurrent(c),
          forecast,
          today,
          currentWaits(waits.get(c.mountain_id) ?? [], now)?.average ?? null,
        ).find((d) => d.date === today)?.crowd ?? null,
      sinceYesterday: sinceYesterday(c, baselines.get(c.mountain_id)),
      freshness: freshness(health.get(c.mountain_id), c.timezone, now),
    };
  });
}
