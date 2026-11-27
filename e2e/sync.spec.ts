import { readFileSync } from "node:fs";
import postgres from "postgres";
import { expect, onboard, readLocal, signUp, test } from "./fixtures";

/**
 * Accounts + sync, end to end, against the dev server and the dev database, all through the UI:
 * a new visitor onboards and logs protein → signs up (the guest data is adopted) → a second
 * device signs in and receives it → signing out keeps the local data.
 * Plan: any (sync is free).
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

test("sign up adopts local data, a second device receives it, sign out keeps it", async ({ browser }) => {
  const password = "e2e-password-123";

  // ── Device A: a new visitor onboards and logs protein, then signs up ──
  const a = await browser.newContext();
  const pageA = await a.newPage();
  await pageA.goto("/app");
  await onboard(pageA, { name: "Sam Sync" });
  await pageA.waitForURL((u) => u.pathname === "/app");
  await pageA.goto("/app/protein");
  await pageA.getByRole("button", { name: "Add 40 grams" }).click();
  await expect(pageA.getByTestId("protein-eaten")).toHaveText("40");
  const [entry] = await readLocal(pageA, "proteinEntries");
  expect(entry?.grams).toBe(40);

  const email = await signUp(pageA, "sync");

  // The guest data reached the server under the new account.
  await expect
    .poll(async () => {
      const rows = await sql`
        select r.collection, r.id from sync_records r
        join "user" u on u.id = r.user_id where u.email = ${email}`;
      return rows.map((r) => `${r.collection}/${r.id}`);
    }, { timeout: 30_000 })
    .toEqual(expect.arrayContaining(["profile/me", `proteinEntries/${entry!.id}`]));

  // ── Device B: sign in, receive everything ──
  const b = await browser.newContext();
  const pageB = await b.newPage();
  await pageB.goto("/login");
  await pageB.getByLabel("Email").fill(email);
  await pageB.getByLabel("Password", { exact: true }).fill(password);
  await pageB.getByRole("button", { name: "Sign in" }).click();
  // With the profile synced, B lands in the app rather than onboarding.
  await pageB.waitForURL((u) => u.pathname === "/app", { timeout: 30_000 });
  await expect(pageB.getByRole("heading", { name: /Sam Sync/ })).toBeVisible();
  await pageB.goto("/app/protein");
  await expect(pageB.getByTestId("protein-eaten")).toHaveText("40");

  // ── Device A: account screen, then sign out (local data stays) ──
  await pageA.goto("/app/you/account");
  await expect(pageA.getByText(email)).toBeVisible();
  await expect(pageA.getByRole("heading", { name: "Up to date" })).toBeVisible({ timeout: 30_000 });
  await pageA.getByRole("button", { name: "Sign out" }).first().click();
  await pageA.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(pageA.getByRole("heading", { name: "Your training, on every device" })).toBeVisible();
  expect((await readLocal(pageA, "proteinEntries")).map((e) => e.id)).toEqual([entry!.id]);
  expect((await readLocal(pageA, "profile"))[0]?.name).toBe("Sam Sync");
  const session = await pageA.evaluate(() => fetch("/api/auth/get-session").then((r) => r.json()));
  expect(session).toBeNull();

  await a.close();
  await b.close();
});
