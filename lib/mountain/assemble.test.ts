import { describe, expect, it } from "vitest";
import {
  currentWeather,
  forecastWeek,
  groupTrails,
  sortByStatus,
  uniqueTrails,
  websiteUrl,
} from "./assemble";
import { DETAIL_NOW, DETAIL_ROWS, DETAIL_TODAY } from "./fixtures";

describe("currentWeather", () => {
  it("takes the newest past reading at each elevation", () => {
    expect(currentWeather(DETAIL_ROWS.weather, "base", DETAIL_NOW)?.tempF).toBe(
      26.2,
    );
    // The 18:00 summit row is in the future.
    expect(
      currentWeather(DETAIL_ROWS.weather, "summit", DETAIL_NOW)?.tempF,
    ).toBe(14.4);
    expect(currentWeather([], "base", DETAIL_NOW)).toBeNull();
  });
});

describe("forecastWeek", () => {
  it("gives 7 days from today at both elevations, from the newest fetch", () => {
    const week = forecastWeek(DETAIL_ROWS.forecasts, DETAIL_TODAY);
    expect(week.map((d) => d.date)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(week[0]!.summit?.hiF).toBe(20); // not the older fetch's 99
    expect(week[2]!.summit?.snowfallIn).toBe(6);
    expect(week[2]!.base?.snowfallIn).toBe(3.5);
  });
  it("keeps a day that only one elevation covers", () => {
    const rows = DETAIL_ROWS.forecasts.filter((r) => r.elevation === "base");
    const week = forecastWeek(rows, DETAIL_TODAY);
    expect(week).toHaveLength(7);
    expect(week[0]!.summit).toBeNull();
  });
  it("is empty with no forecast", () => {
    expect(forecastWeek([], DETAIL_TODAY)).toEqual([]);
  });
});

describe("terrain", () => {
  it("sorts open, then on hold, then closed, keeping resort order", () => {
    expect(sortByStatus(DETAIL_ROWS.lifts).map((l) => l.name)).toEqual([
      "Face Lift",
      "Kids Kampus",
      "Bear Den",
      "Cloudsplitter Gondola",
    ]);
  });
  it("lists a trail shown under two areas once, keeping the first area", () => {
    const trails = uniqueTrails(DETAIL_ROWS.trails);
    expect(trails).toHaveLength(4);
    expect(trails.find((t) => t.name === "Excelsior")).toMatchObject({
      id: 3,
      area: "Main Face",
      features: ["Freestyle Area"],
    });
  });
  it("groups trails by area with open counts", () => {
    const areas = groupTrails(uniqueTrails(DETAIL_ROWS.trails));
    expect(areas.map((a) => [a.area, a.open, a.trails.length])).toEqual([
      ["Main Face", 2, 3],
      ["Bear Den", 0, 1],
    ]);
    expect(areas[0]!.trails.map((t) => t.name)).toEqual([
      "Paron's Run",
      "Excelsior",
      "Skyward",
    ]);
  });
  it("treats a blank area as no area", () => {
    const areas = groupTrails([{ ...DETAIL_ROWS.trails[0]!, area: " " }]);
    expect(areas[0]!.area).toBeNull();
  });
});

describe("websiteUrl", () => {
  it("turns a conditions page into the resort's home page", () => {
    expect(
      websiteUrl("https://www.belleayre.com/mountain/conditions/"),
    ).toEqual({ href: "https://www.belleayre.com/", label: "belleayre.com" });
    expect(
      websiteUrl("https://goremountain.com/the-mountain/conditions/"),
    ).toEqual({ href: "https://goremountain.com/", label: "goremountain.com" });
  });
  it("ignores missing or odd URLs", () => {
    expect(websiteUrl(null)).toBeNull();
    expect(websiteUrl("not a url")).toBeNull();
    expect(websiteUrl("javascript:alert(1)")).toBeNull();
  });
});
