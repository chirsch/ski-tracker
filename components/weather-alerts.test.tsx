import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/alerts/types";
import { WeatherAlertBadge, WeatherAlertBanner } from "./weather-alerts";

const NOW = new Date("2026-11-29T13:00:00Z");
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const warning: WeatherAlert = {
  id: 1,
  event: "Winter Storm Warning",
  severity: "Severe",
  headline: null,
  onset: "2026-11-29T15:00:00Z",
  ends: "2026-11-30T06:00:00Z",
};
const advisory: WeatherAlert = {
  id: 2,
  event: "Wind Chill Advisory",
  severity: "Moderate",
  headline: null,
  onset: null,
  ends: "2026-11-29T22:00:00Z",
};

describe("WeatherAlertBanner", () => {
  it("renders nothing without alerts", () => {
    expect(
      renderToStaticMarkup(
        <WeatherAlertBanner
          alerts={[]}
          now={NOW}
          timezone="America/New_York"
        />,
      ),
    ).toBe("");
  });

  it("lists each alert with its window", () => {
    const html = renderToStaticMarkup(
      <WeatherAlertBanner
        alerts={[warning, advisory]}
        now={NOW}
        timezone="America/New_York"
      />,
    );
    expect(text(html)).toContain(
      "Winter Storm Warning From 10:00 AM today until Mon 1:00 AM",
    );
    expect(text(html)).toContain("Wind Chill Advisory Until 5:00 PM today");
    expect(html).toContain('aria-label="Weather alerts"');
    expect(html).toContain("bg-red-50"); // the worst alert sets the colour
    expect(html).toContain("From the National Weather Service.");
  });
});

describe("WeatherAlertBadge", () => {
  it("names the worst alert and counts the rest", () => {
    const html = renderToStaticMarkup(
      <WeatherAlertBadge alerts={[advisory, warning]} />,
    );
    expect(text(html)).toBe("⚠️ Weather alert: Winter Storm Warning +1");
    expect(html).toContain('title="Wind Chill Advisory, Winter Storm Warning"');
  });

  it("renders nothing without alerts", () => {
    expect(renderToStaticMarkup(<WeatherAlertBadge alerts={[]} />)).toBe("");
  });
});
