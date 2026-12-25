import { randomInt } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";

/**
 * Shared fixtures for every spec.
 *
 * - Each test runs in its own browser context (Playwright's default) and starts from its own seed
 *   or a blank device, so specs never depend on each other or on order.
 * - Each test is its own client to the server: a unique `X-Forwarded-For`, so per-IP limits (the
 *   10 sign-ups per 10 minutes) apply per test as they would per person, and the suite can run
 *   back to back without tripping them. The dev server trusts the header like a proxy would.
 * - `seed(page, { plan })` states the plan a spec assumes. With billing off it makes no
 *   difference; with the fake on (`CREDO_BILLING_FAKE=1`) `trial` is a Pro trial in its first days
 *   and `free` is a user whose trial ended weeks ago.
 * - `test.use({ today: "2026-11-30T10:00:00" })` starts the browser's clock then (local time; it
 *   keeps ticking), for specs that name a session or a load of the demo history: which comes next
 *   depends on the weekday. The server keeps the real time, so leave it out of account specs.
 */
export const test = base.extend<{ today: string | null }>({
  today: [null, { option: true }],
  context: async ({ context, today }, provide) => {
    if (today) await context.clock.install({ time: new Date(today) });
    await provide(context);
  },
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    const ip = `10.${randomInt(256)}.${randomInt(256)}.${1 + randomInt(254)}`;
    await provide({ ...extraHTTPHeaders, "X-Forwarded-For": ip });
  },
});

export { expect };
export type { Page };

export type Plan = "trial" | "free";

/**
 * Replace local data with the demo user (eight weeks of history) and open `next` (default Today).
 * Waits for the page to be on `next` and for its first render, so specs start from a settled
 * screen.
 */
export async function seed(page: Page, { plan, next = "/app" }: { plan: Plan; next?: string }) {
  const params = new URLSearchParams({ plan, next });
  await page.goto(`/app/dev/seed?${params}`);
  const target = new URL(next, "http://x");
  await page.waitForURL((u) => u.pathname === target.pathname, { timeout: 30_000 });
  // The app shell hides content until the onboarding gate has read the profile.
  await expect(page.locator("[data-gate-pending]")).toHaveCount(0);
}

let accounts = 0;
/** A unique email for a sign-up in this run. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}+${Date.now()}-${process.pid}-${++accounts}-${randomInt(1e6)}@e2e.test`;
}

/**
 * Sign up through the real form; lands back on `/app` (or `landing`). Returns the email.
 * `navigate: false` fills the sign-up page the test is already on (e.g. `/signup?next=…`).
 */
export async function signUp(
  page: Page,
  prefix: string,
  { password = "e2e-password-123", landing = /\/app$/, navigate = true }: { password?: string; landing?: RegExp; navigate?: boolean } = {},
) {
  const email = uniqueEmail(prefix);
  if (navigate) await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(landing, { timeout: 30_000 });
  return email;
}

/** Read a collection from the app's IndexedDB (read-only checks; writes go through the UI). */
export async function readLocal(page: Page, collection: string): Promise<Record<string, unknown>[]> {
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

/**
 * Onboarding through the real screens, from wherever the gate sent the visitor: welcome → name →
 * about you → experience → goal → time → equipment → known lifts (skipped) → first week → Start.
 * Experience, goal and equipment are single-choice steps: the tap is the answer and moves on.
 */
export async function onboard(
  page: Page,
  { name = "Riley", age = "41", weight = "75", unit = "kg" as "kg" | "lb" } = {},
) {
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: `Nice to meet you, ${name}.` })).toBeVisible();
  await page.getByLabel("Age").fill(age);
  await page.getByRole("radio", { name: unit, exact: true }).click();
  await page.getByLabel("Weight", { exact: true }).fill(weight);
  await page.getByRole("radio", { name: "Women's standards" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How much have you trained?" })).toBeVisible();
  await page.getByRole("radio", { name: /Intermediate/ }).click();
  await expect(page.getByRole("heading", { name: "What are you training for?" })).toBeVisible();
  await page.getByRole("radio", { name: /Longevity/ }).click();
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /For your goal/ }).click();
  await expect(page.getByRole("heading", { name: "How much time do you have?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where do you train?" })).toBeVisible();
  await page.getByRole("radio", { name: /Full gym/ }).click();
  await expect(page.getByRole("heading", { name: "Know your numbers?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { name: `${name}, your first week` })).toBeVisible();
  await page.getByRole("button", { name: "Start training" }).click();
}

/** Where `oauthConsentUrl`'s test client is sent back to (never reached: specs route it). */
export const OAUTH_REDIRECT = "http://127.0.0.1:9/callback";

/**
 * Register a public OAuth client (RFC 7591, as an MCP client would) and return the consent
 * screen's URL for a PKCE authorization request asking for read and write.
 */
export async function oauthConsentUrl(page: Page, clientName = "E2E Desk Client"): Promise<string> {
  const res = await page.request.post("/api/mcp/oauth/register", {
    data: { client_name: clientName, redirect_uris: [OAUTH_REDIRECT], token_endpoint_auth_method: "none" },
  });
  expect(res.status(), await res.text()).toBe(201);
  const { client_id } = (await res.json()) as { client_id: string };
  const params = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: OAUTH_REDIRECT,
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
    state: "e2e-state",
    scope: "read write",
  });
  return `/oauth/authorize?${params}`;
}

/** The server's billing mode, as the client sees it. */
export async function billingMode(page: Page): Promise<"stripe" | "fake" | "off"> {
  const res = await page.request.get("/api/billing/status");
  if (!res.ok()) return "off";
  const body = (await res.json()) as { billingEnabled: boolean; mode: "stripe" | "fake" | "off" };
  return body.billingEnabled ? body.mode : "off";
}
