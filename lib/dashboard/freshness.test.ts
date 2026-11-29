import { describe, expect, it } from "vitest";
import {
  freshness,
  incidentLabel,
  operatingHoursBetween,
  type MountainHealthRow,
} from "./freshness";

const NY = "America/New_York";
const at = (iso: string) => new Date(iso);

describe("operatingHoursBetween", () => {
  it("counts only 7 AM to 9 PM local time", () => {
    // 8 PM to 9 AM Eastern: 8-9 PM and 7-9 AM.
    expect(
      operatingHoursBetween(
        at("2026-12-05T01:00Z"),
        at("2026-12-05T14:00Z"),
        NY,
      ),
    ).toBe(3);
    expect(
      operatingHoursBetween(
        at("2026-12-05T03:00Z"),
        at("2026-12-05T11:00Z"),
        NY,
      ),
    ).toBe(0);
    expect(
      operatingHoursBetween(
        at("2026-12-05T14:00Z"),
        at("2026-12-05T15:30Z"),
        NY,
      ),
    ).toBe(1.5);
  });

  it("matches the SQL check over several days", () => {
    // Same case as supabase/tests/ski_health_test.sql.
    expect(
      operatingHoursBetween(
        at("2026-12-03T14:00Z"),
        at("2026-12-05T15:00Z"),
        NY,
      ),
    ).toBe(29);
  });

  it("is 0 when the end is before the start", () => {
    expect(
      operatingHoursBetween(
        at("2026-12-05T15:00Z"),
        at("2026-12-05T14:00Z"),
        NY,
      ),
    ).toBe(0);
  });

  it("follows the mountain's own time zone", () => {
    // 14:00-15:00 UTC is 7-8 AM in Denver.
    expect(
      operatingHoursBetween(
        at("2026-12-05T13:00Z"),
        at("2026-12-05T15:00Z"),
        "America/Denver",
      ),
    ).toBe(1);
  });

  it("caps very old timestamps without walking forever", () => {
    const h = operatingHoursBetween(
      at("2020-01-01T00:00Z"),
      at("2026-12-05T15:00Z"),
      NY,
    );
    expect(h).toBeGreaterThan(6);
    expect(h).toBeLessThanOrEqual(14 * 14 + 1);
  });
});

describe("freshness", () => {
  const row = (over: Partial<MountainHealthRow>): MountainHealthRow => ({
    mountain_id: 1,
    last_success_at: null,
    open_incidents: [],
    ...over,
  });

  it("is fresh up to 6 operating hours, then stale", () => {
    // Last check 9 AM; 3 PM is 6 hours, 3:05 PM is past it.
    const r = row({ last_success_at: "2026-12-05T14:00:00Z" });
    expect(freshness(r, NY, at("2026-12-05T20:00Z")).state).toBe("fresh");
    expect(freshness(r, NY, at("2026-12-05T20:05Z")).state).toBe("stale");
  });

  it("doesn't go stale overnight", () => {
    // Last check 8 PM, next morning 8 AM: 2 operating hours.
    const r = row({ last_success_at: "2026-12-05T01:00:00Z" });
    expect(freshness(r, NY, at("2026-12-05T13:00Z")).state).toBe("fresh");
    // By 1 PM the next day it's 7.
    expect(freshness(r, NY, at("2026-12-05T18:00Z")).state).toBe("stale");
  });

  it("is unknown before the first check or without health data", () => {
    expect(freshness(row({}), NY, at("2026-12-05T20:00Z")).state).toBe(
      "unknown",
    );
    expect(freshness(undefined, NY, at("2026-12-05T20:00Z"))).toEqual({
      lastCheckedAt: null,
      state: "unknown",
      incidents: [],
    });
  });

  it("is stale when the server opened a no-recent-run incident", () => {
    const f = freshness(
      row({
        last_success_at: "2026-12-05T19:00:00Z",
        open_incidents: [
          { kind: "no_recent_run", opened_at: "2026-12-05T19:30:00Z" },
        ],
      }),
      NY,
      at("2026-12-05T20:00Z"),
    );
    expect(f.state).toBe("stale");
  });

  it("keeps known incidents and drops unknown kinds", () => {
    const f = freshness(
      row({
        last_success_at: "2026-12-05T19:00:00Z",
        open_incidents: [
          { kind: "repeated_errors", opened_at: "2026-12-05T19:30:00Z" },
          { kind: "something_new", opened_at: "2026-12-05T19:30:00Z" },
        ],
      }),
      NY,
      at("2026-12-05T20:00Z"),
    );
    expect(f.incidents).toEqual([
      { kind: "repeated_errors", openedAt: "2026-12-05T19:30:00Z" },
    ]);
    expect(f.state).toBe("fresh");
  });
});

describe("incidentLabel", () => {
  it("names the problems the stale badge doesn't cover", () => {
    expect(incidentLabel("repeated_errors")).toBe("Checks failing");
    expect(incidentLabel("blank_fields")).toBe(
      "Report missing lifts or trails",
    );
    expect(incidentLabel("no_recent_run")).toBeNull();
  });
});
