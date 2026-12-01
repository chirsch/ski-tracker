import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { assembleCompare, planCompare } from "@/lib/compare/assemble";
import {
  COMPARE_NOW,
  COMPARE_ROWS,
  COMPARE_TODAY,
} from "@/lib/compare/fixtures";
import { parseRange } from "@/lib/compare/range";
import type { MountainGroup } from "@/lib/dashboard/filter";
import { CompareView } from "./compare-view";

// The mountain filter navigates with the app router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const mountains = assembleCompare(COMPARE_ROWS, COMPARE_NOW);

function render(
  params: Record<string, string> = {},
  followed: string[] | null = null,
  show: string | null = null,
  groups: MountainGroup[] | null = null,
) {
  const range = parseRange(params, COMPARE_TODAY);
  const followedIds = followed
    ? new Set(followed.map((s) => mountains.find((m) => m.slug === s)!.id))
    : null;
  const { shown, planner, filter } = planCompare(
    mountains,
    range.dates,
    followedIds,
    show,
    groups,
  );
  const html = renderToStaticMarkup(
    <CompareView
      mountains={shown}
      planner={planner}
      range={range}
      today={COMPARE_TODAY}
      filter={filter}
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

  it("hides the filter when there is nothing to choose", () => {
    expect(render().html).not.toContain('aria-label="Show mountains"');
  });

  it("offers the dashboard's filter, keeping the range", () => {
    const epic: MountainGroup = {
      slug: "epic",
      name: "Epic Pass",
      kind: "pass",
      mountainIds: new Set(
        mountains
          .filter((m) => ["okemo", "stowe", "hunter"].includes(m.slug))
          .map((m) => m.id),
      ),
    };
    const { html } = render({ range: "next3" }, ["gore"], "epic", [epic]);
    expect(html).toContain('aria-label="Show mountains"');
    expect(html).toContain('data-icon="filter"');
    expect(html).toContain("Following (1)");
    expect(html).toContain('<optgroup label="Passes">');
    expect(html).toContain(
      '<option value="epic" selected="">Epic Pass (3)</option>',
    );
    // The no-JS form keeps the range; date links keep the filter.
    expect(html).toContain('<input type="hidden" name="range" value="next3"/>');
    expect(html).toContain('href="/compare?show=epic"');
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    expect(
      [...table.matchAll(/href="\/m\/([a-z-]+)"/g)].map((m) => m[1]).sort(),
    ).toEqual(["hunter", "okemo", "stowe"]);
  });

  it("explains an empty Following view", () => {
    const { text } = render({}, [], "following");
    expect(text).toContain("You aren't following any mountains yet.");
  });
});
