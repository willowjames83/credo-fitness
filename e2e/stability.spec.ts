import { expect, readLocal, seed as seedDemo, test, type Page } from "./fixtures";

// Plan: trial (generated warm-ups are Pro).
async function seed(page: Page) {
  await seedDemo(page, { plan: "trial", next: "/app/train/stability" });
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
  await page.getByRole("button", { name: /^\d+ moves/ }).click();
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
  await seedDemo(page, { plan: "trial", next: "/app/train/stability?warmup=next" });
  await expect(page.getByTestId("warmup-card")).toBeInViewport();
});

test("a Pilates or yoga class counts as a stability session", async ({ page }) => {
  await seed(page);
  const count = async () => Number(/This week: (\d+)/.exec((await page.getByTestId("stability-week").textContent()) ?? "")?.[1]);
  const before = await count();
  await page.getByRole("button", { name: /Yoga or Pilates class/ }).click();
  const sheet = page.getByRole("dialog", { name: "Log a class" });
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toContainText("How many minutes?");
  await sheet.getByText("Pilates", { exact: true }).click();
  await sheet.getByLabel("Minutes").fill("1");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("recent-stability").locator("li").first()).toContainText("Pilates");
  await expect.poll(count).toBe(before + 1);
  const saved = (await readLocal(page, "mobilitySessions")).filter((m) => m.routineName === "Pilates");
  expect(saved).toMatchObject([{ kind: "mobility", durationS: 60 }]);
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
  // Deleting lives on the session's own page, one tap from the hub.
  const rows = page.getByTestId("recent-stability").locator("li");
  const first = await rows.first().textContent();
  const live = async () => (await readLocal(page, "mobilitySessions")).filter((m) => m.deletedAt == null).length;
  const before = await live();
  await rows.first().getByRole("link").click();
  await page.getByRole("button", { name: "Delete session" }).click();
  await expect(page).toHaveURL(/\/app\/progress\/history$/);
  await expect(page.getByText(/^Deleted /)).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  // The undo is a write: wait until it is stored before leaving the page.
  await expect.poll(live).toBe(before);
  await page.goto("/app/train/stability");
  await expect(rows.first()).toHaveText(first!);
});

test("browse the drill library", async ({ page }) => {
  await seedDemo(page, { plan: "free", next: "/app/train/stability/drills" });
  await page.getByPlaceholder("Search drills").fill("bird");
  await expect(page.getByTestId("drill-list").locator("li")).toHaveCount(1);
});
