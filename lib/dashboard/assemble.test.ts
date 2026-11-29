import { describe, expect, it } from "vitest";
import { assembleDashboard } from "./assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "./fixtures";
import { parseSortKey, sortMountains } from "./sort";

const cards = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);
const bySlug = (slug: string) => cards.find((c) => c.slug === slug)!;

describe("assembleDashboard", () => {
  it("returns one card per mountain", () => {
    expect(cards.map((c) => c.slug)).toEqual([
      "belleayre",
      "whiteface",
      "gore",
    ]);
  });

  it("uses the newest past weather reading", () => {
    const w = bySlug("whiteface");
    expect(w.currentTempF).toBe(26.2);
    expect(w.weatherCode).toBe(73);
  });

  it("falls back to the resort's base temperature without weather", () => {
    const rows = { ...FIXTURE_ROWS, weather: [] };
    expect(
      bySlugIn(assembleDashboard(rows, FIXTURE_NOW), "whiteface").currentTempF,
    ).toBe(28);
  });

  it("keeps today and the next two days from the newest forecast fetch", () => {
    expect(bySlug("whiteface").forecast).toEqual([
      {
        date: "2026-11-29",
        hiF: 29.4,
        loF: 18,
        snowfallIn: 1,
        weatherCode: 73,
      },
      { date: "2026-11-30", hiF: 25, loF: 15, snowfallIn: 0, weatherCode: 2 },
      { date: "2026-12-01", hiF: 22, loF: 9, snowfallIn: 4.2, weatherCode: 75 },
    ]);
  });

  it("picks the cheapest upcoming adult day ticket, earliest date first", () => {
    expect(bySlug("whiteface").cheapestTicket).toEqual({
      priceUsd: 86,
      skiDate: "2026-12-01",
    });
  });

  it("handles a pre-season report with no snow numbers", () => {
    const b = bySlug("belleayre");
    expect(b.hasReport).toBe(true);
    expect(b.reportUpdatedAt).toBeNull();
    expect(b.checkedAt).toBe("2026-11-29T15:07:00Z");
    expect(b.baseDepthMinIn).toBeNull();
    expect(b.newSnow24hIn).toBeNull();
    expect(b.currentTempF).toBeNull();
    expect(b.forecast).toEqual([]);
    expect(b.cheapestTicket).toBeNull();
  });

  it("counts the latest snapshot's trails by difficulty, each trail once", () => {
    const b = bySlug("whiteface").trailBreakdown!;
    expect(b.byDifficulty.map((d) => [d.label, d.open, d.total])).toEqual([
      ["Easier", 2, 2],
      ["More Difficult", 1, 2],
      ["Most Difficult", 0, 1],
      ["Expert Only", 0, 1],
    ]);
    expect(b.nordic).toEqual({ open: 0, total: 1 });
    expect(bySlug("belleayre").trailBreakdown).toBeNull();
    expect(bySlug("gore").trailBreakdown).toBeNull();
  });

  it("handles a mountain that has never been scraped", () => {
    const g = bySlug("gore");
    expect(g.hasReport).toBe(false);
    expect(g.reportUpdatedAt).toBeNull();
    expect(g.trailsOpen).toBeNull();
  });
});

describe("sortMountains", () => {
  it("sorts by trails open with missing values last", () => {
    expect(sortMountains(cards, "trails").map((c) => c.slug)).toEqual([
      "whiteface",
      "belleayre",
      "gore",
    ]);
  });
  it("sorts by new snow with missing values last, then by name", () => {
    expect(sortMountains(cards, "snow").map((c) => c.slug)).toEqual([
      "whiteface",
      "belleayre",
      "gore",
    ]);
  });
  it("sorts by name", () => {
    expect(sortMountains(cards, "name").map((c) => c.slug)).toEqual([
      "belleayre",
      "gore",
      "whiteface",
    ]);
  });
  it("does not change its input", () => {
    const before = cards.map((c) => c.slug);
    sortMountains(cards, "name");
    expect(cards.map((c) => c.slug)).toEqual(before);
  });
  it("parses the sort param", () => {
    expect(parseSortKey("snow")).toBe("snow");
    expect(parseSortKey(["name", "snow"])).toBe("name");
    expect(parseSortKey("bogus")).toBe("trails");
    expect(parseSortKey(undefined)).toBe("trails");
  });
});

function bySlugIn(list: typeof cards, slug: string) {
  return list.find((c) => c.slug === slug)!;
}
