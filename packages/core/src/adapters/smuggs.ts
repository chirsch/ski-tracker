// Parser for Smugglers' Notch (Indy Pass). The "No Bull Snow Report" is a
// server-rendered WordPress page:
//
//   https://www.smuggs.com/conditions/winter-report/
//
//   .report-totals            "2 out of 78 open" with the label in the next
//                             <p> ("Trails Open", "Lifts Open", "Terrain Parks")
//   .report-snow-data         amount, labelled "New Snowfall" / "Season Total"
//   <p>                       "Man-Made Snow Depth: 12 to 28 inches",
//                             "Primary: …", "Secondary: …",
//                             "Report Last Updated:" then "12/19/2026 6:10 am"
//   table.facility-table      <caption>Morse Trails</caption> / "Morse Lifts" /
//                             "Uphill Access", rows tr.facility-report_item:
//                             .facility-report_title, status icon --status --open,
//                             .facility-report_condition ("Groomed", "Making Snow"),
//                             difficulty icon --difficulty --easy|intermediate|
//                             advanced|expert|extreme-expert|terrain-park,
//                             lifts: .facility-report_schedule-start / -end
import { parseHtml, text, type HtmlElement } from "../dom.ts";
import { zonedTimeToUtc } from "../time.ts";
import {
  DIFFICULTY_LABELS,
  dedupeTrails,
  type DifficultyKey,
} from "../trails.ts";
import type {
  AdapterOptions,
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";
import { countOpen, range, ratio, upper } from "./numbers.ts";

const DIFFICULTY: Record<string, DifficultyKey> = {
  easy: "easier",
  intermediate: "more_difficult",
  advanced: "most_difficult",
  expert: "expert",
  "extreme-expert": "expert",
};

export function parseSmuggsConditions(
  html: string,
  opts: AdapterOptions,
): ConditionsReport {
  const doc = parseHtml(html);
  const tables = [...doc.querySelectorAll("table.facility-table")];
  if (tables.length === 0) throw new Error("no .facility-table found");

  const lifts: LiftReport[] = [];
  const trails: TrailReport[] = [];
  for (const table of tables) {
    const caption = text(table.querySelector("caption")) ?? "";
    if (/uphill/i.test(caption)) continue;
    const area = caption.replace(/\s*(lifts|trails)\s*$/i, "").trim() || null;
    if (/lifts\s*$/i.test(caption)) lifts.push(...parseLifts(table));
    else trails.push(...parseTrails(table, area));
  }
  const uniqueTrails = dedupeTrails(trails);

  // Headline totals, keyed by their label.
  const totals = new Map<string, [number | null, number | null]>();
  for (const box of doc.querySelectorAll(".report-totals")) {
    const label = labelAfter(box);
    if (label && !totals.has(label))
      totals.set(label, ratio(text(box.querySelector(".report-totals_inner"))));
  }
  const snow = new Map<string, string | null>();
  for (const box of doc.querySelectorAll(".report-snow-data")) {
    const label = labelAfter(box);
    if (label && !snow.has(label))
      snow.set(label, text(box.querySelector(".report-snow-data_amount")));
  }

  const paragraphs = [...doc.querySelectorAll("p")].map((p) => text(p) ?? "");
  const after = (prefix: RegExp) => {
    const p = paragraphs.find((x) => prefix.test(x));
    return p ? p.replace(prefix, "").trim() || null : null;
  };
  const [baseMin, baseMax] = range(after(/^man-made snow depth:/i));
  const updatedAt = paragraphs.findIndex((x) => /report last updated/i.test(x));

  const [trailsOpen, trailsTotal] = totals.get("trails open") ?? [null, null];
  const [liftsOpen, liftsTotal] = totals.get("lifts open") ?? [null, null];

  return {
    reportUpdatedAt:
      updatedAt >= 0
        ? parseUsDateTime(paragraphs[updatedAt + 1] ?? "", opts.timezone)
        : null,
    nextReportExpectedAt: null,

    liftsOpen: liftsOpen ?? countOpen(lifts),
    liftsTotal: liftsTotal ?? lifts.length,
    trailsOpen: trailsOpen ?? countOpen(uniqueTrails),
    trailsTotal: trailsTotal ?? uniqueTrails.length,

    baseDepthMinIn: baseMin,
    baseDepthMaxIn: baseMax,
    newSnow24hIn: upper(snow.get("new snowfall")),
    newSnow7dIn: null,
    seasonTotalIn: upper(snow.get("season total")),

    // The current temperature is one town reading; Open-Meteo covers weather.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: after(/^primary:/i),
    surfaceSecondary: after(/^secondary:/i),

    lifts,
    trails: uniqueTrails,
  };
}

/** Lower-cased text of the first <p> after the box (its label). */
function labelAfter(box: HtmlElement): string | null {
  const parent = box.parentElement;
  if (!parent) return null;
  return (
    text(parent.querySelector("p:not(.report-totals_inner)"))?.toLowerCase() ??
    null
  );
}

function rowStatus(row: HtmlElement): LiftStatus | null {
  const icon = row.querySelector(".facility-report_status .--status");
  const cls = icon?.className ?? "";
  const label =
    text(row.querySelector(".facility-report_status .screen-reader-text")) ??
    "";
  const s = `${cls} ${label}`.toLowerCase();
  if (/--open\b|\bopen\b/.test(s)) return "open";
  if (/hold|delayed/.test(s)) return "hold";
  if (/closed/.test(s)) return "closed";
  return null;
}

function parseLifts(table: HtmlElement): LiftReport[] {
  const rows: LiftReport[] = [];
  for (const tr of table.querySelectorAll("tr.facility-report_item")) {
    const name = text(tr.querySelector(".facility-report_title"));
    if (!name) continue;
    const start = text(tr.querySelector(".facility-report_schedule-start"));
    const end = text(tr.querySelector(".facility-report_schedule-end"));
    rows.push({
      name,
      type: null,
      status: rowStatus(tr),
      hours: start && end ? `${start} - ${end}` : null,
    });
  }
  return rows;
}

function parseTrails(table: HtmlElement, area: string | null): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const tr of table.querySelectorAll("tr.facility-report_item")) {
    const name = text(tr.querySelector(".facility-report_title"));
    if (!name) continue;
    const condition =
      text(tr.querySelector(".facility-report_condition")) ?? "";
    const icon = tr.querySelector(".--difficulty")?.className ?? "";
    const kind = /--difficulty\s+--([\w-]+)/.exec(icon)?.[1] ?? "";
    const dk = DIFFICULTY[kind];
    const groomed = /groomed/i.test(condition);
    const snowmaking = /making snow|snowmaking/i.test(condition);
    const features: string[] = [];
    if (groomed) features.push("Groomed");
    if (snowmaking) features.push("Snowmaking");
    if (kind === "terrain-park") features.push("Terrain Park");
    rows.push({
      name,
      difficulty: dk ? DIFFICULTY_LABELS[dk] : null,
      status: rowStatus(tr),
      area,
      groomed,
      snowmaking,
      features,
    });
  }
  return rows;
}

/** "12/19/2026 6:10 am" in the resort's time zone → ISO UTC. */
function parseUsDateTime(value: string, timezone: string): string | null {
  const m =
    /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*([ap])\.?m/i.exec(
      value,
    );
  if (!m) return null;
  let hour = Number(m[4]) % 12;
  if (m[6]!.toLowerCase() === "p") hour += 12;
  return zonedTimeToUtc(
    Number(m[3]),
    Number(m[1]),
    Number(m[2]),
    hour,
    Number(m[5]),
    timezone,
  ).toISOString();
}
