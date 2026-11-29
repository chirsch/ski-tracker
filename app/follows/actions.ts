"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/user";
import { parseMountainId } from "@/lib/follows/view";
import { createClient } from "@/lib/supabase/server";

export type FollowState =
  { status: "idle" } | { status: "error"; message: string };

/**
 * Follows (`follow=1`) or unfollows (`follow=0`) one mountain for the
 * signed-in user. RLS limits it to the caller's own rows and to ski members.
 */
export async function setFollow(
  _prev: FollowState,
  formData: FormData,
): Promise<FollowState> {
  const mountainId = parseMountainId(formData.get("mountain_id"));
  const follow = formData.get("follow") === "1";
  if (mountainId === null)
    return { status: "error", message: "Unknown mountain." };

  const user = await getCurrentUser();
  if (!user)
    return { status: "error", message: "Sign in to follow mountains." };

  const follows = (await createClient()).schema("ski").from("follows");
  const { error } = follow
    ? await follows.upsert(
        { user_id: user.id, mountain_id: mountainId },
        { onConflict: "user_id,mountain_id", ignoreDuplicates: true },
      )
    : await follows
        .delete()
        .eq("user_id", user.id)
        .eq("mountain_id", mountainId);
  if (error) {
    console.error("follow change failed:", error.code, error.message);
    return {
      status: "error",
      message: follow ? "Couldn't follow." : "Couldn't unfollow.",
    };
  }

  revalidatePath("/");
  revalidatePath("/m/[slug]", "page");
  return { status: "idle" };
}
