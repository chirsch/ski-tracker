"use server";

import { revalidatePath } from "next/cache";
import { trailKey } from "@ski/core";
import { getCurrentUser } from "@/lib/auth/user";
import { parseMountainId } from "@/lib/follows/view";
import { parseTrailName } from "@/lib/trail-follows/view";
import { createClient } from "@/lib/supabase/server";

export type TrailFollowState =
  { status: "idle" } | { status: "error"; message: string };

/**
 * Follows (`follow=1`) or unfollows (`follow=0`) one trail for the signed-in
 * user. The database keys a trail by its normalised name, the same as
 * `trailKey`. RLS limits it to the caller's own rows and to ski members.
 */
export async function setTrailFollow(
  _prev: TrailFollowState,
  formData: FormData,
): Promise<TrailFollowState> {
  const mountainId = parseMountainId(formData.get("mountain_id"));
  const name = parseTrailName(formData.get("trail_name"));
  const follow = formData.get("follow") === "1";
  if (mountainId === null || name === null)
    return { status: "error", message: "Unknown trail." };

  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to follow trails." };

  const follows = (await createClient()).schema("ski").from("trail_follows");
  const { error } = follow
    ? await follows.upsert(
        { user_id: user.id, mountain_id: mountainId, trail_name: name },
        {
          onConflict: "user_id,mountain_id,trail_key",
          ignoreDuplicates: true,
        },
      )
    : await follows
        .delete()
        .eq("user_id", user.id)
        .eq("mountain_id", mountainId)
        .eq("trail_key", trailKey(name));
  if (error) {
    console.error("trail follow change failed:", error.code, error.message);
    return {
      status: "error",
      message: follow ? "Couldn't follow." : "Couldn't unfollow.",
    };
  }

  revalidatePath("/m/[slug]", "page");
  return { status: "idle" };
}
