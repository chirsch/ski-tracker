// Parser for Powdr mountain sites (Ikon Pass): Killington and Pico. Both serve
// a server-rendered lifts-and-trails page, so the markup is the data:
//
//   https://killington.com/lifts-and-trails-status
//   https://picomountain.com/lifts-and-trails-status
//
//   .dor-snow-report      "Updated November 29, 2026 5:45 AM" and snow cells
//                         (.dor-snow-label "24 Hour" / "7 Day" / "Season")
//   .dor-bars-grid        a.dor-bar-row[aria-label="Open Trails"] .dor-bar-count "8/155"
//   #global-lifts-list    .lift-card[data-lift-status][data-lift-type] .lift-name .lift-hours
//   .area-section         .area-toggle-text area name, then that area's lifts
//                         and .trail-card[data-type][data-difficulty][data-trail-status]
//
// The page has no base depth, temperatures or surface; Open-Meteo covers the
// weather. Pico shares Killington's snow report.
import { parseHtml, text, type HtmlElement } from "../dom.ts";
import { parseLocalDateTime } from "../time.ts";
import { DIFFICULTY_LABELS, dedupeTrails, difficultyKey } from "../trails.ts";
import type {
  AdapterOptions,
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";

export function parsePowdrConditions(
  html: string,
  opts: AdapterOptions,
): ConditionsReport {
  const doc = parseHtml(html);
  const snowReport = doc.querySelector(".dor-snow-report");
  const dashboard = doc.querySelector("#dorDashboard");
  if (!snowReport && !dashboard)
    throw new Error("no .dor-snow-report or #dorDashboard found");

  const snow = new Map<string, number | null>();
  for (const cell of doc.querySelectorAll(".dor-snow-cell")) {
    const label = text(cell.querySelector(".dor-snow-label"))?.toLowerCase();
    if (label)
      snow.set(label, inches(text(cell.querySelector(".dor-snow-val"))));
  }

  const bars = new Map<string, [number, number]>();
  for (const bar of doc.querySelectorAll(".dor-bar-row")) {
    const label = (bar.getAttribute("aria-label") ?? "").trim().toLowerCase();
    const m = /(\d+)\s*\/\s*(\d+)/.exec(
      text(bar.querySelector(".dor-bar-count")) ?? "",
    );
    if (label && m) bars.set(label, [Number(m[1]), Number(m[2])]);
  }

  const lifts = parseLifts(doc);
  const trails = parseTrails(doc);
  const openTrails = bars.get("open trails");
  // Killington labels its lift bar "Scheduled Lifts" before the lifts start
  // turning, so only an "Open Lifts" bar counts as open lifts.
  const openLifts = bars.get("open lifts");
  const anyLiftBar = openLifts ?? bars.get("scheduled lifts");

  return {
    reportUpdatedAt: parseLocalDateTime(
      text(doc.querySelector(".condition-report-date")),
      opts.timezone,
    ),
    nextReportExpectedAt: null,

    liftsOpen: openLifts?.[0] ?? (lifts.length ? countOpen(lifts) : null),
    liftsTotal: anyLiftBar?.[1] ?? (lifts.length ? lifts.length : null),
    trailsOpen: openTrails?.[0] ?? (trails.length ? countOpen(trails) : null),
    trailsTotal: openTrails?.[1] ?? (trails.length ? trails.length : null),

    baseDepthMinIn: null,
    baseDepthMaxIn: null,
    newSnow24hIn: snow.get("24 hour") ?? null,
    newSnow7dIn: snow.get("7 day") ?? null,
    seasonTotalIn: snow.get("season") ?? null,

    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: null,
    surfaceSecondary: null,

    lifts,
    trails,
  };
}

function parseLifts(doc: HtmlElement): LiftReport[] {
  // Every lift is listed once under "All Lifts" and again under its area.
  const global = doc.querySelector("#global-lifts-list");
  const cards = global
    ? global.querySelectorAll(".lift-card")
    : doc.querySelectorAll(".lift-card");
  const seen = new Set<string>();
  const rows: LiftReport[] = [];
  for (const card of cards) {
    const name = text(card.querySelector(".lift-name"));
    if (!name || seen.has(name)) continue;
    seen.add(name);
    rows.push({
      name,
      type: card.getAttribute("data-lift-type")?.trim() || null,
      status: liftStatus(card.getAttribute("data-lift-status")),
      hours: text(card.querySelector(".lift-hours")),
    });
  }
  return rows;
}

const FEATURE_LABELS: Record<string, string> = {
  glades: "Glades",
  groomed: "Groomed",
  snowmaking: "Snowmaking",
  race: "Race Trail",
};

function parseTrails(doc: HtmlElement): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const card of doc.querySelectorAll(".trail-card")) {
    const type = card.getAttribute("data-type") ?? "";
    // Uphill routes aren't ski terrain, and the "Open Trails" count leaves
    // them out.
    if (type === "uphill_trail") continue;
    const name = text(card.querySelector(".trail-name"));
    if (!name) continue;

    const filterFeatures = (card.getAttribute("data-filter-values") ?? "")
      .split("|")
      .filter((v) => v.startsWith("trail-feature::"))
      .map((v) => v.slice("trail-feature::".length));
    const features = filterFeatures
      .map((f) => FEATURE_LABELS[f])
      .filter((f): f is string => !!f);
    if (type === "terrain_park_trail") features.push("Terrain Park");

    const key = difficultyKey(card.getAttribute("data-difficulty"));
    const area = card.closest(".area-section");
    rows.push({
      name,
      difficulty: key
        ? DIFFICULTY_LABELS[key]
        : type === "terrain_park_trail"
          ? "Terrain Park"
          : null,
      status: trailStatus(card.getAttribute("data-trail-status")),
      area: area ? text(area.querySelector(".area-toggle-text")) : null,
      groomed: filterFeatures.includes("groomed"),
      snowmaking: filterFeatures.includes("snowmaking"),
      features,
    });
  }
  return dedupeTrails(rows);
}

/** "expected" lifts are due to open later today; until then they're closed. */
export function liftStatus(
  value: string | null | undefined,
): LiftStatus | null {
  switch (value?.trim().toLowerCase()) {
    case "open":
      return "open";
    case "hold":
    case "on_hold":
    case "on-hold":
      return "hold";
    case "closed":
    case "expected":
    case "scheduled":
      return "closed";
    default:
      return null;
  }
}

function trailStatus(value: string | null | undefined) {
  return liftStatus(value);
}

/** `5"` → 5; anything without a number → null. */
function inches(value: string | null): number | null {
  const m = /(\d+(?:\.\d+)?)/.exec(value ?? "");
  return m ? Number(m[1]) : null;
}

function countOpen(rows: { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}
