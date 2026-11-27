import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * Accounts + sync, end to end, against the dev server and the dev database:
 * sign up with guest data → it reaches the server → a second browser signs in and receives it →
 * signing out keeps the local data.
 */

function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = readFileSync(".env.local", "utf8");
    const line = env.split("\n").find((l) => l.startsWith("DATABASE_URL="));
    if (line) return line.slice("DATABASE_URL=".length).trim();
  } catch {
    // fall through
  }
  return "postgres://postgres:postgres@localhost:5432/credo";
}

const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
test.afterAll(async () => {
  await sql.end({ timeout: 2 });
});

const NOW = Date.now();
const PROFILE = {
  id: "me",
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  name: "E2E Athlete",
  birthYear: 1988,
  sex: "female",
  heightCm: 168,
  massKg: 64,
  experience: "intermediate",
  goal: "longevity",
  units: { mass: "kg", distance: "km" },
  onboardedAt: NOW,
};
const ENTRY_ID = `e2e-entry-${NOW}`;
const ENTRY = {
  id: ENTRY_ID,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  day: "2026-11-27",
  loggedAt: NOW,
  grams: 42,
  label: "E2E shake",
  sourceId: null,
};

/** Write records straight into the app's IndexedDB (as the repository would) and mark them dirty. */
async function seedLocal(page: Page, records: Record<string, Record<string, unknown>[]>) {
  await page.evaluate(async (data) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("credo");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const stores = [...Object.keys(data), "dirty"];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, "readwrite");
      for (const [collection, rows] of Object.entries(data)) {
        for (const row of rows) {
          tx.objectStore(collection).put(row);
          tx.objectStore("dirty").put({ collection, id: row.id, updatedAt: row.updatedAt });
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, records);
}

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

/** Open the app once so Dexie creates the database. */
async function openApp(page: Page) {
  await page.goto("/app");
  await expect
    .poll(() => page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "credo")))
    .toBe(true);
}

test("sign up adopts local data, a second device receives it, sign out keeps it", async ({ browser }) => {
  const email = `e2e+${NOW}@example.com`;
  const password = "e2e-password-123";

  // ── Device A: guest data, then sign up ──
  const a = await browser.newContext();
  const pageA = await a.newPage();
  await openApp(pageA);
  await seedLocal(pageA, { profile: [PROFILE], proteinEntries: [ENTRY] });

  await pageA.goto("/signup");
  await expect(pageA.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await pageA.getByLabel("Email").fill(`  ${email.toUpperCase()} `);
  await pageA.getByLabel("Password", { exact: true }).fill(password);
  await pageA.getByRole("button", { name: "Create account" }).click();
  await pageA.waitForURL(/\/app$/);

  // The guest data reached the server under the new account.
  await expect
    .poll(async () => {
      const rows = await sql`
        select r.collection, r.id, r.data from sync_records r
        join "user" u on u.id = r.user_id where u.email = ${email}`;
      return rows.map((r) => `${r.collection}/${r.id}`).sort();
    })
    .toEqual([`profile/me`, `proteinEntries/${ENTRY_ID}`].sort());

  // ── Device B: sign in, receive everything ──
  const b = await browser.newContext();
  const pageB = await b.newPage();
  await pageB.goto("/login");
  await pageB.getByLabel("Email").fill(email);
  await pageB.getByLabel("Password", { exact: true }).fill(password);
  await pageB.getByRole("button", { name: "Sign in" }).click();
  await pageB.waitForURL(/\/app$/);
  await expect.poll(async () => (await readLocal(pageB, "proteinEntries")).map((e) => e.id)).toEqual([ENTRY_ID]);
  const profileB = await readLocal(pageB, "profile");
  expect(profileB[0]?.name).toBe("E2E Athlete");
  // With the profile synced, B lands in the app rather than onboarding.
  await expect(pageB).toHaveURL(/\/app$/);

  // ── Device A: account screen, then sign out (local data stays) ──
  await pageA.goto("/app/you/account");
  await expect(pageA.getByText(email)).toBeVisible();
  await expect(pageA.getByRole("heading", { name: "Up to date" })).toBeVisible();
  await pageA.getByRole("button", { name: "Sign out" }).first().click();
  await pageA.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(pageA.getByRole("heading", { name: "Your training, on every device" })).toBeVisible();
  expect((await readLocal(pageA, "proteinEntries")).map((e) => e.id)).toEqual([ENTRY_ID]);
  expect((await readLocal(pageA, "profile"))[0]?.name).toBe("E2E Athlete");
  const session = await pageA.evaluate(() => fetch("/api/auth/get-session").then((r) => r.json()));
  expect(session).toBeNull();

  await a.close();
  await b.close();
});
