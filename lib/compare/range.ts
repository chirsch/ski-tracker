// Date ranges for the weekend planner: presets plus a custom range, always
// inside the forecast we have (today and the next six days).

import { addDays } from "@/lib/dashboard/format";
import { DETAIL_FORECAST_DAYS } from "@/lib/mountain/assemble";

export const PRESETS = ["weekend", "next3", "week"] as const;
export type Preset = (typeof PRESETS)[number];
export type RangeKind = Preset | "custom";

export const PRESET_LABELS: Record<Preset, string> = {
  weekend: "This weekend",
  next3: "Next 3 days",
  week: "Next 7 days",
};

/** Last forecast day we can score, counting today as day 0. */
export const HORIZON_DAYS = DETAIL_FORECAST_DAYS - 1;

export interface PlannerRange {
  kind: RangeKind;
  /** Inclusive, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Every date from `from` to `to`. */
  dates: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function validDate(v: string | undefined): string | null {
  if (!v || !DATE.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
    ? v
    : null;
}

/** 0 = Sunday … 6 = Saturday, for a `YYYY-MM-DD` date. */
function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Saturday and Sunday of this weekend. On a Saturday that's today and
 * tomorrow; on a Sunday, just today.
 */
export function weekendOf(today: string): { from: string; to: string } {
  const wd = weekday(today);
  if (wd === 0) return { from: today, to: today };
  const sat = addDays(today, 6 - wd);
  return { from: sat, to: addDays(sat, 1) };
}

function presetRange(kind: Preset, today: string): PlannerRange {
  const { from, to } =
    kind === "weekend"
      ? weekendOf(today)
      : {
          from: today,
          to: addDays(today, kind === "next3" ? 2 : HORIZON_DAYS),
        };
  return { kind, from, to, dates: datesBetween(from, to) };
}

/**
 * Reads `?range=weekend|next3|week|custom&from=&to=`. A custom range is
 * clamped to the forecast (today to six days out) and swapped if backwards;
 * anything unreadable falls back to this weekend.
 */
export function parseRange(
  params: {
    range?: string | string[];
    from?: string | string[];
    to?: string | string[];
  },
  today: string,
): PlannerRange {
  const kind = first(params.range);
  if ((PRESETS as readonly string[]).includes(kind ?? "")) {
    return presetRange(kind as Preset, today);
  }
  if (kind === "custom") {
    let from = validDate(first(params.from));
    let to = validDate(first(params.to));
    if (from || to) {
      from ??= to!;
      to ??= from;
      if (from > to) [from, to] = [to, from];
      const last = addDays(today, HORIZON_DAYS);
      const clamp = (d: string) => (d < today ? today : d > last ? last : d);
      from = clamp(from);
      to = clamp(to);
      return { kind: "custom", from, to, dates: datesBetween(from, to) };
    }
  }
  return presetRange("weekend", today);
}

/** Link to the planner, keeping the URL short. */
export function compareHref(
  range: { kind: RangeKind; from?: string; to?: string },
  show?: string | null,
): string {
  const q = new URLSearchParams();
  if (range.kind !== "weekend") q.set("range", range.kind);
  if (range.kind === "custom") {
    if (range.from) q.set("from", range.from);
    if (range.to) q.set("to", range.to);
  }
  if (show) q.set("show", show);
  const s = q.toString();
  return s ? `/compare?${s}` : "/compare";
}
