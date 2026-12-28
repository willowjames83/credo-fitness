import { expect, onboard, readLocal, seed as seedDemo, test, type Page } from "./fixtures";

// A Monday morning in the demo history: "Full Body A" is next, whatever day the suite runs.
const TODAY = "2026-11-30T10:00:00";
const DAY = 86_400_000;
test.use({ today: TODAY });

// Plan: trial (refreshing the adaptive plan is Pro).
async function seed(page: Page) {
  await seedDemo(page, { plan: "trial" });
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
    await expect(page.locator('#logger-rail [aria-current="step"]')).toHaveAttribute("aria-label", /^A?1\. /);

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
    await expect(page.getByTestId("summary-headline")).toBeVisible();
    await expect(page.getByText("Next up")).toBeVisible();

    // The program advanced to the next day.
    await page.goto("/app/train");
    await expect(title).toBeVisible();
    await expect(title).not.toHaveText(dayBefore!);
  });

  test("an exercise with a photo shows it, one without shows its muscles", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/exercises/deadlift");
    const photo = page.getByRole("img", { name: /loaded barbell from the floor/ });
    await expect(photo).toBeVisible();
    // Served from the build's static files, which the service worker keeps for offline sessions.
    await expect(photo).toHaveAttribute("src", /^\/_next\/static\//);
    await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(900);
    // Every built-in exercise has a photo; one you add yourself has none.
    await page.goto("/app/train/exercises");
    await page.getByRole("button", { name: "New custom exercise" }).click();
    const sheet = page.getByRole("dialog", { name: "New exercise" });
    await sheet.getByLabel("Name").fill("Sandbag Shouldering");
    await sheet.getByRole("group", { name: "Main muscles" }).last().getByRole("button", { name: "Glutes" }).click();
    await sheet.getByRole("button", { name: "Create exercise" }).click();
    await expect(sheet).toBeHidden();
    const [custom] = await readLocal(page, "customExercises");
    await page.goto(`/app/train/exercises/${String(custom!.id)}`);
    await expect(page.getByRole("heading", { level: 1, name: "Sandbag Shouldering" })).toBeVisible();
    // Row pictures have an empty alt, so an image with a name would be a wrong photo.
    await expect(page.locator('main img:not([alt=""])')).toHaveCount(0);
  });

  test("a finished session leads with the lift that was done, and so does its share card", async ({ page }) => {
    await seed(page);
    const workouts = await readLocal(page, "workouts");
    const last = workouts.filter((w) => w.status === "completed").sort((a, b) => Number(b.startedAt) - Number(a.startedAt))[0]!;
    await page.goto(`/app/train/session?summary=${encodeURIComponent(String(last.id))}`);
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await expect(page.locator("header img")).toHaveAttribute("src", /^\/_next\/static\//);

    await page.getByRole("button", { name: "Share workout" }).click();
    const share = page.getByRole("dialog", { name: "Share this workout" });
    await expect(share.getByRole("radio", { name: "Photo" })).toBeChecked();
    await share.getByRole("radio", { name: "Ink" }).click();
    await expect(share.getByRole("radio", { name: "Ink" })).toBeChecked();
  });

  test("a demo opens in place of the photo, plays, and shows a mistake", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/exercises/deadlift");
    await page.getByRole("button", { name: "Watch demo" }).click();
    await expect(page.getByRole("img", { name: /3D demo of/ })).toBeVisible();
    // Software rendering in CI is slow to the first frame.
    await expect(page.getByRole("button", { name: /^(Pause|Play) demo$/ })).toBeVisible({ timeout: 20_000 });
    const show = page.getByRole("group", { name: "Show" });
    await expect(show.getByRole("button", { name: "Correct form" })).toHaveAttribute("aria-pressed", "true");
    const mistake = show.getByRole("button").nth(1);
    await mistake.click();
    await expect(mistake).toHaveAttribute("aria-pressed", "true");
    await page.goto("/app/train/exercises/push_press");
    await expect(page.getByRole("heading", { level: 1, name: "Push Press" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Watch demo" })).toHaveCount(0);
  });

  test("a demo that cannot load says so and can be tried again", async ({ page }) => {
    await seed(page);
    await page.route("**/demos/**/clips/**", (route) => route.abort());
    await page.goto("/app/train/exercises/front_squat");
    await page.getByRole("button", { name: "Watch demo" }).click();
    await expect(page.getByText("The demo didn’t load")).toBeVisible({ timeout: 20_000 });
    await page.unroute("**/demos/**/clips/**");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: /^(Pause|Play) demo$/ })).toBeVisible({ timeout: 20_000 });
  });

  test("ending a session with nothing checked off saves nothing and keeps the plan on that day", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const day = (await page.locator("#next-session-title").textContent())?.trim();
    const before = (await readLocal(page, "workouts")).filter((w) => w.status === "completed" && !w.deletedAt).length;
    await page.getByRole("button", { name: "Start workout" }).click();
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await expect(page.getByRole("alertdialog", { name: "End without saving?" }).or(page.getByRole("dialog", { name: "End without saving?" }))).toBeVisible();
    await page.getByRole("button", { name: "End session" }).click();
    await expect(page).toHaveURL(/\/app\/train$/);
    await expect(page.getByText("Nothing was checked off, so nothing was saved")).toBeVisible();
    await expect(page.locator("#next-session-title")).toHaveText(day!);
    expect((await readLocal(page, "workouts")).filter((w) => w.status === "completed" && !w.deletedAt)).toHaveLength(before);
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
    await expect(row.getByLabel("Favourite")).toBeVisible();
    // Why the engine chose it is one tap down.
    await row.getByRole("button").first().click();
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
    // Loads sit at the end of each prescription line: "4 × 8–10 · 115 lb".
    await expect(page.getByTestId("prescription").filter({ hasText: / · \d+ lb( \/ hand)?$/ }).first()).toBeVisible();
    // Switch units in You → Units and appearance, then come back.
    await page.goto("/app/you/units");
    await page.getByRole("radio", { name: "Kilograms (kg)" }).click();
    await expect(page.getByRole("radio", { name: "Kilograms (kg)" })).toHaveAttribute("aria-checked", "true");
    await page.goto("/app/train");
    await expect(page.locator("#next-session-title")).toBeVisible();
    await expect(page.getByTestId("prescription").filter({ hasText: / · \d+(\.\d)? kg( \/ hand)?$/ }).first()).toBeVisible();
    await expect(page.getByTestId("prescription").filter({ hasText: / lb/ })).toHaveCount(0);
  });
});

