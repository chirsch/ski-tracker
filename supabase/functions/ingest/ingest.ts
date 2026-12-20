// Ingestion logic for the `ingest` Edge Function, kept free of Deno and
// Supabase APIs so Vitest can run it against the HTML fixtures. index.ts wires
// it to the real fetch and to Supabase (store.ts).
import {
  contentHash,
  getAdapter,
  getActiveAlerts,
  getCurrentAndForecast,
  joinPages,
  pageUrls,
  type ConditionsReport,
  type WeatherAlertRow,
  type ForecastRow,
  type WeatherObservationRow,
} from "@ski/core";

export const USER_AGENT = "SkiTracker/0.1 (personal project)";
/**
 * api.weather.gov asks for the app and a contact. Chris chose the site URL
 * over an email (2026-11-29).
 */
export const NWS_USER_AGENT = "SkiTracker/0.1 (https://ski.hirschris.com)";
export const PAGE_TIMEOUT_MS = 15_000;
export const RAW_BUCKET = "ski-raw";
export const RAW_RETENTION_DAYS = 60;

export interface Mountain {
  id: number;
  slug: string;
  lat: number;
  lon: number;
  base_elev_ft: number;
  summit_elev_ft: number;
  timezone: string;
  conditions_url: string;
  /** More pages the adapter needs, fetched after conditions_url (Vail's snow report). */
  conditions_extra_urls?: string[] | null;
  adapter: string;
}

/** Snapshot fields compared between runs to describe what changed. */
export const TRACKED_FIELDS = {
  liftsOpen: "lifts open",
  trailsOpen: "trails open",
  baseDepthMinIn: "base min",
  baseDepthMaxIn: "base max",
  newSnow24hIn: "new snow 24h",
  seasonTotalIn: "season total",
  surfacePrimary: "surface",
  reportUpdatedAt: "report time",
} as const satisfies Partial<Record<keyof ConditionsReport, string>>;

export type TrackedSummary = {
  [K in keyof typeof TRACKED_FIELDS]: ConditionsReport[K];
};

export interface LastOk {
  contentHash: string | null;
  summary: TrackedSummary | null;
}

export type RunStatus = "ok" | "unchanged" | "error";

/** One `ski.lift_waits` row, less the mountain. */
export interface LiftWaitRow {
  observed_at: string;
  lift_name: string;
  wait_minutes: number;
}

/**
 * The waits worth keeping from a report: open lifts with a published wait.
 * Closed and scheduled lifts report 0, which would read as "no line".
 */
export function liftWaitRows(
  report: ConditionsReport,
  observedAt: string,
): LiftWaitRow[] {
  return report.lifts
    .filter((l) => l.status === "open" && l.waitMinutes != null)
    .map((l) => ({
      observed_at: observedAt,
      lift_name: l.name,
      wait_minutes: l.waitMinutes!,
    }));
}

export interface RunPatch {
  finished_at: string;
  status: RunStatus;
  http_status: number | null;
  report_updated_at: string | null;
  content_hash: string | null;
  raw_path: string | null;
  error: string | null;
  /** Human-readable differences from the previous ok snapshot. */
  changes: string[] | null;
}

