// Crowd estimate: how busy a mountain is likely to be on a given day. Only a
// few resorts publish lift-line waits, so for everyone else (and for later
// days) this guesses from the calendar and the conditions: weekends, holiday
// and school-vacation weeks, powder days, bitter cold and rain. When live
// waits exist for today they win, since they are measured, not guessed.
//
// Pure and dependency-free, like goDay.ts, so the app and any Edge Function
// can share it.

import type { GoDayCurrent, GoDayForecastDay } from "./goDay.ts";

export type CrowdLabel = "Quiet" | "Moderate" | "Busy" | "Packed";

export interface CrowdInput {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  /** Snow in the 24 hours before the day starts, inches. */
  newSnow24hIn?: number | null;
  /** Snow forecast to fall during the day, inches. */
  forecastSnowIn?: number | null;
  forecastHiF?: number | null;
  /** WMO weather code for the day, used to spot rain. */
  weatherCode?: number | null;
  trailsOpen?: number | null;
  trailsTotal?: number | null;
  /** Average wait across open lifts right now, minutes. Today only. */
  liveWaitMinutes?: number | null;
}

export interface CrowdEstimate {
  label: CrowdLabel;
  /** 0 (empty) to 1 (packed). From the wait bands when `basis` is "live". */
  level: number;
  /** "live" when it comes from published lift waits; else a guess. */
  basis: "live" | "estimate";
  /** What drives it, most important first. */
  reasons: string[];
}

export interface CrowdDay {
  date: string;
  crowd: CrowdEstimate | null;
}

/** Lower bounds of each band on the 0–1 level. */
export const CROWD_BANDS: readonly { min: number; label: CrowdLabel }[] = [
  { min: 0.75, label: "Packed" },
  { min: 0.5, label: "Busy" },
  { min: 0.3, label: "Moderate" },
  { min: 0, label: "Quiet" },
];

/** Live average wait (minutes) at which each band starts. */
export const CROWD_WAIT_BANDS: readonly { min: number; label: CrowdLabel }[] = [
  { min: 15, label: "Packed" },
  { min: 8, label: "Busy" },
  { min: 3, label: "Moderate" },
  { min: 0, label: "Quiet" },
];

/** Baseline by day of week, Sunday first. */
const WEEKDAY_LEVEL = [0.55, 0.3, 0.2, 0.2, 0.2, 0.35, 0.7] as const;
const WEEKDAY_TEXT = [
  "Sunday",
  "Monday",
  "Midweek",
  "Midweek",
  "Midweek",
  "Friday",
  "Saturday",
] as const;

const RAIN_CODES = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82,
]);

export function crowdLabel(level: number): CrowdLabel {
  return CROWD_BANDS.find((b) => level >= b.min)!.label;
}

export function crowdLabelForWait(minutes: number): CrowdLabel {
  return CROWD_WAIT_BANDS.find((b) => minutes >= b.min)!.label;
}

interface Period {
  name: string;
  level: number;
}

/**
 * The holiday or school-vacation period `date` falls in, with how busy it
 * runs, or null on an ordinary day. Northeast US calendar: Thanksgiving,
 * Christmas to New Year, MLK weekend, February vacation (Presidents' Day
 * week, when NY and New England schools are off) and the April vacation
 * week (Patriots' Day, Massachusetts and Maine).
 */
export function crowdPeriod(date: string): Period | null {
  const [y = 0, m = 0, d = 0] = date.split("-").map(Number);
  const dow = weekday(date);
  const md = m * 100 + d;

  if (md === 1224) return { name: "Christmas Eve", level: 0.5 };
  if (md === 1225) return { name: "Christmas Day", level: 0.35 };
  if (md >= 1226 || md <= 101) return { name: "Holiday week", level: 0.85 };

  if (m === 11) {
    const thanksgiving = nthWeekday(y, 11, 4, 4);
    if (d === thanksgiving) return { name: "Thanksgiving", level: 0.45 };
    if (d === thanksgiving + 1 || d === thanksgiving + 2)
      return { name: "Thanksgiving weekend", level: 0.75 };
  }

  if (m === 1) {
    const mlk = nthWeekday(y, 1, 1, 3);
    if (d === mlk - 2 || d === mlk - 1)
      return { name: "MLK weekend", level: 0.85 };
    if (d === mlk) return { name: "MLK Day", level: 0.7 };
  }

  // February vacation: the Saturday before Presidents' Day to the Sunday after.
  const presidents = isoDate(y, 2, nthWeekday(y, 2, 1, 3));
  const febStart = addDays(presidents, -2);
  const febEnd = addDays(presidents, 6);
  if (date >= febStart && date <= febEnd) {
    const weekend = dow === 0 || dow === 6;
    return { name: "February vacation", level: weekend ? 0.9 : 0.7 };
  }

  // April vacation: Patriots' Day (third Monday of April) to that Friday.
  if (m === 4) {
    const patriots = nthWeekday(y, 4, 1, 3);
    if (d >= patriots && d <= patriots + 4)
      return { name: "April vacation", level: 0.45 };
  }

  return null;
}

