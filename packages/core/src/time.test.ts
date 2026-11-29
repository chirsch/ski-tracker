import { describe, expect, it } from "vitest";
import { parseLocalDateTime, zonedTimeToUtc } from "./time.ts";

const NY = "America/New_York";

describe("parseLocalDateTime", () => {
  it("handles the ORDA format in winter (EST) and summer (EDT)", () => {
    expect(parseLocalDateTime("9:00 AM , November 29, 2026", NY)).toBe(
      "2026-11-29T14:00:00.000Z",
    );
    expect(parseLocalDateTime("Updated: 12:15 PM, July 4, 2026", NY)).toBe(
      "2026-07-04T16:15:00.000Z",
    );
    expect(parseLocalDateTime("12:05 AM , January 1, 2027", NY)).toBe(
      "2027-01-01T05:05:00.000Z",
    );
  });

  it("returns null for text without a date and time", () => {
    expect(parseLocalDateTime("Coming soon", NY)).toBeNull();
    expect(parseLocalDateTime(null, NY)).toBeNull();
  });
});

describe("zonedTimeToUtc", () => {
  it("is correct on both sides of the DST switches", () => {
    // 2026-03-08: clocks go 2:00 EST → 3:00 EDT
    expect(zonedTimeToUtc(2026, 3, 8, 1, 30, NY).toISOString()).toBe(
      "2026-03-08T06:30:00.000Z",
    );
    expect(zonedTimeToUtc(2026, 3, 8, 3, 30, NY).toISOString()).toBe(
      "2026-03-08T07:30:00.000Z",
    );
    // 2026-11-01: clocks go 2:00 EDT → 1:00 EST
    expect(zonedTimeToUtc(2026, 11, 1, 0, 30, NY).toISOString()).toBe(
      "2026-11-01T04:30:00.000Z",
    );
    expect(zonedTimeToUtc(2026, 11, 1, 3, 0, NY).toISOString()).toBe(
      "2026-11-01T08:00:00.000Z",
    );
  });
});
