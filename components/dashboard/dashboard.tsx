import { sortMountains, type SortKey } from "@/lib/dashboard/sort";
import type { DashboardMountain } from "@/lib/dashboard/types";
import { MountainCard } from "./mountain-card";
import { SortLinks } from "./sort-links";

/** The sort control and the card grid. Pure, so it renders the same from live or test data. */
export function Dashboard({
  mountains,
  sort,
  now,
}: {
  mountains: readonly DashboardMountain[];
  sort: SortKey;
  now: Date;
}) {
  if (mountains.length === 0) {
    return (
      <p className="text-black/60 dark:text-white/60">
        No mountains are being tracked yet.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <SortLinks current={sort} />
      <ul className="grid gap-4 md:grid-cols-2">
        {sortMountains(mountains, sort).map((m) => (
          <li key={m.id} className="flex">
            <MountainCard m={m} now={now} />
          </li>
        ))}
      </ul>
    </div>
  );
}
