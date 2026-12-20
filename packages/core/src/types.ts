// Normalized conditions report produced by every site adapter.
// Field names map 1:1 to `ski.condition_snapshots`, `ski.lift_status` and
// `ski.trail_status` (see PLAN.md), in camelCase.
// Every value scraped from the page may be null: pre-season pages, for
// example, have no snow numbers at all.

export type LiftStatus = "open" | "closed" | "hold";
export type TrailStatus = "open" | "closed" | "hold";

export interface LiftReport {
  name: string;
  /** Lift type as the site labels it, e.g. "Quad", "Gondola", "Surface Lift". */
  type: string | null;
  status: LiftStatus | null;
  /** Operating hours as shown, e.g. "09:00 AM - 04:00 PM". */
  hours: string | null;
  /**
   * Live lift-line wait in minutes, where the site publishes one (Vail's
   * terrain feed, Boyne's report). Left out or null elsewhere. Not part of the
   * snapshot: it changes every fetch, so ingest stores it in `ski.lift_waits`.
   */
  waitMinutes?: number | null;
}

export interface TrailReport {
  name: string;
  /** Difficulty as the site labels it, e.g. "Easier", "More Difficult", "Expert Only". */
  difficulty: string | null;
  status: TrailStatus | null;
  /** Mountain area / tab the trail is listed under, e.g. "North Side". */
  area: string | null;
  groomed: boolean;
  snowmaking: boolean;
  /** Every feature icon on the row, e.g. ["Groomed", "Glades", "Freestyle Area"]. */
  features: string[];
}

export interface ConditionsReport {
  /** ISO 8601 UTC time the resort says it last updated the report. */
  reportUpdatedAt: string | null;
  /**
   * ISO 8601 UTC time the resort says the next report is expected. ORDA pages
   * show "Expected at: …" instead of "Updated: …" before the morning report.
   * Not a `condition_snapshots` column yet; useful for the cadence review (T12).
   */
  nextReportExpectedAt: string | null;

  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;

  baseDepthMinIn: number | null;
  baseDepthMaxIn: number | null;
  newSnow24hIn: number | null;
  newSnow7dIn: number | null;
  seasonTotalIn: number | null;

  baseTempF: number | null;
  summitTempF: number | null;
  wind: string | null;
  surfacePrimary: string | null;
  surfaceSecondary: string | null;

  lifts: LiftReport[];
  trails: TrailReport[];
}

export interface AdapterOptions {
  /** IANA time zone the page's local times are in, e.g. "America/New_York". */
  timezone: string;
  /**
   * The time the page was fetched; defaults to now. Only used to fill in the
   * year on pages that leave it out of the report date (Jay Peak).
   */
  now?: Date;
}

export type ConditionsAdapter = (
  html: string,
  opts: AdapterOptions,
) => ConditionsReport;
