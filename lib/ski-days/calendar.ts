import { addDays } from "@/lib/dashboard/format";

export interface CalendarCell {
  day: string;
  /** Mountain ids skied that day, in log order. */
  mountainIds: number[];
  /** Best rating given that day, or null if none. */
  rating: number | null;
  /** Outside the calendar's range (padding before the start or after the end). */
  outside: boolean;
  future: boolean;
}

export interface SeasonCalendar {
  /** Columns of seven cells, Sunday first. */
  weeks: CalendarCell[][];
  /** Month names placed on the first week whose Sunday falls in that month. */
  months: { week: number; label: string }[];
  first: string;
  last: string;
}

const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const monthFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

/**
 * A GitHub-style calendar for one season. It spans the usual ski months
 * (Nov 1 to Apr 30), stretched to cover any day logged outside them. Days
 * after `today` are marked so the view can fade them.
 */
export function seasonCalendar(
  season: number,
  days: { mountain_id: number; day: string; rating: number | null }[],
  today: string,
): SeasonCalendar {
  const logged = days.map((d) => d.day).sort();
  let first = `${season}-11-01`;
  let last = `${season + 1}-04-30`;
  if (logged.length) {
    if (logged[0] < first) first = logged[0];
    if (logged[logged.length - 1] > last) last = logged[logged.length - 1];
  }

  const byDay = new Map<string, { ids: number[]; rating: number | null }>();
  for (const d of days) {
    const e = byDay.get(d.day) ?? { ids: [], rating: null };
    e.ids.push(d.mountain_id);
    if (d.rating != null && (e.rating == null || d.rating > e.rating))
      e.rating = d.rating;
    byDay.set(d.day, e);
  }

  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const weeks: CalendarCell[][] = [];
  const months: { week: number; label: string; key: string }[] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) {
    const week: CalendarCell[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(d, i);
      const e = byDay.get(day);
      week.push({
        day,
        mountainIds: e?.ids ?? [],
        rating: e?.rating ?? null,
        outside: day < first || day > last,
        future: day > today,
      });
    }
    const labelDay = d < first ? first : d;
    const month = labelDay.slice(0, 7);
    if (months.at(-1)?.key !== month)
      months.push({
        week: weeks.length,
        label: monthFmt.format(new Date(`${labelDay}T00:00:00Z`)),
        key: month,
      });
    weeks.push(week);
  }
  return {
    weeks,
    months: months.map(({ week, label }) => ({ week, label })),
    first,
    last,
  };
}
