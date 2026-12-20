import { describe, expect, it } from "vitest";
import { assembleDashboard } from "@/lib/dashboard/assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "@/lib/dashboard/fixtures";
import type { DashboardMountain } from "@/lib/dashboard/types";
import { defaultSlug, railMountains, share, stepSlug } from "./rail";

const base = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);
const scored = (slug: string, score: number | null): DashboardMountain => {
  const m = base.find((x) => x.slug === slug)!;
  return {
    ...m,
    goDay:
      score == null
        ? null
        : {
            score,
            label: "Good",
            confidence: "high",
            reasons: [],
            factors: [],
            penalties: [],
          },
  };
};
const mountains = [
  scored("belleayre", 40),
  scored("whiteface", 72),
  scored("gore", null),
];
const idOf = (slug: string) => mountains.find((m) => m.slug === slug)!.id;

describe("railMountains", () => {
  it("sorts by go-day score with unscored mountains last", () => {
    const { shown } = railMountains(mountains, null, null, null, "score");
    expect(shown.map((m) => m.slug)).toEqual([
      "whiteface",
      "belleayre",
      "gore",
    ]);
  });

  it("sorts by name", () => {
    const { shown } = railMountains(mountains, null, null, "all", "name");
    expect(shown.map((m) => m.slug)).toEqual([
      "belleayre",
      "gore",
      "whiteface",
    ]);
  });

  it("lists followed mountains by default for someone who follows any", () => {
    const followed = new Set([idOf("belleayre")]);
    const r = railMountains(mountains, followed, null, null, "score");
    expect(r.current).toBe("following");
    expect(r.shown.map((m) => m.slug)).toEqual(["belleayre"]);
  });
});

describe("defaultSlug", () => {
  it("opens on the best score among every mountain", () => {
    expect(defaultSlug(mountains, null, null)).toBe("whiteface");
    expect(defaultSlug(mountains, new Set(), null)).toBe("whiteface");
  });

  it("opens on the best followed mountain", () => {
    const followed = new Set([idOf("belleayre"), idOf("gore")]);
    expect(defaultSlug(mountains, followed, null)).toBe("belleayre");
  });

  it("is null with no mountains", () => {
    expect(defaultSlug([], null, null)).toBeNull();
  });
});

describe("stepSlug", () => {
  const list = ["a", "b", "c"];
  it("moves and wraps", () => {
    expect(stepSlug(list, "a", 1)).toBe("b");
    expect(stepSlug(list, "c", 1)).toBe("a");
    expect(stepSlug(list, "a", -1)).toBe("c");
  });
  it("starts at an end when nothing in the list is selected", () => {
    expect(stepSlug(list, null, 1)).toBe("a");
    expect(stepSlug(list, "zzz", -1)).toBe("c");
    expect(stepSlug([], "a", 1)).toBeNull();
  });
});

describe("share", () => {
  it("is open over total, clamped", () => {
    expect(share(5, 10)).toBe(0.5);
    expect(share(12, 10)).toBe(1);
    expect(share(null, 10)).toBeNull();
    expect(share(3, 0)).toBeNull();
  });
});
