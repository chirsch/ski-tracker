import { describe, expect, it } from "vitest";
import { dashboardHref, defaultView, parseMountainId, parseView } from "./view";

describe("parseView", () => {
  it("accepts known views and ignores the rest", () => {
    expect(parseView("all")).toBe("all");
    expect(parseView(["following", "all"])).toBe("following");
    expect(parseView("nope")).toBeNull();
    expect(parseView(undefined)).toBeNull();
  });
});

describe("defaultView", () => {
  it("opens on followed mountains only when there are some", () => {
    expect(defaultView(0)).toBe("all");
    expect(defaultView(2)).toBe("following");
  });
});

describe("dashboardHref", () => {
  it("leaves out default values", () => {
    expect(dashboardHref("trails", "following", "following")).toBe("/classic");
    expect(dashboardHref("trails", "all", "all")).toBe("/classic");
    expect(dashboardHref("snow", "all", "following")).toBe(
      "/classic?show=all&sort=snow",
    );
    expect(dashboardHref("name", "following", "all")).toBe(
      "/classic?show=following&sort=name",
    );
  });
});

describe("parseMountainId", () => {
  it("only takes positive integers", () => {
    expect(parseMountainId("12")).toBe(12);
    for (const bad of ["0", "-1", "1.5", "1e3", "", " 1", "abc", null]) {
      expect(parseMountainId(bad)).toBeNull();
    }
  });
});

describe("dashboardHref with a group", () => {
  it("puts the group slug in show", () => {
    expect(dashboardHref("trails", "epic", "following")).toBe(
      "/classic?show=epic",
    );
    expect(dashboardHref("name", "ski3", "all")).toBe(
      "/classic?show=ski3&sort=name",
    );
  });
});
