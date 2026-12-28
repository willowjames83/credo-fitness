import { expect, onboard, readLocal, test, type Page } from "./fixtures";

// A brand-new visitor on a blank device (no seed). Plan: whatever a new visitor gets (a trial).
// Locale en-US, so weights default to pounds.
test.use({ locale: "en-US" });

// No step may throw, however fast the taps come.
const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

async function start(page: Page) {
  await page.goto("/app");
  await page.waitForURL(/\/app\/onboarding/);
  // The welcome says what Credo is: four pillars, one score (and never shows a number).
  await expect(page.getByRole("figure")).toContainText("Strength");
  await expect(page.getByRole("figure")).toContainText("Nutrition");
  await expect(page.getByRole("link", { name: "I already have an account" })).toHaveAttribute("href", "/login");
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
}

async function nameAndAbout(
  page: Page,
  opts: { name: string; age: string; weight: string; unit?: "kg" | "lb" },
) {
  await page.getByLabel("Name").fill(opts.name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: `Nice to meet you, ${opts.name}.` })).toBeVisible();
  await page.getByLabel("Age").fill(opts.age);
  if (opts.unit) await page.getByRole("radio", { name: opts.unit, exact: true }).click();
  await page.getByLabel("Weight", { exact: true }).fill(opts.weight);
  await page.getByRole("radio", { name: "Women's standards" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
}

/** Intermediate → longevity → 7–12 reps → 4 days → full gym, one tap each where it is one choice. */
async function middleSteps(page: Page) {
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await page.getByRole("radio", { name: /Longevity/ }).click();
  // What to track: the four pillars start ticked; Continue keeps them.
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(4);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What rep range do you prefer?" })).toBeVisible();
  // The goal's default is marked; the tap is the answer.
  await expect(page.getByRole("radio", { name: /7–12 reps.*For your goal/ })).toBeVisible();
  await page.getByRole("radio", { name: /7–12 reps/ }).click();
  await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
  await page.getByRole("radio", { name: "4", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where do you train?" })).toBeVisible();
  await page.getByRole("radio", { name: /Full gym/ }).click();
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
  // Gentle validation: nothing blocks until Continue, then one kind line.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Add a name, or a nickname.")).toBeVisible();
  await nameAndAbout(page, { name: "Maya", age: "38", weight: "64", unit: "kg" });
  await middleSteps(page);
  // One button: Skip until something is typed, then Continue.
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await page.getByLabel("Bench press weight").fill("50");
  await page.getByLabel("Bench press reps").fill("5");
  await expect(page.getByText(/≈ 58\.3 kg 1RM/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Maya, your first week" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Days a week: 4 days. Change" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Sessions this week" }).getByRole("listitem")).toHaveCount(4);
  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  await expect(page.getByRole("heading", { name: /Maya/ })).toBeVisible();
  // Choosing kg also picks kilometres.
  const [profile] = await readLocal(page, "profile");
  expect(profile).toMatchObject({ units: { mass: "kg", distance: "km" } });

  await page.goto("/app/progress/credo-ten");
  await expect(page.locator('[data-benchmark="bench_press"]')).toContainText("58.3 kg");
});

test("a new visitor onboards in lb (the US default) and skips known lifts", async ({ page }) => {
  await start(page);
  await page.getByLabel("Name").fill("Sam");
  // Enter moves on: from the name, then from age to weight, then to the standards.
  await page.getByLabel("Name").press("Enter");
  await expect(page.getByRole("heading", { name: "Nice to meet you, Sam." })).toBeVisible();
  await expect(page.getByRole("radio", { name: "lb", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.getByLabel("Age").fill("52");
  await page.getByLabel("Age").press("Enter");
  await expect(page.getByLabel("Weight", { exact: true })).toBeFocused();
  await page.getByLabel("Weight", { exact: true }).fill("172");
  await page.getByLabel("Weight", { exact: true }).press("Enter");
  await expect(page.getByRole("radio", { name: "Women's standards" })).toBeFocused();
  await page.getByRole("radio", { name: "Women's standards" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await middleSteps(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: "Sam, your first week" })).toBeVisible();
  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  await page.goto("/app/progress/body");
  await expect(page.getByTestId("latest-weight")).toHaveText("172");
});

test("one tap answers a choice; Back returns with it chosen and offers Continue", async ({ page }) => {
  await start(page);
  await nameAndAbout(page, { name: "Ana", age: "35", weight: "60", unit: "kg" });
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  // Nothing is chosen for them, and there is no Continue: the tap is the answer.
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  const bar = page.getByRole("progressbar", { name: "Setup progress" });
  const before = Number(await bar.getAttribute("aria-valuenow"));
  await page.getByRole("radio", { name: /Advanced/ }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeFocused();
  expect(Number(await bar.getAttribute("aria-valuenow"))).toBeGreaterThan(before);

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Advanced/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();

  // The browser's Back goes one step back too, and Forward returns.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();

  // A beginner skips known lifts; the bar's total does not change, it moves further.
  await page.goBack();
  await page.getByRole("radio", { name: /Beginner/ }).click();
  await page.getByRole("radio", { name: /Build muscle/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /For your goal/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Home with dumbbells/ }).click();
  await expect(page.getByRole("heading", { name: "Ana, your first week" })).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuenow", "100");
  await expect(page.getByRole("button", { name: "Goal: Build muscle. Change" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Where you train: Home with dumbbells. Change" })).toBeVisible();
});

test("the plan is built from the answers and each one changes in one tap", async ({ page }) => {
  await start(page);
  await nameAndAbout(page, { name: "Lee", age: "50", weight: "70", unit: "kg" });
  await page.getByRole("radio", { name: /Beginner/ }).click();
  await page.getByRole("radio", { name: /Longevity/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /For your goal/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Full gym/ }).click();
  await expect(page.getByRole("heading", { name: "Lee, your first week" })).toBeVisible();
  const sessions = page.getByRole("list", { name: "Sessions this week" }).getByRole("listitem");
  await expect(sessions).toHaveCount(3);

  // Days: a sheet over the plan, which rebuilds underneath.
  await page.getByRole("button", { name: "Days a week: 3 days. Change" }).click();
  const time = page.getByRole("dialog", { name: "Time" });
  await time.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "2", exact: true }).click();
  await time.getByRole("button", { name: "Done" }).click();
  await expect(time).toHaveCount(0);
  await expect(sessions).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Days a week: 2 days. Change" })).toBeVisible();

  // Goal: one tap chooses and closes.
  await page.getByRole("button", { name: "Goal: Longevity. Change" }).click();
  await page.getByRole("dialog", { name: "Goal" }).getByRole("radio", { name: /Increase strength/ }).click();
  await expect(page.getByRole("dialog", { name: "Goal" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Goal: Increase strength. Change" })).toBeVisible();
  // The lifting style follows the goal (strength: heavier, 4–6).
  await expect(page.getByRole("button", { name: /How you lift/ })).toContainText("strength · 4–6 reps");

  // Where: the exact equipment is reachable here too.
  await page.getByRole("button", { name: "Where you train: Full gym. Change" }).click();
  const place = page.getByRole("dialog", { name: "Where you train" });
  await place.getByRole("button", { name: "Choose exact equipment" }).click();
  await place.getByRole("button", { name: "Barbell", exact: true }).click();
  await expect(place.getByRole("button", { name: "Barbell", exact: true })).toHaveAttribute("aria-pressed", "false");
  await place.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Where you train: Your equipment. Change" })).toBeVisible();

  // The library is still one quiet tap away.
  await page.getByRole("button", { name: "Or pick a program from the library" }).click();
  await expect(page.getByRole("radiogroup", { name: "Plan" })).toBeVisible();

  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  const [prefs] = await readLocal(page, "preferences");
  expect(prefs).toMatchObject({ daysPerWeek: 2 });
  const [profile] = await readLocal(page, "profile");
  expect(profile).toMatchObject({ goal: "increase_strength" });
});

test("full body, 3 days, hypertrophy, 7–12, mostly supersets builds a plan from pairs", async ({ page }) => {
  await start(page);
  await nameAndAbout(page, { name: "Jo", age: "44", weight: "80", unit: "kg" });
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await page.getByRole("radio", { name: /Longevity/ }).click();
  // What to track: the four pillars start ticked; Continue keeps them.
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(4);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What rep range do you prefer?" })).toBeVisible();
  // The goal's default is marked; the tap is the answer.
  await expect(page.getByRole("radio", { name: /7–12 reps.*For your goal/ })).toBeVisible();
  await page.getByRole("radio", { name: /7–12 reps/ }).click();
  await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Full gym/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();

  await expect(page.getByRole("heading", { name: "Jo, your first week" })).toBeVisible();
  // How you lift is not a step: the engine defaults it, and the plan shows it as a row that opens
  // the choices in one tap.
  const row = page.getByRole("button", { name: /How you lift/ });
  await expect(row).toContainText("balanced · 7–12 reps · some supersets");
  await row.click();
  const style = page.getByRole("dialog", { name: "How you lift" });
  await style.getByRole("radio", { name: /^Full body ×3/ }).click();
  await expect(style).toContainText("Full Body A · Full Body B · Full Body C");
  await style.getByRole("radio", { name: /^Hypertrophy/ }).click();
  await style.getByRole("radio", { name: "7–12", exact: true }).click();
  await style.getByRole("radio", { name: /^Mostly/ }).click();
  await style.getByRole("button", { name: "Done" }).click();
  await expect(style).toHaveCount(0);
  await expect(row).toContainText("Full body · hypertrophy · 7–12 reps · mostly supersets");
  await expect(page.getByRole("list", { name: "Sessions this week" }).getByRole("listitem")).toHaveCount(3);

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

test("HYROX builds a week of strength days and metcons with the run you choose", async ({ page }) => {
  await start(page);
  await nameAndAbout(page, { name: "Max", age: "36", weight: "78", unit: "kg" });
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await page.getByRole("radio", { name: /^HYROX/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /4–6 reps.*For your goal/ }).click();
  await page.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Full gym \+ race kit/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: "Max, your first week" })).toBeVisible();

  // The sessions and the run take the split's place.
  const row = page.getByRole("button", { name: /How you lift/ });
  await expect(row).toContainText("1 km runs");
  await row.click();
  const style = page.getByRole("dialog", { name: "How you lift" });
  await expect(style).toContainText("Strength A · Metcon · Strength B");
  await style.getByRole("radio", { name: "500 m", exact: true }).click();
  await style.getByRole("button", { name: "Done" }).click();
  await expect(row).toContainText("500 m runs");
  const sessions = page.getByRole("list", { name: "Sessions this week" }).getByRole("listitem");
  await expect(sessions).toHaveCount(3);
  await expect(sessions.nth(1)).toContainText("Metcon");

  await page.getByRole("button", { name: "Start training" }).click();
  await landsOnToday(page);
  expect((await readLocal(page, "preferences"))[0]).toMatchObject({ raceSessions: "mixed", metconRunM: 500, emphasis: "strength" });
  expect((await readLocal(page, "profile"))[0]).toMatchObject({ goal: "hyrox" });
  type Day = { exercises: Array<{ exerciseId: string; role: string; repMin: number }> };
  const days = (await readLocal(page, "programs") as unknown as Array<{ days: Day[] }>)[0]!.days;
  expect(days[1]!.exercises.find((e) => e.exerciseId === "run")).toMatchObject({ role: "metcon", repMin: 500 });
  // Strength days end with two stations and no run.
  for (const d of [days[0]!, days[2]!]) {
    expect(d.exercises.filter((e) => e.role === "metcon")).toHaveLength(2);
    expect(d.exercises.some((e) => e.exerciseId === "run")).toBe(false);
  }
});

test("a reload resumes at the same step with every answer kept", async ({ page }) => {
  await start(page);
  await nameAndAbout(page, { name: "Robin", age: "45", weight: "80", unit: "kg" });
  await page.getByRole("radio", { name: /Advanced/ }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("radio", { name: /Advanced/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Weight", { exact: true })).toHaveValue("80");
  await expect(page.getByRole("radio", { name: "kg", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Robin");
  await page.goForward();
  await page.goForward();
  await expect(page.getByRole("radio", { name: /Advanced/ })).toHaveAttribute("aria-checked", "true");
});

test("a link past unanswered steps starts at the first gap", async ({ page }) => {
  await page.goto("/app/onboarding?step=plan");
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
  await expect(page).toHaveURL(/step=name/);
});

/** Count the step transitions the flow starts (Web Animations with a horizontal slide). */
async function countSlides(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __slides: number };
    w.__slides = 0;
    const original = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (JSON.stringify(keyframes ?? "").includes("translateX")) w.__slides++;
      return original.call(this, keyframes, options);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __slides: number }).__slides);
}

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("steps change without sliding, and onboarding still lands on Today", async ({ page }) => {
    const slides = await countSlides(page);
    await page.goto("/app");
    await onboard(page, { name: "Still" });
    await landsOnToday(page);
    expect(await slides()).toBe(0);
  });
});

test.describe("with motion allowed", () => {
  test.use({ reducedMotion: "no-preference" });

  test("steps slide in from the side they come from", async ({ page }) => {
    const slides = await countSlides(page);
    await page.goto("/app");
    await page.waitForURL(/\/app\/onboarding/);
    await page.getByRole("button", { name: "Get started" }).click();
    await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
    expect(await slides()).toBeGreaterThan(0);
  });
});
