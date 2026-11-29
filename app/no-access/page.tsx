import type { Metadata } from "next";

export const metadata: Metadata = { title: "No access · Ski Tracker" };

export default function NoAccessPage() {
  return (
    <section className="mx-auto max-w-md space-y-3">
      <h1 className="text-2xl font-semibold">You don&apos;t have access yet</h1>
      <p className="text-black/60 dark:text-white/60">
        You&apos;re signed in, but this account hasn&apos;t been invited to Ski
        Tracker. Ask Chris for an invite. Once it&apos;s sent, reload this page.
      </p>
    </section>
  );
}
