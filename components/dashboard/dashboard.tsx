import Link from "next/link";
import type { AlertsByMountain } from "@/lib/alerts/types";
import {
  passesByMountain,
  resolveFilter,
  type MountainGroup,
} from "@/lib/dashboard/filter";
import { sortMountains, type SortKey } from "@/lib/dashboard/sort";
import type { DashboardMountain } from "@/lib/dashboard/types";
import { dashboardHref } from "@/lib/follows/view";
import { GoScoreLink } from "@/components/go-day";
import { DashboardControls } from "./dashboard-controls";
import { MountainCard } from "./mountain-card";

const muted = "text-black/60 dark:text-white/60";

/**
 * The filter (Following, All mountains or a group such as a pass) and sort
 * menus, and the card grid. Pure, so it renders the same from live or test
 * data.
 *
 * `followedIds` is null when follows can't be read; the dashboard then lists
 * every mountain without follow controls. `groups` is null when groups can't
 * be read; the filter then offers only the built-in choices.
 */
export function Dashboard({
  mountains,
  sort,
  now,
  followedIds = null,
  groups = null,
  requestedView = null,
  alerts,
}: {
  mountains: readonly DashboardMountain[];
  sort: SortKey;
  now: Date;
  followedIds?: ReadonlySet<number> | null;
  groups?: readonly MountainGroup[] | null;
  /** From `?show=`: a view or a group slug; null means the user's default. */
  requestedView?: string | null;
  /** Active NWS winter alerts per mountain id. */
  alerts?: AlertsByMountain;
}) {
  if (mountains.length === 0) {
    return <p className={muted}>No mountains are being tracked yet.</p>;
  }

  const filter = resolveFilter(mountains, followedIds, groups, requestedView);
  const { current: view, fallback, shown } = filter;
  const followingCount = filter.followingCount;
  const passes = passesByMountain(groups);

  return (
    <div className="space-y-4">
      <DashboardControls
        sections={filter.sections}
        current={view}
        fallback={fallback}
        sort={sort}
      />

      {followedIds &&
        followingCount === 0 &&
        (view === "following" || view === "all") && (
          <p className={`text-sm ${muted}`}>
            {view === "following" ? (
              <>
                You aren&apos;t following any mountains yet.{" "}
                <Link
                  href={dashboardHref(sort, "all", fallback)}
                  className="underline underline-offset-2"
                >
                  Browse all mountains
                </Link>{" "}
                to pick some.
              </>
            ) : (
              "Follow the mountains you care about and the dashboard will open on just those."
            )}
          </p>
        )}

      {shown.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {sortMountains(shown, sort).map((m) => (
            <li key={m.id} className="flex">
              <MountainCard
                m={m}
                now={now}
                following={followedIds ? followedIds.has(m.id) : null}
                alerts={alerts?.get(m.id)}
                passes={(passes.get(m.id) ?? []).map((p) => ({
                  ...p,
                  href: dashboardHref(sort, p.slug, fallback),
                }))}
              />
            </li>
          ))}
        </ul>
      )}

      {followedIds && view === "following" && shown.length > 0 && (
        <p className={`text-sm ${muted}`}>
          <Link
            href={dashboardHref(sort, "all", fallback)}
            className="underline underline-offset-2"
          >
            Browse all {mountains.length} mountains
          </Link>{" "}
          to follow more.
        </p>
      )}

      {shown.some((m) => m.goDay) && (
        <p className={`text-xs ${muted}`}>
          The coloured badge is today&apos;s go-day score, 0–100.{" "}
          <GoScoreLink />
        </p>
      )}
    </div>
  );
}
