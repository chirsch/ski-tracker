import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DayConditions, SkiDayRow } from "@/lib/ski-days/season";
import { LogDayButton } from "./log-day-button";
import { SeasonView } from "./season-view";

vi.mock("@/app/ski-days/actions", () => ({
  saveSkiDay: async () => ({ status: "idle" }),
  deleteSkiDay: async () => {},
  saveDisplayName: async () => ({ status: "idle" }),
}));

const MOUNTAINS = [
  { id: 1, slug: "whiteface", name: "Whiteface" },
  { id: 2, slug: "gore", name: "Gore" },
];
const DAYS: SkiDayRow[] = [
  { id: 10, mountain_id: 1, day: "2026-12-20", rating: 5, note: "Pow day" },
  { id: 11, mountain_id: 1, day: "2026-12-27", rating: 3, note: null },
  { id: 12, mountain_id: 2, day: "2027-01-03", rating: null, note: null },
];
const CONDITIONS: DayConditions[] = [
  {
    mountain_id: 1,
    day: "2026-12-20",
    lifts_open: 8,
    lifts_total: 11,
    trails_open: 60,
    trails_total: 94,
    base_depth_min_in: 18,
    base_depth_max_in: 30,
    new_snow_24h_in: 4,
    surface_primary: "Powder",
  },
];

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

function render(days = DAYS, seasons = [2026]) {
  const html = renderToStaticMarkup(
    <SeasonView
      season={2026}
      seasons={seasons}
      today="2027-01-05"
      days={days}
      mountains={MOUNTAINS}
      conditions={CONDITIONS}
    />,
  );
  return { html, text: text(html) };
}

