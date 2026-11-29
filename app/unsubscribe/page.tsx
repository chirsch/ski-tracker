import type { Metadata } from "next";
import { Suspense } from "react";
import { UnsubscribeForm } from "@/components/alerts/unsubscribe-form";
import { parseUnsubscribeToken } from "@/lib/alerts/settings";

export const metadata: Metadata = { title: "Unsubscribe · Ski Tracker" };

/**
 * Where an alert email's "Stop these emails" link lands. Opening the page
 * changes nothing (mail scanners open links); the button does.
 */
export default function UnsubscribePage({
  searchParams,
}: PageProps<"/unsubscribe">) {
  return (
    <section className="mx-auto max-w-md space-y-3">
      <h1 className="text-2xl font-semibold">Stop snow alert emails</h1>
      <Suspense>
        <Unsubscribe searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Unsubscribe({
  searchParams,
}: Pick<PageProps<"/unsubscribe">, "searchParams">) {
  const raw = (await searchParams).token;
  const token = parseUnsubscribeToken(Array.isArray(raw) ? raw[0] : raw);
  if (token) return <UnsubscribeForm token={token} />;
  return (
    <p className="text-black/60 dark:text-white/60">
      This unsubscribe link isn&apos;t valid. Sign in and open Alerts to change
      your alerts.
    </p>
  );
}
