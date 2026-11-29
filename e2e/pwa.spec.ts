import { expect, test } from "@playwright/test";

// Signed-out only: CI has no Supabase project, so the saved dashboard itself is
// covered by lib/pwa/sw.test.ts. These check the parts a browser decides.

test("the service worker and manifest are public", async ({ request }) => {
  const sw = await request.get("/sw.js", { maxRedirects: 0 });
  expect(sw.status()).toBe(200);
  expect(sw.headers()["content-type"]).toContain("javascript");
  expect(sw.headers()["cache-control"]).toContain("no-cache");

  const manifest = await request.get("/manifest.webmanifest", {
    maxRedirects: 0,
  });
  expect(manifest.status()).toBe(200);
  const body = await manifest.json();
  expect(body).toMatchObject({ display: "standalone", start_url: "/" });
});

// Chrome's own installability check (CDP Page.getInstallabilityErrors) reports
// nothing in headless mode, so this checks the same criteria by hand.
test("meets Chrome's install criteria", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBeTruthy();
  expect(manifest.short_name).toBeTruthy();
  expect(["standalone", "fullscreen", "minimal-ui"]).toContain(
    manifest.display,
  );
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
  expect(
    manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable"),
  ).toBe(true);
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src, { maxRedirects: 0 });
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()["content-type"]).toBe(icon.type);
  }

  // A service worker with a fetch handler controls the page.
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
});

test("iOS home-screen tags are in the page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "Ski Tracker");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
});

test("offline, an unsaved page says so instead of failing", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The worker takes control of the page it was registered from on activation.
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);

  await context.setOffline(true);
  await page.goto("/m/gore");
  await expect(
    page.getByRole("heading", { name: "You're offline" }),
  ).toBeVisible();
  await context.setOffline(false);
});

test("sign-in pages are never saved", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const names = await page.evaluate(() => caches.keys());
  for (const name of names) {
    const urls = await page.evaluate(
      async (n) => (await (await caches.open(n)).keys()).map((r) => r.url),
      name,
    );
    expect(
      urls.filter(
        (u) => !u.includes("/_next/static/") && !u.includes("/icons/"),
      ),
    ).toEqual([]);
  }
});

test("offline, a saved page opens with the time it was saved", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);

  // Stand in for a dashboard saved while signed in: any app page will do,
  // since what's under test is the worker serving it and the note it shows.
  await page.evaluate(async () => {
    const res = await fetch("/login");
    const headers = new Headers(res.headers);
    headers.set(
      "x-ski-cached-at",
      new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    );
    const cache = await caches.open("ski-pages-v1");
    await cache.put(
      new URL("/m/gore", location.href).href,
      new Response(await res.blob(), { status: 200, headers }),
    );
  });

  await context.setOffline(true);
  await page.goto("/m/gore");
  await expect(page.getByRole("status")).toContainText(
    /Offline, showing data from/,
  );
  await context.setOffline(false);
});
