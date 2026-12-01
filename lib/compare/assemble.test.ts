import { describe, expect, it } from "vitest";
import {
  assembleCompare,
  planCompare,
  plannerToday,
  rankCompare,
} from "./assemble";
import { COMPARE_NOW, COMPARE_ROWS, COMPARE_TODAY } from "./fixtures";
import { parseRange } from "./range";

const mountains = assembleCompare(COMPARE_ROWS, COMPARE_NOW);
const bySlug = (slug: string) => mountains.find((m) => m.slug === slug)!;
const weekend = parseRange({}, COMPARE_TODAY).dates;
const [SAT, SUN] = weekend;

describe("assembleCompare", () => {
  it("scores the next seven days from the newest fetch", () => {
    const b = bySlug("belleayre");
    expect(b.days.map((d) => d.date)).toEqual(
      parseRange({ range: "week" }, COMPARE_TODAY).dates,
    );
    // The older fetch's 30 in of snow on the weekend is ignored.
    expect(b.days.find((d) => d.date === SAT)!.snowfallIn).toBe(0);
    expect(b.days.every((d) => d.score)).toBe(true);
  });

  it("uses the summit's wind where there is one, else the base's", () => {
    expect(bySlug("belleayre").days[0].windMaxMph).toBe(12);
    expect(bySlug("gore").days[0].windMaxMph).toBe(4);
  });

  it("scores today from the report alone when there's no forecast", () => {
    const h = bySlug("hunter");
    expect(h.days).toHaveLength(1);
    expect(h.days[0]).toMatchObject({ date: COMPARE_TODAY, hiF: null });
    expect(h.days[0].score).not.toBeNull();
  });

  it("marks a closed mountain closed every day", () => {
    expect(bySlug("stowe").days.every((d) => d.score?.label === "Closed")).toBe(
      true,
    );
  });

  it("takes the planner's today from the mountains' time zone", () => {
    expect(plannerToday(mountains, COMPARE_NOW)).toBe(COMPARE_TODAY);
    expect(plannerToday([], new Date("2026-12-01T03:00:00Z"))).toBe(
      "2026-11-30",
    );
  });
});

describe("rankCompare over the fixtures", () => {
  const { ranking, bestByDate } = rankCompare(mountains, weekend);
  const order = ranking.map((r) => mountains.find((m) => m.id === r.id)!.slug);

  it("picks the mountain with the storm both weekend days", () => {
    expect(bestByDate.get(SAT)).toEqual([bySlug("whiteface").id]);
    expect(bestByDate.get(SUN)).toEqual([bySlug("whiteface").id]);
    expect(order[0]).toBe("whiteface");
  });

  it("ranks a rainy Saturday below a steady weekend", () => {
    expect(order.indexOf("belleayre")).toBeLessThan(
      order.indexOf("mount-snow"),
    );
  });

  it("puts mountains without a weekend forecast last, closed just above", () => {
    expect(order.slice(-3)).toEqual(["stowe", "hunter", "okemo"]);
  });
});

describe("planCompare", () => {
  const ids = (slugs: string[]) => new Set(slugs.map((s) => bySlug(s).id));
  const groups = [
    {
      slug: "epic",
      name: "Epic Pass",
      kind: "pass",
      mountainIds: ids(["okemo", "stowe", "hunter"]),
    },
  ];

  it("shows followed mountains by default, with the filter", () => {
    const r = planCompare(mountains, weekend, ids(["gore", "okemo"]), null);
    expect(r.shown.map((m) => m.slug).sort()).toEqual(["gore", "okemo"]);
    expect(r.filter).toMatchObject({
      current: "following",
      fallback: "following",
    });
    expect(r.planner.bestByDate.get(SAT)).toEqual([bySlug("gore").id]);
  });

  it("shows everything when asked, or by default when following none", () => {
    expect(
      planCompare(mountains, weekend, ids(["gore"]), "all").shown,
    ).toHaveLength(mountains.length);
    const none = planCompare(mountains, weekend, new Set(), null);
    expect(none.shown).toHaveLength(mountains.length);
    expect(none.filter.current).toBe("all");
    expect(
      planCompare(mountains, weekend, null, "following").filter.current,
    ).toBe("all");
  });

  it("filters to a pass, like the dashboard", () => {
    const r = planCompare(mountains, weekend, ids(["gore"]), "epic", groups);
    expect(r.shown.map((m) => m.slug).sort()).toEqual([
      "hunter",
      "okemo",
      "stowe",
    ]);
    expect(r.filter.current).toBe("epic");
    expect(r.filter.sections.map((s) => s.label)).toEqual([null, "Passes"]);
    expect(
      r.planner.ranking.every((x) => r.shown.some((m) => m.id === x.id)),
    ).toBe(true);
  });
});
