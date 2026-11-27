import { expect, seed, test } from "./fixtures";

// Plan: trial (every Pro surface open). Free is covered in billing.spec.ts.
test.beforeEach(async ({ page }) => {
  await seed(page, { plan: "trial" });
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

test("Today and Train show the same session and time", async ({ page }) => {
  const card = page.getByRole("region", { name: "Today's session" });
  test.skip(!(await card.isVisible()), "the demo week is already done today");
  const meta = (await card.getByText(/~\d+ min/).textContent())!;
  const minutes = meta.match(/~(\d+) min/)![1];
  const first = (await card.locator("li span").first().textContent())!.trim();

  await page.getByRole("link", { name: "Train", exact: true }).click();
  await expect(page.locator("#next-session-title")).toBeVisible();
  await expect(page.getByText(`~${minutes} min`)).toBeVisible();
  await expect(page.locator("ol li").filter({ hasText: first }).first()).toBeVisible();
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

test("the score has a share card", async ({ page }) => {
  await page.getByRole("button", { name: "Share your Credo Score" }).click();
  const sheet = page.getByRole("dialog", { name: "Share your score" });
  await expect(sheet.getByRole("img", { name: "Card preview" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Download" })).toBeVisible();
});
