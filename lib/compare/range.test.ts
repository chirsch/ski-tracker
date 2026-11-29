import { describe, expect, it } from "vitest";
import { compareHref, parseRange, weekendOf } from "./range";

// 2026-11-29 is a Sunday.
const SUN = "2026-11-29";
const MON = "2026-11-30";
const SAT = "2026-12-05";

describe("weekendOf", () => {
  it("is the coming Saturday and Sunday on a weekday", () => {
    expect(weekendOf(MON)).toEqual({ from: SAT, to: "2026-12-06" });
    expect(weekendOf("2026-12-04")).toEqual({ from: SAT, to: "2026-12-06" });
  });
  it("starts today on a Saturday and is just today on a Sunday", () => {
    expect(weekendOf(SAT)).toEqual({ from: SAT, to: "2026-12-06" });
    expect(weekendOf(SUN)).toEqual({ from: SUN, to: SUN });
  });
});

describe("parseRange", () => {
  it("defaults to this weekend", () => {
    expect(parseRange({}, MON)).toMatchObject({
      kind: "weekend",
      dates: [SAT, "2026-12-06"],
    });
    expect(parseRange({ range: "nonsense" }, MON).kind).toBe("weekend");
  });

  it("reads the presets", () => {
    expect(parseRange({ range: "next3" }, MON).dates).toEqual([
      MON,
      "2026-12-01",
      "2026-12-02",
    ]);
    const week = parseRange({ range: "week" }, MON);
    expect(week.dates).toHaveLength(7);
    expect(week.to).toBe("2026-12-06");
  });

  it("clamps a custom range to the forecast and swaps it if backwards", () => {
    expect(
      parseRange(
        { range: "custom", from: "2026-12-20", to: "2026-11-01" },
        MON,
      ),
    ).toMatchObject({ kind: "custom", from: MON, to: "2026-12-06" });
    expect(
      parseRange({ range: "custom", from: "2026-12-02" }, MON),
    ).toMatchObject({ from: "2026-12-02", to: "2026-12-02" });
  });

  it("falls back to the weekend on a broken custom range", () => {
    expect(
      parseRange({ range: "custom", from: "2026-02-31", to: "soon" }, MON).kind,
    ).toBe("weekend");
  });
});

describe("compareHref", () => {
  it("leaves defaults out", () => {
    expect(compareHref({ kind: "weekend" })).toBe("/compare");
    expect(compareHref({ kind: "next3" }, "all")).toBe(
      "/compare?range=next3&show=all",
    );
    expect(compareHref({ kind: "custom", from: MON, to: "2026-12-01" })).toBe(
      "/compare?range=custom&from=2026-11-30&to=2026-12-01",
    );
  });
});
