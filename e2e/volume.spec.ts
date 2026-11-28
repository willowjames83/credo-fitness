import { expect, seed, test } from "./fixtures";

// Plan: trial (the demo user's history; nothing here is gated).

test("Progress → Volume shows pounds lifted, weekly hard sets per muscle, patterns and the block", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/progress" });
  await page.getByRole("link", { name: /^Volume/ }).click();
  await expect(page).toHaveURL(/\/app\/progress\/volume$/);
  await expect(page.getByRole("heading", { name: "Volume", level: 1 })).toBeVisible();
  const muscles = page.getByRole("list", { name: "Hard sets per muscle" });
  await expect(muscles.locator("li[data-muscle]")).toHaveCount(12);
  await expect(muscles.locator('li[data-muscle="back"]')).toContainText(/\d/);
  await expect(page.getByRole("list", { name: "Sets per movement pattern" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Current block" })).toBeVisible();
  // Pounds lifted lead: this week by day, the last month by workout, 3 months by week, or the year by month.
  const lifted = page.getByTestId("volume-lifted");
  await expect(lifted).toContainText(/\d[\d,]* (lb|kg)/);
  await expect(lifted).toContainText("this week");
  // Each range is compared like for like with the span just before.
  const change = page.getByTestId("volume-lifted-change");
  await expect(change).toContainText(/(\d+% vs this time last week · \d[\d,]* (lb|kg))|(Nothing lifted in this time last week)/);
  await expect(page.getByRole("img", { name: /^(lb|kg) lifted per day over this week/ })).toBeVisible();
  await page.getByRole("radio", { name: "Month", exact: true }).click();
  await expect(lifted).toContainText("in the last 30 days");
  await expect(change).toContainText(/vs the 30 days before|Nothing lifted in the 30 days before/);
  await expect(page.getByRole("img", { name: /^(lb|kg) lifted per workout over the last 30 days/ })).toBeVisible();
  await page.getByRole("radio", { name: "3 mo", exact: true }).click();
  await expect(lifted).toContainText("in the last 3 months");
  await expect(page.getByRole("img", { name: /^(lb|kg) lifted per week over the last 3 months/ })).toBeVisible();
  await page.getByRole("radio", { name: "Year" }).click();
  await expect(lifted).toContainText("in the last 12 months");
  await expect(page.getByRole("img", { name: /^(lb|kg) lifted per month over the last 12 months/ })).toBeVisible();
  // The hard-set definition sits behind the info button.
  await page.getByRole("button", { name: "What counts as a hard set" }).click();
  await expect(page.getByRole("dialog", { name: "Hard sets" })).toContainText(/is a working set taken within about 4 reps of failure/);
  await page.keyboard.press("Escape");

  // Tap a muscle: what fed it this week and its 12-week trend.
  await muscles.locator('li[data-muscle="back"] button').click();
  const sheet = page.getByRole("dialog", { name: /^Back ·/ });
  await expect(sheet.getByRole("list", { name: "What fed it" })).toContainText(/main muscle|helper/);
  await expect(sheet.getByRole("img", { name: /^Back hard sets per week/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Week picker: the previous week has its own numbers.
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByTestId("volume-week-label")).toHaveText(/Week of/);
});

test("the strength pillar links to Volume", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/progress/strength" });
  await page.getByRole("link", { name: /Training volume/ }).click();
  await expect(page).toHaveURL(/\/app\/progress\/volume$/);
});

test("the custom editor's volume audit updates live", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/train/programs/demo-plan?edit=1" });
  const audit = page.getByTestId("plan-volume");
  await expect(audit).toBeVisible();
  const total = audit.getByText(/hard sets a week/);
  const before = await total.textContent();
  // Add two sets to the first day's fifth exercise (a loaded lift that counts as hard sets).
  await page.getByRole("button", { name: /\d+ × \d/ }).nth(4).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Increase sets" }).click();
  await sheet.getByRole("button", { name: "Increase sets" }).click();
  await page.keyboard.press("Escape");
  await expect(total).not.toHaveText(before!);
  await expect(page.getByRole("list", { name: "Balance checks" })).toBeVisible();
});

test("program detail shows roles, effort, the block and the volume audit", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/train/programs/demo-plan" });
  await expect(page.getByText("1–2 in reserve").first()).toBeVisible();
  await expect(page.getByText(/^Main lift/).first()).toBeVisible();
  await expect(page.getByText(/6 wk \+ deload/)).toBeVisible();
  await page.getByRole("button", { name: /^Weekly volume and balance/ }).click();
  await expect(page.getByTestId("plan-volume").locator("li[data-muscle]").first()).toBeVisible();
  // Tap a muscle to see which exercises give it its sets.
  await page.getByTestId("plan-volume").locator('li[data-muscle="back"] button').click();
  await expect(page.getByRole("dialog", { name: /^Back ·/ })).toContainText(/main muscle|helper/);
});
