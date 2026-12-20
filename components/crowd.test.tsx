import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CrowdEstimate } from "@ski/core";
import { CrowdBadge, CrowdWeek, crowdSummary } from "./crowd";
import { LiftTable } from "./mountain/terrain-tables";

vi.mock("@/app/trail-follows/actions", () => ({
  setTrailFollow: async () => ({ status: "idle" }),
}));

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("CrowdBadge", () => {
  it("names the band and says whether it is live", () => {
    const live: CrowdEstimate = {
      label: "Busy",
      level: 0.5,
      basis: "live",
      reasons: ["Lift lines average 9 min right now"],
    };
    expect(crowdSummary(live)).toBe(
      "Crowds: busy (live lift waits). Lift lines average 9 min right now.",
    );
    const html = renderToStaticMarkup(<CrowdBadge c={live} />);
    expect(html).not.toContain("outline-dashed");
    const guess: CrowdEstimate = { ...live, basis: "estimate" };
    expect(renderToStaticMarkup(<CrowdBadge c={guess} />)).toContain(
      "outline-dashed",
    );
  });
});

describe("CrowdWeek", () => {
  it("lists each day with its reasons", () => {
    const html = renderToStaticMarkup(
      <CrowdWeek
        today="2026-12-26"
        days={[
          {
            date: "2026-12-26",
            crowd: {
              label: "Packed",
              level: 0.85,
              basis: "estimate",
              reasons: ["Holiday week"],
            },
          },
          { date: "2026-12-27", crowd: null },
        ]}
      />,
    );
    expect(text(html)).toContain("Packed");
    expect(text(html)).toContain("Holiday week");
  });

  it("says so when there is nothing to estimate", () => {
    const html = renderToStaticMarkup(
      <CrowdWeek today="2026-12-26" days={[]} />,
    );
    expect(text(html)).toContain("No terrain open");
  });
});

describe("LiftTable waits", () => {
  const lifts = [
    { id: 1, name: "Gondola", type: null, status: "open", hours: null },
    { id: 2, name: "Quad", type: null, status: "closed", hours: null },
  ];

  it("adds a Wait column for open lifts when waits are published", () => {
    const html = renderToStaticMarkup(
      <LiftTable
        lifts={lifts}
        timeZone="America/New_York"
        waits={{
          observedAt: "2026-12-21T17:05:00Z",
          byLift: new Map([
            ["Gondola", 7],
            ["Quad", 0],
          ]),
          average: 4,
        }}
      />,
    );
    const t = text(html);
    expect(t).toContain("Wait");
    expect(t).toContain("7 min");
    expect(t).not.toContain("0 min");
    expect(t).toContain("12:05 PM");
  });

  it("has no Wait column without waits", () => {
    expect(
      text(renderToStaticMarkup(<LiftTable lifts={lifts} />)),
    ).not.toContain("Wait");
  });
});
