import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  daily,
  DETAIL_CHANGES,
  DETAIL_NOW,
  DETAIL_ROWS,
  DETAIL_TODAY,
} from "@/lib/mountain/fixtures";
import type { MountainDetailRows } from "@/lib/mountain/data";
import type { RangeKey } from "@/lib/mountain/history";
import { MountainDetail } from "./mountain-detail";

vi.mock("@/app/trail-follows/actions", () => ({
  setTrailFollow: async () => ({ status: "idle" }),
}));

function render(
  rows: MountainDetailRows = DETAIL_ROWS,
  range: RangeKey = "7d",
  compare = false,
  trailFollows?: { trail_key: string; trail_name: string }[] | null,
) {
  const html = renderToStaticMarkup(
    <MountainDetail
      trailFollows={trailFollows}
      rows={rows}
      now={DETAIL_NOW}
      today={DETAIL_TODAY}
      range={range}
      compare={compare}
    />,
  );
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[●◐○■◆✓]/g, "")
    .replace(/\s+/g, " ");
  return { html, text };
}

/** The markup of one chart, found by its title. */
function chart(html: string, title: string): string {
  const start = html.indexOf(`>${title}</h3>`);
  expect(start).toBeGreaterThan(-1);
  const end = html.indexOf("</figure>", start);
  return html.slice(start, end);
}

