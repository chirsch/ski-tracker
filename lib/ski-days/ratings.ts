export interface RatingPoint {
  id: number;
  day: string;
  mountainId: number;
  rating: number;
  /** 0 at `first`, 1 at `last`. */
  x: number;
}

export interface RatingsSeries {
  points: RatingPoint[];
  unrated: number;
  average: number | null;
  /** Month starts inside the range, as fractions along the x axis. */
  ticks: { x: number; label: string }[];
}

const DAY_MS = 86_400_000;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
const monthFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

/** Rated days placed along `first`..`last`, oldest first. */
export function ratingsSeries(
  days: {
    id: number;
    mountain_id: number;
    day: string;
    rating: number | null;
  }[],
  first: string,
  last: string,
): RatingsSeries {
  const span = Math.max(1, (time(last) - time(first)) / DAY_MS);
  const pos = (d: string) => (time(d) - time(first)) / DAY_MS / span;
  const rated = days.filter((d) => d.rating != null);
  const points = rated
    .map((d) => ({
      id: d.id,
      day: d.day,
      mountainId: d.mountain_id,
      rating: d.rating!,
      x: pos(d.day),
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
  const ticks: { x: number; label: string }[] = [];
  const t = new Date(`${first.slice(0, 7)}-01T00:00:00Z`);
  if (first.slice(8) !== "01") t.setUTCMonth(t.getUTCMonth() + 1);
  for (
    ;
    t.toISOString().slice(0, 10) <= last;
    t.setUTCMonth(t.getUTCMonth() + 1)
  )
    ticks.push({
      x: pos(t.toISOString().slice(0, 10)),
      label: monthFmt.format(t),
    });
  return {
    points,
    unrated: days.length - rated.length,
    average: rated.length
      ? rated.reduce((a, d) => a + d.rating!, 0) / rated.length
      : null,
    ticks,
  };
}
