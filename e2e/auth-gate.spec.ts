import { expect, test } from "@playwright/test";

test("an unauthenticated visit to / shows the landing page", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /Know where the snow is/ }),
  ).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Create an account" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByLabel("Confirm password")).toBeVisible();
});

test("sign-in works from the landing page", async ({ page }) => {
  await page.goto("/welcome");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Sign in" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("a deep link keeps its destination through the redirect", async ({
  page,
}) => {
  await page.goto("/mountains/gore?tab=history");
  await expect(page).toHaveURL(
    /\/login\?next=%2Fmountains%2Fgore%3Ftab%3Dhistory$/,
  );
});

test("/no-access and /reset-password need a session", async ({ page }) => {
  await page.goto("/no-access");
  await expect(page).toHaveURL(/\/login\?next=%2Fno-access$/);
  await page.goto("/reset-password");
  await expect(page).toHaveURL(/\/login\?next=%2Freset-password$/);
});

test("sign-up and password reset are reachable from sign-in and keep next", async ({
  page,
}) => {
  await page.goto("/login?next=%2Fmountains%2Fgore");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fmountains%2Fgore$/);
  await expect(page.getByLabel("Confirm password")).toBeVisible();

  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(
    page.getByRole("button", { name: "Send reset link" }),
  ).toBeVisible();
});

test("sign-up checks the passwords match before contacting Supabase", async ({
  page,
}) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByLabel(/^Password/).fill("longenough1");
  await page.getByLabel("Confirm password").fill("different12");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "The passwords don't match.",
  );
});

test("/admin needs a session", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin$/);
});
