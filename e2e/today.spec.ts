import { expect, onboard, seed, test } from "./fixtures";

// Plan: trial (every Pro surface open). Free is covered in billing.spec.ts.
test.beforeEach(async ({ page }) => {
  await seed(page, { plan: "trial" });
});

test("the seeded user sees a Credo Score, pillar cards and today's session", async ({ page }) => {
  await expect(page.getByRole("link", { name: /^Credo Score \d+/ })).toBeVisible();
  for (const pillar of ["strength", "cardio", "stability", "nutrition"]) {
    await expect(page.locator(`a[href="/app/progress/${pillar}"]`).first()).toBeVisible();
  }
  const session = page.getByRole("region", {
    name: /Today's session|Done for today|Week complete/,
  });
  await expect(session).toBeVisible();
  await expect(page.getByRole("heading", { name: "This week" })).toBeVisible();
  // One home per fact: the week's sessions are counted once, in the strip.
  await expect(page.getByTestId("week-strip-count")).toHaveCount(1);
  await expect(page.getByText("Strength sessions", { exact: true })).toHaveCount(0);
  // Muscle recovery lives on Train only; the coach is a header button.
  await expect(page.getByRole("heading", { name: "Muscle recovery" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ask your coach" })).toHaveAttribute("href", "/app/coach");
});

test("the first viewport holds the ring, the pillar scores and the next action", async ({ page }) => {
  const viewport = page.viewportSize()!;
  for (const target of [
    page.getByRole("link", { name: /^Credo Score \d+/ }),
    page.locator('a[href="/app/progress/nutrition"]').first(),
    page.getByRole("region", { name: /Today's session|Done for today|Week complete/ }).getByRole("heading"),
  ]) {
    const box = (await target.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(viewport.height);
  }
});

test("the last session and what goes up next time are one row each", async ({ page }) => {
  const rows = page.getByRole("navigation", { name: "Last session and next" });
  // The demo's last session was yesterday or earlier and every lift has history: it says what it did.
  // A record reads in its lift's measure: an est. 1RM ("245 lb") or a set ("20 lb / hand × 12").
  await expect(rows.getByTestId("last-session")).toHaveText(/^(\d+ records? · .+ (\d+ lb|× \d+)|\d+ sets( · deload)?)$/);
  await expect(rows.getByTestId("next-time")).not.toBeEmpty();

  await rows.getByRole("button", { name: /^Next time/ }).click();
  const sheet = page.getByRole("dialog", { name: "Your lifts" });
  await expect(sheet.getByRole("link").first()).toHaveAttribute("href", /\/app\/train\/exercises\//);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  await rows.getByRole("link").first().click();
  await page.waitForURL(/\/app\/progress\/history\/.+/);
});

test("the nudge can be dismissed and stays dismissed", async ({ page }) => {
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  await expect(dismiss).toBeVisible();
  await dismiss.click();
  await expect(dismiss).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("link", { name: /^Credo Score \d+/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
});

test.describe("a new user", () => {
  // Overrides the seed above: a freshly onboarded device, so today's session is always open.
  test.beforeEach(async ({ page }) => {
    await page.goto("/app/you/data");
    await page.getByRole("button", { name: "Delete all data on this device" }).click();
    const wipe = page.getByRole("dialog", { name: "Delete all data?" });
    await wipe.getByLabel("Type DELETE to confirm").fill("DELETE");
    await wipe.getByRole("button", { name: "Delete everything" }).click();
    await onboard(page);
    await page.waitForURL((u) => u.pathname === "/app");
  });

  test("Start workout is in the first viewport, above the tab bar", async ({ page }) => {
    const start = page.getByRole("region", { name: "Today's session" }).getByRole("link", { name: "Start workout" });
    const box = (await start.boundingBox())!;
    // The phone tab bar takes the bottom ~80 px.
    expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height - 80);
  });

  test("the other upcoming workouts sit side by side as photos, and open in full", async ({ page }) => {
    const strip = page.getByRole("region", { name: "Your workouts" });
    await expect(strip.getByTestId("week-strip-count")).toHaveText("0 of 3 this week");
    const tiles = strip.getByRole("list", { name: "Workouts" }).getByRole("link");
    // A 3-day plan: today's session has its own card, so the strip holds the two after it.
    await expect(tiles).toHaveCount(2);
    for (const tile of await tiles.all()) {
      await expect(tile).toContainText(/(Later this week|Next week).*~\d+ min · \d+ exercises/s);
      await expect(tile.getByRole("img")).toBeVisible();
    }
    const [name, minutes] = (await tiles.first().innerText()).match(/(Full Body \w)[\s\S]*?(~\d+ min)/)!.slice(1);
    await tiles.first().click();
    await expect(page).toHaveURL(/\/app\/train\/workout\?day=/);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText(minutes!, { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test("tapping the photo on today's session opens it", async ({ page }) => {
    const card = page.getByRole("region", { name: "Today's session" });
    const box = (await card.getByRole("img").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 3];
    // Onboarding is still fading out over Today at first, and a tap during a transition is ignored.
    await expect.poll(() => page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.tagName, [x, y])).toBe("A");
    await page.touchscreen.tap(x, y);
    await expect(page).toHaveURL(/\/app\/train$/);
    await expect(page.locator("#next-session-title")).toBeVisible();
  });

  test("Today and Train show the same session and time", async ({ page }) => {
    const card = page.getByRole("region", { name: "Today's session" });
    await expect(card).toBeVisible();
    const minutes = (await card.getByText(/~\d+ min/).textContent())!.match(/~(\d+) min/)![1];
    const first = (await card.locator("li span").first().textContent())!.trim();

    await page.getByRole("link", { name: "Train", exact: true }).click();
    await expect(page.locator("#next-session-title")).toBeVisible();
    const next = page.locator("section[aria-labelledby=next-session-title]");
    await expect(next.getByText(`~${minutes} min`)).toBeVisible();
    await expect(next.locator("ol li").filter({ hasText: first }).first()).toBeVisible();
  });
});

test("quick-add protein updates today's number", async ({ page }) => {
  const value = page.getByTestId("protein-today");
  await expect(value).toBeVisible();
  const before = Number((await value.textContent())!.split("/")[0]!.trim());
  await page.getByRole("button", { name: "Add 30 grams of protein" }).click();
  await expect(value).toHaveText(new RegExp(`^${before + 30} /`));
  await expect(page.getByText("Added 30 g protein")).toBeVisible();
});

test("the score ring opens Progress", async ({ page }) => {
  await page.getByRole("link", { name: /^Credo Score \d+/ }).click();
  await page.waitForURL(/\/app\/progress$/);
  await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
});

test("the score has a share card", async ({ page }) => {
  await page.getByRole("button", { name: "Share your Credo Score" }).click();
  const sheet = page.getByRole("dialog", { name: "Share your score" });
  await expect(sheet.getByRole("img", { name: "Card preview" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Download" })).toBeVisible();
});

test("the seeded week shows each finished session, and they open", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Your workouts" });
  const count = (await strip.getByTestId("week-strip-count").textContent())!;
  const done = Number(count.match(/^(\d+) of/)![1]);
  expect(done).toBeGreaterThan(0);
  const tiles = strip.getByRole("list", { name: "Workouts" }).getByRole("link");
  await expect(tiles.filter({ hasText: /^Done/ })).toHaveCount(done);
  // It opens on what is coming; what is done is one swipe back.
  const coming = (await tiles.nth(done).boundingBox())!;
  expect(coming.x).toBeGreaterThanOrEqual(0);
  expect(coming.x + coming.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  // The strip scrolls sideways on its own; the page never does.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await tiles.first().click();
  await expect(page).toHaveURL(/\/app\/progress\/history\/.+/);
});
