// Forecast vs actual (T19): error stats and a recent-days table from
// ski.forecast_accuracy rows. Pure functions.
//
// Error is forecast minus actual, so a positive mean error means the forecast
// ran high (more snow, or warmer, than happened).

import { addDays } from "@/lib/dashboard/format";
import type { AccuracyRow, Elevation } from "./types";

/** Lead times shown on the page, in days. */
export const ACCURACY_LEADS = [1, 3, 5] as const;
export type AccuracyLead = (typeof ACCURACY_LEADS)[number];

/** How far back the stats look, in days before today. */
export const ACCURACY_WINDOW_DAYS = 30;

/** Fewer paired days than this and a stat isn't shown. */
export const MIN_DAYS_FOR_STATS = 5;

/** A day with at least this much snow (inches) counts as a snow day. */
export const SNOW_DAY_IN = 1;

export interface ErrorStats {
  /** Days with both a forecast and an actual value. */
  n: number;
  meanError: number;
  meanAbsError: number;
}

export interface HitRate {
  n: number;
  hits: number;
  /** hits / n, 0-1. */
  rate: number;
}

export interface LeadStats {
  lead: AccuracyLead;
  /** Forecast snowfall vs the resort's reported 24h snow. */
  snowVsReported: ErrorStats | null;
  /** Snow day yes/no (≥ SNOW_DAY_IN) against the resort's report. */
  snowDay: HitRate | null;
  /** Forecast snowfall vs Open-Meteo's own end-of-day value. */
  snowVsModel: ErrorStats | null;
  /** Forecast high vs Open-Meteo's own end-of-day high. */
  hiVsModel: ErrorStats | null;
}

export interface RecentAccuracyDay {
  day: string;
  /** Forecast snowfall by lead time; null where there was no fetch. */
  forecast: Record<AccuracyLead, number | null>;
  reported: number | null;
  model: number | null;
}

/**
 * Rows at one elevation for finished days in the window
 * (today - ACCURACY_WINDOW_DAYS ≤ day < today). Today isn't over, and the
 * resort's report for it comes tomorrow.
 */
function finished(
  rows: readonly AccuracyRow[],
  elevation: Elevation,
  today: string,
): AccuracyRow[] {
  const from = addDays(today, -ACCURACY_WINDOW_DAYS);
  return rows.filter(
    (r) =>
      r.elevation === elevation &&
      r.day != null &&
      r.day >= from &&
      r.day < today,
  );
}

function errorStats(
  pairs: readonly (readonly [number | null, number | null])[],
): ErrorStats | null {
  const diffs: number[] = [];
  for (const [f, a] of pairs) {
    if (f != null && a != null) diffs.push(f - a);
  }
  if (diffs.length < MIN_DAYS_FOR_STATS) return null;
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  return {
    n: diffs.length,
    meanError: sum(diffs) / diffs.length,
    meanAbsError: sum(diffs.map(Math.abs)) / diffs.length,
  };
}

function hitRate(
  pairs: readonly (readonly [number | null, number | null])[],
): HitRate | null {
  let n = 0;
  let hits = 0;
  for (const [f, a] of pairs) {
    if (f == null || a == null) continue;
    n++;
    if (f >= SNOW_DAY_IN === a >= SNOW_DAY_IN) hits++;
  }
  if (n < MIN_DAYS_FOR_STATS) return null;
  return { n, hits, rate: hits / n };
}

/** Error stats per lead time at one elevation. */
export function accuracyStats(
  rows: readonly AccuracyRow[],
  elevation: Elevation,
  today: string,
): LeadStats[] {
  const done = finished(rows, elevation, today);
  return ACCURACY_LEADS.map((lead) => {
    const at = done.filter((r) => r.lead_days === lead);
    const snowReported = at.map(
      (r) => [r.forecast_snowfall_in, r.reported_snow_in] as const,
    );
    return {
      lead,
      snowVsReported: errorStats(snowReported),
      snowDay: hitRate(snowReported),
      snowVsModel: errorStats(
        at.map((r) => [r.forecast_snowfall_in, r.model_snowfall_in] as const),
      ),
      hiVsModel: errorStats(
        at.map((r) => [r.forecast_hi_f, r.model_hi_f] as const),
      ),
    };
  });
}

/** True when no lead time has enough data for any stat. */
export function hasAnyStats(stats: readonly LeadStats[]): boolean {
  return stats.some(
    (s) => s.snowVsReported || s.snowDay || s.snowVsModel || s.hiVsModel,
  );
}

/**
 * The newest `limit` finished days at one elevation that have any forecast at
 * the shown lead times, newest first. Days with no row at all are skipped.
 */
export function recentAccuracy(
  rows: readonly AccuracyRow[],
  elevation: Elevation,
  today: string,
  limit = 10,
): RecentAccuracyDay[] {
  const byDay = new Map<string, RecentAccuracyDay>();
  for (const r of finished(rows, elevation, today)) {
    const lead = ACCURACY_LEADS.find((l) => l === r.lead_days);
    const day = r.day;
    if (lead === undefined || day == null) continue;
    let d = byDay.get(day);
    if (!d) {
      d = {
        day,
        forecast: { 1: null, 3: null, 5: null },
        reported: null,
        model: null,
      };
      byDay.set(day, d);
    }
    d.forecast[lead] = r.forecast_snowfall_in;
    // Every lead's row carries the same actuals; take any that's present.
    d.reported ??= r.reported_snow_in;
    d.model ??= r.model_snowfall_in;
  }
  return [...byDay.values()]
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .slice(0, limit);
}

/** "+1.2 in", "−0.4 in", "0 in". */
export function formatSignedInches(n: number): string {
  const r = Math.round(n * 10) / 10;
  if (r === 0) return "0 in";
  return `${r > 0 ? "+" : "−"}${Math.abs(r)} in`;
}

/** "+3°F", "−2°F", "0°F". */
export function formatSignedTemp(n: number): string {
  const r = Math.round(n);
  if (r === 0) return "0°F";
  return `${r > 0 ? "+" : "−"}${Math.abs(r)}°F`;
}
