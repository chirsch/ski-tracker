import { describe, expect, it, vi } from "vitest";
import { decideGate, isPublicPath, safeNextPath } from "./routes";

describe("safeNextPath", () => {
  it.each([
    [null, "/"],
    ["", "/"],
    ["/mountains/gore?tab=history", "/mountains/gore?tab=history"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/\t/evil.example", "/"],
    ["/login", "/"],
    ["/login?next=/x", "/"],
    ["/auth/callback", "/"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("isPublicPath", () => {
  it("allows login and auth routes only", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/no-access")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
  });
});

describe("decideGate", () => {
  const run = (
    pathname: string,
    signedIn: boolean,
    allowed = false,
    search = "",
  ) => {
    const hasAccess = vi.fn(async () => allowed);
    return decideGate({ pathname, search, signedIn, hasAccess }).then((d) => ({
      d,
      hasAccess,
    }));
  };

  it("sends signed-out visitors to /login and remembers where they were going", async () => {
    expect((await run("/", false)).d).toEqual({
      action: "redirect",
      to: "/login",
    });
    expect((await run("/mountains/gore", false, false, "?tab=x")).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Fmountains%2Fgore%3Ftab%3Dx",
    });
    expect((await run("/no-access", false)).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Fno-access",
    });
  });

  it("lets signed-out visitors reach login and the callback without a DB call", async () => {
    for (const p of ["/login", "/auth/callback"]) {
      const { d, hasAccess } = await run(p, false);
      expect(d).toEqual({ action: "continue" });
      expect(hasAccess).not.toHaveBeenCalled();
    }
  });

  it("sends signed-in users without access to /no-access", async () => {
    expect((await run("/", true, false)).d).toEqual({
      action: "redirect",
      to: "/no-access",
    });
    expect((await run("/no-access", true, false)).d).toEqual({
      action: "continue",
    });
    expect((await run("/login", true, false)).d).toEqual({
      action: "redirect",
      to: "/no-access",
    });
  });

  it("lets members through and moves them off /login and /no-access", async () => {
    expect((await run("/", true, true)).d).toEqual({ action: "continue" });
    expect((await run("/login", true, true)).d).toEqual({
      action: "redirect",
      to: "/",
    });
    expect((await run("/no-access", true, true)).d).toEqual({
      action: "redirect",
      to: "/",
    });
  });

  it("never gates /auth routes for signed-in users", async () => {
    const { d, hasAccess } = await run("/auth/callback", true, false);
    expect(d).toEqual({ action: "continue" });
    expect(hasAccess).not.toHaveBeenCalled();
  });
});
