import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Ski Tracker" };

export default function LoginPage() {
  return (
    <section className="mx-auto max-w-sm space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="text-black/60 dark:text-white/60">
          We&apos;ll email you a link. No password needed.
        </p>
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </section>
  );
}
