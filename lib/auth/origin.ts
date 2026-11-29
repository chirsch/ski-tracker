import "server-only";
import { headers } from "next/headers";

/**
 * This site's origin, from the request. Email links must point here: the
 * shared Supabase project's Site URL belongs to Mixtionary, so any email sent
 * without an explicit redirect lands there.
 */
export async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const proto =
      h.get("x-forwarded-proto") ??
      (host.startsWith("localhost") || host.startsWith("127.")
        ? "http"
        : "https");
    return `${proto}://${host}`;
  }
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

/** `<origin>/auth/callback?next=…`, the landing route for every auth email. */
export async function callbackUrl(next: string): Promise<string> {
  const url = new URL("/auth/callback", await siteOrigin());
  if (next !== "/") url.searchParams.set("next", next);
  return url.toString();
}
