import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BrandMark, RIDGE_PATH } from "./brand-mark";

describe("BrandMark", () => {
  it("draws the three-peak ridge line, hidden from screen readers", () => {
    const html = renderToStaticMarkup(<BrandMark />);
    expect(html).toContain(`d="${RIDGE_PATH}"`);
    expect(html).toContain('aria-hidden="true"');
  });

  it("gives each copy its own gradient and glow ids", () => {
    const html = renderToStaticMarkup(
      <>
        <BrandMark />
        <BrandMark />
      </>,
    );
    const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("matches the ridge in the favicon", () => {
    const icon = readFileSync(
      new URL("../app/icon.svg", import.meta.url),
      "utf8",
    );
    expect(icon).toContain(`d="${RIDGE_PATH}"`);
  });
});
