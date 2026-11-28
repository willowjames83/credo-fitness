import { expect, seed, test } from "./fixtures";

/**
 * Where things live after the simplification pass: each check proves a feature that moved one
 * level down is still reachable in at most two taps from its screen, and still works.
 * Plan: trial (every feature open).
 */

test("Train: muscle recovery on the hub; this week's volume table one tap down", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/train" });
  const recovery = page.getByRole("region", { name: "Muscle recovery" });
  await expect(recovery).toBeVisible();
  await expect(recovery.getByLabel(/^Legs: /)).toBeVisible();
  await page.getByRole("button", { name: /^Volume this week/ }).click();
  const sheet = page.getByRole("dialog", { name: "Volume this week" });
  await expect(sheet.locator("[data-muscle]").first()).toBeVisible();
});

test("Cardio: heart-rate zones follow a max heart rate change; VO₂ max estimate is saved", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/train/cardio" });
  const before = Number((await page.getByTestId("zones-row").locator(".font-mono").innerText()).trim());
  await page.goto("/app/you/targets");
  await page.getByRole("button", { name: "Increase max heart rate" }).click();
  await page.getByRole("button", { name: "Increase max heart rate" }).click();
  await expect(page.getByText(/^Measured\./)).toBeVisible();
  await page.goto("/app/train/cardio");
  const after = String(before + 2);
  await expect(page.getByTestId("zones-row")).toContainText(after);
  await page.getByTestId("zones-row").click();
  await expect(page.getByTestId("zones-card")).toContainText(after);
  await page.keyboard.press("Escape");

  await page.getByTestId("vo2-row").click();
  const vo2 = page.getByRole("dialog", { name: "VO₂ max" });
  await vo2.getByRole("button", { name: "Estimate" }).click();
  const est = page.getByRole("dialog", { name: "Estimate VO₂ max" });
  await est.getByRole("radio", { name: "Resting heart rate" }).click();
  await est.getByLabel("Resting heart rate").fill("50");
  await expect(est.getByTestId("vo2-estimate")).toHaveText(/^\d+\.\d$/);
  await est.getByRole("button", { name: "Save estimate" }).click();
  await expect(page.getByText("VO₂ max estimate saved")).toBeVisible();
});

test("Stability: a routine's description opens from its row; a mobility session can be deleted", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/train/stability" });
  await page.getByRole("button", { name: /^Morning mobility/ }).click();
  const routine = page.getByRole("dialog", { name: /Morning mobility/ });
  await expect(routine.getByTestId("routine-drills").locator("li").first()).toBeVisible();
  await expect(routine.locator("p").first()).not.toBeEmpty();
  await page.keyboard.press("Escape");

  await page.goto("/app/progress/history");
  await page.getByRole("group", { name: "Filter sessions" }).getByRole("button", { name: "Mobility" }).click();
  const first = page.getByRole("link").filter({ hasText: /min/ }).first();
  const title = (await first.innerText()).trim().split("\n")[0]!.trim();
  await first.click();
  await page.getByRole("button", { name: "Delete session" }).click();
  await expect(page.getByText(`Deleted ${title}`)).toBeVisible();
});

test("Nutrition: the score's breakdown lives on its pillar page", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/protein" });
  await page.getByRole("link", { name: /^Nutrition score/ }).click();
  await page.waitForURL(/\/app\/progress\/nutrition$/);
  await expect(page.getByRole("region", { name: "Nutrition score" })).toBeVisible();
  await expect(page.getByText("Protein, last 7 days")).toBeVisible();
});

test("History: all-time stats and the records list, with rep records labelled", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/progress/history" });
  const allTime = page.getByRole("region", { name: "All time" });
  for (const label of ["Workouts", "Volume", "Cardio", "Records"]) await expect(allTime).toContainText(label);
  await page.getByRole("radio", { name: "Records" }).click();
  const records = page.getByRole("list", { name: "Records, newest first" });
  await expect(records.getByRole("listitem").first()).toBeVisible();
  await expect(records).toContainText(/est\. 1RM|rep record/);
  // Accessory records never claim an estimated 1RM.
  for (const row of await records.getByRole("listitem").filter({ hasText: /\d+ reps/ }).all()) {
    await expect(row).toContainText("rep record");
  }
});
