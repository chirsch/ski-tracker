// `ingest` Edge Function (T5). Called hourly by pg_cron (ski.invoke_ingest)
// with the `x-ingest-secret` header; a call without the right secret is
// rejected before anything is fetched or written.
//
//   POST /functions/v1/ingest                       ingest every active mountain
//   POST /functions/v1/ingest?archive_only=1        only save the raw HTML
//   POST /functions/v1/ingest?slug=gore             one mountain (repeatable)
//   POST /functions/v1/ingest  {"task": "prune"}    delete raw HTML > 60 days old
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import type { SkiDatabase } from "@ski/core";
import { ingestAll, pruneRaw } from "./ingest.ts";
import { supabaseStore } from "./store.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json" },
  });

Deno.serve(async (req) => {
  const given = req.headers.get("x-ingest-secret");
  if (!given) return json({ error: "forbidden" }, 401);

  const key =
    Deno.env.get("SUPABASE_SECRET_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) return json({ error: "no service key in the environment" }, 500);
  const db = createClient<SkiDatabase, "ski">(Deno.env.get("SUPABASE_URL")!, key, {
    db: { schema: "ski" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // The secret is kept in Vault (ski_ingest_secret) and compared in Postgres.
  const { data: allowed, error } = await db.rpc("ingest_secret_matches", { p_secret: given });
  if (error) return json({ error: `secret check failed: ${error.message}` }, 500);
  if (allowed !== true) return json({ error: "forbidden" }, 401);
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const url = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const deps = { store: supabaseStore(db), fetch: globalThis.fetch.bind(globalThis) };

  const started = Date.now();
  try {
    if (body?.task === "prune") {
      const out = await pruneRaw(deps);
      console.log(JSON.stringify({ task: "prune", ...out }));
      return json({ task: "prune", ...out, ms: Date.now() - started });
    }
    const archiveOnly = ["1", "true"].includes(url.searchParams.get("archive_only") ?? "");
    const results = await ingestAll(deps, {
      archiveOnly,
      slugs: url.searchParams.getAll("slug"),
    });
    // One log line per mountain, visible in the function's logs.
    for (const r of results) console.log(JSON.stringify(r));
    return json({ archiveOnly, results, ms: Date.now() - started });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
