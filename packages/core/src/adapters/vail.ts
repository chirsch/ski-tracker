// Parser for Vail Resorts (Epic) mountain sites: Hunter, Stowe, Okemo, Mount
// Snow, Attitash, Wildcat and Mount Sunapee. The pages carry their data as JSON
// in inline scripts, so this reads the JSON instead of the rendered markup:
//
//   terrain page:     FR.TerrainStatusFeed = { GroomingAreas: [{ Trails, Lifts }], Lifts }
//   snow report page: FR.snowReportData   = { BaseDepth: { Inches }, LastUpdatedText, ... }
//
// The two are separate pages, so ingestion fetches both and passes them in one
// string (the terrain page first). Either one alone still parses; the report
// just has nulls for the other page's fields. See docs/more-mountains.md.
import { parseLocalDateTime } from "../time.ts";
import { waitMinutes } from "./numbers.ts";
import { dedupeTrails } from "../trails.ts";
import type {
  AdapterOptions,
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";

interface VailLift {
  Name?: string;
  /** "Open" | "Closed" | "Hold" | "Scheduled", or 0-3 in the older copy. */
  Status?: string | number;
  Type?: string | null;
  OpenTime?: string | null;
  CloseTime?: string | null;
  /** Live lift-line wait; null when the resort isn't publishing one. */
  WaitTimeInMinutes?: number | null;
}

interface VailTrail {
  Name?: string;
  Difficulty?: string | null;
  IsOpen?: boolean;
  IsGroomed?: boolean;
  TrailType?: string | null;
}

interface VailFeed {
  GroomingAreas?: { Name?: string; Trails?: VailTrail[]; Lifts?: VailLift[] }[];
  Lifts?: VailLift[];
}

interface Depth {
  Inches?: string | number | null;
}

interface VailSnowReport {
  OverallSnowConditions?: string | null;
  TwentyFourHourSnowfall?: Depth;
  SevenDaySnowfall?: Depth;
  BaseDepth?: Depth;
  CurrentSeason?: Depth;
  LastUpdatedText?: string | null;
}

// The order Liftie documents for the numeric copy of the feed.
const NUMERIC_STATUS = ["Closed", "Open", "Hold", "Scheduled"];

export function parseVailConditions(
  html: string,
  opts: AdapterOptions,
): ConditionsReport {
  // Each page assigns the feed twice: an older copy with numeric statuses and
  // a newer one with words. Both list the same lifts; the last one wins.
  const feed = lastAssignment<VailFeed>(html, "FR.TerrainStatusFeed");
  const snow = lastAssignment<VailSnowReport>(html, "FR.snowReportData");
  if (!feed && !snow)
    throw new Error("no FR.TerrainStatusFeed or FR.snowReportData found");

  const lifts = feed ? parseLifts(feed) : [];
  const trails = feed ? parseTrails(feed) : [];

  return {
    reportUpdatedAt: parseLocalDateTime(
      snow?.LastUpdatedText ?? null,
      opts.timezone,
    ),
    nextReportExpectedAt: null,

    // Out of season the feed is still there but lists nothing (Attitash and
    // Sunapee in November): that's 0 of 0, not unknown.
    liftsOpen: feed ? countOpen(lifts) : null,
    liftsTotal: feed ? lifts.length : null,
    trailsOpen: feed ? countOpen(trails) : null,
    trailsTotal: feed ? trails.length : null,

    // The sites give one base depth, not a range.
    baseDepthMinIn: inches(snow?.BaseDepth),
    baseDepthMaxIn: inches(snow?.BaseDepth),
    newSnow24hIn: inches(snow?.TwentyFourHourSnowfall),
    newSnow7dIn: inches(snow?.SevenDaySnowfall),
    seasonTotalIn: inches(snow?.CurrentSeason),

    // Temperatures and wind come from Open-Meteo for these mountains.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: snow?.OverallSnowConditions?.trim() || null,
    surfaceSecondary: null,

    lifts,
    trails,
  };
}

function parseLifts(feed: VailFeed): LiftReport[] {
  const rows =
    feed.Lifts ?? (feed.GroomingAreas ?? []).flatMap((a) => a.Lifts ?? []);
  return rows
    .filter((l) => l.Name?.trim())
    .map((l) => ({
      name: l.Name!.trim(),
      type: l.Type?.trim() || null,
      status: liftStatus(l.Status),
      hours:
        l.OpenTime && l.CloseTime ? `${l.OpenTime} - ${l.CloseTime}` : null,
      waitMinutes: waitMinutes(l.WaitTimeInMinutes),
    }));
}

function parseTrails(feed: VailFeed): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const area of feed.GroomingAreas ?? []) {
    for (const t of area.Trails ?? []) {
      const name = t.Name?.trim();
      if (!name) continue;
      const difficulty = difficultyLabel(t.Difficulty);
      const features: string[] = [];
      if (t.IsGroomed) features.push("Groomed");
      if (difficulty === "Terrain Park") features.push("Terrain Park");
      rows.push({
        name,
        difficulty,
        status:
          typeof t.IsOpen === "boolean" ? (t.IsOpen ? "open" : "closed") : null,
        area: area.Name?.trim() || null,
        groomed: !!t.IsGroomed,
        // The feed doesn't say which trails have snowmaking.
        snowmaking: false,
        features,
      });
    }
  }
  return dedupeTrails(rows);
}

/**
 * "Scheduled" means the lift is due to open later today; until then it isn't
 * running, so it counts as closed.
 */
export function liftStatus(
  value: string | number | undefined,
): LiftStatus | null {
  const word =
    typeof value === "number" ? NUMERIC_STATUS[value] : value?.trim();
  switch (word?.toLowerCase()) {
    case "open":
      return "open";
    case "hold":
      return "hold";
    case "closed":
    case "scheduled":
      return "closed";
    default:
      return null;
  }
}

/** "DoubleBlack" → "Double Black", "TerrainPark" → "Terrain Park". */
export function difficultyLabel(
  value: string | null | undefined,
): string | null {
  const s = value?.trim();
  if (!s) return null;
  return s.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function inches(d: Depth | undefined): number | null {
  const v = d?.Inches;
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function countOpen(rows: { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}

/**
 * The JSON object assigned to `name` (e.g. `FR.snowReportData = {...}`), from
 * the last such assignment in the text, or null. Scans for the matching brace
 * while skipping strings, so braces inside trail names don't end it early.
 */
export function lastAssignment<T>(text: string, name: string): T | null {
  const re = new RegExp(`${name.replace(/\./g, "\\.")}\\s*=\\s*\\{`, "g");
  let found: T | null = null;
  for (const m of text.matchAll(re)) {
    const start = m.index! + m[0].length - 1;
    const end = matchingBrace(text, start);
    if (end < 0) continue;
    try {
      found = JSON.parse(text.slice(start, end + 1)) as T;
    } catch {
      // A malformed copy; keep any earlier one.
    }
  }
  return found;
}

function matchingBrace(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}
