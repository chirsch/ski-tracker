"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/user";
import { localDate } from "@/lib/dashboard/format";
import { parseDisplayName } from "@/lib/ski-days/friends";
import { parseSkiDayForm } from "@/lib/ski-days/season";
import { createClient } from "@/lib/supabase/server";

export type SkiDayState =
  | { status: "idle" }
  | { status: "saved"; day: string }
  | { status: "error"; message: string };

function refresh() {
  revalidatePath("/season");
  revalidatePath("/m/[slug]", "page");
}

/**
 * Logs a new ski day, or edits one (when the form has an `id`). RLS limits
 * both to the caller's own rows and to ski members.
 */
export async function saveSkiDay(
  _prev: SkiDayState,
  formData: FormData,
): Promise<SkiDayState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to log ski days." };
  const ski = (await createClient()).schema("ski");

  // "Today" is the mountain's local day; the lookup also checks the mountain exists.
  const mountainId = Number(formData.get("mountain_id"));
  const m = Number.isSafeInteger(mountainId)
    ? await ski
        .from("mountains")
        .select("timezone")
        .eq("id", mountainId)
        .maybeSingle()
    : null;
  if (!m || m.error || !m.data)
    return { status: "error", message: "Unknown mountain." };

  const parsed = parseSkiDayForm(
    formData,
    localDate(new Date(), m.data.timezone),
  );
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const { id, day, rating, note } = parsed.value;
  const fields = { mountain_id: parsed.value.mountainId, day, rating, note };

  const { error, count } = id
    ? await ski
        .from("ski_days")
        .update(fields, { count: "exact" })
        .eq("id", id)
        .eq("user_id", user.id)
    : await ski
        .from("ski_days")
        .insert({ ...fields, user_id: user.id }, { count: "exact" });
  if (error) {
    if (error.code === "23505")
      return {
        status: "error",
        message: "You already logged that day here.",
      };
    console.error("ski day save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save the day." };
  }
  if (id && count === 0)
    return { status: "error", message: "That day is gone. Reload the page." };

  refresh();
  return { status: "saved", day };
}

/** Deletes one of the caller's ski days. */
export async function deleteSkiDay(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const id = String(formData.get("id") ?? "");
  if (!user || !/^[1-9][0-9]{0,15}$/.test(id)) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("ski_days")
    .delete()
    .eq("id", Number(id))
    .eq("user_id", user.id);
  if (error) console.error("ski day delete failed:", error.code, error.message);
  refresh();
}

export type NameState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "error"; message: string };

/** Sets (or, when blank, clears) the caller's display name for friends. */
export async function saveDisplayName(
  _prev: NameState,
  formData: FormData,
): Promise<NameState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in first." };
  const parsed = parseDisplayName(formData.get("display_name"));
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const profiles = (await createClient()).schema("ski").from("profiles");
  const { error } = parsed.name
    ? await profiles.upsert({
        user_id: user.id,
        display_name: parsed.name,
        updated_at: new Date().toISOString(),
      })
    : await profiles.delete().eq("user_id", user.id);
  if (error) {
    console.error("display name save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save your name." };
  }
  revalidatePath("/season");
  return { status: "saved" };
}
