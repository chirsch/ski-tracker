// Parser for the "propsnow" snow report pages (Indy Pass): Jay Peak and
// Waterville Valley. Both resorts host the same report software on their own
// subdomain, and their main sites embed it in a frame:
//
//   https://digital.jaypeakresort.com/conditions/snow-report/snow-report/
//   https://features.waterville.com/propsnow/
//
//   dl.SnowReport-measure      <dt>label</dt><dd>value</dd> pairs: snowfall,
//                              base depth, "Open Trails" (8 / 82 or 22 Trails),
//                              "Open Lifts", primary and secondary surface
//   .update-info dd            Jay: "Saturday December 19 at 7:37 AM" (no year)
//   .date-info dd              Waterville: "Updated:" then "02:30pm, December 19, 2026"
//   article.SnowReport-Lift    h3 name, .time-lift hours, type and status icons
//   section.SnowReport-section--trails
//                              one section per difficulty ("Beginner", "Expert
//                              Only", "Intermediate Glade", "Terrain Park"),
//                              with article.SnowReport-Trail rows
//
// Icons are <i class="pti pti-…">: open, closed, open-partial, groomed,
// snowmaking / snow-making-new; section icons easiest, more-difficult,
// most-difficult, expert-only, glades--<difficulty>, terrain.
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
import { countOpen, range, ratio, upper } from "./numbers.ts";

export function parsePropsnowConditions(
  html: string,
  opts: AdapterOptions,
): ConditionsReport {
  const doc = parseHtml(html);
  if (!doc.querySelector(".SnowReport"))
    throw new Error("no .SnowReport found");

  const measures = new Map<string, string>();
  for (const dl of doc.querySelectorAll("dl.SnowReport-measure")) {
    const label = text(dl.querySelector("dt"))?.toLowerCase();
    const value = text(dl.querySelector("dd"));
    if (label && value !== null && !measures.has(label))
      measures.set(label, value);
  }
  const measure = (...labels: string[]) => {
    for (const l of labels) {
      const v = measures.get(l);
      if (v !== undefined) return v;
    }
    return null;
  };

  const lifts = parseLifts(doc);
  const trails = parseTrails(doc);
  const alpine = trails.filter((t) => !t.features.includes("Terrain Park"));

  const [liftsOpen, liftsTotal] = ratio(measure("open lifts"));
  const [trailsOpen, trailsTotal] = ratio(measure("open trails"));
  const [baseMin, baseMax] = range(measure("base depth"));

  return {
    reportUpdatedAt: parseUpdated(doc, opts),
    nextReportExpectedAt: null,

    // Jay Peak shows "4 / 9"; Waterville only "4 Lifts", so the totals come
    // from the lists there (terrain parks aren't counted as trails).
    liftsOpen: liftsOpen ?? countOpen(lifts),
    liftsTotal: liftsTotal ?? lifts.length,
    trailsOpen: trailsOpen ?? countOpen(alpine),
    trailsTotal: trailsTotal ?? alpine.length,

    baseDepthMinIn: baseMin,
    baseDepthMaxIn: baseMax,
    newSnow24hIn: upper(measure("last 24 hours", "past 24 hours")),
    newSnow7dIn: upper(measure("last 7 days", "past 7 days")),
    seasonTotalIn: upper(measure("season total")),

    // Open-Meteo covers temperatures and wind for these mountains.
    baseTempF: null,
    summitTempF: null,
    wind: null,
    surfacePrimary: measure("primary surface"),
    surfaceSecondary: measure("secondary surface"),

    lifts,
    trails,
  };
}

/** The pti-* icon names inside an element. */
function icons(el: HtmlElement): string[] {
  const out: string[] = [];
  for (const i of el.querySelectorAll("i.pti")) {
    for (const c of i.className.split(/\s+/))
      if (c.startsWith("pti-")) out.push(c.slice(4));
  }
  return out;
}

