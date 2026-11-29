import type { Metadata } from "next";
import { UnsubscribeForm } from "@/components/alerts/unsubscribe-form";
import { parseUnsubscribeToken } from "@/lib/alerts/settings";

export const metadata: Metadata = { title: "Unsubscribe · Ski Tracker" };

/**
 * Where an alert email's "Stop these emails" link lands. Opening the page
 * changes nothing (mail scanners open links); the button does.
 */
export default async function UnsubscribePage({
  searchParams,
}: PageProps<"/unsubscribe">) {
  const raw = (await searchParams).token;
  const token = parseUnsubscribeToken(Array.isArray(raw) ? raw[0] : raw);
  return (
    <section className="mx-auto max-w-md space-y-3">
      <h1 className="text-2xl font-semibold">Stop snow alert emails</h1>
      {token ? (
        <UnsubscribeForm token={token} />
      ) : (
        <p className="text-black/60 dark:text-white/60">
          This unsubscribe link isn&apos;t valid. Sign in and open Alerts to
          change your alerts.
        </p>
      )}
    </section>
  );
}
