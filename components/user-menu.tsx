import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { getCurrentUser } from "@/lib/auth/user";

/** Header email and sign-out button. Reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const role = await getSkiRole();
  return (
    <div className="flex items-center gap-3 text-sm">
      {role && (
        <>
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
      <span className="text-black/60 dark:text-white/60">{user.email}</span>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-md border border-black/20 px-2 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
