"use server";

import { FunctionsHttpError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { digestToRow, parseDigestForm } from "@/lib/digest/settings";
import {
  parseSettingsForm,
  settingsToRow,
  telegramStartUrl,
} from "@/lib/alerts/settings";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export type AlertsState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; message: string };

const SIGN_IN = { status: "error", message: "Sign in first." } as const;

/** Saves the storm / powder / quiet-hours rules. RLS keeps it to the caller's row. */
export async function saveAlertSettings(
  _prev: AlertsState,
  formData: FormData,
): Promise<AlertsState> {
  const parsed = parseSettingsForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.error };
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;

  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("alert_settings")
    .upsert(
      {
        user_id: user.id,
        ...settingsToRow(parsed.settings),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("alert settings save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save. Try again." };
  }
  revalidatePath("/alerts");
  return { status: "done", message: "Saved." };
}

/**
 * Turns scraper health alerts on or off (`on=1|0`) for an admin. Only the
 * health_enabled column is written, so the snow rules keep their values (or
 * their defaults, for a new row).
 */
export async function setHealthAlerts(
  _prev: AlertsState,
  formData: FormData,
): Promise<AlertsState> {
  const on = formData.get("on") === "1";
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("alert_settings")
    .upsert(
      {
        user_id: user.id,
        health_enabled: on,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("health alerts save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save. Try again." };
  }
  revalidatePath("/alerts");
  return { status: "idle" };
}

/** Turns email alerts on or off (`on=1|0`). They go to the sign-in address. */
export async function setEmailAlerts(
  _prev: AlertsState,
  formData: FormData,
): Promise<AlertsState> {
  const on = formData.get("on") === "1";
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const channels = (await createClient()).schema("ski").from("alert_channels");

  const { data: existing, error: readError } = await channels
    .select("id")
    .eq("user_id", user.id)
    .eq("kind", "email")
    .maybeSingle();
  if (readError) {
    console.error("email channel read failed:", readError.message);
    return { status: "error", message: "Couldn't change email alerts." };
  }
  const { error } = existing
    ? await channels.update({ enabled: on }).eq("id", existing.id)
    : on
      ? await channels.insert({ user_id: user.id, kind: "email" })
      : { error: null };
  if (error) {
    console.error("email channel change failed:", error.code, error.message);
    return { status: "error", message: "Couldn't change email alerts." };
  }
  revalidatePath("/alerts");
  return { status: "idle" };
}

/** Switches Telegram alerts off. Reconnecting goes through the bot again. */
export async function disconnectTelegram(): Promise<AlertsState> {
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("alert_channels")
    .update({ enabled: false })
    .eq("user_id", user.id)
    .eq("kind", "telegram");
  if (error) {
    console.error("telegram off failed:", error.code, error.message);
    return { status: "error", message: "Couldn't turn Telegram alerts off." };
  }
  revalidatePath("/alerts");
  return { status: "idle" };
}

/**
 * Makes a one-time code and sends the user to the bot, which links the chat
 * when they press Start. The code expires after an hour.
 */
export async function connectTelegram(): Promise<AlertsState> {
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  if (!bot)
    return { status: "error", message: "Telegram alerts aren't set up yet." };
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;

  const { data, error } = await (
    await createClient()
  )
    .schema("ski")
    .from("telegram_link_tokens")
    .insert({ user_id: user.id })
    .select("token")
    .single();
  if (error || !data) {
    console.error("telegram link code failed:", error?.code, error?.message);
    return {
      status: "error",
      message: "Couldn't start the Telegram link. Try again.",
    };
  }
  redirect(telegramStartUrl(bot, data.token));
}

/** Sends a test message to each enabled channel, through the notify function. */
export async function sendTestAlert(): Promise<AlertsState> {
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const { data, error } = await (
    await createClient()
  ).functions.invoke("notify", {
    method: "POST",
    body: { task: "test" },
  });
  if (error) {
    const status =
      error instanceof FunctionsHttpError
        ? (error.context as Response).status
        : null;
    console.error("test alert failed:", status, error.message);
    return {
      status: "error",
      message:
        status === 404
          ? "Alerts aren't deployed yet."
          : "Couldn't send a test. Try again later.",
    };
  }
  const results =
    (data as { results?: { channel: string; ok: boolean; error?: string }[] })
      ?.results ?? [];
  if (!results.length)
    return { status: "error", message: "Turn on email or Telegram first." };
  const sentTo = results
    .filter((r) => r.ok)
    .map((r) => (r.channel === "email" ? "email" : "Telegram"));
  const failed = results.filter((r) => !r.ok);
  if (!failed.length)
    return { status: "done", message: `Test sent by ${sentTo.join(" and ")}.` };
  console.error("test alert channel errors:", JSON.stringify(failed));
  return {
    status: "error",
    message: `${sentTo.length ? `Sent by ${sentTo.join(" and ")}, but ` : ""}${failed
      .map((r) => (r.channel === "email" ? "email" : "Telegram"))
      .join(" and ")} failed. If it keeps failing, tell Chris.`,
  };
}

/** Saves the morning digest choices. RLS keeps it to the caller's row. */
export async function saveDigestSettings(
  _prev: AlertsState,
  formData: FormData,
): Promise<AlertsState> {
  const parsed = parseDigestForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.error };
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;

  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("digest_settings")
    .upsert(
      {
        user_id: user.id,
        ...digestToRow(parsed.settings),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("digest settings save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save. Try again." };
  }
  revalidatePath("/alerts");
  return {
    status: "done",
    message: parsed.settings.enabled ? "Saved. The digest is on." : "Saved.",
  };
}

/** Emails today's digest to the caller right now, through the digest function. */
export async function sendTestDigest(): Promise<AlertsState> {
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const { data, error } = await (
    await createClient()
  ).functions.invoke("digest", {
    method: "POST",
    body: { task: "test" },
  });
  if (error) {
    const status =
      error instanceof FunctionsHttpError
        ? (error.context as Response).status
        : null;
    console.error("test digest failed:", status, error.message);
    return {
      status: "error",
      message:
        status === 404
          ? "The digest isn't deployed yet."
          : "Couldn't send it. Try again later.",
    };
  }
  if ((data as { ok?: boolean } | null)?.ok !== true)
    return { status: "error", message: "Couldn't send it. Try again later." };
  return { status: "done", message: `Sent to ${user.email ?? "your email"}.` };
}