/** Everything the ingest needs from the database and Storage. */
export interface Store {
  activeMountains(): Promise<Mountain[]>;
  /** Any mountain, active or not, by slug; null if there is none. */
  mountainBySlug(slug: string): Promise<Mountain | null>;
  /** The mountain's newest `ok` run and its snapshot, or null. */
  lastOk(mountainId: number): Promise<LastOk | null>;
  startRun(mountainId: number, startedAt: string): Promise<number>;
  finishRun(runId: number, patch: RunPatch): Promise<void>;
  /** Snapshot + lifts + trails in one transaction. Returns the snapshot id. */
  insertSnapshot(
    mountainId: number,
    runId: number,
    observedAt: string,
    report: ConditionsReport,
  ): Promise<number>;
  /** Appends live lift waits (`ski.lift_waits`); a no-op for none. */
  insertLiftWaits(mountainId: number, rows: LiftWaitRow[]): Promise<void>;
  insertWeather(
    mountainId: number,
    observations: WeatherObservationRow[],
    forecasts: ForecastRow[],
  ): Promise<void>;
  /**
   * Makes the mountain's open NWS alerts exactly `alerts`: upserts them and
   * clears the rest. Returns how many are open afterwards.
   */
  syncAlerts(
    mountainId: number,
    fetchedAt: string,
    alerts: WeatherAlertRow[],
  ): Promise<number>;
  archive(path: string, html: string): Promise<void>;
  /** Every object path in the raw bucket, with its creation time. */
  listRaw(): Promise<{ path: string; createdAt: string }[]>;
  removeRaw(paths: string[]): Promise<void>;
}

export interface Deps {
  store: Store;
  fetch: typeof fetch;
  now?: () => Date;
}

export interface MountainResult {
  slug: string;
  /** `weather-only`: conditions weren't fetched (they're pushed by the collector). */
  status: RunStatus | "archived" | "weather-only";
  runId?: number;
  snapshotId?: number;
  httpStatus?: number | null;
  rawPath?: string | null;
  /** What changed since the last ok run, e.g. ["lifts 2→4", "trails 10→18"]. */
  changes?: string[];
  weather?: "ok" | string;
  /** Open NWS winter alerts after this run, or why they couldn't be fetched. */
  alerts?: number | string;
  error?: string;
}

export interface IngestOptions {
  /** Only fetch and archive the raw HTML: no parsing, no rows. */
  archiveOnly?: boolean;
  /** Limit to these slugs. */
  slugs?: string[];
  /**
   * false: don't fetch the conditions pages, only weather. The resort sites
   * challenge datacenter IPs, so pages come from the home collector instead
   * (see `ingestPushed`). Default true.
   */
  conditions?: boolean;
}

/** Options for one mountain's run. */
export interface MountainOptions {
  /** A page fetched elsewhere (the collector), used instead of fetching. */
  page?: Page;
  /** false: skip Open-Meteo for this run. Default true. */
  weather?: boolean;
}

/** Ingests every active mountain. One mountain failing never stops the others. */
export async function ingestAll(
  deps: Deps,
  opts: IngestOptions = {},
): Promise<MountainResult[]> {
  let mountains = await deps.store.activeMountains();
  if (opts.slugs?.length)
    mountains = mountains.filter((m) => opts.slugs!.includes(m.slug));
  // Each mountain is a different host, so running them together is still one
  // request per site.
  const settled = await Promise.allSettled(
    mountains.map((m) =>
      opts.archiveOnly
        ? archiveOnly(deps, m)
        : opts.conditions === false
          ? weatherOnly(deps, m)
          : ingestMountain(deps, m),
    ),
  );
  return settled.map((s, i) =>
    s.status === "fulfilled"
      ? s.value
      : { slug: mountains[i]!.slug, status: "error", error: errMsg(s.reason) },
  );
}

/** Weather for one mountain, with no scrape run logged. */
async function weatherOnly(deps: Deps, m: Mountain): Promise<MountainResult> {
  const [weather, alerts] = await Promise.all([
    ingestWeather(deps, m),
    ingestAlerts(deps, m),
  ]);
  const errors = [
    weather === "ok" ? null : `weather: ${weather}`,
    typeof alerts === "number" ? null : `alerts: ${alerts}`,
  ].filter((e): e is string => e !== null);
  return {
    slug: m.slug,
    status: "weather-only",
    weather,
    alerts,
    ...(errors.length ? { error: errors.join("; ") } : {}),
  };
}

/** What the home collector sends for one mountain. */
export interface PushedPage {
  slug: string;
  /** The page HTML as the browser saw it. Absent when the load failed. */
  html?: string;
  /** HTTP status of the main document, when the browser knew it. */
  httpStatus?: number | null;
  /** Why the collector couldn't get the page, e.g. "challenge: Just a moment...". */
  error?: string;
}

