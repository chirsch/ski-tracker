import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assembleDashboard } from "@/lib/dashboard/assemble";
import { FIXTURE_NOW, FIXTURE_ROWS } from "@/lib/dashboard/fixtures";
import { Dashboard } from "./dashboard";

const mountains = assembleDashboard(FIXTURE_ROWS, FIXTURE_NOW);

function render(sort: "trails" | "snow" | "name" = "trails") {
  const html = renderToStaticMarkup(
    <Dashboard mountains={mountains} sort={sort} now={FIXTURE_NOW} />,
  );
  // Strip tags so assertions read like the visible text.
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
  return { html, text };
}

describe("Dashboard", () => {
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
    expect(html).toContain("Stale");
    expect(render().html).not.toContain("Stale");
  });

  it("orders cards by the chosen sort and marks the active link", () => {
    const { html } = render("name");
    const order = ["Belleayre", "Gore", "Whiteface"].map((n) =>
      html.indexOf(`>${n}</a>`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toMatch(/<a aria-current="page"[^>]*href="\/\?sort=name"/);
  });

  it("shows an empty state", () => {
    const html = renderToStaticMarkup(
      <Dashboard mountains={[]} sort="trails" now={FIXTURE_NOW} />,
    );
    expect(html).toContain("No mountains are being tracked yet.");
  });
});
