"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { FilterSection } from "@/lib/dashboard/filter";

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

export function FilterIcon() {
  return (
    <svg {...iconProps} data-icon="filter">
      <path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />
    </svg>
  );
}

export function SortIcon() {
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
export function Picker({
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

/** The filter's options: built-in choices first, then a section per group kind. */
export function FilterOptions({
  sections,
}: {
  sections: readonly FilterSection[];
}) {
  return sections.map((section) => {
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
  });
}

/** How many choices the filter offers; it is hidden when there's only one. */
export function choiceCount(sections: readonly FilterSection[]): number {
  return sections.reduce((n, s) => n + s.options.length, 0);
}

/**
 * The mountain filter (Following, All mountains, passes) on its own, for
 * pages other than the dashboard. Picking a choice navigates to
 * `hrefs[value]`. Without JavaScript the form's Apply button submits `show`
 * plus the `hidden` fields to `action`.
 */
export function MountainFilterForm({
  sections,
  current,
  hrefs,
  action,
  hidden = {},
}: {
  sections: readonly FilterSection[];
  /** The `?show=` value in effect: a view or a group slug. */
  current: string;
  /** The URL for each choice's value, keeping the rest of the page's state. */
  hrefs: Readonly<Record<string, string>>;
  action: string;
  hidden?: Readonly<Record<string, string>>;
}) {
  const router = useRouter();
  if (choiceCount(sections) < 2) return null;
  return (
    <form
      method="get"
      action={action}
      aria-label="Filter mountains"
      className="flex items-center gap-2 text-sm"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Picker
        icon={<FilterIcon />}
        label="Show mountains"
        name="show"
        value={current}
        onChange={(v) => {
          const href = hrefs[v];
          if (href) router.push(href, { scroll: false });
        }}
      >
        <FilterOptions sections={sections} />
      </Picker>
      <noscript>
        <button
          type="submit"
          className="rounded-full border border-black/20 px-3 py-1.5 dark:border-white/20"
        >
          Apply
        </button>
      </noscript>
    </form>
  );
}
