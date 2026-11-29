import { describe, expect, it } from "vitest";
import belleayreHtml from "../../fixtures/orda/belleayre-20261129.html?raw";
import goreHtml from "../../fixtures/orda/gore-20261129.html?raw";
import whitefaceHtml from "../../fixtures/orda/whiteface-20261129.html?raw";
import { getAdapter } from "./index.ts";
import {
  parseNumber,
  parseOrdaConditions,
  parseRange,
  parseTempF,
} from "./orda.ts";

const opts = { timezone: "America/New_York" };
const statusOf = (
  rows: { name: string; status: string | null }[],
  name: string,
) => rows.find((r) => r.name === name)?.status;

describe("parseOrdaConditions: Whiteface (open)", () => {
  const r = parseOrdaConditions(whitefaceHtml, opts);

  it("reads the summary counts, not the header widgets", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      3, 11, 9, 96,
    ]);
  });

  it("converts the report time from Eastern to UTC", () => {
    // "Updated: 5:57 AM , November 28, 2026" (EST, UTC-5)
    expect(r.reportUpdatedAt).toBe("2026-11-28T10:57:00.000Z");
    expect(r.nextReportExpectedAt).toBeNull();
  });

  it("parses snow, weather and surface details", () => {
    expect(r.baseDepthMinIn).toBe(12);
    expect(r.baseDepthMaxIn).toBe(32);
    expect(r.newSnow24hIn).toBeNull(); // not shown on this page
    expect(r.baseTempF).toBe(41);
    expect(r.summitTempF).toBe(28);
    expect(r.wind).toBe("10-20 mph");
    expect(r.surfacePrimary).toBe("Wet Granular");
    expect(r.surfaceSecondary).toBe("Loose Granular");
  });

  it("parses every lift row with type, status and hours", () => {
    expect(r.lifts).toHaveLength(12);
    expect(r.lifts[0]).toEqual({
      name: "Cub Carpet",
      type: "Surface Lift",
      status: "closed",
      hours: "08:30 AM - 04:00 PM",
    });
    expect(
      r.lifts.filter((l) => l.status === "open").map((l) => l.name),
    ).toEqual([
      "Face Lift",
      "Summit Quad",
      "Cloudsplitter Gondola",
      "Cloudsplitter Gondola Ride | Winter",
    ]);
    expect(statusOf(r.lifts, "Warhorse")).toBe("closed");
    expect(r.lifts.every((l) => l.type && l.status && l.hours)).toBe(true);
  });

  it("parses trails with difficulty, area and features", () => {
    // 106 rows on the page; 6 park runs are listed twice (once under "Terrain Parks").
    expect(r.trails).toHaveLength(100);
    expect(r.trails.filter((t) => t.status === "open")).toHaveLength(9);
    expect(r.trails.filter((t) => t.name === "Mixing Bowl")).toEqual([
      expect.objectContaining({
        area: "Lower Mountain",
        status: "open",
        features: ["Freestyle Area"],
      }),
    ]);
    expect(r.trails.find((t) => t.name === "Boreen")).toEqual({
      name: "Boreen",
      difficulty: "Easier",
      status: "open",
      area: "Main Valley Area",
      groomed: true,
      snowmaking: false,
      features: ["Groomed"],
    });
    expect(r.trails.every((t) => t.difficulty && t.area && t.status)).toBe(
      true,
    );
  });
});

describe("parseOrdaConditions: Gore (open, before the morning report)", () => {
  const r = parseOrdaConditions(goreHtml, opts);

  it("reads the summary counts", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      2, 14, 2, 108,
    ]);
  });

  it("treats 'Expected at' as the next report time, not the update time", () => {
    // "Expected at: 9:00 AM , November 29, 2026"
    expect(r.reportUpdatedAt).toBeNull();
    expect(r.nextReportExpectedAt).toBe("2026-11-29T14:00:00.000Z");
  });

  it("parses all snow fields", () => {
    expect(r.newSnow24hIn).toBe(0);
    expect(r.newSnow7dIn).toBe(0);
    expect(r.baseDepthMinIn).toBe(6);
    expect(r.baseDepthMaxIn).toBe(12);
    expect(r.seasonTotalIn).toBe(6);
    expect(r.baseTempF).toBe(45);
    expect(r.summitTempF).toBe(35);
    expect(r.wind).toBe("Light & Variable");
    expect(r.surfacePrimary).toBe("Wet Granular");
    expect(r.surfaceSecondary).toBe("Variable Conditions");
  });

  it("parses lift status, including a row without a type icon", () => {
    expect(r.lifts).toHaveLength(15);
    expect(
      r.lifts.filter((l) => l.status === "open").map((l) => l.name),
    ).toEqual(["Adirondack Express II", "North Quad"]);
    expect(statusOf(r.lifts, "Northwoods Gondola")).toBe("closed");
    expect(r.lifts.find((l) => l.name === "Uphill at The Ski Bowl")).toEqual({
      name: "Uphill at The Ski Bowl",
      type: null,
      status: "closed",
      hours: "08:30 AM - 03:30 PM",
    });
  });

  it("parses trails across mountain areas", () => {
    expect(r.trails).toHaveLength(115);
    expect(new Set(r.trails.map((t) => t.area))).toContain(
      "Cross-Country Trails",
    );
    const jibland = r.trails.find((t) => t.name === "Jibland");
    expect(jibland).toMatchObject({
      area: "Northwoods",
      status: "closed",
      features: ["Freestyle Area"],
    });
    expect(r.trails.find((t) => t.name === "Pete’s Paradise")?.difficulty).toBe(
      "Easier",
    );
  });
});