describe("SeasonView", () => {
  it("shows totals and each mountain", () => {
    const { text } = render();
    expect(text).toContain("Days 3");
    expect(text).toContain("Mountains 2");
    expect(text).toContain("Avg rating 4.0");
    expect(text).toMatch(/Whiteface 2 4\.0 Sun, Dec 27/);
    expect(text).toMatch(/Gore 1 – Sun, Jan 3/);
  });

  it("lists days newest first with that day's conditions", () => {
    const { text, html } = render();
    expect(text.indexOf("Sun, Jan 3, 2027")).toBeLessThan(
      text.indexOf("Sun, Dec 20, 2026"),
    );
    expect(text).toContain(
      "Lifts 8 / 11 · Trails 60 / 94 · Base 18–30 in · New 4 in · Powder",
    );
    expect(text).toContain("Pow day");
    expect(text).toContain("No conditions recorded.");
    expect(html).toContain('aria-label="5 of 5 stars, Epic"');
    expect(html).toContain('aria-label="Delete Whiteface on Sun, Dec 20"');
    expect(html).toContain('name="id" value="10"');
  });

  it("explains what to do with no days", () => {
    const { text } = render([]);
    expect(text).toContain("No days logged in 2026–27.");
    expect(text).not.toContain("By mountain");
  });

  it("links to other seasons", () => {
    const { html } = render(DAYS, [2026, 2024]);
    expect(html).toContain('href="/season"');
    expect(html).toContain('href="/season?season=2024"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("LogDayButton", () => {
  it("defaults the form to today and counts this season's days", () => {
    const html = renderToStaticMarkup(
      <LogDayButton
        mountainId={1}
        today="2027-01-05"
        seasonDays={DAYS.slice(0, 2)}
      />,
    );
    expect(text(html)).toContain("I skied here today");
    expect(text(html)).toContain("2 days here this season.");
    expect(html).toContain('value="2027-01-05"');
    expect(html).toContain('max="2027-01-05"');
  });

  it("shows when today is already logged", () => {
    const html = renderToStaticMarkup(
      <LogDayButton
        mountainId={1}
        today="2026-12-20"
        seasonDays={DAYS.slice(0, 1)}
      />,
    );
    expect(text(html)).toContain("Skied today ✓");
    expect(text(html)).toContain("1 day here this season.");
  });
});

describe("SeasonView calendar", () => {
  it("links skied days to the list", () => {
    const html = renderToStaticMarkup(
      <SeasonView
        season={2026}
        seasons={[2026]}
        today="2027-01-05"
        days={DAYS}
        mountains={MOUNTAINS}
        conditions={CONDITIONS}
      />,
    );
    expect(html).toContain("Season calendar");
    expect(html).toContain('href="#day-2026-12-20"');
    expect(html).toContain('aria-label="Sun, Dec 20: Whiteface, 5 of 5 stars"');
    expect(html).toContain('id="day-2026-12-20"');
  });

  it("plots rated days and counts the unrated ones", () => {
    const { html, text } = render();
    expect(text).toContain("Ratings over time");
    expect(html).toContain('aria-label="Sun, Dec 27, Whiteface: 3 of 5 stars"');
    expect(text).toContain("Season average 4.0");
    expect(text).toContain("1 unrated day not shown");
  });

  it("marks your days on the base depth of the mountain skied most", () => {
    const html = renderToStaticMarkup(
      <SeasonView
        season={2026}
        seasons={[2026]}
        today="2027-01-05"
        days={DAYS}
        mountains={MOUNTAINS}
        conditions={CONDITIONS}
        snow={[
          {
            mountain_id: 1,
            day: "2026-12-20",
            base_depth_min_in: 18,
            base_depth_max_in: 30,
            max_new_snow_24h_in: 4,
          },
        ]}
      />,
    );
    expect(text(html)).toContain("Base depth at Whiteface this season.");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(
      'aria-label="Sun, Dec 20 at Whiteface: base 30″, 4″ new, 5 of 5 stars"',
    );
    expect(html).toContain(
      'aria-label="Sun, Dec 27 at Whiteface: no report, 3 of 5 stars"',
    );
  });

  it("compares days with friends by display name", () => {
    const html = renderToStaticMarkup(
      <SeasonView
        season={2026}
        seasons={[2026]}
        today="2027-01-05"
        days={DAYS}
        mountains={MOUNTAINS}
        conditions={CONDITIONS}
        me="u1"
        everyone={[
          { user_id: "u1", mountain_id: 1, day: "2026-12-20" },
          { user_id: "u2", mountain_id: 1, day: "2026-12-20" },
          { user_id: "u2", mountain_id: 2, day: "2026-12-21" },
        ]}
        names={[
          { user_id: "u1", display_name: "Chris" },
          { user_id: "u2", display_name: "Pat" },
        ]}
      />,
    );
    expect(text(html)).toContain("Friends this season");
    expect(html).toContain('aria-label="Pat: 2 days at 2 mountains"');
    expect(html).toContain('aria-label="You: 1 day at 1 mountain"');
    expect(html).toContain('value="Chris"');
  });

  it("shows a friend's season read-only", () => {
    const html = renderToStaticMarkup(
      <SeasonView
        season={2026}
        seasons={[2026, 2025]}
        today="2027-01-05"
        days={DAYS}
        mountains={MOUNTAINS}
        conditions={CONDITIONS}
        readOnly
        basePath="/friends/abc"
        ownerName="Pat"
      />,
    );
    const t = text(html);
    expect(t).toContain("Pow day");
    expect(t).not.toContain("Edit");
    expect(t).not.toContain("Delete");
    expect(t).not.toContain("Friends this season");
    expect(html).toContain('href="/friends/abc?season=2025"');
  });

  it("says when a friend logged nothing", () => {
    const html = renderToStaticMarkup(
      <SeasonView
        season={2026}
        seasons={[2026]}
        today="2027-01-05"
        days={[]}
        mountains={MOUNTAINS}
        conditions={[]}
        readOnly
        ownerName="Pat"
      />,
    );
    expect(text(html)).toContain("Pat logged no days in");
  });
});
