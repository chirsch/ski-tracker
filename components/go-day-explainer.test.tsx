import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  GO_DAY_TUNING,
  GO_DAY_WEIGHTS,
  goDayScore,
  type GoDayFactorKey,
} from "@ski/core";
import { GoDayBreakdown, GoDayWeek } from "./go-day";
import { EXAMPLE_INPUT, factorRules, GoDayExplainer } from "./go-day-explainer";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

describe("factorRules", () => {
  it("explains every weighted factor once", () => {
    const keys = factorRules().map((r) => r.key);
    expect([...keys].sort()).toEqual(
      (Object.keys(GO_DAY_WEIGHTS) as GoDayFactorKey[]).sort(),
    );
  });

  it("quotes the live tuning numbers", () => {
    const all = factorRules()
      .map((r) => r.rule)
      .join(" ");
    expect(all).toContain(`${GO_DAY_TUNING.powderDayIn} in or more`);
    expect(all).toContain(`${GO_DAY_TUNING.maxWindMph} mph`);
    expect(all).toContain(`${GO_DAY_TUNING.warmHiF}°F`);
  });
});

describe("GoDayBreakdown", () => {
  it("lists each factor's points, which add up to the score", () => {
    const s = goDayScore(EXAMPLE_INPUT)!;
    const html = text(renderToStaticMarkup(<GoDayBreakdown s={s} />));
    expect(html).toContain("New snow");
    expect(html).toContain("Terrain open");
    const used = s.factors.reduce((a, f) => a + f.weight, 0);
    const points = s.factors.reduce(
      (a, f) => a + (f.weight * f.value * 100) / used,
      0,
    );
    expect(Math.round(points)).toBe(s.score);
  });

  it("shows penalties as multipliers", () => {
    const s = goDayScore({ ...EXAMPLE_INPUT, weatherCode: 61 })!;
    const html = text(renderToStaticMarkup(<GoDayBreakdown s={s} />));
    expect(html).toContain(
      `Rain in the forecast × ${GO_DAY_TUNING.rainMultiplier}`,
    );
  });
});

describe("GoDayExplainer", () => {
  it("renders the weights, bands, example and penalties", () => {
    const html = text(renderToStaticMarkup(<GoDayExplainer />));
    expect(html).toContain("How the go-day score works");
    expect(html).toContain("Epic 85–100");
    expect(html).toContain("Poor 0–29");
    expect(html).toContain("A worked example");
    expect(html).toContain(`multiplied by ${GO_DAY_TUNING.windHoldMultiplier}`);
  });
});

describe("GoDayWeek", () => {
  it("links to the explainer and breaks down today", () => {
    const s = goDayScore(EXAMPLE_INPUT)!;
    const html = renderToStaticMarkup(
      <GoDayWeek
        days={[{ date: "2026-12-20", score: s }]}
        today="2026-12-20"
      />,
    );
    expect(html).toContain('href="/go-score"');
    expect(text(html)).toContain("How today's score adds up");
  });
});
