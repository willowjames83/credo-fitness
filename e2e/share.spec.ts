import { expect, onboard, readLocal, seed, signUp, test, type Page } from "./fixtures";
import type { Browser, BrowserContext } from "@playwright/test";

/**
 * Share links, end to end: create a link for a seeded workout and a program from the screens
 * where people share them, open them signed out in a fresh browser, import the program (also as a
 * brand-new visitor, through onboarding), revoke a link. Plan: trial (share links are Pro).
 */

// One account for the file: the two tests share it (and run in order).
test.describe.configure({ mode: "serial" });
let shared: { ctx: BrowserContext; page: Page } | null = null;
test.afterAll(async () => {
  await shared?.ctx.close();
});

async function sharer(browser: Browser, baseURL: string) {
  if (shared) return shared;
  const ctx = await browser.newContext();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  const page = await ctx.newPage();
  await seed(page, { plan: "trial" });
  await signUp(page, "share");
  shared = { ctx, page };
  return shared;
}

async function createLink(page: Page, open: () => Promise<void>): Promise<string> {
  await open();
  const dialog = page.getByRole("dialog", { name: /^Share this/ });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  const link = dialog.getByLabel("Share link");
  await expect(link).toHaveText(/\/s\/[A-Za-z0-9]{12}$/, { timeout: 30_000 });
  const url = (await link.textContent())!.trim();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  return url;
}

test("share a workout from history, open it logged out, then revoke it", async ({ browser, baseURL }) => {
  const { page } = await sharer(browser, baseURL!);
  await page.goto("/app/progress/history");
  await page.getByRole("link", { name: /Full Body/ }).first().click();
  await page.waitForURL(/\/history\/.+/);
  const url = await createLink(page, () => page.getByRole("button", { name: "Share workout" }).click());

  const visitor = await browser.newContext();
  const v = await visitor.newPage();
  await v.goto(new URL(url).pathname);
  await expect(v.getByText(/Shared workout/i)).toBeVisible();
  await expect(v.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(v.getByRole("heading", { name: "Exercises" })).toBeVisible();
  await expect(v.getByRole("link", { name: "Start free" }).first()).toHaveAttribute("href", "/app");
  expect(await v.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
  expect(await v.locator('meta[property="og:image"]').getAttribute("content")).toContain("/opengraph-image");

  // The link is listed under You → Data, and revoking it there makes the page not found.
  await page.goto("/app/you/data");
  const links = page.getByRole("list", { name: "Shared links" });
  await expect(links).toBeVisible();
  await links.getByRole("button", { name: /^Revoke link to / }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await v.goto(new URL(url).pathname);
  await expect(v.getByRole("heading", { name: "This link isn’t available" })).toBeVisible();

  // Nobody else can revoke: a visitor without a session gets 401.
  const code = new URL(url).pathname.split("/").pop()!;
  const other = await v.evaluate((c) => fetch(`/api/share/${c}`, { method: "DELETE" }).then((r) => r.status), code);
  expect(other).toBe(401);

  await visitor.close();
});

test("import a shared program, also as a brand-new visitor", async ({ browser, baseURL }) => {
  const { page } = await sharer(browser, baseURL!);
  await page.goto("/app/train/programs/demo-plan");
  const url = await createLink(page, () => page.getByRole("button", { name: "Share program" }).click());

  // A visitor who already uses Credo lands on the imported program.
  const visitor = await browser.newContext();
  const v = await visitor.newPage();
  await seed(v, { plan: "free" });
  const before = (await readLocal(v, "programs")).length;
  await v.goto(new URL(url).pathname);
  await expect(v.getByText(/Shared program/i)).toBeVisible();
  await v.getByRole("button", { name: "Use this program" }).click();
  await v.waitForURL(/\/app\/train\/programs\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const id = v.url().split("/").pop();
  const programs = await readLocal(v, "programs");
  expect(programs).toHaveLength(before + 1);
  expect(programs.find((p) => p.id === id)?.source).toBe("custom");

  // A brand-new visitor onboards first, then lands on the program they chose.
  const fresh = await browser.newContext();
  const f = await fresh.newPage();
  await f.goto(new URL(url).pathname);
  await f.getByRole("button", { name: "Use this program" }).click();
  await onboard(f, { name: "Jo" });
  await f.waitForURL(/\/app\/train\/programs\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const importedId = f.url().split("/").pop();
  expect((await readLocal(f, "programs")).find((p) => p.id === importedId)?.source).toBe("custom");

  await fresh.close();
  await visitor.close();
});
