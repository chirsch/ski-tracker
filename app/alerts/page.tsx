import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { mutedClass } from "@/components/admin/ui";
import {
  AlertRulesForm,
  EmailToggle,
  HealthToggle,
  TelegramControls,
  TestButton,
} from "@/components/alerts/alert-forms";
import { DigestForm, DigestTestButton } from "@/components/alerts/digest-form";
import { atLeast, getSkiRole } from "@/lib/admin/access";
import { settingsFromRow, type SettingsRow } from "@/lib/alerts/settings";
import { getCurrentUser } from "@/lib/auth/user";
import {
  daysLabel,
  digestFromRow,
  hourLabel,
  type DigestRow,
} from "@/lib/digest/settings";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Alerts · Ski Tracker" };

type ChannelRow = { kind: "email" | "telegram"; enabled: boolean };
type DeliveryRow = {
  id: number;
  created_at: string;
  status: string;
  reason: string;
  total_in: number;
  alert_events: {
    kind: string;
    start_date: string;
    /** Other alert kinds (scraper health) carry their own text. */
    details: { headline?: unknown } | unknown[] | null;
    mountains: { name: string; slug: string } | null;
  } | null;
};

const when = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
});

export default function AlertsPage() {
  return (
    <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
      <Alerts />
    </Suspense>
  );
}

async function Alerts() {
  const user = await getCurrentUser();
  if (!user) return null;
  const ski = (await createClient()).schema("ski");
  const [settings, channels, follows, deliveries, role, digest, mountains] =
    await Promise.all([
      ski
        .from("alert_settings")
        .select(
          "storm_enabled, storm_min_in, powder_enabled, powder_min_in, quiet_hours, health_enabled",
        )
        .maybeSingle(),
      ski.from("alert_channels").select("kind, enabled"),
      ski.from("follows").select("mountain_id"),
      ski
        .from("alert_deliveries")
        .select(
          "id, created_at, status, reason, total_in, alert_events(kind, start_date, details, mountains(name, slug))",
        )
        .order("created_at", { ascending: false })
        .limit(10),
      getSkiRole(),
      ski
        .from("digest_settings")
        .select("enabled, days, send_hour, mountain_ids, skip_quiet")
        .maybeSingle(),
      ski.from("mountains").select("id, name").eq("active", true).order("name"),
    ]);
  for (const [what, r] of [
    ["settings", settings],
    ["channels", channels],
    ["follows", follows],
    ["deliveries", deliveries],
    ["digest", digest],
    ["mountains", mountains],
  ] as const) {
    if (r.error)
      console.error(`alerts: loading ${what} failed:`, r.error.message);
  }
  if (settings.error || channels.error) {
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        Couldn&apos;t load your alerts. Reload to try again.
      </p>
    );
  }

  const rows = (channels.data ?? []) as ChannelRow[];
  const emailOn = rows.some((c) => c.kind === "email" && c.enabled);
  const telegramOn = rows.some((c) => c.kind === "telegram" && c.enabled);
  const followedIds = ((follows.data ?? []) as { mountain_id: number }[]).map(
    (f) => Number(f.mountain_id),
  );
  const followCount = followedIds.length;
  const digestSettings = digestFromRow(digest.data as DigestRow | null);
  const recent = (deliveries.data ?? []) as unknown as DeliveryRow[];
  const isAdmin = atLeast(role, "admin");
  const healthOn =
    (settings.data as { health_enabled?: boolean } | null)?.health_enabled ??
    true;

  return (
    <div className="max-w-2xl space-y-10">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Alerts</h1>
        <p className={mutedClass}>
          A morning digest on the days you pick, and a message when a storm is
          on the way or fresh snow is reported at a mountain you follow.
        </p>
        {followCount === 0 && !follows.error && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            You don&apos;t follow any mountains yet, so no alerts will come.{" "}
            <Link href="/" className="underline">
              Follow some on the dashboard
            </Link>
            .
          </p>
        )}
      </div>

      <section
        id="digest"
        className="scroll-mt-20 space-y-4"
        aria-labelledby="digest-heading"
      >
        <div className="space-y-1">
          <h2 id="digest-heading" className="text-xl font-semibold">
            Morning digest
          </h2>
          <p className={mutedClass}>
            One email on the mornings you pick: each mountain&apos;s go-day
            score, what&apos;s open, new snow, today&apos;s forecast and any
            winter weather alerts.{" "}
            {digestSettings.enabled
              ? `On: ${daysLabel(digestSettings.days)} at ${hourLabel(digestSettings.sendHour)}.`
              : "Off until you turn it on."}
          </p>
        </div>
        {digest.error ? (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            Couldn&apos;t load your digest settings. Reload to try again.
          </p>
        ) : (
          <div className="space-y-4 rounded-md border border-black/10 p-4 dark:border-white/10">
            <DigestForm
              key={JSON.stringify(digestSettings)}
              settings={digestSettings}
              mountains={(
                (mountains.data ?? []) as { id: number; name: string }[]
              ).map((m) => ({ id: Number(m.id), name: m.name }))}
              followedIds={followedIds}
              email={user.email ?? null}
            />
            <DigestTestButton />
          </div>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="where-heading">
        <h2 id="where-heading" className="text-xl font-semibold">
          Where to send snow alerts
        </h2>
        <div className="divide-y divide-black/10 rounded-md border border-black/10 dark:divide-white/10 dark:border-white/10">
          <div className="p-4">
            <EmailToggle email={user.email} on={emailOn} />
          </div>
          <div className="p-4">
            <TelegramControls
              connected={telegramOn}
              available={Boolean(process.env.TELEGRAM_BOT_USERNAME)}
            />
          </div>
        </div>
        <TestButton disabled={!emailOn && !telegramOn} />
      </section>

      <section className="space-y-4" aria-labelledby="when-heading">
        <h2 id="when-heading" className="text-xl font-semibold">
          When to send snow alerts
        </h2>
        <AlertRulesForm
          settings={settingsFromRow(settings.data as SettingsRow | null)}
        />
      </section>

      {isAdmin && (
        <section className="space-y-4" aria-labelledby="health-heading">
          <h2 id="health-heading" className="text-xl font-semibold">
            Admin alerts
          </h2>
          <div className="rounded-md border border-black/10 p-4 dark:border-white/10">
            <HealthToggle on={healthOn} />
          </div>
          <p className={`text-sm ${mutedClass}`}>
            When someone asks for access, every admin gets a message the same
            way, with a link to approve or decline it.
          </p>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="recent-heading">
        <h2 id="recent-heading" className="text-xl font-semibold">
          Recent alerts
        </h2>
        {recent.length === 0 ? (
          <p className={mutedClass}>None yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {recent.map((d) => {
              const details = d.alert_events?.details;
              const custom =
                details &&
                !Array.isArray(details) &&
                typeof details.headline === "string"
                  ? details.headline
                  : null;
              return custom ? (
                <li key={d.id}>
                  <span className={mutedClass}>
                    {when.format(new Date(d.created_at))}
                  </span>{" "}
                  {custom} <span className={mutedClass}>({d.status})</span>
                </li>
              ) : (
                <li key={d.id}>
                  <span className={mutedClass}>
                    {when.format(new Date(d.created_at))}
                  </span>{" "}
                  {d.alert_events?.mountains?.name ?? "A mountain"}:{" "}
                  {d.alert_events?.kind === "powder"
                    ? "fresh snow"
                    : d.reason === "upgrade"
                      ? "storm grew to"
                      : "storm"}{" "}
                  {Number(d.total_in)}&quot;{" "}
                  <span className={mutedClass}>({d.status})</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
