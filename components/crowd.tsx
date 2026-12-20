import type { CrowdDay, CrowdEstimate, CrowdLabel } from "@ski/core";
import { dayLabel } from "@/lib/dashboard/format";

const muted = "text-black/60 dark:text-white/60";

const TONE: Record<CrowdLabel, string> = {
  Quiet:
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100",
  Moderate: "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-100",
  Busy: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  Packed: "bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-200",
};

/** Text colour only, for inline mentions such as the list row. */
export const CROWD_TEXT: Record<CrowdLabel, string> = {
  Quiet: "text-emerald-700 dark:text-emerald-400",
  Moderate: "text-sky-700 dark:text-sky-300",
  Busy: "text-amber-700 dark:text-amber-400",
  Packed: "text-rose-700 dark:text-rose-400",
};

/** One-line summary, also the badge's tooltip. */
export function crowdSummary(c: CrowdEstimate): string {
  const how = c.basis === "live" ? "live lift waits" : "estimate";
  return `Crowds: ${c.label.toLowerCase()} (${how}). ${c.reasons.join("; ")}.`;
}

/** The band as a pill. A dot marks live waits; estimates are dashed. */
export function CrowdBadge({ c }: { c: CrowdEstimate }) {
  const live = c.basis === "live";
  return (
    <span
      title={crowdSummary(c)}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${TONE[c.label]} ${
        live
          ? ""
          : "outline-1 outline-offset-1 outline-black/30 outline-dashed dark:outline-white/40"
      }`}
    >
      <span className="sr-only">{crowdSummary(c)}</span>
      {live && (
        <span aria-hidden className="size-1.5 rounded-full bg-current" />
      )}
      <span aria-hidden>{c.label}</span>
    </span>
  );
}

/** Detail page: likely crowds for each day of the coming week. */
export function CrowdWeek({
  days,
  today,
}: {
  days: readonly CrowdDay[];
  today: string;
}) {
  const known = days.filter((d) => d.crowd);
  return (
    <section aria-labelledby="crowds" className="space-y-2">
      <h2 id="crowds" className="text-xl font-semibold">
        Crowds
      </h2>
      {known.length === 0 ? (
        <p className={`text-sm ${muted}`}>No terrain open, so no estimate.</p>
      ) : (
        <>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {known.map((d) => (
              <li
                key={d.date}
                className="space-y-1.5 rounded-lg border border-black/10 p-2 dark:border-white/10"
              >
                <div className={`text-xs ${muted}`}>
                  {dayLabel(d.date, today)}
                </div>
                <CrowdBadge c={d.crowd!} />
                <ul className="space-y-0.5 text-xs">
                  {d.crowd!.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className={`text-xs ${muted}`}>
            A guess from the day of the week, holidays and school vacations, new
            snow, cold and rain (dashed outline). Where the resort publishes
            lift-line waits, today uses them instead (solid, with a dot).
          </p>
        </>
      )}
    </section>
  );
}
