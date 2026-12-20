import { describe, expect, it } from "vitest";
import {
  GO_DAY_DEFAULTS,
  goDayLabel,
  goDayScore,
  goDayWeek,
  surfaceQuality,
  type GoDayInput,
} from "./goDay.ts";

/** A normal mid-season day: most terrain open, no new snow, mild, light wind. */
const ordinary: GoDayInput = {
  kind: "today",
  newSnow24hIn: 0,
  newSnow7dIn: 0,
  forecastSnowIn: 0,
  forecastHiF: 28,
  forecastLoF: 14,
  windMaxMph: 12,
  weatherCode: 3,
  liftsOpen: 8,
  liftsTotal: 9,
  trailsOpen: 70,
  trailsTotal: 85,
  surface: "Machine Groomed",
};

describe("goDayScore", () => {
  it("rates a powder day near the top", () => {
    const s = goDayScore({
      ...ordinary,
      newSnow24hIn: 12,
      newSnow7dIn: 20,
      forecastSnowIn: 3,
      weatherCode: 73,
      surface: "Powder",
    })!;
    expect(s.score).toBeGreaterThanOrEqual(90);
    expect(s.label).toBe("Epic");
    expect(s.confidence).toBe("high");
    expect(s.reasons[0]).toEqual({ text: "12 in of new snow", tone: "good" });
  });

  it("rates an ordinary groomer day as good, not great", () => {
    const s = goDayScore(ordinary)!;
    expect(s.score).toBeGreaterThanOrEqual(55);
    expect(s.score).toBeLessThan(75);
    expect(s.reasons.map((r) => r.text)).toContain("No new snow this week");
  });

  it("knocks a rain day down and says why first", () => {
    const s = goDayScore({
      ...ordinary,
      forecastHiF: 44,
      forecastLoF: 36,
      weatherCode: 63,
      surface: "Wet Granular",
    })!;
    expect(s.score).toBeLessThan(30);
    expect(s.label).toBe("Poor");
    expect(s.reasons[0]).toEqual({ text: "Rain in the forecast", tone: "bad" });
    expect(s.penalties.map((p) => p.key)).toEqual(["rain"]);
  });

  it("treats freezing rain as worse than rain", () => {
    const rain = goDayScore({ ...ordinary, weatherCode: 61 })!;
    const ice = goDayScore({ ...ordinary, weatherCode: 66 })!;
    expect(ice.score).toBeLessThan(rain.score);
    expect(ice.reasons[0]!.text).toBe("Freezing rain in the forecast");
  });

  it("warns about wind holds on a high-wind day", () => {
    const calm = goDayScore(ordinary)!;
    const s = goDayScore({ ...ordinary, windMaxMph: 55 })!;
    expect(s.score).toBeLessThan(calm.score - 25);
    expect(s.reasons[0]).toEqual({
      text: "Lifts may be on wind hold",
      tone: "bad",
    });
    // The wind factor isn't repeated as a second reason.
    expect(s.reasons.filter((r) => r.text.startsWith("Windy"))).toHaveLength(0);
  });

  it("scores a pre-season day with nothing open as closed", () => {
    const s = goDayScore({
      kind: "today",
      newSnow24hIn: 4,
      liftsOpen: 0,
      liftsTotal: 9,
      trailsOpen: 0,
      trailsTotal: 85,
      forecastHiF: 30,
    })!;
    expect(s.score).toBe(0);
    expect(s.label).toBe("Closed");
    expect(s.reasons).toEqual([{ text: "Nothing is open", tone: "bad" }]);
  });

  it("returns null with no data at all", () => {
    expect(goDayScore({ kind: "today" })).toBeNull();
    expect(
      goDayScore({ kind: "future", liftsTotal: 0, surface: "" }),
    ).toBeNull();
  });

  it("scores what it has when fields are missing, at lower confidence", () => {
    const s = goDayScore(
      { kind: "today", forecastHiF: 28, windMaxMph: 10 },
      { ...GO_DAY_DEFAULTS, missingSnow: "skip" },
    )!;
    expect(s.score).toBe(100);
    expect(s.confidence).toBe("low");
    expect(s.factors.map((f) => f.key).sort()).toEqual(["temperature", "wind"]);
  });

  it("never scores a missing snow report above a reported 0 in", () => {
    const base = { kind: "today" as const, trailsOpen: 70, trailsTotal: 90 };
    const weather = { forecastHiF: 28, windMaxMph: 10 };
    const none = goDayScore({ ...base, ...weather })!;
    const zero = goDayScore({
      ...base,
      ...weather,
      newSnow24hIn: 0,
      newSnow7dIn: 0,
    })!;
    expect(none.score).toBe(zero.score);
    expect(none.factors.find((f) => f.key === "freshSnow")?.text).toBe(
      "No new-snow report",
    );
    // Missing the 24h figure: counted as none, not as "only the week matters".
    const weekOnly = goDayScore({ ...base, ...weather, newSnow7dIn: 4 })!;
    const weekAndZero = goDayScore({
      ...base,
      ...weather,
      newSnow24hIn: 0,
      newSnow7dIn: 4,
    })!;
    expect(weekOnly.score).toBe(weekAndZero.score);
    // Missing the 7-day figure: at least the 24h snow.
    const dayOnly = goDayScore({ ...base, ...weather, newSnow24hIn: 3 })!;
    const dayAndSame = goDayScore({
      ...base,
      ...weather,
      newSnow24hIn: 3,
      newSnow7dIn: 3,
    })!;
    expect(dayOnly.score).toBe(dayAndSame.score);
  });

  it("doesn't call a mountain closed when only the lifts are shut for the night", () => {
    const night = goDayScore({ ...ordinary, liftsOpen: 0 })!;
    expect(night.label).not.toBe("Closed");
    // The lift count is ignored, so terrain comes from trails alone.
    const trailsOnly = goDayScore({
      ...ordinary,
      liftsOpen: null,
      liftsTotal: null,
    })!;
    expect(night.score).toBe(trailsOnly.score);
    // Nothing open at all is still closed.
    expect(
      goDayScore({ ...ordinary, liftsOpen: 0, trailsOpen: 0 })!.label,
    ).toBe("Closed");
  });

  it("takes custom weights and tuning", () => {
    const snowy = { ...ordinary, newSnow24hIn: 4, newSnow7dIn: 4 };
    const def = goDayScore(snowy)!;
    const snowOnly = goDayScore(snowy, {
      ...GO_DAY_DEFAULTS,
      weights: {
        freshSnow: 1,
        terrain: 0,
        temperature: 0,
        wind: 0,
        snowFalling: 0,
        surface: 0,
      },
    })!;
    expect(snowOnly.factors.map((f) => f.key)).toEqual(["freshSnow"]);
    expect(snowOnly.score).toBe(50);
    const easier = goDayScore(snowy, {
      ...GO_DAY_DEFAULTS,
      tuning: { ...GO_DAY_DEFAULTS.tuning, powderDayIn: 4 },
    })!;
    expect(easier.score).toBeGreaterThan(def.score);
  });

  it("doesn't let a missing field drag the score", () => {
    const noSurface = { ...ordinary, surface: null };
    const a = goDayScore(noSurface)!;
    const b = goDayScore({ ...ordinary, surface: "Something new" })!;
    expect(a.score).toBe(b.score);
    expect(a.confidence).toBe("high");
  });

  it("marks future days low confidence and ignores the surface", () => {
    const s = goDayScore({ ...ordinary, kind: "future", surface: "Icy" })!;
    expect(s.confidence).toBe("low");
    expect(s.factors.find((f) => f.key === "surface")).toBeUndefined();
  });

  it("penalises cold and warm days", () => {
    const nice = goDayScore(ordinary)!.score;
    expect(
      goDayScore({ ...ordinary, forecastHiF: 2, forecastLoF: -15 })!.score,
    ).toBeLessThan(nice);
    expect(goDayScore({ ...ordinary, forecastHiF: 48 })!.score).toBeLessThan(
      nice,
    );
  });

  it("gives at most three reasons, in plain words", () => {
    const s = goDayScore({
      ...ordinary,
      weatherCode: 61,
      windMaxMph: 50,
      trailsOpen: 10,
    })!;
    expect(s.reasons.length).toBeLessThanOrEqual(3);
    for (const r of s.reasons) expect(r.text).toMatch(/^[A-Z0-9]/);
  });

  it("keeps the score within 0–100", () => {
    const s = goDayScore({
      ...ordinary,
      newSnow24hIn: 40,
      newSnow7dIn: 80,
      forecastSnowIn: 30,
      trailsOpen: 200,
      surface: "Powder",
    })!;
    expect(s.score).toBe(100);
  });
});

