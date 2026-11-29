import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user's followed mountain ids, or null when they can't be read
 * (for example before the follows migration is applied). RLS returns only the
 * caller's own rows.
 */
export async function loadFollowedIds(): Promise<Set<number> | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("ski")
    .from("follows")
    .select("mountain_id");
  if (error) {
    console.error("follows failed:", error.message);
    return null;
  }
  return new Set(data.map((r) => r.mountain_id));
}
