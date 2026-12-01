// Parser for Alterra mountain sites (Ikon Pass): Stratton and Sugarbush. Their
// mountain report is a React widget that renders into `#root` in the browser,
// so the home collector sends the rendered DOM, which is what this reads:
//
//   https://www.stratton.com/the-mountain/mountain-report
//   https://www.sugarbush.com/mountain/conditions
//
// The class names are CSS modules with a build hash ("TrailWidget_trail__RoemT"),
// so every selector matches on the stable prefix only:
//
//   WeatherCard_card     the card headed "Base": depth in .LabelUnitToggle_label,
//                        then "Conditions: Natural", "Season Total: 6"",
//                        "Last 24 Hour: 0"" as LabeledItem rows
//   StatsWidget_statItem "0 / 14" + "Open Lifts", "0 / 99" + "Open Trails"
//   Accordion_accordion  an area: .Accordion_accordionName, then Lift_lift or
//                        TrailWidget_trail rows
//
// The widget only says "Updated 5 minutes ago", so the report time is null.
import { parseHtml, text, type HtmlElement } from "../dom.ts";
import { DIFFICULTY_LABELS, dedupeTrails, difficultyKey } from "../trails.ts";
import type {
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";

/** Elements whose CSS-module class starts with `prefix` (e.g. "Lift_lift__"). */
function byModule(root: HtmlElement, prefix: string): HtmlElement[] {
  return [...root.querySelectorAll(`[class*="${prefix}"]`)].filter((el) =>
    el.className.split(/\s+/).some((c) => c.startsWith(prefix)),
  );
}

function firstModule(root: HtmlElement, prefix: string): HtmlElement | null {
  return byModule(root, prefix)[0] ?? null;
}

function hasModule(el: HtmlElement, prefix: string): boolean {
  return el.className.split(/\s+/).some((c) => c.startsWith(prefix));
}

export function parseAlterraConditions(html: string): ConditionsReport {
  const doc = parseHtml(html);
  const stats = parseStats(doc);
  const liftRows = byModule(doc, "Lift_lift__");
  const trailRows = byModule(doc, "TrailWidget_trail__");
  if (stats.size === 0 && liftRows.length === 0 && trailRows.length === 0)
    throw new Error("no mountain report widget found (page not rendered?)");

  const snow = parseBaseCard(doc);
  const lifts = parseLifts(liftRows);
  const trails = parseTrails(trailRows);
  const openLifts = stats.get("open lifts");
  const openTrails = stats.get("open trails");

  return {
    reportUpdatedAt: null,
    nextReportExpectedAt: null,

    // Sugarbush has no "Open Lifts" stat; count the rows instead.
    liftsOpen: openLifts?.[0] ?? (lifts.length ? countOpen(lifts) : null),
    liftsTotal: openLifts?.[1] ?? (lifts.length ? lifts.length : null),
    trailsOpen: openTrails?.[0] ?? (trails.length ? countOpen(trails) : null),
    trailsTotal: openTrails?.[1] ?? (trails.length ? trails.length : null),

    baseDepthMinIn: snow.base,
    baseDepthMaxIn: snow.base,
    newSnow24hIn: snow.items.get("last 24 hour") ?? null,
    newSnow7dIn: null,
    seasonTotalIn: snow.items.get("season total") ?? null,

    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: snow.conditions,
    surfaceSecondary: null,

    lifts,
    trails,
  };
}

/** "Open Lifts" → [0, 14] from "0 / 14". */
function parseStats(doc: HtmlElement): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const item of byModule(doc, "StatsWidget_statItem__")) {
    const label = text(firstModule(item, "StatsWidget_label__"))?.toLowerCase();
    const m = /(\d+)\s*\/\s*(\d+)/.exec(
      text(firstModule(item, "StatsWidget_statistic__")) ?? "",
    );
    if (label && m && !out.has(label))
      out.set(label, [Number(m[1]), Number(m[2])]);
  }
  return out;
}

interface BaseCard {
  base: number | null;
  conditions: string | null;
  items: Map<string, number | null>;
}

