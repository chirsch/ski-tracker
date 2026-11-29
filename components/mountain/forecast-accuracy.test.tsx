import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DETAIL_ROWS, DETAIL_NOW, DETAIL_TODAY } from "@/lib/mountain/fixtures";
import type { AccuracyRow } from "@/lib/mountain/types";
import { ForecastAccuracySection } from "./forecast-accuracy";
import { MountainDetail } from "./mountain-detail";

// MountainDetail renders the trail follow buttons, whose server action is server-only.
vi.mock("@/app/trail-follows/actions", () => ({
  setTrailFollow: async () => ({ status: "idle" }),
}));

function text(rows: AccuracyRow[], today = "2026-12-20") {
  return renderToStaticMarkup(
    <ForecastAccuracySection rows={rows} today={today} summitElevFt={4386} />,
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

const row = (
  day: string,
  lead: number,
  f: number,
  r: number | null,
): AccuracyRow => ({
  day,
  elevation: "summit",
  lead_days: lead,
  forecast_snowfall_in: f,
  forecast_hi_f: null,
  model_snowfall_in: null,
  model_hi_f: null,
  reported_snow_in: r,
});

describe("ForecastAccuracySection", () => {
  it("shows an empty state with no rows", () => {
    expect(text([])).toContain("Forecast vs actual");
    expect(text([])).toContain("Not enough data yet");
  });

  it("lists recent days but holds back stats until there are enough", () => {
    const t = text([row("2026-12-18", 1, 3, 2), row("2026-12-18", 3, 5, 2)]);
    expect(t).toContain("Not enough data for error stats yet");
    expect(t).toContain("Fri, Dec 18");
    expect(t).toMatch(/Fri, Dec 18 3 in 5 in – 2 in –/);
  });

  it("shows error stats by lead time", () => {
    const rows = [10, 11, 12, 13, 14].map((d) => row(`2026-12-${d}`, 1, 2, 1));
    const t = text(rows);
    expect(t).toContain("1 day out +1 in · 5 days");
    // Forecast 2 in and reported 1 in: both snow days.
    expect(t).toContain("100% · 5 of 5");
    expect(t).not.toContain("Not enough data");
  });

  it("is on the mountain page, empty until the view has rows", () => {
    const html = renderToStaticMarkup(
      <MountainDetail
        rows={DETAIL_ROWS}
        now={DETAIL_NOW}
        today={DETAIL_TODAY}
        range="7d"
        compare={false}
      />,
    );
    expect(html).toContain("Forecast vs actual");
    expect(html).toContain("Not enough data yet");
  });
});
