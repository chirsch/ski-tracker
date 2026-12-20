// Parser for Burke Mountain (Indy Pass). The weather and conditions page is a
// server-rendered Joomla (YOOtheme) page:
//
//   https://www.skiburke.com/the-mountain/weather-conditions
//
//   .el-item cards             .el-title value over .el-meta label: "1 Day",
//                              "7 Days", "Season", "Lifts" ("1/5"),
//                              "Trails" ("3/41"), "Base Depth" ('5-30"')
//   headings + div.fs-table    "Lift Status", "Trail Map", "Glades",
//                              "Terrain Parks", "Uphill Routes", each followed
//                              by a table of tr.fs-table-row
//
// Icons are <span uk-icon="icon: …">:
//   lifts   an icon in the "Open" column (circle-check) or "Closed" column (x-square)
//   trails  column 0 difficulty: bootstrap-filled--circle (green),
//           bootstrap-filled--square (blue), poker-diamonds (one black, two
//           double black); column 2 status: circle-check open, x-square closed,
//           snowflake snowmaking, snowplow groomed
//
// The page has no report time and no surface; Open-Meteo covers weather.
import { parseHtml, text, type HtmlElement } from "../dom.ts";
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
import { countOpen, range, ratio, upper } from "./numbers.ts";

export function parseBurkeConditions(html: string): ConditionsReport {
  const doc = parseHtml(html);
  const cards = new Map<string, string | null>();
  for (const card of doc.querySelectorAll(".el-item")) {
    const label = text(card.querySelector(".el-meta"))?.toLowerCase();
    if (label && !cards.has(label))
      cards.set(label, text(card.querySelector(".el-title")));
  }

  const lifts: LiftReport[] = [];
  const trails: TrailReport[] = [];
  let section = "";
  for (const el of doc.querySelectorAll("h1, h2, h3, div.fs-table")) {
    if (!el.className.split(/\s+/).includes("fs-table")) {
      section = text(el) ?? section;
      continue;
    }
    if (/lift status/i.test(section)) lifts.push(...parseLifts(el));
    else if (/trail map|glades|terrain park/i.test(section))
      trails.push(...parseTrails(el, section));
    // "Uphill Routes" aren't lift-served terrain.
  }
  if (lifts.length === 0 && trails.length === 0 && !cards.has("trails"))
    throw new Error("no Burke lift or trail status found");

  const unique = dedupeTrails(trails);
  const [liftsOpen, liftsTotal] = ratio(cards.get("lifts"));
  const [trailsOpen, trailsTotal] = ratio(cards.get("trails"));
  const [baseMin, baseMax] = range(cards.get("base depth"));

  return {
    reportUpdatedAt: null,
    nextReportExpectedAt: null,

    liftsOpen: liftsOpen ?? countOpen(lifts),
    liftsTotal: liftsTotal ?? lifts.length,
    trailsOpen: trailsOpen ?? countOpen(unique),
    trailsTotal: trailsTotal ?? unique.length,

    baseDepthMinIn: baseMin,
    baseDepthMaxIn: baseMax,
    newSnow24hIn: upper(cards.get("1 day")),
    newSnow7dIn: upper(cards.get("7 days")),
    seasonTotalIn: upper(cards.get("season")),

    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: null,
    surfaceSecondary: null,

    lifts,
    trails: unique,
  };
}

/** The uk-icon names in an element: "icon: fa6-solid--circle-check" → "fa6-solid--circle-check". */
function icons(el: HtmlElement | null): string[] {
  if (!el) return [];
  return [...el.querySelectorAll("[uk-icon]")].map((i) =>
    (i.getAttribute("uk-icon") ?? "")
      .replace(/^\s*icon:\s*/, "")
      .split(";")[0]!
      .trim(),
  );
}

function statusOf(names: readonly string[]): LiftStatus | null {
  if (names.some((n) => n.includes("circle-check"))) return "open";
  if (names.some((n) => /hold|pause|clock/.test(n))) return "hold";
  if (names.some((n) => n.includes("x-square"))) return "closed";
  return null;
}

function cell(row: HtmlElement, i: number): HtmlElement | null {
  return row.querySelector(`.fs-table-column-${i}`);
}

function parseLifts(table: HtmlElement): LiftReport[] {
  const rows: LiftReport[] = [];
  for (const tr of table.querySelectorAll("tr.fs-table-row")) {
    const name = text(cell(tr, 0));
    if (!name) continue;
    const open = icons(cell(tr, 1));
    const closed = icons(cell(tr, 2));
    rows.push({
      name,
      type: null,
      status:
        open.length > 0 ? "open" : closed.length > 0 ? statusOf(closed) : null,
      hours: null,
    });
  }
  return rows;
}

function difficultyOf(names: readonly string[]): DifficultyKey | null {
  const diamonds = names.filter((n) => n.includes("diamond")).length;
  if (diamonds >= 2) return "expert";
  if (diamonds === 1) return "most_difficult";
  if (names.some((n) => n.endsWith("--square"))) return "more_difficult";
  if (names.some((n) => n.endsWith("--circle"))) return "easier";
  return null;
}

function parseTrails(table: HtmlElement, section: string): TrailReport[] {
  const glades = /glades/i.test(section);
  const park = /terrain park/i.test(section);
  const rows: TrailReport[] = [];
  for (const tr of table.querySelectorAll("tr.fs-table-row")) {
    const name = text(cell(tr, 1));
    if (!name) continue;
    const status = icons(cell(tr, 2));
    const dk = park ? null : difficultyOf(icons(cell(tr, 0)));
    const groomed = status.some((n) => n.includes("snowplow"));
    const snowmaking = status.some((n) => n.includes("snowflake"));
    const features: string[] = [];
    if (groomed) features.push("Groomed");
    if (snowmaking) features.push("Snowmaking");
    if (glades) features.push("Glades");
    if (park) features.push("Terrain Park");
    rows.push({
      name,
      difficulty: dk ? DIFFICULTY_LABELS[dk] : null,
      status: statusOf(status),
      area: glades ? "Glades" : park ? "Terrain Parks" : null,
      groomed,
      snowmaking,
      features,
    });
  }
  return rows;
}
