import { expect, readLocal, test, type Page } from "./fixtures";

// A brand-new visitor on a blank device (no seed). Plan: whatever a new visitor gets (a trial).

async function start(page: Page) {
  await page.goto("/app");
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
}

async function aboutYou(
  page: Page,
  opts: { name: string; age: string; weight: string; unit?: "kg" | "lb" },
) {
  await page.getByLabel("Name").fill(opts.name);
  await page.getByLabel("Age").fill(opts.age);
  await page.getByRole("radio", { name: "Women's standards" }).click();
  if (opts.unit) await page.getByRole("radio", { name: opts.unit, exact: true }).click();
  await page.getByLabel("Weight", { exact: true }).fill(opts.weight);
  await page.getByRole("button", { name: "Continue" }).click();
}

async function middleSteps(page: Page) {
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
  await page.getByRole("radio", { name: "4", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where do you train?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Know your numbers?" })).toBeVisible();
}

async function landsOnToday(page: Page) {
  await page.waitForURL((u) => u.pathname === "/app");
  await expect(page.getByRole("link", { name: /Credo Score not scored yet/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Today's session" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start workout" })).toBeVisible();
}

test("a new visitor onboards in kg with known lifts", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("What should we call you?").first()).toBeVisible();
  await aboutYou(page, { name: "Maya", age: "38", weight: "64", unit: "kg" });
  await middleSteps(page);
  await page.getByLabel("Bench press weight").fill("50");
  await page.getByLabel("Bench press reps").fill("5");
  await expect(page.getByText(/≈ 58\.3 kg 1RM/)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Maya, your first week" })).toBeVisible();
  await expect(page.getByText("4 sessions a week")).toBeVisible();
  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  await expect(page.getByRole("heading", { name: /Maya/ })).toBeVisible();
  // Choosing kg also picks kilometres.
  const [profile] = await readLocal(page, "profile");
  expect(profile).toMatchObject({ units: { mass: "kg", distance: "km" } });

  await page.goto("/app/progress/credo-ten");
  await expect(page.locator('[data-benchmark="bench_press"]')).toContainText("58.3 kg");
});

test("a new visitor onboards in lb and skips known lifts", async ({ page }) => {
  await start(page);
  await aboutYou(page, { name: "Sam", age: "52", weight: "172", unit: "lb" });
  await middleSteps(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: "Sam, your first week" })).toBeVisible();
  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  await page.goto("/app/progress/body");
  await expect(page.getByTestId("latest-weight")).toHaveText("172");
});

test("full body, 3 days, hypertrophy, 7–12, mostly supersets builds a plan from pairs", async ({ page }) => {
  await start(page);
  await aboutYou(page, { name: "Jo", age: "44", weight: "80", unit: "kg" });
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "3", exact: true }).click();
  await page.getByRole("radio", { name: /^Full body ×3/ }).click();
  await expect(page.getByRole("radio", { name: /^Full body ×3/ })).toContainText("Full Body A · Full Body B · Full Body C");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where do you train?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip" }).click();

  await expect(page.getByRole("heading", { name: "Jo, your first week" })).toBeVisible();
  // How you lift is not a step: the engine defaults it, and it is one tap away on the plan.
  await page.getByRole("button", { name: "How you lift" }).click();
  const style = page.getByRole("dialog", { name: "How you lift" });
  await style.getByRole("radio", { name: /^Hypertrophy/ }).click();
  await style.getByRole("radio", { name: "7–12", exact: true }).click();
  await style.getByRole("radio", { name: /^Mostly/ }).click();
  await style.getByRole("button", { name: "Done" }).click();
  await expect(style).toHaveCount(0);
  await expect(page.getByText("3 sessions a week")).toBeVisible();

  await page.getByRole("button", { name: "See the full plan" }).click();
  const full = page.getByRole("dialog");
  await expect(full.getByTestId("plan-summary")).toContainText("Full body, 3 × 60 min, hypertrophy, 7–12 reps, mostly supersets");
  const days = full.getByTestId("program-day");
  await expect(days).toHaveCount(3);
  // Each day is one row; the first starts open, the others open on tap.
  await expect(days.nth(0).getByRole("button").first()).toHaveAttribute("aria-expanded", "true");
  for (let i = 0; i < 3; i++) {
    if (i > 0) await days.nth(i).getByRole("button", { expanded: false }).first().click();
    await expect(days.nth(i).locator('[data-superset="A1"]')).toBeVisible();
    await expect(days.nth(i).locator('[data-superset="A2"]')).toBeVisible();
  }
  // The volume table and balance checks sit behind one disclosure, as in Build my plan.
  await full.getByRole("button", { name: /^Weekly volume and balance/ }).click();
  const volume = full.getByTestId("plan-volume");
  await expect(volume.locator("li[data-muscle]").first()).toBeVisible();
  await expect(volume.locator('li[data-muscle="chest"]')).toContainText(/\d/);
  await expect(full.getByRole("list", { name: "Balance checks" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full).toHaveCount(0);

  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  const [prefs] = await readLocal(page, "preferences");
  expect(prefs).toMatchObject({ daysPerWeek: 3, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly", enableSupersets: true });
});

test("answers survive a reload and going back", async ({ page }) => {
  await start(page);
  await aboutYou(page, { name: "Robin", age: "45", weight: "80", unit: "kg" });
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.getByRole("radio", { name: /Advanced/ }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Advanced/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Robin");
  await expect(page.getByLabel("Weight", { exact: true })).toHaveValue("80");
  await page.goForward();
  await expect(page.getByRole("radio", { name: /Advanced/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
