// Parser for the ORDA `orda-conditions` WordPress plugin, used by Belleayre,
// Whiteface and Gore. Selectors are documented in PLAN.md → "Research findings".
import { parseHtml, text, type HtmlElement } from "../dom.ts";
import { parseLocalDateTime } from "../time.ts";
import { dedupeTrails } from "../trails.ts";
import type {
  AdapterOptions,
  ConditionsReport,
  LiftReport,
  LiftStatus,
  TrailReport,
} from "../types.ts";

export function parseOrdaConditions(
  html: string,
  opts: AdapterOptions,
): ConditionsReport {
  const doc = parseHtml(html);
  // Some pages (Whiteface) also render small `.snow-report` widgets in the site
  // header, so scope everything to the main conditions wrapper when present.
  const root = doc.querySelector(".conditions-wrapper") ?? doc;
  const snow =
    root.querySelector("section.snow-report") ??
    root.querySelector(".snow-report");

  const { updatedAt, expectedAt } = parseReportTime(snow, opts.timezone);
  const details = extraDetails(snow);

  const lifts = parseLifts(root);
  const trails = parseTrails(root);

  const liftsSummary = summaryCount(snow, "lifts");
  const trailsSummary = summaryCount(snow, "trails");

  const baseDepth = parseRange(details.get("base depth"));
  const topSnow = topSnowBox(snow);

  return {
    reportUpdatedAt: updatedAt,
    nextReportExpectedAt: expectedAt,

    // Prefer the resort's own summary numbers; the rows can include extras
    // such as scenic rides or uphill routes that the summary leaves out.
    liftsOpen: liftsSummary?.open ?? (lifts.length ? countOpen(lifts) : null),
    liftsTotal: liftsSummary?.total ?? (lifts.length ? lifts.length : null),
    trailsOpen:
      trailsSummary?.open ?? (trails.length ? countOpen(trails) : null),
    trailsTotal: trailsSummary?.total ?? (trails.length ? trails.length : null),

    baseDepthMinIn: baseDepth?.min ?? null,
    baseDepthMaxIn: baseDepth?.max ?? null,
    newSnow24hIn: parseNumber(details.get("past 24 hrs")) ?? topSnow.past24h,
    newSnow7dIn: parseNumber(details.get("last 7 days")),
    seasonTotalIn:
      parseNumber(details.get("season total")) ?? topSnow.seasonTotal,

    baseTempF: parseTempF(details.get("base temp")),
    summitTempF: parseTempF(details.get("summit temp")),
    wind: details.get("wind") ?? null,
    surfacePrimary: details.get("primary") ?? null,
    surfaceSecondary: details.get("secondary") ?? null,

    lifts,
    trails,
  };
}

// ---------------------------------------------------------------------------
// Snow report header

function parseReportTime(snow: HtmlElement | null, timezone: string) {
  const el = snow?.querySelector(".last-update") ?? null;
  const label = (text(el?.querySelector(".hidden")) ?? "").toLowerCase();
  const iso = parseLocalDateTime(text(el), timezone);
  const isExpected = label.startsWith("expected");
  return {
    updatedAt: isExpected ? null : iso,
    expectedAt: isExpected ? iso : null,
  };
}

/** `.extra-detail` label/value pairs, keyed by lower-case label without the colon. */
function extraDetails(snow: HtmlElement | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!snow) return map;
  for (const row of snow.querySelectorAll(".extra-detail")) {
    const label = text(row.querySelector(".label"));
    const value = text(row.querySelector(".value"));
    if (!label || value === null) continue;
    const key = label.replace(/:\s*$/, "").trim().toLowerCase();
    if (!map.has(key)) map.set(key, value);
  }
  return map;
}

/** "LIFTS 3 of 11" box in the top section. */
function summaryCount(snow: HtmlElement | null, box: "lifts" | "trails") {
  const el = snow?.querySelector(`.report-box.${box}`) ?? null;
  if (!el) return null;
  const open = parseNumber(text(el.querySelector(".primary")));
  const total = parseNumber(text(el.querySelector(".secondary")));
  if (open === null || total === null) return null;
  return { open, total };
}

