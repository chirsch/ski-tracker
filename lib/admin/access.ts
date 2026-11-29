import "server-only";
import { cache } from "react";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/user";
import { APP_ID } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "owner" | "admin" | "member";

const RANK: Record<AppRole, number> = { owner: 3, admin: 2, member: 1 };

export function atLeast(role: AppRole | null, min: AppRole): boolean {
  return role !== null && RANK[role] >= RANK[min];
}

/** The signed-in user's role in Ski Tracker, or null. One query per request. */
export const getSkiRole = cache(async (): Promise<AppRole | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_members")
    .select("role")
    .eq("app_id", APP_ID)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("app_members lookup failed:", error.message);
    return null;
  }
  return (data?.role as AppRole | undefined) ?? null;
});

export type AdminContext = {
  user: CurrentUser;
  role: AppRole;
  supabase: Awaited<ReturnType<typeof createClient>>;
};

/**
 * The admin's user, role and Supabase client, or null when the caller isn't a
 * Ski Tracker admin. This is a friendly check; RLS refuses non-admin writes.
 */
export async function getAdminContext(): Promise<AdminContext | null> {
  const user = await getCurrentUser();
  const role = await getSkiRole();
  if (!user || !role || !atLeast(role, "admin")) return null;
  return { user, role, supabase: await createClient() };
}
