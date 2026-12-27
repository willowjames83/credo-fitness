import { expect, readLocal, seed, signUp, test, type Page } from "./fixtures";

/**
 * The coach, end to end, against the dev server with `CREDO_AI_FAKE=1` (the deterministic
 * provider) and the dev database: signed-out state, a streamed answer that persists, and an AI
 * plan saved as the active program. Plan: trial (the coach and AI plans are Pro; the Free view is
 * in billing.spec.ts).
 */

async function seedAndSignUp(page: Page) {
  await seed(page, { plan: "trial" });
  await signUp(page, "coach");
}

test("signed out, the coach explains itself and links to sign-up", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/coach" });
  await expect(page.getByRole("heading", { name: "A coach that knows your numbers" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create a free account" })).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
});

test("ask a question: the answer streams in and is still there after a reload", async ({ page }) => {
  await seedAndSignUp(page);
  await page.goto("/app/coach?q=How%20should%20I%20train%20my%20squat%3F");
  await expect(page.getByRole("heading", { name: /What are we working on/ })).toBeVisible({ timeout: 30_000 });
  // ?q= prefilled the field.
  const field = page.getByLabel("Message the coach");
  await expect(field).toHaveValue("How should I train my squat?");
  await page.getByRole("button", { name: "Send" }).click();

  // While streaming, Stop replaces Send.
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  const reply = page.getByRole("article", { name: "Coach" });
  await expect(reply).toContainText("How should I train my squat?");
  await expect(reply).toContainText("Credo Score:", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible({ timeout: 30_000 });
  await expect(field).toHaveValue("");

  const stored = await readLocal(page, "coachMessages");
  expect(stored.map((m) => m.role).sort()).toEqual(["assistant", "user"]);

  await page.reload();
  await expect(page.getByText("How should I train my squat?", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("article", { name: "Coach" })).toContainText("McGill Big 3");
});

test("a pillar's coach entry asks about that score", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/progress/cardio" });
  const entry = page.getByRole("link", { name: /^Why is my cardio score \d+\?/ });
  await expect(entry).toHaveAttribute("href", /\/app\/coach\?q=Why\+is\+my\+cardio\+score\+\d+/);
});

test("build a plan with the coach and make it active", async ({ page }) => {
  await seedAndSignUp(page);
  // From Programs, "Generate with AI" opens the coach's plan builder.
  await page.goto("/app/train/programs");
  await page.getByRole("link", { name: /Generate with AI/ }).click();
  const sheet = page.getByRole("dialog", { name: "Build a plan" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await sheet.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "4", exact: true }).click();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page.getByRole("button", { name: "Save and make active" })).toBeVisible({ timeout: 60_000 });
  const preview = page.getByRole("dialog", { name: "Your plan" });
  await expect(preview).toContainText("Bird Dog");
  // The same preview as "Build my plan": the weekly volume table and its balance checks, one tap down.
  await preview.getByRole("button", { name: /^Weekly volume and balance/ }).click();
  await expect(preview.getByTestId("plan-volume").locator("li[data-muscle]").first()).toBeVisible();
  await expect(preview.getByRole("list", { name: "Balance checks" })).toBeVisible();
  await page.getByRole("button", { name: "Save and make active" }).click();
  await expect(page.getByText("Plan saved and active")).toBeVisible();

  const programs = await readLocal(page, "programs");
  const ai = programs.filter((p) => p.source === "ai");
  expect(ai).toHaveLength(1);
  expect((ai[0]!.days as unknown[]).length).toBe(4);
  const [state] = await readLocal(page, "programState");
  expect(state?.activeProgramId).toBe(ai[0]!.id);

  // A 4-day program counts four sessions a week on Today, whatever onboarding said (3).
  await page.goto("/app");
  await expect(page.getByTestId("week-strip-count")).toHaveText(/ of 4 this week$/);
});

test("without a coach on the server, nothing leads to it", async ({ page }) => {
  await page.route("**/api/features", (route) => route.fulfill({ json: { accounts: true, ai: false, billing: false } }));
  const features = page.waitForResponse("**/api/features");
  await seed(page, { plan: "trial" });
  await features;
  await expect(page.getByRole("button", { name: "Share your Credo Score" })).toBeVisible();
  await expect(page.locator('a[href^="/app/coach"]')).toHaveCount(0);
  await page.goto("/app/progress/cardio");
  await expect(page.getByTestId("category-goal")).toBeVisible();
  await expect(page.locator('a[href^="/app/coach"]')).toHaveCount(0);
  await page.goto("/app/train/programs");
  await expect(page.getByRole("button", { name: "Build my plan" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Generate with AI/ })).toHaveCount(0);
});
