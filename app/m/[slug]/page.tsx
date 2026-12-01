import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FollowButton } from "@/components/follow-button";
import { MountainDetail } from "@/components/mountain/mountain-detail";
import { WeatherAlertBanner } from "@/components/weather-alerts";
import { loadActiveAlerts } from "@/lib/alerts/data";
import { LogDayButton } from "@/components/ski-days/log-day-button";
import { loadFollowedIds } from "@/lib/follows/data";
import { parseChangesMode } from "@/lib/mountain/changes";
import { loadMountainDetail } from "@/lib/mountain/data";
import { parseCompare, parseRange } from "@/lib/mountain/history";
import { loadMyDaysAt } from "@/lib/ski-days/data";
import { seasonRange, seasonYear } from "@/lib/ski-days/season";
import { loadTrailFollows } from "@/lib/trail-follows/data";

export async function generateMetadata({
  params,
}: PageProps<"/m/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  // The slug is all we know without a query; the page sets nothing private here.
  const name = slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return { title: `${name} · Ski Tracker` };
}

async function DetailData({ params, searchParams }: PageProps<"/m/[slug]">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const [result, followedIds, alerts] = await Promise.all([
    loadMountainDetail(slug, parseChangesMode(sp.changes)),
    loadFollowedIds(),
    loadActiveAlerts(),
  ]);
  if (!result.ok) {
    if (result.notFound) notFound();
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  const { mountain } = result.rows;
  // Both need the mountain id, so they run after the detail load.
  const [myDays, trailFollows] = await Promise.all([
    loadMyDaysAt(mountain.id, seasonRange(seasonYear(result.today)).from),
    loadTrailFollows(mountain.id),
  ]);
  return (
    <MountainDetail
      rows={result.rows}
      trailFollows={trailFollows}
      now={result.now}
      today={result.today}
      range={parseRange(sp.range)}
      compare={parseCompare(sp.compare)}
      notice={
        <WeatherAlertBanner
          alerts={alerts.get(result.rows.mountain.id) ?? []}
          now={result.now}
          timezone={result.rows.mountain.timezone}
        />
      }
      actions={
        (myDays || followedIds) && (
          <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
            {myDays && (
              <LogDayButton
                mountainId={mountain.id}
                today={result.today}
                seasonDays={myDays}
              />
            )}
            {followedIds && (
              <FollowButton
                mountainId={mountain.id}
                name={mountain.name}
                following={followedIds.has(mountain.id)}
              />
            )}
          </div>
        )
      }
    />
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading mountain" className="space-y-6">
      <div className="h-10 w-48 animate-pulse rounded bg-black/5 dark:bg-white/5" />
      <div className="h-32 animate-pulse rounded-xl bg-black/5 dark:bg-white/5" />
      <div className="h-64 animate-pulse rounded-xl bg-black/5 dark:bg-white/5" />
    </div>
  );
}

export default function MountainPage(props: PageProps<"/m/[slug]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <DetailData {...props} />
    </Suspense>
  );
}
