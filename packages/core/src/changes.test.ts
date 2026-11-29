import { describe, expect, it } from "vitest";
import whitefaceHtml from "../fixtures/orda/whiteface-20261129.html?raw";
import { parseOrdaConditions } from "./adapters/orda.ts";
import {
  diffSnapshots,
  diffTerrain,
  formatNetOpenChange,
  isEmptyDiff,
  netOpenChange,
  statusChangeKind,
  type TerrainRowLike,
} from "./changes.ts";

const lift = (name: string, status: string | null): TerrainRowLike => ({
  name,
  status,
});
const trail = (
  name: string,
  status: string | null,
  extra: Partial<TerrainRowLike> = {},
): TerrainRowLike => ({ name, status, area: "Main", ...extra });
const names = (list: { name: string }[]) => list.map((c) => c.name);

describe("statusChangeKind", () => {
  it("classifies status moves", () => {
    expect(statusChangeKind("closed", "open")).toBe("opened");
    expect(statusChangeKind("hold", "open")).toBe("opened");
    expect(statusChangeKind(null, "open")).toBe("opened");
    expect(statusChangeKind("open", "closed")).toBe("closed");
    expect(statusChangeKind("hold", "closed")).toBe("closed");
    expect(statusChangeKind("open", "hold")).toBe("on_hold");
    expect(statusChangeKind("closed", "hold")).toBe("on_hold");
    expect(statusChangeKind("open", "open")).toBeNull();
    expect(statusChangeKind(null, "closed")).toBeNull();
    expect(statusChangeKind("open", null)).toBeNull();
  });
});

describe("diffTerrain", () => {
  it("finds opened, closed and on-hold rows", () => {
    const d = diffTerrain(
      [
        lift("Face Lift", "closed"),
        lift("Bear Den", "open"),
        lift("Little Whiteface", "open"),
        lift("Kids Kampus", "closed"),
      ],
      [
        lift("Face Lift", "open"),
        lift("Bear Den", "closed"),
        lift("Little Whiteface", "hold"),
        lift("Kids Kampus", "closed"),
      ],
    );
    expect(names(d.opened)).toEqual(["Face Lift"]);
    expect(d.opened[0]).toMatchObject({ from: "closed", to: "open" });
    expect(names(d.closed)).toEqual(["Bear Den"]);
    expect(names(d.onHold)).toEqual(["Little Whiteface"]);
    expect(d.netOpen).toBe(-1);
    expect(d.added).toEqual([]);
    expect(d.removed).toEqual([]);
  });

  it("reports newly groomed and newly on snowmaking, not the reverse", () => {
    const d = diffTerrain(
      [
        trail("Excelsior", "open", { groomed: false, snowmaking: true }),
        trail("Paron's Run", "open", { groomed: true, snowmaking: false }),
        trail("Skyward", "closed"),
      ],
      [
        trail("Excelsior", "open", { groomed: true, snowmaking: false }),
        trail("Paron's Run", "open", { groomed: false, snowmaking: true }),
        trail("Skyward", "closed", { snowmaking: true }),
      ],
    );
    expect(names(d.groomed)).toEqual(["Excelsior"]);
    expect(names(d.snowmaking)).toEqual(["Paron's Run", "Skyward"]);
    expect(d.opened).toEqual([]);
    expect(d.closed).toEqual([]);
    expect(d.netOpen).toBe(0);
  });

  it("matches names regardless of case, quotes and spacing", () => {
    const d = diffTerrain(
      [trail("Paron’s  Run", "closed")],
      [trail("paron's run", "open")],
    );
    expect(names(d.opened)).toEqual(["paron's run"]);
    expect(d.renamed).toEqual([]);
    expect(d.opened[0]!.renamedFrom).toBeUndefined();
  });

  it("follows renames by a looser name and by contained words", () => {
    const d = diffTerrain(
      [
        trail("Upper Valley", "closed"),
        trail("Mixing Bowl Trail", "closed"),
        lift("Face Lift (Quad)", "open"),
        trail("Skyward", "closed"),
      ],
      [
        trail("Upper Valley Run", "open"),
        trail("Mixing-Bowl", "open"),
        lift("Face", "open"),
        trail("Skyward", "closed"),
      ],
    );
    expect(d.renamed).toHaveLength(3);
    expect(d.renamed).toEqual(
      expect.arrayContaining([
        { from: "Upper Valley", to: "Upper Valley Run" },
        { from: "Mixing Bowl Trail", to: "Mixing-Bowl" },
        { from: "Face Lift (Quad)", to: "Face" },
      ]),
    );
    expect(names(d.opened)).toEqual(["Upper Valley Run", "Mixing-Bowl"]);
    expect(d.opened[0]!.renamedFrom).toBe("Upper Valley");
    expect(d.added).toEqual([]);
    expect(d.removed).toEqual([]);
  });

  it("doesn't guess when a rename is ambiguous", () => {
    const d = diffTerrain(
      [trail("Valley", "closed")],
      [trail("Upper Valley", "open"), trail("Lower Valley", "open")],
    );
    expect(d.renamed).toEqual([]);
    expect(names(d.removed)).toEqual(["Valley"]);
    expect(names(d.added)).toEqual(["Upper Valley", "Lower Valley"]);
    // Newly listed open rows still count as opened.
    expect(names(d.opened)).toEqual(["Upper Valley", "Lower Valley"]);
    expect(d.netOpen).toBe(2);
  });

  it("lists missing rows as removed, never as closed", () => {
    const d = diffTerrain(
      [lift("Face Lift", "open"), lift("Bear Den", "open")],
      [lift("Face Lift", "open"), lift("Summit Quad", "closed")],
    );
    expect(d.closed).toEqual([]);
    expect(names(d.removed)).toEqual(["Bear Den"]);
    expect(d.removed[0]).toMatchObject({ from: "open", to: null });
    expect(names(d.added)).toEqual(["Summit Quad"]);
    expect(d.opened).toEqual([]);
  });

  it("collapses duplicate listings to the more open one", () => {
    const d = diffTerrain(
      [trail("Boreen", "closed")],
      [
        trail("Boreen", "closed", { area: "Main" }),
        trail("Boreen", "open", { area: "Terrain Parks" }),
      ],
    );
    expect(names(d.opened)).toEqual(["Boreen"]);
    expect(d.netOpen).toBe(1);
  });

  it("handles a pre-season page with no lifts", () => {
    const opening = [lift("Face Lift", "open"), lift("Bear Den", "closed")];
    const fromEmpty = diffTerrain([], opening);
    expect(names(fromEmpty.opened)).toEqual(["Face Lift"]);
    expect(fromEmpty.closed).toEqual([]);
    expect(fromEmpty.added).toEqual([]); // nothing to compare against
    expect(fromEmpty.netOpen).toBeNull();
    expect(fromEmpty.listMissing).toBe(false);

    const toEmpty = diffTerrain(opening, []);
    expect(toEmpty.closed).toEqual([]);
    expect(toEmpty.removed).toEqual([]);
    expect(toEmpty.netOpen).toBeNull();
    expect(toEmpty.listMissing).toBe(true);

    const bothEmpty = diffTerrain([], []);
    expect(bothEmpty.listMissing).toBe(false);
    expect(isEmptyDiff({ lifts: bothEmpty, trails: bothEmpty })).toBe(true);
  });
});

