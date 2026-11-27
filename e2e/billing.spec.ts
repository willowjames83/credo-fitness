import { expect, test, type Page } from "@playwright/test";

/**
 * Plans and payments, end to end, against the dev server with the fake billing provider
 * (`CREDO_BILLING_FAKE=1` in `.env.local`, accounts on):
 *
 * - a new user is in the Pro trial and sees every feature;
 * - with the trial over (the seeded demo user onboarded weeks ago) they are on Free: previews
 *   instead of Pro surfaces, and they can still log a workout and protein;
 * - they sign up from the plan page, come back to it with their interval, pay through the fake
 *   Checkout, and the gates open;
 * - with billing switched off there is no upgrade UI anywhere.
 *
 * Serial: the last test flips the server's billing mode for a moment.
 */
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;

async function control(page: Page, body: Record<string, unknown>) {
  const origin = new URL(page.url() === "about:blank" ? "http://localhost" : page.url()).origin;
  const res = await page.request.post("/api/billing/fake/control", { data: body, headers: { Origin: origin } });
  expect(res.ok(), await res.text()).toBe(true);
  return res.json();
}

/** A fresh, onboarded guest (no seeded history) whose onboarding was `daysAgo` days ago. */
async function onboardedGuest(page: Page, daysAgo: number) {
  await page.goto("/app/you/units");
  await page.waitForLoadState("networkidle");
  const at = Date.now() - daysAgo * DAY;
  await page.evaluate(async (onboardedAt) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("credo");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["profile"], "readwrite");
      tx.objectStore("profile").put({
        id: "me",
        createdAt: onboardedAt,
        updatedAt: onboardedAt,
        deletedAt: null,
        name: "Trial Tester",
        birthYear: 1985,
        sex: "male",
        heightCm: 180,
        massKg: 80,
        experience: "intermediate",
        goal: "longevity",
        units: { mass: "kg", distance: "km" },
        onboardedAt,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    localStorage.removeItem("credo-billing-status");
  }, at);
}

async function seedFree(page: Page) {
  await page.goto("/app/dev/seed");
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
}

test("a new user is in the Pro trial and sees every feature", async ({ page }) => {
  await onboardedGuest(page, 0);
  await page.goto("/app/you");
  await expect(page.getByRole("link", { name: /Plan and billing/ })).toContainText("Pro trial · 14 days left");

  await page.goto("/app");
  await expect(page.getByRole("link", { name: /^Credo Score/ })).toBeVisible();
  await expect(page.locator("[data-upgrade], [data-locked]")).toHaveCount(0);

  await page.goto("/app/train/programs");
  await expect(page.getByRole("button", { name: "Build my plan" })).toBeVisible();

  await page.goto("/app/you/plan");
  await expect(page.getByTestId("current-plan")).toContainText("Pro trial");
  await expect(page.getByTestId("plan-line")).toContainText("14 days left");
});

test("after the trial: Free with previews, and logging still works", async ({ page }) => {
  await seedFree(page);
  await expect(page.getByRole("link", { name: /^Strength Score/ })).toBeVisible();
  await expect(page.locator('[data-upgrade="credo_score"]')).toBeVisible();
  // The other pillars keep their logged numbers, with the score marked Pro.
  await expect(page.getByRole("link", { name: /^Cardio: score with Pro/ })).toBeVisible();

  // Locked surfaces show previews with one action, not walls.
  await page.goto("/app/progress/cardio");
  await expect(page.locator('[data-locked="pillar_scores"]').first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", /\/app\/you\/plan/);
  await page.goto("/app/train/stability");
  await expect(page.locator('[data-locked="generated_warmups"]')).toBeVisible();
  await page.goto("/app/progress/credo-ten");
  await expect(page.getByText("Percentile with Pro").first()).toBeVisible();

  // A full workout, start to finish.
  await page.goto("/app/train");
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(page).toHaveURL(/\/app\/train\/session$/);
  await page.getByRole("button", { name: /^Complete (set 1 of \d+|warm-up)$/ }).click();
  await page.getByRole("button", { name: "Finish", exact: true }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();

  // Protein.
  await page.goto("/app/protein");
  const before = Number(await page.getByTestId("protein-eaten").textContent());
  await page.getByRole("button", { name: "Add 30 grams" }).click();
  await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 30));

  // The Strength Score is still on Today.
  await page.goto("/app");
  await expect(page.getByRole("link", { name: /^Strength Score \d+/ })).toBeVisible();
});

test("sign up from the plan page, pay through Checkout, and the gates open", async ({ page }) => {
  await seedFree(page);
  await page.goto("/app/you/plan?interval=month");
  await expect(page.getByRole("radio", { name: "Monthly" })).toBeChecked();
  await page.getByRole("button", { name: "Create an account to continue" }).click();
  await expect(page).toHaveURL(/\/signup\?next=/);

  const email = `billing-${Date.now()}@e2e.test`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/you\/plan\?interval=month/, { timeout: 30_000 });
  await expect(page.getByRole("radio", { name: "Monthly" })).toBeChecked();
  // The account's trial started at the device's onboarding weeks ago: still Free.
  await expect(page.getByTestId("current-plan")).toContainText("Free");

  await page.getByRole("button", { name: "Get Pro monthly" }).click();
  await page.waitForURL(/\/api\/billing\/fake\/checkout/);
  await expect(page.getByText("Credo Pro · Monthly")).toBeVisible();
  await page.getByRole("button", { name: "Pay $19.99" }).click();

  await page.waitForURL(/\/app\/you\/plan/);
  await expect(page.getByTestId("checkout-return")).toContainText("Pro is on", { timeout: 20_000 });
  await expect(page.getByTestId("plan-line")).toContainText(/Monthly · renews/);
  await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();

  await page.goto("/app");
  await expect(page.getByRole("link", { name: /^Credo Score/ })).toBeVisible();
  await expect(page.locator("[data-upgrade], [data-locked]")).toHaveCount(0);

  // Cancel in the portal: still Pro, with the end date.
  await page.goto("/app/you/plan");
  await page.getByRole("button", { name: "Manage billing" }).click();
  await page.waitForURL(/\/api\/billing\/fake\/portal/);
  await page.getByRole("button", { name: "Cancel subscription" }).click();
  await page.getByRole("button", { name: "Return to Credo" }).click();
  await page.waitForURL(/\/app\/you\/plan/);
  await page.getByRole("button", { name: "Restore purchases" }).click();
  await expect(page.getByTestId("plan-line")).toContainText("cancels on");
});

test("with billing not configured there is no upgrade UI at all", async ({ page }) => {
  await seedFree(page);
  await control(page, { action: "mode", mode: "off" });
  try {
    await page.evaluate(() => localStorage.removeItem("credo-billing-status"));
    await page.reload();
    await expect(page.getByRole("link", { name: /^Credo Score/ })).toBeVisible();
    for (const path of ["/app", "/app/progress", "/app/progress/cardio", "/app/progress/credo-ten", "/app/train/programs", "/app/train/stability", "/app/train/cardio"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[data-upgrade], [data-locked]"), path).toHaveCount(0);
      await expect(page.getByText(/^Pro$/), path).toHaveCount(0);
    }
    await page.goto("/app/you/plan");
    await expect(page.getByTestId("plan-unconfigured")).toContainText("every Pro feature is enabled");
    await expect(page.getByTestId("plan-purchase")).toHaveCount(0);
  } finally {
    await control(page, { action: "mode", mode: null });
  }
});
