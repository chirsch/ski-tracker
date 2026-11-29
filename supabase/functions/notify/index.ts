// `notify` Edge Function: sends snow alerts by email (Resend) and Telegram.
//
//   POST {}                                   send every due delivery (pg_cron via
//                                             ski.run_alerts, x-ingest-secret)
//   POST {"task": "setup_telegram"}           point the bot's webhook here (x-ingest-secret)
//   POST (Telegram webhook)                   /start <code> and /stop from the bot,
//                                             checked by X-Telegram-Bot-Api-Secret-Token
//   POST {"task": "test"}                     a test message to the caller's own
//                                             channels (a ski member's JWT)
//   POST {"task": "unsubscribe", "token": …}  the email unsubscribe link; the token
//                                             is the credential
//
// Secrets (Dashboard → Edge Functions → Secrets): RESEND_API_KEY, ALERTS_FROM
// (e.g. "Ski Tracker <alerts@ski.hirschris.com>"), TELEGRAM_BOT_TOKEN, and
// optionally SITE_URL (default https://ski.hirschris.com).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import {
  handleTelegramUpdate,
  resendSender,
  sameSecret,
  sendDue,
  sendTest,
  telegramCall,
  telegramSender,
  webhookSecret,
  type Senders,
  type TelegramUpdate,
} from "./notify.ts";
import { supabaseStore } from "./store.ts";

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

function senders(fetchFn: typeof fetch): Senders {
  const resendKey = env("RESEND_API_KEY");
  const from = env("ALERTS_FROM");
  const bot = env("TELEGRAM_BOT_TOKEN");
  return {
    email: resendKey && from ? resendSender(fetchFn, resendKey, from) : null,
    telegram: bot ? telegramSender(fetchFn, bot) : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const siteUrl = env("SITE_URL") || "https://ski.hirschris.com";
  const fetchFn = globalThis.fetch.bind(globalThis);

  try {
    const db = serviceClient();
    const store = supabaseStore(db);

    // Telegram webhook: identified by the secret header Telegram echoes back.
    const tgSecret = req.headers.get("x-telegram-bot-api-secret-token");
    if (tgSecret !== null) {
      const bot = env("TELEGRAM_BOT_TOKEN");
      if (!bot || !sameSecret(tgSecret, await webhookSecret(bot))) {
        return json({ error: "forbidden" }, 401);
      }
      const update = (await req.json().catch(() => ({}))) as TelegramUpdate;
      const reply = await handleTelegramUpdate(update, store, siteUrl);
      if (reply) {
        await telegramSender(fetchFn, bot)({ kind: "telegram", ...reply }).catch((e) =>
          console.error("telegram reply failed:", e),
        );
      }
      // Always 200, so Telegram doesn't retry an update we've handled.
      return json({ ok: true });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    // The site's unsubscribe page. The token only switches off its own channel.
    if (body.task === "unsubscribe") {
      const token = typeof body.token === "string" ? body.token : "";
      if (!UUID.test(token)) return json({ ok: false, error: "bad token" }, 400);
      const kind = await store.unsubscribe(token);
      return json({ ok: kind !== null, channel: kind });
    }

    // A test message for the signed-in member who pressed the button.
    if (body.task === "test") {
      const auth = req.headers.get("authorization") ?? "";
      const jwt = auth.match(/^Bearer\s+(\S+)$/i)?.[1];
      if (!jwt) return json({ error: "sign in first" }, 401);
      const { data, error } = await db.auth.getUser(jwt);
      if (error || !data.user) return json({ error: "sign in first" }, 401);
      const { data: member } = await db
        .schema("public")
        .from("app_members")
        .select("user_id")
        .eq("app_id", "ski")
        .eq("user_id", data.user.id)
        .maybeSingle();
      if (!member) return json({ error: "ski members only" }, 403);
      const results = await sendTest(store, senders(fetchFn), siteUrl, {
        id: data.user.id,
        email: data.user.email ?? null,
      });
      return json({ results });
    }

    // Everything else needs the cron secret (Vault ski_ingest_secret).
    const given = req.headers.get("x-ingest-secret");
    if (!given) return json({ error: "forbidden" }, 401);
    const { data: allowed, error } = await db.rpc("ingest_secret_matches", { p_secret: given });
    if (error) return json({ error: `secret check failed: ${error.message}` }, 500);
    if (allowed !== true) return json({ error: "forbidden" }, 401);

    if (body.task === "setup_telegram") {
      const bot = env("TELEGRAM_BOT_TOKEN");
      if (!bot) return json({ error: "set the TELEGRAM_BOT_TOKEN secret first" }, 400);
      const me = (await telegramCall(fetchFn, bot, "getMe", {})) as { username?: string };
      await telegramCall(fetchFn, bot, "setWebhook", {
        url: `${env("SUPABASE_URL").replace(/\/+$/, "")}/functions/v1/notify`,
        secret_token: await webhookSecret(bot),
        allowed_updates: ["message"],
        drop_pending_updates: true,
      });
      return json({ ok: true, bot_username: me.username ?? null });
    }

    const summary = await sendDue(store, senders(fetchFn), siteUrl);
    console.log(JSON.stringify({ task: "send", ...summary }));
    return json(summary);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
