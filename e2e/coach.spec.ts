import { expect, test, type Page } from "@playwright/test";

/**
 * The coach, end to end, against the dev server with `CREDO_AI_FAKE=1` (the deterministic
 * provider) and the dev database: signed-out state, a streamed answer that persists, and an AI
 * plan saved as the active program.
 */

async function readLocal(page: Page, collection: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("credo");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const req = db.transaction(name).objectStore(name).getAll();
      req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  }, collection);
}

async function seedAndSignUp(page: Page) {
  await page.goto("/app/dev/seed");
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`coach+${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("coach-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
}

test("signed out, the coach explains itself and links to sign-up", async ({ page }) => {
  await page.goto("/app/dev/seed?next=/app/coach");
  await page.waitForURL(/\/app\/coach/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "A coach that knows your numbers" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create a free account" })).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
});

test("ask a question: the answer streams in and is still there after a reload", async ({ page }) => {
  test.setTimeout(120_000);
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

test("build a plan with the coach and make it active", async ({ page }) => {
  test.setTimeout(120_000);
  await seedAndSignUp(page);
  await page.goto("/app/coach?intent=plan");
  const sheet = page.getByRole("dialog", { name: "Build a plan" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await sheet.getByRole("radiogroup", { name: "Days per week" }).getByRole("radio", { name: "4", exact: true }).click();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page.getByRole("button", { name: "Save and make active" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog", { name: "Your plan" })).toContainText("Bird Dog");
  await page.getByRole("button", { name: "Save and make active" }).click();
  await expect(page.getByText("Plan saved and active")).toBeVisible();

  const programs = await readLocal(page, "programs");
  const ai = programs.filter((p) => p.source === "ai");
  expect(ai).toHaveLength(1);
  expect((ai[0]!.days as unknown[]).length).toBe(4);
  const [state] = await readLocal(page, "programState");
  expect(state?.activeProgramId).toBe(ai[0]!.id);
});
