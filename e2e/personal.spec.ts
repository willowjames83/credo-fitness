import { expect, readLocal, seed, test } from "./fixtures";

// Plan: trial (every score visible).

test("switch a daily category on, log it from Today, and see it count", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app" });
  // Nothing extra until it is switched on.
  await expect(page.getByRole("region", { name: "Daily check-in" })).toHaveCount(0);
  const before = await page.getByRole("img", { name: /^Credo Score: \d+/ }).getAttribute("aria-label");
  expect(before).not.toContain("Sleep");

  await page.goto("/app/you/score");
  await expect(page.getByRole("heading", { name: "What counts", level: 1 })).toBeVisible();
  // The four pillars at their defaults.
  await expect(page.getByTestId("score-share-strength")).toHaveText("35%");
  await expect(page.getByTestId("score-share-nutrition")).toHaveText("15%");
  await page.getByRole("switch", { name: /^Sleep/ }).click();
  // Sleep comes on at medium: 25 of 125.
  await expect(page.getByTestId("score-share-sleep")).toHaveText("20%");
  await expect(page.getByTestId("score-share-strength")).toHaveText("28%");
  await page.getByRole("radiogroup", { name: "Sleep importance" }).getByRole("radio", { name: "High" }).click();
  await expect(page.getByTestId("score-share-sleep")).toHaveText("26%");
  await page.getByRole("switch", { name: /^Mind/ }).click();

  await page.goto("/app");
  const checkin = page.getByRole("region", { name: "Daily check-in" });
  await expect(checkin.getByRole("button")).toHaveText([/Sleep/, /Meditate/, /Journal/]);
  // Sleep: a quick pick, then Save.
  await checkin.getByRole("button", { name: "Log sleep" }).click();
  const sheet = page.getByRole("dialog", { name: "Sleep" });
  await sheet.getByRole("button", { name: "8 h" }).click();
  await sheet.getByRole("button", { name: "Good" }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sleep-sheet.png` });
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(checkin.getByRole("button", { name: /^Sleep: 8 h, good today/ })).toBeVisible();
  // It has a score, a cell and an arc now.
  await expect(page.getByRole("link", { name: /^Sleep \d+, / })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Credo Score: \d+.*Sleep \d+/ })).toBeVisible();

  // Journal is one tap (and one tap to undo).
  await checkin.getByRole("button", { name: "Journal" }).click();
  await expect(checkin.getByRole("button", { name: "Journal" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: /^Mind \d+, / })).toBeVisible();

  // The category's page: its share, and the last 7 days to fill in or correct.
  await page.getByRole("link", { name: /^Sleep \d+, / }).click();
  await expect(page).toHaveURL(/\/app\/progress\/sleep$/);
  await expect(page.getByTestId("category-share")).toContainText("% of your Credo Score");
  const days = page.getByTestId("category-days");
  await expect(days.getByRole("listitem").first()).toContainText("8 h · Good");
  await expect(page.getByText("1 of 1 rated night good or great")).toBeVisible();
  await days.getByRole("button", { name: "Log sleep for yesterday" }).click();
  const edit = page.getByRole("dialog", { name: "Sleep" });
  await edit.getByLabel("Sleep", { exact: true }).fill("6.5");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(days.getByRole("listitem").nth(1)).toHaveText(/6\.5 h$/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sleep-page.png`, fullPage: true });

  // Removing a night removes its rating too; Undo brings both back.
  await days.getByRole("button", { name: /^Sleep today: 8 h, good/ }).click();
  await edit.getByRole("button", { name: "Remove this entry" }).click();
  await expect(days.getByRole("listitem").first()).not.toContainText("Good");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(days.getByRole("listitem").first()).toContainText("8 h · Good");

  const metrics = (await readLocal(page, "bodyMetrics")).filter((m) => !m.deletedAt && m.kind === "sleep");
  expect(metrics.map((m) => m.value).sort()).toEqual(expect.arrayContaining([6.5, 8]));
});

