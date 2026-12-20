import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ConditionsReport, ForecastRow, WeatherAlertRow, WeatherObservationRow } from "@ski/core";
import {
  describeChanges,
  dryRun,
  fetchConditions,
  ingestAll,
  ingestMountain,
  liftWaitRows,
  ingestPushed,
  pruneRaw,
  rawObjectPath,
  responseDetail,
  TRACKED_FIELDS,
  NWS_USER_AGENT,
  USER_AGENT,
  type Mountain,
  type RunPatch,
  type Store,
  type TrackedSummary,
} from "./ingest.ts";

const fx = (p: string) =>
  readFileSync(fileURLToPath(new URL(`../../../packages/core/fixtures/${p}`, import.meta.url)), "utf8");

const HTML: Record<string, string> = {
  "https://www.belleayre.com/mountain/conditions/": fx("orda/belleayre-20261129.html"),
  "https://whiteface.com/mountain/conditions/": fx("orda/whiteface-20261129.html"),
  "https://goremountain.com/the-mountain/conditions/": fx("orda/gore-20261129.html"),
};
const METEO = fx("open-meteo/whiteface-base-summit.json");
const NWS_NONE = fx("nws/none-whiteface.json");
const NWS_ONE = fx("nws/one-winter-weather-advisory.json");

const MOUNTAINS: Mountain[] = [
  ["belleayre", "https://www.belleayre.com/mountain/conditions/"],
  ["whiteface", "https://whiteface.com/mountain/conditions/"],
  ["gore", "https://goremountain.com/the-mountain/conditions/"],
].map(([slug, url], i) => ({
  id: i + 1,
  slug: slug!,
  lat: 44,
  lon: -74,
  base_elev_ft: 1000,
  summit_elev_ft: 3000,
  timezone: "America/New_York",
  conditions_url: url!,
  adapter: "orda",
}));

interface Run extends Partial<RunPatch> {
  id: number;
  mountain_id: number;
  started_at: string;
}

/** In-memory Store that behaves like the real tables. */
function memoryStore() {
  const runs: Run[] = [];
  const snapshots: { id: number; mountain_id: number; run_id: number; report: ConditionsReport }[] = [];
  const weather: (WeatherObservationRow & { mountain_id: number })[] = [];
  const forecasts: (ForecastRow & { mountain_id: number })[] = [];
  const raw = new Map<string, { html: string; createdAt: string }>();
  const liftWaits: { mountain_id: number; observed_at: string; lift_name: string; wait_minutes: number }[] = [];
  const alerts: (WeatherAlertRow & { mountain_id: number; fetched_at: string; cleared_at: string | null })[] = [];
  let now = "2026-11-29T14:07:00.000Z";

  const store: Store = {
    async activeMountains() {
      return MOUNTAINS;
    },
    async mountainBySlug(slug) {
      return MOUNTAINS.find((m) => m.slug === slug) ?? null;
    },
    async lastOk(mountainId) {
      const run = runs.filter((r) => r.mountain_id === mountainId && r.status === "ok").at(-1);
      if (!run) return null;
      const snap = snapshots.find((s) => s.run_id === run.id);
      const summary = snap
        ? (Object.fromEntries(
            Object.keys(TRACKED_FIELDS).map((k) => [k, snap.report[k as keyof TrackedSummary]]),
          ) as TrackedSummary)
        : null;
      return { contentHash: run.content_hash ?? null, summary };
    },
    async startRun(mountain_id, started_at) {
      const id = runs.length + 1;
      runs.push({ id, mountain_id, started_at });
      return id;
    },
    async finishRun(id, patch) {
      Object.assign(runs.find((r) => r.id === id)!, patch);
    },
    async insertSnapshot(mountain_id, run_id, _at, report) {
      const id = snapshots.length + 1;
      snapshots.push({ id, mountain_id, run_id, report });
      return id;
    },
    async insertLiftWaits(mountain_id, rows) {
      liftWaits.push(...rows.map((r) => ({ ...r, mountain_id })));
    },
    async insertWeather(mountain_id, obs, fc) {
      // Mirrors the unique keys + ignoreDuplicates upsert.
      for (const o of obs)
        if (!weather.some((w) => w.mountain_id === mountain_id && w.elevation === o.elevation && w.observed_at === o.observed_at))
          weather.push({ ...o, mountain_id });
      forecasts.push(...fc.map((f) => ({ ...f, mountain_id })));
    },
    async syncAlerts(mountain_id, fetched_at, rows) {
      // Mirrors ski.sync_weather_alerts.
      for (const r of rows) {
        const i = alerts.findIndex((a) => a.mountain_id === mountain_id && a.nws_id === r.nws_id);
        const row = { ...r, mountain_id, fetched_at, cleared_at: null };
        if (i >= 0) alerts[i] = row;
        else alerts.push(row);
      }
      for (const a of alerts)
        if (a.mountain_id === mountain_id && a.cleared_at === null && !rows.some((r) => r.nws_id === a.nws_id))
          a.cleared_at = fetched_at;
      return alerts.filter((a) => a.mountain_id === mountain_id && a.cleared_at === null).length;
    },
    async archive(path, html) {
      raw.set(path, { html, createdAt: now });
    },
    async listRaw() {
      return [...raw].map(([path, o]) => ({ path, createdAt: o.createdAt }));
    },
    async removeRaw(paths) {
      for (const p of paths) raw.delete(p);
    },
  };
  return { store, runs, snapshots, weather, forecasts, raw, alerts, liftWaits, setNow: (t: string) => (now = t) };
}

