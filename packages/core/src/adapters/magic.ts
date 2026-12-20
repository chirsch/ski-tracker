// Parser for Magic Mountain, Vermont (Indy Pass). The site is built on Wix,
// and the snow report page embeds the data it shows in the
// <script id="wix-warmup-data"> JSON:
//
//   https://www.magicmtn.com/snow-report
//
//   appsWarmupData.dataBinding.schemas.<collection>.displayName
//       "Lift Status", "Green Trail Status", "Blue …", "Black …", "Double Black …"
//   appsWarmupData.dataBinding.dataStore.recordsByCollectionId.<collection>
//       SnowReport   one record: 24HrTotal, 48HrTotal, week ("2-4"),
//                    seasonTotal ('7"'), lifts and trails (open counts), _updatedDate
//       Lift Status  { liftStatus (the name), type, capacity, open }
//
// The trail collections only carry their first 12 rows (the page loads the
// rest as you scroll), so trails are not listed and the trail total is
// unknown; the open count comes from the SnowReport record.
//
// "open" is a free-text field. Before opening day it is empty for every lift,
// so we don't yet know what the resort types for an open lift: anything that
// isn't empty or a "no"/"closed"/"x" counts as open.
import { parseHtml } from "../dom.ts";
import type { ConditionsReport, LiftReport } from "../types.ts";
import { countOpen, isoOrNull, num, upper } from "./numbers.ts";

type WixRecord = Record<string, unknown>;

interface WarmupData {
  appsWarmupData?: {
    dataBinding?: {
      schemas?: Record<string, { displayName?: string }>;
      dataStore?: {
        recordsByCollectionId?: Record<string, Record<string, WixRecord>>;
      };
    };
  };
}

export function parseMagicConditions(html: string): ConditionsReport {
  const binding = readWarmup(html).appsWarmupData?.dataBinding;
  const records = binding?.dataStore?.recordsByCollectionId ?? {};
  const schemas = binding?.schemas ?? {};

  const report = Object.values(records.SnowReport ?? {})[0];
  if (!report) throw new Error("no Magic SnowReport record found");

  const liftCollection = Object.keys(records).find((id) =>
    /lift status/i.test(schemas[id]?.displayName ?? ""),
  );
  const lifts = liftCollection
    ? parseLifts(Object.values(records[liftCollection] ?? {}))
    : [];

  const updated = report._updatedDate as { $date?: string } | undefined;
  return {
    reportUpdatedAt: isoOrNull(updated?.$date),
    nextReportExpectedAt: null,

    liftsOpen: num(report.lifts) ?? countOpen(lifts),
    liftsTotal: lifts.length || null,
    trailsOpen: num(report.trails),
    trailsTotal: null,

    baseDepthMinIn: null,
    baseDepthMaxIn: null,
    newSnow24hIn: upper(str(report["24HrTotal"])),
    newSnow7dIn: upper(str(report.week)),
    seasonTotalIn: upper(str(report.seasonTotal)),

    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: null,
    surfaceSecondary: null,

    lifts,
    trails: [],
  };
}

function readWarmup(html: string): WarmupData {
  const doc = parseHtml(html);
  const raw = doc.querySelector("script#wix-warmup-data")?.textContent?.trim();
  if (!raw) throw new Error("no wix-warmup-data found");
  return JSON.parse(raw) as WarmupData;
}

function str(v: unknown): string | null {
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

/** Open unless the field is blank or says no. */
export function magicOpen(value: unknown): boolean {
  const s = str(value)?.trim().toLowerCase() ?? "";
  return s !== "" && !/^(no|n|closed|x|✗|✘|false|0)$/.test(s);
}

function parseLifts(rows: WixRecord[]): LiftReport[] {
  const out: LiftReport[] = [];
  for (const r of rows) {
    // "Red Summit Chair 5,400'": the name with the lift's length.
    const name = str(r.liftStatus)
      ?.replace(/\s+[\d,]+\s*'\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!name) continue;
    out.push({
      name,
      type: str(r.type)?.trim() || null,
      status: magicOpen(r.open) ? "open" : "closed",
      hours: null,
    });
  }
  return out;
}
