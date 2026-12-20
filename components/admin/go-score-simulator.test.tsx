import { GO_DAY_DEFAULTS } from "@ski/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COMPARE_NOW, COMPARE_ROWS } from "@/lib/compare/fixtures";
import { simMountains } from "@/lib/admin/go-score";
import { configChanges, GoScoreSimulator } from "./go-score-simulator";

describe("configChanges", () => {
  it("is empty for the live settings", () => {
    expect(configChanges(GO_DAY_DEFAULTS)).toEqual({});
  });

  it("lists only what changed", () => {
    expect(
      configChanges({
        ...GO_DAY_DEFAULTS,
        weights: { ...GO_DAY_DEFAULTS.weights, wind: 5 },
        tuning: { ...GO_DAY_DEFAULTS.tuning, idealHiF: [15, 36] },
        missingSnow: "skip",
      }),
    ).toEqual({
      weights: { wind: 5 },
      tuning: { idealHiF: [15, 36] },
      missingSnow: "skip",
    });
  });
});

describe("GoScoreSimulator", () => {
  it("renders every mountain with its simulated and live score", () => {
    const mountains = simMountains(COMPARE_ROWS, COMPARE_NOW);
    const html = renderToStaticMarkup(
      <GoScoreSimulator mountains={mountains} />,
    );
    for (const m of mountains) expect(html).toContain(m.name);
    expect(html).toContain("Weights");
    expect(html).toContain("Reset to live");
  });
});
