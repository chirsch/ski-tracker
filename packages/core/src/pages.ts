// Some sites split the conditions across pages (Vail: terrain status and snow
// report). Ingestion fetches each page and hands the adapter one string, with
// this comment between the pages. The adapter reads data from anywhere in it.

/** Put between pages. The home collector (tools/collector/lib.ts) uses the same text. */
export const PAGE_SEPARATOR = "\n<!-- ski-tracker: next page -->\n";

export function joinPages(pages: readonly string[]): string {
  return pages.join(PAGE_SEPARATOR);
}

/** The conditions page first, then any extra pages, without blanks or repeats. */
export function pageUrls(m: {
  conditions_url: string;
  conditions_extra_urls?: readonly string[] | null;
}): string[] {
  return [
    ...new Set([m.conditions_url, ...(m.conditions_extra_urls ?? [])]),
  ].filter((u) => u.trim() !== "");
}
