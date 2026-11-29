import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseOrdaConditions } from "./adapters/orda.ts";
import {
  dedupeTrails,
  difficultyKey,
  isNordicTrail,
  trailBreakdown,
  type TrailLike,
} from "./trails.ts";

const fixture = (slug: string) =>
  parseOrdaConditions(
    readFileSync(
      new URL(`../fixtures/orda/${slug}-20261129.html`, import.meta.url),
      "utf8",
    ),
    { timezone: "America/New_York" },
  );

const counts = (b: ReturnType<typeof trailBreakdown>) =>
  b.byDifficulty.map((d) => `${d.open}/${d.total}`);

describe("difficultyKey", () => {
  it.each([
    ["Easier", "easier"],
    ["Easiest", "easier"],
    ["More Difficult", "more_difficult"],
    ["most difficult", "most_difficult"],
    ["Expert Only", "expert"],
    ["Expert", "expert"],
    ["Double Black Diamond", "expert"],
    ["Glades", null],
    [null, null],
  ])("%s → %s", (input, key) => {
    expect(difficultyKey(input)).toBe(key);
  });
});

describe("isNordicTrail", () => {
  it("matches ORDA's cross-country areas", () => {
    expect(
      isNordicTrail({ area: "Cross-Country Trails", difficulty: "Easier" }),
    ).toBe(true);
    expect(
      isNordicTrail({ area: "Cross Country Trails", difficulty: null }),
    ).toBe(true);
    expect(isNordicTrail({ area: "Glades", difficulty: "Expert Only" })).toBe(
      false,
    );
  });
});

describe("dedupeTrails", () => {
  it("keeps the first listing and the more open status", () => {
    const rows: TrailLike[] = [
      {
        name: "Wolf",
        difficulty: "Easier",
        status: "closed",
        area: "Lower Mountain",
      },
      {
        name: "Bear",
        difficulty: "Easier",
        status: "open",
        area: "Lower Mountain",
      },
      {
        name: "wolf ",
        difficulty: "Easier",
        status: "open",
        area: "Terrain Parks",
      },
      {
        name: "Bear",
        difficulty: "Easier",
        status: "closed",
        area: "Terrain Parks",
      },
    ];
    expect(dedupeTrails(rows)).toEqual([
      {
        name: "Wolf",
        difficulty: "Easier",
        status: "open",
        area: "Lower Mountain",
      },
      {
        name: "Bear",
        difficulty: "Easier",
        status: "open",
        area: "Lower Mountain",
      },
    ]);
  });

  it("treats curly and straight apostrophes as the same name", () => {
    const rows: TrailLike[] = [
      { name: "Pete’s Paradise", difficulty: "Easier", status: "closed" },
      { name: "Pete's Paradise", difficulty: "Easier", status: "closed" },
    ];
    expect(dedupeTrails(rows)).toHaveLength(1);
  });
});

describe("trailBreakdown", () => {
  it("counts Whiteface once per trail", () => {
    const b = trailBreakdown(fixture("whiteface").trails);
    expect(counts(b)).toEqual(["2/26", "7/44", "0/21", "0/9"]);
    expect([b.open, b.total]).toEqual([9, 100]);
    expect(b.nordic.total).toBe(0);
  });

  it("dedupes rows stored before the parser did (raw duplicates in)", () => {
    const rows = [
      {
        name: "Mixing Bowl",
        difficulty: "Easier",
        status: "open",
        area: "Lower Mountain",
      },
      {
        name: "Mixing Bowl",
        difficulty: "Easier",
        status: "open",
        area: "Terrain Parks",
      },
    ];
    expect(trailBreakdown(rows).byDifficulty[0]).toMatchObject({
      open: 1,
      total: 1,
    });
  });

  it("sets Gore's cross-country trails apart, matching its 108 alpine trails", () => {
    const r = fixture("gore");
    const b = trailBreakdown(r.trails);
    expect(b.total).toBe(108);
    expect(b.total).toBe(r.trailsTotal);
    expect(b.nordic).toEqual({ open: 0, total: 7 });
    expect(counts(b)).toEqual(["0/12", "2/57", "0/32", "0/7"]);
    expect(b.other.total).toBe(0);
  });

  it("puts Belleayre's glades under their own rating", () => {
    const b = trailBreakdown(fixture("belleayre").trails);
    expect(counts(b)).toEqual(["0/12", "0/30", "0/12", "0/8"]);
    expect(b.nordic.total).toBe(5);
  });

  it("buckets an unknown difficulty as other", () => {
    const b = trailBreakdown([
      { name: "X", difficulty: "Uphill", status: "open" },
    ]);
    expect(b.other).toEqual({ open: 1, total: 1 });
    expect([b.open, b.total]).toEqual([1, 1]);
  });
});
