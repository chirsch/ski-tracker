import Link from "next/link";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { getCurrentUser } from "@/lib/auth/user";
import { SignOutButton } from "./sign-out-button";

/** Header email and sign-out button. Reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const role = await getSkiRole();
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      {role && (
        <>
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
        </Link>
      )}
      <span className="hidden text-black/60 sm:inline dark:text-white/60">
        {user.email}
      </span>
      <SignOutButton />
    </div>
  );
}
