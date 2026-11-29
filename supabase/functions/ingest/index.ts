// `ingest` Edge Function (T5). Called hourly by pg_cron (ski.invoke_ingest)
// with the `x-ingest-secret` header; a call without the right secret is
// rejected before anything is fetched or written.
//
//   POST /functions/v1/ingest                       ingest every active mountain
//   POST /functions/v1/ingest?archive_only=1        only save the raw HTML
//   POST /functions/v1/ingest?slug=gore             one mountain (repeatable)
//   POST /functions/v1/ingest  {"task": "prune"}    delete raw HTML > 60 days old
//   POST /functions/v1/ingest  {"conditions": false} weather only (the hourly cron)
//   POST /functions/v1/ingest  {"task": "targets"}  mountains for the collector
//   POST /functions/v1/ingest  {"task": "push", "slug": "gore", "html": "..."}
//                                                   a page the home collector fetched
//
// The one exception to the secret is a dry run for the admin page (T9):
//   POST /functions/v1/ingest?mountain=gore&dry=1   with a ski admin's JWT
// It fetches and parses that mountain and writes nothing.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { pageUrls, type SkiDatabase } from "@ski/core";
import { dryRun, ingestAll, ingestPushed, pruneRaw } from "./ingest.ts";
import { supabaseStore } from "./store.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type, x-ingest-secret",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json", ...CORS },
  });

const env = (name: string) => Deno.env.get(name) ?? "";

function serviceClient() {
  const key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("no service key in the environment");
  return createClient<SkiDatabase, "ski">(env("SUPABASE_URL"), key, {
    db: { schema: "ski" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** True when the bearer token belongs to a ski admin, checked as that user. */
async function isSkiAdmin(authorization: string): Promise<boolean> {
  const anon = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY");
  const user = createClient(env("SUPABASE_URL"), anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await user.rpc("has_app_access", {
    p_app: "ski",
    p_min_role: "admin",
  });
  return !error && data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const url = new URL(req.url);
  const dry = ["1", "true"].includes(url.searchParams.get("dry") ?? "");
  const started = Date.now();

  try {
    const db = serviceClient();
    const store = supabaseStore(db);
    const fetchFn = globalThis.fetch.bind(globalThis);

    if (dry) {
      const auth = req.headers.get("authorization") ?? "";
      if (!/^Bearer\s+\S+/i.test(auth)) return json({ error: "sign in first" }, 401);
      if (!(await isSkiAdmin(auth))) return json({ error: "ski admins only" }, 403);
      const slug = url.searchParams.get("mountain") ?? url.searchParams.get("slug");
      if (!slug) return json({ error: "pass ?mountain=<slug>" }, 400);
      const m = await store.mountainBySlug(slug);
      if (!m) return json({ error: `no mountain ${slug}` }, 404);
      return json({ dry: true, ...(await dryRun(fetchFn, m)), ms: Date.now() - started });
    }

    // Everything else needs the cron secret, kept in Vault (ski_ingest_secret)
    // and compared in Postgres.
    const given = req.headers.get("x-ingest-secret");
    if (!given) return json({ error: "forbidden" }, 401);
    const { data: allowed, error } = await db.rpc("ingest_secret_matches", {
      p_secret: given,
    });
    if (error) return json({ error: `secret check failed: ${error.message}` }, 500);
    if (allowed !== true) return json({ error: "forbidden" }, 401);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const deps = { store, fetch: fetchFn };
    if (body?.task === "prune") {
      const out = await pruneRaw(deps);
      console.log(JSON.stringify({ task: "prune", ...out }));
      return json({ task: "prune", ...out, ms: Date.now() - started });
    }
    if (body?.task === "targets") {
      const mountains = await store.activeMountains();
      return json({
        // `url` is the first page, kept for collectors that predate `urls`.
        targets: mountains.map((m) => ({
          slug: m.slug,
          url: m.conditions_url,
          urls: pageUrls(m),
        })),
      });
    }
    if (body?.task === "push") {
      const slug = typeof body.slug === "string" ? body.slug : "";
      const m = slug ? await store.mountainBySlug(slug) : null;
      if (!m) return json({ error: `no mountain ${slug || "(missing slug)"}` }, 404);
      const result = await ingestPushed(deps, m, {
        slug,
        html: typeof body.html === "string" ? body.html : undefined,
        httpStatus: typeof body.http_status === "number" ? body.http_status : null,
        error: typeof body.error === "string" ? body.error.slice(0, 500) : undefined,
      });
      console.log(JSON.stringify({ task: "push", ...result }));
      return json({ task: "push", result, ms: Date.now() - started });
    }
    const archiveOnly = ["1", "true"].includes(url.searchParams.get("archive_only") ?? "");
    const results = await ingestAll(deps, {
      archiveOnly,
      slugs: url.searchParams.getAll("slug"),
      conditions: body?.conditions !== false,
    });
    // One log line per mountain, visible in the function's logs.
    for (const r of results) console.log(JSON.stringify(r));
    return json({ archiveOnly, results, ms: Date.now() - started });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
