import { describe, expect, it } from "vitest";
import {
  DEFAULT_DIGEST,
  daysLabel,
  digestFromRow,
  digestToRow,
  hourLabel,
  parseDigestForm,
} from "./settings";

function form(entries: [string, string][]): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

describe("digest settings", () => {
  it("defaults to off, weekends at 7", () => {
    expect(digestFromRow(null)).toEqual(DEFAULT_DIGEST);
    expect(DEFAULT_DIGEST.enabled).toBe(false);
    expect(daysLabel(DEFAULT_DIGEST.days)).toBe("Weekends");
  });

  it("round-trips a row, coercing numbers", () => {
    const s = digestFromRow({
      enabled: true,
      days: [6, 1],
      send_hour: 6,
      mountain_ids: ["3", 1],
      skip_quiet: false,
    });
    expect(s).toEqual({
      enabled: true,
      days: [1, 6],
      sendHour: 6,
      mountainIds: [3, 1],
      skipQuiet: false,
    });
    expect(digestToRow(s)).toEqual({
      enabled: true,
      days: [1, 6],
      send_hour: 6,
      mountain_ids: [3, 1],
      skip_quiet: false,
    });
  });

  it("labels hours and days", () => {
    expect(hourLabel(7)).toBe("7 AM");
    expect(hourLabel(12)).toBe("12 PM");
    expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(daysLabel([1, 2, 3, 4, 5])).toBe("Weekdays");
    expect(daysLabel([0, 3, 6])).toBe("Wed, Sat, Sun");
  });

  it("parses the form", () => {
    expect(
      parseDigestForm(
        form([
          ["enabled", "on"],
          ["day", "6"],
          ["day", "0"],
          ["day", "6"],
          ["day", "9"],
          ["send_hour", "6"],
          ["which", "following"],
          ["mountain", "4"],
          ["skip_quiet", "on"],
        ]),
      ),
    ).toEqual({
      ok: true,
      settings: {
        enabled: true,
        days: [0, 6],
        sendHour: 6,
        mountainIds: null,
        skipQuiet: true,
      },
    });
    expect(
      parseDigestForm(
        form([
          ["enabled", "on"],
          ["day", "5"],
          ["send_hour", "8"],
          ["which", "pick"],
          ["mountain", "4"],
          ["mountain", "2"],
        ]),
      ),
    ).toEqual({
      ok: true,
      settings: {
        enabled: true,
        days: [5],
        sendHour: 8,
        mountainIds: [2, 4],
        skipQuiet: false,
      },
    });
  });

  it("rejects bad input", () => {
    expect(parseDigestForm(form([["send_hour", "3"]]))).toEqual({
      ok: false,
      error: "Pick a time from the list.",
    });
    expect(
      parseDigestForm(
        form([
          ["enabled", "on"],
          ["send_hour", "7"],
        ]),
      ),
    ).toEqual({ ok: false, error: "Pick at least one day." });
    expect(
      parseDigestForm(
        form([
          ["enabled", "on"],
          ["day", "1"],
          ["send_hour", "7"],
          ["which", "pick"],
        ]),
      ),
    ).toEqual({ ok: false, error: "Pick at least one mountain." });
    // Off with no days is fine: the member is just turning it off.
    expect(parseDigestForm(form([["send_hour", "7"]])).ok).toBe(true);
  });
});
