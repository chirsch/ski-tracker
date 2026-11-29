import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { updatePassword } from "@/lib/auth/actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Set a new password · Ski Tracker" };

export default function ResetPasswordPage() {
  return (
    <AuthPage
      title="Set a new password"
      intro="This login is shared with other apps on the same account, so the new password works there too."
    >
      <Suspense>
        <AuthForm
          action={updatePassword}
          submitLabel="Save password"
          pendingLabel="Saving…"
          fields={[
            {
              name: "password",
              label: `New password (at least ${MIN_PASSWORD_LENGTH} characters)`,
              type: "password",
              autoComplete: "new-password",
              minLength: MIN_PASSWORD_LENGTH,
            },
            {
              name: "confirm",
              label: "Confirm new password",
              type: "password",
              autoComplete: "new-password",
              minLength: MIN_PASSWORD_LENGTH,
            },
          ]}
        />
      </Suspense>
    </AuthPage>
  );
}