test("a pillar switched off leaves the score and Today; the last one cannot be switched off", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/you/score" });
  await page.getByRole("switch", { name: /^Cardio/ }).click();
  await expect(page.getByTestId("score-share-strength")).toHaveText("54%");
  await page.goto("/app");
  await expect(page.getByRole("link", { name: /^Strength \d+/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Cardio / })).toHaveCount(0);
  const ring = await page.getByRole("img", { name: /^Credo Score: \d+/ }).getAttribute("aria-label");
  expect(ring).not.toContain("Cardio");
  // Its page still works, and says it is not counted.
  await page.goto("/app/progress/cardio");
  await expect(page.getByTestId("category-share")).toHaveText("Not counted in your Credo Score");

  await page.goto("/app/you/score");
  await page.getByRole("switch", { name: /^Stability/ }).click();
  await page.getByRole("switch", { name: /^Nutrition/ }).click();
  await expect(page.getByTestId("score-share-strength")).toHaveText("100%");
  await expect(page.getByRole("switch", { name: /^Strength/ })).toBeDisabled();
});

test("onboarding asks what to track; ticked extras are on from the first day", async ({ page }) => {
  await page.goto("/app");
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByLabel("Name").fill("Sam");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Age").fill("35");
  await page.getByRole("radio", { name: "kg", exact: true }).click();
  await page.getByLabel("Weight", { exact: true }).fill("70");
  await page.getByRole("radio", { name: "Women's standards" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Beginner/ }).click();
  await page.getByRole("radio", { name: /Longevity/ }).click();
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await page.getByRole("checkbox", { name: /^Steps/ }).click();
  await page.getByRole("checkbox", { name: /^Alcohol/ }).click();
  await page.getByRole("checkbox", { name: /^Stability/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /For your goal/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Full gym/ }).click();
  await page.getByRole("button", { name: "Start training" }).click();
  await page.waitForURL((u) => u.pathname === "/app");
  const checkin = page.getByRole("region", { name: "Daily check-in" });
  await expect(checkin.getByRole("button")).toHaveText([/Steps/, /Drinks/]);
  // A dry day is a logged day.
  await checkin.getByRole("button", { name: "Log drinks" }).click();
  const sheet = page.getByRole("dialog", { name: "Alcohol" });
  await sheet.getByRole("button", { name: "0", exact: true }).click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(checkin.getByRole("button", { name: /^Drinks: 0 drinks today/ })).toBeVisible();
  const prefs = (await readLocal(page, "preferences"))[0]!;
  expect(prefs.scoring).toMatchObject({ steps: "medium", alcohol: "medium", stability: "off", strength: "high" });
});

test("every category has a goal: set it, and its page shows where you stand", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/you/score" });
  // Lifting: the goal starts at the plan's days a week and is the person's to change.
  const strength = page.getByTestId("score-category-strength");
  await expect(strength.getByRole("button", { name: /^Goal: sessions a week: 3 a week/ })).toBeVisible();
  await strength.getByRole("button", { name: /^Increase/ }).click();
  await strength.getByRole("button", { name: /^Increase/ }).click();
  await expect(strength.getByRole("button", { name: /^Goal: sessions a week: 5 a week/ })).toBeVisible();
  // Protein and Zone 2 keep their home on Targets.
  await expect(page.getByTestId("score-goal-cardio")).toContainText("150 min of Zone 2 a week");
  await expect(page.getByTestId("score-goal-nutrition")).toContainText(/\d+ g of protein a day/);
  // Mind: every day.
  await page.getByRole("switch", { name: /^Mind/ }).click();
  const mind = page.getByTestId("score-category-mind");
  await mind.getByRole("button", { name: /^Increase/ }).click();
  await mind.getByRole("button", { name: /^Increase/ }).click();
  await expect(mind.getByRole("button", { name: /^Goal: days a week: 7 days \(every day\)/ })).toBeVisible();

  await page.goto("/app/progress/strength");
  const goal = page.getByTestId("category-goal");
  await expect(goal).toContainText("Goal: 5 sessions a week");
  await expect(page.getByTestId("category-goal-progress")).toHaveText(/^\d of 5 this week/);
  // Consistency against that goal is a fifth of the Strength score.
  await page.getByRole("button", { name: /^All results/ }).click();
  const consistency = page.getByTestId("strength-consistency");
  await expect(consistency).toContainText("20%");
  await expect(consistency).toContainText(/\d+ sessions in the last 4 weeks \(goal 5 a week\)/);
  await page.goto("/app/progress/mind");
  await expect(page.getByTestId("category-goal")).toContainText("Goal: Every day");
  await expect(page.getByTestId("category-goal-progress")).toHaveText("0 of 7 days this week");
  // The goal links back to where it is set.
  await page.getByTestId("category-goal").getByRole("link", { name: "Change" }).click();
  await expect(page).toHaveURL(/\/app\/you\/score$/);
  const prefs = (await readLocal(page, "preferences"))[0]!;
  expect(prefs).toMatchObject({ strengthDaysTarget: 5, mindDaysTarget: 7 });
});

