"use server";

import { parseUnsubscribeToken } from "@/lib/alerts/settings";
import { supabaseEnv } from "@/lib/supabase/env";

export type DigestUnsubscribeState =
  | { status: "idle" }
  | { status: "done" }
  | { status: "error"; message: string };

/**
 * Turns off the morning digest the token belongs to. The digest function does
 * it with the service role, so it works without signing in.
 */
export async function unsubscribeDigest(
  _prev: DigestUnsubscribeState,
  formData: FormData,
): Promise<DigestUnsubscribeState> {
  const token = parseUnsubscribeToken(formData.get("token"));
  if (!token)
    return { status: "error", message: "This unsubscribe link isn't valid." };
  const { url, anonKey } = supabaseEnv();
  try {
    const res = await fetch(`${url}/functions/v1/digest`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: anonKey },
      body: JSON.stringify({ task: "unsubscribe", token }),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
    if (res.ok && body.ok) return { status: "done" };
    if (res.ok)
      return { status: "error", message: "This unsubscribe link isn't valid." };
    console.error("digest unsubscribe failed:", res.status);
  } catch (e) {
    console.error("digest unsubscribe failed:", e);
  }
  return {
    status: "error",
    message: "Couldn't unsubscribe right now. Try again later.",
  };
}