const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("MountainDetail", () => {
  it("shows the freshness badge and open data problems", () => {
    expect(render().text).not.toContain("Data checked");
    const fresh = render({
      ...DETAIL_ROWS,
      health: {
        mountain_id: DETAIL_ROWS.mountain.id,
        last_success_at: "2026-11-29T15:00:00Z",
        open_incidents: [],
      },
    });
    expect(fresh.text).toContain("Data checked 30 minutes ago");
    expect(fresh.text).not.toContain("out of date");
    const broken = render({
      ...DETAIL_ROWS,
      health: {
        mountain_id: DETAIL_ROWS.mountain.id,
        last_success_at: "2026-11-28T15:00:00Z",
        open_incidents: [
          { kind: "blank_fields", opened_at: "2026-11-28T16:00:00Z" },
        ],
      },
    });
    expect(broken.text).toContain("Data may be out of date");
    expect(broken.text).toContain("Report missing lifts or trails");
  });

  it("shows a go-day score for each of the next seven days", () => {
    const { html, text } = render();
    const start = html.indexOf('id="go-day"');
    expect(start).toBeGreaterThan(-1);
    const section = html.slice(start, html.indexOf("</section>", start));
    expect(count(section, '<li class="space-y-1.5')).toBe(7);
    expect(text).toMatch(/Go-day score \d+ of 100/);
    expect(text).toContain("lower confidence");
  });

  it("says when there is nothing to score", () => {
    const { text } = render({
      ...DETAIL_ROWS,
      latest: null,
      forecasts: [],
    });
    expect(text).toContain("Not enough data to score yet.");
  });

  it("shows current conditions and weather", () => {
    const { text } = render();
    expect(text).toContain("Whiteface");
    expect(text).toContain("Report updated 1 hour ago");
    expect(text).toContain("2 / 11");
    expect(text).toContain("2 / 94");
    expect(text).toContain("6–12 in");
    expect(text).toContain("Season total 9 in");
    expect(text).toContain("Packed Powder");
    expect(text).toContain("Base · 1,220 ft");
    expect(text).toContain("26°F");
    expect(text).toContain("Summit · 4,386 ft");
    expect(text).toContain("14°F");
    expect(text).toContain("gusts 35");
  });

  it("links to the resort's webcams, with a still only when one is set", () => {
    const { html, text } = render();
    expect(text).toContain("Webcams");
    expect(text).toContain("Summit Watch ↗");
    expect(text).toContain("Legacy Lodge");
    expect(count(html, 'href="https://whiteface.com/mountain/webcams/"')).toBe(
      2,
    );
    expect(html).not.toContain("<img");

    const withStill = render({
      ...DETAIL_ROWS,
      webcams: [
        {
          id: 9,
          label: "Base",
          page_url: "https://example.com/cams",
          image_url: "https://example.com/base.jpg",
        },
      ],
    });
    expect(withStill.html).toContain('src="https://example.com/base.jpg"');
    expect(withStill.html).toContain('alt="Whiteface Base webcam"');
  });

  it("shows a 7-day forecast at base and summit", () => {
    const { html, text } = render();
    const table = html.slice(
      html.indexOf('id="forecast"'),
      html.indexOf('id="history"'),
    );
    expect(count(table, "<tr")).toBe(8); // header + 7 days
    expect(text).toContain("Today");
    expect(text).toContain("Tomorrow");
    expect(text).toContain("3.5 in / 6 in");
    expect(text).toContain("30 mph");
  });

  it("shows lifts and trails with status, difficulty and grooming", () => {
    const { text } = render();
    expect(text).toContain("Lifts 2 of 4 open");
    expect(text).toContain("Face Lift Quad Open 08:30 AM - 04:00 PM");
    expect(text).toContain("Bear Den Triple On hold");
    expect(text).toContain("Trails 2 of 4 open");
    expect(text).toContain("Main Face 2 of 3 open");
    expect(text).toContain("Paron's Run Easier Open Groomed Snowmaking");
    expect(text).toContain("Skyward Expert Closed – No – No");
  });

  it("breaks lines at missing days instead of drawing through them", () => {
    const { html, text } = render();
    expect(text).toContain("4 of 7 days reported");
    const trails = chart(html, "Trails open");
    // Nov 24-26 is one line; the 29th, after a gap, is a lone dot.
    expect(count(trails, "<polyline")).toBe(1);
    expect(count(trails, "data-lone-day")).toBe(1);
    // The table spells out the gap.
    expect(trails).toContain("No report");
  });

  it("works with only one day of data", () => {
    const rows = {
      ...DETAIL_ROWS,
      daily: [
        daily(DETAIL_TODAY, {
          trails_open: 2,
          base_depth_min_in: 6,
          base_depth_max_in: 12,
          base_temp_f: 28,
        }),
      ],
    };
    const { html, text } = render(rows, "season");
    expect(text).toContain("1 of 1 days reported");
    const base = chart(html, "Base depth");
    expect(count(base, "<polyline")).toBe(0);
    expect(count(base, "data-lone-day")).toBe(1);
    // The lone day still shows its range, as a capsule from 6 to 12 in.
    expect(count(base, "data-range-day")).toBe(1);
    expect(base).toContain("6–12 in");
    // A measure with no values that day says so rather than drawing an empty axis.
    expect(chart(html, "Lifts open")).toContain("No data for this range yet");
  });

  it("renders before the first report", () => {
    const rows: MountainDetailRows = {
      ...DETAIL_ROWS,
      latest: null,
      lifts: [],
      trails: [],
      weather: [],
      forecasts: [],
      daily: [],
      difficultyDaily: [],
      webcams: [],
    };
    const { text, html } = render(rows, "30d");
    expect(html).not.toContain("Trails open by difficulty");
    expect(text).toContain("No report yet");
    expect(text).toContain("No forecast yet.");
    expect(text).toContain("No lift report yet.");
    expect(text).toContain("No trail report yet.");
    expect(text).toContain("No webcams listed for this mountain yet.");
    expect(text).toContain("no reports yet");
    expect(count(text, "No data for this range yet")).toBe(5);
    expect(text).not.toContain("Compare last season");
  });

  it("links the resort's website", () => {
    const { html } = render();
    expect(html).toContain('href="https://whiteface.com/"');
    expect(html).toContain(">whiteface.com</a>");
  });

  it("breaks trails down by difficulty, counting a repeated trail once", () => {
    const { html, text } = render();
    expect(text).toContain(
      "Trails open by difficulty Difficulty Open Share open Easier 1 of 2 More Difficult 1 of 1 Most Difficult 0 of 0 Expert Only 0 of 1",
    );
    // The trail list also shows Excelsior once.
    expect(text).toContain("Trails 2 of 4 open");
    expect(count(text, "Excelsior")).toBe(1);
    const c = chart(html, "Trails open by difficulty");
    for (const label of [
      "Easier",
      "More Difficult",
      "Most Difficult",
      "Expert Only",
    ]) {
      expect(c).toContain(label);
    }
  });

  it("offers last season and overlays it when asked", () => {
    const off = render();
    expect(off.html).toContain('href="/m/whiteface?range=7d&amp;compare=1"');
    expect(chart(off.html, "Trails open")).not.toContain("Last season");

    const on = render(DETAIL_ROWS, "7d", true);
    const trails = chart(on.html, "Trails open");
    expect(trails).toContain("This season");
    expect(trails).toContain("Last season");
    // Toggling off keeps the range.
    expect(on.html).toContain('href="/m/whiteface?range=7d"');
  });

  describe("What changed", () => {
    const withChanges = { ...DETAIL_ROWS, changes: DETAIL_CHANGES };

    it("lists what opened, closed and changed since yesterday", () => {
      const { html, text } = render(withChanges);
      expect(text).toContain("What changed");
      expect(text).toContain(
        "Compared with the report updated yesterday (Sat, Nov 28)",
      );
      expect(text).toContain("+1 lift, +1 trail open since yesterday");
      expect(text).toContain(
        "Lifts Opened (1): Face Lift On hold (1): Bear Den",
      );
      expect(text).toContain("Opened (1): Excelsior (was Excelsior Trail)");
      expect(text).toContain("Closed (1): Lower Valley");
      expect(text).toContain("Newly groomed (2): Paron's Run, Excelsior");
      expect(text).toContain("Newly on snowmaking (1): Excelsior");
      expect(text).toContain("No longer listed (1): Old Road");
      expect(text).not.toContain("Closed (1): Old Road");
      expect(html).toContain('aria-current="page"');
    });

    it("switches to the last report and keeps the history choices", () => {
      const { html } = render(withChanges, "7d", true);
      expect(html).toContain(
        'href="/m/whiteface?range=7d&amp;compare=1&amp;changes=last"',
      );
      const last = render({
        ...DETAIL_ROWS,
        changes: { ...DETAIL_CHANGES, mode: "last" },
      });
      expect(last.text).toContain("open since last report");
      expect(last.html).toContain('href="/m/whiteface"');
    });

    it("says so when nothing changed or there is nothing to compare", () => {
      const same = render({
        ...DETAIL_ROWS,
        changes: {
          ...DETAIL_CHANGES,
          baseline: { ...DETAIL_CHANGES.baseline!, id: 11 },
        },
      });
      expect(same.text).toContain("No lift or trail changes since yesterday.");

      const none = render({
        ...DETAIL_ROWS,
        changes: { ...DETAIL_CHANGES, baseline: null },
      });
      expect(none.text).toContain("No earlier report to compare with yet.");

      // Without a loaded baseline the section isn't shown.
      expect(render().text).not.toContain("What changed");
    });
  });

  describe("trail follows", () => {
    it("shows plain names when follows can't be read", () => {
      const { html } = render(DETAIL_ROWS, "7d", false, null);
      expect(html).not.toContain(`name="trail_name"`);
      expect(html).not.toContain("Trails you follow");
    });

    it("makes each trail a follow toggle and invites a first follow", () => {
      const { html, text } = render(DETAIL_ROWS, "7d", false, []);
      expect(html).toContain('value="Skyward"');
      expect(count(html, 'aria-pressed="true"')).toBe(0);
      expect(text).toContain("Click a trail to follow it.");
      expect(html).toContain('href="/alerts"');
    });

    it("lists followed trails with their status, including ones not reported", () => {
      const { html, text } = render(DETAIL_ROWS, "7d", false, [
        { trail_key: "skyward", trail_name: "Skyward" },
        { trail_key: "gone run", trail_name: "Gone Run" },
      ]);
      expect(text).toContain("Trails you follow");
      expect(text).toContain("Not in today's report");
      // Skyward is pressed in the summary and in the table; Gone Run in the summary.
      expect(count(html, 'aria-pressed="true"')).toBe(3);
      expect(text).not.toContain("Click a trail to follow it.");
    });
  });
});

describe("MountainDetail notice", () => {
  it("renders the notice after the header", () => {
    const html = renderToStaticMarkup(
      <MountainDetail
        rows={DETAIL_ROWS}
        now={DETAIL_NOW}
        today={DETAIL_TODAY}
        range="7d"
        compare={false}
        notice={<p id="alert-notice">Winter Storm Warning</p>}
      />,
    );
    expect(html.indexOf('id="alert-notice"')).toBeGreaterThan(
      html.indexOf("</header>"),
    );
  });
});
