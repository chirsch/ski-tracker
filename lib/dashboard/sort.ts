import type { DashboardMountain } from "./types";

export const SORT_KEYS = ["trails", "score", "snow", "name"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Record<SortKey, string> = {
  trails: "Trails open",
  score: "Go-day score",
  snow: "New snow",
  name: "Name",
};

export const DEFAULT_SORT: SortKey = "trails";

/** Reads `?sort=`; anything unknown falls back to the default. */
export function parseSortKey(value: string | string[] | undefined): SortKey {
  const v = Array.isArray(value) ? value[0] : value;
  return (SORT_KEYS as readonly string[]).includes(v ?? "")
    ? (v as SortKey)
    : DEFAULT_SORT;
}

const byName = (a: DashboardMountain, b: DashboardMountain) =>
  a.name.localeCompare(b.name, "en-US");

/** Descending by a number, with missing values last and name as the tie-break. */
function byNumberDesc(pick: (m: DashboardMountain) => number | null) {
  return (a: DashboardMountain, b: DashboardMountain) => {
    const x = pick(a);
    const y = pick(b);
    if (x == null && y == null) return byName(a, b);
    if (x == null) return 1;
    if (y == null) return -1;
    return y - x || byName(a, b);
  };
}

/** Returns a sorted copy. */
export function sortMountains(
  mountains: readonly DashboardMountain[],
  key: SortKey,
): DashboardMountain[] {
  const compare =
    key === "name"
      ? byName
      : key === "snow"
        ? byNumberDesc((m) => m.newSnow24hIn)
        : key === "score"
          ? byNumberDesc((m) => m.goDay?.score ?? null)
          : byNumberDesc((m) => m.trailsOpen);
  return [...mountains].sort(compare);
}
