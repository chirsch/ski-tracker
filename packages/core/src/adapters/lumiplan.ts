// Parser for Saddleback (Indy Pass). The resort's site reads its conditions
// from a JSON feed (Lumiplan-style lift and trail records) behind a small
// Netlify function the resort runs:
//
//   https://saddlebackapi.netlify.app/.netlify/functions/getAll
//
// The home collector opens that URL in the browser; raw JSON and Chromium's
// <pre> view of it both parse.
//
//   data.snow             snowTotalDepth, freshSnowFallDepth24H / 7D,
//                         snowFallDepthCompleteSeason (countryValue in inches),
//                         lastModified
//   data.liftStatus       { openLifts, totalLifts }
//   data.trailStatus      { openTrails, totalTrails }
//   data.lifts            { key: { name, liftType, openingStatus, operatingHours } }
//   data.trailsSorted     { greenCircle: [...], blueSquare, blackDiamond,
//                           doubleBlackDiamond, terrainParks, uphill }
//                         trail: { name, trailType, trailLevel, openingStatus,
//                                  groomingStatus, snowMaking, countInTotals }
//
// openingStatus is OPEN, CLOSED, DELAYED, FORECAST (due to open later) or
// OUT_OF_PERIOD (not operating this season yet). Only trails with
// countInTotals make up the resort's own trail count; the others are the
// upper/lower halves of those trails, so they're left out.
import { parseHtml } from "../dom.ts";
import {
  DIFFICULTY_LABELS,
  dedupeTrails,
  type DifficultyKey,
} from "../trails.ts";
import type {
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";
import { countOpen, isoOrNull, num, titleCase } from "./numbers.ts";

interface Amount {
  value?: number | null;
  unit?: string;
  countryValue?: number | null;
  countryUnit?: string;
}

interface LumiLift {
  name?: string;
  liftType?: string;
  openingStatus?: string;
  operatingHours?: { beginTime?: string | null; endTime?: string | null };
}

interface LumiTrail {
  name?: string;
  trailType?: string;
  trailLevel?: string;
  openingStatus?: string;
  groomingStatus?: string;
  snowMaking?: boolean;
  nightSkiing?: boolean;
  moguls?: boolean;
  countInTotals?: boolean;
}

interface LumiFeed {
  data?: {
    snow?: {
      snowTotalDepth?: Amount;
      freshSnowFallDepth24H?: Amount;
      freshSnowFallDepth7D?: Amount;
      snowFallDepthCompleteSeason?: Amount;
      lastModified?: string;
    };
    liftStatus?: { openLifts?: number; totalLifts?: number };
    trailStatus?: { openTrails?: number; totalTrails?: number };
    lifts?: Record<string, LumiLift>;
    trailsSorted?: Record<string, LumiTrail[]>;
  };
}

const LEVEL: Record<string, DifficultyKey> = {
  GREEN_CIRCLE: "easier",
  BLUE_SQUARE: "more_difficult",
  BLACK_DIAMOND: "most_difficult",
  DOUBLE_BLACK_DIAMOND: "expert",
};

export function parseLumiplanConditions(body: string): ConditionsReport {
  const data = readJson(body).data ?? {};
  const snow = data.snow ?? {};
  const lifts = parseLifts(Object.values(data.lifts ?? {}));
  const trails = parseTrails(data.trailsSorted ?? {});
  const base = inches(snow.snowTotalDepth);

  return {
    reportUpdatedAt: isoOrNull(snow.lastModified),
    nextReportExpectedAt: null,

    liftsOpen: num(data.liftStatus?.openLifts) ?? countOpen(lifts),
    liftsTotal: num(data.liftStatus?.totalLifts) ?? lifts.length,
    trailsOpen: num(data.trailStatus?.openTrails) ?? countOpen(trails),
    trailsTotal: num(data.trailStatus?.totalTrails) ?? trails.length,

    baseDepthMinIn: base,
    baseDepthMaxIn: base,
    newSnow24hIn: inches(snow.freshSnowFallDepth24H),
    newSnow7dIn: inches(snow.freshSnowFallDepth7D),
    seasonTotalIn: inches(snow.snowFallDepthCompleteSeason),

    // The feed has weather, but Open-Meteo covers it for every mountain.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: null,
    surfaceSecondary: null,

    lifts,
    trails,
  };
}

function readJson(body: string): LumiFeed {
  let json = body.trim();
  if (json.startsWith("<")) {
    const doc = parseHtml(json);
    json =
      (
        doc.querySelector("pre") ?? doc.querySelector("body")
      )?.textContent?.trim() ?? "";
  }
  if (!json.startsWith("{")) throw new Error("no conditions JSON found");
  const parsed = JSON.parse(json) as LumiFeed;
  if (!parsed.data?.lifts && !parsed.data?.trailsSorted)
    throw new Error("conditions JSON has no lifts or trails");
  return parsed;
}

/** Inches from an amount, using the imperial `countryValue` when given. */
function inches(a: Amount | undefined): number | null {
  if (!a) return null;
  if (a.countryUnit === "INCH") return num(a.countryValue);
  if (a.unit === "INCH") return num(a.value);
  if (a.unit === "CENTIMETER" && num(a.value) !== null)
    return Math.round((num(a.value)! / 2.54) * 10) / 10;
  return null;
}

export function lumiplanStatus(value: string | undefined): LiftStatus | null {
  switch (value) {
    case "OPEN":
      return "open";
    case "DELAYED":
      return "hold";
    case "CLOSED":
    case "FORECAST":
    case "OUT_OF_PERIOD":
      return "closed";
    default:
      return null;
  }
}

function parseLifts(lifts: LumiLift[]): LiftReport[] {
  const rows: LiftReport[] = [];
  for (const l of lifts) {
    const name = l.name?.trim();
    if (!name) continue;
    const h = l.operatingHours;
    rows.push({
      name,
      type: l.liftType ? titleCase(l.liftType) : null,
      status: lumiplanStatus(l.openingStatus),
      hours: h?.beginTime && h.endTime ? `${h.beginTime} - ${h.endTime}` : null,
    });
  }
  return rows;
}

function parseTrails(sorted: Record<string, LumiTrail[]>): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const list of Object.values(sorted)) {
    for (const t of list ?? []) {
      const name = t.name?.trim();
      if (!name || !t.countInTotals) continue;
      if (
        t.trailType &&
        t.trailType !== "DOWNHILL_SKIING" &&
        t.trailType !== "SNOWPARK"
      )
        continue;
      const dk = LEVEL[t.trailLevel ?? ""];
      const groomed = t.groomingStatus === "GROOMED";
      const snowmaking = !!t.snowMaking;
      const features: string[] = [];
      if (groomed) features.push("Groomed");
      if (snowmaking) features.push("Snowmaking");
      if (t.trailType === "SNOWPARK") features.push("Terrain Park");
      if (t.moguls) features.push("Moguls");
      if (t.nightSkiing) features.push("Night Skiing");
      rows.push({
        name,
        difficulty: dk ? DIFFICULTY_LABELS[dk] : null,
        status: lumiplanStatus(t.openingStatus),
        area: null,
        groomed,
        snowmaking,
        features,
      });
    }
  }
  return dedupeTrails(rows);
}
