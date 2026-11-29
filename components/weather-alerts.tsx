import {
  alertTone,
  alertWindow,
  worstTone,
  type AlertTone,
} from "@/lib/alerts/format";
import type { WeatherAlert } from "@/lib/alerts/types";

const BANNER: Record<AlertTone, string> = {
  warning:
    "border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100",
  watch:
    "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100",
  advisory:
    "border-yellow-300 bg-yellow-50 text-yellow-950 dark:border-yellow-800 dark:bg-yellow-950/30 dark:text-yellow-100",
};

const BADGE: Record<AlertTone, string> = {
  warning: "bg-red-100 text-red-900 dark:bg-red-900/50 dark:text-red-100",
  watch: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  advisory:
    "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/40 dark:text-yellow-100",
};

/**
 * NWS winter alerts in effect at the mountain, for the top of the detail page.
 * Renders nothing when there are none.
 */
export function WeatherAlertBanner({
  alerts,
  now,
  timezone,
}: {
  alerts: readonly WeatherAlert[];
  now: Date;
  timezone: string;
}) {
  const tone = worstTone(alerts);
  if (!tone) return null;
  return (
    <section
      aria-label="Weather alerts"
      className={`space-y-2 rounded-lg border p-3 text-sm ${BANNER[tone]}`}
    >
      <ul className="space-y-1.5">
        {alerts.map((a) => {
          const when = alertWindow(a, now, timezone);
          return (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
              <span aria-hidden="true">⚠️</span>
              <span className="font-semibold">{a.event}</span>
              {when && <span className="opacity-80">{when}</span>}
              {a.headline && <span className="sr-only">. {a.headline}</span>}
            </li>
          );
        })}
      </ul>
      <p className="text-xs opacity-70">From the National Weather Service.</p>
    </section>
  );
}

/** A small badge for a dashboard card: the worst alert's name, plus a count of the rest. */
export function WeatherAlertBadge({
  alerts,
}: {
  alerts: readonly WeatherAlert[];
}) {
  const tone = worstTone(alerts);
  if (!tone) return null;
  const first = alerts.find((a) => alertTone(a.event) === tone) ?? alerts[0]!;
  const names = alerts.map((a) => a.event).join(", ");
  return (
    <span
      title={names}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium ${BADGE[tone]}`}
    >
      <span aria-hidden="true">⚠️</span>
      <span className="sr-only">Weather alert: </span>
      {first.event}
      {alerts.length > 1 && (
        <span className="opacity-80">+{alerts.length - 1}</span>
      )}
    </span>
  );
}
