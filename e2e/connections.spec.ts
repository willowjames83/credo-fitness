import type { APIRequestContext } from "@playwright/test";
import { OAUTH_REDIRECT, expect, oauthConsentUrl, seed, signUp, test } from "./fixtures";

/**
 * Connect Claude, end to end against the dev server and dev database: sign up → create a token
 * (shown once) → call the MCP endpoint with it and read the profile → revoke → 401.
 * Plan: trial (MCP access is Pro).
 */

async function mcp(request: APIRequestContext, token: string, method: string, params: Record<string, unknown> = {}) {
  return request.post("/api/mcp", {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
}

test("create a token, use it from an MCP client, revoke it", async ({ page, request }) => {
  // Local data first (passes the onboarding gate), then an account that adopts it.
  await seed(page, { plan: "trial", next: "/app/you/connections" });
  await expect(page.getByRole("heading", { name: "Sign in to connect Claude" })).toBeVisible();

  await signUp(page, "mcp");

  await page.goto("/app/you/connections");
  await expect(page.getByText("No tokens yet")).toBeVisible();
  await page.getByRole("button", { name: "Create a token" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("E2E client");
  await sheet.getByRole("button", { name: "Create token" }).click();
  await expect(sheet.getByText("This is the only time Credo shows this token")).toBeVisible();
  const token = (await sheet.getByLabel("access token", { exact: true }).innerText()).trim();
  expect(token).toMatch(/^credo_pat_[A-Za-z0-9_-]{43}$/);
  await sheet.getByRole("button", { name: "Done" }).click();
  // The Claude Code setup is one tap from the token list (the token itself is shown only once).
  await page.getByRole("button", { name: "Setup for Claude Code and other clients" }).click();
  const setup = page.getByRole("dialog", { name: "Claude Code and other clients" });
  await expect(setup).toContainText("claude mcp add --transport http credo");
  await expect(setup).not.toContainText(token);
  await page.keyboard.press("Escape");
  await expect(setup).toHaveCount(0);
  await expect(page.getByText("E2E client", { exact: true })).toBeVisible();
  // Shown once: the list only has the last four characters, and the page no longer shows the secret.
  await expect(page.getByText(`…${token.slice(-4)}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText("E2E client", { exact: true })).toBeVisible();
  expect(await page.content()).not.toContain(token);

  // An MCP client (plain JSON-RPC over HTTP) reads the user's own profile.
  const init = await mcp(request, token, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "e2e", version: "1.0.0" },
  });
  expect(init.status()).toBe(200);
  expect((await init.json()).result.serverInfo.name).toBe("credo");
  await expect
    .poll(async () => {
      const res = await mcp(request, token, "tools/call", { name: "get_profile", arguments: {} });
      return (await res.json()).result?.structuredContent?.profile?.name ?? null;
    })
    .toBe("Alex");

  // Revoke with confirmation → the token stops working.
  await page.getByRole("button", { name: "Revoke E2E client" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke token" }).click();
  await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  const after = await mcp(request, token, "tools/list");
  expect(after.status()).toBe(401);
  expect(after.headers()["www-authenticate"]).toContain("resource_metadata=");
});

test("the OAuth consent screen: details on tap, cancel, then allow read-only", async ({ page }) => {
  await seed(page, { plan: "trial" });
  const email = await signUp(page, "oauth");
  // The redirect target is the client's own loopback server: answer it here and read the result.
  const returned: URL[] = [];
  await page.route(`${OAUTH_REDIRECT}**`, async (route) => {
    returned.push(new URL(route.request().url()));
    await route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Client</title><main>Back in the client</main>" });
  });

  const url = await oauthConsentUrl(page);
  await page.goto(url);
  const signIn = page.getByRole("heading", { name: "Sign in to connect" });
  const allow = page.getByRole("heading", { name: "Allow E2E Desk Client?" });
  await expect(signIn.or(allow)).toBeVisible();
  if (await signIn.isVisible()) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("e2e-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(allow).toBeVisible();
  await expect(page.getByText("Unverified app")).toBeVisible();
  await expect(page.getByText("Log sessions and change your programs.")).toBeVisible();

  // Details: one disclosure, closed until tapped.
  const details = page.getByRole("button", { name: "Details" });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText(/^Never: your password/)).toHaveCount(0);
  await details.click();
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/^Write: log workouts/)).toBeVisible();
  await expect(page.getByText(/^Never: your password/)).toBeVisible();

  // Cancel tells the app "no".
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Back in the client")).toBeVisible();
  expect(returned.at(-1)?.searchParams.get("error")).toBe("access_denied");
  expect(returned.at(-1)?.searchParams.get("state")).toBe("e2e-state");

  // Again, read-only this time, and allow: the app gets a code.
  await page.goto(url);
  await expect(allow).toBeVisible();
  await page.getByRole("radio", { name: "Read only" }).click();
  await expect(page.getByText("Log sessions and change your programs.")).toHaveCount(0);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByText("Back in the client")).toBeVisible();
  expect(returned.at(-1)?.searchParams.get("code")).toBeTruthy();
  expect(returned.at(-1)?.searchParams.get("state")).toBe("e2e-state");
});
