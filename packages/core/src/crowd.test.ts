import { describe, expect, it } from "vitest";
import {
  averageWait,
  crowdEstimate,
  crowdLabel,
  crowdLabelForWait,
  crowdPeriod,
  crowdWeek,
} from "./crowd.ts";

describe("crowdPeriod", () => {
  it("finds the Northeast holiday and vacation periods", () => {
    expect(crowdPeriod("2026-12-28")?.name).toBe("Holiday week");
    expect(crowdPeriod("2027-01-01")?.name).toBe("Holiday week");
    expect(crowdPeriod("2026-12-25")?.name).toBe("Christmas Day");
    // Thanksgiving 2026 is Thursday Nov 26.
    expect(crowdPeriod("2026-11-26")?.name).toBe("Thanksgiving");
    expect(crowdPeriod("2026-11-28")?.name).toBe("Thanksgiving weekend");
    // MLK Day 2027 is Monday Jan 18.
    expect(crowdPeriod("2027-01-16")?.name).toBe("MLK weekend");
    expect(crowdPeriod("2027-01-18")?.name).toBe("MLK Day");
    // Presidents' Day 2027 is Monday Feb 15: vacation runs Sat 13 to Sun 21.
    expect(crowdPeriod("2027-02-12")).toBeNull();
    expect(crowdPeriod("2027-02-13")?.name).toBe("February vacation");
    expect(crowdPeriod("2027-02-17")?.level).toBe(0.7);
    expect(crowdPeriod("2027-02-21")?.level).toBe(0.9);
    expect(crowdPeriod("2027-02-22")).toBeNull();
    // Patriots' Day 2027 is Monday Apr 19.
    expect(crowdPeriod("2027-04-21")?.name).toBe("April vacation");
    expect(crowdPeriod("2027-01-12")).toBeNull();
  });
});

describe("crowdEstimate", () => {
  const open = { trailsOpen: 60, trailsTotal: 100 };

  it("is quiet midweek and busy on Saturday", () => {
    expect(crowdEstimate({ date: "2027-01-13", ...open })).toMatchObject({
      label: "Quiet",
      basis: "estimate",
      reasons: ["Midweek"],
    });
    expect(crowdEstimate({ date: "2027-01-09", ...open })?.label).toBe("Busy");
  });

  it("is packed in holiday week", () => {
    const c = crowdEstimate({ date: "2026-12-29", ...open })!;
    expect(c.label).toBe("Packed");
    expect(c.reasons[0]).toBe("Holiday week");
  });

  it("lifts a powder day, more midweek than on a weekend", () => {
    const tue = crowdEstimate({
      date: "2027-01-12",
      newSnow24hIn: 10,
      ...open,
    })!;
    expect(tue.label).toBe("Moderate");
    expect(tue.reasons).toContain("10 in of new snow brings people out");
    const sat = crowdEstimate({
      date: "2027-01-09",
      newSnow24hIn: 10,
      ...open,
    })!;
    expect(sat.label).toBe("Packed");
  });

  it("drops for rain and bitter cold", () => {
    const sat = crowdEstimate({
      date: "2027-01-09",
      forecastHiF: 2,
      weatherCode: 63,
      ...open,
    })!;
    expect(sat.label).toBe("Moderate");
    expect(sat.reasons).toEqual([
      "Saturday",
      "Rain keeps people home",
      "Bitter cold (high 2°F)",
    ]);
  });

  it("notes little terrain open", () => {
    const c = crowdEstimate({
      date: "2027-01-10",
      trailsOpen: 10,
      trailsTotal: 100,
    })!;
    expect(c.reasons).toContain("Little terrain open, so skiers bunch up");
    expect(c.level).toBeCloseTo(0.63);
  });

  it("uses live waits when there are some", () => {
    expect(
      crowdEstimate({ date: "2027-01-13", liveWaitMinutes: 12, ...open }),
    ).toEqual({
      label: "Busy",
      level: 0.5,
      basis: "live",
      reasons: ["Lift lines average 12 min right now"],
    });
  });

  it("is null with no terrain open", () => {
    expect(
      crowdEstimate({ date: "2027-01-09", trailsOpen: 0, trailsTotal: 90 }),
    ).toBeNull();
  });
});

describe("bands", () => {
  it("maps levels and waits to labels", () => {
    expect(crowdLabel(0)).toBe("Quiet");
    expect(crowdLabel(0.3)).toBe("Moderate");
    expect(crowdLabel(0.74)).toBe("Busy");
    expect(crowdLabel(1)).toBe("Packed");
    expect(crowdLabelForWait(2)).toBe("Quiet");
    expect(crowdLabelForWait(3)).toBe("Moderate");
    expect(crowdLabelForWait(20)).toBe("Packed");
  });

  it("averages known waits", () => {
    expect(averageWait([null, 4, 7, undefined])).toBe(6);
    expect(averageWait([null])).toBeNull();
  });
});

describe("crowdWeek", () => {
  it("uses today's report and live wait, then the forecast", () => {
    const days = crowdWeek(
      { newSnow24hIn: 0, trailsOpen: 50, trailsTotal: 100 },
      [
        { date: "2027-01-12", snowfallIn: 8 },
        { date: "2027-01-13", snowfallIn: 0 },
        { date: "2027-01-11", snowfallIn: 0 },
      ],
      "2027-01-12",
      5,
    );
    expect(days.map((d) => d.date)).toEqual(["2027-01-12", "2027-01-13"]);
    expect(days[0]?.crowd?.basis).toBe("live");
    // Wednesday after 8 in fell on Tuesday: a powder day.
    expect(days[1]?.crowd?.reasons).toContain(
      "8 in of new snow brings people out",
    );
  });

  it("adds today when the forecast is missing it", () => {
    const days = crowdWeek(
      { trailsOpen: 5, trailsTotal: 10 },
      [],
      "2027-01-09",
    );
    expect(days).toHaveLength(1);
    expect(days[0]?.crowd?.label).toBe("Busy");
  });
});
