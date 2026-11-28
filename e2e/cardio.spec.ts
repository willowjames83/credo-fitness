import { expect, seed as seedDemo, test, type Page } from "./fixtures";

// Plan: trial (guided protocols are Pro).
async function seed(page: Page) {
  await seedDemo(page, { plan: "trial", next: "/app/train/cardio" });
  await expect(page.getByTestId("zone2-minutes")).toBeVisible();
}

async function zone2Minutes(page: Page): Promise<number> {
  return Number(await page.getByTestId("zone2-minutes").textContent());
}

test("log a manual Zone 2 ride and see the week's minutes rise", async ({ page }) => {
  await seed(page);
  const before = await zone2Minutes(page);
  await page.getByRole("button", { name: "Log", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Log cardio" });
  await sheet.getByRole("button", { name: "Cycle" }).click();
  await sheet.getByLabel("Minutes").fill("45");
  await sheet.getByLabel("Average heart rate").fill("120");
  // Average HR with no zones: the engine estimates them, and says so.
  await expect(sheet.getByTestId("zone-estimate")).toContainText("Estimate");
  await sheet.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByTestId("zone2-minutes")).toHaveText(String(before + 45));
  await expect(page.getByTestId("recent-cardio").locator("li").first()).toContainText(
    "Zone 2 · Cycle",
  );
});

test("run a guided Norwegian 4×4 with the clock fast-forwarded and save it", async ({ page }) => {
  await page.clock.install();
  await seed(page);
  const before = await zone2Minutes(page);
  await page.getByRole("button", { name: /^Norwegian 4×4 Zone/ }).click();
  await page.getByRole("button", { name: /^Start Norwegian 4×4/ }).click();
  await expect(page.getByTestId("cardio-player")).toBeVisible();
  await expect(page.getByTestId("segment-label")).toContainText("Warm up");

  await page.clock.fastForward("10:30");
  await expect(page.getByTestId("segment-label")).toContainText("Work · 1 of 4");
  await expect(page.getByTestId("hr-range")).toBeVisible();
  await page.clock.fastForward("04:00");
  await expect(page.getByTestId("segment-label")).toContainText("Recover · 1 of 4");
  await page.clock.fastForward("29:00");

  const sheet = page.getByRole("dialog", { name: "Save session" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Minutes")).toHaveValue("43");
  await expect(
    sheet.getByRole("img", { name: /Time in zones from the guided plan/ }),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Save session" }).click();

  await page.waitForURL("**/app/train/cardio");
  const row = page.getByTestId("recent-cardio").locator("li").first();
  await expect(row).toContainText("Norwegian 4×4");
  await expect(row).toContainText("43 min");
  await expect(row).not.toContainText("zones estimated");
  // Warm-up, four intervals and recoveries are zone 2+: 38 minutes.
  await expect(page.getByTestId("zone2-minutes")).toHaveText(String(before + 38));
});

test("reload mid-session and resume where the timer is", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: /^Zone 2 Zone 2/ }).click();
  await page.getByRole("button", { name: /^Start Zone 2/ }).click();
  await expect(page.getByTestId("cardio-player")).toBeVisible();
  // Wait on the clock itself, not a fixed delay: three seconds in.
  const atLeast3s = /^00:(0[3-9]|[1-5]\d)$/;
  await expect(page.getByTestId("big-clock")).toHaveText(atLeast3s);
  await page.reload();
  await expect(page.getByTestId("cardio-player")).toBeVisible();
  // It resumes from where it was (not from zero).
  await expect(page.getByTestId("big-clock")).toHaveText(atLeast3s);
  // Minimise: the hub shows the running session.
  await page.getByRole("link", { name: /Minimise/ }).click();
  await expect(page.getByTestId("cardio-resume")).toContainText("Session in progress");
  await page.getByTestId("cardio-resume").click();
  await page.getByRole("button", { name: "End" }).click();
  const sheet = page.getByRole("dialog", { name: "Save session" });
  await sheet.getByRole("button", { name: "Discard session" }).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await page.waitForURL("**/app/train/cardio");
  await expect(page.getByTestId("cardio-resume")).toHaveCount(0);
});

test("delete a cardio session and undo", async ({ page }) => {
  await seed(page);
  const rows = page.getByTestId("recent-cardio").locator("li");
  const first = await rows.first().textContent();
  await rows.first().getByRole("button").click();
  await page
    .getByRole("dialog", { name: "Edit session" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(rows.first()).not.toHaveText(first!);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.first()).toHaveText(first!);
});
