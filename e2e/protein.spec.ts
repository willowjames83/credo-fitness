import { expect, seed as seedDemo, test, type Page } from "./fixtures";

// Plan: free. Protein tracking is free; nothing here depends on Pro.
async function seed(page: Page) {
  await seedDemo(page, { plan: "free", next: "/app/protein" });
  await expect(page.getByTestId("protein-eaten")).toBeVisible();
}

async function eaten(page: Page): Promise<number> {
  return Number(await page.getByTestId("protein-eaten").textContent());
}

test.describe("Protein", () => {
  test.beforeEach(async ({ page }) => {
    await seed(page);
  });

  test("quick-add 30 g updates the ring and the remaining grams", async ({ page }) => {
    const before = await eaten(page);
    const target = Number((await page.getByTestId("protein-target").textContent())?.trim());
    await page.getByRole("button", { name: "Add 30 grams" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 30));
    const remaining = Math.max(0, target - before - 30);
    await expect(page.getByTestId("protein-remaining")).toHaveText(
      remaining > 0 ? `${remaining} g to go` : "Target hit",
    );
    await expect(
      page.getByRole("img", { name: `Protein ${before + 30} of ${target} g` }),
    ).toBeVisible();
  });

  test("undo an add", async ({ page }) => {
    const before = await eaten(page);
    await page.getByRole("button", { name: "Add 20 grams" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 20));
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before));
    await page.reload();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before));
  });

  test("add from the lookup with 1½ servings", async ({ page }) => {
    const before = await eaten(page);
    await page.getByRole("button", { name: "Look up food" }).click();
    await page.getByRole("searchbox", { name: "Search foods" }).fill("chicken breast");
    await page.getByRole("radio", { name: "1½" }).click();
    const row = page.getByRole("button", {
      name: /^Add Chicken breast, skinless, roasted × 1½, 53 grams/,
    });
    await expect(row).toContainText("53");
    await row.click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 53));
    await expect(
      page.getByRole("button", { name: /Chicken breast, skinless, roasted × 1½, 53 grams/ }),
    ).toBeVisible();
  });

  test("create a preset and use it", async ({ page }) => {
    await page.getByRole("button", { name: /Edit presets|Save a preset/ }).click();
    const newPreset = page.getByRole("button", { name: "New preset" });
    // The sheet opens on the list (with presets) or straight on the form (without): wait for either.
    await expect(newPreset.or(page.getByLabel("Name"))).toBeVisible();
    if (await newPreset.isVisible()) await newPreset.click();
    await page.getByLabel("Name").fill("Cottage cheese bowl");
    await page.getByRole("button", { name: "Increase protein" }).click(); // 30 → 35
    await page.getByRole("button", { name: "Create preset" }).click();
    const sheet = page.getByRole("dialog", { name: "Presets" });
    await expect(sheet.getByText("Cottage cheese bowl")).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toHaveCount(0);

    const before = await eaten(page);
    await page
      .getByRole("group", { name: "Presets" })
      .getByRole("button", { name: /Cottage cheese bowl/ })
      .click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 35));
  });

  test("edit and delete an entry", async ({ page }) => {
    const before = await eaten(page);
    await page.getByRole("button", { name: "Add 10 grams" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 10));

    await page.getByRole("button", { name: /^Protein, 10 grams at .* Edit$/ }).click();
    await page.getByRole("button", { name: "Increase protein" }).click(); // 10 → 15
    await page.getByLabel("What was it?").fill("Boiled eggs");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 15));

    await page.getByRole("button", { name: /^Boiled eggs, 15 grams/ }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before));
    await expect(page.getByRole("button", { name: /^Boiled eggs, 15 grams/ })).toHaveCount(0);

    // Undo the delete (from its own toast).
    await page
      .getByText("Deleted 15 g")
      .locator("xpath=ancestor::*[.//button[normalize-space()='Undo']][1]")
      .getByRole("button", { name: "Undo" })
      .click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(before + 15));
  });

  test("log on a previous day", async ({ page }) => {
    const today = await eaten(page);
    await page.getByRole("button", { name: "Previous day" }).click();
    await expect(page.getByRole("navigation", { name: "Day" })).toContainText("Yesterday");
    const yesterday = await eaten(page);
    await page.getByRole("button", { name: "Add 40 grams" }).click();
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(yesterday + 40));
    await expect(page.getByRole("heading", { name: "Entries · Yesterday" })).toBeVisible();

    await page.getByRole("button", { name: "Back to today" }).click();
    await expect(page.getByRole("navigation", { name: "Day" })).toContainText("Today");
    await expect(page.getByTestId("protein-eaten")).toHaveText(String(today));
  });
});

test("the nutrition score and the target are one row each", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: /^Target/ }).click();
  const sheet = page.getByRole("dialog", { name: "Your target" });
  await expect(sheet).toContainText(/g a day/);
  await expect(sheet.getByRole("link", { name: "Change target" })).toHaveAttribute("href", "/app/you/targets");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: /^Nutrition score/ }).click();
  await page.waitForURL(/\/app\/progress\/nutrition$/);
});
