import { expect, test } from "@playwright/test";

test("an unauthenticated visit to / redirects to /login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("a deep link keeps its destination through the redirect", async ({
  page,
}) => {
  await page.goto("/mountains/gore?tab=history");
  await expect(page).toHaveURL(
    /\/login\?next=%2Fmountains%2Fgore%3Ftab%3Dhistory$/,
  );
});

test("/no-access needs a session too", async ({ page }) => {
  await page.goto("/no-access");
  await expect(page).toHaveURL(/\/login\?next=%2Fno-access$/);
});
