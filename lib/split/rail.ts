// Pure helpers for the split view (/beta): which mountains the left rail
// lists, in what order, and which one the right panel opens on.

import type { GoDayLabel } from "@ski/core";
import { resolveFilter, type MountainGroup } from "@/lib/dashboard/filter";
import { sortMountains, type SortKey } from "@/lib/dashboard/sort";
import type { DashboardMountain } from "@/lib/dashboard/types";

/** Where a mountain's page lives; the split view's list stays beside it. */
export const MOUNTAIN_PATH = "/m";

/** The rail's sort choices, in the order the switch shows them. */
export const RAIL_SORTS = [
  { key: "score", label: "Score" },
  { key: "snow", label: "Snow" },
  { key: "trails", label: "Trails" },
  { key: "name", label: "A–Z" },
] as const satisfies readonly { key: SortKey; label: string }[];

export type RailSort = (typeof RAIL_SORTS)[number]["key"];

export const DEFAULT_RAIL_SORT: RailSort = "score";

/** The mountains the rail lists for a filter choice and sort. */
export function railMountains(
  mountains: readonly DashboardMountain[],
  followedIds: ReadonlySet<number> | null,
  groups: readonly MountainGroup[] | null,
  show: string | null,
  sort: RailSort,
) {
  const filter = resolveFilter(mountains, followedIds, groups, show);
  return { ...filter, shown: sortMountains(filter.shown, sort) };
}

/**
 * The mountain the panel opens on before one is picked: the best go-day score
 * among the mountains the rail lists by default (the followed ones, for
 * someone who follows any). Null with no mountains.
 */
export function defaultSlug(
  mountains: readonly DashboardMountain[],
  followedIds: ReadonlySet<number> | null,
  groups: readonly MountainGroup[] | null,
): string | null {
  const { shown } = railMountains(
    mountains,
    followedIds,
    groups,
    null,
    DEFAULT_RAIL_SORT,
  );
  return shown[0]?.slug ?? null;
}

/** The mountain after or before `slug` in the list, for arrow keys. Wraps. */
export function stepSlug(
  slugs: readonly string[],
  slug: string | null,
  step: 1 | -1,
): string | null {
  if (slugs.length === 0) return null;
  const i = slug ? slugs.indexOf(slug) : -1;
  if (i === -1) return slugs[step === 1 ? 0 : slugs.length - 1];
  return slugs[(i + step + slugs.length) % slugs.length];
}

/** Share of `open` out of `total` as 0–1; null when either is unknown. */
export function share(
  open: number | null,
  total: number | null,
): number | null {
  if (open == null || total == null || total <= 0) return null;
  return Math.min(1, Math.max(0, open / total));
}

/**
 * Text colour class per go-day band. The score ring and bars draw with
 * `currentColor`, so one class tints the whole thing.
 */
export const BAND_TEXT: Record<GoDayLabel, string> = {
  Epic: "text-emerald-500 dark:text-emerald-400",
  Great: "text-teal-500 dark:text-teal-400",
  Good: "text-sky-500 dark:text-sky-400",
  Fair: "text-amber-500 dark:text-amber-400",
  Poor: "text-rose-400 dark:text-rose-400",
  Closed: "text-black/25 dark:text-white/25",
};

/** The glow behind the panel's header, per band, as an RGB triple. */
export const BAND_GLOW: Record<GoDayLabel, string> = {
  Epic: "16 185 129",
  Great: "20 184 166",
  Good: "14 165 233",
  Fair: "245 158 11",
  Poor: "251 113 133",
  Closed: "148 163 184",
};
