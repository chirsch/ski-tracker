// How fresh a mountain's conditions data is, for the badge on the dashboard
// cards and the detail page. The database check (ski.check_health in
// 20261129093500_ski_health_alerts.sql) uses the same rule to email admins.

/** Hours of operating time without a successful check before the badge warns. */
export const STALE_OPERATING_HOURS = 6;
/** Operating hours are 7 AM to 9 PM in the mountain's time zone. */
export const OPEN_HOUR = 7;
export const CLOSE_HOUR = 21;

const STEP_MS = 5 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Longer gaps than this are stale anyway, so only the last 14 days are walked. */
const MAX_SPAN_MS = 14 * 24 * HOUR_MS;

export type HealthIncidentKind =
  "no_recent_run" | "repeated_errors" | "blank_fields";

export interface HealthIncident {
  kind: HealthIncidentKind;
  openedAt: string;
}

/** A row of the ski.mountain_health view. */
export interface MountainHealthRow {
  mountain_id: number;
  last_success_at: string | null;
  open_incidents: { kind: string; opened_at: string }[] | null;
}

export interface Freshness {
  /** When conditions were last fetched successfully (changed or not). */
  lastCheckedAt: string | null;
  /** "unknown" before the first successful check. */
  state: "fresh" | "stale" | "unknown";
  incidents: HealthIncident[];
}

const hourFormats = new Map<string, Intl.DateTimeFormat>();

function localHour(t: number, timeZone: string): number {
  let f = hourFormats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    });
    hourFormats.set(timeZone, f);
  }
  return Number(f.format(t));
}

/**
 * Hours between `from` and `to` that fall between 7 AM and 9 PM local time,
 * so a collector that is off overnight doesn't count against it. Walks in
 * 5-minute steps, so it can be off by a few minutes at the edges.
 */
export function operatingHoursBetween(
  from: Date,
  to: Date,
  timeZone: string,
): number {
  const end = to.getTime();
  const start = Math.max(from.getTime(), end - MAX_SPAN_MS);
  let ms = 0;
  for (let t = start; t < end; t += STEP_MS) {
    const h = localHour(t, timeZone);
    if (h >= OPEN_HOUR && h < CLOSE_HOUR) ms += Math.min(STEP_MS, end - t);
  }
  return ms / HOUR_MS;
}

function isKind(k: string): k is HealthIncidentKind {
  return (
    k === "no_recent_run" || k === "repeated_errors" || k === "blank_fields"
  );
}

/** The badge state for one mountain. `row` is undefined when health couldn't be read. */
export function freshness(
  row: MountainHealthRow | undefined,
  timeZone: string,
  now: Date,
): Freshness {
  const lastCheckedAt = row?.last_success_at ?? null;
  const incidents = (row?.open_incidents ?? [])
    .filter((i) => isKind(i.kind))
    .map((i) => ({
      kind: i.kind as HealthIncidentKind,
      openedAt: i.opened_at,
    }));
  const t = lastCheckedAt ? Date.parse(lastCheckedAt) : NaN;
  if (Number.isNaN(t))
    return { lastCheckedAt: null, state: "unknown", incidents };
  const hours = operatingHoursBetween(new Date(t), now, timeZone);
  return {
    lastCheckedAt,
    // The check's no_recent_run incident means the same thing, and it may
    // have used the server's clock, so either one makes the badge stale.
    state:
      hours > STALE_OPERATING_HOURS ||
      incidents.some((i) => i.kind === "no_recent_run")
        ? "stale"
        : "fresh",
    incidents,
  };
}

/** Short words for an incident the badge already doesn't cover. */
export function incidentLabel(kind: HealthIncidentKind): string | null {
  switch (kind) {
    case "repeated_errors":
      return "Checks failing";
    case "blank_fields":
      return "Report missing lifts or trails";
    case "no_recent_run":
      return null; // shown as the stale badge
  }
}
