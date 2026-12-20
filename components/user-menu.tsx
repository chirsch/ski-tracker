import Link from "next/link";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { AppNav, type NavItem } from "./app-nav";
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

/** The main pages: header links on wide screens, the tab bar on phones. */
const PRIMARY: NavItem[] = [
  { href: "/", label: "Mountains", icon: "mountains" },
  { href: "/compare", label: "Planner", icon: "planner" },
  { href: "/season", label: "My season", short: "Season", icon: "season" },
  { href: "/friends", label: "Friends", icon: "friends" },
];

/**
 * The header's navigation, or Sign in / Request access when signed out.
 * Reads the session, so render it inside <Suspense>.
 */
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
          Request access
        </Link>
      </div>
    );
  }
  const role = await getSkiRole();
  if (!role) {
    // Signed in without access to Ski Tracker yet: nothing to navigate to.
    return (
      <div className="flex items-center gap-3 text-sm">
        <span className="hidden text-black/60 sm:inline dark:text-white/60">
          {user.email}
        </span>
        <SignOutButton />
      </div>
    );
  }
  const waiting = atLeast(role, "admin") ? await pendingRequestCount() : 0;
  const secondary: NavItem[] = [
    { href: "/challenges", label: "Challenges", icon: "challenges" },
    { href: "/alerts", label: "Alerts", icon: "alerts" },
  ];
  if (atLeast(role, "admin")) {
    secondary.push({
      href: "/admin",
      label: "Admin",
      icon: "admin",
      badge: waiting,
    });
  }
  return (
    <AppNav email={user.email ?? ""} primary={PRIMARY} secondary={secondary} />
  );
}
