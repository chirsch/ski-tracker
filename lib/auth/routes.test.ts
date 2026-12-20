import { describe, expect, it, vi } from "vitest";
import { decideGate, isAdminPath, isPublicPath, safeNextPath } from "./routes";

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
    ["/signup", "/"],
    ["/forgot-password?x=1", "/"],
    ["/reset-password", "/reset-password"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("isPublicPath", () => {
  it("allows login and auth routes only", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/signup")).toBe(true);
    expect(isPublicPath("/forgot-password")).toBe(true);
    expect(isPublicPath("/reset-password")).toBe(false);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/no-access")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
    expect(isPublicPath("/unsubscribe")).toBe(true);
    expect(isPublicPath("/unsubscribe/digest")).toBe(true);
    expect(isPublicPath("/unsubscribe/other")).toBe(false);
    expect(isPublicPath("/alerts")).toBe(false);
    expect(isPublicPath("/welcome")).toBe(true);
  });
});

describe("decideGate", () => {
  const run = (
    pathname: string,
    signedIn: boolean,
    allowed = false,
    search = "",
    admin = false,
  ) => {
    const hasAccess = vi.fn(async () => allowed);
    const isAdmin = vi.fn(async () => admin);
    return decideGate({ pathname, search, signedIn, hasAccess, isAdmin }).then(
      (d) => ({ d, hasAccess, isAdmin }),
    );
  };

  it("sends signed-out visitors to /login and remembers where they were going", async () => {
    expect((await run("/mountains/gore", false, false, "?tab=x")).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Fmountains%2Fgore%3Ftab%3Dx",
    });
    expect((await run("/no-access", false)).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Fno-access",
    });
  });

  it("shows signed-out visitors to / the landing page", async () => {
    expect((await run("/", false)).d).toEqual({
      action: "redirect",
      to: "/welcome",
    });
  });

  it("opens the landing page to everyone without a DB call", async () => {
    for (const [signedIn, access] of [
      [false, false],
      [true, false],
      [true, true],
    ] as const) {
      const { d, hasAccess } = await run("/welcome", signedIn, access);
      expect(d).toEqual({ action: "continue" });
      expect(hasAccess).not.toHaveBeenCalled();
    }
  });

  it("lets signed-out visitors reach login and the callback without a DB call", async () => {
    for (const p of [
      "/login",
      "/signup",
      "/forgot-password",
      "/auth/callback",
    ]) {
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

  it("lets any signed-in user set a new password, and asks signed-out ones to sign in", async () => {
    const { d, hasAccess } = await run("/reset-password", true, false);
    expect(d).toEqual({ action: "continue" });
    expect(hasAccess).not.toHaveBeenCalled();
    expect((await run("/reset-password", false)).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Freset-password",
    });
  });

  it("opens the unsubscribe page to everyone without a DB call", async () => {
    for (const [signedIn, access] of [
      [false, false],
      [true, false],
      [true, true],
    ] as const) {
      const { d, hasAccess } = await run("/unsubscribe", signedIn, access);
      expect(d).toEqual({ action: "continue" });
      expect(hasAccess).not.toHaveBeenCalled();
    }
  });

  it("only lets admins into /admin", async () => {
    expect((await run("/admin", false)).d).toEqual({
      action: "redirect",
      to: "/login?next=%2Fadmin",
    });
    expect((await run("/admin", true, false)).d).toEqual({
      action: "redirect",
      to: "/no-access",
    });
    expect((await run("/admin", true, true, "", false)).d).toEqual({
      action: "redirect",
      to: "/",
    });
    expect((await run("/admin/members", true, true, "", false)).d).toEqual({
      action: "redirect",
      to: "/",
    });
    expect((await run("/admin", true, true, "", true)).d).toEqual({
      action: "continue",
    });
  });

  it("doesn't check the admin role outside /admin", async () => {
    const { isAdmin } = await run("/mountains/gore", true, true);
    expect(isAdmin).not.toHaveBeenCalled();
    expect(isAdminPath("/administrator")).toBe(false);
  });
});
