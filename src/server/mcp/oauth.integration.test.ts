import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { requireDb } from "../db";
import { mcpOauthClients, mcpOauthGrants, user } from "../db/schema";
import { getAuth } from "../auth";
import { writeRecords } from "../records";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { UNUSED_CLIENT_TTL_MS, pkceChallenge, pruneUnusedClients } from "./oauth";
import { appFetch, MCP_URL, MemoryOAuthProvider, ORIGIN, requestLog, rpc } from "./test/harness";

const reachable = await setupTestDatabase();
afterAll(teardownTestDatabase);

/** Sign up through Better Auth and return the session cookie header. */
async function signUp(email: string): Promise<{ cookie: string; userId: string }> {
  const res = await getAuth()!.api.signUpEmail({
    body: { email, password: "correct-horse-battery", name: "OAuth Tester" },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .join("; ");
  const [row] = await requireDb().select().from(user).where(eq(user.email, email));
  return { cookie, userId: row!.id };
}

/** What the consent screen does: inspect, then approve or deny with the user's session. */
async function consent(authorizationUrl: URL, cookie: string, action: "approve" | "deny", scope?: "read" | "read_write") {
  const request = Object.fromEntries(authorizationUrl.searchParams);
  const post = (body: unknown) =>
    appFetch(`${ORIGIN}/api/mcp/oauth/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify(body),
    });
  const inspected = (await (await post({ action: "inspect", request })).json()) as Record<string, unknown>;
  const decided = await post({ action, request, scope });
  return { inspected, status: decided.status, body: (await decided.json()) as { redirectTo?: string; error?: string } };
}

describe.skipIf(!reachable)("OAuth for MCP clients (SDK client auth flow)", () => {
  let cookie: string;
  let userId: string;

  beforeAll(async () => {
    ({ cookie, userId } = await signUp("oauth-user@test.local"));
    const now = Date.now();
    await writeRecords(userId, {
      profile: [
        {
          id: "me",
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          name: "Olive",
          birthYear: 1990,
          sex: "female",
          heightCm: 170,
          massKg: 62,
          experience: "intermediate",
          goal: "longevity",
          units: { mass: "kg", distance: "km" },
          onboardedAt: now,
        },
      ],
    });
  });

  it("serves discovery metadata", async () => {
    const prm = await (await appFetch(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`)).json();
    expect(prm).toMatchObject({ resource: MCP_URL, authorization_servers: [ORIGIN], scopes_supported: ["read", "write"] });
    const as = await (await appFetch(`${ORIGIN}/.well-known/oauth-authorization-server`)).json();
    expect(as).toMatchObject({
      issuer: ORIGIN,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      registration_endpoint: `${ORIGIN}/api/mcp/oauth/register`,
    });
    const root = await appFetch(`${ORIGIN}/.well-known/oauth-protected-resource`);
    expect(root.status).toBe(200);
    expect(root.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("connects end to end: 401 → discovery → registration → consent → PKCE token → tools, then refreshes", async () => {
    const provider = new MemoryOAuthProvider();
    const newTransport = () => new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: provider, fetch: appFetch });
    requestLog.length = 0;

    const first = new Client({ name: "oauth-test", version: "1.0.0" });
    await expect(first.connect(newTransport())).rejects.toBeInstanceOf(UnauthorizedError);
    expect(requestLog).toEqual(
      expect.arrayContaining([
        "POST /api/mcp",
        "GET /.well-known/oauth-protected-resource/api/mcp",
        "GET /.well-known/oauth-authorization-server",
        "POST /api/mcp/oauth/register",
      ]),
    );
    expect(provider.info?.client_id).toMatch(/^credo_client_/);
    const url = provider.authorizationUrl!;
    expect(url.origin + url.pathname).toBe(`${ORIGIN}/oauth/authorize`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("resource")).toBe(MCP_URL);

    const { inspected, body } = await consent(url, cookie, "approve", "read_write");
    expect(inspected).toMatchObject({ client: { name: "Credo test client" }, redirectHost: "localhost:33418", requestedScope: "read_write" });
    const redirect = new URL(body.redirectTo!);
    expect(redirect.origin + redirect.pathname).toBe("http://localhost:33418/callback");
    expect(redirect.searchParams.get("state")).toBe("test-state-123");
    expect(redirect.searchParams.get("iss")).toBe(ORIGIN);
    const code = redirect.searchParams.get("code")!;

    const transport = newTransport();
    await transport.finishAuth(code);
    expect(provider.saved?.access_token).toMatch(/^credo_oat_/);
    expect(provider.saved?.refresh_token).toMatch(/^credo_ort_/);
    expect(provider.saved?.scope).toBe("read write");

    const client = new Client({ name: "oauth-test", version: "1.0.0" });
    await client.connect(transport);
    const profile = await client.callTool({ name: "get_profile", arguments: {} });
    expect((profile.structuredContent as { profile: { name: string } }).profile.name).toBe("Olive");
    const write = await client.callTool({ name: "log_protein", arguments: { grams: 25 } });
    expect(write.isError).toBeFalsy();
    await client.close();

    // The code is single use: replaying it fails and revokes the connection's tokens.
    const replay = await appFetch(`${ORIGIN}/api/mcp/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        code_verifier: provider.verifier,
        redirect_uri: provider.redirect,
        client_id: provider.info!.client_id,
      }),
    });
    expect(replay.status).toBe(400);
    expect(((await replay.json()) as { error: string }).error).toBe("invalid_grant");
    expect((await rpc(provider.saved!.access_token, "ping")).status).toBe(401);
  }, 30_000);

  it("rotates refresh tokens and revokes the grant on refresh-token reuse", async () => {
    const provider = new MemoryOAuthProvider("http://127.0.0.1:40001/cb");
    const transport = () => new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: provider, fetch: appFetch });
    await expect(new Client({ name: "t", version: "1" }).connect(transport())).rejects.toBeInstanceOf(UnauthorizedError);
    const { body } = await consent(provider.authorizationUrl!, cookie, "approve", "read");
    const t = transport();
    await t.finishAuth(new URL(body.redirectTo!).searchParams.get("code")!);
    const firstRefresh = provider.saved!.refresh_token!;
    expect(provider.saved!.scope).toBe("read");

    const refresh = (token: string) =>
      appFetch(`${ORIGIN}/api/mcp/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token, client_id: provider.info!.client_id }),
      });
    const r1 = await refresh(firstRefresh);
    expect(r1.status).toBe(200);
    const next = (await r1.json()) as { access_token: string; refresh_token: string };
    expect(next.refresh_token).not.toBe(firstRefresh);
    expect((await rpc(next.access_token, "ping")).status).toBe(200);

    // A read grant cannot write.
    const c = new Client({ name: "t", version: "1" });
    await c.connect(
      new StreamableHTTPClientTransport(new URL(MCP_URL), { fetch: appFetch, requestInit: { headers: { Authorization: `Bearer ${next.access_token}` } } }),
    );
    const w = await c.callTool({ name: "log_protein", arguments: { grams: 10 } });
    expect(w.isError).toBe(true);
    await c.close();

    // Reusing the rotated-out refresh token ends the connection.
    expect((await refresh(firstRefresh)).status).toBe(400);
    expect((await rpc(next.access_token, "ping")).status).toBe(401);
    expect((await refresh(next.refresh_token)).status).toBe(400);
  }, 30_000);

  it("rejects bad PKCE, wrong redirect URIs and unsafe registrations", async () => {
    const reg = async (body: unknown) =>
      appFetch(`${ORIGIN}/api/mcp/oauth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    expect((await reg({ redirect_uris: ["http://evil.example/cb"] })).status).toBe(400);
    expect((await reg({ redirect_uris: ["javascript:alert(1)"] })).status).toBe(400);
    expect((await reg({ redirect_uris: ["https://ok.example/cb"], token_endpoint_auth_method: "client_secret_basic" })).status).toBe(400);
    const good = await reg({ redirect_uris: ["https://app.example/callback"], client_name: "Example" });
    expect(good.status).toBe(201);
    const client = (await good.json()) as { client_id: string };

    const verifier = "v".repeat(50);
    const base = {
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: "https://app.example/callback",
      code_challenge: pkceChallenge(verifier),
      code_challenge_method: "S256",
      state: "s",
    };
    // A redirect URI that was not registered is never redirected to.
    const wrong = await consent(new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams({ ...base, redirect_uri: "https://evil.example/cb" })}`), cookie, "approve");
    expect(wrong.inspected.fatal).toBeTruthy();
    expect(wrong.body.redirectTo).toBeUndefined();
    // Missing PKCE from a registered client: shown as an error on Credo, never auto-redirected
    // (open registration makes "registered" redirect URIs untrusted: no open redirector).
    const { code_challenge: _omit, ...noPkce } = base;
    void _omit;
    const np = await consent(new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams(noPkce)}`), cookie, "approve");
    expect(String(np.inspected.fatal)).toMatch(/PKCE/);
    expect(np.inspected.redirectTo).toBeUndefined();
    expect(np.status).toBe(400);
    expect(np.body.redirectTo).toBeUndefined();
    const badMethod = await consent(
      new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams({ ...base, code_challenge_method: "plain" })}`),
      cookie,
      "deny",
    );
    expect(badMethod.inspected.fatal).toBeTruthy();
    expect(badMethod.body.redirectTo).toBeUndefined();
    // The consent screen labels the client as unverified and names where it returns to.
    const shown = await consent(new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams(base)}`), cookie, "deny");
    expect(shown.inspected).toMatchObject({
      client: { name: "Example", verified: false },
      redirectHost: "app.example",
      redirectScheme: "https",
      entitlement: { allowed: true },
    });
    // Deny → access_denied.
    const denied = await consent(new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams(base)}`), cookie, "deny");
    expect(new URL(denied.body.redirectTo!).searchParams.get("error")).toBe("access_denied");
    // Approve without a session → 401.
    const anon = await appFetch(`${ORIGIN}/api/mcp/oauth/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ action: "approve", request: base }),
    });
    expect(anon.status).toBe(401);
    // Cross-site approve → 403.
    const csrf = await appFetch(`${ORIGIN}/api/mcp/oauth/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: cookie },
      body: JSON.stringify({ action: "approve", request: base }),
    });
    expect(csrf.status).toBe(403);

    // Wrong verifier → invalid_grant.
    const ok = await consent(new URL(`${ORIGIN}/oauth/authorize?${new URLSearchParams(base)}`), cookie, "approve");
    const code = new URL(ok.body.redirectTo!).searchParams.get("code")!;
    const bad = await appFetch(`${ORIGIN}/api/mcp/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: "w".repeat(50), redirect_uri: base.redirect_uri, client_id: client.client_id }),
    });
    expect(bad.status).toBe(400);
  });

  it("forgets old registrations that never got a grant, and cleans client names", async () => {
    const reg = async (body: unknown) =>
      (await (
        await appFetch(`${ORIGIN}/api/mcp/oauth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      ).json()) as { client_id: string; client_name: string };
    const named = await reg({ redirect_uris: ["https://phish.example/cb"], client_name: "Cl​aude‮" });
    expect(named.client_name).toBe("Claude");
    const db = requireDb();
    await db.update(mcpOauthClients).set({ createdAt: Date.now() - UNUSED_CLIENT_TTL_MS - 1 }).where(eq(mcpOauthClients.id, named.client_id));
    expect(await pruneUnusedClients(Date.now())).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(mcpOauthClients).where(eq(mcpOauthClients.id, named.client_id))).toHaveLength(0);
    // A client a user approved is kept however old it is.
    const [kept] = await db
      .select({ id: mcpOauthGrants.clientId })
      .from(mcpOauthGrants)
      .limit(1);
    expect(kept).toBeTruthy();
    await db.update(mcpOauthClients).set({ createdAt: 0 }).where(eq(mcpOauthClients.id, kept!.id));
    await pruneUnusedClients(Date.now());
    expect(await db.select().from(mcpOauthClients).where(eq(mcpOauthClients.id, kept!.id))).toHaveLength(1);
  });

  it("lists and revokes OAuth connections from the Connections API", async () => {
    const provider = new MemoryOAuthProvider("http://localhost:40002/cb");
    const transport = () => new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: provider, fetch: appFetch });
    await expect(new Client({ name: "t", version: "1" }).connect(transport())).rejects.toBeInstanceOf(UnauthorizedError);
    const { body: approved } = await consent(provider.authorizationUrl!, cookie, "approve", "read_write");
    await transport().finishAuth(new URL(approved.redirectTo!).searchParams.get("code")!);
    const access = provider.saved!.access_token;
    expect((await rpc(access, "ping")).status).toBe(200);

    const list = await appFetch(`${ORIGIN}/api/mcp/tokens`, { headers: { Cookie: cookie } });
    const body = (await list.json()) as { connections: Array<{ id: string; clientName: string }> };
    expect(body.connections.length).toBeGreaterThan(0);
    const grant = body.connections[0]!;
    const del = await appFetch(`${ORIGIN}/api/mcp/oauth/connections/${grant.id}`, { method: "DELETE", headers: { Cookie: cookie, Origin: ORIGIN } });
    expect(del.status).toBe(200);
    const [row] = await requireDb().select().from(mcpOauthGrants).where(eq(mcpOauthGrants.id, grant.id));
    expect(row!.revokedAt).toEqual(expect.any(Number));
    expect((await rpc(access, "ping")).status).toBe(401);
  });
});
