// Ski Tracker home collector. Opens each mountain's conditions page in a real,
// visible browser window on this PC, and sends the HTML to the `ingest` Edge
// Function, which parses and stores it. Task Scheduler runs it hourly (see
// install-task.ps1). The resort sites challenge datacenter IPs, so this is the
// only way the pages are fetched; the Supabase cron only does weather.
//
// Usage: node collect.ts          (reads .env next to this file)
//        node collect.ts gore     (just one mountain)
//
// It loads each page once, with the browser's normal user agent, and never
// tries to get past a bot check: a challenge is logged as a failed run.
import {
  appendFileSync,
  existsSync,
  readFileSync,
  renameSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import {
  combineGrabs,
  isChallenge,
  logLine,
  parseEnv,
  pushBody,
  readConfig,
  targetUrls,
  type Config,
  type Grab,
} from "./lib.ts";

const here = dirname(fileURLToPath(import.meta.url));
const LOG = join(here, "collector.log");
const LOG_MAX_BYTES = 1_000_000;

function log(slug: string, outcome: string) {
  const line = logLine(new Date(), slug, outcome);
  console.log(line);
  try {
    if (existsSync(LOG) && statSync(LOG).size > LOG_MAX_BYTES)
      renameSync(LOG, `${LOG}.1`);
    appendFileSync(LOG, line + "\n");
  } catch {
    // Logging must never stop a run.
  }
}

async function call(
  cfg: Config,
  body: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(cfg.ingestUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-ingest-secret": cfg.secret,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { error: text.slice(0, 200) };
  }
  if (!res.ok)
    throw new Error(`ingest HTTP ${res.status}: ${String(json.error ?? "")}`);
  return json;
}

async function grab(browser: Browser, url: string): Promise<Grab> {
  const page = await browser.newPage();
  try {
    const res = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    const status = res?.status() ?? null;
    // Some ORDA pages (Whiteface, Gore) fill in the lift and trail lists with
    // JavaScript, so send the page as the browser finished rendering it, not
    // the HTML the server first sent.
    await settle(page);
    if (isChallenge(await page.title(), await page.content())) {
      // Give a non-interactive check a moment to clear on its own, then give up.
      await page
        .waitForFunction(
          () => !/just a moment|security verification/i.test(document.title),
          null,
          {
            timeout: 20_000,
          },
        )
        .catch(() => {});
      await settle(page);
      const title = await page.title();
      if (isChallenge(title, await page.content()))
        return { status, error: `challenge: ${title}` };
      return { html: await page.content(), status: 200 };
    }
    return { html: await page.content(), status };
  } catch (e) {
    return { status: null, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Waits until the page stops loading data (at most 15 s). */
async function settle(page: Page) {
  await page
    .waitForLoadState("networkidle", { timeout: 15_000 })
    .catch(() => {});
}

async function main() {
  const envFile = join(here, ".env");
  const cfg = readConfig({
    ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {}),
    ...process.env,
  });
  const only = process.argv.slice(2);

  const { targets } = (await call(cfg, { task: "targets" })) as {
    targets: { slug: string; url: string; urls?: string[] }[];
  };
  const todo = only.length
    ? targets.filter((t) => only.includes(t.slug))
    : targets;

  // A visible window: headless Chromium is refused by these sites.
  const browser = await chromium.launch({
    headless: false,
    ...(cfg.browser === "chromium" ? {} : { channel: cfg.browser }),
    args: ["--window-size=900,700"],
  });
  try {
    const pause = () =>
      new Promise((r) => setTimeout(r, cfg.gapSeconds * 1000));
    for (const [i, t] of todo.entries()) {
      if (i > 0) await pause();
      // Most mountains have one page; Vail sites have two (terrain, snow
      // report), loaded one after the other with the same gap.
      const grabs: { url: string; got: Grab }[] = [];
      for (const [j, url] of targetUrls(t).entries()) {
        if (j > 0) await pause();
        const got = await grab(browser, url);
        grabs.push({ url, got });
        if (got.error) break;
      }
      const got = combineGrabs(grabs);
      try {
        const out = (await call(cfg, pushBody(t.slug, got))) as {
          result?: { status?: string; changes?: string[]; error?: string };
        };
        const r = out.result ?? {};
        log(
          t.slug,
          [r.status, got.status, r.changes?.join(", "), r.error]
            .filter((x) => x != null && x !== "")
            .join(" "),
        );
      } catch (e) {
        log(
          t.slug,
          `push failed: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  log("-", `fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
