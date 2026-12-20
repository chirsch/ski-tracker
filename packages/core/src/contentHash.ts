import { sha256Hex } from "./hash.ts";
import type { ConditionsReport } from "./types.ts";

/**
 * Fields left out of the hash. They can change between fetches without the
 * resort publishing a new report: the "next report expected at" time, and the
 * live temperatures and wind, which come from a weather feed rather than the
 * snow report (we collect weather separately from Open-Meteo).
 */
export const VOLATILE_FIELDS = [
  "nextReportExpectedAt",
  "baseTempF",
  "summitTempF",
  "wind",
] as const satisfies readonly (keyof ConditionsReport)[];

/**
 * Stable SHA-256 (hex) of a report's meaningful content, so ingestion can skip
 * inserting a snapshot when nothing changed. Key order, and the order of lifts
 * and trails on the page, don't affect the result.
 */
export function contentHash(report: ConditionsReport): string {
  const copy: Record<string, unknown> = { ...report };
  for (const k of VOLATILE_FIELDS) delete copy[k];
  // Wait times change every fetch and are stored outside the snapshot, so
  // they don't count as a change. Dropping the key keeps old hashes valid.
  copy.lifts = report.lifts
    .map((lift) => {
      const rest: Partial<typeof lift> = { ...lift };
      delete rest.waitMinutes;
      return rest;
    })
    .sort((a, b) => a.name!.localeCompare(b.name!));
  copy.trails = [...report.trails].sort(
    (a, b) =>
      (a.area ?? "").localeCompare(b.area ?? "") ||
      a.name.localeCompare(b.name),
  );
  return sha256Hex(stableStringify(copy));
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
