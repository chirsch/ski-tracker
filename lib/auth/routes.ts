/** Sign-in pages. Anyone can open them; signed-in users are moved on. */
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

/** Checked here for a quick message; Supabase enforces its own policy too. */
export const MIN_PASSWORD_LENGTH = 8;

export const NO_ACCESS_PATH = "/no-access";
/** Where a password-reset link lands. Needs a session, but not app access. */
export const RESET_PASSWORD_PATH = "/reset-password";
/** An alert email's unsubscribe link. Works signed in or out. */
export const UNSUBSCRIBE_PATH = "/unsubscribe";
/** The morning digest's unsubscribe link. Works signed in or out. */
export const DIGEST_UNSUBSCRIBE_PATH = "/unsubscribe/digest";
/** Admin pages. Only app admins (and owners) may open them. */
export const ADMIN_PATH = "/admin";
/** The public landing page. Signed-out visitors to / are sent here. */
export const WELCOME_PATH = "/welcome";

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}

function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.includes(pathname);
}

/** Paths anyone can open without signing in. */
export function isPublicPath(pathname: string): boolean {
  return (
    isAuthPage(pathname) ||
    pathname.startsWith("/auth/") ||
    pathname === UNSUBSCRIBE_PATH ||
    pathname === DIGEST_UNSUBSCRIBE_PATH ||
    pathname === WELCOME_PATH
  );
}

/**
 * Turns a user-supplied `next` value into a same-site path, so a login link
 * can't bounce the user to another site.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\")
  ) {
    return "/";
  }
  // Block control characters, which some browsers strip ("/\t/evil.com").
  if (/[\u0000-\u001f]/.test(next)) return "/";
  const path = next.split(/[?#]/, 1)[0];
  if (isAuthPage(path) || path.startsWith("/auth/")) return "/";
  return next;
}

export type GateDecision =
  { action: "continue" } | { action: "redirect"; to: string };

/**
 * Decides where a request goes. `hasAccess` and `isAdmin` are only called when
 * the answer depends on them, because each costs a database round trip.
 */
export async function decideGate(opts: {
  pathname: string;
  search: string;
  signedIn: boolean;
  hasAccess: () => Promise<boolean>;
  isAdmin: () => Promise<boolean>;
}): Promise<GateDecision> {
  const { pathname, search, signedIn, hasAccess, isAdmin } = opts;

  if (!signedIn) {
    if (isPublicPath(pathname)) return { action: "continue" };
    // The home page is the dashboard, which needs an account. A signed-out
    // visitor gets the landing page instead, which says what the app does.
    if (pathname === "/") return { action: "redirect", to: WELCOME_PATH };
    const next = safeNextPath(pathname + search);
    const to =
      next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
    return { action: "redirect", to };
  }

  // Signed in. The callback and sign-out routes always run, and anyone with a
  // login (a Mixtionary user, say) may set a new password.
  if (
    pathname.startsWith("/auth/") ||
    pathname === RESET_PASSWORD_PATH ||
    pathname === UNSUBSCRIBE_PATH ||
    pathname === DIGEST_UNSUBSCRIBE_PATH ||
    pathname === WELCOME_PATH
  ) {
    return { action: "continue" };
  }

  const allowed = await hasAccess();

  if (isAuthPage(pathname)) {
    return { action: "redirect", to: allowed ? "/" : NO_ACCESS_PATH };
  }
  if (pathname === NO_ACCESS_PATH) {
    return allowed ? { action: "redirect", to: "/" } : { action: "continue" };
  }
  if (!allowed) return { action: "redirect", to: NO_ACCESS_PATH };
  // Members who aren't admins are sent home. The admin page checks again,
  // and RLS refuses their writes regardless.
  if (isAdminPath(pathname) && !(await isAdmin())) {
    return { action: "redirect", to: "/" };
  }
  return { action: "continue" };
}
