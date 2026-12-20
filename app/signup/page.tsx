import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { signUp } from "@/lib/auth/actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Create an account · Ski Tracker" };

export default function SignUpPage() {
  return (
    <AuthPage
      title="Create an account"
      intro="Ski Tracker is invite-only. Create an account, then tell Chris who you are on the next page. If you were invited, use the email the invite went to and you'll go straight in."
    >
      <Suspense>
        <AuthForm
          action={signUp}
          submitLabel="Create account"
          pendingLabel="Creating…"
          fields={[
            {
              name: "email",
              label: "Email",
              type: "email",
              autoComplete: "email",
            },
            {
              name: "password",
              label: `Password (at least ${MIN_PASSWORD_LENGTH} characters)`,
              type: "password",
              autoComplete: "new-password",
              minLength: MIN_PASSWORD_LENGTH,
            },
            {
              name: "confirm",
              label: "Confirm password",
              type: "password",
              autoComplete: "new-password",
              minLength: MIN_PASSWORD_LENGTH,
            },
          ]}
          footer={
            <p className="text-sm text-black/60 dark:text-white/60">
              Already have an account?{" "}
              <AuthLink href="/login">Sign in</AuthLink>
            </p>
          }
        />
      </Suspense>
    </AuthPage>
  );
}
