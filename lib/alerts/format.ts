// Pure helpers for NWS winter alerts on the dashboard and detail page.
import { compareAlerts, type AlertSeverity } from "@ski/core";
import type { ActiveAlertRow, AlertsByMountain, WeatherAlert } from "./types";

/** Groups the view's rows by mountain, worst first, skipping any that ended by `now`. */
export function groupAlerts(
  rows: readonly ActiveAlertRow[],
  now: Date,
): AlertsByMountain {
  const out = new Map<number, WeatherAlert[]>();
  for (const r of rows) {
    if (r.id == null || r.mountain_id == null || !r.event) continue;
    if (r.ends && Date.parse(r.ends) <= now.getTime()) continue;
    const list = out.get(r.mountain_id) ?? [];
    list.push({
      id: r.id,
      event: r.event,
      severity: r.severity ?? "Unknown",
      headline: r.headline,
      onset: r.onset,
      ends: r.ends,
    });
    out.set(r.mountain_id, list);
  }
  for (const list of out.values())
    list.sort((a, b) =>
      compareAlerts(
        { severity: a.severity as AlertSeverity, ends: a.ends },
        { severity: b.severity as AlertSeverity, ends: b.ends },
      ),
    );
  return out;
}

export type AlertTone = "warning" | "watch" | "advisory";

/** Warnings are red, watches amber, advisories yellow, like NWS's own maps. */
export function alertTone(event: string): AlertTone {
  if (/\bwarning$/i.test(event.trim())) return "warning";
  if (/\bwatch$/i.test(event.trim())) return "watch";
  return "advisory";
}

/** The most serious tone among the alerts (warning > watch > advisory). */
export function worstTone(alerts: readonly WeatherAlert[]): AlertTone | null {
  const tones = alerts.map((a) => alertTone(a.event));
  if (tones.includes("warning")) return "warning";
  if (tones.includes("watch")) return "watch";
  return tones.length ? "advisory" : null;
}

function at(iso: string, now: Date, timezone: string): string {
  const d = new Date(iso);
  const sameDay = (x: Date) =>
    x.toLocaleDateString("en-US", { timeZone: timezone });
  const time = d.toLocaleTimeString("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay(d) === sameDay(now)) return `${time} today`;
  const weekday = d.toLocaleDateString("en-US", {
    timeZone: timezone,
    weekday: "short",
  });
  const within6Days =
    Math.abs(d.getTime() - now.getTime()) < 6 * 24 * 60 * 60 * 1000;
  if (within6Days) return `${weekday} ${time}`;
  const date = d.toLocaleDateString("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
  });
  return `${date} ${time}`;
}

/** "From Sun 10:00 AM until Mon 1:00 AM", "Until 5:00 AM today", or "". Times are local to the mountain. */
export function alertWindow(
  a: WeatherAlert,
  now: Date,
  timezone: string,
): string {
  const starts =
    a.onset && Date.parse(a.onset) > now.getTime()
      ? at(a.onset, now, timezone)
      : null;
  const ends = a.ends ? at(a.ends, now, timezone) : null;
  if (starts && ends) return `From ${starts} until ${ends}`;
  if (starts) return `From ${starts}`;
  if (ends) return `Until ${ends}`;
  return "";
}
