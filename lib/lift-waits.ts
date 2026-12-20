// Live lift-line waits from ski.lift_waits. Ingest appends a row per open lift
// with a published wait on every hourly run, so "now" is the newest run's
// rows, as long as that run is recent.

import { averageWait } from "@ski/core";

/** How old the newest waits may be and still count as "now". */
export const LIVE_WAIT_WINDOW_MS = 75 * 60 * 1000;

export interface LiftWaitObservation {
  lift_name: string;
  wait_minutes: number;
  observed_at: string;
}

export interface CurrentWaits {
  /** When the waits were read. */
  observedAt: string;
  /** Minutes by lift name. */
  byLift: ReadonlyMap<string, number>;
  /** Mean wait across those lifts, rounded. */
  average: number;
}

/** The newest run's waits if it is within the window, else null. */
export function currentWaits(
  rows: readonly LiftWaitObservation[],
  now: Date,
): CurrentWaits | null {
  const cutoff = now.getTime() - LIVE_WAIT_WINDOW_MS;
  let newest: string | null = null;
  for (const r of rows) {
    const t = Date.parse(r.observed_at);
    if (t < cutoff || t > now.getTime() + 60_000) continue;
    if (newest === null || t > Date.parse(newest)) newest = r.observed_at;
  }
  if (newest === null) return null;
  const at = Date.parse(newest);
  const byLift = new Map<string, number>();
  for (const r of rows)
    if (Date.parse(r.observed_at) === at)
      byLift.set(r.lift_name, r.wait_minutes);
  return {
    observedAt: newest,
    byLift,
    average: averageWait([...byLift.values()])!,
  };
}
