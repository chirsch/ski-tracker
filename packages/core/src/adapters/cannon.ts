// Parser for Cannon Mountain (Indy Pass). The site is a Next.js app, and its
// mountain report page carries all its data in the __NEXT_DATA__ script:
//
//   https://www.cannonmt.com/mountain-report
//
//   props.pageProps.data.mountainReportEntries[0]
//       dateUpdated, baseDepth[{min,max}], newSnow[{min,max}], seasonTotal,
//       snowConditions[{primary,secondary}], forecastBaseTemp/TopTemp[{min,max}],
//       wind[{direction,speedRange}]
//   props.pageProps.data.trailsLiftsEntries[0].lifts[] { title, liftStatus }
//   props.pageProps.data.<area>TrailsFieldEntries[]
//       { title, difficulty greenCircle|blueSquare|blackDiamond|doubleBlackDiamond,
//         trailStatus ["open","snowmaking","groomed"] }
//
// trailsLiftsEntries also has toggleAllOverride<Area> flags. One is set for
// Mittersill, which has no open trails; we read a set flag as "the whole area
// is closed" (a guess: the site doesn't say).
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
import { countOpen, isoOrNull, num } from "./numbers.ts";

interface MinMax {
  min?: number | string | null;
  max?: number | string | null;
}

interface CannonTrail {
  title?: string;
  difficulty?: string;
  trailStatus?: string[];
}

interface CannonData {
  mountainReportEntries?: {
    dateUpdated?: string;
    baseDepth?: MinMax[];
    newSnow?: MinMax[];
    seasonTotal?: number | string;
    snowConditions?: { primary?: string; secondary?: string }[];
    forecastBaseTemp?: MinMax[];
    forecastTopTemp?: MinMax[];
    wind?: { direction?: string; speedRange?: string }[];
  }[];
  trailsLiftsEntries?: ({
    lifts?: { title?: string; liftStatus?: string }[];
  } & Record<string, unknown>)[];
  [key: string]: unknown;
}

/** Area names for the <key>TrailsFieldEntries lists, in the site's order. */
const AREAS: Record<string, { name: string; toggle: string }> = {
  upper: { name: "Upper Mountain", toggle: "toggleAllOverrideUpper" },
  front: { name: "Front Five", toggle: "toggleAllOverrideFront5" },
  midMountain: { name: "Mid Mountain", toggle: "toggleAllOverrideMidMt" },
  tuckerbrook: { name: "Tuckerbrook", toggle: "toggleAllOverrideTuckerbrook" },
  mittersill: { name: "Mittersill", toggle: "toggleAllOverrideMittersill" },
  glades: { name: "Glades", toggle: "toggleAllOverrideGlades" },
};

const DIFFICULTY: Record<string, DifficultyKey> = {
  greencircle: "easier",
  bluesquare: "more_difficult",
  blackdiamond: "most_difficult",
  doubleblackdiamond: "expert",
};

export function parseCannonConditions(html: string): ConditionsReport {
  const data = readNextData(html);
  const report = data.mountainReportEntries?.[0];
  const tl = data.trailsLiftsEntries?.[0];
  if (!report && !tl) throw new Error("no Cannon mountain report data found");

  const lifts = parseLifts(tl?.lifts ?? []);
  const trails = parseTrails(data, tl ?? {});
  const base = report?.baseDepth?.[0];
  const surface = report?.snowConditions?.[0];
  const wind = report?.wind?.[0];

  return {
    reportUpdatedAt: isoOrNull(report?.dateUpdated),
    nextReportExpectedAt: null,

    liftsOpen: countOpen(lifts),
    liftsTotal: lifts.length,
    trailsOpen: countOpen(trails),
    trailsTotal: trails.length,

    baseDepthMinIn: num(base?.min),
    baseDepthMaxIn: num(base?.max) ?? num(base?.min),
    newSnow24hIn:
      num(report?.newSnow?.[0]?.max) ?? num(report?.newSnow?.[0]?.min),
    newSnow7dIn: null,
    seasonTotalIn: num(report?.seasonTotal),

    // Forecast highs for today, as the report shows them.
    baseTempF: num(report?.forecastBaseTemp?.[0]?.max),
    summitTempF: num(report?.forecastTopTemp?.[0]?.max),
    wind:
      wind?.direction || wind?.speedRange
        ? [wind.direction, wind.speedRange && `${wind.speedRange} mph`]
            .filter(Boolean)
            .join(" ")
        : null,
    surfacePrimary: surface?.primary?.trim() || null,
    surfaceSecondary: surface?.secondary?.trim() || null,

    lifts,
    trails,
  };
}

function readNextData(html: string): CannonData {
  const doc = parseHtml(html);
  const script = doc.querySelector("script#__NEXT_DATA__");
  const raw = script?.textContent?.trim();
  if (!raw) throw new Error("no __NEXT_DATA__ found");
  const parsed = JSON.parse(raw) as {
    props?: { pageProps?: { data?: CannonData } };
  };
  const data = parsed.props?.pageProps?.data;
  if (!data) throw new Error("__NEXT_DATA__ has no page data");
  return data;
}

function liftStatus(value: string | undefined): LiftStatus | null {
  switch (value?.trim().toLowerCase()) {
    case "open":
      return "open";
    case "hold":
    case "on hold":
    case "delayed":
      return "hold";
    case "closed":
    case "scheduled":
      return "closed";
    default:
      return null;
  }
}

function parseLifts(lifts: { title?: string; liftStatus?: string }[]) {
  const rows: LiftReport[] = [];
  for (const l of lifts) {
    const name = l.title?.trim();
    if (!name) continue;
    rows.push({
      name,
      type: null,
      status: liftStatus(l.liftStatus),
      hours: null,
    });
  }
  return rows;
}

function parseTrails(data: CannonData, toggles: Record<string, unknown>) {
  const rows: TrailReport[] = [];
  const keys = Object.keys(data).filter((k) =>
    k.endsWith("TrailsFieldEntries"),
  );
  for (const key of keys) {
    const short = key.slice(0, -"TrailsFieldEntries".length);
    const area = AREAS[short];
    const areaClosed = area ? toggles[area.toggle] === true : false;
    const list = data[key];
    if (!Array.isArray(list)) continue;
    for (const t of list as CannonTrail[]) {
      const name = t.title?.trim();
      if (!name) continue;
      const flags = (t.trailStatus ?? []).map((s) => s.toLowerCase());
      const groomed = flags.includes("groomed");
      const snowmaking = flags.includes("snowmaking");
      const dk = DIFFICULTY[(t.difficulty ?? "").toLowerCase()];
      const features: string[] = [];
      if (groomed) features.push("Groomed");
      if (snowmaking) features.push("Snowmaking");
      if (short === "glades") features.push("Glades");
      rows.push({
        name,
        difficulty: dk ? DIFFICULTY_LABELS[dk] : null,
        status: !areaClosed && flags.includes("open") ? "open" : "closed",
        area: area?.name ?? short,
        groomed,
        snowmaking,
        features,
      });
    }
  }
  return dedupeTrails(rows);
}
