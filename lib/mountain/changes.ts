import {
  diffSnapshots,
  isEmptyDiff,
  netOpenChange,
  startOfLocalDay,
  type NetOpenChange,
  type SnapshotDiff,
} from "@ski/core";
import type { LatestConditionsRow, LiftRow, TrailRow } from "./types";

/** What the "What changed" section compares the latest report with. */
export type ChangesMode = "yesterday" | "last";
export const DEFAULT_CHANGES_MODE: ChangesMode = "yesterday";

export const CHANGES_LABELS: Record<ChangesMode, string> = {
  yesterday: "Since yesterday",
  last: "Since last report",
};

export function parseChangesMode(
  value: string | string[] | undefined,
): ChangesMode {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "last" ? "last" : DEFAULT_CHANGES_MODE;
}

/** The older snapshot a diff is taken against. */
export interface BaselineSnapshot {
  id: number;
  observed_at: string;
  report_updated_at: string | null;
  lifts_open: number | null;
  trails_open: number | null;
}

export interface ChangesRows {
  mode: ChangesMode;
  /** Null when there is no earlier snapshot to compare with. */
  baseline: BaselineSnapshot | null;
  baselineLifts: LiftRow[];
  baselineTrails: TrailRow[];
}

/**
 * The cut-off for a mode: "yesterday" compares with the last snapshot seen
 * before local midnight today (snapshots are only stored when the report
 * changes, so that is how the mountain looked at the end of yesterday);
 * "last" compares with the snapshot before the latest one.
 */
export function baselineCutoff(
  mode: ChangesMode,
  latestObservedAt: string,
  today: string,
  timeZone: string,
): string {
  return mode === "yesterday"
    ? startOfLocalDay(today, timeZone).toISOString()
    : latestObservedAt;
}

export interface ChangesView {
  mode: ChangesMode;
  baseline: BaselineSnapshot | null;
  /** Null without a baseline. */
  diff: SnapshotDiff | null;
  /** Headline open-count change, falling back to the row counts. */
  net: NetOpenChange | null;
  empty: boolean;
}

/** Diff of the latest snapshot's lifts and trails against the baseline. */
export function buildChanges(
  changes: ChangesRows,
  latest: LatestConditionsRow | null,
  lifts: readonly LiftRow[],
  trails: readonly TrailRow[],
): ChangesView {
  const { mode, baseline } = changes;
  if (!baseline || !latest?.snapshot_id) {
    return { mode, baseline: null, diff: null, net: null, empty: true };
  }
  if (baseline.id === latest.snapshot_id) {
    // Nothing new since the cut-off: the latest report is the baseline.
    const diff = diffSnapshots({ lifts, trails }, { lifts, trails });
    return { mode, baseline, diff, net: { lifts: 0, trails: 0 }, empty: true };
  }
  const diff = diffSnapshots(
    { lifts: changes.baselineLifts, trails: changes.baselineTrails },
    { lifts, trails },
  );
  const headline = netOpenChange(baseline, latest);
  const net = {
    lifts: headline.lifts ?? diff.lifts.netOpen,
    trails: headline.trails ?? diff.trails.netOpen,
  };
  return {
    mode,
    baseline,
    diff,
    net,
    empty: isEmptyDiff(diff) && !net.lifts && !net.trails,
  };
}
