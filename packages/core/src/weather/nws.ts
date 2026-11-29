/**
 * National Weather Service alerts client (T18). Uses only `fetch`,
 * `AbortController` and `setTimeout`, so it runs in Deno and Node alike.
 *
 * `GET https://api.weather.gov/alerts/active?point=<lat>,<lon>` returns the
 * watches, warnings and advisories in effect for the forecast zone holding that
 * point. It is free and keyless, but NWS asks every client to send a
 * User-Agent naming the app and a contact (a website or an email).
 *
 * Only winter-relevant events are kept (see `WINTER_EVENTS`). Of those, an
 * alert is dropped once it has ended, when NWS has replaced or cancelled it
 * (VTEC action UPG, CAN or EXP: the active feed keeps the old watch for a
 * while after it is upgraded), and when it isn't a real (`Actual`) alert.
 */
import type { Result } from "./openMeteo.ts";

export const NWS_ALERTS_URL = "https://api.weather.gov/alerts/active";

/**
 * Events shown on the site: snow, ice, cold and wind that can shut lifts.
 * "Wind Advisory" (gusts of about 45 mph) is left out on purpose; it is very
 * common and the High Wind products are the ones that close mountains.
 */
export const WINTER_EVENTS: readonly string[] = [
  "Blizzard Warning",
  "Winter Storm Warning",
  "Winter Storm Watch",
  "Winter Weather Advisory",
  "Lake Effect Snow Warning",
  "Lake Effect Snow Watch",
  "Lake Effect Snow Advisory",
  "Snow Squall Warning",
  "Ice Storm Warning",
  "Freezing Rain Advisory",
  "Wind Chill Warning",
  "Wind Chill Watch",
  "Wind Chill Advisory",
  // NWS renamed the wind chill products in October 2024.
  "Extreme Cold Warning",
  "Extreme Cold Watch",
  "Cold Weather Advisory",
  "High Wind Warning",
  "High Wind Watch",
];

const WINTER = new Set(WINTER_EVENTS.map((e) => e.toLowerCase()));

export function isWinterEvent(event: string): boolean {
  return WINTER.has(event.trim().toLowerCase());
}

export type AlertSeverity =
  "Extreme" | "Severe" | "Moderate" | "Minor" | "Unknown";

const SEVERITY_RANK: Record<AlertSeverity, number> = {
  Extreme: 4,
  Severe: 3,
  Moderate: 2,
  Minor: 1,
  Unknown: 0,
};

/** Higher is worse; anything unrecognised ranks as Unknown. */
export function severityRank(severity: string | null | undefined): number {
  return SEVERITY_RANK[(severity ?? "Unknown") as AlertSeverity] ?? 0;
}

/** Fits `ski.weather_alerts` (the caller adds `mountain_id` and `fetched_at`). */
export interface WeatherAlertRow {
  /** The CAP identifier, e.g. `urn:oid:2.49.0.1.840.0.e068….003.1`. */
  nws_id: string;
  /** e.g. `Winter Storm Warning`. */
  event: string;
  severity: AlertSeverity;
  headline: string | null;
  /** UTC ISO; when the hazard starts (falls back to `effective`). */
  onset: string | null;
  /** UTC ISO; when the hazard ends (falls back to the message's `expires`). */
  ends: string | null;
}

/** VTEC actions that mean "this alert is over or has been replaced". */
const DEAD_VTEC = new Set(["UPG", "CAN", "EXP"]);

function vtecActions(params: unknown): string[] {
  const vtec = (params as { VTEC?: unknown } | null)?.VTEC;
  if (!Array.isArray(vtec)) return [];
  // /O.CON.KGJT.WW.Y.0021.000000T0000Z-261129T1200Z/ → "CON"
  return vtec
    .map((v) =>
      typeof v === "string"
        ? /^\/[OTEX]\.([A-Z]{3})\./.exec(v)?.[1]
        : undefined,
    )
    .filter((a): a is string => !!a);
}