describe("diffSnapshots against a parsed report", () => {
  const r = parseOrdaConditions(whitefaceHtml, {
    timezone: "America/New_York",
  });

  it("finds nothing between a report and itself", () => {
    const d = diffSnapshots(r, r);
    expect(isEmptyDiff(d)).toBe(true);
    expect(d.lifts.netOpen).toBe(0);
    expect(d.trails.netOpen).toBe(0);
  });

  it("finds the changes made to a copy", () => {
    const firstOpenLift = r.lifts.find((l) => l.status === "open")!;
    const firstClosedTrail = r.trails.find((t) => t.status === "closed")!;
    const next = {
      lifts: r.lifts.map((l) =>
        l === firstOpenLift ? { ...l, status: "hold" as const } : l,
      ),
      trails: r.trails.map((t) =>
        t.name === firstClosedTrail.name
          ? { ...t, status: "open" as const, groomed: true }
          : t,
      ),
    };
    const d = diffSnapshots(r, next);
    expect(names(d.lifts.onHold)).toEqual([firstOpenLift.name]);
    expect(names(d.trails.opened)).toEqual([firstClosedTrail.name]);
    expect(names(d.trails.groomed)).toContain(firstClosedTrail.name);
    expect(d.lifts.netOpen).toBe(-1);
    expect(d.trails.netOpen).toBe(1);
  });
});

describe("netOpenChange and formatNetOpenChange", () => {
  it("formats signed counts", () => {
    const c = netOpenChange(
      { lifts_open: 1, trails_open: 3 },
      { lifts_open: 3, trails_open: 9 },
    );
    expect(c).toEqual({ lifts: 2, trails: 6 });
    expect(formatNetOpenChange(c)).toBe("+2 lifts, +6 trails");
    expect(formatNetOpenChange({ lifts: -1, trails: 0 })).toBe("−1 lift");
    expect(formatNetOpenChange({ lifts: 0, trails: 1 })).toBe("+1 trail");
  });

  it("is null when nothing moved or the counts are unknown", () => {
    expect(formatNetOpenChange({ lifts: 0, trails: 0 })).toBeNull();
    const unknown = netOpenChange(
      { lifts_open: null, trails_open: 2 },
      { lifts_open: 2, trails_open: null },
    );
    expect(unknown).toEqual({ lifts: null, trails: null });
    expect(formatNetOpenChange(unknown)).toBeNull();
  });
});
