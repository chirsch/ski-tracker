import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DaysByMountainChart } from "./days-by-mountain-chart";

const total = (id: number, name: string, days: number) => ({
  mountain: { id, slug: name.toLowerCase(), name },
  days,
  avgRating: null,
  lastDay: "2027-01-03",
});

describe("DaysByMountainChart", () => {
  it("draws one bar per mountain, scaled to the most days", () => {
    const html = renderToStaticMarkup(
      <DaysByMountainChart
        totals={[total(1, "Whiteface", 4), total(2, "Gore", 1)]}
      />,
    );
    expect(html).toContain("Days per mountain");
    expect(html).toContain('aria-label="Whiteface: 4 days"');
    expect(html).toContain('aria-label="Gore: 1 day"');
    expect(html).toContain("calc((100% - 2.5rem) * 1)");
    expect(html).toContain("calc((100% - 2.5rem) * 0.25)");
    expect(html).toContain('href="/m/gore"');
  });

  it("renders nothing without days", () => {
    expect(renderToStaticMarkup(<DaysByMountainChart totals={[]} />)).toBe("");
  });
});
