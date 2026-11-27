import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * Share links, end to end: create a link for a seeded workout and a program, open them signed
 * out in a fresh browser, import the program, revoke a link.
 */

async function readLocal(page: Page, collection: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("credo");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!db.objectStoreNames.contains(name)) {
      db.close();
      return [];
    }
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const req = db.transaction(name).objectStore(name).getAll();
      req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  }, collection);
}

// One account for the file (sign-up is rate limited per IP).
test.describe.configure({ mode: "serial" });
let shared: { ctx: BrowserContext; page: Page } | null = null;
test.afterAll(async () => {
  await shared?.ctx.close();
});

async function sharer(browser: Browser, baseURL: string) {
  if (shared) {
    await shared.page.goto("/app/dev/share");
    return shared;
  }
  const ctx = await browser.newContext();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  const page = await ctx.newPage();
  await page.goto("/app/dev/seed");
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`share+${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("share-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app$/, { timeout: 60_000 });
  await page.goto("/app/dev/share");
  shared = { ctx, page };
  return shared;
}

async function createLink(page: Page, button: string): Promise<string> {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog", { name: /^Share this/ });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  const link = dialog.getByLabel("Share link");
  await expect(link).toHaveText(/\/s\/[A-Za-z0-9]{12}$/, { timeout: 30_000 });
  const url = (await link.textContent())!.trim();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  return url;
}

test("share a workout, open it logged out, then revoke it", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { page } = await sharer(browser, baseURL!);
  const url = await createLink(page, "Share workout");

  const visitor = await browser.newContext();
  const v = await visitor.newPage();
  await v.goto(new URL(url).pathname);
  await expect(v.getByText(/Shared workout/i)).toBeVisible();
  await expect(v.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(v.getByRole("heading", { name: "Exercises" })).toBeVisible();
  await expect(v.getByRole("link", { name: "Start free" }).first()).toHaveAttribute("href", "/app");
  expect(await v.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
  expect(await v.locator('meta[property="og:image"]').getAttribute("content")).toContain("/opengraph-image");

  // Revoke as the owner: the public page becomes not found.
  const code = new URL(url).pathname.split("/").pop()!;
  const status = await page.evaluate((c) => fetch(`/api/share/${c}`, { method: "DELETE" }).then((r) => r.status), code);
  expect(status).toBe(204);
  await v.goto(new URL(url).pathname);
  await expect(v.getByRole("heading", { name: "This link isn’t available" })).toBeVisible();

  // Nobody else can revoke: a visitor without a session gets 401.
  const other = await v.evaluate((c) => fetch(`/api/share/${c}`, { method: "DELETE" }).then((r) => r.status), code);
  expect(other).toBe(401);

  await visitor.close();
});

test("import a shared program", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { page } = await sharer(browser, baseURL!);
  const url = await createLink(page, "Share program");

  // A visitor who already uses Credo lands on the imported program.
  const visitor = await browser.newContext();
  const v = await visitor.newPage();
  await v.goto("/app/dev/seed");
  await v.waitForURL(/\/app$/, { timeout: 60_000 });
  const before = (await readLocal(v, "programs")).length;
  await v.goto(new URL(url).pathname);
  await expect(v.getByText(/Shared program/i)).toBeVisible();
  await v.getByRole("button", { name: "Use this program" }).click();
  await v.waitForURL(/\/app\/train\/programs\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const id = v.url().split("/").pop();
  const programs = await readLocal(v, "programs");
  expect(programs).toHaveLength(before + 1);
  const imported = programs.find((p) => p.id === id);
  expect(imported?.source).toBe("custom");

  // A brand-new visitor goes through /app (onboarding) first; the program waits in their data.
  const fresh = await browser.newContext();
  const f = await fresh.newPage();
  await f.goto(new URL(url).pathname);
  await f.getByRole("button", { name: "Use this program" }).click();
  await f.waitForURL(/\/app(\/onboarding)?$/, { timeout: 30_000 });
  expect((await readLocal(f, "programs")).filter((p) => p.source === "custom")).toHaveLength(1);

  await fresh.close();
  await visitor.close();
});
