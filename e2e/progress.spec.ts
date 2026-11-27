import { expect, seed, test } from "./fixtures";

// Plan: trial (percentiles are Pro; Free is covered in billing.spec.ts).
test.beforeEach(async ({ page }) => {
  await seed(page, { plan: "trial" });
});

test("log a dead hang and a bench press and see percentiles", async ({ page }) => {
  await page.goto("/app/progress/credo-ten?log=dead_hang");
  await expect(page.getByRole("heading", { name: "Log dead hang" })).toBeVisible();
  await page.getByLabel("Time", { exact: true }).fill("95");
  await page.getByRole("button", { name: "Save result" }).click();
  const hang = page.locator('[data-benchmark="dead_hang"]');
  await expect(hang).toContainText("95 s");
  await expect(hang).toContainText(/\d+(st|nd|rd|th)/);

  await page
    .locator('[data-benchmark="bench_press"]')
    .getByRole("button", { name: "Log Bench Press" })
    .click();
  await page.getByLabel("Weight", { exact: true }).fill("185");
  await page.getByLabel("Reps", { exact: true }).fill("5");
  await expect(page.getByText(/215\.8 lb/)).toBeVisible();
  await page.getByRole("button", { name: "Save result" }).click();
  const bench = page.locator('[data-benchmark="bench_press"]');
  await expect(bench).toContainText("215.8 lb");
  await expect(bench).toContainText(/\d+(st|nd|rd|th)/);
});

test("open a past workout, edit a set, delete it and undo", async ({ page }) => {
  await page.goto("/app/progress/history");
  const first = page.getByRole("link", { name: /Full Body/ }).first();
  const title = (await first.locator("span.truncate").first().textContent())!;
  await first.click();
  await page.waitForURL(/\/history\/.+/);
  const url = page.url();

  // The first loaded set of the session (the demo's exercises vary with the plan).
  const set = page.getByRole("button", { name: /^Edit set 1 of .* × \d+$/ }).filter({ hasNotText: "Bodyweight" }).first();
  const exercise = (await set.getAttribute("aria-label"))!.match(/^Edit set 1 of (.*): /)![1]!;
  await set.click();
  await page.getByLabel("Reps").fill("12");
  await page.getByRole("button", { name: "Save set" }).click();
  await expect(
    page.getByRole("button", { name: new RegExp(`^Edit set 1 of ${exercise.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: .* × 12$`) }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Delete session" }).click();
  await page.waitForURL(/\/progress\/history$/);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.goto(url);
  await expect(page.getByRole("heading", { name: title.trim(), level: 1 })).toBeVisible();
});

test("add a body weight entry", async ({ page }) => {
  await page.goto("/app/progress/body");
  await page.getByLabel("Today's weight").fill("181.5");
  await page.getByRole("button", { name: "Log" }).click();
  await expect(page.getByTestId("latest-weight")).toHaveText("181.5");
});

test("an unknown pillar is not found", async ({ page }) => {
  await page.goto("/app/progress/fitness");
  await expect(page.getByText("There's no pillar by that name")).toBeVisible();
});
