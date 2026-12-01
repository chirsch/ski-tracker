import { defaultView, type View } from "@/lib/follows/view";
import type { DashboardMountain } from "./types";

/** A named set of mountains to filter by, such as a season pass. */
export interface MountainGroup {
  slug: string;
  name: string;
  /** `pass`, `region` or `other`; decides the heading the group is listed under. */
  kind: string;
  mountainIds: ReadonlySet<number>;
}

/** Headings for the filter's group sections, in the order they're listed. */
export const GROUP_KIND_LABELS: Record<string, string> = {
  pass: "Passes",
  region: "Regions",
  other: "Groups",
};

/** One choice in the filter menu. `value` is what goes in `?show=`. */
export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

export interface FilterSection {
  /** Null for the built-in choices (Following, All mountains). */
  label: string | null;
  options: FilterOption[];
}

export interface ResolvedFilter {
  /** The `?show=` value in effect. */
  current: string;
  /** What the dashboard shows with no `?show=`. */
  fallback: View;
  shown: DashboardMountain[];
  sections: FilterSection[];
  followingCount: number;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Reads `?show=`: a built-in view or a group slug. Null means the default. */
export function parseShow(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.length <= 60 && SLUG.test(v) ? v : null;
}

/**
 * Works out which mountains to list and the choices the filter offers.
 *
 * `followedIds` is null when follows can't be read, and `groups` is null when
 * groups can't be read; the matching choices are then left out. Groups with
 * none of the tracked mountains are left out too. An unknown `?show=` falls
 * back to the default: Following for someone who follows any, else All.
 */
export function resolveFilter(
  mountains: readonly DashboardMountain[],
  followedIds: ReadonlySet<number> | null,
  groups: readonly MountainGroup[] | null,
  requested: string | null,
): ResolvedFilter {
  const following = followedIds
    ? mountains.filter((m) => followedIds.has(m.id))
    : [];
  const fallback = followedIds ? defaultView(following.length) : "all";

  const builtIn: FilterOption[] = [];
  if (followedIds) {
    builtIn.push({
      value: "following",
      label: "Following",
      count: following.length,
    });
  }
  builtIn.push({
    value: "all",
    label: "All mountains",
    count: mountains.length,
  });

  const members = new Map<string, DashboardMountain[]>();
  const sections: FilterSection[] = [{ label: null, options: builtIn }];
  const kinds = [
    ...Object.keys(GROUP_KIND_LABELS),
    ...new Set((groups ?? []).map((g) => g.kind)),
  ];
  for (const kind of new Set(kinds)) {
    const options: FilterOption[] = [];
    for (const g of groups ?? []) {
      if (g.kind !== kind || members.has(g.slug)) continue;
      const inGroup = mountains.filter((m) => g.mountainIds.has(m.id));
      if (inGroup.length === 0) continue;
      members.set(g.slug, inGroup);
      options.push({ value: g.slug, label: g.name, count: inGroup.length });
    }
    if (options.length > 0) {
      sections.push({ label: GROUP_KIND_LABELS[kind] ?? "Groups", options });
    }
  }

  let current: string = fallback;
  if (requested === "all") current = "all";
  else if (requested === "following" && followedIds) current = "following";
  else if (requested && members.has(requested)) current = requested;

  const shown =
    current === "all"
      ? [...mountains]
      : current === "following"
        ? following
        : members.get(current)!;

  return {
    current,
    fallback,
    shown,
    sections,
    followingCount: following.length,
  };
}
