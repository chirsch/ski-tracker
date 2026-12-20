import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/m/gore" }));
vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/pwa/offline-data", () => ({ clearOfflineData: vi.fn() }));

const { AppNav, isActive } = await import("./app-nav");

describe("isActive", () => {
  it("treats mountain pages as part of Mountains", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/m/gore")).toBe(true);
    expect(isActive("/", "/season")).toBe(false);
  });
  it("matches a page and the pages under it", () => {
    expect(isActive("/admin", "/admin/go-score")).toBe(true);
    expect(isActive("/alerts", "/alerts")).toBe(true);
    expect(isActive("/compare", "/challenges")).toBe(false);
  });
});

describe("AppNav", () => {
  const html = renderToStaticMarkup(
    <AppNav
      email="a@example.com"
      primary={[
        { href: "/", label: "Mountains", icon: "mountains" },
        {
          href: "/season",
          label: "My season",
          short: "Season",
          icon: "season",
        },
      ]}
      secondary={[{ href: "/admin", label: "Admin", icon: "admin", badge: 3 }]}
    />,
  );

  it("draws the header links and the phone tab bar with More", () => {
    expect(html).toContain('aria-label="Main"');
    expect(html).toContain(">Season<");
    expect(html).toContain(">More<");
    expect(html).toContain(">Account<");
  });

  it("keeps the appearance switch inside the menus", () => {
    expect(html).not.toContain('aria-label="Appearance"');
  });

  it("marks Mountains as current on a mountain page", () => {
    const current = html.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current.length).toBeGreaterThan(0);
    for (const a of current) expect(a).toContain('href="/"');
  });

  it("keeps secondary pages out of view until a menu opens", () => {
    expect(html).not.toContain('href="/admin"');
  });
});
