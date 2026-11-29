import { describe, expect, it } from "vitest";
import { followedTrails, parseTrailName } from "./view";

describe("parseTrailName", () => {
  it("trims and collapses spaces, and refuses empty or long names", () => {
    expect(parseTrailName("  Paron's   Run ")).toBe("Paron's Run");
    expect(parseTrailName("x".repeat(200))).toHaveLength(200);
    for (const bad of ["", "   ", "x".repeat(201), null]) {
      expect(parseTrailName(bad)).toBeNull();
    }
  });
});

describe("followedTrails", () => {
  it("matches follows to today's report by trail key, keeping follow order", () => {
    const out = followedTrails(
      [
        { trail_key: "skyward", trail_name: "Skyward" },
        { trail_key: "paron's run", trail_name: "Paron’s Run" },
        { trail_key: "old trail", trail_name: "Old Trail" },
      ],
      [
        { name: "Paron's  Run", status: "open" },
        { name: "SKYWARD", status: "hold" },
      ],
    );
    expect(out).toEqual([
      { key: "skyward", name: "SKYWARD", status: "hold" },
      { key: "paron's run", name: "Paron's  Run", status: "open" },
      { key: "old trail", name: "Old Trail", status: null },
    ]);
  });
});
