import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { assembleDashboard } from "@/lib/dashboard/assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "@/lib/dashboard/fixtures";
import { Dashboard } from "./dashboard";

// The server action pulls in server-only modules; the buttons only need a stand-in.
vi.mock("@/app/follows/actions", () => ({
  setFollow: async () => ({ status: "idle" }),
}));
// The filter and sort menus navigate with the app router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const mountains = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);
const idOf = (slug: string) => mountains.find((m) => m.slug === slug)!.id;

function textOf(html: string) {
  // Strip tags so assertions read like the visible text.
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

function render(sort: "trails" | "score" | "snow" | "name" = "trails") {
  const html = renderToStaticMarkup(
    <Dashboard mountains={mountains} sort={sort} now={FIXTURE_NOW} />,
  );
  return { html, text: textOf(html) };
}

function renderFollows(
  followed: string[],
  requestedView: "following" | "all" | null = null,
  sort: "trails" | "snow" | "name" = "trails",
) {
  const html = renderToStaticMarkup(
    <Dashboard
      mountains={mountains}
      sort={sort}
      now={FIXTURE_NOW}
      followedIds={new Set(followed.map(idOf))}
      requestedView={requestedView}
    />,
  );
  return { html, text: textOf(html) };
}

const count = (s: string, needle: string) => s.split(needle).length - 1;

const cards = (html: string) =>
  ["Belleayre", "Gore", "Whiteface"].filter((n) => html.includes(`>${n}</a>`));

describe("Dashboard", () => {
  it("shows a go-day badge on scored cards and a score sort", () => {
    const { text } = render("score");
    expect(text).toMatch(/Go-day score \d+ of 100/);
    expect(text).toContain("Go-day score: closed");
    expect(text).toContain("Go-day score");
    expect(text.indexOf("Whiteface")).toBeLessThan(text.indexOf("Belleayre"));
  });

  it("renders a full card", () => {
    const { html, text } = render();
    expect(html).toContain('href="/m/whiteface"');
    expect(text).toContain("2 / 11"); // lifts
    expect(text).toContain("2 / 94"); // trails
    expect(text).toContain("6–12 in");
    expect(text).toContain("1.5 in");
    expect(text).toContain("26°F");
    expect(html).toContain('aria-label="Moderate snow"');
    expect(text).toContain("Report updated 1 hour ago");
    expect(text).toContain("Today");
    expect(text).toContain("Tomorrow");
    expect(text).toContain("4.2 in snow");
    expect(text).toContain("Adult day ticket from $86 (Tue, Dec 1)");
    expect(text).toContain("Trails open by difficulty");
    expect(html).toContain('title="Expert Only: 0 of 1 open"');
    expect(text).toMatch(/2 \/ 2 Easier/);
  });

  it("renders pre-season and never-scraped mountains without crashing", () => {
    const { text } = render();
    expect(text).toContain("Belleayre");
    expect(text).toContain("0 / 9");
    expect(text).toContain("Gore");
    expect(text).toContain("Report first seen 23 minutes ago");
    expect(text).toContain("No report yet");
    expect(text).toContain("Next report expected in 5 days");
    // Missing numbers render as dashes, never "null" or "NaN".
    expect(text).not.toMatch(/null|NaN|undefined/);
  });

  it("marks a report older than 24 hours as stale", () => {
    const old = new Date(FIXTURE_NOW.getTime() + 25 * 60 * 60 * 1000);
    const html = renderToStaticMarkup(
      <Dashboard mountains={mountains} sort="trails" now={old} />,
    );
    expect(html).toContain("Old report");
    expect(render().html).not.toContain("Old report");
  });

  it("shows when the data was last checked, and warns when it's stale", () => {
    const { text } = render();
    expect(text).toContain("Data checked 23 minutes ago"); // Belleayre
    expect(text).toContain("Data checked 1 hour ago"); // Whiteface
    // Gore: last checked 3 PM yesterday, 9.5 operating hours ago.
    expect(text).toContain("Data checked 20 hours ago");
    expect(text.match(/Data may be out of date/g)).toHaveLength(1);
    expect(text).toContain("Checks failing");
  });

  it("orders cards by the chosen sort and selects it in the sort menu", () => {
    const { html } = render("name");
    const order = ["Belleayre", "Gore", "Whiteface"].map((n) =>
      html.indexOf(`>${n}</a>`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain('aria-label="Sort mountains by"');
    expect(html).toContain('<option value="name" selected="">Name</option>');
    expect(html).toContain('data-icon="sort"');
  });

  it("hides the filter menu when there is nothing to choose", () => {
    const { html } = render();
    expect(html).not.toContain('aria-label="Show mountains"');
  });

  it("shows the change in open terrain since yesterday", () => {
    const { html, text } = render();
    // Whiteface: 0 → 2 lifts, 1 → 2 trails.
    expect(text).toContain("+2 lifts, +1 trail since yesterday");
    expect(html).toContain('href="/m/whiteface#changes"');
    // Belleayre's latest report is from before today.
    expect(text).toContain("No change in open lifts or trails since yesterday");
    // Gore has no report, so no line at all.
    expect(count(text, "since yesterday")).toBe(2);
  });

  it("shows an empty state", () => {
    const html = renderToStaticMarkup(
      <Dashboard mountains={[]} sort="trails" now={FIXTURE_NOW} />,
    );
    expect(html).toContain("No mountains are being tracked yet.");
  });

  it("has no follow controls when follows can't be read", () => {
    const { html } = render();
    expect(html).not.toContain("Follow");
    expect(cards(html)).toHaveLength(3);
  });

  describe("following", () => {
    it("opens on followed mountains and links to the rest", () => {
      const { html, text } = renderFollows(["gore"]);
      expect(cards(html)).toEqual(["Gore"]);
      expect(html).toContain('aria-label="Unfollow Gore"');
      expect(html).toContain('data-icon="filter"');
      expect(html).toContain(
        '<option value="following" selected="">Following (1)</option>',
      );
      expect(text).toContain("All mountains (3)");
      expect(text).toContain("Browse all 3 mountains to follow more.");
      expect(html).toContain('href="/classic?show=all"');
    });

    it("lists everything with follow buttons when following none", () => {
      const { html, text } = renderFollows([]);
      expect(cards(html)).toHaveLength(3);
      expect(html).toContain('aria-label="Follow Whiteface"');
      expect(html).not.toContain("Unfollow");
      expect(text).toContain("Follow the mountains you care about");
      expect(html).toContain(
        '<option value="all" selected="">All mountains (3)</option>',
      );
    });

    it("shows all mountains, marking the followed ones, on ?show=all", () => {
      const { html } = renderFollows(["gore", "whiteface"], "all");
      expect(cards(html)).toHaveLength(3);
      expect(html).toContain('aria-label="Unfollow Whiteface"');
      expect(html).toContain('aria-label="Follow Belleayre"');
      expect(html).toContain('<option value="all" selected="">');
    });

    it("explains an empty following view", () => {
      const { html, text } = renderFollows([], "following");
      expect(cards(html)).toHaveLength(0);
      expect(text).toContain("You aren't following any mountains yet.");
      expect(html).toContain('href="/classic"');
    });

    it("filters to a pass and lists the passes in the menu", () => {
      const groups = [
        {
          slug: "ski3",
          name: "Ski3 Pass",
          kind: "pass",
          mountainIds: new Set([idOf("gore"), idOf("whiteface")]),
        },
        {
          slug: "indy",
          name: "Indy Pass",
          kind: "pass",
          mountainIds: new Set<number>(),
        },
      ];
      const html = renderToStaticMarkup(
        <Dashboard
          mountains={mountains}
          sort="name"
          now={FIXTURE_NOW}
          followedIds={new Set([idOf("belleayre")])}
          groups={groups}
          requestedView="ski3"
        />,
      );
      expect(cards(html)).toEqual(["Gore", "Whiteface"]);
      expect(html).toContain('<optgroup label="Passes">');
      expect(html).toContain(
        '<option value="ski3" selected="">Ski3 Pass (2)</option>',
      );
      expect(html).not.toContain("Indy Pass"); // none of its mountains are tracked
      expect(html).not.toContain("to follow more");
    });
  });
});

describe("Dashboard pass badges", () => {
  const groups = [
    {
      slug: "ski3",
      name: "Ski3 Pass",
      kind: "pass",
      mountainIds: new Set([idOf("gore"), idOf("whiteface")]),
    },
    {
      slug: "epic",
      name: "Epic Pass",
      kind: "pass",
      mountainIds: new Set([idOf("whiteface")]),
    },
    {
      slug: "adk",
      name: "Adirondacks",
      kind: "region",
      mountainIds: new Set([idOf("gore"), idOf("whiteface")]),
    },
  ];
  const html = renderToStaticMarkup(
    <Dashboard
      mountains={mountains}
      sort="name"
      now={FIXTURE_NOW}
      groups={groups}
      requestedView="all"
    />,
  );
  const cardOf = (name: string) => {
    const start = html.indexOf(`>${name}</a>`);
    return html.slice(start, html.indexOf("</article>", start));
  };

  it("shows every pass a mountain is on, linking to that pass's filter", () => {
    const wf = textOf(cardOf("Whiteface"));
    expect(wf).toContain("Ski3 Pass");
    expect(wf).toContain("Epic Pass");
    expect(cardOf("Whiteface")).toContain(
      'href="/classic?show=epic&amp;sort=name"',
    );
    expect(textOf(cardOf("Gore"))).toContain("Ski3 Pass");
    expect(textOf(cardOf("Gore"))).not.toContain("Epic Pass");
  });

  it("leaves out non-pass groups and mountains on no pass", () => {
    expect(html).not.toMatch(/>Adirondacks</);
    expect(cardOf("Belleayre")).not.toContain('aria-label="Passes"');
  });
});

describe("Dashboard weather alerts", () => {
  it("badges only the cards with an active NWS alert", () => {
    const alerts = new Map([
      [
        idOf("whiteface"),
        [
          {
            id: 1,
            event: "Winter Storm Warning",
            severity: "Severe",
            headline: null,
            onset: null,
            ends: null,
          },
        ],
      ],
    ]);
    const html = renderToStaticMarkup(
      <Dashboard
        mountains={mountains}
        sort="name"
        now={FIXTURE_NOW}
        alerts={alerts}
      />,
    );
    expect(html.match(/Weather alert: /g)).toHaveLength(1);
    const whiteface = html.slice(html.indexOf(">Whiteface<"));
    expect(
      textOf(whiteface.slice(0, whiteface.indexOf("</header>"))),
    ).toContain("Weather alert: Winter Storm Warning");
  });
});