/** Estimates one day. Null when the mountain has no terrain open. */
export function crowdEstimate(input: CrowdInput): CrowdEstimate | null {
  const share =
    input.trailsOpen != null && input.trailsTotal
      ? input.trailsOpen / input.trailsTotal
      : null;
  if (input.trailsOpen === 0) return null;

  if (input.liveWaitMinutes != null) {
    const w = Math.round(input.liveWaitMinutes);
    const label = crowdLabelForWait(w);
    const band = CROWD_BANDS.find((b) => b.label === label)!;
    return {
      label,
      level: band.min,
      basis: "live",
      reasons: [`Lift lines average ${w} min right now`],
    };
  }

  const dow = weekday(input.date);
  const period = crowdPeriod(input.date);
  const reasons: string[] = [];
  let level: number = WEEKDAY_LEVEL[dow] ?? 0;
  if (period && period.level > level) {
    level = period.level;
    reasons.push(period.name);
  } else {
    reasons.push(WEEKDAY_TEXT[dow] ?? "");
  }
  const weekend = dow === 0 || dow === 6 || (period?.level ?? 0) >= 0.7;

  const snow = Math.max(input.newSnow24hIn ?? 0, input.forecastSnowIn ?? 0);
  if (snow >= 6) {
    level += weekend ? 0.1 : 0.2;
    reasons.push(`${fmt(snow)} in of new snow brings people out`);
  } else if (snow >= 3) {
    level += 0.08;
    reasons.push(`${fmt(snow)} in of new snow`);
  }

  if (input.weatherCode != null && RAIN_CODES.has(input.weatherCode)) {
    level -= 0.15;
    reasons.push("Rain keeps people home");
  }
  if (input.forecastHiF != null && input.forecastHiF <= 5) {
    level -= 0.15;
    reasons.push(`Bitter cold (high ${Math.round(input.forecastHiF)}°F)`);
  } else if (input.forecastHiF != null && input.forecastHiF <= 15) {
    level -= 0.07;
    reasons.push(`Cold (high ${Math.round(input.forecastHiF)}°F)`);
  }

  if (share != null && share < 0.35) {
    level += 0.08;
    reasons.push("Little terrain open, so skiers bunch up");
  }

  level = Math.min(1, Math.max(0, level));
  return {
    label: crowdLabel(level),
    level: Math.round(level * 100) / 100,
    basis: "estimate",
    reasons,
  };
}

/**
 * Estimates each forecast day from `today` on, the same days as `goDayWeek`.
 * Today uses the reported 24h snow and any live wait; a later day counts the
 * forecast snow of the day before as its overnight snow. Terrain open is the
 * latest report for every day.
 */
export function crowdWeek(
  current: GoDayCurrent | null,
  forecast: readonly GoDayForecastDay[],
  today: string,
  liveWaitMinutes: number | null = null,
): CrowdDay[] {
  const days: GoDayForecastDay[] = [...forecast]
    .filter((d) => d.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (current && days[0]?.date !== today) days.unshift({ date: today });
  let prevSnow: number | null = null;
  return days.map((d) => {
    const isToday = d.date === today;
    const crowd = crowdEstimate({
      date: d.date,
      newSnow24hIn: isToday ? current?.newSnow24hIn : prevSnow,
      forecastSnowIn: d.snowfallIn,
      forecastHiF: d.hiF,
      weatherCode: d.weatherCode,
      trailsOpen: current?.trailsOpen,
      trailsTotal: current?.trailsTotal,
      liveWaitMinutes: isToday ? liveWaitMinutes : null,
    });
    prevSnow = d.snowfallIn ?? null;
    return { date: d.date, crowd };
  });
}

/**
 * Average wait across lifts with a published wait, rounded; null when none
 * have one. Callers pass only open lifts' waits.
 */
export function averageWait(
  waits: readonly (number | null | undefined)[],
): number | null {
  const known = waits.filter((w): w is number => w != null);
  if (known.length === 0) return null;
  return Math.round(known.reduce((a, b) => a + b, 0) / known.length);
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** 0 = Sunday. Dates are calendar dates, so UTC arithmetic is safe. */
function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDays(date: string, n: number): string {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Day of the month of the nth `dow` (0 = Sunday) in month `m` (1-12). */
function nthWeekday(y: number, m: number, dow: number, n: number): number {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
}
