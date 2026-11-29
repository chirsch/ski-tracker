import Link from "next/link";
import type { AlertsByMountain } from "@/lib/alerts/types";
import { sortMountains, type SortKey } from "@/lib/dashboard/sort";
import type { DashboardMountain } from "@/lib/dashboard/types";
import {
  dashboardHref,
  defaultView,
  VIEW_LABELS,
  VIEWS,
  type View,
} from "@/lib/follows/view";
import { MountainCard } from "./mountain-card";
import { SortLinks } from "./sort-links";

const muted = "text-black/60 dark:text-white/60";
const pill =
  "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10";
const pillActive = "rounded-full bg-foreground px-3 py-1 text-background";

/**
 * The Following / All mountains switch, the sort control and the card grid.
 * Pure, so it renders the same from live or test data.
 *
 * `followedIds` is null when follows can't be read; the dashboard then lists
 * every mountain without follow controls.
 */
export function Dashboard({
  mountains,
  sort,
  now,
  followedIds = null,
  requestedView = null,
  alerts,
}: {
  mountains: readonly DashboardMountain[];
  sort: SortKey;
  now: Date;
  followedIds?: ReadonlySet<number> | null;
  /** From `?show=`; null means the user's default. */
  requestedView?: View | null;
  /** Active NWS winter alerts per mountain id. */
  alerts?: AlertsByMountain;
}) {
  if (mountains.length === 0) {
    return <p className={muted}>No mountains are being tracked yet.</p>;
  }

  const following = followedIds
    ? mountains.filter((m) => followedIds.has(m.id))
    : [];
  const fallback = defaultView(following.length);
  const view: View = followedIds ? (requestedView ?? fallback) : "all";
  const shown = view === "following" ? following : mountains;
  const counts: Record<View, number> = {
    following: following.length,
    all: mountains.length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {followedIds && (
          <nav
            aria-label="Which mountains"
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            {VIEWS.map((v) => (
              <Link
                key={v}
                href={dashboardHref(sort, v, fallback)}
                aria-current={v === view ? "page" : undefined}
                scroll={false}
                className={v === view ? pillActive : pill}
              >
                {VIEW_LABELS[v]}{" "}
                <span className="tabular-nums opacity-70">{counts[v]}</span>
              </Link>
            ))}
          </nav>
        )}
        <SortLinks
          current={sort}
          hrefFor={(s) => dashboardHref(s, view, fallback)}
        />
      </div>

      {followedIds && following.length === 0 && (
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
              />
            </li>
          ))}
        </ul>
      )}

      {followedIds && view === "following" && following.length > 0 && (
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
    </div>
  );
}
