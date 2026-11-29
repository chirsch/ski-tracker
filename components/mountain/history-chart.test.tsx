import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  HistoryChart,
  lineValues,
  rangeMask,
  type ChartSeries,
} from "./history-chart";

const days = [
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
];
const count = (s: string, needle: string) => s.split(needle).length - 1;

function render(series: ChartSeries[]) {
  return renderToStaticMarkup(
    <HistoryChart
      title="Base depth"
      unit="in"
      kind="line"
      days={days}
      zeroBased
      series={series}
    />,
  );
}

describe("range series helpers", () => {
  const s: ChartSeries = {
    id: "this",
    label: "This season",
    tone: "1",
    values: [12, null, 20, 18, null],
    low: [6, 8, 10, 18, null],
  };

  it("falls back to the low end when only it is reported", () => {
    expect(lineValues(s)).toEqual([12, 8, 20, 18, null]);
  });

  it("marks only days with two different ends as ranged", () => {
    expect(rangeMask(s)).toEqual([12, null, 20, null, null]);
  });

  it("leaves plain series alone", () => {
    const plain: ChartSeries = {
      id: "p",
      label: "P",
      tone: "1",
      values: [1, null],
    };
    expect(lineValues(plain)).toEqual([1, null]);
    expect(rangeMask(plain)).toEqual([null, null]);
  });
});

describe("HistoryChart ranges", () => {
  it("shades a band between min and max and keeps gaps", () => {
    const html = render([
      {
        id: "this",
        label: "This season",
        tone: "1",
        values: [12, 14, null, 20, 22],
        low: [6, 8, null, 10, 12],
      },
    ]);
    // Two runs of days either side of the gap: two bands, two lines.
    expect(count(html, "data-range-band")).toBe(2);
    expect(count(html, "data-range-day")).toBe(0);
    expect(html).toContain("6–12 in");
  });

  it("draws a capsule for a lone day with a range", () => {
    const html = render([
      {
        id: "this",
        label: "This season",
        tone: "1",
        values: [null, null, 32, null, null],
        low: [null, null, 12, null, null],
      },
    ]);
    expect(count(html, "data-range-day")).toBe(1);
    expect(count(html, "data-lone-day")).toBe(1);
  });

  it("falls back to a single line where only one value exists", () => {
    const html = render([
      {
        id: "this",
        label: "This season",
        tone: "1",
        values: [12, 12, null, null, null],
        low: [12, 12, 10, 9, null],
      },
    ]);
    expect(count(html, "data-range-band")).toBe(0);
    expect(count(html, "data-range-day")).toBe(0);
    // One unbroken line over the four reported days.
    expect(count(html, "<polyline")).toBe(1);
  });

  it("shades last season's range too", () => {
    const html = render([
      {
        id: "this",
        label: "This season",
        tone: "1",
        values: [12, 14, 16, 18, 20],
        low: [6, 7, 8, 9, 10],
      },
      {
        id: "last",
        label: "Last season",
        tone: "past",
        values: [30, 30, 31, 32, 33],
        low: [20, 20, 21, 22, 23],
      },
    ]);
    expect(count(html, "data-range-band")).toBe(2);
    expect(html).toContain("var(--chart-past)");
  });
});
