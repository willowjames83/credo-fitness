import { readFile } from "node:fs/promises";
import { expect, onboard, seed as seedDemo, test, type Page } from "./fixtures";

// Plan: free. Settings, export and import are free features.
async function seed(page: Page, next: string) {
  await seedDemo(page, { plan: "free", next });
}

test.describe("You", () => {
  test("hub links to every settings area", async ({ page }) => {
    await seed(page, "/app/you");
    for (const name of [
      "Profile",
      "Units and appearance",
      "Gyms and equipment",
      "Targets",
      "Training plan",
      "Body metrics",
      "Account and sync",
      "Plan and billing",
      "Connect Claude",
      "Data",
    ]) {
      await expect(page.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    // The header is just the name; About is a footer line of links with the version.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alex");
    await expect(page.getByText(/^Credo v\d/)).toBeVisible();
    for (const name of ["Blog", "Privacy", "Terms"])
      await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  });

  test("switch units to kg and see weights change", async ({ page }) => {
    await seed(page, "/app/you/profile");
    const weight = page.getByLabel("Current weight");
    const lb = Number(await weight.inputValue());
    expect(lb).toBeGreaterThan(0);

    await page.goto("/app/you/units");
    await page.getByRole("radio", { name: "Kilograms (kg)" }).click();
    await expect(page.getByRole("radio", { name: "Kilograms (kg)" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await page.goto("/app/you/profile");
    await expect(page.getByLabel("Height")).toBeVisible();
    const kg = Number(await page.getByLabel("Current weight").inputValue());
    expect(Math.abs(kg - lb / 2.20462)).toBeLessThan(0.2);
  });

  test("change weight and the protein target follows", async ({ page }) => {
    await seed(page, "/app/you/profile");
    await page.getByRole("radio", { name: /^Longevity/ }).click();
    const weight = page.getByLabel("Current weight");
    await weight.fill("200");
    await weight.press("Enter");
    await expect(page.getByText("Weight updated")).toBeVisible();

    // 200 lb × 0.8 g/lb (1.8 g/kg) = 163 g → rounded to 165 g.
    await page.goto("/app/protein");
    await expect(page.getByTestId("protein-target")).toHaveText("165");

    // It was also logged as today's weight in Body metrics.
    await page.goto("/app/you/data");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Body metrics CSV/ }).click(),
    ]);
    const csv = await readFile((await download.path())!, "utf8");
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(csv).toContain(`${today},Weight,200,lb,manual`);
  });

  test("set and reset a manual protein target", async ({ page }) => {
    await seed(page, "/app/you/targets");
    const stepper = page.getByRole("group", { name: "Daily protein target" });
    const suggested = Number(
      (
        await stepper
          .getByRole("button", { name: /Daily protein target:/ })
          .getAttribute("aria-label")
      )?.match(/(\d+)/)?.[1],
    );
    await page.getByRole("button", { name: "Increase daily protein target" }).click();
    await page.getByRole("button", { name: "Increase daily protein target" }).click();
    await expect(page.getByText(/Set manually/)).toBeVisible();

    await page.goto("/app/protein");
    await expect(page.getByTestId("protein-target")).toHaveText(String(suggested + 10));

    await page.goto("/app/you/targets");
    await page.getByRole("button", { name: "Reset" }).first().click();
    await expect(page.getByText(/Set manually/)).toHaveCount(0);
    await page.goto("/app/protein");
    await expect(page.getByTestId("protein-target")).toHaveText(String(suggested));
  });

  test("add a gym and make it active", async ({ page }) => {
    await seed(page, "/app/you/gyms");
    await page.getByRole("button", { name: "Add a gym" }).click();
    const sheet = page.getByRole("dialog", { name: "New gym" });
    await sheet.getByLabel("Name").fill("Garage");
    await sheet.getByRole("radio", { name: "Home" }).click();
    await sheet.getByRole("button", { name: "Dumbbells at home" }).click();
    await sheet.getByRole("checkbox", { name: /Make this my active gym/ }).click();
    await sheet.getByRole("button", { name: "Add gym" }).click();
    await expect(sheet).toHaveCount(0);

    await expect(page.getByLabel("Active gym")).toHaveCount(1);
    const garage = page.getByRole("button", { name: /^Garage/ });
    await expect(garage).toContainText("Active");
    await expect(garage).toContainText("Dumbbells at home");
    await expect(page.getByRole("button", { name: /^Make .* active$/ })).toHaveCount(1);

    await page.goto("/app/you");
    await expect(page.getByRole("link", { name: /Gyms and equipment/ })).toContainText("Garage");
  });

  test("export JSON, wipe, import it back with the same counts", async ({ page }) => {
    await seed(page, "/app/you/data");
    const protein = page.getByRole("button", { name: /Protein CSV/ });
    const workouts = page.getByRole("button", { name: /Workouts CSV/ });
    const proteinBefore = await protein.textContent();
    const workoutsBefore = await workouts.textContent();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export everything (JSON)" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^credo-export-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await download.path();

    await page.getByRole("button", { name: "Delete all data on this device" }).click();
    const wipe = page.getByRole("dialog", { name: "Delete all data?" });
    await expect(wipe.getByRole("button", { name: "Delete everything" })).toBeDisabled();
    await wipe.getByLabel("Type DELETE to confirm").fill("DELETE");
    await wipe.getByRole("button", { name: "Delete everything" }).click();
    await page.waitForURL((u) => u.pathname === "/app/onboarding");

    // A fresh start: onboard again through the real screens, then the data screen is empty.
    await onboard(page, { name: "New" });
    await page.waitForURL((u) => u.pathname === "/app");
    await page.goto("/app/you/data");
    await expect(protein).toContainText("0 entries");

    // An invalid file is refused with a clear message.
    await page
      .getByTestId("import-file")
      .setInputFiles({
        name: "notes.json",
        mimeType: "application/json",
        buffer: Buffer.from('{"hello":1}'),
      });
    await expect(page.getByRole("alert").filter({ hasText: "isn't a Credo export" })).toBeVisible();

    await page.getByTestId("import-file").setInputFiles(file);
    const sheet = page.getByRole("dialog", { name: "Import this file?" });
    await expect(sheet.getByRole("list", { name: "Contents" })).toContainText("Protein entries");
    await sheet.getByRole("radio", { name: "Replace" }).click();
    await sheet.getByRole("button", { name: "Replace my data" }).click();
    await expect(sheet).toHaveCount(0);

    await expect(protein).toHaveText(proteinBefore!);
    await expect(workouts).toHaveText(workoutsBefore!);
    await page.goto("/app/you");
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("New");
  });

  test("CSV export has the expected header and rows", async ({ page }) => {
    await seed(page, "/app/you/data");
    const label = await page.getByRole("button", { name: /Protein CSV/ }).textContent();
    const count = Number(label?.match(/(\d+) entr/)?.[1]);
    expect(count).toBeGreaterThan(0);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Protein CSV/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^credo-protein-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = (await readFile((await download.path())!, "utf8")).replace(/^﻿/, "");
    const lines = text.trimEnd().split("\r\n");
    expect(lines[0]).toBe("Date,Time,Protein (g),Label");
    expect(lines).toHaveLength(count + 1);
    expect(lines[1]).toMatch(/^\d{4}-\d{2}-\d{2},\d{2}:\d{2},\d+(\.\d)?,/);

    const [workouts] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Workouts CSV/ }).click(),
    ]);
    const wText = await readFile((await workouts.path())!, "utf8");
    expect(wText).toContain("Date,Start time,Workout,Exercise,Set,Set type,Weight (lb),Reps");
  });
});
