import { describe, expect, it } from "vitest";
import { assembleDashboard } from "./assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "./fixtures";
import {
  parseShow,
  passesByMountain,
  resolveFilter,
  type MountainGroup,
} from "./filter";

const mountains = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);
const idOf = (slug: string) => mountains.find((m) => m.slug === slug)!.id;
const slugs = (r: { shown: { slug: string }[] }) =>
  r.shown.map((m) => m.slug).sort();

const groups: MountainGroup[] = [
  {
    slug: "ski3",
    name: "Ski3 Pass",
    kind: "pass",
    mountainIds: new Set([idOf("gore"), idOf("whiteface"), idOf("belleayre")]),
  },
  {
    slug: "adirondacks",
    name: "Adirondacks",
    kind: "region",
    mountainIds: new Set([idOf("gore"), idOf("whiteface")]),
  },
  { slug: "empty", name: "Empty", kind: "pass", mountainIds: new Set([999]) },
];

describe("parseShow", () => {
  it("takes slugs and ignores anything else", () => {
    expect(parseShow("epic")).toBe("epic");
    expect(parseShow(["mount-snow", "x"])).toBe("mount-snow");
    for (const bad of [undefined, "", "Epic", "a b", "-x", "x".repeat(61)]) {
      expect(parseShow(bad)).toBeNull();
    }
  });
});

describe("resolveFilter", () => {
  it("defaults to followed mountains, else all", () => {
    const followed = new Set([idOf("gore")]);
    expect(resolveFilter(mountains, followed, groups, null)).toMatchObject({
      current: "following",
      fallback: "following",
    });
    expect(slugs(resolveFilter(mountains, followed, groups, null))).toEqual([
      "gore",
    ]);
    expect(resolveFilter(mountains, new Set(), groups, null).current).toBe(
      "all",
    );
  });

  it("filters to a group", () => {
    const r = resolveFilter(mountains, new Set(), groups, "adirondacks");
    expect(r.current).toBe("adirondacks");
    expect(slugs(r)).toEqual(["gore", "whiteface"]);
  });

  it("lists built-ins, then groups by kind, skipping empty groups", () => {
    const r = resolveFilter(mountains, new Set([idOf("gore")]), groups, null);
    expect(
      r.sections.map((s) => [s.label, s.options.map((o) => o.value)]),
    ).toEqual([
      [null, ["following", "all"]],
      ["Passes", ["ski3"]],
      ["Regions", ["adirondacks"]],
    ]);
    expect(r.sections[1].options[0]).toEqual({
      value: "ski3",
      label: "Ski3 Pass",
      count: 3,
    });
  });

  it("falls back on unknown or unavailable choices", () => {
    expect(resolveFilter(mountains, null, groups, "following").current).toBe(
      "all",
    );
    expect(resolveFilter(mountains, null, null, "ski3").current).toBe("all");
    expect(resolveFilter(mountains, null, groups, "empty").current).toBe("all");
    const noFollows = resolveFilter(mountains, null, null, null);
    expect(noFollows.sections).toEqual([
      {
        label: null,
        options: [{ value: "all", label: "All mountains", count: 3 }],
      },
    ]);
  });
});

describe("passesByMountain", () => {
  const g = (slug: string, kind: string, ids: number[]): MountainGroup => ({
    slug,
    name: slug.toUpperCase(),
    kind,
    mountainIds: new Set(ids),
  });

  it("lists each mountain's passes in group order, skipping other kinds", () => {
    const out = passesByMountain([
      g("ski3", "pass", [1, 2]),
      g("adk", "region", [1]),
      g("epic", "pass", [2, 3]),
    ]);
    expect(out.get(1)).toEqual([{ slug: "ski3", name: "SKI3" }]);
    expect(out.get(2)?.map((p) => p.slug)).toEqual(["ski3", "epic"]);
    expect(out.get(3)?.map((p) => p.slug)).toEqual(["epic"]);
    expect(out.has(4)).toBe(false);
  });

  it("is empty when groups can't be read", () => {
    expect(passesByMountain(null).size).toBe(0);
  });
});