/** The top "Snow" box, e.g. "0 in Past 24 hours snowfall / 6 in Season Total Depth". */
function topSnowBox(snow: HtmlElement | null) {
  const out = {
    past24h: null as number | null,
    seasonTotal: null as number | null,
  };
  const box = snow?.querySelector(".report-box.snow") ?? null;
  if (!box) return out;
  for (const part of [
    box.querySelector(".main-detail"),
    box.querySelector(".sub-detail"),
  ]) {
    const caption = (
      text(part?.querySelector(".append-type")) ?? ""
    ).toLowerCase();
    const value = parseNumber(text(part?.querySelector(".primary")));
    if (caption.includes("24")) out.past24h = value;
    else if (caption.includes("season")) out.seasonTotal = value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lifts and trails

function parseLifts(root: HtmlElement): LiftReport[] {
  const lifts: LiftReport[] = [];
  for (const row of root.querySelectorAll(".lifts-report .lifts-row")) {
    const name = text(row.querySelector(".data-name"));
    if (!name) continue;
    lifts.push({
      name,
      type:
        row.querySelector(".data-type img")?.getAttribute("title")?.trim() ||
        null,
      status: rowStatus(row, name),
      hours: text(row.querySelector(".data-last")),
    });
  }
  return lifts;
}

function parseTrails(root: HtmlElement): TrailReport[] {
  const trails: TrailReport[] = [];
  for (const row of root.querySelectorAll(".trails-report .trails-row")) {
    const name = text(row.querySelector(".data-name"));
    if (!name) continue;
    const features: string[] = [];
    for (const img of row.querySelectorAll(".data-last img")) {
      const title = img.getAttribute("title")?.trim();
      if (title && !features.includes(title)) features.push(title);
    }
    const area = row.closest(".trails-mountain-area");
    trails.push({
      name,
      difficulty:
        row.querySelector(".data-type img")?.getAttribute("title")?.trim() ||
        null,
      status: rowStatus(row, name),
      area: text(area?.querySelector(".trails-mountain-area-header h3")),
      groomed: features.includes("Groomed"),
      snowmaking: features.includes("Snowmaking"),
      features,
    });
  }
  // Whiteface repeats its park runs under a "Terrain Parks" area; keep one row
  // per trail so open/total counts aren't inflated.
  return dedupeTrails(trails, (kept, dup) => {
    const features = [...kept.features];
    for (const f of dup.features) if (!features.includes(f)) features.push(f);
    return {
      ...kept,
      groomed: kept.groomed || dup.groomed,
      snowmaking: kept.snowmaking || dup.snowmaking,
      features,
    };
  });
}

/** Status from the icon file name (icon-open.svg …), falling back to its title "<name> is open". */
function rowStatus(row: HtmlElement, name: string): LiftStatus | null {
  const img = row.querySelector(".data-icon img");
  if (!img) return null;
  const src = img.getAttribute("src") ?? "";
  const fromSrc = /icon-(open|closed|on-hold|hold)\.svg/i.exec(src)?.[1];
  const title = img.getAttribute("title") ?? "";
  const fromTitle = title.startsWith(name)
    ? title.slice(name.length).replace(/^\s*is\s+/i, "")
    : /\bis\s+(.+)$/i.exec(title)?.[1];
  return normalizeStatus(fromSrc ?? fromTitle ?? null);
}

function normalizeStatus(raw: string | null): LiftStatus | null {
  const s = (raw ?? "").toLowerCase().replace(/[-_]/g, " ").trim();
  if (s === "open") return "open";
  if (s === "closed") return "closed";
  if (s === "on hold" || s === "hold") return "hold";
  return null;
}

function countOpen(rows: { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}

// ---------------------------------------------------------------------------
// Value parsing

const NUM = /-?\d+(?:\.\d+)?/;

/** First number in the text ("of 11" → 11, "0 in" → 0); null if none. */
export function parseNumber(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = NUM.exec(value.replace(/,/g, ""));
  return m ? Number(m[0]) : null;
}

/** "6-12 in" → {6, 12}; "18 in" → {18, 18}; anything else → null. */
export function parseRange(
  value: string | null | undefined,
): { min: number; max: number } | null {
  if (!value) return null;
  const m = /(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/i.exec(value);
  if (m) {
    const a = Number(m[1]),
      b = Number(m[2]);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const n = parseNumber(value);
  return n === null ? null : { min: n, max: n };
}

/** "41°F | 5°C" → 41. Converts if only Celsius is shown. */
export function parseTempF(value: string | null | undefined): number | null {
  if (!value) return null;
  const f = /(-?\d+(?:\.\d+)?)\s*°?\s*F\b/i.exec(value);
  if (f) return Number(f[1]);
  const c = /(-?\d+(?:\.\d+)?)\s*°?\s*C\b/i.exec(value);
  if (c) return Math.round((Number(c[1]) * 9) / 5 + 32);
  return null;
}
