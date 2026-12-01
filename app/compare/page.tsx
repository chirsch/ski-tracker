import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareView } from "@/components/compare/compare-view";
import { planCompare, plannerToday } from "@/lib/compare/assemble";
import { loadCompare } from "@/lib/compare/data";
import { parseRange } from "@/lib/compare/range";
import { parseShow } from "@/lib/dashboard/filter";

export const metadata: Metadata = { title: "Weekend planner · Ski Tracker" };

async function CompareData({ searchParams }: PageProps<"/compare">) {
  const [params, result] = await Promise.all([searchParams, loadCompare()]);
  if (!result.ok) {
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  const today = plannerToday(result.mountains, result.now);
  const range = parseRange(params, today);
  const { shown, planner, filter } = planCompare(
    result.mountains,
    range.dates,
    result.followedIds,
    parseShow(params.show),
    result.groups,
  );
  return (
    <CompareView
      mountains={shown}
      planner={planner}
      range={range}
      today={today}
      filter={filter}
    />
  );
}

export default function ComparePage(props: PageProps<"/compare">) {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Weekend planner</h1>
        <p className="text-sm text-black/60 dark:text-white/60">
          Where to go: every mountain side by side for the days you pick.
        </p>
      </div>
      <Suspense
        fallback={
          <div
            aria-busy="true"
            aria-label="Loading the planner"
            className="h-64 animate-pulse rounded-xl border border-black/10 bg-black/5 dark:border-white/15 dark:bg-white/5"
          />
        }
      >
        <CompareData {...props} />
      </Suspense>
    </section>
  );
}