test("a category that is off leaves Today and the tabs; its page and its data stay", async ({ page }) => {
  await seed(page, { plan: "trial" });
  const tabs = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await expect(page.getByTestId("protein-today")).toBeVisible();
  await expect(tabs.getByRole("link")).toHaveText(["Today", "Train", "Protein", "Progress", "You"]);
  const before = (await readLocal(page, "proteinEntries")).length;

  await page.goto("/app/you/score");
  await page.getByRole("switch", { name: /^Nutrition/ }).click();
  await expect(tabs.getByRole("link")).toHaveText(["Today", "Train", "Progress", "You"]);
  await page.getByRole("link", { name: /^Your protein log is kept/ }).click();
  await expect(page.getByRole("heading", { name: "Protein", level: 1 })).toBeVisible();
  expect((await readLocal(page, "proteinEntries")).length).toBe(before);

  await page.goto("/app");
  await expect(page.getByText("Zone 2 minutes")).toBeVisible();
  await expect(page.getByTestId("protein-today")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /grams of protein$/ })).toHaveCount(0);

  // With cardio off as well there is nothing left for that card.
  await page.goto("/app/you/score");
  await page.getByRole("switch", { name: /^Cardio/ }).click();
  await page.goto("/app");
  await expect(page.getByTestId("week-strip-count")).toBeVisible();
  await expect(page.getByRole("heading", { name: "This week" })).toHaveCount(0);
});

test("five or six categories fill two rows, with no blank cells", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/you/score" });
  for (const [name, rows] of [["Sleep", [3, 2]], ["Mind", [3, 3]]] as const) {
    await page.goto("/app/you/score");
    await page.getByRole("switch", { name: new RegExp(`^${name}`) }).click();
    await page.goto("/app");
    const cards = page.getByTestId("pillar-cards");
    await expect(cards.getByRole("listitem")).toHaveCount(rows[0] + rows[1]);
    const right = (await cards.boundingBox())!;
    const boxes = await cards.getByRole("listitem").evaluateAll((cells) =>
      cells.map((c) => c.getBoundingClientRect()).map(({ top, right }) => ({ top, right })));
    const tops = [...new Set(boxes.map((b) => b.top))];
    expect(tops.map((t) => boxes.filter((b) => b.top === t).length)).toEqual([...rows]);
    // The last cell of each row reaches the edge (inside the 1 px border).
    for (const t of tops) {
      const edge = Math.max(...boxes.filter((b) => b.top === t).map((b) => b.right));
      expect(Math.abs(edge - (right.x + right.width))).toBeLessThanOrEqual(2);
    }
    if (process.env.SHOTS) for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({ path: `${process.env.SHOTS}/cat-${name}-${colorScheme}.png` });
    }
  }
});
