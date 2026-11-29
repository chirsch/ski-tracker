import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm, AuthLink } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { signIn } from "@/lib/auth/actions";

export const metadata: Metadata = { title: "Sign in · Ski Tracker" };

export default function LoginPage() {
  return (
    <AuthPage title="Sign in">
      <Suspense>
        <AuthForm
          action={signIn}
          submitLabel="Sign in"
          pendingLabel="Signing in…"
          fields={[
            {
              name: "email",
              label: "Email",
              type: "email",
              autoComplete: "email",
            },
            {
              name: "password",
              label: "Password",
              type: "password",
              autoComplete: "current-password",
            },
          ]}
          footer={
            <p className="flex justify-between text-sm text-black/60 dark:text-white/60">
              <AuthLink href="/signup">Create an account</AuthLink>
              <AuthLink href="/forgot-password">Forgot password?</AuthLink>
            </p>
          }
        />
      </Suspense>
    </AuthPage>
  );
}
