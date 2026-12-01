import { mutedClass } from "@/components/admin/ui";
import { shortDate } from "@/lib/dashboard/format";
import type { RatingsSeries } from "@/lib/ski-days/ratings";
import type { MountainRef } from "@/lib/ski-days/season";

const LEVELS = [5, 4, 3, 2, 1];

/**
 * Each rated day as a dot: date across, stars up, with a dashed line at the
 * season average. Positioned with percentages so it fits any width; a dot
 * links to its day in the list below.
 */
export function RatingsChart({
  series,
  mountains,
}: {
  series: RatingsSeries;
  mountains: MountainRef[];
}) {
  if (!series.points.length) return null;
  const names = new Map(mountains.map((m) => [m.id, m.name]));
  const y = (r: number) => `${((5 - r) / 4) * 100}%`;
  return (
    <figure className="space-y-2" aria-labelledby="ratings-chart-title">
      <figcaption id="ratings-chart-title" className="text-lg font-semibold">
        Ratings over time
      </figcaption>
      <div className="flex max-w-2xl gap-2 text-xs">
        <div
          aria-hidden
          className={`relative h-36 w-6 shrink-0 tabular-nums ${mutedClass}`}
        >
          {LEVELS.map((r) => (
            <span
              key={r}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: y(r) }}
            >
              {r}★
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative mx-1.5 h-36">
            {LEVELS.map((r) => (
              <div
                key={r}
                aria-hidden
                className="absolute inset-x-[-6px] h-px"
                style={{ top: y(r), background: "var(--chart-grid)" }}
              />
            ))}
            {series.average != null && (
              <div
                aria-hidden
                className="absolute inset-x-[-6px] border-t border-dashed"
                style={{
                  top: y(series.average),
                  borderColor: "var(--chart-past)",
                }}
              />
            )}
            {series.points.map((p) => {
              const label = `${shortDate(p.day)}, ${names.get(p.mountainId) ?? "Unknown"}: ${p.rating} of 5 stars`;
              return (
                <a
                  key={p.id}
                  href={`#day-${p.day}`}
                  title={label}
                  aria-label={label}
                  className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full hover:[&>span]:scale-125"
                  style={{ left: `${p.x * 100}%`, top: y(p.rating) }}
                >
                  <span
                    className="block size-2.5 rounded-full transition-transform"
                    style={{
                      background: "var(--chart-1)",
                      boxShadow: "0 0 0 2px var(--background)",
                    }}
                  />
                </a>
              );
            })}
          </div>
          <div aria-hidden className={`relative mx-1.5 mt-2 h-4 ${mutedClass}`}>
            {series.ticks.map((t) => (
              <span
                key={t.label + t.x}
                className="absolute whitespace-nowrap"
                style={{ left: `${t.x * 100}%` }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${mutedClass}`}
      >
        {series.average != null && (
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block w-4 border-t border-dashed"
              style={{ borderColor: "var(--chart-past)" }}
            />
            Season average {series.average.toFixed(1)}
          </span>
        )}
        {series.unrated > 0 && (
          <span>
            {series.unrated} unrated {series.unrated === 1 ? "day" : "days"} not
            shown
          </span>
        )}
      </p>
    </figure>
  );
}
