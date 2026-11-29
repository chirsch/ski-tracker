import { describe, expect, it, vi } from "vitest";
import fixture from "../../fixtures/open-meteo/whiteface-base-summit.json";
import {
  buildOpenMeteoUrl,
  feetToMeters,
  getCurrentAndForecast,
  localToUtcIso,
  type GetCurrentAndForecastParams,
} from "./openMeteo";
import { describeWeatherCode, WMO_CODES } from "./wmo";

// Whiteface, recorded 2026-11-28 21:15 America/New_York.
const params: GetCurrentAndForecastParams = {
  lat: 44.3659,
  lon: -73.9026,
  elevationFt: { base: 1220, summit: 4386 },
  timezone: "America/New_York",
};
const FETCHED_AT = new Date("2026-11-29T02:20:00.000Z");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function client(fetchImpl: typeof fetch, extra = {}) {
  return getCurrentAndForecast(params, {
    fetch: fetchImpl,
    sleep: async () => {},
    now: () => FETCHED_AT,
    random: () => 0,
    ...extra,
  });
}

describe("buildOpenMeteoUrl", () => {
  it("asks for base and summit in one request, in imperial units", () => {
    const u = new URL(buildOpenMeteoUrl(params));
    expect(u.searchParams.get("latitude")).toBe("44.3659,44.3659");
    expect(u.searchParams.get("longitude")).toBe("-73.9026,-73.9026");
    expect(u.searchParams.get("elevation")).toBe("371.9,1336.9");
    expect(u.searchParams.get("temperature_unit")).toBe("fahrenheit");
    expect(u.searchParams.get("wind_speed_unit")).toBe("mph");
    expect(u.searchParams.get("precipitation_unit")).toBe("inch");
    expect(u.searchParams.get("timezone")).toBe("America/New_York");
    expect(u.searchParams.get("forecast_days")).toBe("7");
  });

  it("converts feet to meters", () => {
    expect(feetToMeters(1000)).toBe(304.8);
    expect(feetToMeters(0)).toBe(0);
  });
});

describe("getCurrentAndForecast (recorded fixture)", () => {
  it("maps current conditions to weather_observations rows", async () => {
    const res = await client(vi.fn(async () => jsonResponse(fixture)));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.observations).toEqual([
      {
        observed_at: "2026-11-29T02:15:00.000Z",
        elevation: "base",
        temp_f: 37.1,
        feels_like_f: 30.1,
        wind_mph: 7.7,
        gust_mph: 28,
        wind_dir: 249,
        precip_in: 0.008,
        snowfall_in: 0,
        weather_code: 53,
      },
      {
        observed_at: "2026-11-29T02:15:00.000Z",
        elevation: "summit",
        temp_f: 24.9,
        feels_like_f: 12.9,
        wind_mph: 16.8,
        gust_mph: 32.9,
        wind_dir: 271,
        precip_in: 0.008,
        snowfall_in: 0.055,
        weather_code: 73,
      },
    ]);
  });

  it("maps the 7-day daily forecast to forecasts rows for both elevations", async () => {
    const res = await client(vi.fn(async () => jsonResponse(fixture)));
    if (!res.ok) throw new Error(res.error.message);
    const { forecasts } = res.data;
    expect(forecasts).toHaveLength(14);
    expect(forecasts.filter((f) => f.elevation === "base")).toHaveLength(7);
    expect(forecasts[0]).toEqual({
      fetched_at: "2026-11-29T02:20:00.000Z",
      elevation: "base",
      forecast_date: "2026-11-28",
      hi_f: 41.8,
      lo_f: 36.8,
      snowfall_in: 0,
      precip_prob: 64,
      wind_max_mph: 19.3,
      weather_code: 53,
    });
    const summitDec1 = forecasts.find(
      (f) => f.elevation === "summit" && f.forecast_date === "2026-12-01",
    );
    expect(summitDec1).toMatchObject({
      hi_f: 22.5,
      lo_f: 14.9,
      snowfall_in: 0.138,
      weather_code: 85,
    });
  });

  it("turns missing values into null instead of failing", async () => {
    const copy = structuredClone(fixture) as typeof fixture;
    (copy[1]!.current as Record<string, unknown>).wind_gusts_10m = null;
    (copy[1]!.daily.snowfall_sum as unknown[])[2] = null;
    const res = await client(vi.fn(async () => jsonResponse(copy)));
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data.observations[1]!.gust_mph).toBeNull();
    expect(res.data.forecasts[9]!.snowfall_in).toBeNull();
  });
});

