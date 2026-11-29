import Link from "next/link";
import { SORT_KEYS, SORT_LABELS, type SortKey } from "@/lib/dashboard/sort";

/** Sort choices as plain links, so they work without client JavaScript. */
export function SortLinks({
  current,
  hrefFor,
}: {
  current: SortKey;
  /** Builds the link for a sort, keeping the rest of the dashboard's state. */
  hrefFor: (sort: SortKey) => string;
}) {
  return (
    <nav
      aria-label="Sort mountains"
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span className="text-black/60 dark:text-white/60">Sort by</span>
      {SORT_KEYS.map((key) => {
        const active = key === current;
        return (
          <Link
            key={key}
            href={hrefFor(key)}
            aria-current={active ? "page" : undefined}
            scroll={false}
            className={
              active
                ? "rounded-full bg-foreground px-3 py-1 text-background"
                : "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
            }
          >
            {SORT_LABELS[key]}
          </Link>
        );
      })}
    </nav>
  );
}