function iso(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

const SEVERITIES = new Set(Object.keys(SEVERITY_RANK));

/**
 * The active winter alerts in an `/alerts/active` GeoJSON response, worst
 * first. Throws if the body isn't a FeatureCollection.
 */
export function parseNwsAlerts(
  body: unknown,
  opts: { now?: Date } = {},
): WeatherAlertRow[] {
  const now = (opts.now ?? new Date()).getTime();
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features))
    throw new Error("not an alerts FeatureCollection");

  const out = new Map<string, WeatherAlertRow>();
  for (const f of features) {
    const p = (f as { properties?: Record<string, unknown> } | null)
      ?.properties;
    if (!p) continue;
    const id = str(p.id);
    const event = str(p.event);
    if (!id || !event || !isWinterEvent(event)) continue;
    if (p.status !== "Actual" || p.messageType === "Cancel") continue;
    if (vtecActions(p.parameters).some((a) => DEAD_VTEC.has(a))) continue;

    const ends = iso(p.ends) ?? iso(p.expires);
    if (ends && Date.parse(ends) <= now) continue;

    const severity =
      typeof p.severity === "string" && SEVERITIES.has(p.severity)
        ? (p.severity as AlertSeverity)
        : "Unknown";
    out.set(id, {
      nws_id: id,
      event,
      severity,
      headline: str(p.headline),
      onset: iso(p.onset) ?? iso(p.effective),
      ends,
    });
  }
  return [...out.values()].sort(compareAlerts);
}

/** Worst severity first, then the one ending soonest. */
export function compareAlerts(
  a: Pick<WeatherAlertRow, "severity" | "ends">,
  b: Pick<WeatherAlertRow, "severity" | "ends">,
): number {
  const s = severityRank(b.severity) - severityRank(a.severity);
  if (s) return s;
  return (
    (a.ends ? Date.parse(a.ends) : Infinity) -
    (b.ends ? Date.parse(b.ends) : Infinity)
  );
}

export type NwsErrorKind = "network" | "timeout" | "http" | "parse";

export interface NwsError {
  kind: NwsErrorKind;
  message: string;
  status?: number;
}

export interface NwsClientOptions {
  fetch?: typeof fetch;
  /** Required by NWS: the app and a contact, e.g. `SkiTracker/0.1 (https://example.com)`. */
  userAgent: string;
  /** Default 10 s. */
  timeoutMs?: number;
  now?: () => Date;
}

/** NWS rejects points with more than four decimal places. */
export function alertsUrl(lat: number, lon: number): string {
  const r = (n: number) => String(Math.round(n * 1e4) / 1e4);
  return `${NWS_ALERTS_URL}?point=${r(lat)},${r(lon)}`;
}

/** Active winter alerts at a point. Never throws. */
export async function getActiveAlerts(
  point: { lat: number; lon: number },
  opts: NwsClientOptions,
): Promise<Result<WeatherAlertRow[], NwsError>> {
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const url = alertsUrl(point.lat, point.lon);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await doFetch(url, {
      headers: { "user-agent": opts.userAgent, accept: "application/geo+json" },
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (ctrl.signal.aborted)
      return {
        ok: false,
        error: {
          kind: "timeout",
          message: `no answer from ${url} in ${timeoutMs} ms`,
        },
      };
    return {
      ok: false,
      error: {
        kind: "network",
        message: e instanceof Error ? e.message : String(e),
      },
    };
  }
  try {
    const text = await res.text();
    if (!res.ok) {
      const detail = /"detail"\s*:\s*"([^"]{1,200})"/.exec(text)?.[1];
      return {
        ok: false,
        error: {
          kind: "http",
          status: res.status,
          message: `HTTP ${res.status} from ${url}${detail ? `: ${detail}` : ""}`,
        },
      };
    }
    try {
      return {
        ok: true,
        data: parseNwsAlerts(JSON.parse(text), { now: opts.now?.() }),
      };
    } catch (e) {
      return {
        ok: false,
        error: {
          kind: "parse",
          message: e instanceof Error ? e.message : String(e),
        },
      };
    }
  } catch (e) {
    if (ctrl.signal.aborted)
      return {
        ok: false,
        error: {
          kind: "timeout",
          message: `no answer from ${url} in ${timeoutMs} ms`,
        },
      };
    return {
      ok: false,
      error: {
        kind: "network",
        message: e instanceof Error ? e.message : String(e),
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
