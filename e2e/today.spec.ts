import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/app/dev/seed");
  await page.waitForURL((u) => u.pathname === "/app", { waitUntil: "commit", timeout: 60_000 });
});

test("the seeded user sees a Credo Score, pillar cards and today's session", async ({ page }) => {
  await expect(page.getByRole("link", { name: /^Credo Score \d+/ })).toBeVisible();
  for (const pillar of ["strength", "cardio", "stability", "nutrition"]) {
    await expect(page.locator(`a[href="/app/progress/${pillar}"]`).first()).toBeVisible();
  }
  const session = page.getByRole("region", {
    name: /Today's session|Done for today|Week complete/,
  });
  await expect(session).toBeVisible();
  await expect(page.getByRole("heading", { name: "This week" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Muscle recovery" })).toBeVisible();
});

test("quick-add protein updates today's number", async ({ page }) => {
  const value = page.getByTestId("protein-today");
  await expect(value).toBeVisible();
  const before = Number((await value.textContent())!.split("/")[0]!.trim());
  await page.getByRole("button", { name: "Add 30 grams of protein" }).click();
  await expect(value).toHaveText(new RegExp(`^${before + 30} /`));
  await expect(page.getByText("Added 30 g protein")).toBeVisible();
});

test("the score ring opens Progress", async ({ page }) => {
  await page.getByRole("link", { name: /^Credo Score \d+/ }).click();
  await page.waitForURL(/\/app\/progress$/);
  await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
});
