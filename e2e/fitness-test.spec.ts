import AxeBuilder from "@axe-core/playwright";
import { expect, readLocal, test, type Page } from "./fixtures";

// The public fitness test, on a blank device (no seed, no account). Billing makes no difference.
test.use({ locale: "en-US" });

const DRAFT = "credo.onboarding.v1";

async function aboutYou(page: Page) {
  await page.getByLabel("Age", { exact: true }).fill("44");
  await page.getByRole("radio", { name: "kg", exact: true }).click();
  await page.getByLabel("Weight", { exact: true }).fill("64");
  await page.getByRole("radio", { name: "Women's standards" }).check();
}

test("results appear as numbers go in, and carry over into onboarding", async ({ page }) => {
  await page.goto("/fitness-test");
  const results = page.getByRole("region", { name: "Your results" });
  await expect(results).toContainText("Add your age, who to compare with, and one test.");

  // One test is enough.
  await page.getByLabel("Push-Ups", { exact: true }).fill("12");
  await expect(results).toContainText("Add your age and who to compare with.");
  await aboutYou(page);
  await expect(results.getByRole("heading")).toHaveText("Push-Ups: 75th percentile.");
  await expect(results).toContainText("Compared with women aged 40–49.");
  await expect(results.locator('[data-result="push_ups"]')).toContainText("Next: 90th at 17 reps · Estimated norm");

  // Two or more name the strongest and the weakest, strongest first.
  await page.getByLabel("Dead Hang", { exact: true }).fill("17");
  await expect(results.getByRole("heading")).toHaveText("Strongest: Push-Ups. Weakest: Dead Hang.");
  await expect(results.getByRole("img", { name: "Dead Hang: 25th percentile" })).toBeVisible();

  // Gym numbers use the app's inputs; a lift's standard is not an estimate.
  await page.getByRole("button", { name: "Add gym numbers" }).click();
  await page.getByLabel("Bench Press weight").fill("40");
  await page.getByLabel("Bench Press reps").fill("5");
  const bench = results.locator('[data-result="bench_press"]');
  await expect(bench).toContainText("46.7 kg 1RM");
  await expect(bench).not.toContainText("Estimated norm");

  await results.getByRole("button", { name: "Build my plan from this" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByLabel("Name").fill("Maya");
  await page.getByRole("button", { name: "Continue" }).click();
  // By role: the router keeps the test page mounted, hidden, with fields of the same names.
  await expect(page.getByRole("textbox", { name: "Age" })).toHaveValue("44");
  await expect(page.getByRole("textbox", { name: "Weight" })).toHaveValue("64");
  await expect(page.getByRole("radio", { name: "kg", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Women's standards" })).toHaveAttribute("aria-checked", "true");
  const draft = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), DRAFT);
  expect(draft.lifts.bench_press).toEqual({ weight: 40, reps: 5 });
  // Only onboarding writes records.
  expect(await readLocal(page, "benchmarkResults")).toEqual([]);
});

test("a draft already under way is left alone", async ({ page }) => {
  await page.goto("/fitness-test");
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, name: "Robin", age: 60 })), DRAFT);
  await aboutYou(page);
  await page.getByLabel("Plank Hold", { exact: true }).fill("90");
  await page.getByRole("button", { name: "Build my plan from this" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  const draft = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), DRAFT);
  expect(draft).toMatchObject({ name: "Robin", age: 60 });
});

test("problems are pointed out kindly, after leaving the field", async ({ page }) => {
  await page.goto("/fitness-test");
  await page.getByLabel("Age", { exact: true }).fill("12");
  await expect(page.getByText("Enter an age between 18 and 100.")).toHaveCount(0);
  await page.getByLabel("Pull-Ups", { exact: true }).fill("0");
  await expect(page.getByText("Enter an age between 18 and 100.")).toBeVisible();
  await page.getByLabel("Plank Hold", { exact: true }).fill("60");
  await expect(page.getByText("Zero can't be scored. Leave it blank for now.")).toBeVisible();
  await aboutYou(page);
  await expect(page.getByText("Enter an age between 18 and 100.")).toHaveCount(0);

  // A loaded test waits for a bodyweight, and says so.
  await page.getByLabel("Weight", { exact: true }).fill("");
  await page.getByRole("button", { name: "Add gym numbers" }).click();
  await page.getByLabel("Farmer Carry", { exact: true }).fill("20");
  await expect(page.getByText("Add your weight to compare Farmer Carry.")).toBeVisible();
});

test.describe("sharing", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("the link holds percentiles only and opens as somebody's result", async ({ page }) => {
    await page.goto("/fitness-test");
    await aboutYou(page);
    await page.getByLabel("Push-Ups", { exact: true }).fill("12");
    await page.getByLabel("Dead Hang", { exact: true }).fill("17");
    await page.getByRole("button", { name: "Copy a link to share" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).search).toBe("");
    expect(new URL(link).hash).toBe("#r=push_ups.75-dead_hang.25");

    // A new page load, as someone else would open it.
    await page.goto("about:blank");
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Someone scored at the 75th percentile for Push-Ups." })).toBeVisible();
    await expect(page.getByRole("img", { name: "Dead Hang: 25th percentile" })).toBeVisible();
    await expect(page.getByLabel("Age", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Take the test" }).click();
    await expect(page.getByLabel("Age", { exact: true })).toBeFocused();
    await expect(page).toHaveURL(/\/fitness-test$/);
  });

  test("a tampered link is clamped, and nonsense just shows the test", async ({ page }) => {
    await page.goto("/fitness-test#r=plank.999-nope.50");
    await expect(page.getByRole("heading", { name: "Someone scored at the 99th percentile for Plank Hold." })).toBeVisible();
    await expect(page.locator("[data-result]")).toHaveCount(1);
    await page.goto("about:blank");
    await page.goto("/fitness-test#r=<img src=x>");
    await expect(page.getByLabel("Age", { exact: true })).toBeVisible();
  });
});

for (const scheme of ["light", "dark"] as const) {
  test(`accessible with results and gym numbers open · ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/fitness-test");
    await aboutYou(page);
    await page.getByLabel("Push-Ups", { exact: true }).fill("12");
    await page.getByRole("button", { name: "Add gym numbers" }).click();
    await page.getByRole("button", { name: "How to test Push-Ups" }).click();
    await expect(page.getByRole("heading", { name: "Push-Ups: 75th percentile." })).toBeVisible();
    // As in a11y.spec.ts: contrast is checked on the real token pairs by a unit test.
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .disableRules(["color-contrast"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}
