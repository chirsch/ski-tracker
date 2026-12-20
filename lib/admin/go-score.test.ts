import { goDayWeek } from "@ski/core";
import { describe, expect, it } from "vitest";
import { assembleCompare } from "@/lib/compare/assemble";
import { COMPARE_NOW, COMPARE_ROWS } from "@/lib/compare/fixtures";
import { simMountains } from "./go-score";

describe("simMountains", () => {
  it("feeds the score exactly what the planner does", () => {
    const sims = simMountains(COMPARE_ROWS, COMPARE_NOW);
    const planner = assembleCompare(COMPARE_ROWS, COMPARE_NOW);
    expect(sims.map((s) => s.slug)).toEqual(planner.map((p) => p.slug));
    for (const s of sims) {
      const p = planner.find((x) => x.slug === s.slug)!;
      const week = goDayWeek(s.current, s.forecast, s.today);
      for (const d of p.days) {
        expect(week.find((w) => w.date === d.date)?.score).toEqual(d.score);
      }
    }
  });
});
