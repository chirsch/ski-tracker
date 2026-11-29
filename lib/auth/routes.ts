/** Paths anyone can open without signing in. */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/auth/");
}

export const NO_ACCESS_PATH = "/no-access";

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
  if (
    next === "/login" ||
    next.startsWith("/login?") ||
    next.startsWith("/auth/")
  ) {
    return "/";
  }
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

  // Signed in. The callback and sign-out routes always run.
  if (pathname.startsWith("/auth/")) return { action: "continue" };

  const allowed = await hasAccess();

  if (pathname === "/login") {
    return { action: "redirect", to: allowed ? "/" : NO_ACCESS_PATH };
  }
  if (pathname === NO_ACCESS_PATH) {
    return allowed ? { action: "redirect", to: "/" } : { action: "continue" };
  }
  return allowed
    ? { action: "continue" }
    : { action: "redirect", to: NO_ACCESS_PATH };
}
