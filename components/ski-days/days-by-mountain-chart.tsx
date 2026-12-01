import Link from "next/link";
import type { MountainTotal } from "@/lib/ski-days/season";

/**
 * Horizontal bars of days per mountain, most days first. Plain HTML so it
 * reflows to any width; each bar carries its count as a direct label, and the
 * "By mountain" table below has the same numbers.
 */
export function DaysByMountainChart({ totals }: { totals: MountainTotal[] }) {
  if (!totals.length) return null;
  const max = Math.max(...totals.map((t) => t.days));
  return (
    <figure className="space-y-2" aria-labelledby="days-by-mountain-title">
      <figcaption id="days-by-mountain-title" className="text-lg font-semibold">
        Days per mountain
      </figcaption>
      <ul className="max-w-2xl space-y-0.5">
        {totals.map((t) => {
          const label = `${t.mountain.name}: ${t.days} ${t.days === 1 ? "day" : "days"}`;
          return (
            <li
              key={t.mountain.id}
              className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]"
            >
              <Link
                href={`/m/${t.mountain.slug}`}
                className="truncate hover:underline"
                title={t.mountain.name}
              >
                {t.mountain.name}
              </Link>
              <div className="flex items-center gap-2" title={label}>
                <div
                  role="img"
                  aria-label={label}
                  className="h-5 rounded-r"
                  style={{
                    width: `calc((100% - 2.5rem) * ${t.days / max})`,
                    minWidth: "4px",
                    background: "var(--chart-1)",
                  }}
                />
                <span className="tabular-nums" aria-hidden>
                  {t.days}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
