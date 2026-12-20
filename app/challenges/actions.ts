"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/user";
import { localDate } from "@/lib/dashboard/format";
import { parseChallengeForm } from "@/lib/social/challenges";
import { parseUserId } from "@/lib/social/friends";
import { createClient } from "@/lib/supabase/server";

const HOME_TIME_ZONE = "America/New_York";

export type ChallengeState =
  { status: "idle" } | { status: "error"; message: string };

function parseId(value: FormDataEntryValue | null): number | null {
  const s = String(value ?? "");
  return /^[1-9][0-9]{0,15}$/.test(s) ? Number(s) : null;
}

function refresh(id?: number) {
  revalidatePath("/challenges");
  if (id) revalidatePath(`/challenges/${id}`);
}

/** Starts a challenge and invites the chosen friends (RLS: friends only). */
export async function createChallenge(
  _prev: ChallengeState,
  formData: FormData,
): Promise<ChallengeState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in first." };
  const parsed = parseChallengeForm(
    formData,
    localDate(new Date(), HOME_TIME_ZONE),
  );
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const v = parsed.value;
  const ski = (await createClient()).schema("ski");
  const { data, error } = await ski
    .from("challenges")
    .insert({
      created_by: user.id,
      title: v.title,
      metric: v.metric,
      mountain_id: v.mountainId,
      starts_on: v.startsOn,
      ends_on: v.endsOn,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("challenge create failed:", error?.code, error?.message);
    return { status: "error", message: "Couldn't start the challenge." };
  }
  if (v.invite.length) {
    const inv = await ski
      .from("challenge_players")
      .insert(v.invite.map((u) => ({ challenge_id: data.id, user_id: u })));
    if (inv.error)
      console.error(
        "challenge invites failed:",
        inv.error.code,
        inv.error.message,
      );
  }
  refresh();
  redirect(`/challenges/${data.id}`);
}

/** Invites more friends to a challenge the caller created. */
export async function inviteToChallenge(formData: FormData): Promise<void> {
  const id = parseId(formData.get("challenge_id"));
  const users = formData
    .getAll("invite")
    .map((v) => parseUserId(v))
    .filter((v): v is string => v !== null);
  if (!id || !users.length) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("challenge_players")
    .upsert(
      users.map((u) => ({ challenge_id: id, user_id: u })),
      { onConflict: "challenge_id,user_id", ignoreDuplicates: true },
    );
  if (error) console.error("invite failed:", error.code, error.message);
  refresh(id);
}

/** Accepts (`answer=accepted`) or declines an invite for the caller. */
export async function answerChallenge(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const id = parseId(formData.get("challenge_id"));
  const answer = formData.get("answer");
  if (!user || !id || (answer !== "accepted" && answer !== "declined")) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("challenge_players")
    .update({ status: answer, responded_at: new Date().toISOString() })
    .eq("challenge_id", id)
    .eq("user_id", user.id);
  if (error) console.error("answer failed:", error.code, error.message);
  refresh(id);
}

/** Leaves a challenge, or (creator) removes a player. */
export async function removePlayer(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const id = parseId(formData.get("challenge_id"));
  const who = parseUserId(formData.get("user_id")) ?? user?.id;
  if (!user || !id || !who) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("challenge_players")
    .delete()
    .eq("challenge_id", id)
    .eq("user_id", who);
  if (error) console.error("leave failed:", error.code, error.message);
  refresh(id);
  if (who === user.id) redirect("/challenges");
}

/** Deletes a challenge the caller created. */
export async function deleteChallenge(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const id = parseId(formData.get("challenge_id"));
  if (!user || !id) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("challenges")
    .delete()
    .eq("id", id)
    .eq("created_by", user.id);
  if (error)
    console.error("challenge delete failed:", error.code, error.message);
  refresh(id);
  redirect("/challenges");
}
