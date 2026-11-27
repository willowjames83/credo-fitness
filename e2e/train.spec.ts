import { expect, test, type Page } from "@playwright/test";

async function seed(page: Page) {
  await page.goto("/app/dev/seed");
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
}

test.describe("Train · Strength", () => {
  test("start the next session, log, swap, resume after reload, finish", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const title = page.locator("#next-session-title");
    await expect(title).toBeVisible();
    const dayBefore = (await title.textContent())?.trim();

    await page.getByRole("button", { name: "Start workout" }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await expect(page.getByText(/Exercise 1 of \d+/)).toBeVisible();

    // Swap the first exercise for a same-movement alternative.
    const firstName = (await page.locator("article h2").textContent())?.replace(": cues, history and notes", "").trim();
    await page.getByRole("button", { name: /^More for / }).click();
    await page.getByRole("button", { name: "Swap exercise" }).click();
    await page.getByRole("button", { name: /^Swap to / }).first().click();
    await expect(page.locator("article h2")).not.toHaveText(new RegExp(`^${firstName}`));
    const swappedName = (await page.locator("article").getAttribute("aria-label"))!;

    // Log a set with the stepper: one rep more than prescribed.
    const reps = page.getByRole("button", { name: /^Reps: \d+/ });
    const before = Number((await reps.textContent())?.match(/\d+/)?.[0]);
    await page.getByRole("button", { name: "Increase reps" }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^Reps: ${before + 1}`) })).toBeVisible();
    await page.getByRole("button", { name: /^Complete (set 1 of \d+|warm-up)$/ }).click();
    await expect(page.getByRole("timer")).toBeVisible();

    // Reload mid-workout: the workout, the logged set and the rest timer survive.
    await page.reload();
    await expect(page.getByRole("article", { name: swappedName })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Uncheck / }).first()).toBeVisible();
    await expect(page.getByText(/1\/\d+ sets/)).toBeVisible();

    // Finish and see the summary.
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await expect(page.getByText("Volume")).toBeVisible();
    await expect(page.getByText("Next up")).toBeVisible();

    // The program advanced to the next day.
    await page.goto("/app/train");
    await expect(title).toBeVisible();
    await expect(title).not.toHaveText(dayBefore!);
  });

  test("a new favourite wins its slot when the adaptive plan is refreshed", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/exercises");
    await page.getByRole("searchbox", { name: "Search exercises" }).fill("Lat Pulldown");
    const heart = page.getByRole("button", { name: "Favourite Lat Pulldown" });
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");

    await page.goto("/app/train/programs/demo-plan");
    await page.getByRole("button", { name: "Refresh plan" }).click();
    const row = page.getByRole("listitem").filter({ hasText: "Lat Pulldown" }).last();
    await expect(row).toBeVisible();
    await expect(row).toContainText("Because it's a favourite");
  });

  test("create a custom exercise and start a session with it", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/exercises");
    await page.getByRole("button", { name: "New custom exercise" }).click();
    const dialog = page.getByRole("dialog", { name: "New exercise" });
    await dialog.getByLabel("Name").fill("Viking Press Hold");
    await dialog.getByRole("group", { name: "Main muscles" }).getByRole("button", { name: "Shoulders" }).click();
    await dialog.getByRole("button", { name: "Create exercise" }).click();
    await expect(page.getByText("Viking Press Hold added to your library")).toBeVisible();

    await page.getByRole("searchbox", { name: "Search exercises" }).fill("Viking");
    await page.getByRole("link", { name: /Viking Press Hold/ }).click();
    await page.getByRole("button", { name: "Start a workout with it" }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await expect(page.getByRole("article", { name: "Viking Press Hold" })).toBeVisible();
  });

  test("loads follow the user's unit", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    await expect(page.getByText(/^\d+ lb$/).first()).toBeVisible();
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open("credo");
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("profile", "readwrite");
            const store = tx.objectStore("profile");
            const get = store.get("me");
            get.onsuccess = () => store.put({ ...get.result, units: { ...get.result.units, mass: "kg" }, updatedAt: Date.now() });
            tx.oncomplete = () => (db.close(), resolve());
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.reload();
    await expect(page.locator("#next-session-title")).toBeVisible();
    await expect(page.getByText(/^\d+(\.\d)? kg$/).first()).toBeVisible();
    await expect(page.getByText(/^\d+ lb$/)).toHaveCount(0);
  });
});
