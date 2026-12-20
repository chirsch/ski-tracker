// Parser for Bolton Valley (Indy Pass). Its snow report page loads everything
// from one WordPress endpoint on the resort's own domain:
//
//   https://www.boltonvalley.com/wp-admin/admin-ajax.php?action=get_prop_conditions
//
// The home collector opens that URL in the browser, so what reaches us is the
// text wrapped in <html><body>. The JSON is hand-templated and not always
// valid: list items can start with a stray comma (`[ , {…}`, `}, , {…}`), so
// those are dropped before parsing.
//
//   report.updated                             ISO time with offset
//   report.currentConditions.resortLocations.location
//                                              baseRange "8-12", snow24Hours
//                                              "0-1", snow7days, seasonTotal,
//                                              primarySurface, secondarySurface
//   report.facilities                          openDownHillLifts / maxOpenDownHillLifts,
//                                              openDownHillTrails / maxOpenDownHillTrails,
//                                              lifts[] { name, type, statuses[] },
//                                              trails[] { name, difficulty, excluded, statuses[] }
import { parseHtml } from "../dom.ts";
import { DIFFICULTY_LABELS, dedupeTrails, difficultyKey } from "../trails.ts";
import type {
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";
import { countOpen, isoOrNull, num, range, upper } from "./numbers.ts";

interface BoltonLocation {
  name?: string;
  primarySurface?: string;
  secondarySurface?: string;
  baseRange?: string;
  snow24Hours?: string;
  snow7days?: string;
  seasonTotal?: string;
}

interface BoltonLift {
  name?: string;
  type?: string;
  statuses?: string[];
}

interface BoltonTrail {
  name?: string;
  difficulty?: string;
  excluded?: boolean;
  statuses?: string[];
}

interface BoltonReport {
  report?: {
    updated?: string;
    currentConditions?: {
      resortLocations?: {
        location?: BoltonLocation | BoltonLocation[];
      };
    };
    facilities?: {
      openDownHillLifts?: string | number;
      maxOpenDownHillLifts?: string | number;
      openDownHillTrails?: string | number;
      maxOpenDownHillTrails?: string | number;
      lifts?: BoltonLift[];
      trails?: BoltonTrail[];
    };
  };
}

export function parseBoltonConditions(body: string): ConditionsReport {
  const report = readJson(body).report ?? {};
  const fac = report.facilities ?? {};
  const raw = report.currentConditions?.resortLocations?.location;
  const loc: BoltonLocation = (Array.isArray(raw) ? raw[0] : raw) ?? {};

  const lifts = parseLifts(fac.lifts ?? []);
  const trails = parseTrails(fac.trails ?? []);
  const [baseMin, baseMax] = range(loc.baseRange);

  return {
    reportUpdatedAt: isoOrNull(report.updated),
    nextReportExpectedAt: null,

    liftsOpen: num(fac.openDownHillLifts) ?? countOpen(lifts),
    liftsTotal: num(fac.maxOpenDownHillLifts) ?? lifts.length,
    trailsOpen: num(fac.openDownHillTrails) ?? countOpen(trails),
    trailsTotal: num(fac.maxOpenDownHillTrails) ?? trails.length,

    baseDepthMinIn: baseMin,
    baseDepthMaxIn: baseMax,
    newSnow24hIn: upper(loc.snow24Hours),
    newSnow7dIn: upper(loc.snow7days),
    seasonTotalIn: upper(loc.seasonTotal),

    // The feed has a current temperature but no base/summit split; Open-Meteo
    // covers the weather.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: loc.primarySurface?.trim() || null,
    surfaceSecondary: loc.secondarySurface?.trim() || null,

    lifts,
    trails,
  };
}

/** The report from raw text or a browser's HTML view of it. */
function readJson(body: string): BoltonReport {
  let json = body.trim();
  if (json.startsWith("<")) {
    const doc = parseHtml(json);
    json =
      (
        doc.querySelector("pre") ?? doc.querySelector("body")
      )?.textContent?.trim() ?? "";
  }
  if (!json.startsWith("{")) throw new Error("no Bolton conditions JSON found");
  const parsed = JSON.parse(repairJson(json)) as BoltonReport;
  if (!parsed.report) throw new Error("Bolton JSON has no report");
  return parsed;
}

/** Drops the empty list items the template leaves: `[ ,{` and `}, ,{`. */
export function repairJson(json: string): string {
  let prev = "";
  let out = json;
  while (out !== prev) {
    prev = out;
    out = out.replace(/([[{,])\s*,/g, "$1").replace(/,\s*([\]}])/g, "$1");
  }
  return out;
}

function status(statuses: readonly string[] | undefined): LiftStatus | null {
  const s = (statuses ?? []).map((x) => x.trim().toLowerCase());
  if (s.includes("open")) return "open";
  if (s.some((x) => x.includes("hold") || x === "delayed")) return "hold";
  if (s.includes("closed")) return "closed";
  return null;
}

function parseLifts(lifts: BoltonLift[]): LiftReport[] {
  const rows: LiftReport[] = [];
  for (const l of lifts) {
    const name = l.name?.trim();
    if (!name) continue;
    rows.push({
      name,
      type: l.type?.trim() || null,
      status: status(l.statuses),
      hours: null,
    });
  }
  return rows;
}

function parseTrails(trails: BoltonTrail[]): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const t of trails) {
    const name = t.name?.trim();
    if (!name || t.excluded) continue;
    const statuses = (t.statuses ?? []).map((s) => s.trim());
    const park = t.difficulty === "terrain";
    const key = difficultyKey(t.difficulty);
    const groomed = statuses.some((s) => /groomed/i.test(s));
    const snowmaking = statuses.some((s) => /snow\s*making/i.test(s));
    const features: string[] = [];
    if (groomed) features.push("Groomed");
    if (snowmaking) features.push("Snowmaking");
    if (park) features.push("Terrain Park");
    rows.push({
      name,
      difficulty: key ? DIFFICULTY_LABELS[key] : null,
      status: status(statuses),
      area: null,
      groomed,
      snowmaking,
      features,
    });
  }
  return dedupeTrails(rows);
}
