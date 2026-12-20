// Parser for Boyne Resorts mountain sites (Ikon Pass): Loon, Sunday River and
// Sugarloaf. Their mountain report pages load everything from one JSON
// endpoint on the resort's own domain:
//
//   https://www.loonmtn.com/api/reportpal?resortName=lm&useReportPal=true
//   https://www.sundayriver.com/api/reportpal?resortName=sr&useReportPal=true
//   https://www.sugarloaf.com/api/reportpal?resortName=sl&useReportPal=true
//
// The home collector opens that URL in the browser, so what reaches us is
// either the raw JSON or Chromium's `<pre>`-wrapped view of it. Both parse.
//
//   updated                                  ISO UTC time of the report
//   currentConditions.resortwide             official lift and trail counts
//   currentConditions.resortLocations        snow numbers per location
//   facilities.areas.area[]                  { name, lifts.lift[], trails.trail[] }
import { parseHtml } from "../dom.ts";
import { waitMinutes } from "./numbers.ts";
import {
  DIFFICULTY_LABELS,
  dedupeTrails,
  difficultyKey,
  isNordicTrail,
} from "../trails.ts";
import type {
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";

interface Depth {
  inches?: string | number | null;
}

interface BoyneLocation {
  name?: string;
  base?: Depth | null;
  baseMin?: Depth | null;
  baseMax?: Depth | null;
  snow24Hours?: Depth | null;
  snow7Days?: Depth | null;
  snowSeasonTotal?: Depth | null;
  primarySurface?: string | null;
  secondarySurface?: string | null;
}

interface BoyneLift {
  name?: string;
  status?: string | null;
  type?: string | null;
  openTime?: string | null;
  closeTime?: string | null;
  /** Live lift-line wait for skiers; null when not published. */
  skierWaitTime?: number | string | null;
}

interface BoyneTrail {
  name?: string;
  status?: string | null;
  difficulty?: string | null;
  difficultyIcon?: string | null;
  groomed?: boolean | null;
  snowMaking?: boolean | null;
  type?: string | null;
  featureIcons?: string[] | null;
}

interface BoyneArea {
  name?: string;
  lifts?: { lift?: BoyneLift[] | null } | null;
  trails?: { trail?: BoyneTrail[] | null } | null;
}

interface BoyneReport {
  updated?: string | null;
  currentConditions?: {
    resortwide?: {
      numLiftsOpen?: number | null;
      numLiftsTotal?: number | null;
      numTrailsOpen?: number | null;
      numTrailsTotal?: number | null;
    } | null;
    resortLocations?: { location?: BoyneLocation[] | null } | null;
  } | null;
  facilities?: { areas?: { area?: BoyneArea[] | null } | null } | null;
}

export function parseBoyneConditions(body: string): ConditionsReport {
  const report = readJson(body);
  const cc = report.currentConditions ?? {};
  const rw = cc.resortwide ?? {};
  const areas = report.facilities?.areas?.area ?? [];

  const lifts = parseLifts(areas);
  const trails = parseTrails(areas);

  // The first location with snow numbers is the alpine mountain; Loon also
  // lists a "Nordic" location with nothing in it.
  const locations = cc.resortLocations?.location ?? [];
  const loc =
    locations.find((l) => l.base || l.baseMin || l.snow24Hours) ?? locations[0];

  const base = inches(loc?.base);
  return {
    reportUpdatedAt: isoOrNull(report.updated),
    nextReportExpectedAt: null,

    // The resort's own counts leave out Nordic and uphill routes; fall back to
    // counting rows if they're missing.
    liftsOpen: num(rw.numLiftsOpen) ?? countOpen(lifts),
    liftsTotal: num(rw.numLiftsTotal) ?? lifts.length,
    trailsOpen: num(rw.numTrailsOpen) ?? countOpen(trails),
    trailsTotal: num(rw.numTrailsTotal) ?? trails.length,

    baseDepthMinIn: inches(loc?.baseMin) ?? base,
    baseDepthMaxIn: inches(loc?.baseMax) ?? base,
    newSnow24hIn: inches(loc?.snow24Hours),
    newSnow7dIn: inches(loc?.snow7Days),
    seasonTotalIn: inches(loc?.snowSeasonTotal),

    // Temperatures and wind come from Open-Meteo for these mountains.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: loc?.primarySurface?.trim() || null,
    surfaceSecondary: loc?.secondarySurface?.trim() || null,

    lifts,
    trails,
  };
}

/** The report from raw JSON or from a browser's HTML view of it. */
function readJson(body: string): BoyneReport {
  let json = body.trim();
  if (json.startsWith("<")) {
    const doc = parseHtml(json);
    json =
      (
        doc.querySelector("pre") ?? doc.querySelector("body")
      )?.textContent?.trim() ?? "";
  }
  if (!json.startsWith("{")) throw new Error("no reportpal JSON found");
  const parsed = JSON.parse(json) as BoyneReport;
  if (!parsed.currentConditions && !parsed.facilities)
    throw new Error("reportpal JSON has no conditions or facilities");
  return parsed;
}

function parseLifts(areas: BoyneArea[]): LiftReport[] {
  const seen = new Set<string>();
  const rows: LiftReport[] = [];
  for (const area of areas) {
    for (const l of area.lifts?.lift ?? []) {
      const name = l.name?.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      rows.push({
        name,
        type: l.type?.trim() || null,
        status: liftStatus(l.status),
        hours:
          l.openTime && l.closeTime ? `${l.openTime} - ${l.closeTime}` : null,
        waitMinutes: waitMinutes(l.skierWaitTime),
      });
    }
  }
  return rows;
}

function parseTrails(areas: BoyneArea[]): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const area of areas) {
    const areaName = area.name?.trim() || null;
    // Uphill routes aren't ski terrain, and the resort doesn't count them.
    if (/uphill/i.test(areaName ?? "")) continue;
    for (const t of area.trails?.trail ?? []) {
      const name = t.name?.trim();
      if (!name) continue;
      if (/cross[\s-]*country/i.test(t.type ?? "")) continue;
      if (isNordicTrail({ area: areaName, difficulty: null })) continue;
      const key =
        difficultyKey(t.difficultyIcon) ?? difficultyKey(t.difficulty);
      const features = (t.featureIcons ?? []).map(featureLabel);
      if (t.type === "treeSkiing" && !features.includes("Tree Skiing"))
        features.push("Tree Skiing");
      rows.push({
        name,
        difficulty: key ? DIFFICULTY_LABELS[key] : t.difficulty?.trim() || null,
        status: trailStatus(t.status),
        area: areaName,
        groomed: !!t.groomed,
        snowmaking: !!t.snowMaking,
        features,
      });
    }
  }
  return dedupeTrails(rows);
}

/** "Scheduled" lifts are due to open later today; until then they're closed. */
export function liftStatus(
  value: string | null | undefined,
): LiftStatus | null {
  switch (value?.trim().toLowerCase()) {
    case "open":
      return "open";
    case "on hold":
    case "hold":
      return "hold";
    case "closed":
    case "scheduled":
      return "closed";
    default:
      return null;
  }
}

function trailStatus(value: string | null | undefined) {
  return liftStatus(value);
}

/** "tree-skiing" → "Tree Skiing". */
function featureLabel(icon: string): string {
  return icon
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

function inches(d: Depth | null | undefined): number | null {
  const v = d?.inches;
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function num(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function countOpen(rows: { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}
