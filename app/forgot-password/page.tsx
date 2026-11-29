import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { requestPasswordReset } from "@/lib/auth/actions";

export const metadata: Metadata = { title: "Reset password · Ski Tracker" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage
      title="Reset your password"
      intro="We'll email you a link to set a new password."
    >
      <Suspense>
        <AuthForm
          action={requestPasswordReset}
          submitLabel="Send reset link"
          pendingLabel="Sending…"
          fields={[
            {
              name: "email",
              label: "Email",
              type: "email",
              autoComplete: "email",
            },
          ]}
          footer={
            <p className="text-sm text-black/60 dark:text-white/60">
              <AuthLink href="/login">Back to sign in</AuthLink>
            </p>
          }
        />
      </Suspense>
    </AuthPage>
  );
}
