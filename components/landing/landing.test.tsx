import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FEATURES,
  Landing,
  MOUNTAIN_COUNT,
  TRACKED_MOUNTAINS,
} from "./landing";

describe("Landing", () => {
  it("lists each tracked mountain once", () => {
    const names = TRACKED_MOUNTAINS.flatMap((s) => s.mountains);
    expect(new Set(names).size).toBe(names.length);
    expect(MOUNTAIN_COUNT).toBe(25);
  });

  it("asks visitors to request access, and links to sign-in", () => {
    const html = renderToStaticMarkup(<Landing />);
    expect(html).toContain('href="/signup"');
    expect(html).toContain('href="/login"');
    expect(html).toContain("invite-only");
    expect(html).toContain("Request access");
  });

  it("shows every feature", () => {
    const html = renderToStaticMarkup(<Landing />);
    for (const f of FEATURES) expect(html).toContain(f.title);
  });
});
