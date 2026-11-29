"use server";

import type { AuthError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { callbackUrl } from "@/lib/auth/origin";
import {
  MIN_PASSWORD_LENGTH,
  RESET_PASSWORD_PATH,
  safeNextPath,
} from "@/lib/auth/routes";
import { APP_ID } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type FormState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

function readEmail(formData: FormData): string | null {
  const email = field(formData, "email").trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

function checkNewPassword(formData: FormData): string | null {
  const password = field(formData, "password");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password !== field(formData, "confirm"))
    return "The passwords don't match.";
  return null;
}

function describe(error: AuthError, fallback: string): string {
  console.error("auth error:", error.status, error.code, error.message);
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match.";
    case "email_not_confirmed":
      return "Confirm your email first. The link is in the sign-up email.";
    case "weak_password":
      return error.message || "Pick a stronger password.";
    case "same_password":
      return "Pick a password you haven't used here before.";
    case "user_already_exists":
    case "email_exists":
      return "This email already has an account. Sign in instead.";
  }
  if (error.status === 429)
    return "Too many attempts. Wait a few minutes and try again.";
  return fallback;
}

/** Turns pending invites for the signed-in email into memberships. */
async function claimInvites(
  supabase: Awaited<ReturnType<typeof createClient>>,
) {
  const { error } = await supabase.rpc("claim_invites");
  if (error) console.error("claim_invites failed:", error.message);
}

export async function signIn(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  const password = field(formData, "password");
  if (!email || !password)
    return { status: "error", message: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error)
    return {
      status: "error",
      message: describe(error, "Couldn't sign in. Try again."),
    };

  await claimInvites(supabase);
  redirect(safeNextPath(field(formData, "next")));
}

export async function signUp(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  if (!email)
    return { status: "error", message: "Enter a valid email address." };
  const problem = checkNewPassword(formData);
  if (problem) return { status: "error", message: problem };
  const next = safeNextPath(field(formData, "next"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: field(formData, "password"),
    options: {
      emailRedirectTo: await callbackUrl(next),
      // Tags a new login as a Ski Tracker signup so the shared project
      // doesn't create a Mixtionary profile for it. It grants no access.
      data: { app: APP_ID },
    },
  });
  if (error)
    return {
      status: "error",
      message: describe(error, "Couldn't create the account."),
    };

  if (data.session) {
    // Email confirmation is off for the project, so the user is signed in.
    await claimInvites(supabase);
    redirect(next);
  }
  return {
    status: "done",
    message:
      "Check your email for a link to confirm your account. If this email already has an account, sign in or reset your password instead.",
  };
}

export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = readEmail(formData);
  if (!email)
    return { status: "error", message: "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: await callbackUrl(RESET_PASSWORD_PATH),
  });
  if (error && error.status === 429) {
    return { status: "error", message: describe(error, "") };
  }
  if (error)
    console.error("resetPasswordForEmail failed:", error.code, error.message);
  // Same answer whether or not the account exists.
  return {
    status: "done",
    message:
      "If that email has an account, a reset link is on its way. Open it in this browser.",
  };
}

export async function updatePassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const problem = checkNewPassword(formData);
  if (problem) return { status: "error", message: problem };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: field(formData, "password"),
  });
  if (error) {
    return {
      status: "error",
      message: describe(error, "Couldn't change the password."),
    };
  }
  redirect("/");
}
