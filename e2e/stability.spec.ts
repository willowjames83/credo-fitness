import { expect, test, type Page } from "@playwright/test";

async function seed(page: Page) {
  await page.goto("/app/dev/seed?next=/app/train/stability");
  await page.waitForURL("**/app/train/stability", { timeout: 90_000 });
  await expect(page.getByTestId("warmup-card")).toBeVisible();
}

/** Walks the player to the end: taps Done on rep steps, fast-forwards timed ones. */
async function playToEnd(page: Page) {
  const complete = page.getByTestId("routine-complete");
  for (let i = 0; i < 120 && !(await complete.isVisible()); i++) {
    const done = page.getByRole("button", { name: "Done", exact: true });
    if (await done.isVisible()) await done.click();
    else await page.clock.fastForward("00:30");
  }
  await expect(complete).toBeVisible();
}

test("start today's warm-up, complete it and see it in recent sessions", async ({ page }) => {
  await page.clock.install();
  await seed(page);
  await expect(page.getByTestId("warmup-drills").locator("li").first()).toBeVisible();
  await page.getByRole("button", { name: "Start warm-up" }).click();
  await expect(page.getByTestId("stability-player")).toBeVisible();
  await expect(page.getByTestId("player-phase")).toHaveText("Get ready");
  await page.clock.fastForward("00:06");
  await expect(page.getByTestId("player-phase")).not.toHaveText("Get ready");

  // Survives a reload mid-routine.
  await page.reload();
  await expect(page.getByTestId("stability-player")).toBeVisible();

  await playToEnd(page);
  await expect(page.getByTestId("routine-complete")).toContainText("Warm-up complete");
  await page.getByRole("button", { name: "Not now" }).click();
  await page.waitForURL("**/app/train/stability");
  await expect(page.getByTestId("recent-stability").locator("li").first()).toContainText(
    "Warm-up for",
  );
  await expect(page.getByTestId("warmup-card")).toContainText("Done today");
});

test("?warmup=next brings the warm-up into view", async ({ page }) => {
  await page.goto("/app/dev/seed?next=" + encodeURIComponent("/app/train/stability?warmup=next"));
  await page.waitForURL("**/app/train/stability?warmup=next", { timeout: 90_000 });
  await expect(page.getByTestId("warmup-card")).toBeInViewport();
});

test("play a routine from its detail sheet", async ({ page }) => {
  await page.clock.install();
  await seed(page);
  await page.getByRole("button", { name: /Desk reset/ }).click();
  const sheet = page.getByRole("dialog", { name: "Desk reset" });
  await expect(sheet.getByTestId("routine-drills").locator("li")).toHaveCount(6);
  await sheet.getByRole("button", { name: /^Start/ }).click();
  await expect(page.getByTestId("drill-name")).toHaveText("Doorway chest stretch");
  await playToEnd(page);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForURL("**/app/train/stability");
  await expect(page.getByTestId("recent-stability").locator("li").first()).toContainText(
    "Desk reset",
  );
});

test("delete a stability session and undo", async ({ page }) => {
  await seed(page);
  const rows = page.getByTestId("recent-stability").locator("li");
  const first = await rows.first().textContent();
  await rows
    .first()
    .getByRole("button", { name: /^Delete/ })
    .click();
  await expect(rows.first()).not.toHaveText(first!);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.first()).toHaveText(first!);
});

test("browse the drill library", async ({ page }) => {
  await page.goto("/app/dev/seed?next=/app/train/stability/drills");
  await page.waitForURL("**/stability/drills", { timeout: 90_000 });
  await page.getByPlaceholder("Search drills").fill("bird");
  await expect(page.getByTestId("drill-list").locator("li")).toHaveCount(1);
});
