import { addDays } from "@/lib/dashboard/format";
import { niceTicks } from "@/lib/mountain/history";

/** One mountain's recorded snow on one day (from `ski.daily_conditions`). */
export interface SnowDay {
  mountain_id: number;
  day: string;
  base_depth_min_in: number | null;
  base_depth_max_in: number | null;
  max_new_snow_24h_in: number | null;
}

export interface SnowChart {
  mountainId: number;
  /** Base depth runs; a missing day breaks the line. x and y are 0..1, y up. */
  runs: { x: number; y: number }[][];
  /** The user's days here, placed on the base depth line when it is known. */
  skiDays: {
    id: number;
    day: string;
    x: number;
    y: number | null;
    base: number | null;
    newSnow: number | null;
    rating: number | null;
  }[];
  ticks: number[];
}

const DAY_MS = 86_400_000;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The deeper end of the reported base, or the only end reported. */
export function baseOf(s: SnowDay): number | null {
  return s.base_depth_max_in ?? s.base_depth_min_in;
}

/**
 * Base depth over `first`..`last` at one mountain, with the user's days there
 * marked on it. Nothing is interpolated: a day with no report breaks the line.
 */
export function snowChart(
  mountainId: number,
  snow: SnowDay[],
  days: {
    id: number;
    mountain_id: number;
    day: string;
    rating: number | null;
  }[],
  first: string,
  last: string,
): SnowChart {
  const span = Math.max(1, (time(last) - time(first)) / DAY_MS);
  const x = (d: string) => (time(d) - time(first)) / DAY_MS / span;
  const byDay = new Map(
    snow
      .filter(
        (s) => s.mountain_id === mountainId && s.day >= first && s.day <= last,
      )
      .map((s) => [s.day, s]),
  );
  const mine = days.filter((d) => d.mountain_id === mountainId);
  const bases = [...byDay.values()].flatMap((s) => {
    const b = baseOf(s);
    return b == null ? [] : [b];
  });
  const ticks = niceTicks(0, Math.max(10, ...bases), 4, true);
  const top = ticks[ticks.length - 1];

  const runs: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  let prev: string | null = null;
  for (const day of [...byDay.keys()].sort()) {
    const b = baseOf(byDay.get(day)!);
    if (b == null || (prev && addDays(prev, 1) !== day)) {
      if (run.length) runs.push(run);
      run = [];
    }
    if (b != null) run.push({ x: x(day), y: b / top });
    prev = day;
  }
  if (run.length) runs.push(run);

  return {
    mountainId,
    runs,
    skiDays: mine
      .map((d) => {
        const s = byDay.get(d.day);
        const base = s ? baseOf(s) : null;
        return {
          id: d.id,
          day: d.day,
          x: x(d.day),
          y: base == null ? null : base / top,
          base,
          newSnow: s?.max_new_snow_24h_in ?? null,
          rating: d.rating,
        };
      })
      .sort((a, b) => a.day.localeCompare(b.day)),
    ticks,
  };
}
