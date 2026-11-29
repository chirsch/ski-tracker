// Supabase-backed Store for the notify function. Uses the service role, which
// bypasses RLS; it only ever runs inside the Edge Function.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClaimedDelivery } from "./messages.ts";
import type { Store } from "./notify.ts";

// deno-lint-ignore no-explicit-any
type Client = SupabaseClient<any, "ski">;

function check<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

export function supabaseStore(db: Client): Store {
  return {
    async claim() {
      const rows = check(await db.rpc("claim_due_deliveries", { p_limit: 200 }), "claim");
      return (rows ?? []) as ClaimedDelivery[];
    },
    async finish(ids, ok, error) {
      if (!ids.length) return;
      check(
        await db.rpc("finish_deliveries", { p_ids: ids, p_ok: ok, p_error: error ?? null }),
        "finish",
      );
    },
    async skip(ids, reason) {
      if (!ids.length) return;
      check(
        await db
          .from("alert_deliveries")
          .update({ status: "skipped", error: reason.slice(0, 500) })
          .in("id", ids),
        "skip",
      );
    },
    async linkTelegram(token, chatId) {
      const r = check(
        await db.rpc("link_telegram", { p_token: token, p_chat_id: chatId }),
        "link",
      );
      return r === "linked" || r === "expired" ? r : "unknown";
    },
    async disableTelegram(chatId) {
      const rows = check(
        await db
          .from("alert_channels")
          .update({ enabled: false })
          .eq("kind", "telegram")
          .eq("target", chatId)
          .eq("enabled", true)
          .select("id"),
        "stop",
      );
      return rows?.length ?? 0;
    },
    async unsubscribe(token) {
      const r = check(await db.rpc("unsubscribe_alerts", { p_token: token }), "unsubscribe");
      return typeof r === "string" ? r : null;
    },
    async channelsFor(userId) {
      const rows = check(
        await db
          .from("alert_channels")
          .select("kind, target, unsubscribe_token")
          .eq("user_id", userId)
          .eq("enabled", true)
          .order("kind"),
        "channels",
      );
      return (rows ?? []) as Awaited<ReturnType<Store["channelsFor"]>>;
    },
  };
}
