import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { RESET_PASSWORD_PATH, safeNextPath } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = [
  "magiclink",
  "email",
  "signup",
  "invite",
  "recovery",
  "email_change",
];

/**
 * Lands the links in sign-up confirmation and password-reset emails. The
 * default Supabase templates send `?code=` (PKCE), which only works in the
 * browser that asked for the email. A template that links here with
 * `?token_hash=&type=` also works, in any browser.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let error: { message: string } | null = null;

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ({ error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    }));
  } else {
    error = { message: "missing code or token_hash" };
  }

  if (error) {
    console.error("auth callback failed:", error.message);
    const retry = next === RESET_PASSWORD_PATH ? "/forgot-password" : "/login";
    return NextResponse.redirect(new URL(`${retry}?error=link`, request.url));
  }

  // Turn any pending invites for this email into memberships.
  const { error: claimError } = await supabase.rpc("claim_invites");
  if (claimError) console.error("claim_invites failed:", claimError.message);

  return NextResponse.redirect(new URL(next, request.url));
}
