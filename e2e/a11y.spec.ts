import AxeBuilder from "@axe-core/playwright";
import { expect, oauthConsentUrl, seed, signUp, test, type Page } from "./fixtures";

/**
 * Automated accessibility checks (axe-core, WCAG 2.1 A/AA rules) across the main routes in both
 * themes. Violations are fixed, not suppressed: the only rules left out are ones axe cannot judge
 * reliably here (colour contrast over gradients and translucent layers is checked by the
 * contrast unit test on the real token pairs instead).
 *
 * Plan: trial (every Pro screen renders its full content).
 */

const PUBLIC = ["/", "/blog", "/login", "/signup", "/privacy", "/terms"];
const APP = [
  "/app",
  "/app/train",
  "/app/train/workout?day=demo-plan%3Ad2",
  "/app/train/programs",
  "/app/train/exercises",
  "/app/train/cardio",
  "/app/train/stability",
  "/app/progress",
  "/app/progress/strength",
  "/app/progress/volume",
  "/app/progress/credo-ten",
  "/app/progress/history",
  "/app/progress/lifts",
  "/app/train/exercises/trap_bar_deadlift",
  "/app/protein",
  "/app/coach",
  "/app/you",
  "/app/you/plan",
  "/app/you/data",
];

async function audit(page: Page, path: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // Gradient/translucent backgrounds make axe's contrast check unreliable; see
    // src/app/contrast.test.ts for the computed token pairs.
    .disableRules(["color-contrast"])
    .analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `${path}\n${summary.join("\n")}`).toEqual([]);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`accessibility · ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("public pages", async ({ page }) => {
      for (const path of PUBLIC) {
        await page.goto(path);
        await expect(page.locator("main").first()).toBeVisible();
        await audit(page, path);
      }
    });

    test("app screens", async ({ page }) => {
      test.setTimeout(180_000);
      await seed(page, { plan: "trial" });
      for (const path of APP) {
        await page.goto(path);
        await expect(page.locator("[data-gate-pending]")).toHaveCount(0);
        await expect(page.locator("main").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await audit(page, path);
      }
    });

    test("onboarding, every step", async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto("/app");
      await page.waitForURL(/\/app\/onboarding/);
      await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
      // The dev server streams metadata after the first paint.
      await expect(page).toHaveTitle(/Welcome/);
      await audit(page, "onboarding: welcome");
      await page.getByRole("button", { name: "Get started" }).click();
      await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
      await audit(page, "onboarding: name (with an error)");
      await page.getByLabel("Name").fill("Axe");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Nice to meet you, Axe." })).toBeVisible();
      await audit(page, "onboarding: about you");
      await page.getByLabel("Age").fill("40");
      await page.getByLabel("Weight", { exact: true }).fill("150");
      await page.getByRole("radio", { name: "Men's standards", exact: true }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
      await audit(page, "onboarding: experience");
      await page.getByRole("radio", { name: /Intermediate/ }).click();
      await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
      await audit(page, "onboarding: goal");
      await page.getByRole("radio", { name: /Longevity/ }).click();
      await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
      await audit(page, "onboarding: track");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "What rep range do you prefer?" })).toBeVisible();
      await audit(page, "onboarding: reps");
      await page.getByRole("radio", { name: /For your goal/ }).click();
      await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
      await audit(page, "onboarding: time");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Where do you train?" })).toBeVisible();
      await page.getByRole("button", { name: "Choose exact equipment" }).click();
      await audit(page, "onboarding: equipment");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Know your numbers?" })).toBeVisible();
      await audit(page, "onboarding: known lifts");
      await page.getByRole("button", { name: "Skip" }).click();
      await expect(page.getByRole("heading", { name: "Axe, your first week" })).toBeVisible();
      await audit(page, "onboarding: first week");
      await page.getByRole("button", { name: /How you lift/ }).click();
      await expect(page.getByRole("dialog", { name: "How you lift" })).toBeVisible();
      await audit(page, "onboarding: how you lift");
    });

    test("OAuth consent screen", async ({ page }) => {
      // Signed out: the sign-in step; signed in: the decision, with Details open.
      const url = await oauthConsentUrl(page);
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Sign in to connect" })).toBeVisible();
      await audit(page, "/oauth/authorize (sign in)");
      await seed(page, { plan: "trial" });
      await signUp(page, "a11y-oauth");
      await page.goto(url);
      await expect(page.getByRole("heading", { name: /^Allow / })).toBeVisible();
      await page.getByRole("button", { name: "Details" }).click();
      await audit(page, "/oauth/authorize");
    });
  });
}
