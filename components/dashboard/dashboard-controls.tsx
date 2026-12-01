"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { FilterSection } from "@/lib/dashboard/filter";
import { SORT_KEYS, SORT_LABELS, type SortKey } from "@/lib/dashboard/sort";
import { dashboardHref, type View } from "@/lib/follows/view";

const iconProps = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function FilterIcon() {
  return (
    <svg {...iconProps} data-icon="filter">
      <path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />
    </svg>
  );
}

function SortIcon() {
  return (
    <svg {...iconProps} data-icon="sort">
      <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg {...iconProps} width={14} height={14}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** A native select with a leading icon and a chevron, styled like the old pills. */
function Picker({
  icon,
  label,
  name,
  value,
  onChange,
  children,
}: {
  icon: ReactNode;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <span className="relative inline-flex items-center">
      <span className="pointer-events-none absolute left-3 text-black/60 dark:text-white/60">
        {icon}
      </span>
      <select
        name={name}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-[70vw] cursor-pointer appearance-none truncate rounded-full border border-black/20 bg-background py-1.5 pl-9 pr-8 text-foreground hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
      >
        {children}
      </select>
      <span className="pointer-events-none absolute right-3 text-black/60 dark:text-white/60">
        <Chevron />
      </span>
    </span>
  );
}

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
  const choices = sections.reduce((n, s) => n + s.options.length, 0);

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
          {sections.map((section) => {
            const options = section.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} ({o.count})
              </option>
            ));
            return section.label ? (
              <optgroup key={section.label} label={section.label}>
                {options}
              </optgroup>
            ) : (
              options
            );
          })}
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
