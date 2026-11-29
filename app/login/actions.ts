"use server";

import { headers } from "next/headers";
import { safeNextPath } from "@/lib/auth/routes";
import { APP_ID } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const proto =
      h.get("x-forwarded-proto") ??
      (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

export async function sendMagicLink(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return { status: "error", message: "Enter a valid email address." };
  }
  const next = safeNextPath(String(formData.get("next") ?? ""));

  const callback = new URL("/auth/callback", await siteOrigin());
  if (next !== "/") callback.searchParams.set("next", next);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: callback.toString(),
      // Tags a brand-new login as a Ski Tracker signup, so the shared
      // project doesn't create a Mixtionary profile for it. It grants nothing.
      data: { app: APP_ID },
    },
  });

  if (error) {
    console.error("signInWithOtp failed:", error.status, error.message);
    if (error.status === 429) {
      return {
        status: "error",
        message:
          "Too many sign-in emails were sent. Wait a few minutes and try again.",
      };
    }
    return {
      status: "error",
      message: "Couldn't send the sign-in email. Try again.",
    };
  }
  return { status: "sent", email };
}
