import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { assembleDashboard } from "@/lib/dashboard/assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "@/lib/dashboard/fixtures";
import { DETAIL_NOW, DETAIL_ROWS, DETAIL_TODAY } from "@/lib/mountain/fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSelectedLayoutSegments: () => ["m", "whiteface"],
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(),
}));
// The panel's loaders and buttons pull in server-only modules; only the pure
// spotlightData is exercised here.
vi.mock("@/lib/mountain/data", () => ({ loadMountainDetail: vi.fn() }));
vi.mock("@/lib/follows/data", () => ({ loadFollowedIds: vi.fn() }));
vi.mock("@/lib/alerts/data", () => ({ loadActiveAlerts: vi.fn() }));
vi.mock("@/lib/ski-days/data", () => ({ loadMyDaysAt: vi.fn() }));
vi.mock("@/lib/trail-follows/data", () => ({ loadTrailFollows: vi.fn() }));
vi.mock("@/app/follows/actions", () => ({ setFollow: vi.fn() }));
vi.mock("@/components/ski-days/log-day-button", () => ({
  LogDayButton: () => null,
}));

const { MountainRail } = await import("./mountain-rail");
const { SpotlightHero } = await import("./spotlight-hero");
const { spotlightData } = await import("./mountain-panel");

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("MountainRail", () => {
  const mountains = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);

  it("lists every mountain with a link into the split view", () => {
    const html = renderToStaticMarkup(
      <MountainRail
        mountains={mountains}
        followedIds={null}
        groups={null}
        initialSlug="whiteface"
      />,
    );
    for (const m of mountains) {
      expect(html).toContain(`href="/m/${m.slug}"`);
    }
    expect(text(html)).toContain("2/94 trails");
    expect(text(html)).toContain("No report yet");
  });

  it("marks the mountain in the URL as current", () => {
    const html = renderToStaticMarkup(
      <MountainRail
        mountains={mountains}
        followedIds={null}
        groups={null}
        initialSlug="gore"
      />,
    );
    const current = html.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="/m/whiteface"');
  });
});

describe("SpotlightHero", () => {
  const d = spotlightData(DETAIL_ROWS, DETAIL_NOW, DETAIL_TODAY);

  it("works out the header's numbers from the detail rows", () => {
    expect(d.name).toBe("Whiteface");
    expect(d.trailsOpen).toBe(2);
    expect(d.summit.w?.tempF).toBe(14.4);
    expect(d.goWeek[0].date).toBe(DETAIL_TODAY);
    expect(d.goToday).not.toBeNull();
    expect(d.snowfallIn).toBeGreaterThan(0);
  });

  it("renders the name, score and current weather", () => {
    const html = renderToStaticMarkup(<SpotlightHero d={d} />);
    const t = text(html);
    expect(t).toContain("Whiteface");
    expect(t).toContain("Today's go-day score");
    expect(t).toContain("Next 7 days");
    expect(t).toContain("14°F");
    expect(html).toContain("Go-day score");
  });
});
