import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { requireDb, type Database } from "../db";
import { mcpOauthClients, mcpOauthCodes, mcpOauthGrants, mcpOauthTokens, type McpScope } from "../db/schema";
import { mcpAllowed, mcpUpgradeMessage } from "./entitlement";
import { generateSecret, hashSecret, hashesEqual, secretKind, TOKEN_LIMITS } from "./tokens";
import { sameResource, type McpUrls } from "./urls";

/**
 * A small OAuth 2.1 authorization server for MCP clients (the MCP authorization spec,
 * 2025-06-18 / 2025-11-25):
 *
 * - RFC 9728 protected resource metadata and RFC 8414 authorization server metadata.
 * - RFC 7591 dynamic client registration — public clients only (`token_endpoint_auth_method:
 *   none`), redirect URIs restricted to https, loopback http and private-use schemes.
 * - Authorization code grant with mandatory PKCE S256, exact redirect-URI matching (any port for
 *   loopback, RFC 8252 §7.3), RFC 8707 resource indicators bound into every token.
 * - Refresh tokens rotate on every use; presenting a used refresh token revokes the whole grant.
 * - RFC 7009 revocation.
 *
 * Consent happens in the app (`/oauth/authorize`), signed in with the normal Credo session.
 * Scopes: `read` (read tools) and `write` (write tools; implies read). Internally a grant is
 * `read` or `read_write`, the same scopes as personal access tokens.
 */

export const OAUTH_LIFETIMES = {
  codeMs: 10 * 60_000,
  accessMs: 60 * 60_000,
  refreshMs: 30 * 86_400_000,
} as const;

export const OAUTH_SCOPES = ["read", "write"] as const;

/** OAuth scope string → internal scope. Absent/empty asks for everything (the user still chooses). */
export function scopeFromOauth(scope: string | null | undefined): McpScope | null {
  if (!scope || !scope.trim()) return "read_write";
  const parts = new Set(scope.trim().split(/\s+/));
  for (const p of parts) if (!(OAUTH_SCOPES as readonly string[]).includes(p)) return null;
  return parts.has("write") ? "read_write" : "read";
}

export function scopeToOauth(scope: McpScope): string {
  return scope === "read_write" ? "read write" : "read";
}

/** An OAuth error with its RFC 6749 code. */
export class OAuthError extends Error {
  constructor(
    readonly code:
      | "invalid_request"
      | "invalid_client"
      | "invalid_grant"
      | "unauthorized_client"
      | "unsupported_grant_type"
      | "invalid_scope"
      | "invalid_target"
      | "access_denied"
      | "invalid_redirect_uri"
      | "invalid_client_metadata"
      | "server_error",
    readonly description: string,
    readonly status: number = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }

  toJSON() {
    return { error: this.code, error_description: this.description };
  }
}

// ───────────────────────────── metadata ─────────────────────────────

export function protectedResourceMetadata(urls: McpUrls) {
  return {
    resource: urls.resource,
    authorization_servers: [urls.origin],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Credo",
    resource_documentation: `${urls.origin}/app/you/connections`,
  };
}