function fakeFetch(overrides: Record<string, () => Response | Promise<Response>> = {}) {
  const calls: { url: string; ua: string | null }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, ua: new Headers(init?.headers).get("user-agent") });
    for (const [k, fn] of Object.entries(overrides)) if (url.startsWith(k)) return fn();
    if (url.startsWith("https://api.open-meteo.com/")) return new Response(METEO, { status: 200 });
    if (url.startsWith("https://api.weather.gov/")) return new Response(NWS_NONE, { status: 200 });
    const html = HTML[url];
    return html ? new Response(html, { status: 200 }) : new Response("nope", { status: 404 });
  }) as typeof fetch;
  return { fetch: f, calls };
}

const clock = (iso: string) => () => new Date(iso);

describe("ingestAll", () => {
  it("fills data for all 3 mountains on the first run", async () => {
    const m = memoryStore();
    const { fetch, calls } = fakeFetch();
    const results = await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") });

    expect(results.map((r) => [r.slug, r.status, r.weather])).toEqual([
      ["belleayre", "ok", "ok"],
      ["whiteface", "ok", "ok"],
      ["gore", "ok", "ok"],
    ]);
    expect(m.runs).toHaveLength(3);
    expect(m.runs.every((r) => r.status === "ok" && r.http_status === 200 && r.content_hash)).toBe(true);
    expect(m.runs.every((r) => r.changes?.[0] === "first snapshot")).toBe(true);
    expect(m.snapshots).toHaveLength(3);
    expect(m.snapshots.find((s) => s.mountain_id === 2)!.report.lifts.length).toBeGreaterThan(0);
    // base + summit observation per mountain; 7 days × 2 elevations of forecast.
    expect(m.weather).toHaveLength(6);
    expect(m.forecasts.length).toBe(3 * 14);
    expect([...m.raw.keys()].sort()).toEqual([
      "belleayre/2026-11-29T14-07-00Z.html",
      "gore/2026-11-29T14-07-00Z.html",
      "whiteface/2026-11-29T14-07-00Z.html",
    ]);
    expect(
      calls.every((c) => c.ua === (c.url.startsWith("https://api.weather.gov/") ? NWS_USER_AGENT : USER_AGENT)),
    ).toBe(true);
  });

  it("records an unchanged report without a duplicate snapshot or archive", async () => {
    const m = memoryStore();
    const { fetch } = fakeFetch();
    await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") });
    const second = await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T15:07:00.000Z") });

    expect(second.map((r) => r.status)).toEqual(["unchanged", "unchanged", "unchanged"]);
    expect(m.runs).toHaveLength(6);
    expect(m.snapshots).toHaveLength(3);
    expect(m.raw.size).toBe(3);
    expect(m.runs.slice(3).every((r) => r.content_hash === m.runs[0]!.content_hash || r.status === "unchanged")).toBe(true);
    expect(m.runs.slice(3).every((r) => r.changes === null)).toBe(true);
  });

  it("stores a new snapshot when the report changes, and says what changed", async () => {
    const m = memoryStore();
    await ingestAll({ store: m.store, fetch: fakeFetch().fetch, now: clock("2026-11-29T14:07:00.000Z") });
    const url = MOUNTAINS[1]!.conditions_url;
    // Change one lift's hours on Whiteface: a detail the summary counts don't show.
    const changed = HTML[url]!.replace("08:30 AM - 03:30 PM", "09:00 AM - 03:30 PM");
    expect(changed).not.toBe(HTML[url]);
    const { fetch } = fakeFetch({ [url]: () => new Response(changed) });
    const res = await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T15:07:00.000Z") });

    expect(res.map((r) => r.status)).toEqual(["unchanged", "ok", "unchanged"]);
    expect(m.snapshots).toHaveLength(4);
    expect(res[1]!.changes).toEqual(["lift or trail details"]);
  });

  it("keeps going when one mountain fails", async () => {
    const m = memoryStore();
    const gore = MOUNTAINS[2]!.conditions_url;
    const { fetch } = fakeFetch({
      [gore]: () => {
        throw new TypeError("connection reset");
      },
    });
    const res = await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") });

    expect(res.map((r) => r.status)).toEqual(["ok", "ok", "error"]);
    expect(m.runs[2]).toMatchObject({ status: "error", error: "connection reset", http_status: null });
    expect(m.snapshots).toHaveLength(2);
    // Weather still lands for the failing mountain.
    expect(m.weather.filter((w) => w.mountain_id === 3)).toHaveLength(2);
  });

  it("records HTTP errors and archives pages the parser rejects", async () => {
    const m = memoryStore();
    const [b, w] = [MOUNTAINS[0]!.conditions_url, MOUNTAINS[1]!.conditions_url];
    const { fetch } = fakeFetch({
      [b]: () => new Response("busy", { status: 503 }),
      [w]: () => new Response("<html><body>Maintenance</body></html>"),
    });
    await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") });

    expect(m.runs[0]).toMatchObject({ status: "error", http_status: 503, raw_path: null });
    expect(m.runs[0]!.error).toContain("HTTP 503");
    expect(m.runs[1]).toMatchObject({ status: "error", http_status: 200, raw_path: "whiteface/2026-11-29T14-07-00Z.html" });
    expect(m.runs[1]!.error).toMatch(/^parse: /);
    expect(m.snapshots.map((s) => s.mountain_id)).toEqual([3]);
  });

  it("logs a weather failure on the run without failing the conditions", async () => {
    const m = memoryStore();
    const { fetch } = fakeFetch({
      "https://api.open-meteo.com/": () => new Response('{"error":true,"reason":"bad"}', { status: 400 }),
    });
    const res = await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") });

    expect(res.map((r) => r.status)).toEqual(["ok", "ok", "ok"]);
    expect(m.runs[0]!.error).toBe("weather: http: bad");
    expect(m.weather).toHaveLength(0);
  });

  it("archive-only mode saves the HTML and writes no rows", async () => {
    const m = memoryStore();
    const res = await ingestAll(
      { store: m.store, fetch: fakeFetch().fetch, now: clock("2026-11-29T14:07:00.000Z") },
      { archiveOnly: true, slugs: ["gore"] },
    );
    expect(res).toEqual([
      { slug: "gore", status: "archived", httpStatus: 200, rawPath: "gore/2026-11-29T14-07-00Z.html" },
    ]);
    expect(m.raw.get("gore/2026-11-29T14-07-00Z.html")!.html).toBe(HTML[MOUNTAINS[2]!.conditions_url]);
    expect(m.runs).toHaveLength(0);
    expect(m.weather).toHaveLength(0);
  });
});

