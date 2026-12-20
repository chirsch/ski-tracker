import { describe, expect, it } from "vitest";
import attitashSnow from "../../fixtures/vail/attitash-snow-20261129.html?raw";
import attitashTerrain from "../../fixtures/vail/attitash-terrain-20261129.html?raw";
import hunterSnow from "../../fixtures/vail/hunter-snow-20261129.html?raw";
import hunterTerrain from "../../fixtures/vail/hunter-terrain-20261129.html?raw";
import mountSnowSnow from "../../fixtures/vail/mount-snow-snow-20261129.html?raw";
import mountSnowTerrain from "../../fixtures/vail/mount-snow-terrain-20261129.html?raw";
import okemoSnow from "../../fixtures/vail/okemo-snow-20261129.html?raw";
import okemoTerrain from "../../fixtures/vail/okemo-terrain-20261129.html?raw";
import stoweSnow from "../../fixtures/vail/stowe-snow-20261129.html?raw";
import stoweTerrain from "../../fixtures/vail/stowe-terrain-20261129.html?raw";
import sunapeeSnow from "../../fixtures/vail/sunapee-snow-20261129.html?raw";
import sunapeeTerrain from "../../fixtures/vail/sunapee-terrain-20261129.html?raw";
import wildcatSnow from "../../fixtures/vail/wildcat-snow-20261129.html?raw";
import wildcatTerrain from "../../fixtures/vail/wildcat-terrain-20261129.html?raw";
import { contentHash } from "../contentHash.ts";
import { joinPages } from "../pages.ts";
import { difficultyKey } from "../trails.ts";
import { getAdapter } from "./index.ts";
import {
  difficultyLabel,
  lastAssignment,
  liftStatus,
  parseVailConditions,
} from "./vail.ts";

const opts = { timezone: "America/New_York" };
const parse = (terrain: string, snow: string) =>
  parseVailConditions(joinPages([terrain, snow]), opts);

describe("parseVailConditions: Stowe (open)", () => {
  const r = parse(stoweTerrain, stoweSnow);

  it("reads each lift's wait time when the feed has one", () => {
    // The fixture has a few 0s and the rest null.
    const waits = r.lifts.map((l) => l.waitMinutes);
    expect(waits).toContain(0);
    expect(waits).toContain(null);
    // The page carries two copies of the feed, so change every null.
    const withWait = stoweTerrain.replaceAll(
      /"WaitTimeInMinutes":null/g,
      '"WaitTimeInMinutes":11',
    );
    expect(
      parse(withWait, stoweSnow).lifts.map((l) => l.waitMinutes),
    ).toContain(11);
  });

  it("counts lifts and trails from the feed", () => {
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      r.lifts.filter((l) => l.status === "open").length,
      12,
      8,
      130,
    ]);
    expect(r.liftsOpen).toBeGreaterThan(0);
  });

  it("reads the snow report", () => {
    // "Updated November 28, 2026 at 2:25 PM EST"
    expect(r.reportUpdatedAt).toBe("2026-11-28T19:25:00.000Z");
    expect(r.baseDepthMinIn).toBe(12);
    expect(r.baseDepthMaxIn).toBe(12);
    expect(r.newSnow24hIn).toBe(2);
    expect(r.newSnow7dIn).toBe(2);
    expect(r.seasonTotalIn).toBe(9);
    expect(r.surfacePrimary).toBe("Variable");
    expect([r.baseTempF, r.summitTempF, r.wind]).toEqual([null, null, null]);
  });

  it("parses lift rows", () => {
    const statuses = new Set(r.lifts.map((l) => l.status));
    expect([...statuses].every((s) => s === "open" || s === "closed")).toBe(
      true,
    );
    expect(r.lifts.every((l) => l.name && l.type)).toBe(true);
  });

  it("parses trail rows with area and a difficulty the app understands", () => {
    const t = r.trails.find((x) => x.name === "Birch Glades");
    expect(t).toMatchObject({
      difficulty: "Green",
      area: "Mt. Mansfield - FourRunner",
      status: "closed",
    });
    for (const row of r.trails.filter((x) => x.difficulty !== "Terrain Park"))
      expect(difficultyKey(row.difficulty)).not.toBeNull();
    expect(r.trails.some((x) => x.difficulty === "Double Black")).toBe(true);
  });

  it("is registered as the `vail` adapter", () => {
    expect(getAdapter("vail")).toBe(parseVailConditions);
  });
});

