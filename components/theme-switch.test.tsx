import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeSwitch } from "./theme-switch";

describe("ThemeSwitch", () => {
  const html = renderToStaticMarkup(<ThemeSwitch />);

  it("offers System, Light and Dark as one radio group", () => {
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Appearance"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    for (const label of ["System", "Light", "Dark"])
      expect(html).toContain(`${label}</button>`);
  });

  it("marks nothing on the server, where the saved choice is unknown", () => {
    expect(html).not.toContain('aria-checked="true"');
  });
});
