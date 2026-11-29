import { describe, expect, it } from "vitest";
import { alertTone, alertWindow, groupAlerts, worstTone } from "./format";
import type { ActiveAlertRow, WeatherAlert } from "./types";

const NOW = new Date("2026-11-29T13:00:00Z"); // 8 AM in New York, a Sunday
const TZ = "America/New_York";

const row = (p: Partial<ActiveAlertRow>): ActiveAlertRow => ({
  id: 1,
  mountain_id: 1,
  event: "Winter Storm Warning",
  severity: "Severe",
  headline: null,
  onset: null,
  ends: "2026-11-30T06:00:00Z",
  ...p,
});

describe("groupAlerts", () => {
  it("groups by mountain, worst first, and drops ended alerts", () => {
    const g = groupAlerts(
      [
        row({ id: 1, event: "Winter Weather Advisory", severity: "Moderate" }),
        row({ id: 2 }),
        row({
          id: 3,
          mountain_id: 2,
          event: "Wind Chill Advisory",
          severity: "Moderate",
        }),
        row({ id: 4, mountain_id: 3, ends: "2026-11-29T12:00:00Z" }),
        row({ id: 5, event: null }),
      ],
      NOW,
    );
    expect([...g.keys()]).toEqual([1, 2]);
    expect(g.get(1)!.map((a) => a.id)).toEqual([2, 1]);
  });
});

describe("tones", () => {
  it("reads the tone from the event name", () => {
    expect(alertTone("Winter Storm Warning")).toBe("warning");
    expect(alertTone("High Wind Watch")).toBe("watch");
    expect(alertTone("Winter Weather Advisory")).toBe("advisory");
  });

  it("picks the worst tone", () => {
    const a = (event: string) => ({ event }) as WeatherAlert;
    expect(
      worstTone([a("Winter Weather Advisory"), a("Winter Storm Watch")]),
    ).toBe("watch");
    expect(worstTone([a("Winter Storm Watch"), a("Blizzard Warning")])).toBe(
      "warning",
    );
    expect(worstTone([])).toBeNull();
  });
});

describe("alertWindow", () => {
  const alert = (onset: string | null, ends: string | null) =>
    ({
      id: 1,
      event: "x",
      severity: "Severe",
      headline: null,
      onset,
      ends,
    }) as WeatherAlert;

  it("shows a future start and the end in mountain time", () => {
    expect(
      alertWindow(
        alert("2026-11-29T15:00:00Z", "2026-11-30T06:00:00Z"),
        NOW,
        TZ,
      ),
    ).toBe("From 10:00 AM today until Mon 1:00 AM");
  });

  it("drops a start that has passed", () => {
    expect(
      alertWindow(
        alert("2026-11-29T03:00:00Z", "2026-11-29T22:00:00Z"),
        NOW,
        TZ,
      ),
    ).toBe("Until 5:00 PM today");
  });

  it("uses a date beyond the next few days, and handles no times", () => {
    expect(alertWindow(alert(null, "2026-12-08T17:00:00Z"), NOW, TZ)).toBe(
      "Until Dec 8 12:00 PM",
    );
    expect(alertWindow(alert(null, null), NOW, TZ)).toBe("");
  });
});
