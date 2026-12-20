"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/user";
import { parseUserId, parseVisibility } from "@/lib/social/friends";
import { createClient } from "@/lib/supabase/server";

export type FriendState =
  | { status: "idle" }
  | { status: "saved"; message: string }
  | { status: "error"; message: string };

function refresh() {
  revalidatePath("/friends");
  revalidatePath("/season");
  revalidatePath("/challenges");
}

/** Sends a friend request; RLS checks the other user is a ski member. */
export async function sendFriendRequest(
  _prev: FriendState,
  formData: FormData,
): Promise<FriendState> {
  const user = await getCurrentUser();
  const other = parseUserId(formData.get("user_id"));
  if (!user) return { status: "error", message: "Sign in first." };
  if (!other || other === user.id)
    return { status: "error", message: "Unknown member." };
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("friendships")
    .insert({ requester: user.id, addressee: other });
  if (error) {
    if (error.code === "23505")
      return {
        status: "error",
        message: "You're already friends or have a request open.",
      };
    console.error("friend request failed:", error.code, error.message);
    return { status: "error", message: "Couldn't send the request." };
  }
  refresh();
  return { status: "saved", message: "Request sent." };
}

/** Accepts a pending request from `user_id`. */
export async function acceptFriendRequest(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const other = parseUserId(formData.get("user_id"));
  if (!user || !other) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("friendships")
    .update({ status: "accepted", responded_at: new Date().toISOString() })
    .eq("requester", other)
    .eq("addressee", user.id)
    .eq("status", "pending");
  if (error) console.error("accept failed:", error.code, error.message);
  refresh();
}

/** Declines or cancels a request, or unfriends: deletes the pair's row. */
export async function removeFriendship(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  const other = parseUserId(formData.get("user_id"));
  if (!user || !other) return;
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("friendships")
    .delete()
    .or(
      `and(requester.eq.${user.id},addressee.eq.${other}),and(requester.eq.${other},addressee.eq.${user.id})`,
    );
  if (error) console.error("unfriend failed:", error.code, error.message);
  refresh();
}

/** Sets who can see the caller's ski days and season stats. */
export async function saveSharing(
  _prev: FriendState,
  formData: FormData,
): Promise<FriendState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in first." };
  const visibility = parseVisibility(formData.get("season_visibility"));
  if (!visibility) return { status: "error", message: "Pick who can see it." };
  const { error } = await (
    await createClient()
  )
    .schema("ski")
    .from("sharing")
    .upsert({
      user_id: user.id,
      season_visibility: visibility,
      updated_at: new Date().toISOString(),
    });
  if (error) {
    console.error("sharing save failed:", error.code, error.message);
    return { status: "error", message: "Couldn't save that." };
  }
  refresh();
  return { status: "saved", message: "Saved." };
}
