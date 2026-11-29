import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideGate } from "@/lib/auth/routes";
import { APP_ID, supabaseEnv } from "./env";

/**
 * Refreshes the Supabase session cookie and applies the app access gate.
 * This is an early, friendly check. RLS on every `ski` table is what keeps
 * data from users without access.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const { url, anonKey } = supabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers ?? {})) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Don't run code between createServerClient and getClaims: getClaims
  // verifies the JWT and refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  async function checkAccess(minRole = "member"): Promise<boolean> {
    const { data: allowed, error } = await supabase.rpc("has_app_access", {
      p_app: APP_ID,
      p_min_role: minRole,
    });
    if (error) {
      console.error("has_app_access failed:", error.message);
      return false;
    }
    return allowed === true;
  }

  const decision = await decideGate({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    signedIn,
    hasAccess: async () => {
      if (await checkAccess()) return true;
      // An invite may have been created after this user last signed in.
      const { error } = await supabase.rpc("claim_invites");
      if (error) {
        console.error("claim_invites failed:", error.message);
        return false;
      }
      return checkAccess();
    },
    isAdmin: () => checkAccess("admin"),
  });

  if (decision.action === "continue") return response;

  const redirect = NextResponse.redirect(new URL(decision.to, request.url));
  // Keep any refreshed session cookies.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  const cacheControl = response.headers.get("cache-control");
  if (cacheControl) redirect.headers.set("cache-control", cacheControl);
  return redirect;
}