describe("errors and retry", () => {
  it("retries 5xx with exponential backoff and then succeeds", async () => {
    const sleeps: number[] = [];
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: true, reason: "busy" }, 503))
      .mockRejectedValueOnce(new TypeError("connection reset"))
      .mockResolvedValueOnce(jsonResponse(fixture));
    const res = await client(f, {
      baseDelayMs: 100,
      sleep: async (ms: number) => void sleeps.push(ms),
    });
    expect(res.ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("returns a typed http error after the last attempt", async () => {
    const f = vi.fn(async () =>
      jsonResponse({ error: true, reason: "down" }, 502),
    );
    const res = await client(f, { maxAttempts: 2 });
    expect(f).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      ok: false,
      error: { kind: "http", status: 502, message: "down", attempts: 2 },
    });
  });

  it("retries 429", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ error: true, reason: "rate limited" }, 429),
      )
      .mockResolvedValueOnce(jsonResponse(fixture));
    expect((await client(f)).ok).toBe(true);
  });

  it("does not retry a 400 (bad request)", async () => {
    const f = vi.fn(async () =>
      jsonResponse(
        { error: true, reason: "Latitude must be in range of -90 to 90°." },
        400,
      ),
    );
    const res = await client(f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(res).toEqual({
      ok: false,
      error: {
        kind: "http",
        status: 400,
        message: "Latitude must be in range of -90 to 90°.",
        attempts: 1,
      },
    });
  });

  it("reports a network error after retries", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const res = await client(f);
    expect(f).toHaveBeenCalledTimes(3);
    expect(res).toEqual({
      ok: false,
      error: { kind: "network", message: "fetch failed", attempts: 3 },
    });
  });

  it("reports a timeout", async () => {
    const f: typeof fetch = (_url, init) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    const res = await client(f, { timeoutMs: 5, maxAttempts: 1 });
    expect(res).toEqual({
      ok: false,
      error: { kind: "timeout", message: "timed out after 5 ms", attempts: 1 },
    });
  });

  it("reports an unexpected payload as a parse error without retrying", async () => {
    const f = vi.fn(async () => jsonResponse({ latitude: 1 }));
    const res = await client(f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.kind).toBe("parse");
  });

  it("reports a non-JSON body as a parse error", async () => {
    const f = vi.fn(
      async () => new Response("<html>oops</html>", { status: 200 }),
    );
    const res = await client(f);
    if (!res.ok)
      expect(res.error).toMatchObject({ kind: "parse", status: 200 });
    else throw new Error("expected failure");
  });
});

describe("localToUtcIso", () => {
  it("applies the response offset", () => {
    expect(localToUtcIso("2026-11-28T21:15", -18000)).toBe(
      "2026-11-29T02:15:00.000Z",
    );
    expect(localToUtcIso("2026-07-01T12:00", -14400)).toBe(
      "2026-07-01T16:00:00.000Z",
    );
  });
});

describe("describeWeatherCode", () => {
  it("labels every code in the fixture", () => {
    const codes = new Set<number>();
    for (const loc of fixture) {
      codes.add(loc.current.weather_code);
      loc.daily.weather_code.forEach((c) => codes.add(c));
    }
    for (const c of codes)
      expect(describeWeatherCode(c).icon).not.toBe("unknown");
  });

  it("maps known codes", () => {
    expect(describeWeatherCode(0)).toEqual({
      code: 0,
      label: "Clear sky",
      icon: "clear",
    });
    expect(describeWeatherCode(73)).toEqual({
      code: 73,
      label: "Moderate snow",
      icon: "snow",
    });
    expect(describeWeatherCode(85).icon).toBe("snow-showers");
    expect(WMO_CODES).toHaveLength(28);
  });

  it("falls back for unknown or missing codes", () => {
    expect(describeWeatherCode(42)).toEqual({
      code: 42,
      label: "Unknown",
      icon: "unknown",
    });
    expect(describeWeatherCode(null).icon).toBe("unknown");
  });
});
