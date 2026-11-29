/**
 * Open-Meteo client (T4). Uses only `fetch`, `AbortController` and `setTimeout`,
 * so it runs unchanged in Deno (Edge Functions) and Node / Next.js.
 *
 * One request fetches base and summit together: Open-Meteo accepts comma-separated
 * `latitude`, `longitude` and `elevation` lists and returns an array, one entry per location.
 * Units are requested from the API directly (°F, mph, inch), so no conversion is done here
 * apart from the elevation (ft → m) we send.
 */

export const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

export type Elevation = "base" | "summit";

/** Fits `ski.weather_observations` (the caller adds `mountain_id`). */
export interface WeatherObservationRow {
  /** UTC ISO timestamp of the observation, e.g. `2026-11-29T02:15:00.000Z`. */
  observed_at: string;
  elevation: Elevation;
  temp_f: number | null;
  feels_like_f: number | null;
  wind_mph: number | null;
  gust_mph: number | null;
  /** Direction the wind comes from, in degrees (0-360). */
  wind_dir: number | null;
  precip_in: number | null;
  snowfall_in: number | null;
  weather_code: number | null;
}

/** Fits `ski.forecasts` (the caller adds `mountain_id`). */
export interface ForecastRow {
  /** UTC ISO timestamp of when this forecast was fetched. */
  fetched_at: string;
  elevation: Elevation;
  /** Local calendar date at the mountain, `YYYY-MM-DD`. */
  forecast_date: string;
  hi_f: number | null;
  lo_f: number | null;
  snowfall_in: number | null;
  /** Max precipitation probability for the day, 0-100. */
  precip_prob: number | null;
  wind_max_mph: number | null;
  weather_code: number | null;
}

export interface CurrentAndForecast {
  fetchedAt: string;
  observations: WeatherObservationRow[];
  forecasts: ForecastRow[];
}

export interface GetCurrentAndForecastParams {
  lat: number;
  lon: number;
  /** Base and summit elevations in feet. */
  elevationFt: { base: number; summit: number };
  /** IANA zone, e.g. `America/New_York`. Sets the local day boundaries for the daily forecast. */
  timezone: string;
  /** Days of daily forecast. Default 7. */
  forecastDays?: number;
}

export interface ClientOptions {
  fetch?: typeof fetch;
  /** Attempts in total, including the first. Default 3. */
  maxAttempts?: number;
  /** Delay before the first retry, doubled each time (plus jitter). Default 500 ms. */
  baseDelayMs?: number;
  /** Per-attempt timeout. Default 10 s. */
  timeoutMs?: number;
  userAgent?: string;
  /** Injected for tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Injected for tests. */
  now?: () => Date;
  /** Injected for tests; returns a value in [0, 1). */
  random?: () => number;
}

export type OpenMeteoErrorKind =
  "network" | "timeout" | "http" | "api" | "parse";

export interface OpenMeteoError {
  kind: OpenMeteoErrorKind;
  message: string;
  /** HTTP status, when there was a response. */
  status?: number;
  attempts: number;
}

export type Result<T, E> = { ok: true; data: T } | { ok: false; error: E };

const CURRENT_VARS = [
  "temperature_2m",
  "apparent_temperature",
  "wind_speed_10m",
  "wind_gusts_10m",
  "wind_direction_10m",
  "precipitation",
  "snowfall",
  "weather_code",
] as const;

const DAILY_VARS = [
  "temperature_2m_max",
  "temperature_2m_min",
  "snowfall_sum",
  "precipitation_probability_max",
  "wind_speed_10m_max",
  "weather_code",
] as const;

const ELEVATIONS: readonly Elevation[] = ["base", "summit"];

export const FT_TO_M = 0.3048;

export function feetToMeters(ft: number): number {
  return Math.round(ft * FT_TO_M * 10) / 10;
}

export function buildOpenMeteoUrl(p: GetCurrentAndForecastParams): string {
  const { base, summit } = p.elevationFt;
  const qs = new URLSearchParams({
    latitude: `${p.lat},${p.lat}`,
    longitude: `${p.lon},${p.lon}`,
    elevation: `${feetToMeters(base)},${feetToMeters(summit)}`,
    timezone: p.timezone,
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    precipitation_unit: "inch",
    current: CURRENT_VARS.join(","),
    daily: DAILY_VARS.join(","),
    forecast_days: String(p.forecastDays ?? 7),
  });
  return `${OPEN_METEO_URL}?${qs.toString()}`;
}

/**
 * Current conditions plus a daily forecast at base and summit elevation, in °F, mph and inches.
 * Never throws: failures come back as `{ ok: false, error }`.
 */
export async function getCurrentAndForecast(
  params: GetCurrentAndForecastParams,
  opts: ClientOptions = {},
): Promise<Result<CurrentAndForecast, OpenMeteoError>> {
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
  const baseDelayMs = opts.baseDelayMs ?? 500;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => new Date());
  const random = opts.random ?? Math.random;
  const url = buildOpenMeteoUrl(params);

  let last: OpenMeteoError = {
    kind: "network",
    message: "not attempted",
    attempts: 0,
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const outcome = await attemptOnce(doFetch, url, timeoutMs, opts.userAgent);
    if (outcome.ok) {
      try {
        return { ok: true, data: normalize(outcome.body, now().toISOString()) };
      } catch (e) {
        return {
          ok: false,
          error: { kind: "parse", message: errMsg(e), attempts: attempt },
        };
      }
    }
    last = { ...outcome.error, attempts: attempt };
    if (!outcome.retryable || attempt === maxAttempts) break;
    const backoff = baseDelayMs * 2 ** (attempt - 1);
    await sleep(Math.round(backoff + backoff * 0.25 * random()));
  }
  return { ok: false, error: last };
}

