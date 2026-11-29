import { describe, expect, it } from "vitest";
import { rankPlanner, type PlannerMountain } from "./planner.ts";

const SAT = "2026-12-05";
const SUN = "2026-12-06";

function m(
  id: number,
  name: string,
  scores: Record<string, number | null>,
): PlannerMountain {
  return {
    id,
    name,
    scores: new Map(
      Object.entries(scores).map(([d, s]) => [
        d,
        s == null ? null : { score: s, label: "x" },
      ]),
    ),
  };
}

describe("rankPlanner", () => {
  it("picks the best mountain per day and orders by average", () => {
    const { ranking, bestByDate } = rankPlanner(
      [
        m(1, "Alpha", { [SAT]: 60, [SUN]: 40 }),
        m(2, "Bravo", { [SAT]: 50, [SUN]: 80 }),
        m(3, "Charlie", { [SAT]: 30, [SUN]: 30 }),
      ],
      [SAT, SUN],
    );
    expect(bestByDate.get(SAT)).toEqual([1]);
    expect(bestByDate.get(SUN)).toEqual([2]);
    expect(ranking.map((r) => r.id)).toEqual([2, 1, 3]);
    expect(ranking[0]).toMatchObject({
      average: 65,
      best: 80,
      scoredDays: 2,
      bestDays: [SUN],
    });
  });

  it("shares a tie for best", () => {
    const { bestByDate } = rankPlanner(
      [m(1, "Alpha", { [SAT]: 70 }), m(2, "Bravo", { [SAT]: 70 })],
      [SAT],
    );
    expect(bestByDate.get(SAT)).toEqual([1, 2]);
  });

  it("never picks a closed mountain, even when everything is closed", () => {
    const { bestByDate, ranking } = rankPlanner(
      [m(1, "Alpha", { [SAT]: 0 }), m(2, "Bravo", { [SAT]: 0 })],
      [SAT],
    );
    expect(bestByDate.get(SAT)).toEqual([]);
    expect(ranking.every((r) => r.bestDays.length === 0)).toBe(true);
  });

  it("puts mountains with no forecast last and doesn't count a missing day as bad", () => {
    const { ranking, bestByDate } = rankPlanner(
      [
        m(1, "Zulu", {}),
        m(2, "Bravo", { [SAT]: 70, [SUN]: null }),
        m(3, "Alpha", {}),
        m(4, "Charlie", { [SAT]: 60, [SUN]: 60 }),
      ],
      [SAT, SUN],
    );
    expect(ranking.map((r) => r.id)).toEqual([2, 4, 3, 1]);
    expect(ranking[2]).toMatchObject({
      average: null,
      best: null,
      scoredDays: 0,
    });
    expect(bestByDate.get(SUN)).toEqual([4]);
  });

  it("breaks an average tie by days scored, then best day, then name", () => {
    const { ranking } = rankPlanner(
      [
        m(1, "Delta", { [SAT]: 50 }),
        m(2, "Echo", { [SAT]: 40, [SUN]: 60 }),
        m(3, "Bravo", { [SAT]: 50, [SUN]: 50 }),
        m(4, "Alpha", { [SAT]: 50, [SUN]: 50 }),
      ],
      [SAT, SUN],
    );
    expect(ranking.map((r) => r.id)).toEqual([2, 4, 3, 1]);
  });

  it("ranks a mountain scored on under half the days after fuller ones", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", SAT];
    const { ranking } = rankPlanner(
      [
        m(1, "Short", { "2026-12-01": 90 }),
        m(2, "Full", Object.fromEntries(days.map((d) => [d, 50]))),
        m(3, "Half", { "2026-12-01": 60, "2026-12-02": 60 }),
      ],
      days,
    );
    expect(ranking.map((r) => r.id)).toEqual([3, 2, 1]);
  });

  it("ignores scores outside the range", () => {
    const { ranking } = rankPlanner(
      [m(1, "Alpha", { [SAT]: 10, "2026-12-07": 99 })],
      [SAT],
    );
    expect(ranking[0]).toMatchObject({ average: 10, best: 10 });
  });
});
