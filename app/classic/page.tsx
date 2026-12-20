import Link from "next/link";
import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard/dashboard";
import { loadActiveAlerts } from "@/lib/alerts/data";
import { loadDashboard } from "@/lib/dashboard/data";
import { parseShow } from "@/lib/dashboard/filter";
import { parseSortKey } from "@/lib/dashboard/sort";

async function DashboardData({ searchParams }: PageProps<"/classic">) {
  const [{ sort, show }, result, alerts] = await Promise.all([
    searchParams,
    loadDashboard(),
    loadActiveAlerts(),
  ]);
  if (!result.ok) {
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  return (
    <Dashboard
      mountains={result.mountains}
      sort={parseSortKey(sort)}
      now={result.now}
      followedIds={result.followedIds}
      groups={result.groups}
      requestedView={parseShow(show)}
      alerts={alerts}
    />
  );
}

function DashboardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading mountains"
      className="grid gap-4 md:grid-cols-2"
    >
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-64 animate-pulse rounded-xl border border-black/10 bg-black/5 dark:border-white/15 dark:bg-white/5"
        />
      ))}
    </div>
  );
}

export const metadata = { title: "Cards · Ski Tracker" };

/** The card dashboard that used to be the home page. */
export default function Classic(props: PageProps<"/classic">) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Mountains</h1>
        <Link href="/" className="text-sm underline underline-offset-2">
          Back to the list view
        </Link>
      </div>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardData {...props} />
      </Suspense>
    </section>
  );
}
