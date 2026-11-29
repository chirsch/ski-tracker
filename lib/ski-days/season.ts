import { seasonStart } from "@/lib/mountain/history";

/** One logged day, as read from `ski.ski_days`. */
export interface SkiDayRow {
  id: number;
  mountain_id: number;
  day: string;
  rating: number | null;
  note: string | null;
}

/** The conditions the tracker recorded for a mountain on one day. */
export interface DayConditions {
  mountain_id: number;
  day: string;
  lifts_open: number | null;
  lifts_total: number | null;
  trails_open: number | null;
  trails_total: number | null;
  base_depth_min_in: number | null;
  base_depth_max_in: number | null;
  new_snow_24h_in: number | null;
  surface_primary: string | null;
}

export interface MountainRef {
  id: number;
  slug: string;
  name: string;
}

export const NOTE_MAX = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar `YYYY-MM-DD` date. */
export function isDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** The season a day belongs to, named by the year it starts in. */
export function seasonYear(day: string): number {
  return Number(seasonStart(day).slice(0, 4));
}

/** "2026–27" for the season that starts in 2026. */
export function seasonLabel(year: number): string {
  return `${year}–${String((year + 1) % 100).padStart(2, "0")}`;
}

/**
 * First and last `YYYY-MM-DD` of the season that starts in `year`. Matches
 * `seasonStart`: summer days count toward the coming season.
 */
export function seasonRange(year: number): { from: string; to: string } {
  return { from: `${year}-07-01`, to: `${year + 1}-06-30` };
}

/** Reads `?season=2026`; anything else means the current season. */
export function parseSeason(
  value: string | string[] | undefined,
  today: string,
): number {
  const v = Array.isArray(value) ? value[0] : value;
  if (v && /^\d{4}$/.test(v)) {
    const y = Number(v);
    if (y >= 2000 && y <= seasonYear(today)) return y;
  }
  return seasonYear(today);
}

/** Seasons to offer: every season with a logged day, plus the current one, newest first. */
export function seasonsWithDays(days: string[], today: string): number[] {
  const years = new Set(days.map(seasonYear));
  years.add(seasonYear(today));
  return [...years].sort((a, b) => b - a);
}

export interface MountainTotal {
  mountain: MountainRef;
  days: number;
  /** Mean of the rated days, or null if none were rated. */
  avgRating: number | null;
  lastDay: string;
}

export interface SeasonTotals {
  totalDays: number;
  /** Distinct calendar days (two mountains on one day count once). */
  distinctDays: number;
  mountains: number;
  avgRating: number | null;
  /** Most days first, then the most recent visit, then name. */
  byMountain: MountainTotal[];
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Season totals for a list of days. Days on mountains missing from
 * `mountains` (for example one the user can no longer see) are left out.
 */
export function seasonTotals(
  days: SkiDayRow[],
  mountains: MountainRef[],
): SeasonTotals {
  const byId = new Map(mountains.map((m) => [m.id, m]));
  const known = days.filter((d) => byId.has(d.mountain_id));
  const groups = new Map<number, SkiDayRow[]>();
  for (const d of known) {
    const list = groups.get(d.mountain_id) ?? [];
    list.push(d);
    groups.set(d.mountain_id, list);
  }
  const ratings = (list: SkiDayRow[]) =>
    list.flatMap((d) => (d.rating == null ? [] : [d.rating]));
  const byMountain: MountainTotal[] = [...groups].map(([id, list]) => ({
    mountain: byId.get(id)!,
    days: list.length,
    avgRating: mean(ratings(list)),
    lastDay: list.reduce((a, d) => (d.day > a ? d.day : a), list[0].day),
  }));
  byMountain.sort(
    (a, b) =>
      b.days - a.days ||
      b.lastDay.localeCompare(a.lastDay) ||
      a.mountain.name.localeCompare(b.mountain.name),
  );
  return {
    totalDays: known.length,
    distinctDays: new Set(known.map((d) => d.day)).size,
    mountains: groups.size,
    avgRating: mean(ratings(known)),
    byMountain,
  };
}

/** Days newest first, each with that day's recorded conditions (or null). */
export function withConditions(
  days: SkiDayRow[],
  conditions: DayConditions[],
): (SkiDayRow & { conditions: DayConditions | null })[] {
  const key = (mountainId: number, day: string) => `${mountainId}|${day}`;
  const map = new Map(conditions.map((c) => [key(c.mountain_id, c.day), c]));
  return [...days]
    .sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id)
    .map((d) => ({
      ...d,
      conditions: map.get(key(d.mountain_id, d.day)) ?? null,
    }));
}

export type SkiDayInput = {
  id: number | null;
  mountainId: number;
  day: string;
  rating: number | null;
  note: string | null;
};

function positiveInt(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,15}$/.test(value))
    return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Validates the log/edit form. `latestDay` is the latest date allowed (today
 * where the user is). An empty `id` means a new day.
 */
export function parseSkiDayForm(
  form: FormData,
  latestDay: string,
): { ok: true; value: SkiDayInput } | { ok: false; message: string } {
  const rawId = form.get("id");
  const id = rawId == null || rawId === "" ? null : positiveInt(rawId);
  if (rawId != null && rawId !== "" && id === null)
    return { ok: false, message: "Unknown ski day." };

  const mountainId = positiveInt(form.get("mountain_id"));
  if (mountainId === null) return { ok: false, message: "Unknown mountain." };

  const day = String(form.get("day") ?? "");
  if (!isDate(day)) return { ok: false, message: "Pick a date." };
  if (day > latestDay)
    return { ok: false, message: "That date hasn't happened yet." };
  if (day < "2000-01-01") return { ok: false, message: "Pick a later date." };

  const rawRating = String(form.get("rating") ?? "");
  let rating: number | null = null;
  if (rawRating !== "") {
    if (!/^[1-5]$/.test(rawRating))
      return { ok: false, message: "Rating is 1 to 5 stars." };
    rating = Number(rawRating);
  }

  const note = String(form.get("note") ?? "").trim();
  if (note.length > NOTE_MAX)
    return {
      ok: false,
      message: `Keep the note under ${NOTE_MAX} characters.`,
    };

  return {
    ok: true,
    value: { id, mountainId, day, rating, note: note || null },
  };
}