describe("parseVailConditions: closed and pre-season pages", () => {
  it("Hunter: lifts listed, all closed, no trails yet, last season's report", () => {
    const r = parse(hunterTerrain, hunterSnow);
    expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
      0, 12, 0, 0,
    ]);
    expect(r.lifts.find((l) => l.name === "Kaatskill Flyer")).toMatchObject({
      type: "six",
      status: "closed",
      hours: "09:00 - 16:00",
    });
    // "Updated June 23, 2026 at 6:22 PM EDT"
    expect(r.reportUpdatedAt).toBe("2026-06-23T22:22:00.000Z");
    expect(r.baseDepthMinIn).toBe(0);
    expect(r.surfacePrimary).toBe("Low Snowfall");
  });

  it("Attitash and Sunapee: empty feed is 0 of 0, not unknown", () => {
    for (const [terrain, snow] of [
      [attitashTerrain, attitashSnow],
      [sunapeeTerrain, sunapeeSnow],
    ] as const) {
      const r = parse(terrain, snow);
      expect([r.liftsOpen, r.liftsTotal, r.trailsOpen, r.trailsTotal]).toEqual([
        0, 0, 0, 0,
      ]);
      expect(r.reportUpdatedAt).not.toBeNull();
    }
  });

  it("Okemo, Mount Snow, Wildcat: closed lifts, trails listed", () => {
    const counts = [
      parse(okemoTerrain, okemoSnow),
      parse(mountSnowTerrain, mountSnowSnow),
      parse(wildcatTerrain, wildcatSnow),
    ].map((r) => [r.liftsOpen, r.liftsTotal, r.trailsTotal]);
    expect(counts).toEqual([
      [0, 21, 130],
      [0, 17, 85], // 86 rows, but two are named "Ledge" (Blue and Black) and rows are keyed by name
      [0, 5, 48],
    ]);
  });

  it("Mount Snow's snow report: empty surface becomes null", () => {
    const r = parse(mountSnowTerrain, mountSnowSnow);
    expect(r.surfacePrimary).toBeNull();
    expect(r.seasonTotalIn).toBe(5);
  });
});

describe("parseVailConditions: partial input", () => {
  it("terrain page alone: snow fields are null", () => {
    const r = parseVailConditions(stoweTerrain, opts);
    expect(r.liftsTotal).toBe(12);
    expect([r.reportUpdatedAt, r.baseDepthMinIn, r.newSnow24hIn]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("snow page alone: counts are null", () => {
    const r = parseVailConditions(stoweSnow, opts);
    expect([r.liftsTotal, r.trailsTotal]).toEqual([null, null]);
    expect(r.baseDepthMinIn).toBe(12);
  });

  it("throws on a page with neither (layout change or error page)", () => {
    expect(() =>
      parseVailConditions("<html><title>Waiting room</title></html>", opts),
    ).toThrow(/TerrainStatusFeed/);
  });

  it("order of pages doesn't change the report", () => {
    expect(contentHash(parse(stoweTerrain, stoweSnow))).toBe(
      contentHash(
        parseVailConditions(joinPages([stoweSnow, stoweTerrain]), opts),
      ),
    );
  });
});

describe("vail helpers", () => {
  it("maps lift statuses, numeric and word forms", () => {
    expect([0, 1, 2, 3].map(liftStatus)).toEqual([
      "closed",
      "open",
      "hold",
      "closed",
    ]);
    expect(
      ["Open", "Hold", "Scheduled", "Closed", "???"].map(liftStatus),
    ).toEqual(["open", "hold", "closed", "closed", null]);
  });

  it("spaces out difficulty labels", () => {
    expect(
      ["DoubleBlack", "TerrainPark", "Blue", "", null].map(difficultyLabel),
    ).toEqual(["Double Black", "Terrain Park", "Blue", null, null]);
    expect(difficultyKey("Double Black")).toBe("expert");
  });

  it("finds the last assignment and ignores braces inside strings", () => {
    const text =
      'FR.x = {"a":1};\nFR.x = {"a":"} not the end {","b":{"c":2}}; FR.y = {"z":0};';
    expect(lastAssignment(text, "FR.x")).toEqual({
      a: "} not the end {",
      b: { c: 2 },
    });
    expect(lastAssignment(text, "FR.missing")).toBeNull();
  });
});
