import { relativeTime } from "@/lib/dashboard/format";
import { incidentLabel, type Freshness } from "@/lib/dashboard/freshness";

const chip = "rounded px-1.5 py-0.5 text-xs font-medium";
const warn = `${chip} bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200`;
const bad = `${chip} bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200`;

/**
 * "Data checked 2 hours ago", or a warning once no check has worked for 6
 * operating hours, plus any open scraper problems. Renders nothing before the
 * first successful check unless there is a problem to show.
 */
export function FreshnessBadge({ f, now }: { f: Freshness; now: Date }) {
  const labels = f.incidents
    .map((i) => incidentLabel(i.kind))
    .filter((l): l is string => l !== null);
  if (f.state === "unknown" && labels.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-black/60 dark:text-white/60">
      {f.lastCheckedAt && (
        <span>
          Data checked{" "}
          <time dateTime={f.lastCheckedAt}>
            {relativeTime(f.lastCheckedAt, now)}
          </time>
        </span>
      )}
      {f.state === "stale" && (
        <span
          className={warn}
          title="No successful check for 6 hours during the day"
        >
          Data may be out of date
        </span>
      )}
      {labels.map((l) => (
        <span key={l} className={bad}>
          {l}
        </span>
      ))}
    </p>
  );
}