function statusFrom(names: readonly string[]): LiftStatus | null {
  for (const n of names) {
    if (n === "open" || n === "open-partial") return "open";
    if (n === "hold" || n === "on-hold" || n === "delayed") return "hold";
    if (n === "closed") return "closed";
  }
  return null;
}

function parseLifts(doc: HtmlElement): LiftReport[] {
  const rows: LiftReport[] = [];
  for (const a of doc.querySelectorAll("article.SnowReport-Lift")) {
    const name = text(a.querySelector(".SnowReport-feature-title"));
    if (!name) continue;
    const status = a.querySelector(".SnowReport-item-status");
    rows.push({
      name,
      type: text(a.querySelector(".SnowReport-item-type .SnowReport-sr-label")),
      status: status ? statusFrom(icons(status)) : null,
      hours: text(a.querySelector(".time-lift")),
    });
  }
  return rows;
}

function parseTrails(doc: HtmlElement): TrailReport[] {
  const rows: TrailReport[] = [];
  for (const section of doc.querySelectorAll(
    "section.SnowReport-section--trails",
  )) {
    const title = section.querySelector(".SnowReport-section-title");
    const area = text(title);
    const sectionIcons = title ? icons(title) : [];
    const kind = sectionIcons[0] ?? "";
    const glades = kind.startsWith("glades--");
    const park = kind === "terrain" || /terrain park/i.test(area ?? "");
    const key = difficultyKey(glades ? kind.slice("glades--".length) : kind);

    for (const a of section.querySelectorAll("article.SnowReport-Trail")) {
      const name = text(a.querySelector(".SnowReport-feature-title"));
      if (!name) continue;
      const rowIcons = icons(a);
      const groomed = rowIcons.includes("groomed");
      const snowmaking = rowIcons.some((n) => /^snow-?making/.test(n));
      const features: string[] = [];
      if (groomed) features.push("Groomed");
      if (snowmaking) features.push("Snowmaking");
      if (glades) features.push("Glades");
      if (park) features.push("Terrain Park");
      if (rowIcons.includes("open-partial")) features.push("Partially Open");
      rows.push({
        name,
        difficulty: key ? DIFFICULTY_LABELS[key] : null,
        status: statusFrom(rowIcons),
        area,
        groomed,
        snowmaking,
        features,
      });
    }
  }
  return dedupeTrails(rows);
}

/**
 * "02:30pm, December 19, 2026" (Waterville) or "Saturday December 19 at
 * 7:37 AM" (Jay Peak, no year: the year is the one that puts the date nearest
 * to the fetch time).
 */
function parseUpdated(doc: HtmlElement, opts: AdapterOptions): string | null {
  const candidates: string[] = [];
  const jay = text(doc.querySelector(".update-info dd"));
  if (jay) candidates.push(jay);
  for (const dl of doc.querySelectorAll("dl.date-info")) {
    const dds = [...dl.querySelectorAll("dd")].map((d) => text(d) ?? "");
    if (/updated/i.test(dds[0] ?? "") && dds[1]) candidates.push(dds[1]);
  }
  for (const c of candidates) {
    const withYear = parseLocalDateTime(c, opts.timezone);
    if (withYear) return withYear;
    const m =
      /([A-Za-z]{3,9}) (\d{1,2})\b.*?(\d{1,2}:\d{2}\s*[AaPp]\.?[Mm]\.?)/.exec(
        c,
      );
    if (!m) continue;
    const now = (opts.now ?? new Date()).getTime();
    const year = new Date(now).getUTCFullYear();
    let best: string | null = null;
    for (const y of [year - 1, year, year + 1]) {
      const iso = parseLocalDateTime(
        `${m[1]} ${m[2]}, ${y} ${m[3]}`,
        opts.timezone,
      );
      if (!iso) continue;
      if (
        best === null ||
        Math.abs(Date.parse(iso) - now) < Math.abs(Date.parse(best) - now)
      )
        best = iso;
    }
    if (best) return best;
  }
  return null;
}
