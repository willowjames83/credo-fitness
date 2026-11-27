import { expect, test, type Page } from "./fixtures";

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
  await expect(page.getByRole("heading", { name: "How do you like to lift?" })).toBeVisible();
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