/**
 * Ingests a page the collector fetched in a real browser on Chris's machine.
 * Same parsing, dedup, archive and change log as a fetched page; no weather
 * (the hourly cron does that). A failed load is still logged as an error run.
 */
export async function ingestPushed(
  deps: Deps,
  m: Mountain,
  pushed: PushedPage,
): Promise<MountainResult> {
  const status = pushed.httpStatus ?? (pushed.html ? 200 : 0);
  const ok = !!pushed.html && !pushed.error && status >= 200 && status < 300;
  const page: Page = {
    ok,
    status,
    html: pushed.html ?? "",
    detail: ok ? null : `collector: ${pushed.error ?? "no html"}`,
  };
  return ingestMountain(deps, m, { page, weather: false });
}

export async function ingestMountain(
  deps: Deps,
  m: Mountain,
  opts: MountainOptions = {},
): Promise<MountainResult> {
  const { store } = deps;
  const now = deps.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const runId = await store.startRun(m.id, startedAt);
  const result: MountainResult = { slug: m.slug, status: "error", runId };
  const patch: RunPatch = {
    finished_at: startedAt,
    status: "error",
    http_status: null,
    report_updated_at: null,
    content_hash: null,
    raw_path: null,
    error: null,
    changes: null,
  };
  const rawPath = rawObjectPath(m.slug, startedAt);

  // Weather doesn't depend on the page, so it runs alongside it.
  const weather =
    opts.weather === false ? Promise.resolve(null) : ingestWeather(deps, m);
  const alerts =
    opts.weather === false ? Promise.resolve(null) : ingestAlerts(deps, m);

  try {
    const page = opts.page ?? (await fetchConditions(deps.fetch, m));
    patch.http_status = page.status;
    if (!page.ok) throw new Error(httpError(page, page.url ?? m.conditions_url));

    let report: ConditionsReport;
    try {
      report = getAdapter(m.adapter)(page.html, { timezone: m.timezone });
      assertPlausible(report);
    } catch (e) {
      // Keep the page that broke the parser so it can become a fixture.
      patch.raw_path = await tryArchive(store, rawPath, page.html);
      throw new Error(`parse: ${errMsg(e)}`);
    }

    // Waits change every fetch, so they're kept even when the report isn't.
    // A failure here is logged on the run but doesn't lose the snapshot.
    try {
      await store.insertLiftWaits(m.id, liftWaitRows(report, startedAt));
    } catch (e) {
      patch.error = joinErrors(patch.error, `lift waits: ${errMsg(e)}`);
    }

    const hash = contentHash(report);
    patch.content_hash = hash;
    patch.report_updated_at = report.reportUpdatedAt;

    const previous = await store.lastOk(m.id);
    if (previous?.contentHash === hash) {
      patch.status = "unchanged";
    } else {
      // Only changed pages are archived: every fetch would be roughly 1-2 GB
      // over the 60 days kept, which is more than the free plan's Storage.
      patch.raw_path = await tryArchive(store, rawPath, page.html);
      result.snapshotId = await store.insertSnapshot(
        m.id,
        runId,
        startedAt,
        report,
      );
      patch.changes = describeChanges(previous?.summary ?? null, report);
      patch.status = "ok";
    }
  } catch (e) {
    patch.status = "error";
    patch.error = errMsg(e);
  }

  const w = await weather;
  if (w !== null) {
    result.weather = w;
    if (w !== "ok") patch.error = joinErrors(patch.error, `weather: ${w}`);
  }
  const a = await alerts;
  if (a !== null) {
    result.alerts = a;
    if (typeof a !== "number") patch.error = joinErrors(patch.error, `alerts: ${a}`);
  }

  patch.finished_at = now().toISOString();
  await store.finishRun(runId, patch);

  result.status = patch.status;
  result.httpStatus = patch.http_status;
  result.rawPath = patch.raw_path;
  if (patch.changes) result.changes = patch.changes;
  if (patch.error) result.error = patch.error;
  return result;
}

