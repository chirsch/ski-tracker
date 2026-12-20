import { DEFAULT_SORT, type SortKey } from "@/lib/dashboard/sort";

/** The card dashboard, kept while the split view at / beds in. */
export const CLASSIC_PATH = "/classic";

/** What the dashboard lists: the mountains you follow, or every tracked one. */
export const VIEWS = ["following", "all"] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_LABELS: Record<View, string> = {
  following: "Following",
  all: "All mountains",
};

/** Reads `?show=`; anything unknown means "use the default". */
export function parseView(value: string | string[] | undefined): View | null {
  const v = Array.isArray(value) ? value[0] : value;
  return (VIEWS as readonly string[]).includes(v ?? "") ? (v as View) : null;
}

/** Followers land on their mountains; someone following none sees them all. */
export function defaultView(followingCount: number): View {
  return followingCount > 0 ? "following" : "all";
}

/**
 * Dashboard link that keeps the URL short: default values are left out.
 * `show` is a view or a mountain group's slug.
 */
export function dashboardHref(
  sort: SortKey,
  show: string,
  fallbackView: View,
): string {
  const params = new URLSearchParams();
  if (show !== fallbackView) params.set("show", show);
  if (sort !== DEFAULT_SORT) params.set("sort", sort);
  const q = params.toString();
  return q ? `${CLASSIC_PATH}?${q}` : CLASSIC_PATH;
}

/** Parses the follow form's mountain id; null unless it is a positive integer. */
export function parseMountainId(
  value: FormDataEntryValue | null,
): number | null {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,15}$/.test(value))
    return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}
