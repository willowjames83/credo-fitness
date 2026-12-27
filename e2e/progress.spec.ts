import { expect, readLocal, seed, test } from "./fixtures";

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
  const set = page.getByRole("button", { name: /^Edit set 1 of .* × \d+$/ }).filter({ hasNotText: "BW" }).first();
  const exercise = (await set.getAttribute("aria-label"))!.match(/^Edit set 1 of (.*): /)![1]!;
  await set.click();
  await page.getByLabel("Reps").fill("12");
  await page.getByRole("button", { name: "Save set" }).click();
  await expect(
    page.getByRole("button", { name: new RegExp(`^Edit set 1 of ${exercise.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: .* × 12$`) }),
  ).toBeVisible();

  const live = async () => (await readLocal(page, "workouts")).filter((w) => w.deletedAt == null).length;
  const before = await live();
  await page.getByRole("button", { name: "Delete session" }).click();
  await page.waitForURL(/\/progress\/history$/);
  await page.getByRole("button", { name: "Undo" }).click();
  // The undo is a write: wait until it is stored before leaving the page.
  await expect.poll(live).toBe(before);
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

test("Progress leads with the key lifts; each opens its history, All lifts lists every lift", async ({ page }) => {
  await page.goto("/app/progress");
  const lifts = page.getByRole("list", { name: "Key lifts" });
  await expect(lifts.getByRole("link").first()).toBeVisible();
  // Three lifts, each with its value in the lifter's unit and what the change compares against.
  await expect(lifts.getByRole("link")).toHaveCount(3);
  await expect(lifts.getByRole("link").first()).toHaveAccessibleName(/: \d+ (lb|reps|s|m) .*since \d+ \w+( \d{4})?$/);
  // The raw this-week-vs-last-week table is gone (it misled across deload weeks).
  await expect(page.getByRole("heading", { name: "This week vs last week" })).toHaveCount(0);

  await page.getByRole("link", { name: "All lifts" }).click();
  await page.waitForURL(/\/app\/progress\/lifts$/);
  // The plan's main lifts lead; every other lift is one tap down.
  const main = page.getByRole("list", { name: "Main lifts" });
  await expect(main.getByRole("link").first()).toBeVisible();
  expect(await main.getByRole("link").count()).toBeLessThanOrEqual(8);
  await expect(page.getByRole("list", { name: "Other lifts" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Other lifts/ }).click();
  await expect(page.getByRole("list", { name: "Other lifts" }).getByRole("link").first()).toBeVisible();
  await main.getByRole("link").first().click();
  await page.waitForURL(/\/app\/train\/exercises\/.+/);
  await expect(page.getByTestId("lift-current")).toBeVisible();
});

test("the demo lifter's main lifts are going up, and each says what it compares", async ({ page }) => {
  await page.goto("/app/progress/lifts");
  const main = page.getByRole("list", { name: "Main lifts" });
  await expect(main.getByRole("link").first()).toBeVisible();
  const changes = main.getByTestId("lift-row-change");
  expect(await changes.count()).toBeGreaterThan(0);
  for (const c of await changes.allTextContents()) expect(c).toMatch(/^\+\d+ (lb|reps?)$/);
  // One lift's page: the headline is the level the chart ends on, and the change says since when.
  await page.goto("/app/train/exercises/back_squat");
  await expect(page.getByTestId("lift-change")).toHaveText(/^\+\d+ lb since \d+ \w+( \d{4})?$/);
  const current = Number.parseInt((await page.getByTestId("lift-current").textContent())!, 10);
  await expect(page.getByRole("img", { name: new RegExp(`to ${current}$`) })).toBeVisible();
  // Power and accessory work never show an est. 1RM.
  await page.goto("/app/train/exercises/kettlebell_swing");
  await expect(page.getByText("Est. 1RM", { exact: true })).toHaveCount(0);
});

test("an exercise with history leads with the lifter's numbers; its best is its best record", async ({ page }) => {
  await page.goto("/app/train/exercises/trap_bar_deadlift");
  const current = page.getByTestId("lift-current");
  await expect(current).toHaveText(/^\d+ lb$/);
  await expect(page.getByTestId("next-target")).toBeVisible();
  // History comes before the next-time card and the start button.
  const historyTop = (await current.boundingBox())!.y;
  const nextTop = (await page.getByTestId("next-target").boundingBox())!.y;
  expect(historyTop).toBeLessThan(nextTop);

  // Records are judged on what was lifted, like the best: the best equals the highest record.
  await page.getByRole("button", { name: /^Records · \d+/ }).click();
  const records = page.getByTestId("lift-records").getByTestId("record-value");
  await expect(records.first()).toBeVisible();
  const values = (await records.allTextContents()).map((t) => Number.parseInt(t, 10));
  // The best is shown apart only when it differs from the headline (the current level).
  const bestShown = (await page.getByTestId("lift-best").count()) > 0;
  const best = Number.parseInt((await page.getByTestId(bestShown ? "lift-best" : "lift-current").textContent())!, 10);
  expect(best).toBe(Math.max(...values));
});

test("history narrows to one lift and back", async ({ page }) => {
  await page.goto("/app/train/exercises/trap_bar_deadlift");
  await page.getByRole("link", { name: /^All \d+ sessions/ }).click();
  await page.waitForURL(/\/app\/progress\/history\?exercise=trap_bar_deadlift$/);
  await expect(page.getByTestId("lift-filter")).toHaveText("Trap Bar Deadlift");
  // Each row shows that lift's sets.
  await expect(page.getByRole("link", { name: /Full Body/ }).first()).toContainText(/\d+ × \d+/);
  await expect(page.getByRole("group", { name: "Filter sessions" })).toHaveCount(0);

  await page.getByRole("button", { name: /^Show every session/ }).click();
  await page.waitForURL(/\/app\/progress\/history$/);
  await expect(page.getByRole("group", { name: "Filter sessions" })).toBeVisible();

  await page.getByRole("button", { name: "By lift" }).click();
  const sheet = page.getByRole("dialog", { name: "Show one lift" });
  await sheet.getByRole("button", { name: /Trap Bar Deadlift/ }).click();
  await page.waitForURL(/exercise=trap_bar_deadlift/);
  await expect(page.getByTestId("lift-filter")).toHaveText("Trap Bar Deadlift");
});

test("the strength wheel says what the score means, for the whole and for each movement", async ({ page }) => {
  await page.goto("/app/progress/strength");
  const wheel = page.getByRole("group", { name: /^Strength score: \d+, \w+\. Eight movements$/ });
  await expect(wheel.getByRole("button")).toHaveCount(8);
  const meaning = page.getByTestId("strength-meaning");
  await expect(meaning).toContainText(/Stronger than about \d+ in 100 men your age\./);

  // A wedge is tapped where it is drawn, and says the same for its movement.
  const height = (await page.getByTestId("strength-score").boundingBox())!.height;
  const grip = wheel.getByRole("button", { name: /^Grip, \d+(st|nd|rd|th) percentile$/ });
  await grip.tap();
  await expect(grip).toHaveAttribute("aria-pressed", "true");
  await expect(meaning).toContainText("8% of this score");
  await expect(meaning).toContainText(/Better than about \d+ in 100 men your age\./);
  await expect(meaning).toContainText(/Dead\sHang · 75\ss/);
  // Nothing under the wheel moves when a movement is picked.
  expect((await page.getByTestId("strength-score").boundingBox())!.height).toBe(height);
  await grip.tap();
  await expect(meaning).toContainText("Stronger than");

  // Every result is one tap down, and so is the trend.
  await page.getByRole("button", { name: /^All results/ }).click();
  await expect(page.getByTestId("strength-subscores").getByRole("listitem")).toHaveCount(9);
  await page.getByRole("button", { name: /^Trend/ }).click();
  await expect(page.getByRole("img", { name: /^Strength score by week/ })).toBeVisible();
});