describe("parseOrdaConditions: Belleayre (pre-season)", () => {
  const r = parseOrdaConditions(belleayreHtml, opts);

  it("parses without errors and leaves every snow field null", () => {
    expect(r.baseDepthMinIn).toBeNull();
    expect(r.baseDepthMaxIn).toBeNull();
    expect(r.newSnow24hIn).toBeNull();
    expect(r.newSnow7dIn).toBeNull();
    expect(r.seasonTotalIn).toBeNull();
    expect(r.baseTempF).toBeNull();
    expect(r.summitTempF).toBeNull();
    expect(r.wind).toBeNull();
    expect(r.surfacePrimary).toBeNull();
    expect(r.surfaceSecondary).toBeNull();
  });

  it("reads the report time (1:06 PM EST)", () => {
    expect(r.reportUpdatedAt).toBe("2026-11-27T18:06:00.000Z");
  });

  it("falls back to row counts when there is no summary box", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 8, 0, 67,
    ]);
  });

  it("still lists lifts and trails, all closed", () => {
    expect(r.lifts).toHaveLength(8);
    expect(r.lifts.every((l) => l.status === "closed")).toBe(true);
    expect(statusOf(r.lifts, "Overlook Quad")).toBe("closed");
    expect(r.lifts.find((l) => l.name === "Thunderhawk Carpet")?.hours).toBe(
      "09:00 AM - 03:45 PM",
    );
    expect(r.trails).toHaveLength(67);
    expect(r.trails.every((t) => t.status === "closed")).toBe(true);
  });
});

describe("parseOrdaConditions: edge cases", () => {
  it("returns an empty report for a page without the plugin markup", () => {
    const r = parseOrdaConditions(
      "<html><body><p>Maintenance</p></body></html>",
      opts,
    );
    expect(r.lifts).toEqual([]);
    expect(r.trails).toEqual([]);
    expect(r.liftsTotal).toBeNull();
    expect(r.reportUpdatedAt).toBeNull();
  });

  it("maps the on-hold icon to 'hold'", () => {
    const html = `<section class="lifts-report"><div class="lifts-row">
      <div class="data-type"><img title="Quad"></div><div class="data-name">Test Lift</div>
      <div class="data-icon"><img src="/icons/icon-on-hold.svg" title="Test Lift is on hold"></div>
      <div class="data-last"></div></div></section>`;
    expect(parseOrdaConditions(html, opts).lifts[0]?.status).toBe("hold");
  });

  it("uses the status title when the icon name is unknown", () => {
    const html = `<section class="trails-report"><div class="trails-row">
      <div class="data-name">Test Trail</div>
      <div class="data-icon"><img src="/x.svg" title="Test Trail is open"></div>
      <div class="data-last"><img title="Snowmaking"></div></div></section>`;
    const t = parseOrdaConditions(html, opts).trails[0];
    expect(t).toMatchObject({
      status: "open",
      snowmaking: true,
      groomed: false,
      area: null,
    });
  });
});

describe("value helpers", () => {
  it("parses base depth ranges", () => {
    expect(parseRange("6-12 in")).toEqual({ min: 6, max: 12 });
    expect(parseRange("12 – 32 in")).toEqual({ min: 12, max: 32 });
    expect(parseRange("18 in")).toEqual({ min: 18, max: 18 });
    expect(parseRange("N/A")).toBeNull();
    expect(parseRange(null)).toBeNull();
  });

  it("parses numbers and temperatures", () => {
    expect(parseNumber("of 11")).toBe(11);
    expect(parseNumber("1,234 in")).toBe(1234);
    expect(parseNumber("--")).toBeNull();
    expect(parseTempF("41°F | 5°C")).toBe(41);
    expect(parseTempF("-4°F | -20°C")).toBe(-4);
    expect(parseTempF("-20°C")).toBe(-4);
    expect(parseTempF("n/a")).toBeNull();
  });
});

describe("adapter registry", () => {
  it("looks up the ORDA adapter by name", () => {
    expect(getAdapter("orda")).toBe(parseOrdaConditions);
  });
  it("throws for an unknown adapter", () => {
    expect(() => getAdapter("nope")).toThrow(/Unknown conditions adapter/);
  });
});
