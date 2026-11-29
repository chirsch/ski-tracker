import { describe, expect, it } from "vitest";
import { goDayCurrent, goDayDays, goDayForecastDay } from "./go-day";

const base = {
  hiF: 28,
  loF: 15,
  snowfallIn: 2,
  windMaxMph: 10,
  weatherCode: 71,
};

describe("goDayForecastDay", () => {
  it("uses base weather with the summit's wind", () => {
    expect(
      goDayForecastDay({
        date: "2026-12-01",
        base,
        summit: { windMaxMph: 35, weatherCode: 75 },
      }),
    ).toEqual({
      date: "2026-12-01",
      hiF: 28,
      loF: 15,
      snowfallIn: 2,
      windMaxMph: 35,
      weatherCode: 71,
    });
  });

  it("falls back to the base wind and the summit's weather", () => {
    const d = goDayForecastDay({
      date: "2026-12-01",
      base: { ...base, weatherCode: null },
      summit: { windMaxMph: null, weatherCode: 75 },
    });
    expect(d.windMaxMph).toBe(10);
    expect(d.weatherCode).toBe(75);
  });
});

describe("goDayCurrent", () => {
  it("is null without a report", () => {
    expect(goDayCurrent(null)).toBeNull();
  });
});

describe("goDayDays", () => {
  it("scores a week from a report and forecast", () => {
    const days = goDayDays(
      {
        newSnow24hIn: 0,
        newSnow7dIn: 0,
        liftsOpen: 5,
        liftsTotal: 6,
        trailsOpen: 40,
        trailsTotal: 50,
        surface: "Packed Powder",
      },
      [
        { date: "2026-12-01", base, summit: null },
        { date: "2026-12-02", base, summit: null },
      ],
      "2026-12-01",
    );
    expect(days.map((d) => d.score?.confidence)).toEqual(["high", "low"]);
  });
});
