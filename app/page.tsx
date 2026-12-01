import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard/dashboard";
import { loadActiveAlerts } from "@/lib/alerts/data";
import { loadDashboard } from "@/lib/dashboard/data";
import { parseShow } from "@/lib/dashboard/filter";
import { parseSortKey } from "@/lib/dashboard/sort";

async function DashboardData({ searchParams }: PageProps<"/">) {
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

export default function Home(props: PageProps<"/">) {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Mountains</h1>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardData {...props} />
      </Suspense>
    </section>
  );
}