describe("weather-only mode", () => {
  it("fetches no conditions pages and logs no runs", async () => {
    const m = memoryStore();
    const { fetch, calls } = fakeFetch();
    const res = await ingestAll(
      { store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") },
      { conditions: false },
    );
    expect(res.map((r) => [r.slug, r.status, r.weather])).toEqual([
      ["belleayre", "weather-only", "ok"],
      ["whiteface", "weather-only", "ok"],
      ["gore", "weather-only", "ok"],
    ]);
    expect(
      calls.every(
        (c) => c.url.startsWith("https://api.open-meteo.com/") || c.url.startsWith("https://api.weather.gov/"),
      ),
    ).toBe(true);
    expect(m.runs).toHaveLength(0);
    expect(m.weather).toHaveLength(6);
  });
});

describe("NWS alerts", () => {
  it("fetches each mountain's point with the contact User-Agent and stores winter alerts", async () => {
    const m = memoryStore();
    const { fetch, calls } = fakeFetch({ "https://api.weather.gov/": () => new Response(NWS_ONE) });
    const res = await ingestAll(
      { store: m.store, fetch, now: clock("2026-11-29T08:07:00.000Z") },
      { conditions: false },
    );
    expect(res.map((r) => [r.slug, r.alerts, r.error])).toEqual([
      ["belleayre", 1, undefined],
      ["whiteface", 1, undefined],
      ["gore", 1, undefined],
    ]);
    const nws = calls.filter((c) => c.url.startsWith("https://api.weather.gov/"));
    expect(nws).toHaveLength(3);
    expect(nws[0]).toEqual({
      url: "https://api.weather.gov/alerts/active?point=44,-74",
      ua: NWS_USER_AGENT,
    });
    expect(m.alerts.map((a) => [a.mountain_id, a.event, a.fetched_at])).toEqual([
      [1, "Winter Weather Advisory", "2026-11-29T08:07:00.000Z"],
      [2, "Winter Weather Advisory", "2026-11-29T08:07:00.000Z"],
      [3, "Winter Weather Advisory", "2026-11-29T08:07:00.000Z"],
    ]);
  });

  it("clears an alert that drops out of the feed", async () => {
    const m = memoryStore();
    await ingestAll(
      { store: m.store, fetch: fakeFetch({ "https://api.weather.gov/": () => new Response(NWS_ONE) }).fetch, now: clock("2026-11-29T08:07:00.000Z") },
      { conditions: false, slugs: ["gore"] },
    );
    const res = await ingestAll(
      { store: m.store, fetch: fakeFetch().fetch, now: clock("2026-11-29T09:07:00.000Z") },
      { conditions: false, slugs: ["gore"] },
    );
    expect(res[0]!.alerts).toBe(0);
    expect(m.alerts[0]!.cleared_at).toBe("2026-11-29T09:07:00.000Z");
  });

  it("logs a failed NWS call without touching stored alerts or weather", async () => {
    const m = memoryStore();
    await ingestAll(
      { store: m.store, fetch: fakeFetch({ "https://api.weather.gov/": () => new Response(NWS_ONE) }).fetch, now: clock("2026-11-29T08:07:00.000Z") },
      { conditions: false, slugs: ["gore"] },
    );
    const { fetch } = fakeFetch({
      "https://api.weather.gov/": () => new Response('{"detail":"Forbidden"}', { status: 403 }),
    });
    const res = await ingestAll(
      { store: m.store, fetch, now: clock("2026-11-29T09:07:00.000Z") },
      { conditions: false, slugs: ["gore"] },
    );
    expect(res[0]).toMatchObject({
      weather: "ok",
      alerts: "http: HTTP 403 from https://api.weather.gov/alerts/active?point=44,-74: Forbidden",
      error: "alerts: http: HTTP 403 from https://api.weather.gov/alerts/active?point=44,-74: Forbidden",
    });
    expect(m.alerts[0]!.cleared_at).toBeNull();
  });

  it("isn't fetched for a page the collector pushed", async () => {
    const m = memoryStore();
    const { fetch, calls } = fakeFetch();
    await ingestPushed({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") }, MOUNTAINS[2]!, {
      slug: "gore",
      html: HTML[MOUNTAINS[2]!.conditions_url]!,
      httpStatus: 200,
    });
    expect(calls.some((c) => c.url.startsWith("https://api.weather.gov/"))).toBe(false);
  });
});

describe("ingestPushed", () => {
  const gore = MOUNTAINS[2]!;
  const html = HTML[gore.conditions_url]!;

  it("parses a collector page like a fetched one, without fetching anything", async () => {
    const m = memoryStore();
    const { fetch, calls } = fakeFetch();
    const deps = { store: m.store, fetch, now: clock("2026-11-29T14:05:00.000Z") };
    const first = await ingestPushed(deps, gore, { slug: "gore", html, httpStatus: 200 });

    expect(first).toMatchObject({ slug: "gore", status: "ok", httpStatus: 200, rawPath: "gore/2026-11-29T14-05-00Z.html" });
    expect(first.weather).toBeUndefined();
    expect(m.runs[0]).toMatchObject({ status: "ok", changes: ["first snapshot"], error: null });
    expect(m.snapshots).toHaveLength(1);
    expect(m.weather).toHaveLength(0);
    expect(calls).toHaveLength(0);

    const again = await ingestPushed(
      { ...deps, now: clock("2026-11-29T15:05:00.000Z") },
      gore,
      { slug: "gore", html, httpStatus: 200 },
    );
    expect(again.status).toBe("unchanged");
    expect(m.snapshots).toHaveLength(1);
  });

  it("logs a failed load as an error run", async () => {
    const m = memoryStore();
    const res = await ingestPushed(
      { store: m.store, fetch: fakeFetch().fetch, now: clock("2026-11-29T14:05:00.000Z") },
      gore,
      { slug: "gore", httpStatus: 403, error: "challenge: Just a moment..." },
    );
    expect(res.status).toBe("error");
    expect(m.runs[0]).toMatchObject({ status: "error", http_status: 403 });
    expect(m.runs[0]!.error).toBe(
      `HTTP 403 from ${gore.conditions_url} (collector: challenge: Just a moment...)`,
    );
    expect(m.snapshots).toHaveLength(0);
  });
});

describe("dryRun", () => {
  it("parses one mountain and writes nothing", async () => {
    const m = memoryStore();
    const res = await dryRun(fakeFetch().fetch, MOUNTAINS[1]!);
    expect(res).toMatchObject({ slug: "whiteface", httpStatus: 200 });
    expect(res.report!.lifts.length).toBeGreaterThan(0);
    expect(res.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(m.runs.length + m.snapshots.length + m.raw.size).toBe(0);
  });

  it("reports HTTP and parse failures in the body", async () => {
    const url = MOUNTAINS[0]!.conditions_url;
    const busy = await dryRun(fakeFetch({ [url]: () => new Response("x", { status: 503 }) }).fetch, MOUNTAINS[0]!);
    expect(busy).toMatchObject({ httpStatus: 503, report: null, error: expect.stringContaining("HTTP 503") });
    const junk = await dryRun(fakeFetch({ [url]: () => new Response("<p>hi</p>") }).fetch, MOUNTAINS[0]!);
    expect(junk.error).toMatch(/^parse: /);
  });
});

describe("pruneRaw", () => {
  it("removes only objects older than 60 days", async () => {
    const m = memoryStore();
    m.setNow("2026-09-01T00:00:00Z");
    await m.store.archive("gore/old.html", "x");
    m.setNow("2026-11-01T00:00:00Z");
    await m.store.archive("gore/new.html", "y");
    const out = await pruneRaw({ store: m.store, fetch: fakeFetch().fetch, now: clock("2026-11-29T08:23:00Z") });
    expect(out).toEqual({ removed: 1 });
    expect([...m.raw.keys()]).toEqual(["gore/new.html"]);
  });
});

describe("responseDetail", () => {
  it("names the CDN and the block page", () => {
    const h = new Headers({ server: "cloudflare", "cf-mitigated": "challenge", "cf-ray": "abc-EWR" });
    expect(responseDetail(h, "<html><head><title>Just a\n moment...</title>")).toBe(
      "server: cloudflare; cf-mitigated: challenge; cf-ray: abc-EWR; title: Just a moment...",
    );
    expect(responseDetail(new Headers(), "nope")).toBeNull();
  });

  it("is included in the run's error", async () => {
    const m = memoryStore();
    const url = MOUNTAINS[2]!.conditions_url;
    const { fetch } = fakeFetch({
      [url]: () => new Response("<title>Access denied</title>", { status: 403, headers: { server: "cloudflare" } }),
    });
    await ingestAll({ store: m.store, fetch, now: clock("2026-11-29T14:07:00.000Z") }, { slugs: ["gore"] });
    expect(m.runs[0]!.error).toBe(`HTTP 403 from ${url} (server: cloudflare; title: Access denied)`);
  });
});

describe("helpers", () => {
  it("builds storage-safe raw paths", () => {
    expect(rawObjectPath("whiteface", "2026-11-29T14:07:00.123Z")).toBe("whiteface/2026-11-29T14-07-00Z.html");
  });

  it("describes summary changes and ignores formatting differences", () => {
    const prev = {
      liftsOpen: 2,
      trailsOpen: 10,
      baseDepthMinIn: 6,
      baseDepthMaxIn: 12,
      newSnow24hIn: 0,
      seasonTotalIn: 20,
      surfacePrimary: "Packed Powder",
      reportUpdatedAt: "2026-11-29T14:00:00+00:00",
    } satisfies TrackedSummary;
    const next = { ...prev, liftsOpen: 4, newSnow24hIn: 3, reportUpdatedAt: "2026-11-29T14:00:00.000Z" } as unknown as ConditionsReport;
    expect(describeChanges(prev, next)).toEqual(["lifts open 2 → 4", "new snow 24h 0 → 3"]);
    expect(describeChanges(null, next)).toEqual(["first snapshot"]);
  });
});

describe("liftWaitRows", () => {
  it("keeps only open lifts with a published wait", () => {
    const lift = { type: null, hours: null };
    const report = {
      lifts: [
        { ...lift, name: "A", status: "open", waitMinutes: 4 },
        { ...lift, name: "B", status: "open", waitMinutes: null },
        { ...lift, name: "C", status: "closed", waitMinutes: 0 },
        { ...lift, name: "D", status: "open" },
      ],
    } as unknown as ConditionsReport;
    expect(liftWaitRows(report, "2026-12-21T16:05:00.000Z")).toEqual([
      { observed_at: "2026-12-21T16:05:00.000Z", lift_name: "A", wait_minutes: 4 },
    ]);
  });
});

describe("mountains with more than one page (Vail)", () => {
  const terrain = "https://www.stowe.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx";
  const snow = "https://www.stowe.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx";
  const stowe: Mountain = {
    ...MOUNTAINS[0]!,
    id: 9,
    slug: "stowe",
    conditions_url: terrain,
    conditions_extra_urls: [snow],
    adapter: "vail",
  };
  const pages = {
    [terrain]: () => new Response(fx("vail/stowe-terrain-20261129.html")),
    [snow]: () => new Response(fx("vail/stowe-snow-20261129.html")),
  };

  it("fetches both pages in order and parses them as one report", async () => {
    const { fetch, calls } = fakeFetch(pages);
    const res = await dryRun(fetch, stowe);
    expect(calls.map((c) => c.url)).toEqual([terrain, snow]);
    expect(res.error).toBeUndefined();
    expect(res.report).toMatchObject({ liftsTotal: 12, trailsTotal: 130, baseDepthMinIn: 12 });
  });

  it("names the page that failed and stops there", async () => {
    const { fetch, calls } = fakeFetch({ ...pages, [terrain]: () => new Response("busy", { status: 503 }) });
    const page = await fetchConditions(fetch, stowe);
    expect(page).toMatchObject({ ok: false, status: 503, url: terrain });
    expect(calls).toHaveLength(1);
    const res = await dryRun(fetch, stowe);
    expect(res.error).toMatch(/^HTTP 503 from https:\/\/www\.stowe\.com\/.*terrain-and-lift-status/);
  });

  it("stores open lifts' waits on every run, even when the report is unchanged", async () => {
    // Give every lift a 6-minute wait; the fixture's open lifts keep theirs.
    const busy = fx("vail/stowe-terrain-20261129.html").replaceAll(
      /"WaitTimeInMinutes":(null|0)/g,
      '"WaitTimeInMinutes":6',
    );
    const { fetch } = fakeFetch({ ...pages, [terrain]: () => new Response(busy) });
    const mem = memoryStore();
    const first = await ingestMountain({ store: mem.store, fetch }, stowe, { weather: false });
    expect(first.status).toBe("ok");
    const open = mem.snapshots[0]!.report.lifts.filter((l) => l.status === "open").length;
    expect(open).toBeGreaterThan(0);
    expect(mem.liftWaits).toHaveLength(open);
    expect(mem.liftWaits.every((w) => w.wait_minutes === 6 && w.mountain_id === 9)).toBe(true);

    const second = await ingestMountain({ store: mem.store, fetch }, stowe, { weather: false });
    expect(second.status).toBe("unchanged");
    expect(mem.liftWaits).toHaveLength(open * 2);
  });

  it("a single-page mountain is unchanged", async () => {
    const { fetch, calls } = fakeFetch();
    const page = await fetchConditions(fetch, MOUNTAINS[1]!);
    expect(calls).toHaveLength(1);
    expect(page.html).toBe(HTML[MOUNTAINS[1]!.conditions_url]);
  });
});