describe("surfaceQuality", () => {
  it("matches the longest known phrase", () => {
    expect(surfaceQuality("Packed Powder")).toBeLessThan(
      surfaceQuality("Powder")!,
    );
    expect(surfaceQuality("Frozen Granular")).toBeLessThan(
      surfaceQuality("Loose Granular")!,
    );
    expect(surfaceQuality("Wet Granular")).toBe(0.4);
    expect(surfaceQuality("Spring Conditions")).toBe(0.55);
    expect(surfaceQuality("??")).toBeNull();
    expect(surfaceQuality(null)).toBeNull();
  });
});

describe("goDayLabel", () => {
  it("bands scores", () => {
    expect(goDayLabel(100)).toBe("Epic");
    expect(goDayLabel(70)).toBe("Great");
    expect(goDayLabel(50)).toBe("Good");
    expect(goDayLabel(30)).toBe("Fair");
    expect(goDayLabel(0)).toBe("Poor");
  });
});

describe("goDayWeek", () => {
  const current = {
    newSnow24hIn: 0,
    newSnow7dIn: 2,
    liftsOpen: 8,
    liftsTotal: 9,
    trailsOpen: 70,
    trailsTotal: 85,
    surface: "Machine Groomed",
  };

  it("scores today from the report and later days from the forecast", () => {
    const week = goDayWeek(
      current,
      [
        { date: "2026-12-03", snowfallIn: 0, hiF: 28, windMaxMph: 10 },
        { date: "2026-12-01", snowfallIn: 0, hiF: 28, windMaxMph: 10 },
        { date: "2026-12-02", snowfallIn: 10, hiF: 26, windMaxMph: 10 },
        { date: "2026-11-30", snowfallIn: 5, hiF: 28, windMaxMph: 10 },
      ],
      "2026-12-01",
    );
    expect(week.map((d) => d.date)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(week[0]!.score!.confidence).toBe("high");
    expect(week[1]!.score!.confidence).toBe("low");
    // The day after a 10 in storm counts it as new snow.
    const after = week[2]!.score!;
    expect(after.reasons[0]!.text).toBe("10 in of new snow");
    expect(after.score).toBeGreaterThan(week[0]!.score!.score);
  });

  it("scores today from the report alone when today's forecast is missing", () => {
    const week = goDayWeek(
      current,
      [{ date: "2026-12-02", hiF: 28 }],
      "2026-12-01",
    );
    expect(week.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(week[0]!.score!.confidence).toBe("high");
  });

  it("carries the closed state to future days", () => {
    const week = goDayWeek(
      { ...current, liftsOpen: 0, trailsOpen: 0 },
      [{ date: "2026-12-02", snowfallIn: 12 }],
      "2026-12-01",
    );
    expect(week.every((d) => d.score?.label === "Closed")).toBe(true);
  });

  it("returns nothing without a report or forecast", () => {
    expect(goDayWeek(null, [], "2026-12-01")).toEqual([]);
  });
});