test.describe("Train · the plan's intent", () => {
  test("per-set targets, effort and an easy set raising the next one", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    // Skip the readiness check-in; find a loaded lift with several working sets.
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^\d+\. Bench Press,/ }).click();
    await expect(page.getByTestId("effort-target")).toContainText("in reserve");
    // The reason is one short line; the full reasoning and the progression mode are one tap down.
    await expect(page.getByTestId("reason-line")).toBeVisible();
    await page.getByTestId("reason-line").click();
    await expect(page.getByTestId("progression-mode")).toBeVisible();
    await page.getByRole("button", { name: /^Set 1: / }).click();
    const reps = page.getByRole("button", { name: /^Reps: \d+/ });
    const target = Number((await reps.textContent())?.match(/\d+/)?.[0]);
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Increase reps" }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^Reps: ${target + 3}`) })).toBeVisible();
    // The set's own target shows once the entered value is off it.
    await expect(page.getByTestId("set-target").first()).toContainText(`Aim ${target}`);
    await page.getByRole("button", { name: /^Complete set 1 of \d+$/ }).click();
    const notice = page.getByRole("status").filter({ hasText: /Felt easy — next set/ });
    await expect(notice).toBeVisible();
    // Undo puts the planned load back.
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(notice).toHaveCount(0);
  });

  test("a run-down check-in trims the session", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await expect(page.getByRole("region", { name: "How do you feel today?" })).toBeVisible();
    const total = (await page.getByText(/0\/\d+ sets/).first().textContent())!.match(/0\/(\d+)/)![1];
    await page.getByRole("button", { name: /^Run down/ }).click();
    await expect(page.getByTestId("readiness-result")).toContainText("working sets");
    await expect(page.getByText(new RegExp(`0/${total} sets`))).toHaveCount(0);
    const [w] = (await readLocal(page, "workouts")).filter((x) => x.status === "active");
    expect(w!.readiness).toBe("low");
  });

  test("a superset session flows A1 → A2 with the short rest, then the round's rest", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/programs");
    await page.getByRole("button", { name: "Build my plan" }).first().click();
    await openFineTune(page);
    await page.getByRole("radio", { name: /^Mostly/ }).click();
    await page.getByRole("button", { name: "Save and start this plan" }).click();
    await expect(page.getByText("Your new plan is active")).toBeVisible();

    await page.goto("/app/train");
    await expect(page.getByTestId("superset-structure")).toContainText("pair");
    await page.getByRole("button", { name: "Start workout" }).click();
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^A1\. / }).click();
    await expect(page.getByTestId("pair-strip")).toContainText("Superset A");
    const a2 = (await page.getByRole("button", { name: /^A2\. / }).getAttribute("aria-label"))!.replace(/^A2\. /, "").replace(/, \d+ of \d+ sets$/, "");
    // Warm-ups first (if any), then the first working set of A1 hands over to A2.
    for (let i = 0; i < 6; i++) {
      const b = page.getByRole("button", { name: /^Complete (set|warm-up)/ });
      const label = (await b.textContent()) ?? "";
      await b.click();
      if (/set 1/.test(label)) break;
    }
    await expect(page.getByRole("article", { name: a2 })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveAttribute("aria-label", /Rest, 0:(2\d|30) left/);
    await expect(page.getByRole("timer")).toHaveAttribute("aria-label", /Next: A2/);
    // One page per exercise: only the exercise being done, no list of what comes next.
    await expect(page.getByRole("region", { name: "Up next" })).toHaveCount(0);
    // A swipe right turns back a page (to A1); a swipe left turns forward again (to A2).
    const a1 = (await page.getByRole("button", { name: /^A1\. / }).getAttribute("aria-label"))!.replace(/^A1\. /, "").replace(/, \d+ of \d+ sets$/, "");
    const swipe = (dx: number) =>
      page.locator("[data-exercise-page]").evaluate((el, d) => {
        const r = el.getBoundingClientRect();
        const y = r.top + 40;
        const x = r.left + r.width / 2;
        const at = (type: string, cx: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch", clientX: cx, clientY: y, isPrimary: true }));
        at("pointerdown", x);
        at("pointerup", x + d);
      }, dx);
    await swipe(120);
    await expect(page.getByRole("article", { name: a1 })).toBeVisible();
    await swipe(-120);
    await expect(page.getByRole("article", { name: a2 })).toBeVisible();
    // A2's set completes the round: back to A1 after the pair's longer rest.
    await page.getByRole("button", { name: /^Complete set 1 of/ }).click();
    await expect(page.getByRole("timer")).toHaveAttribute("aria-label", /Rest, (0:[4-5]\d|1:\d\d|2:\d\d) left/);
    await expect(page.getByRole("article", { name: a1 })).toBeVisible();
  });

  for (const [width, height] of [[320, 568], [390, 844], [430, 932], [768, 1024], [1280, 800]] as const) {
    test(`the rest timer and the primary action never cover the set being edited or the next one (${width}×${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seed(page);
      await page.goto("/app/train/session?start=next");
      await page.getByRole("button", { name: "Skip readiness check" }).click();
      const clear = async () => {
        const box = await page.evaluate(() => {
          const active = document.querySelector("[data-active-set]")!;
          const set = active.getBoundingClientRect();
          const next = active.closest("li")?.nextElementSibling?.getBoundingClientRect() ?? null;
          const dock = document.querySelector("[data-dock]")!.getBoundingClientRect();
          const header = document.querySelector("[data-logger-header]")!.getBoundingClientRect();
          return { setTop: set.top, setBottom: set.bottom, nextBottom: next?.bottom ?? null, dockTop: dock.top, headerBottom: header.bottom };
        });
        expect(box.setBottom, JSON.stringify(box)).toBeLessThanOrEqual(box.dockTop + 0.5);
        expect(box.setTop, JSON.stringify(box)).toBeGreaterThanOrEqual(box.headerBottom - 0.5);
        if (box.nextBottom != null) expect(box.nextBottom, JSON.stringify(box)).toBeLessThanOrEqual(box.dockTop + 0.5);
      };
      for (let i = 0; i < 4; i++) {
        await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
        // The countdown is in the top bar, not over the sets.
        await expect(page.getByRole("timer")).toBeVisible();
        await expect(page.locator("[data-logger-header]").getByRole("timer")).toBeVisible();
        // Let the (smooth) scroll settle, then check.
        await page.waitForFunction(() => new Promise<boolean>((r) => { const y = window.scrollY; setTimeout(() => r(window.scrollY === y), 250); }));
        await clear();
      }
    });
  }

  test("the rest timer in the top bar: tap it for −15 / +15 / Skip; the bottom keeps only the primary action", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    const chip = page.getByTestId("rest-chip");
    await expect(chip).toBeVisible();
    await expect(page.locator("[data-dock]").getByRole("timer")).toHaveCount(0);
    const left = async () => {
      const m = (await page.getByRole("timer").getAttribute("aria-label"))!.match(/(\d+):(\d\d) left/)!;
      return Number(m[1]) * 60 + Number(m[2]);
    };
    await chip.click();
    const controls = page.getByTestId("rest-controls");
    await expect(controls).toBeVisible();
    const before = await left();
    await controls.getByRole("button", { name: "15 seconds more" }).click();
    await expect.poll(left).toBeGreaterThan(before + 5);
    await controls.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByRole("timer")).toHaveCount(0);
    await expect(controls).toHaveCount(0);
  });

  test("on a short screen the exercise rail folds into the header, which keeps the exercise's name", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    const current = page.getByTestId("logger-current-exercise");
    await expect(current).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Exercises" })).toBeHidden();
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(current).toBeInViewport();
    await current.click();
    const rail = page.getByRole("navigation", { name: "Exercises" });
    await expect(rail).toBeVisible();
    await rail.getByRole("button", { name: /^2\. / }).click();
    await expect(rail).toBeHidden();
    await expect(current).toContainText(/^2/);
  });

  test("after switching program mid-week, the hub's week strip and Today count the same sessions", async ({ page }) => {
    await seed(page);
    // Log a session on the current plan so this week has at least one.
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await page.getByRole("button", { name: /^Finish/ }).last().click();
    await expect(page).not.toHaveURL(/\/session$/);

    await page.goto("/app/train/programs/attia_strength_4day");
    await page.getByRole("button", { name: "Use this program" }).click();
    await page.getByRole("button", { name: "Switch" }).click();
    await expect(page.getByText("Active", { exact: true }).first()).toBeVisible();

    await page.goto("/app");
    const today = (await page.getByTestId("week-strip-count").textContent())!.match(/^(\d+) of/)![1];
    expect(Number(today)).toBeGreaterThan(0);
    await page.goto("/app/train");
    await expect(page.getByTestId("week-strip-count")).toHaveText(new RegExp(`^${today} of \\d`));
  });

  test("an upcoming workout can be started from its page, exactly as shown", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const nextUp = (await page.locator("#next-session-title").textContent())!.trim();
    const tile = page.getByRole("region", { name: "Your workouts" }).locator('a[href*="/train/workout"]').first();
    await tile.click();
    await expect(page).toHaveURL(/\/app\/train\/workout/);
    const title = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
    expect(title).not.toBe(nextUp);
    await expect(page.getByText(`${nextUp} is next.`)).toBeVisible();
    const exercises = await page.getByRole("link", { name: /^Open / }).evaluateAll((a) => a.map((x) => x.getAttribute("aria-label")!.slice(5)));

    await page.getByRole("button", { name: "Start this workout" }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    const started = (await readLocal(page, "workouts")).filter((w) => w.status === "active") as { name: string; exercises: unknown[] }[];
    expect(started).toHaveLength(1);
    expect(started[0]!.name).toContain(title);
    expect(started[0]!.exercises).toHaveLength(exercises.length);
    // One workout at a time: the page now says so.
    await page.goto("/app/train");
    await page.getByRole("region", { name: "Your workouts" }).locator('a[href*="/train/workout"]').first().click();
    await expect(page.getByRole("button", { name: "Finish your current workout first" })).toBeDisabled();
  });

  test("the photos on Train open the movement, and Back returns", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const card = page.locator("section[aria-labelledby=next-session-title]");
    const hero = (await card.getByRole("img").first().boundingBox())!;
    await page.touchscreen.tap(hero.x + hero.width / 3, hero.y + hero.height / 3);
    await expect(page).toHaveURL(/\/app\/train\/exercises\/.+/);
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/train$/);

    const thumb = card.getByRole("link", { name: /^Open / }).first();
    const name = (await thumb.getAttribute("aria-label"))!.slice(5);
    await thumb.click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/train$/);
  });

  test("the hub shows the block position and planned vs logged volume that updates after a session", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    await expect(page.getByTestId("block-position").first()).toContainText(/Week \d of 6|Deload/);
    // The week label is a real button (no hover-only tooltip): it opens the block and how it works.
    const week = page.getByRole("button", { name: /^Week \d of 6$/ });
    if ((await week.count()) > 0) {
      await week.click();
      const sheet = page.getByRole("dialog", { name: /^Week \d of 6$/ });
      await expect(sheet).toContainText(/Deload (in \d+ weeks|next week)/);
      await expect(sheet.getByRole("list", { name: "Recent weeks" })).toBeVisible();
      await expect(sheet).toContainText("How blocks and deloads work");
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }
    const logged = page.getByTestId("week-hard-sets");
    await expect(logged).toBeVisible();
    const before = Number((await logged.textContent())!.split("/")[0]);

    await page.getByRole("button", { name: "Start workout" }).click();
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^5\. / }).click();
    await page.getByRole("button", { name: /^Set 1: / }).click();
    await page.getByRole("button", { name: /^Complete set 1 of/ }).click();
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await page.getByRole("button", { name: /^This week/ }).click();
    await expect(page.getByTestId("session-volume")).toContainText("hard set");

    await page.goto("/app/train");
    await expect(logged).toBeVisible();
    await expect.poll(async () => Number((await logged.textContent())!.split("/")[0])).toBeGreaterThan(before);
  });

  test("the hub reads each exercise as one prescription line and Programs shows the same block week", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const lines = page.getByTestId("prescription");
    await expect(lines.first()).toBeVisible();
    // "4 × 10–12 · 110 lb", "2 × 20 s", "3 × 8": sets × today's targets, then the load.
    for (const t of await lines.allTextContents()) expect(t).toMatch(/^\d+ × \d+(–\d+)?( s| m)?( \+ \d+ × \d+(–\d+)?)?( · [\d.]+ (lb|kg)( \/ hand)?)?$/);
    const week = (await page.getByTestId("block-position").textContent())?.trim();
    await page.goto("/app/train/programs");
    await expect(page.getByTestId("active-program-position")).toHaveText(new RegExp(`^${week} · next: `));
  });

  test("change session: the planned day fitted to 30 minutes keeps the plan's day", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const day = (await page.locator("#next-session-title").textContent())!.trim();
    await page.getByRole("button", { name: "Change session" }).click();
    const sheet = page.getByRole("dialog", { name: "Change session" });
    await expect(sheet.getByRole("button", { name: new RegExp(`^${day}`) })).toHaveAttribute("aria-pressed", "true");
    const full = Number((await sheet.getByTestId("change-session-minutes").textContent())!.match(/~(\d+)/)![1]);
    await sheet.getByRole("button", { name: "30 minutes" }).click();
    await expect(sheet.getByTestId("change-session-minutes")).not.toHaveText(new RegExp(`~${full} min`));
    const fitted = Number((await sheet.getByTestId("change-session-minutes").textContent())!.match(/~(\d+)/)![1]);
    expect(fitted).toBeLessThanOrEqual(33);
    await sheet.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await expect(page.locator('#logger-rail [aria-current="step"]')).toHaveAttribute("aria-label", /^A?1\. /);
    const active = (await readLocal(page, "workouts")).find((w) => w.status === "active" && !w.deletedAt);
    expect(active?.name).toBe(day);
    expect(active?.programId).toBeTruthy();
  });

  test("change session: a one-off upper-body session with dumbbells only does not move the plan", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    const title = page.locator("#next-session-title");
    const day = (await title.textContent())!.trim();
    await page.getByRole("button", { name: "Change session" }).click();
    const sheet = page.getByRole("dialog", { name: "Change session" });
    await sheet.getByRole("button", { name: "Upper", exact: true }).click();
    await sheet.getByRole("button", { name: "Dumbbells only" }).click();
    await expect(sheet.getByTestId("change-session-name")).toHaveText("Upper body");
    await expect(sheet.getByText(`${day} stays next`)).toBeVisible();
    await sheet.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await expect(page.locator('#logger-rail [aria-current="step"]')).toHaveAttribute("aria-label", /^A?1\. /);
    const active = (await readLocal(page, "workouts")).find((w) => w.status === "active" && !w.deletedAt);
    expect(active?.name).toBe("Upper body");
    expect(active?.programId ?? null).toBeNull();

    await page.getByRole("button", { name: /^Complete (set 1 of \d+|warm-up)$/ }).click();
    // Wait until the set is saved before finishing (a one-set opener moves straight to the next lift).
    await expect
      .poll(async () => {
        const w = (await readLocal(page, "workouts")).find((x) => x.id === active!.id) as { exercises: Array<{ sets: Array<{ completedAt?: number | null }> }> };
        return w.exercises.flatMap((e) => e.sets).filter((x) => x.completedAt).length;
      })
      .toBe(1);
    // No drawer from the hub is left behind on the logger (it would host the logger's dialogs).
    await expect(page.locator('[data-sheet-layer="drawer"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await page.goto("/app/train");
    await expect(title).toHaveText(day);
  });

  test("change session: a metcon goes straight through a round and rests after it", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    await page.getByRole("button", { name: "Change session" }).click();
    const sheet = page.getByRole("dialog", { name: "Change session" });
    await sheet.getByRole("button", { name: "Metcon", exact: true }).click();
    await expect(sheet.getByTestId("change-session-name")).toHaveText("Metcon");
    await sheet.getByRole("button", { name: "500 m", exact: true }).click();
    await sheet.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);

    type Logged = { id: string; status: string; deletedAt?: number | null; exercises: Array<{ exerciseId: string; role: string; supersetGroup: string; sets: Array<{ distanceM?: number | null; completedAt?: number | null }> }> };
    const active = (await readLocal(page, "workouts") as unknown as Logged[]).find((w) => w.status === "active" && !w.deletedAt)!;
    const size = active.exercises.length;
    expect(size).toBeGreaterThanOrEqual(3);
    expect(active.exercises[0]).toMatchObject({ exerciseId: "run", role: "metcon" });
    expect(active.exercises[0]!.sets[0]!.distanceM).toBe(500);
    expect(new Set(active.exercises.map((e) => `${e.role} ${e.supersetGroup} ${e.sets.length}`)).size).toBe(1);

    const strip = page.getByTestId("pair-strip");
    const step = page.locator('#logger-rail [aria-current="step"]');
    await expect(strip).toContainText(/Metcon · round 1 of \d/);
    const complete = page.getByRole("button", { name: /^Complete round 1 of \d/ });
    for (let i = 1; i < size; i++) {
      await complete.click();
      // On to the next movement, with no rest counting.
      await expect(step).toHaveAttribute("aria-label", new RegExp(`^A${i + 1}\\. `));
      await expect(page.getByRole("timer")).toHaveCount(0);
    }
    await complete.click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(step).toHaveAttribute("aria-label", /^A1\. /);
    await expect(strip).toContainText(/Metcon · round 2 of \d/);
  });

  test("change session: Auto says why it chose the focus", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    await page.getByRole("button", { name: "Change session" }).click();
    const sheet = page.getByRole("dialog", { name: "Change session" });
    await sheet.getByRole("button", { name: "Auto", exact: true }).click();
    await expect(sheet.getByTestId("change-session-reason")).not.toBeEmpty();
    await expect(sheet.getByTestId("change-session-name")).toHaveText(/^(Full body|Upper body|Lower body)( · Deload)?$/);
  });

  test("changing split and rep range in Build my plan changes the preview", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/programs");
    await page.getByRole("button", { name: "Build my plan" }).first().click();
    const preview = page.getByTestId("plan-preview");
    await expect(preview).toBeVisible();
    await page.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "3", exact: true }).click();
    await openFineTune(page);
    await page.getByRole("radio", { name: /^Push \/ Pull \/ Legs/ }).click();
    await expect(preview.getByTestId("program-day").filter({ hasText: /^Legs/ })).toHaveCount(1);
    await expect(page.getByTestId("plan-summary")).toContainText("Push/pull/legs");
    await page.getByRole("radio", { name: "4–6", exact: true }).click();
    await expect(page.getByTestId("plan-summary")).toContainText("4–6 reps");
    await expect(preview.getByText(/× 4–6$/).first()).toBeVisible();
  });
});

test.describe("Train · logging a session", () => {
  test("the workout overview shows time, weight lifted and where every exercise stands", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    // Log every set of the first exercise, so its row says what it added.
    const first = (await page.locator("[data-exercise-card]").getAttribute("aria-label"))!;
    while (await page.getByRole("article", { name: first }).isVisible()) {
      const b = page.getByRole("button", { name: /^Complete (set|warm-up)/ });
      if (!(await b.isVisible())) break;
      await b.click();
    }
    await page.getByTestId("logger-overview").click();
    const sheet = page.getByRole("dialog", { name: "Full Body A" });
    await expect(sheet.getByTestId("workout-overview-stats")).toContainText("Lifted");
    await expect(sheet.getByTestId("workout-overview-stats")).toContainText(/Sets\s*\d+\/\d+/);
    const rows = sheet.getByRole("list", { name: "Exercises" }).getByRole("listitem");
    await expect(rows.first()).toContainText(first);
    await expect(rows.first().getByTestId("overview-status")).toContainText(/\d+ sets?/);
    // An exercise not started shows its plan; tapping it opens its page.
    const last = rows.last();
    const lastName = (await last.locator("span.truncate.text-15").textContent())!;
    await expect(last.getByTestId("overview-status")).not.toContainText("logged");
    await last.getByRole("button").click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("article", { name: lastName })).toBeVisible();
    // Finish from the overview asks first.
    await page.getByTestId("logger-overview").click();
    await page.getByRole("dialog", { name: "Full Body A" }).getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("alertdialog")).toContainText(/Finish with \d+ sets unchecked\?/);
  });

  test("each exercise's page in the workout opens its full history without leaving the workout", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /Back Squat, \d+ of \d+ sets$/ }).first().click();
    await page.getByRole("button", { name: "History of Back Squat" }).click();
    const sheet = page.getByRole("dialog", { name: "Back Squat" });
    await expect(sheet.getByTestId("exercise-history-sheet")).toBeVisible();
    await expect(sheet.getByText("Est. 1RM").first()).toBeVisible();
    await expect(sheet.getByRole("img", { name: /best of the last 3 sessions/ })).toBeVisible();
    await expect(sheet.getByText("Last sessions")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/app\/train\/session/);
  });

  test("a lift Credo does not know: how many more could you have done? corrects the sets to come", async ({ page }) => {
    await page.goto("/app");
    await onboard(page);
    await page.waitForURL((u) => u.pathname === "/app");
    await page.goto("/app/train/session?start=next");
    const complete = page.getByRole("button", { name: /^Complete (set \d+ of \d+|warm-up)$/ });
    const ask = page.getByRole("region", { name: /: how many more reps could you have done\?$/ });
    const header = page.locator("[data-logger-header]");
    await expect(complete).toBeVisible();
    // Primers and power work at a light, fixed effort are not asked about; the first main lift is.
    for (let i = 1; i <= 20 && (await ask.count()) === 0; i++) {
      await complete.click();
      await expect(header).toContainText(new RegExp(`\\b${i}/\\d+ sets`));
    }
    await expect(ask).toBeInViewport({ ratio: 1 });
    const weight = page.getByRole("button", { name: /^Weight: / });
    const load = async () => Number((await weight.textContent())!.match(/[\d.]+/)![0]);
    const guess = await load();
    await ask.getByRole("button", { name: "7–9 more reps" }).click();
    await expect(ask).toHaveCount(0);
    const hint = page.getByRole("status").filter({ hasText: "Too light — next set" });
    await expect(hint).toBeInViewport();
    expect(await load()).toBeGreaterThan(guess);
    // The change is the lifter's to refuse…
    await hint.getByRole("button", { name: "Undo" }).click();
    await expect.poll(load).toBe(guess);
    // …and the answer already stands for this load: it is not asked again.
    await complete.click();
    await expect(ask).toHaveCount(0);
    const active = (await readLocal(page, "workouts")).find((w) => w.status === "active")!;
    const rated = (active.exercises as Array<{ rir?: number | null; sets: Array<{ rir?: number | null }> }>).filter((e) => e.sets.some((x) => x.rir === 8));
    expect(rated).toHaveLength(1);
    expect(rated[0]!.rir ?? null).toBeNull();
  });

  test("a full session: one tap per set, marks on sets that beat last time, and a summary that says what it did", async ({ page }) => {
    // Two dozen sets through a dev server: give a slow runner room (nothing here waits on time).
    test.setTimeout(150_000);
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    const header = page.locator("[data-logger-header]");
    const total = Number((await header.textContent())!.match(/\d+\/(\d+) sets/)![1]);
    const logged = (n: number) => expect(header).toContainText(new RegExp(`\\b${n}/${total} sets`));
    // A primer at 4 in reserve does not ask how it felt.
    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await logged(2);
    await expect(page.getByRole("region", { name: /^How did .* feel\?$/ })).toHaveCount(0);
    // Every other set as prescribed: the primary button is the only tap (rests run, never skipped).
    for (let done = 2; done < total; done++) {
      await page.getByRole("button", { name: /^Complete (set \d+ of \d+|warm-up)$/ }).click();
      await logged(done + 1);
    }
    await page.getByRole("button", { name: "Finish workout" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await expect(page.getByTestId("summary-headline")).toContainText("Every target hit");
    await expect(page.getByRole("region", { name: "Goes up next time" })).toBeVisible();
    // The block week is the hub's, never the raw week counter.
    const week = (await page.getByTestId("summary-next-week").textContent())!.replace(/^ · /, "");
    expect(week).toMatch(/^(Week \d of \d|Deload week)$/);
    await page.getByRole("button", { name: /^Exercises/ }).click();
    await expect(page.getByText(/on target$/).first()).toBeVisible();
    // What the summary says goes up first, and the records it lists.
    const first = page.getByTestId("next-step").first();
    const stepName = (await first.getByTestId("next-step-name").textContent())!.trim();
    const stepText = (await first.getByTestId("next-step-text").textContent())!.trim();
    const recordTexts = await page.getByTestId("session-records").getByRole("listitem").allTextContents();
    await page.goto("/app/train");
    await expect(page.getByTestId("block-position").first()).toContainText(week);

    // One next time: Today's row says the summary's first step in the same words.
    await page.goto("/app");
    const rows = page.getByRole("navigation", { name: "Last session and next" });
    await expect(rows.getByTestId("next-time")).toContainText(`${stepName} ${stepText}`);
    // The lift's own page prescribes what the step says (one tap from Today's sheet).
    await rows.getByRole("button", { name: /^Next time/ }).click();
    await page.getByRole("dialog", { name: "Your lifts" }).getByRole("link", { name: new RegExp(`^${stepName}`) }).first().click();
    await page.waitForURL(/\/app\/train\/exercises\/.+/);
    await expect(page.locator("[data-sheet-layer]")).toHaveCount(0);
    const load = stepText.match(/→ ([\d.]+) (lb|kg)( \/ hand)?$/);
    if (load) await expect(page.getByTestId("next-target-line")).toContainText(`· ${load[1]} ${load[2]}${load[3] ?? ""}`);
    else await expect(page.getByTestId("next-target-line")).toBeVisible();

    // The session's own page lists its records the way the summary did.
    await page.goto("/app");
    await rows.getByRole("link").first().click();
    await page.waitForURL(/\/app\/progress\/history\/.+/);
    if (recordTexts.length > 0) await expect(page.getByTestId("session-records").getByRole("listitem")).toHaveText(recordTexts);
    else await expect(page.getByTestId("session-records")).toHaveCount(0);
  });

  test("a session cut short leads with what was done and is not compared on volume", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    const exercises = await page.getByRole("navigation", { name: "Exercises" }).getByRole("button", { name: /^\w+\. .+, (skipped|\d+ of \d+ sets)$/ }).count();
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(page.getByRole("button", { name: /^Uncheck / }).first()).toBeAttached();
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    const headline = page.getByTestId("summary-headline");
    await expect(headline).toHaveText(new RegExp(`^1 of ${exercises} exercises`));
    await expect(headline).not.toContainText("volume");
  });

  test("one prescription line: the hub, the preview, Change session, the logger and the session's page agree", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    // A loaded lift on the hub: "3 × 8–10 · 135 lb".
    const row = page.getByRole("listitem").filter({ has: page.getByTestId("prescription").filter({ hasText: / lb$/ }) }).first();
    const line = (await row.getByTestId("prescription").textContent())!.trim();
    const name = (await row.locator("span.truncate").first().textContent())!.trim();
    expect(line).toMatch(/^\d+ × \d+(–\d+)?( \+ \d+ × \d+(–\d+)?)? · \d+(\.5)? lb$/);

    await page.getByRole("button", { name: "Preview & edit" }).click();
    const preview = page.getByRole("dialog", { name: "Before you start" });
    await expect(preview.getByRole("listitem").filter({ hasText: name }).first()).toContainText(line);
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await page.getByRole("button", { name: "Change session" }).click();
    const change = page.getByRole("dialog", { name: "Change session" });
    await expect(change.getByRole("listitem").filter({ hasText: name }).first()).toContainText(line);
    await page.keyboard.press("Escape");
    await expect(change).toHaveCount(0);

    await page.getByRole("button", { name: "Start workout" }).click();
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("navigation", { name: "Exercises" }).getByRole("button", { name: new RegExp(`^\\w+\\. ${name},`) }).click();
    await expect(page.getByTestId("set-plan")).toHaveText(line);
    // A different load typed into a set does not change the prescription.
    await page.getByRole("button", { name: /^Set 1: / }).click();
    await page.getByRole("button", { name: /^Increase weight/ }).first().click();
    await expect(page.getByTestId("set-plan")).toHaveText(line);
    await page.getByRole("button", { name: /^Complete set 1 of/ }).click();
    await expect(page.getByRole("button", { name: /^Uncheck set 1$/ })).toBeAttached();
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    const id = new URL(page.url()).searchParams.get("summary")!;
    await page.goto(`/app/progress/history/${encodeURIComponent(id)}`);
    await expect(page.getByRole("article").filter({ hasText: name }).getByTestId("prescription")).toHaveText(line);
  });

  test("log a past workout: dated before it starts, no rests, asked when it was at Finish", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train");
    await page.getByRole("button", { name: "Change session" }).click();
    const sheet = page.getByRole("dialog", { name: "Change session" });
    await sheet.getByRole("button", { name: "Log a past workout" }).click();
    // The sheet says which job it is doing now.
    const pastSheet = page.getByRole("dialog", { name: "Log a past workout" });
    await expect(pastSheet).toBeVisible();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // Never in the future.
    await pastSheet.getByLabel("Date").fill(iso(new Date(Date.parse(TODAY) + DAY)));
    await expect(pastSheet.getByRole("alert")).toContainText("future");
    await expect(pastSheet.getByRole("button", { name: "Log it" })).toBeDisabled();
    const yesterday = new Date(Date.parse(TODAY) - DAY);
    await pastSheet.getByLabel("Date").fill(iso(yesterday));
    await pastSheet.getByLabel("Start").fill("07:30");
    await pastSheet.getByRole("button", { name: "Log it" }).click();
    await expect(page).toHaveURL(/\/app\/train\/session$/);
    await expect(page.locator("[data-logger-header]")).toContainText("Yesterday · 07:30");
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(page.getByRole("button", { name: /^Uncheck / }).first()).toBeAttached();
    await expect(page.getByRole("timer")).toHaveCount(0);

    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    const when = page.getByRole("dialog", { name: "When was it?" });
    // A length under five minutes is not clamped silently: it stays as typed and says why.
    await when.getByLabel("Length").fill("3");
    await when.getByLabel("Length").blur();
    await expect(when.getByLabel("Length")).toHaveValue("3");
    await expect(when.getByRole("alert")).toContainText("at least 5 minutes");
    await when.getByRole("button", { name: "Finish workout" }).click();
    await expect(when).toBeVisible();
    await when.getByLabel("Length").fill("45");
    await when.getByRole("button", { name: "Finish workout" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    const id = new URL(page.url()).searchParams.get("summary")!;
    const w = (await readLocal(page, "workouts")).find((x) => x.id === id) as { startedAt: number; endedAt: number; exercises: Array<{ sets: Array<{ completedAt: number | null }> }> };
    const start = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 7, 30).getTime();
    expect(w.startedAt).toBe(start);
    expect(w.endedAt).toBe(start + 45 * 60_000);
    for (const t of w.exercises.flatMap((e) => e.sets).map((x) => x.completedAt!)) {
      expect(t).toBeGreaterThanOrEqual(start);
      expect(t).toBeLessThanOrEqual(start + 45 * 60_000);
    }
    // History files it under yesterday.
    await page.goto(`/app/progress/history/${encodeURIComponent(id)}`);
    await expect(page.getByRole("main")).toContainText(yesterday.toLocaleDateString("en-GB", { weekday: "short" }));
  });

  test("Change date at Finish files a live session under the day it was done", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(page.getByRole("button", { name: /^Uncheck / }).first()).toBeAttached();
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Change date" }).click();
    const when = page.getByRole("dialog", { name: "When was it?" });
    const d = new Date(Date.parse(TODAY) - 2 * DAY);
    await when.getByLabel("Date").fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    await when.getByLabel("Start").fill("18:00");
    await when.getByRole("button", { name: "Finish workout" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    const id = new URL(page.url()).searchParams.get("summary")!;
    const w = (await readLocal(page, "workouts")).find((x) => x.id === id) as { startedAt: number };
    expect(w.startedAt).toBe(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18, 0).getTime());
  });

  test("changing reps keeps later sets on their own targets, and a set that beats last time is marked", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^\d+\. Bench Press,/ }).click();
    await page.getByRole("button", { name: /^Set 1: / }).click();
    const set2 = page.getByRole("button", { name: /^Set 2: / });
    const before = await set2.getAttribute("aria-label");
    await page.getByRole("button", { name: "Increase reps" }).click();
    await page.getByRole("button", { name: "Increase reps" }).click();
    await expect(page.getByTestId("set-target").first()).toContainText("Aim");
    expect(await set2.getAttribute("aria-label")).toBe(before);
    await page.getByRole("button", { name: /^Complete set 1 of/ }).click();
    await expect(page.getByRole("button", { name: /^Set 1: .*, done, (beat last time|record)\./ })).toBeVisible();
    await expect(page.getByTestId("set-flag").first()).toHaveText(/Beat last time|Record/);
  });

  test("stopping the hold timer logs the time and checks the set off", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^\d+\. Side Plank,/ }).click();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.getByText("0:01", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Stop & log" }).click();
    await expect(page.getByRole("button", { name: /^Set 1: [1-9]\d* s, done/ })).toBeVisible();
    await expect(page.getByRole("timer")).toBeVisible();
  });

  test("correcting a set of a finished session changes its verdict", async ({ page }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    await page.getByRole("button", { name: /^\d+\. Bench Press,/ }).click();
    await page.getByRole("button", { name: /^Set 1: / }).click();
    await page.getByRole("button", { name: /^Complete set 1 of/ }).click();
    await expect(page.getByRole("button", { name: /^Uncheck set 1$/ })).toBeVisible();
    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByTestId("summary-headline")).toContainText(/every target hit/i);
    const id = new URL(page.url()).searchParams.get("summary")!;

    await page.goto(`/app/progress/history/${encodeURIComponent(id)}`);
    const verdict = page.getByTestId("session-verdict");
    await expect(verdict).toContainText(/every target hit/i);
    await page.getByRole("button", { name: /^Edit set 1 of Bench Press/ }).click();
    await page.getByLabel("Reps").fill("1");
    await page.getByRole("button", { name: "Save set" }).click();
    await expect(verdict).toContainText("0 of 1 targets hit");
  });

  test("a second tab never overwrites the first, and finishing in one closes the other", async ({ page, context }) => {
    await seed(page);
    await page.goto("/app/train/session?start=next");
    await page.getByRole("button", { name: "Skip readiness check" }).click();
    const other = await context.newPage();
    await other.goto("/app/train/session");
    await expect(other.locator("article").first()).toBeVisible();

    await page.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(other.locator("[data-logger-header]")).toContainText(/ 1\/\d+ sets/);
    await other.getByRole("button", { name: /^Complete (set|warm-up)/ }).click();
    await expect(page.locator("[data-logger-header]")).toContainText(/ 2\/\d+ sets/);
    await expect
      .poll(async () => {
        const [w] = (await readLocal(page, "workouts")).filter((x) => x.status === "active" && !x.deletedAt) as Array<{ exercises: Array<{ sets: Array<{ completedAt: number | null }> }> }>;
        return w?.exercises.flatMap((e) => e.sets).filter((s) => s.completedAt).length;
      })
      .toBe(2);

    await page.getByRole("button", { name: "Finish", exact: true }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
    await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await expect(other.getByRole("heading", { name: "Session done" })).toBeVisible();
    const live = (await readLocal(page, "workouts")).filter((x) => !x.deletedAt);
    expect(live.filter((x) => x.status === "active")).toHaveLength(0);
  });
});

/** Split, emphasis and supersets sit under "Fine-tune" (open when already customised); the rep range sits above it. */
async function openFineTune(page: Page) {
  const toggle = page.getByRole("button", { name: /^Fine-tune/ });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}
