import Link from "next/link";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { getCurrentUser } from "@/lib/auth/user";
import { SignOutButton } from "./sign-out-button";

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
          className="rounded-md bg-[#12304f] px-2.5 py-1 font-medium text-white hover:bg-[#1b4470] dark:bg-sky-200 dark:text-[#12304f] dark:hover:bg-sky-100"
        >
          Create account
        </Link>
      </div>
    );
  }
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
