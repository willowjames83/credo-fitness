import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * Connect Claude, end to end against the dev server and dev database: sign up → create a token
 * (shown once) → call the MCP endpoint with it and read the profile → revoke → 401.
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
  const email = `e2e-mcp+${Date.now()}@example.com`;

  // Local data first (passes the onboarding gate), then an account that adopts it.
  await page.goto("/app/dev/seed");
  await page.waitForURL(/\/app$/);
  await page.goto("/app/you/connections");
  await expect(page.getByRole("heading", { name: "Sign in to connect Claude" })).toBeVisible();

  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app$/);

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
