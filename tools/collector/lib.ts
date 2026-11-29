// Pure helpers for the home collector, kept apart from Playwright so they can
// be unit tested.

export interface Config {
  /** e.g. https://<project>.supabase.co/functions/v1/ingest */
  ingestUrl: string;
  /** The same value as the `ski_ingest_secret` Vault secret. */
  secret: string;
  /** "chromium" (Playwright's own build) or an installed channel such as "msedge". */
  browser: string;
  /** Seconds between pages, so each site sees one request at a time. */
  gapSeconds: number;
}

/** Parses a `.env` file: KEY=value lines, # comments, optional quotes. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const ingestUrl = env.SKI_INGEST_URL ?? "";
  const secret = env.SKI_INGEST_SECRET ?? "";
  // http only for a local test server.
  if (
    !/^(https:\/\/\S+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)\/functions\/v1\/ingest$/.test(
      ingestUrl,
    )
  )
    throw new Error(
      "SKI_INGEST_URL must be https://<project>.supabase.co/functions/v1/ingest",
    );
  if (secret.length < 16)
    throw new Error("SKI_INGEST_SECRET is missing or too short");
  const gap = Number(env.SKI_GAP_SECONDS ?? "10");
  return {
    ingestUrl,
    secret,
    browser: env.SKI_BROWSER || "chromium",
    gapSeconds: Number.isFinite(gap) && gap >= 0 ? gap : 10,
  };
}

const CHALLENGE_TITLE =
  /just a moment|attention required|security verification/i;

/**
 * True when the page is a bot check rather than the report. We never try to
 * solve one: a challenge is logged as a failed run and the collector moves on.
 */
export function isChallenge(title: string, html: string): boolean {
  return (
    CHALLENGE_TITLE.test(title) ||
    /<title>\s*just a moment/i.test(html) ||
    /challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform|cf-chl-/i.test(
      html.slice(0, 20_000),
    )
  );
}

/** Same text as PAGE_SEPARATOR in packages/core/src/pages.ts (a test checks). */
export const PAGE_SEPARATOR = "\n<!-- ski-tracker: next page -->\n";

export interface Grab {
  html?: string;
  status: number | null;
  error?: string;
}

/**
 * One result from a mountain's pages (Vail has two). The first failed page
 * makes the whole push a failure, named by its URL; otherwise the HTML is
 * joined in order.
 */
export function combineGrabs(
  grabs: readonly { url: string; got: Grab }[],
): Grab {
  if (grabs.length === 1) return grabs[0]!.got;
  for (const { url, got } of grabs) {
    const bad =
      got.error ||
      !got.html ||
      (got.status !== null && (got.status < 200 || got.status >= 300));
    if (bad)
      return {
        status: got.status,
        error: `${got.error ?? `HTTP ${got.status}`} (${url})`,
      };
  }
  return {
    html: grabs.map((g) => g.got.html).join(PAGE_SEPARATOR),
    status: 200,
  };
}

/** The pages to load for a target, from `urls` or the older single `url`. */
export function targetUrls(t: { url: string; urls?: string[] }): string[] {
  return t.urls?.length ? t.urls : [t.url];
}

export interface PushBody {
  task: "push";
  slug: string;
  html?: string;
  http_status: number | null;
  error?: string;
}

export function pushBody(
  slug: string,
  got: { html?: string; status: number | null; error?: string },
): PushBody {
  return got.error
    ? {
        task: "push",
        slug,
        http_status: got.status,
        error: got.error.slice(0, 500),
      }
    : { task: "push", slug, html: got.html, http_status: got.status };
}

/** One log line: `2026-11-29T07:05:12Z gore ok 200 lifts open 2 → 4`. */
export function logLine(at: Date, slug: string, outcome: string): string {
  return `${at.toISOString().replace(/\.\d+Z$/, "Z")} ${slug} ${outcome}`;
}