async function archiveOnly(deps: Deps, m: Mountain): Promise<MountainResult> {
  const at = (deps.now ?? (() => new Date()))().toISOString();
  const page = await fetchConditions(deps.fetch, m);
  const path = rawObjectPath(m.slug, at);
  await deps.store.archive(path, page.html);
  return {
    slug: m.slug,
    status: page.ok ? "archived" : "error",
    httpStatus: page.status,
    rawPath: path,
    ...(page.ok ? {} : { error: httpError(page, page.url ?? m.conditions_url) }),
  };
}

export interface DryRunResult {
  slug: string;
  httpStatus: number;
  contentHash: string | null;
  report: ConditionsReport | null;
  error?: string;
}

/**
 * Fetches and parses one mountain and writes nothing: no archive, no run, no
 * snapshot. Used by the admin page's Test scrape button (T9).
 */
export async function dryRun(
  doFetch: typeof fetch,
  m: Mountain,
): Promise<DryRunResult> {
  const page = await fetchConditions(doFetch, m);
  if (!page.ok)
    return {
      slug: m.slug,
      httpStatus: page.status,
      contentHash: null,
      report: null,
      error: httpError(page, page.url ?? m.conditions_url),
    };
  try {
    const report = getAdapter(m.adapter)(page.html, { timezone: m.timezone });
    assertPlausible(report);
    return {
      slug: m.slug,
      httpStatus: page.status,
      contentHash: contentHash(report),
      report,
    };
  } catch (e) {
    return {
      slug: m.slug,
      httpStatus: page.status,
      contentHash: null,
      report: null,
      error: `parse: ${errMsg(e)}`,
    };
  }
}

/** Returns "ok" or an error message; never throws. */
async function ingestWeather(deps: Deps, m: Mountain): Promise<string> {
  try {
    const res = await getCurrentAndForecast(
      {
        lat: m.lat,
        lon: m.lon,
        elevationFt: { base: m.base_elev_ft, summit: m.summit_elev_ft },
        timezone: m.timezone,
      },
      { fetch: deps.fetch, userAgent: USER_AGENT, now: deps.now },
    );
    if (!res.ok) return `${res.error.kind}: ${res.error.message}`;
    await deps.store.insertWeather(
      m.id,
      res.data.observations,
      res.data.forecasts,
    );
    return "ok";
  } catch (e) {
    return errMsg(e);
  }
}

/**
 * Syncs the mountain's NWS winter alerts. Returns the open count, or an error
 * message; never throws. A failed fetch leaves the stored alerts as they were
 * (the site still hides them once they end).
 */
async function ingestAlerts(deps: Deps, m: Mountain): Promise<number | string> {
  try {
    const now = deps.now ?? (() => new Date());
    const res = await getActiveAlerts(
      { lat: m.lat, lon: m.lon },
      { fetch: deps.fetch, userAgent: NWS_USER_AGENT, now },
    );
    if (!res.ok) return `${res.error.kind}: ${res.error.message}`;
    return await deps.store.syncAlerts(m.id, now().toISOString(), res.data);
  } catch (e) {
    return errMsg(e);
  }
}

/**
 * What changed since the previous snapshot, e.g. `["lifts open 2 → 4"]`. When
 * only lift or trail rows changed (a status flip the summary doesn't show), it
 * says so rather than returning nothing.
 */
export function describeChanges(
  prev: TrackedSummary | null,
  next: ConditionsReport,
): string[] {
  if (!prev) return ["first snapshot"];
  const out: string[] = [];
  for (const [key, label] of Object.entries(TRACKED_FIELDS) as [
    keyof TrackedSummary,
    string,
  ][]) {
    const a = norm(prev[key]);
    const b = norm(next[key]);
    if (a !== b) out.push(`${label} ${a ?? "–"} → ${b ?? "–"}`);
  }
  return out.length ? out : ["lift or trail details"];
}

