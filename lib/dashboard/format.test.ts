import { describe, expect, it } from "vitest";
import {
  addDays,
  dayLabel,
  formatCount,
  formatDepthRange,
  formatInches,
  formatPrice,
  formatTemp,
  isStale,
  localDate,
  relativeTime,
  shortDate,
} from "./format";

const now = new Date("2026-11-29T15:30:00Z");

describe("isStale", () => {
  it("is fresh up to 24 hours and stale after", () => {
    expect(isStale("2026-11-28T15:30:00Z", now)).toBe(false);
    expect(isStale("2026-11-28T15:29:00Z", now)).toBe(true);
  });
  it("treats a missing or bad time as stale", () => {
    expect(isStale(null, now)).toBe(true);
    expect(isStale("not a date", now)).toBe(true);
  });
});

describe("relativeTime", () => {
  it.each([
    ["2026-11-29T15:29:40Z", "just now"],
    ["2026-11-29T15:25:00Z", "5 minutes ago"],
    ["2026-11-29T13:30:00Z", "2 hours ago"],
    ["2026-11-29T13:40:00Z", "1 hour ago"],
    ["2026-11-28T15:30:00Z", "yesterday"],
    ["2026-11-26T15:30:00Z", "3 days ago"],
    ["2026-11-29T17:30:00Z", "in 2 hours"],
  ])("%s → %s", (iso, text) => {
    expect(relativeTime(iso, now)).toBe(text);
  });
});

describe("number formats", () => {
  it("formats counts with missing parts", () => {
    expect(formatCount(2, 14)).toBe("2 / 14");
    expect(formatCount(null, 14)).toBe("? / 14");
    expect(formatCount(null, null)).toBe("–");
  });
  it("formats depth ranges", () => {
    expect(formatDepthRange(6, 12)).toBe("6–12 in");
    expect(formatDepthRange(8, 8)).toBe("8 in");
    expect(formatDepthRange(null, 10)).toBe("10 in");
    expect(formatDepthRange(null, null)).toBe("–");
    expect(formatDepthRange(1.5, 3.25)).toBe("1.5–3.3 in");
  });
  it("formats inches, temperatures and prices", () => {
    expect(formatInches(0)).toBe("0 in");
    expect(formatInches(1.5)).toBe("1.5 in");
    expect(formatInches(null)).toBe("–");
    expect(formatTemp(26.6)).toBe("27°F");
    expect(formatTemp(null)).toBe("–");
    expect(formatPrice(86)).toBe("$86");
    expect(formatPrice(86.5)).toBe("$86.50");
  });
});

describe("dates", () => {
  it("finds the local calendar day", () => {
    // 03:30 UTC on the 30th is still the 29th in New York.
    expect(
      localDate(new Date("2026-11-30T03:30:00Z"), "America/New_York"),
    ).toBe("2026-11-29");
  });
  it("adds days across a month end", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
  });
  it("labels days", () => {
    expect(dayLabel("2026-11-29", "2026-11-29")).toBe("Today");
    expect(dayLabel("2026-11-30", "2026-11-29")).toBe("Tomorrow");
    expect(dayLabel("2026-12-01", "2026-11-29")).toBe("Tue");
    expect(shortDate("2026-12-06")).toBe("Sun, Dec 6");
  });
});
