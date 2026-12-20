// `digest` Edge Function: the opt-in morning digest email (issue #46).
//
//   POST {}                                   send every due digest (pg_cron via
//                                             ski.run_digest, x-ingest-secret)
//   POST {"task": "test"}                     today's digest to the caller now (a
//                                             ski member's JWT)
//   POST {"task": "unsubscribe", "token": …}  the email's unsubscribe link; the
//                                             token is the credential
//
// Uses the notify function's secrets: RESEND_API_KEY, ALERTS_FROM and
// optionally SITE_URL (default https://ski.hirschris.com).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { resendSender } from "../notify/notify.ts";
import { sendDueDigests, sendTestDigest } from "./run.ts";
import { supabaseDigestStore } from "./store.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, x-ingest-secret",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json", ...CORS },
  });

const env = (name: string) => Deno.env.get(name) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serviceClient() {
  const key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("no service key in the environment");
  return createClient(env("SUPABASE_URL"), key, {
    db: { schema: "ski" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const siteUrl = env("SITE_URL") || "https://ski.hirschris.com";
  const fetchFn = globalThis.fetch.bind(globalThis);

  try {
    const db = serviceClient();
    const store = supabaseDigestStore(db);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    // The site's digest unsubscribe page. The token only switches off the digest.
    if (body.task === "unsubscribe") {
      const token = typeof body.token === "string" ? body.token : "";
      if (!UUID.test(token)) return json({ ok: false, error: "bad token" }, 400);
      return json({ ok: await store.unsubscribe(token) });
    }

    const resendKey = env("RESEND_API_KEY");
    const from = env("ALERTS_FROM");
    if (!resendKey || !from) return json({ error: "email is not set up (RESEND_API_KEY, ALERTS_FROM)" }, 503);
    const send = resendSender(fetchFn, resendKey, from);

    // "Send me one now" for the signed-in member.
    if (body.task === "test") {
      const auth = req.headers.get("authorization") ?? "";
      const jwt = auth.match(/^Bearer\s+(\S+)$/i)?.[1];
      if (!jwt) return json({ error: "sign in first" }, 401);
      const { data, error } = await db.auth.getUser(jwt);
      if (error || !data.user) return json({ error: "sign in first" }, 401);
      // digest_for_user only returns ski members.
      const result = await sendTestDigest(store, send, siteUrl, data.user.id);
      return json(result, result.ok ? 200 : 400);
    }

    // Everything else needs the cron secret (Vault ski_ingest_secret).
    const given = req.headers.get("x-ingest-secret");
    if (!given) return json({ error: "forbidden" }, 401);
    const { data: allowed, error } = await db.rpc("ingest_secret_matches", { p_secret: given });
    if (error) return json({ error: `secret check failed: ${error.message}` }, 500);
    if (allowed !== true) return json({ error: "forbidden" }, 401);

    const summary = await sendDueDigests(store, send, siteUrl);
    console.log(JSON.stringify({ task: "digest", ...summary }));
    return json(summary);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
