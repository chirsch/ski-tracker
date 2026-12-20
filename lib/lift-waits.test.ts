import { describe, expect, it } from "vitest";
import { currentWaits } from "./lift-waits";

const now = new Date("2026-12-21T17:30:00Z");

describe("currentWaits", () => {
  it("uses only the newest run's rows", () => {
    const w = currentWaits(
      [
        {
          lift_name: "Gondola",
          wait_minutes: 12,
          observed_at: "2026-12-21T16:05:00Z",
        },
        {
          lift_name: "Gondola",
          wait_minutes: 8,
          observed_at: "2026-12-21T17:05:00.000Z",
        },
        {
          lift_name: "Quad",
          wait_minutes: 3,
          observed_at: "2026-12-21T17:05:00Z",
        },
      ],
      now,
    )!;
    expect(w.byLift).toEqual(
      new Map([
        ["Gondola", 8],
        ["Quad", 3],
      ]),
    );
    expect(w.average).toBe(6);
    expect(w.observedAt).toBe("2026-12-21T17:05:00.000Z");
  });

  it("is null when the newest waits are stale or there are none", () => {
    expect(currentWaits([], now)).toBeNull();
    expect(
      currentWaits(
        [
          {
            lift_name: "Quad",
            wait_minutes: 3,
            observed_at: "2026-12-21T15:05:00Z",
          },
        ],
        now,
      ),
    ).toBeNull();
  });
});
