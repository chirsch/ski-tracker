import { describe, expect, it } from "vitest";
import { num, range, ratio, titleCase, upper, waitMinutes } from "./numbers.ts";

describe("report number readers", () => {
  it("reads ranges and their upper end", () => {
    expect(range('12 - 36 "')).toEqual([12, 36]);
    expect(range('7"')).toEqual([7, 7]);
    expect(range("CLOSED")).toEqual([null, null]);
    expect(upper('4 " - 6 "')).toBe(6);
    expect(upper("0-1")).toBe(1);
  });

  it("reads open / total pairs", () => {
    expect(ratio("8 / 82")).toEqual([8, 82]);
    expect(ratio("22 Trails")).toEqual([22, null]);
    expect(ratio(null)).toEqual([null, null]);
  });

  it("reads numbers and labels", () => {
    expect([num("2"), num(3), num(""), num("x"), num(null)]).toEqual([
      2,
      3,
      null,
      null,
      null,
    ]);
    expect(titleCase("SURFACE_LIFT")).toBe("Surface Lift");
  });
});

describe("waitMinutes", () => {
  it("reads numbers and labelled strings", () => {
    expect(waitMinutes(0)).toBe(0);
    expect(waitMinutes(7)).toBe(7);
    expect(waitMinutes(4.6)).toBe(5);
    expect(waitMinutes("12")).toBe(12);
    expect(waitMinutes("5 min")).toBe(5);
  });

  it("is null for missing or implausible values", () => {
    expect(waitMinutes(null)).toBeNull();
    expect(waitMinutes(undefined)).toBeNull();
    expect(waitMinutes("")).toBeNull();
    expect(waitMinutes("n/a")).toBeNull();
    expect(waitMinutes(-1)).toBeNull();
    expect(waitMinutes(999)).toBeNull();
  });
});