function norm(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return String(Number(v));
  // Timestamps from Postgres and from the parser differ in format.
  if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return new Date(t).toISOString();
  }
  return String(v);
}

/** Deletes raw HTML older than the retention window. */
export async function pruneRaw(
  deps: Deps,
  days = RAW_RETENTION_DAYS,
): Promise<{ removed: number }> {
  const cutoff = (deps.now ?? (() => new Date()))().getTime() - days * 86_400_000;
  const old = (await deps.store.listRaw())
    .filter((o) => Date.parse(o.createdAt) < cutoff)
    .map((o) => o.path);
  for (let i = 0; i < old.length; i += 100)
    await deps.store.removeRaw(old.slice(i, i + 100));
  return { removed: old.length };
}

export interface Page {
  ok: boolean;
  status: number;
  html: string;
  /** For a failed response: who answered and why, e.g. "server: cloudflare; cf-mitigated: challenge; title: Just a moment...". */
  detail: string | null;
  /** Which page failed, when the mountain has more than one. */
  url?: string;
}

/**
 * Fetches the mountain's conditions page and any extra pages, one after the
 * other, and joins them for the adapter. Stops at the first page that fails.
 */
export async function fetchConditions(
  doFetch: typeof fetch,
  m: Pick<Mountain, "conditions_url" | "conditions_extra_urls">,
): Promise<Page> {
  const htmls: string[] = [];
  let last: Page | null = null;
  for (const url of pageUrls(m)) {
    last = await fetchPage(doFetch, url);
    if (!last.ok) return { ...last, url };
    htmls.push(last.html);
  }
  return { ok: true, status: last?.status ?? 200, html: joinPages(htmls), detail: null };
}

/** Headers and page title that say who refused a request (CDN, WAF, origin). */
export function responseDetail(headers: Headers, body: string): string | null {
  const parts: string[] = [];
  for (const h of ["server", "cf-mitigated", "cf-ray", "x-sucuri-block", "x-akamai-transformed"]) {
    const v = headers.get(h);
    if (v) parts.push(`${h}: ${v}`);
  }
  const title = /<title[^>]*>([^<]{1,120})/i.exec(body)?.[1]?.replace(/\s+/g, " ").trim();
  if (title) parts.push(`title: ${title}`);
  return parts.length ? parts.join("; ") : null;
}

function httpError(page: Page, url: string): string {
  return `HTTP ${page.status} from ${url}${page.detail ? ` (${page.detail})` : ""}`;
}

export async function fetchPage(
  doFetch: typeof fetch,
  url: string,
  timeoutMs = PAGE_TIMEOUT_MS,
): Promise<Page> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await doFetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      redirect: "follow",
      signal: ctrl.signal,
    });
    const html = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      html,
      detail: res.ok ? null : responseDetail(res.headers, html),
    };
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`timed out after ${timeoutMs} ms`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** `whiteface`, `2026-11-29T14:07:00.123Z` → `whiteface/2026-11-29T14-07-00Z.html` */
export function rawObjectPath(slug: string, iso: string): string {
  return `${slug}/${iso.replace(/\.\d+Z$/, "Z").replace(/:/g, "-")}.html`;
}

/**
 * A page with no summary counts and no lift rows means the layout changed (or
 * we got an error page), not that the resort has no lifts. Don't store it.
 */
function assertPlausible(r: ConditionsReport) {
  if (r.liftsTotal === null && r.lifts.length === 0)
    throw new Error("no lift summary or lift rows found");
}

async function tryArchive(
  store: Store,
  path: string,
  html: string,
): Promise<string | null> {
  try {
    await store.archive(path, html);
    return path;
  } catch {
    return null;
  }
}

function joinErrors(a: string | null, b: string): string {
  return a ? `${a}; ${b}` : b;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
