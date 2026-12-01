import "server-only";
import type { MountainGroup } from "@/lib/dashboard/filter";
import { createClient } from "@/lib/supabase/server";

interface GroupRow {
  slug: string;
  name: string;
  kind: string;
  mountain_group_members: { mountain_id: number }[];
}

/**
 * Mountain groups (season passes and the like) with their mountain ids, in
 * display order, or null when they can't be read (for example before the
 * groups migration is applied).
 */
export async function loadMountainGroups(): Promise<MountainGroup[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("ski")
    .from("mountain_groups")
    .select("slug, name, kind, mountain_group_members(mountain_id)")
    .order("sort")
    .order("name");
  if (error) {
    console.error("mountain_groups failed:", error.message);
    return null;
  }
  return (data as GroupRow[]).map((g) => ({
    slug: g.slug,
    name: g.name,
    kind: g.kind,
    mountainIds: new Set(g.mountain_group_members.map((r) => r.mountain_id)),
  }));
}
