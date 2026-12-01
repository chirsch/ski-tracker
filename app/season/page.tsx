import type { Metadata } from "next";
import { Suspense } from "react";
import { SeasonView } from "@/components/ski-days/season-view";
import { localDate } from "@/lib/dashboard/format";
import { loadMySeason } from "@/lib/ski-days/data";
import {
  parseSeason,
  seasonLabel,
  seasonsWithDays,
} from "@/lib/ski-days/season";

export const metadata: Metadata = { title: "My season · Ski Tracker" };

/** The tracked mountains are all in the Northeast, so their day is Eastern. */
const HOME_TIME_ZONE = "America/New_York";

async function SeasonData({ searchParams }: PageProps<"/season">) {
  const sp = await searchParams;
  const today = localDate(new Date(), HOME_TIME_ZONE);
  const season = parseSeason(sp.season, today);
  const result = await loadMySeason(season);
  if (!result.ok) {
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-semibold">
        My season <span className="font-normal">{seasonLabel(season)}</span>
      </h1>
      <SeasonView
        season={season}
        seasons={seasonsWithDays(result.allDays, today)}
        today={today}
        days={result.days}
        mountains={result.mountains}
        conditions={result.conditions}
        snow={result.snow}
        everyone={result.everyone}
        names={result.names}
        me={result.me}
      />
    </>
  );
}

export default function SeasonPage(props: PageProps<"/season">) {
  return (
    <section className="space-y-6">
      <Suspense
        fallback={
          <div
            aria-busy="true"
            aria-label="Loading your season"
            className="h-64 animate-pulse rounded-xl bg-black/5 dark:bg-white/5"
          />
        }
      >
        <SeasonData {...props} />
      </Suspense>
    </section>
  );
}
