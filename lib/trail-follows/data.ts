import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user's followed trails on one mountain, oldest first, or null
 * when they can't be read (for example before the trail follows migration is
 * applied). RLS returns only the caller's own rows.
 */
export async function loadTrailFollows(
  mountainId: number,
): Promise<{ trail_key: string; trail_name: string }[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("ski")
    .from("trail_follows")
    .select("trail_key, trail_name")
    .eq("mountain_id", mountainId)
    .order("created_at");
  if (error) {
    console.error("trail follows failed:", error.message);
    return null;
  }
  return data;
}
