"use client";

import { useRouter } from "next/navigation";
import type { FilterSection } from "@/lib/dashboard/filter";
import { SORT_KEYS, SORT_LABELS, type SortKey } from "@/lib/dashboard/sort";
import { dashboardHref, type View } from "@/lib/follows/view";
import {
  choiceCount,
  FilterIcon,
  FilterOptions,
  Picker,
  SortIcon,
} from "@/components/mountain-filter";

/**
 * The dashboard's filter (left) and sort (right) menus. Changing either
 * navigates to the matching URL; without JavaScript the form's Apply button
 * submits the same `?show=&sort=` query.
 */
export function DashboardControls({
  sections,
  current,
  fallback,
  sort,
}: {
  sections: readonly FilterSection[];
  /** The `?show=` value in effect: a view or a group slug. */
  current: string;
  fallback: View;
  sort: SortKey;
}) {
  const router = useRouter();
  const go = (show: string, s: SortKey) =>
    router.push(dashboardHref(s, show, fallback), { scroll: false });
  const choices = choiceCount(sections);

  return (
    <form
      method="get"
      action="/"
      aria-label="Filter and sort mountains"
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      {choices > 1 ? (
        <Picker
          icon={<FilterIcon />}
          label="Show mountains"
          name="show"
          value={current}
          onChange={(v) => go(v, sort)}
        >
          <FilterOptions sections={sections} />
        </Picker>
      ) : (
        <span />
      )}
      <span className="inline-flex items-center gap-2">
        <Picker
          icon={<SortIcon />}
          label="Sort mountains by"
          name="sort"
          value={sort}
          onChange={(v) => go(current, v as SortKey)}
        >
          {SORT_KEYS.map((key) => (
            <option key={key} value={key}>
              {SORT_LABELS[key]}
            </option>
          ))}
        </Picker>
        <noscript>
          <button
            type="submit"
            className="rounded-full border border-black/20 px-3 py-1.5 dark:border-white/20"
          >
            Apply
          </button>
        </noscript>
      </span>
    </form>
  );
}