export function authorizationServerMetadata(urls: McpUrls) {
  return {
    issuer: urls.origin,
    authorization_endpoint: urls.authorize,
    token_endpoint: urls.token,
    registration_endpoint: urls.register,
    revocation_endpoint: urls.revoke,
    scopes_supported: [...OAUTH_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    // RFC 9207: every authorization response (success and error) carries `iss`.
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${urls.origin}/app/you/connections`,
  };
}

// ───────────────────────────── redirect URIs ─────────────────────────────

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const FORBIDDEN_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:", "ftp:", "ws:", "wss:"]);

/** Whether a redirect URI may be registered. Returns the reason when not. */
export function redirectUriProblem(raw: string): string | null {
  if (raw.length > 2_000) return "is too long";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "is not an absolute URL";
  }
  if (url.hash) return "must not contain a fragment";
  if (url.username || url.password) return "must not contain credentials";
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname) ? null : "must use https (http is only allowed for localhost)";
  if (FORBIDDEN_SCHEMES.has(url.protocol)) return "uses a forbidden scheme";
  // Private-use URI schemes for native apps (RFC 8252 §7.1) must be reverse-domain style.
  if (/^[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)+:$/i.test(url.protocol)) return null;
  return "must use https, http on localhost, or a reverse-domain private-use scheme";
}

/** RFC 8252 §7.3: loopback redirects match on everything but the port. Others match exactly. */
export function redirectUriMatches(registered: string, presented: string): boolean {
  if (registered === presented) return true;
  try {
    const a = new URL(registered);
    const b = new URL(presented);
    if (a.protocol !== "http:" || b.protocol !== "http:" || !LOOPBACK_HOSTS.has(a.hostname)) return false;
    return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

// ───────────────────────────── registration (RFC 7591) ─────────────────────────────

/** Unverified clients that never got a grant are forgotten after this long. */
export const UNUSED_CLIENT_TTL_MS = 30 * 86_400_000;

export const DEFAULT_CLIENT_NAME = "MCP client";

/**
 * A client's self-declared name, made safe to show on the consent screen: Unicode-normalised,
 * without control or format characters (bidi overrides, zero-width joiners that disguise a
 * name), whitespace collapsed, at most 60 characters. It is still attacker-controlled text: the
 * consent screen labels it as unverified and shows the redirect host next to it.
 */
export function cleanClientName(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, "")
    .trim();
  const short = [...cleaned].slice(0, 60).join("").trim();
  return short || DEFAULT_CLIENT_NAME;
}

const registrationSchema = z.looseObject({
  redirect_uris: z.array(z.string()).min(1).max(10),
  client_name: z.string().trim().min(1).max(100).optional(),
  client_uri: z.string().max(2_000).optional(),
  grant_types: z.array(z.string()).max(10).optional(),
  response_types: z.array(z.string()).max(10).optional(),
  token_endpoint_auth_method: z.string().max(100).optional(),
  scope: z.string().max(200).optional(),
});

export async function registerClient(body: unknown, now: number = Date.now(), db: Database = requireDb()) {
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new OAuthError("invalid_client_metadata", `Invalid ${issue?.path.join(".") || "metadata"}: ${issue?.message ?? "malformed"}`);
  }
  const meta = parsed.data;
  for (const uri of meta.redirect_uris) {
    const problem = redirectUriProblem(uri);
    if (problem) throw new OAuthError("invalid_redirect_uri", `Redirect URI ${uri.slice(0, 200)} ${problem}.`);
  }
  const grants = meta.grant_types ?? ["authorization_code", "refresh_token"];
  if (!grants.includes("authorization_code") || grants.some((g) => g !== "authorization_code" && g !== "refresh_token")) {
    throw new OAuthError("invalid_client_metadata", "Only the authorization_code and refresh_token grants are supported.");
  }
  if (meta.response_types && meta.response_types.some((r) => r !== "code")) {
    throw new OAuthError("invalid_client_metadata", "Only the code response type is supported.");
  }
  // Confidential-client methods are not offered; register as a public client (PKCE protects the code).
  if (meta.token_endpoint_auth_method && meta.token_endpoint_auth_method !== "none") {
    throw new OAuthError(
      "invalid_client_metadata",
      "Only public clients are supported: use token_endpoint_auth_method \"none\" with PKCE.",
    );
  }
  let clientUri: string | null = null;
  if (meta.client_uri) {
    try {
      const u = new URL(meta.client_uri);
      if (u.protocol === "https:" || u.protocol === "http:") clientUri = u.toString();
    } catch {
      // Ignore an unusable client_uri rather than failing registration.
    }
  }
  const id = `credo_client_${randomUUID().replace(/-/g, "")}`;
  const name = cleanClientName(meta.client_name);
  await db.insert(mcpOauthClients).values({ id, name, clientUri, redirectUris: meta.redirect_uris, createdAt: now });
  // Housekeeping: registration is open, so drop old registrations that never led to a grant.
  await pruneUnusedClients(now, db);
  return {
    client_id: id,
    client_id_issued_at: Math.floor(now / 1000),
    client_name: name,
    ...(clientUri ? { client_uri: clientUri } : {}),
    redirect_uris: meta.redirect_uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

/** Delete clients older than `UNUSED_CLIENT_TTL_MS` that no user ever approved. */
export async function pruneUnusedClients(now: number, db: Database = requireDb()): Promise<number> {
  const rows = await db
    .delete(mcpOauthClients)
    .where(
      and(
        lt(mcpOauthClients.createdAt, now - UNUSED_CLIENT_TTL_MS),
        sql`not exists (select 1 from ${mcpOauthGrants} where ${mcpOauthGrants.clientId} = ${mcpOauthClients.id})`,
      ),
    )
    .returning({ id: mcpOauthClients.id });
  return rows.length;
}

async function getClient(clientId: string, db: Database) {
  if (!clientId || clientId.length > 200) return null;
  const [row] = await db.select().from(mcpOauthClients).where(eq(mcpOauthClients.id, clientId)).limit(1);
  return row ?? null;
}

// ───────────────────────────── authorization request ─────────────────────────────

export interface AuthorizationRequest {
  responseType: string | null;
  clientId: string | null;
  redirectUri: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  state: string | null;
  scope: string | null;
  resource: string | null;
}

export const authorizationRequestSchema = z.object({
  response_type: z.string().max(50).nullish(),
  client_id: z.string().max(200).nullish(),
  redirect_uri: z.string().max(2_000).nullish(),
  code_challenge: z.string().max(200).nullish(),
  code_challenge_method: z.string().max(20).nullish(),
  state: z.string().max(1_000).nullish(),
  scope: z.string().max(200).nullish(),
  resource: z.string().max(2_000).nullish(),
});

export function toAuthorizationRequest(input: z.infer<typeof authorizationRequestSchema>): AuthorizationRequest {
  return {
    responseType: input.response_type ?? null,
    clientId: input.client_id ?? null,
    redirectUri: input.redirect_uri ?? null,
    codeChallenge: input.code_challenge ?? null,
    codeChallengeMethod: input.code_challenge_method ?? null,
    state: input.state ?? null,
    scope: input.scope ?? null,
    resource: input.resource ?? null,
  };
}

/**
 * Outcome of checking an authorization request:
 * - `fatal`: the client or redirect URI cannot be trusted — show the error, never redirect.
 * - `redirect_error`: a registered client and redirect URI, but a bad request. RFC 6749 says to
 *   send the error back to the redirect URI; because registration is open (anyone can register
 *   any https redirect URI), doing that without the user's involvement would make the consent
 *   page an open redirector (RFC 9700 §4.11.2). The consent API therefore shows `message`
 *   instead and never redirects on its own; `redirectTo` is kept for completeness.
 * - `ok`: show the consent screen.
 */
export type CheckedRequest =
  | { kind: "fatal"; error: string }
  | { kind: "redirect_error"; redirectTo: string; message: string }
  | {
      kind: "ok";
      client: { id: string; name: string; clientUri: string | null };
      redirectUri: string;
      requestedScope: McpScope;
      codeChallenge: string;
      state: string | null;
      resource: string;
    };

function withParams(uri: string, params: Record<string, string | null>): string {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== null) url.searchParams.set(k, v);
  return url.toString();
}

export async function checkAuthorizationRequest(
  req: AuthorizationRequest,
  urls: McpUrls,
  db: Database = requireDb(),
): Promise<CheckedRequest> {
  if (!req.clientId) return { kind: "fatal", error: "The request has no client_id." };
  const client = await getClient(req.clientId, db);
  if (!client) return { kind: "fatal", error: "This app is not registered with Credo. Try connecting again from the app." };
  if (!req.redirectUri) return { kind: "fatal", error: "The request has no redirect_uri." };
  const registered = client.redirectUris.find((r) => redirectUriMatches(r, req.redirectUri!));
  if (!registered) return { kind: "fatal", error: "The redirect address does not match what this app registered." };

  const fail = (error: string, description: string): CheckedRequest => ({
    kind: "redirect_error",
    redirectTo: withParams(req.redirectUri!, { error, error_description: description, state: req.state, iss: urls.origin }),
    message: `The app sent an invalid connection request (${description}) Try connecting again from the app; if it keeps happening, the app needs an update.`,
  });
  if (req.responseType !== "code") return fail("unsupported_response_type", "Only response_type=code is supported.");
  if (!req.codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(req.codeChallenge)) {
    return fail("invalid_request", "PKCE is required: send a S256 code_challenge.");
  }
  if (req.codeChallengeMethod !== "S256") return fail("invalid_request", "code_challenge_method must be S256.");
  const requestedScope = scopeFromOauth(req.scope);
  if (!requestedScope) return fail("invalid_scope", "Supported scopes are read and write.");
  if (req.resource && !sameResource(req.resource, urls.resource)) {
    return fail("invalid_target", `This server only issues tokens for ${urls.resource}.`);
  }
  return {
    kind: "ok",
    client: { id: client.id, name: cleanClientName(client.name), clientUri: client.clientUri },
    redirectUri: req.redirectUri,
    requestedScope,
    codeChallenge: req.codeChallenge,
    state: req.state,
    resource: urls.resource,
  };
}

/** The user approved: create the grant and a code, and return where to send the browser. */
export async function approveAuthorization(
  userId: string,
  checked: Extract<CheckedRequest, { kind: "ok" }>,
  scope: McpScope,
  urls: McpUrls,
  now: number = Date.now(),
  db: Database = requireDb(),
): Promise<string> {
  // The user can narrow what the client asked for, never widen it.
  const granted: McpScope = checked.requestedScope === "read" ? "read" : scope;
  const grantId = randomUUID();
  const code = generateSecret("code");
  await db.transaction(async (tx) => {
    await tx.insert(mcpOauthGrants).values({ id: grantId, userId, clientId: checked.client.id, scope: granted, createdAt: now });
    await tx.insert(mcpOauthCodes).values({
      codeHash: hashSecret(code),
      grantId,
      redirectUri: checked.redirectUri,
      codeChallenge: checked.codeChallenge,
      resource: checked.resource,
      expiresAt: now + OAUTH_LIFETIMES.codeMs,
    });
  });
  return withParams(checked.redirectUri, { code, state: checked.state, iss: urls.origin });
}

export function denyAuthorization(checked: Extract<CheckedRequest, { kind: "ok" }>, urls: McpUrls): string {
  return withParams(checked.redirectUri, {
    error: "access_denied",
    error_description: "The user declined to connect Credo.",
    state: checked.state,
    iss: urls.origin,
  });
}

// ───────────────────────────── token endpoint ─────────────────────────────

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/** base64url(SHA-256(verifier)) — RFC 7636 S256. */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

/** Whether `verifier` matches the stored S256 `challenge` (constant-time comparison). */
export function pkceMatches(verifier: string, challenge: string): boolean {
  const a = Buffer.from(pkceChallenge(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function issueTokens(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  grantId: string,
  scope: McpScope,
  resource: string,
  now: number,
): Promise<TokenResponse> {
  const access = generateSecret("access");
  const refresh = generateSecret("refresh");
  await tx.insert(mcpOauthTokens).values([
    { tokenHash: hashSecret(access), grantId, kind: "access", resource, expiresAt: now + OAUTH_LIFETIMES.accessMs },
    { tokenHash: hashSecret(refresh), grantId, kind: "refresh", resource, expiresAt: now + OAUTH_LIFETIMES.refreshMs },
  ]);
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: Math.floor(OAUTH_LIFETIMES.accessMs / 1000),
    refresh_token: refresh,
    scope: scopeToOauth(scope),
  };
}

/** Housekeeping: drop expired tokens and codes of a grant (cheap, runs on each exchange). */
async function prune(tx: Parameters<Parameters<Database["transaction"]>[0]>[0], grantId: string, now: number) {
  await tx.delete(mcpOauthTokens).where(and(eq(mcpOauthTokens.grantId, grantId), lt(mcpOauthTokens.expiresAt, now - 86_400_000)));
  await tx.delete(mcpOauthCodes).where(and(eq(mcpOauthCodes.grantId, grantId), lt(mcpOauthCodes.expiresAt, now)));
}

/** Errors decided inside a transaction are returned (so its writes commit) and thrown after. */
class Failed {
  constructor(readonly error: OAuthError) {}
}
const failed = (error: OAuthError) => new Failed(error);
async function settle(result: Promise<TokenResponse | Failed>): Promise<TokenResponse> {
  const r = await result;
  if (r instanceof Failed) throw r.error;
  return r;
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

export async function exchangeToken(
  params: Record<string, unknown>,
  urls: McpUrls,
  now: number = Date.now(),
  db: Database = requireDb(),
  /** MCP is a Pro feature: no tokens are issued (by code or refresh) to a user without it. */
  allowed: (userId: string) => Promise<boolean> = mcpAllowed,
): Promise<TokenResponse> {
  const notEntitled = () => new OAuthError("invalid_grant", mcpUpgradeMessage(urls.origin));
  const grantType = str(params.grant_type);
  const clientId = str(params.client_id);
  if (!clientId) throw new OAuthError("invalid_client", "client_id is required.", 401);
  const client = await getClient(clientId, db);
  if (!client) throw new OAuthError("invalid_client", "Unknown client.", 401);
  const resource = str(params.resource);
  if (resource && !sameResource(resource, urls.resource)) {
    throw new OAuthError("invalid_target", `This server only issues tokens for ${urls.resource}.`);
  }

  if (grantType === "authorization_code") {
    const code = str(params.code);
    const verifier = str(params.code_verifier);
    const redirectUri = str(params.redirect_uri);
    if (!code || secretKind(code) !== "code") throw new OAuthError("invalid_grant", "The authorization code is invalid.");
    if (!verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
      throw new OAuthError("invalid_request", "code_verifier is required (43–128 characters).");
    }
    return settle(db.transaction(async (tx) => {
      const hash = hashSecret(code);
      const [row] = await tx
        .select({ code: mcpOauthCodes, grant: mcpOauthGrants })
        .from(mcpOauthCodes)
        .innerJoin(mcpOauthGrants, eq(mcpOauthGrants.id, mcpOauthCodes.grantId))
        .where(eq(mcpOauthCodes.codeHash, hash))
        .for("update")
        .limit(1);
      if (!row || !hashesEqual(row.code.codeHash, hash)) return failed(new OAuthError("invalid_grant", "The authorization code is invalid."));
      if (row.code.usedAt !== null) {
        // Replay of a used code: revoke everything it produced (RFC 6749 §4.1.2).
        await tx.update(mcpOauthGrants).set({ revokedAt: now }).where(eq(mcpOauthGrants.id, row.grant.id));
        return failed(new OAuthError("invalid_grant", "The authorization code was already used."));
      }
      await tx.update(mcpOauthCodes).set({ usedAt: now }).where(eq(mcpOauthCodes.codeHash, hash));
      if (row.code.expiresAt <= now) return failed(new OAuthError("invalid_grant", "The authorization code has expired."));
      if (row.grant.clientId !== client.id) return failed(new OAuthError("invalid_grant", "The code was issued to another client."));
      if (row.grant.revokedAt !== null) return failed(new OAuthError("invalid_grant", "This connection was revoked."));
      if (redirectUri !== row.code.redirectUri) return failed(new OAuthError("invalid_grant", "redirect_uri does not match the authorization request."));
      if (!pkceMatches(verifier, row.code.codeChallenge)) return failed(new OAuthError("invalid_grant", "PKCE verification failed."));
      if (!(await allowed(row.grant.userId))) return failed(notEntitled());
      await prune(tx, row.grant.id, now);
      return issueTokens(tx, row.grant.id, row.grant.scope, row.code.resource, now);
    }));
  }

  if (grantType === "refresh_token") {
    const refresh = str(params.refresh_token);
    if (!refresh || secretKind(refresh) !== "refresh") throw new OAuthError("invalid_grant", "The refresh token is invalid.");
    return settle(db.transaction(async (tx) => {
      const hash = hashSecret(refresh);
      const [row] = await tx
        .select({ token: mcpOauthTokens, grant: mcpOauthGrants })
        .from(mcpOauthTokens)
        .innerJoin(mcpOauthGrants, eq(mcpOauthGrants.id, mcpOauthTokens.grantId))
        .where(and(eq(mcpOauthTokens.tokenHash, hash), eq(mcpOauthTokens.kind, "refresh")))
        .for("update")
        .limit(1);
      if (!row || !hashesEqual(row.token.tokenHash, hash)) return failed(new OAuthError("invalid_grant", "The refresh token is invalid."));
      if (row.grant.clientId !== client.id) return failed(new OAuthError("invalid_grant", "The token was issued to another client."));
      if (row.grant.revokedAt !== null) return failed(new OAuthError("invalid_grant", "This connection was revoked."));
      if (row.token.revokedAt !== null) {
        // A rotated-out refresh token came back: assume it leaked and end the connection.
        await tx.update(mcpOauthGrants).set({ revokedAt: now }).where(eq(mcpOauthGrants.id, row.grant.id));
        return failed(new OAuthError("invalid_grant", "The refresh token was already used. Connect again."));
      }
      if (row.token.expiresAt <= now) return failed(new OAuthError("invalid_grant", "The refresh token has expired. Connect again."));
      // A refresh never widens the grant (RFC 6749 §6); the grant's scope is what tokens carry.
      const requested = str(params.scope);
      if (requested) {
        const s = scopeFromOauth(requested);
        if (!s) return failed(new OAuthError("invalid_scope", "Supported scopes are read and write."));
        if (s === "read_write" && row.grant.scope === "read") {
          return failed(new OAuthError("invalid_scope", "This connection is read-only."));
        }
      }
      // Checked before rotating, so the refresh token keeps working once the user upgrades.
      if (!(await allowed(row.grant.userId))) return failed(notEntitled());
      await tx.update(mcpOauthTokens).set({ revokedAt: now }).where(eq(mcpOauthTokens.tokenHash, hash));
      await prune(tx, row.grant.id, now);
      return issueTokens(tx, row.grant.id, row.grant.scope, row.token.resource, now);
    }));
  }

  throw new OAuthError("unsupported_grant_type", "Supported grants are authorization_code and refresh_token.");
}

/** RFC 7009. Unknown tokens are not an error. Revoking a refresh token ends the connection. */
export async function revokeOauthToken(params: Record<string, unknown>, now: number = Date.now(), db: Database = requireDb()) {
  const token = str(params.token);
  if (!token) throw new OAuthError("invalid_request", "token is required.");
  const kind = secretKind(token);
  if (kind !== "access" && kind !== "refresh") return;
  const [row] = await db.select().from(mcpOauthTokens).where(eq(mcpOauthTokens.tokenHash, hashSecret(token))).limit(1);
  if (!row) return;
  const clientId = str(params.client_id);
  if (clientId) {
    const [grant] = await db.select().from(mcpOauthGrants).where(eq(mcpOauthGrants.id, row.grantId)).limit(1);
    if (grant && grant.clientId !== clientId) return;
  }
  if (row.kind === "refresh") {
    await db.update(mcpOauthGrants).set({ revokedAt: now }).where(and(eq(mcpOauthGrants.id, row.grantId), isNull(mcpOauthGrants.revokedAt)));
  } else {
    await db.update(mcpOauthTokens).set({ revokedAt: now }).where(eq(mcpOauthTokens.tokenHash, row.tokenHash));
  }
}

// ───────────────────────────── access-token verification ─────────────────────────────

export interface OauthPrincipal {
  kind: "oauth";
  principal: string;
  grantId: string;
  userId: string;
  scope: McpScope;
  clientName: string;
}

export async function verifyAccessToken(
  secret: string,
  urls: McpUrls,
  now: number = Date.now(),
  db: Database = requireDb(),
): Promise<OauthPrincipal | null> {
  if (secretKind(secret) !== "access") return null;
  const hash = hashSecret(secret);
  const [row] = await db
    .select({ token: mcpOauthTokens, grant: mcpOauthGrants, clientName: mcpOauthClients.name })
    .from(mcpOauthTokens)
    .innerJoin(mcpOauthGrants, eq(mcpOauthGrants.id, mcpOauthTokens.grantId))
    .innerJoin(mcpOauthClients, eq(mcpOauthClients.id, mcpOauthGrants.clientId))
    .where(and(eq(mcpOauthTokens.tokenHash, hash), eq(mcpOauthTokens.kind, "access")))
    .limit(1);
  if (!row || !hashesEqual(row.token.tokenHash, hash)) return null;
  if (row.token.revokedAt !== null || row.grant.revokedAt !== null || row.token.expiresAt <= now) return null;
  // Audience check (RFC 8707): a token minted for another resource is not valid here.
  if (!sameResource(row.token.resource, urls.resource)) return null;
  if (row.grant.lastUsedAt === null || now - row.grant.lastUsedAt >= TOKEN_LIMITS.lastUsedResolutionMs) {
    await db
      .update(mcpOauthGrants)
      .set({ lastUsedAt: now })
      .where(and(eq(mcpOauthGrants.id, row.grant.id), isNull(mcpOauthGrants.revokedAt)));
  }
  return {
    kind: "oauth",
    principal: `oauth:${row.grant.id}`,
    grantId: row.grant.id,
    userId: row.grant.userId,
    scope: row.grant.scope,
    clientName: row.clientName,
  };
}

// ───────────────────────────── connections (for the Connections screen) ─────────────────────────────

export interface OauthConnection {
  id: string;
  clientName: string;
  clientUri: string | null;
  scope: McpScope;
  createdAt: number;
  lastUsedAt: number | null;
}

/** Live OAuth connections of a user, newest first. */
export async function listOauthConnections(userId: string, db: Database = requireDb()): Promise<OauthConnection[]> {
  const rows = await db
    .select({ grant: mcpOauthGrants, client: mcpOauthClients })
    .from(mcpOauthGrants)
    .innerJoin(mcpOauthClients, eq(mcpOauthClients.id, mcpOauthGrants.clientId))
    .where(and(eq(mcpOauthGrants.userId, userId), isNull(mcpOauthGrants.revokedAt)))
    .orderBy(desc(mcpOauthGrants.createdAt));
  if (rows.length === 0) return [];
  // A grant whose consent never turned into tokens (abandoned flow) is not a connection.
  const withTokens = new Set(
    (
      await db
        .select({ grantId: mcpOauthTokens.grantId })
        .from(mcpOauthTokens)
        .where(inArray(mcpOauthTokens.grantId, rows.map((r) => r.grant.id)))
    ).map((r) => r.grantId),
  );
  return rows
    .filter((r) => withTokens.has(r.grant.id))
    .map((r) => ({
      id: r.grant.id,
      clientName: cleanClientName(r.client.name),
      clientUri: r.client.clientUri,
      scope: r.grant.scope,
      createdAt: r.grant.createdAt,
      lastUsedAt: r.grant.lastUsedAt,
    }));
}

export async function revokeOauthConnection(userId: string, grantId: string, now: number = Date.now(), db: Database = requireDb()) {
  const rows = await db
    .update(mcpOauthGrants)
    .set({ revokedAt: now })
    .where(and(eq(mcpOauthGrants.id, grantId), eq(mcpOauthGrants.userId, userId)))
    .returning({ id: mcpOauthGrants.id });
  return rows.length > 0;
}
