/** Sign-in pages. Anyone can open them; signed-in users are moved on. */
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

/** Checked here for a quick message; Supabase enforces its own policy too. */
export const MIN_PASSWORD_LENGTH = 8;

export const NO_ACCESS_PATH = "/no-access";
/** Where a password-reset link lands. Needs a session, but not app access. */
export const RESET_PASSWORD_PATH = "/reset-password";

function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.includes(pathname);
}

/** Paths anyone can open without signing in. */
export function isPublicPath(pathname: string): boolean {
  return isAuthPage(pathname) || pathname.startsWith("/auth/");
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
 * Decides where a request goes. `hasAccess` is only called when the answer
 * depends on it, because it costs a database round trip.
 */
export async function decideGate(opts: {
  pathname: string;
  search: string;
  signedIn: boolean;
  hasAccess: () => Promise<boolean>;
}): Promise<GateDecision> {
  const { pathname, search, signedIn, hasAccess } = opts;

  if (!signedIn) {
    if (isPublicPath(pathname)) return { action: "continue" };
    const next = safeNextPath(pathname + search);
    const to =
      next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
    return { action: "redirect", to };
  }

  // Signed in. The callback and sign-out routes always run, and anyone with a
  // login (a Mixtionary user, say) may set a new password.
  if (pathname.startsWith("/auth/") || pathname === RESET_PASSWORD_PATH) {
    return { action: "continue" };
  }

  const allowed = await hasAccess();

  if (isAuthPage(pathname)) {
    return { action: "redirect", to: allowed ? "/" : NO_ACCESS_PATH };
  }
  if (pathname === NO_ACCESS_PATH) {
    return allowed ? { action: "redirect", to: "/" } : { action: "continue" };
  }
  return allowed
    ? { action: "continue" }
    : { action: "redirect", to: NO_ACCESS_PATH };
}
