import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assembleCompare, planCompare } from "@/lib/compare/assemble";
import {
  COMPARE_NOW,
  COMPARE_ROWS,
  COMPARE_TODAY,
} from "@/lib/compare/fixtures";
import { parseRange } from "@/lib/compare/range";
import { CompareView } from "./compare-view";

const mountains = assembleCompare(COMPARE_ROWS, COMPARE_NOW);

function render(
  params: Record<string, string> = {},
  followed: string[] | null = null,
) {
  const range = parseRange(params, COMPARE_TODAY);
  const followedIds = followed
    ? new Set(followed.map((s) => mountains.find((m) => m.slug === s)!.id))
    : null;
  const { shown, planner, view } = planCompare(
    mountains,
    range.dates,
    followedIds,
    null,
  );
  const html = renderToStaticMarkup(
    <CompareView
      mountains={shown}
      planner={planner}
      range={range}
      today={COMPARE_TODAY}
      view={view}
    />,
  );
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
  return { html, text };
}

const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("CompareView", () => {
  it("shows the weekend with the best pick per day", () => {
    const { text, html } = render();
    expect(text).toContain("Best pick");
    expect(text).toContain("Sat, Dec 5 Whiteface");
    expect(text).toContain("Sun, Dec 6 Whiteface");
    expect(html).toContain('aria-current="page"');
    // Table and phone list each mark both days.
    expect(count(html, "ring-emerald-500")).toBe(4);
  });

  it("lists every mountain in the table, best over the range first", () => {
    const { html } = render();
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    const order = [...table.matchAll(/href="\/m\/([a-z-]+)"/g)].map(
      (m) => m[1],
    );
    expect(order).toEqual([
      "whiteface",
      "belleayre",
      "gore",
      "mount-snow",
      "stowe",
      "hunter",
      "okemo",
    ]);
  });

  it("says where there's no forecast or report", () => {
    const { text } = render();
    expect(text).toContain("No forecast");
    expect(text).toContain("No report yet");
    expect(text).toContain("0 / 116 trails");
  });

  it("covers a three-day range and a custom range", () => {
    expect(render({ range: "next3" }).text).toContain("Today, Nov 30");
    const custom = render({
      range: "custom",
      from: "2026-12-02",
      to: "2026-12-02",
    });
    expect(custom.text).toContain("Wed, Dec 2");
    expect(custom.text).not.toContain("Sat, Dec 5");
    expect(custom.html).toContain('value="2026-12-02"');
    expect(custom.html).toContain('max="2026-12-06"');
  });

  it("says when no open mountain has a forecast that day", () => {
    const { text } = render({ range: "custom", from: "2026-12-05" }, [
      "stowe",
      "hunter",
    ]);
    expect(text).toContain("No open mountain with a forecast");
  });

  it("offers Following / All only to followers, keeping the range", () => {
    expect(render().text).not.toContain("All mountains");
    const { html } = render({ range: "next3" }, ["gore"]);
    expect(html).toContain('href="/compare?range=next3&amp;show=all"');
  });
});