type Attempt =
  | { ok: true; body: unknown }
  | { ok: false; retryable: boolean; error: Omit<OpenMeteoError, "attempts"> };

async function attemptOnce(
  doFetch: typeof fetch,
  url: string,
  timeoutMs: number,
  userAgent: string | undefined,
): Promise<Attempt> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (userAgent) headers["user-agent"] = userAgent;
    let res: Response;
    try {
      res = await doFetch(url, { headers, signal: ctrl.signal });
    } catch (e) {
      const aborted = ctrl.signal.aborted;
      return {
        ok: false,
        retryable: true,
        error: aborted
          ? { kind: "timeout", message: `timed out after ${timeoutMs} ms` }
          : { kind: "network", message: errMsg(e) },
      };
    }

    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }

    if (!res.ok) {
      // Open-Meteo errors look like {"error": true, "reason": "..."}.
      const reason =
        isObj(body) && typeof body.reason === "string"
          ? body.reason
          : text.slice(0, 200);
      return {
        ok: false,
        retryable: res.status === 429 || res.status >= 500,
        error: {
          kind: "http",
          status: res.status,
          message: reason || `HTTP ${res.status}`,
        },
      };
    }
    if (body === undefined) {
      return {
        ok: false,
        retryable: false,
        error: {
          kind: "parse",
          status: res.status,
          message: "response is not JSON",
        },
      };
    }
    if (isObj(body) && body.error === true) {
      const reason =
        typeof body.reason === "string" ? body.reason : "unknown API error";
      return {
        ok: false,
        retryable: false,
        error: { kind: "api", status: res.status, message: reason },
      };
    }
    return { ok: true, body };
  } finally {
    clearTimeout(timer);
  }
}

interface LocationResponse {
  utc_offset_seconds: number;
  current: Record<string, unknown> & { time: string };
  daily: Record<string, unknown[]> & { time: string[] };
}

/** Turns a raw (two-location) Open-Meteo response into table rows. Exported for tests. */
export function normalize(
  body: unknown,
  fetchedAt: string,
): CurrentAndForecast {
  if (!Array.isArray(body) || body.length !== ELEVATIONS.length) {
    throw new Error(`expected an array of ${ELEVATIONS.length} locations`);
  }
  const observations: WeatherObservationRow[] = [];
  const forecasts: ForecastRow[] = [];

  body.forEach((raw, i) => {
    const elevation = ELEVATIONS[i]!;
    const loc = asLocation(raw, elevation);
    const c = loc.current;
    observations.push({
      observed_at: localToUtcIso(c.time, loc.utc_offset_seconds),
      elevation,
      temp_f: num(c.temperature_2m),
      feels_like_f: num(c.apparent_temperature),
      wind_mph: num(c.wind_speed_10m),
      gust_mph: num(c.wind_gusts_10m),
      wind_dir: num(c.wind_direction_10m),
      precip_in: num(c.precipitation),
      snowfall_in: num(c.snowfall),
      weather_code: num(c.weather_code),
    });

    const d = loc.daily;
    d.time.forEach((date, j) => {
      forecasts.push({
        fetched_at: fetchedAt,
        elevation,
        forecast_date: date,
        hi_f: num(d.temperature_2m_max?.[j]),
        lo_f: num(d.temperature_2m_min?.[j]),
        snowfall_in: num(d.snowfall_sum?.[j]),
        precip_prob: num(d.precipitation_probability_max?.[j]),
        wind_max_mph: num(d.wind_speed_10m_max?.[j]),
        weather_code: num(d.weather_code?.[j]),
      });
    });
  });

  return { fetchedAt, observations, forecasts };
}

function asLocation(raw: unknown, which: Elevation): LocationResponse {
  if (!isObj(raw)) throw new Error(`${which}: location is not an object`);
  const { utc_offset_seconds, current, daily } = raw;
  if (typeof utc_offset_seconds !== "number")
    throw new Error(`${which}: missing utc_offset_seconds`);
  if (!isObj(current) || typeof current.time !== "string")
    throw new Error(`${which}: missing current`);
  if (!isObj(daily) || !Array.isArray(daily.time))
    throw new Error(`${which}: missing daily`);
  return raw as unknown as LocationResponse;
}

/** `2026-11-28T21:15` at offset -18000 s → `2026-11-29T02:15:00.000Z`. */
export function localToUtcIso(local: string, utcOffsetSeconds: number): string {
  const ms = Date.parse(`${local.length === 16 ? `${local}:00` : local}Z`);
  if (Number.isNaN(ms)) throw new Error(`bad time: ${local}`);
  return new Date(ms - utcOffsetSeconds * 1000).toISOString();
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
