// Formatting helpers for the dashboard. Pure functions, so they're easy to test.

export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/** True when a report is older than 24 hours, or there is no report time at all. */
export function isStale(reportUpdatedAt: string | null, now: Date): boolean {
  if (!reportUpdatedAt) return true;
  const t = Date.parse(reportUpdatedAt);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t > STALE_AFTER_MS;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 24 * 60 * 60 * 1000],
  ["hour", 60 * 60 * 1000],
  ["minute", 60 * 1000],
];

const rtf = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

/** "5 minutes ago", "yesterday", "in 2 hours". Under a minute reads "just now". */
export function relativeTime(iso: string, now: Date): string {
  const diff = Date.parse(iso) - now.getTime();
  if (Number.isNaN(diff)) return "at an unknown time";
  if (Math.abs(diff) < 60 * 1000) return "just now";
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms || unit === "minute") {
      // Whole units toward zero, so 1h50m reads "1 hour ago", not "2 hours ago".
      return rtf.format(Math.trunc(diff / ms), unit);
    }
  }
  return "just now";
}

/** "2 / 14", "2 / ?" or "–" when nothing is known. */
export function formatCount(open: number | null, total: number | null): string {
  if (open == null && total == null) return "–";
  return `${open ?? "?"} / ${total ?? "?"}`;
}

function inches(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** "6–12 in", "8 in" (min equals max, or only one end known) or "–". */
export function formatDepthRange(
  min: number | null,
  max: number | null,
): string {
  if (min == null && max == null) return "–";
  if (min == null || max == null || min === max) {
    return `${inches((min ?? max)!)} in`;
  }
  return `${inches(min)}–${inches(max)} in`;
}

/** "3 in", "0 in" or "–". */
export function formatInches(n: number | null): string {
  return n == null ? "–" : `${inches(n)} in`;
}

/** "45°F" or "–". */
export function formatTemp(f: number | null): string {
  return f == null ? "–" : `${Math.round(f)}°F`;
}

/** "$72" or "$72.50". */
export function formatPrice(usd: number): string {
  return Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`;
}

/** `YYYY-MM-DD` for the calendar day `now` falls on in `timeZone`. */
export function localDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Adds whole days to a `YYYY-MM-DD` date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Today", "Tomorrow", else a short weekday such as "Tue", relative to `today`. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "Sat, Dec 6" for a `YYYY-MM-DD` date. */
export function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}
