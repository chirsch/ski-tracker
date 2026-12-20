import Link from "next/link";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out-button";

/** How many people are waiting on an access request (admins only). */
async function pendingRequestCount(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("ski")
    .rpc("list_access_requests");
  if (error) {
    console.error("list_access_requests failed:", error.message);
    return 0;
  }
  return Array.isArray(data) ? data.length : 0;
}

/** Header email and sign-out button. Reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <Link href="/login" className="hover:underline">
          Sign in
        </Link>
        <Link
          href="/signup"
          className="rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 px-3 py-1 font-medium text-white hover:brightness-110"
        >
          Request access
        </Link>
      </div>
    );
  }
  const role = await getSkiRole();
  const waiting = atLeast(role, "admin") ? await pendingRequestCount() : 0;
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      {role && (
        <>
          <Link href="/beta" className="hover:underline">
            Split view
          </Link>
          <Link href="/compare" className="hover:underline">
            Planner
          </Link>
          <Link href="/season" className="hover:underline">
            My season
          </Link>
          <Link href="/friends" className="hover:underline">
            Friends
          </Link>
          <Link href="/challenges" className="hover:underline">
            Challenges
          </Link>
          <Link href="/alerts" className="hover:underline">
            Alerts
          </Link>
        </>
      )}
      {atLeast(role, "admin") && (
        <Link href="/admin" className="hover:underline">
          Admin
          {waiting > 0 && (
            <span
              className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-semibold text-black"
              title={`${waiting} waiting for access`}
            >
              {waiting}
              <span className="sr-only"> waiting for access</span>
            </span>
          )}
        </Link>
      )}
      <span className="hidden text-black/60 sm:inline dark:text-white/60">
        {user.email}
      </span>
      <SignOutButton />
    </div>
  );
}
