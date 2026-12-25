import { expect, onboard, signUp, test, uniqueEmail, type Page } from "./fixtures";

/**
 * Not losing your training: the card that offers a guest an account after their first and third
 * finished workout, and the pages that reset a forgotten password. The whole reset (tokens, expiry,
 * sessions) is covered against Postgres in `src/server/mail/password-reset.integration.test.ts`.
 *
 * Plan: any (a new visitor's trial). The server needs accounts on.
 */

test.beforeEach(async ({ page }) => {
  const features = (await (await page.request.get("/api/features")).json()) as { accounts: boolean };
  test.skip(!features.accounts, "accounts are off");
});

const card = (page: Page) => page.getByTestId("account-prompt");

/** Start the next session, check off one set and finish; ends on the summary. */
async function finishWorkout(page: Page) {
  await page.goto("/app/train/session?start=next");
  await page.getByRole("button", { name: /^Complete (set \d+ of \d+|warm-up)$/ }).first().click();
  await page.getByRole("button", { name: "Finish", exact: true }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
}

async function newGuest(page: Page) {
  await page.goto("/app");
  await onboard(page, { name: "Robin" });
  await page.waitForURL((u) => u.pathname === "/app");
}

test("a guest is offered an account after the first workout and once more after the third", async ({ page }) => {
  await newGuest(page);
  await finishWorkout(page);
  await expect(card(page)).toContainText("Your first session is on this device only.");

  // A reload keeps it; Not now takes it away for good and leaves focus on Done.
  await page.reload();
  await card(page).getByRole("button", { name: "Not now" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Done" })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  await finishWorkout(page);
  await expect(card(page)).toHaveCount(0);

  await finishWorkout(page);
  await expect(card(page)).toContainText("Your three sessions are on this device only.");
  // Ignored, not dismissed: the next summary has none either.
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL((u) => u.pathname === "/app");
  await finishWorkout(page);
  await expect(card(page)).toHaveCount(0);
});

test("the card leads to sign-up and back to the same summary, without the card", async ({ page, context }) => {
  await newGuest(page);
  await finishWorkout(page);
  const summary = new URL(page.url());

  // Offline there is nothing to sign up with.
  await expect(card(page)).toBeVisible();
  await context.setOffline(true);
  await expect(card(page)).toHaveCount(0);
  await context.setOffline(false);

  await card(page).getByRole("link", { name: "Create a free account" }).click();
  await page.waitForURL(/\/signup\?next=/);
  await signUp(page, "keep", { navigate: false, landing: /\/app\/train\/session\?summary=/ });
  expect(page.url()).toBe(summary.href);
  await expect(page.getByRole("heading", { name: "Session done" })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("forgot password answers the same for any address; a bad link says how to get a new one", async ({ page }) => {
  const features = (await (await page.request.get("/api/features")).json()) as { mail?: boolean };
  await page.goto("/login?next=/app/protein");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  const forgot = page.getByRole("link", { name: "Forgot password?" });
  if (!features.mail) {
    await expect(forgot).toHaveCount(0);
    return;
  }
  const known = await signUp(page, "forgot");
  const answers: string[] = [];
  for (const email of [known, uniqueEmail("nobody")]) {
    await page.goto("/login?next=/app/protein");
    await forgot.click();
    await page.waitForURL(/\/forgot-password\?next=/);
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByRole("button", { name: "Email me a link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
    answers.push((await page.getByRole("main").innerText()).replaceAll(email, "<email>"));
  }
  expect(answers[0]).toBe(answers[1]);
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/login" && u.searchParams.get("next") === "/app/protein");
  await forgot.click();
  await expect(page.getByRole("button", { name: "Email me a link" })).toBeVisible();

  await page.goto("/reset-password#token=not-a-real-token");
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("a long enough password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await page.getByRole("link", { name: "Get a new link" }).click();
  await page.waitForURL(/\/forgot-password$/);
  await expect(page.getByRole("button", { name: "Email me a link" })).toBeVisible();
});
