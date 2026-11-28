import { expect, onboard, seed, test } from "./fixtures";

/**
 * Journeys that cross areas (PLAN §6). The others live with their area: reload mid-workout
 * (train.spec), log cardio (cardio.spec), log protein (protein.spec), log a benchmark
 * (progress.spec), export (you.spec), a second device receiving data (sync.spec).
 */

test("new visitor: onboarding → first workout → finish → the score appears", async ({ page }) => {
  // Plan: a new visitor's trial.
  await page.goto("/");
  const cta = page.locator('main a[href="/app"]').first();
  await expect(cta).toBeVisible();
  await page.goto("/app");
  await onboard(page, { name: "Avery", weight: "70" });
  await page.waitForURL((u) => u.pathname === "/app");
  await expect(page.getByRole("link", { name: /Credo Score not scored yet/ })).toBeVisible();

  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(page).toHaveURL(/\/app\/train\/session$/);
  await expect(page.locator('#logger-rail [aria-current="step"]')).toHaveAttribute("aria-label", /^A?1\. /);
  // Log the first three working sets as prescribed.
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: /^Complete (set \d+ of \d+|warm-up)$/ }).first().click();
  }
  await page.getByRole("button", { name: "Finish", exact: true }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share workout" })).toBeVisible();

  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL((u) => u.pathname === "/app");
  await expect(page.getByRole("link", { name: /^Credo Score \d+/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Done for today" })).toBeVisible();
});

test("the stability stopwatch hands its time to the benchmark sheet", async ({ page }) => {
  // Plan: free (logging a benchmark is free).
  await seed(page, { plan: "free", next: "/app/progress/credo-ten?log=dead_hang&value=72" });
  const sheet = page.getByRole("dialog", { name: "Log dead hang" });
  await expect(sheet.getByLabel("Time", { exact: true })).toHaveValue("72");
  await sheet.getByRole("button", { name: "Save result" }).click();
  await expect(page.locator('[data-benchmark="dead_hang"]')).toContainText("72 s");
});

test("a sheet's confirmation opens over it and keeps it open", async ({ page }) => {
  // Plan: free. Deleting a gym asks first, from inside the gym's sheet.
  await seed(page, { plan: "free", next: "/app/you/gyms" });
  await page.getByRole("button", { name: "Add a gym" }).click();
  const create = page.getByRole("dialog", { name: "New gym" });
  await create.getByLabel("Name").fill("Hotel gym");
  await create.getByRole("button", { name: "Add gym" }).click();
  await expect(create).toHaveCount(0);

  await page.getByRole("button", { name: /^Hotel gym/ }).click();
  const sheet = page.getByRole("dialog", { name: "Edit gym" });
  await sheet.getByRole("button", { name: "Delete gym" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete Hotel gym?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  // The sheet underneath is still there, and the confirmation works from it.
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Delete gym" }).click();
  await page.getByRole("alertdialog", { name: "Delete Hotel gym?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: /^Hotel gym/ })).toHaveCount(0);
});

test("the browser back button closes nothing it shouldn't: back from a detail page", async ({ page }) => {
  // Plan: trial.
  await seed(page, { plan: "trial", next: "/app/progress" });
  await page.getByRole("link", { name: /^Cardio/ }).first().click();
  await page.waitForURL(/\/app\/progress\/cardio$/);
  await expect(page.getByRole("link", { name: "Progress", exact: true }).last()).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await page.waitForURL(/\/app\/progress$/);
  await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
});

/*
 * Offline reload of /app needs the service worker, which only runs against a production build
 * (`npm run build && PORT=3211 npm start`). Documented manual check (e2e/README.md): open /app
 * once online, go offline in DevTools, reload: Today renders from the cache and local data.
 */
