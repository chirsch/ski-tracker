// History ranges and chart series for the mountain detail page. Pure functions.
//
// Every series is laid out on a dense list of calendar days, one slot per day,
// with `null` where there is no `daily_conditions` row. Charts break their
// lines at nulls, so a missing day never gets a line drawn through it.

import { addDays } from "@/lib/dashboard/format";
import {
  DIFFICULTY_KEYS,
  DIFFICULTY_LABELS,
  type DifficultyKey,
} from "@ski/core";
import type { DailyRow, DifficultyDailyRow } from "./types";

export const RANGE_KEYS = ["7d", "30d", "season"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export const DEFAULT_RANGE: RangeKey = "30d";

export const RANGE_LABELS: Record<RangeKey, string> = {
  "7d": "7 days",
  "30d": "30 days",
  season: "Season",
};

/** The season starts on this month and day (Northeast snowmaking can start in October). */
const SEASON_START_MONTH = 10;

/** Reads `?range=`; anything unknown falls back to the default. */
export function parseRange(value: string | string[] | undefined): RangeKey {
  const v = Array.isArray(value) ? value[0] : value;
  return (RANGE_KEYS as readonly string[]).includes(v ?? "")
    ? (v as RangeKey)
    : DEFAULT_RANGE;
}

/** Reads `?compare=1`. */
export function parseCompare(value: string | string[] | undefined): boolean {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "1";
}

/** `YYYY-MM-DD` of the first day of the season `today` falls in. Summer days count toward the coming season. */
export function seasonStart(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const startYear = month >= 7 ? year : year - 1;
  return `${startYear}-${String(SEASON_START_MONTH).padStart(2, "0")}-01`;
}

/** The same calendar day one year earlier. Feb 29 maps to Feb 28. */
export function yearEarlier(date: string): string {
  const year = Number(date.slice(0, 4)) - 1;
  const md = date.slice(5);
  if (md === "02-29") return `${year}-02-28`;
  return `${year}-${md}`;
}

/** Inclusive list of `YYYY-MM-DD` days from `from` to `to`. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * First and last day a range covers. "Season" starts at the season's first
 * day with data, so a chart isn't mostly empty October; with no data this
 * season it falls back to the last 7 days.
 */
export function rangeBounds(
  range: RangeKey,
  today: string,
  rows: readonly DailyRow[],
): { from: string; to: string } {
  if (range === "7d") return { from: addDays(today, -6), to: today };
  if (range === "30d") return { from: addDays(today, -29), to: today };
  const start = seasonStart(today);
  const first = rows
    .map((r) => r.day)
    .filter((d): d is string => d != null && d >= start && d <= today)
    .sort()[0];
  return { from: first ?? addDays(today, -6), to: today };
}

/** The earliest day the loader must fetch to cover any range and its last-season comparison. */
export function earliestNeeded(today: string): string {
  const start = seasonStart(today);
  const thirty = addDays(today, -29);
  return yearEarlier(start < thirty ? start : thirty);
}

export interface HistoryPoint {
  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;
  baseMinIn: number | null;
  baseMaxIn: number | null;
  /** The day's largest 24h snowfall report. */
  snowIn: number | null;
  baseTempF: number | null;
  summitTempF: number | null;
}

const EMPTY: HistoryPoint = {
  liftsOpen: null,
  liftsTotal: null,
  trailsOpen: null,
  trailsTotal: null,
  baseMinIn: null,
  baseMaxIn: null,
  snowIn: null,
  baseTempF: null,
  summitTempF: null,
};

function point(r: DailyRow): HistoryPoint {
  return {
    // Peaks, so a day that opened terrain and closed it by evening still shows it.
    liftsOpen: r.max_lifts_open ?? r.lifts_open,
    liftsTotal: r.lifts_total,
    trailsOpen: r.max_trails_open ?? r.trails_open,
    trailsTotal: r.trails_total,
    baseMinIn: r.base_depth_min_in,
    baseMaxIn: r.base_depth_max_in,
    snowIn: r.max_new_snow_24h_in ?? r.new_snow_24h_in,
    baseTempF: r.base_temp_f,
    summitTempF: r.summit_temp_f,
  };
}

export interface History {
  range: RangeKey;
  from: string;
  to: string;
  days: string[];
  current: HistoryPoint[];
  /** Same calendar days one year earlier; null when last season has no data for them. */
  lastSeason: HistoryPoint[] | null;
  /** How many days in the range have data. */
  daysWithData: number;
}

function hasAny(points: readonly HistoryPoint[]): boolean {
  return points.some((p) => Object.values(p).some((v) => v != null));
}

/** Lays the daily rows out on the range's days, with gaps as empty points. */
export function buildHistory(
  rows: readonly DailyRow[],
  range: RangeKey,
  today: string,
): History {
  const byDay = new Map<string, DailyRow>();
  for (const r of rows) if (r.day) byDay.set(r.day, r);

  const { from, to } = rangeBounds(range, today, rows);
  const days = daysBetween(from, to);
  const pick = (d: string) => {
    const r = byDay.get(d);
    return r ? point(r) : EMPTY;
  };
  const current = days.map(pick);
  const last = days.map((d) => pick(yearEarlier(d)));
  return {
    range,
    from,
    to,
    days,
    current,
    lastSeason: hasAny(last) ? last : null,
    daysWithData: days.filter((d) => byDay.has(d)).length,
  };
}

/** A run of consecutive non-null values, as [index, value] pairs. */
export type Segment = [number, number][];

/** Splits a series at its nulls. A lone value becomes a one-point segment, drawn as a dot. */
export function segments(values: readonly (number | null)[]): Segment[] {
  const out: Segment[] = [];
  let run: Segment = [];
  values.forEach((v, i) => {
    if (v == null) {
      if (run.length) out.push(run);
      run = [];
    } else {
      run.push([i, v]);
    }
  });
  if (run.length) out.push(run);
  return out;
}

/** Round axis ticks covering [min, max]: steps of 1, 2, 2.5 or 5 times a power of ten. `integer` keeps counts whole. */
export function niceTicks(
  min: number,
  max: number,
  count = 4,
  integer = false,
): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) > 1 ? Math.abs(min) * 0.1 : 1;
    min -= min === 0 ? 0 : pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // Whole-number axes skip 2.5 below 10 (it would give 2.5, 7.5 ...).
  const steps = integer && mag < 10 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  let step = steps.map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  if (integer) step = Math.max(1, step);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) {
    ticks.push(Number(t.toFixed(10)));
  }
  return ticks;
}

export interface DifficultySeries {
  key: DifficultyKey;
  label: string;
  /** Most trails of this difficulty open at any report that day; null for days without a report. */
  values: (number | null)[];
}

/**
 * One series per difficulty on the range's days, easiest first. Null when no
 * day in the range has a row (for example before the view is applied).
 */
export function difficultyHistory(
  rows: readonly DifficultyDailyRow[],
  days: readonly string[],
): DifficultySeries[] | null {
  const byKey = new Map<string, number | null>();
  for (const r of rows) {
    if (r.day && r.difficulty)
      byKey.set(`${r.day}|${r.difficulty}`, r.max_open);
  }
  const series = DIFFICULTY_KEYS.map((key) => ({
    key,
    label: DIFFICULTY_LABELS[key],
    values: days.map((d) => byKey.get(`${d}|${key}`) ?? null),
  }));
  return series.some((s) => s.values.some((v) => v != null)) ? series : null;
}