function parseBaseCard(doc: HtmlElement): BaseCard {
  const card = byModule(doc, "WeatherCard_card__").find(
    (c) =>
      text(firstModule(c, "WeatherCard_unitLabelHeader__"))?.toLowerCase() ===
      "base",
  );
  const out: BaseCard = { base: null, conditions: null, items: new Map() };
  if (!card) return out;

  // The unit toggle defaults to inches; skip the value if it says cm.
  const unit = text(
    firstModule(card, "LabelUnitToggle_active__"),
  )?.toLowerCase();
  if (unit !== "cm")
    out.base = number(text(firstModule(card, "LabelUnitToggle_label__")));

  for (const row of byModule(card, "LabeledItem_component__")) {
    const t = text(row) ?? "";
    const i = t.indexOf(":");
    if (i < 0) continue;
    const label = t.slice(0, i).trim().toLowerCase();
    const value = t.slice(i + 1).trim();
    if (label === "conditions") {
      out.conditions = value && !/^n\/?a$/i.test(value) ? value : null;
    } else {
      out.items.set(label, number(value));
    }
  }
  return out;
}

const LIFT_TYPES: [RegExp, string][] = [
  [/quad-hi-speed|hi-speed-quad/, "High-Speed Quad"],
  [/six/, "Six"],
  [/quad/, "Quad"],
  [/triple/, "Triple"],
  [/double/, "Double"],
  [/gondola/, "Gondola"],
  [/magic-carpet|carpet/, "Carpet"],
  [/tow|t-bar|surface/, "Surface Lift"],
];

function parseLifts(rows: HtmlElement[]): LiftReport[] {
  const seen = new Set<string>();
  const out: LiftReport[] = [];
  for (const row of rows) {
    const name = text(firstModule(row, "Lift_name__"));
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const icon = iconClasses(row).join(" ");
    const type = LIFT_TYPES.find(([re]) => re.test(icon))?.[1] ?? null;
    out.push({
      name,
      type,
      status: status(text(firstModule(row, "Lift_status__"))),
      hours: liftHours(text(firstModule(row, "Lift_timing__"))),
    });
  }
  return out;
}

/** "9:00 AM—4:00 PM • 9 min ride" → "9:00 AM - 4:00 PM"; "Closed—Closed" → null. */
function liftHours(value: string | null): string | null {
  const hours = value
    ?.split("•")[0]!
    .trim()
    .replace(/\s*[—–]\s*/, " - ");
  return hours && /\d/.test(hours) ? hours : null;
}

function parseTrails(rows: HtmlElement[]): TrailReport[] {
  const out: TrailReport[] = [];
  for (const row of rows) {
    const name = text(firstModule(row, "TrailWidget_name__"));
    if (!name) continue;
    const area = areaName(row);
    const icons = iconClasses(row);
    // Uphill routes aren't ski terrain, and the "Open Trails" stat leaves
    // them out.
    if (/uphill/i.test(area ?? "") || icons.some((c) => c.includes("uphill")))
      continue;

    const ski = icons.find((c) => c.startsWith("fa-ski-"));
    const color = ski?.replace(/^fa-ski-/, "").replace(/-solid$|-light$/, "");
    const key = difficultyKey(color?.replace(/-/g, " "));
    const features: string[] = [];
    const glade = icons.includes("fa-tree") || /glade|wooded/i.test(area ?? "");
    if (glade) features.push("Glades");
    const park = icons.some((c) => c.includes("terrain-park"));
    if (park) features.push("Terrain Park");
    const snowmaking = icons.some((c) => c.includes("snowmaking"));
    if (snowmaking) features.push("Snowmaking");

    out.push({
      name,
      difficulty: key ? DIFFICULTY_LABELS[key] : park ? "Terrain Park" : null,
      status: status(text(firstModule(row, "TrailWidget_status__"))),
      area,
      groomed: false,
      snowmaking,
      features,
    });
  }
  return dedupeTrails(out);
}

/** The accordion (mountain area) a row is listed under. */
function areaName(row: HtmlElement): string | null {
  let el = row.parentElement;
  while (el) {
    if (hasModule(el, "Accordion_accordion__"))
      return text(firstModule(el, "Accordion_accordionName__"));
    el = el.parentElement;
  }
  return null;
}

function iconClasses(row: HtmlElement): string[] {
  return [...row.querySelectorAll("i")]
    .flatMap((i) => (i.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => c.startsWith("fa-") && c !== "fa-kit" && c !== "fa-light");
}

/** "Scheduled" lifts are due to open later today; until then they're closed. */
export function status(value: string | null | undefined): LiftStatus | null {
  const s = value?.trim().toLowerCase() ?? "";
  if (s === "open") return "open";
  if (s.includes("hold")) return "hold";
  if (s === "closed" || s === "scheduled" || s.startsWith("opening"))
    return "closed";
  return null;
}

/** `6"` → 6, "0" → 0; anything without a number → null. */
function number(value: string | null): number | null {
  const m = /(\d+(?:\.\d+)?)/.exec(value ?? "");
  return m ? Number(m[1]) : null;
}

function countOpen(rows: { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}
