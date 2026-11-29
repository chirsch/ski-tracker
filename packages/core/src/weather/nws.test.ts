import { describe, expect, it, vi } from "vitest";
import none from "../../fixtures/nws/none-whiteface.json";
import one from "../../fixtures/nws/one-winter-weather-advisory.json";
import multi from "../../fixtures/nws/multi-high-wind.json";
import mixed from "../../fixtures/nws/mixed-non-winter.json";
import {
  alertsUrl,
  compareAlerts,
  getActiveAlerts,
  isWinterEvent,
  parseNwsAlerts,
} from "./nws";

/** When the fixtures were recorded. */
const RECORDED = new Date("2026-11-29T07:52:00Z");
const UA = "SkiTracker/0.1 (https://ski.example)";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/geo+json" },
  });

describe("parseNwsAlerts", () => {
  it("returns nothing when there are no alerts", () => {
    expect(parseNwsAlerts(none, { now: RECORDED })).toEqual([]);
  });

  it("maps one winter alert to a weather_alerts row", () => {
    expect(parseNwsAlerts(one, { now: RECORDED })).toEqual([
      {
        nws_id:
          "urn:oid:2.49.0.1.840.0.e0683d06e31b5c740a2c28f045fdb1cf270e5807.003.1",
        event: "Winter Weather Advisory",
        severity: "Moderate",
        headline:
          "Winter Weather Advisory issued November 28 at 8:57PM MST until November 29 at 5:00AM MST by NWS Grand Junction CO",
        onset: "2026-11-29T03:57:00.000Z",
        ends: "2026-11-29T12:00:00.000Z",
      },
    ]);
  });

  it("drops an alert once it has ended", () => {
    expect(
      parseNwsAlerts(one, { now: new Date("2026-11-29T12:00:00Z") }),
    ).toEqual([]);
    expect(
      parseNwsAlerts(one, { now: new Date("2026-11-29T13:00:00Z") }),
    ).toEqual([]);
  });

  it("keeps the warning and drops the watch it replaced", () => {
    const rows = parseNwsAlerts(multi, { now: RECORDED });
    expect(rows.map((r) => r.event)).toEqual(["High Wind Warning"]);
    expect(rows[0]).toMatchObject({
      severity: "Severe",
      onset: "2026-11-29T15:00:00.000Z",
      ends: "2026-11-30T06:00:00.000Z",
    });
  });

  it("keeps several live alerts, worst first", () => {
    const copy = structuredClone(multi);
    // Pretend the watch is still live and is only an advisory-level alert.
    const watch = copy.features[1]!.properties as Record<string, unknown>;
    watch.parameters = {
      VTEC: ["/O.NEW.KMRX.HW.A.0003.261129T1200Z-261130T0600Z/"],
    };
    watch.severity = "Moderate";
    const rows = parseNwsAlerts(copy, { now: RECORDED });
    expect(rows.map((r) => [r.event, r.severity])).toEqual([
      ["High Wind Warning", "Severe"],
      ["High Wind Watch", "Moderate"],
    ]);
  });

  it("filters out events that aren't winter-relevant", () => {
    expect(parseNwsAlerts(mixed, { now: RECORDED })).toEqual([]);
  });

  it("skips tests, cancellations and alerts without an id", () => {
    const base = one.features[0]!;
    const variant = (patch: Record<string, unknown>) => ({
      ...base,
      properties: { ...base.properties, ...patch },
    });
    const body = {
      features: [
        variant({ status: "Test" }),
        variant({ messageType: "Cancel", id: "b" }),
        variant({ id: null }),
      ],
    };
    expect(parseNwsAlerts(body, { now: RECORDED })).toEqual([]);
  });

  it("falls back to expires and effective when ends and onset are missing", () => {
    const base = one.features[0]!;
    const body = {
      features: [
        {
          ...base,
          properties: { ...base.properties, ends: null, onset: null },
        },
      ],
    };
    expect(parseNwsAlerts(body, { now: RECORDED })[0]).toMatchObject({
      onset: "2026-11-29T03:57:00.000Z",
      ends: "2026-11-29T12:00:00.000Z",
    });
  });

  it("rejects a body that isn't a FeatureCollection", () => {
    expect(() => parseNwsAlerts({ title: "nope" })).toThrow(
      /FeatureCollection/,
    );
  });
});

describe("helpers", () => {
  it("matches winter events by name, ignoring case", () => {
    expect(isWinterEvent("Winter Storm Warning")).toBe(true);
    expect(isWinterEvent("lake effect snow warning")).toBe(true);
    expect(isWinterEvent("Wind Advisory")).toBe(false);
    expect(isWinterEvent("Flood Warning")).toBe(false);
  });

  it("rounds the point to four decimals", () => {
    expect(alertsUrl(44.36591234, -73.902649)).toBe(
      "https://api.weather.gov/alerts/active?point=44.3659,-73.9026",
    );
  });

  it("orders by severity, then soonest end", () => {
    const a = { severity: "Moderate" as const, ends: "2026-12-01T00:00:00Z" };
    const b = { severity: "Severe" as const, ends: "2026-12-02T00:00:00Z" };
    const c = { severity: "Moderate" as const, ends: "2026-11-30T00:00:00Z" };
    expect([a, b, c].sort(compareAlerts)).toEqual([b, c, a]);
  });
});

describe("getActiveAlerts", () => {
  it("sends the User-Agent and geo+json Accept header", async () => {
    const fetch = vi.fn(async () => jsonResponse(one));
    const res = await getActiveAlerts(
      { lat: 44.3659, lon: -73.9026 },
      { fetch, userAgent: UA, now: () => RECORDED },
    );
    expect(res.ok && res.data.map((r) => r.event)).toEqual([
      "Winter Weather Advisory",
    ]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://api.weather.gov/alerts/active?point=44.3659,-73.9026",
    );
    expect(init.headers).toMatchObject({
      "user-agent": UA,
      accept: "application/geo+json",
    });
  });

  it("reports an HTTP error with NWS's detail", async () => {
    const fetch = vi.fn(async () =>
      jsonResponse(
        { title: "Forbidden", detail: "Missing User-Agent header" },
        403,
      ),
    );
    const res = await getActiveAlerts(
      { lat: 1, lon: 2 },
      { fetch, userAgent: UA },
    );
    expect(res).toEqual({
      ok: false,
      error: {
        kind: "http",
        status: 403,
        message:
          "HTTP 403 from https://api.weather.gov/alerts/active?point=1,2: Missing User-Agent header",
      },
    });
  });

  it("reports a network failure and a bad body", async () => {
    const down = await getActiveAlerts(
      { lat: 1, lon: 2 },
      {
        fetch: vi.fn(async () => Promise.reject(new Error("ECONNRESET"))),
        userAgent: UA,
      },
    );
    expect(!down.ok && down.error.kind).toBe("network");
    const garbled = await getActiveAlerts(
      { lat: 1, lon: 2 },
      { fetch: vi.fn(async () => new Response("<html>")), userAgent: UA },
    );
    expect(!garbled.ok && garbled.error.kind).toBe("parse");
  });

  it("times out", async () => {
    const hang: typeof fetch = (_u, init) =>
      new Promise((_r, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    const res = await getActiveAlerts(
      { lat: 1, lon: 2 },
      { fetch: hang, userAgent: UA, timeoutMs: 5 },
    );
    expect(!res.ok && res.error.kind).toBe("timeout");
  });
});
