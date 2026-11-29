"use server";

import { parseUnsubscribeToken } from "@/lib/alerts/settings";
import { supabaseEnv } from "@/lib/supabase/env";

export type UnsubscribeState =
  | { status: "idle" }
  | { status: "done"; channel: string }
  | { status: "error"; message: string };

/**
 * Switches off the one channel the token belongs to. The notify function does
 * it with the service role, so it works without signing in.
 */
export async function unsubscribe(
  _prev: UnsubscribeState,
  formData: FormData,
): Promise<UnsubscribeState> {
  const token = parseUnsubscribeToken(formData.get("token"));
  if (!token)
    return { status: "error", message: "This unsubscribe link isn't valid." };
  const { url, anonKey } = supabaseEnv();
  try {
    const res = await fetch(`${url}/functions/v1/notify`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: anonKey },
      body: JSON.stringify({ task: "unsubscribe", token }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      channel?: string;
    };
    if (res.ok && body.ok)
      return { status: "done", channel: body.channel ?? "email" };
    if (res.ok)
      return { status: "error", message: "This unsubscribe link isn't valid." };
    console.error("unsubscribe failed:", res.status);
  } catch (e) {
    console.error("unsubscribe failed:", e);
  }
  return {
    status: "error",
    message: "Couldn't unsubscribe right now. Try again later.",
  };
}
