import type { McpScope } from "../db/schema";
import { getFeatures } from "../env";
import { HttpError, accountsDisabled } from "../http";
import { enforceRateLimit, type RateLimitRule } from "../rate-limit";
import { verifyAccessToken } from "./oauth";
import { bearerFrom, secretKind, verifyPat } from "./tokens";
import type { McpUrls } from "./urls";

/**
 * Who is calling `/api/mcp`. The user id comes only from the bearer token — no tool takes a
 * user parameter, and every read and write is scoped to `userId`.
 */
export interface McpPrincipal {
  kind: "pat" | "oauth";
  /** `pat:<token id>` or `oauth:<grant id>`: the rate-limit key and the write marker. */
  principal: string;
  userId: string;
  scope: McpScope;
  /** "Personal access token" or the OAuth client's name. */
  label: string;
}

export const MCP_RATE_LIMIT: RateLimitRule = { windowMs: 60_000, max: 120 };

/** A 401 that tells the client how to authenticate (RFC 6750 §3, RFC 9728 §5.1). */
export function unauthorized(urls: McpUrls, error?: { code: "invalid_token" | "invalid_request"; description: string }): HttpError {
  const params = [`resource_metadata="${urls.protectedResourceMetadata}"`, `scope="read write"`];
  if (error) params.push(`error="${error.code}"`, `error_description="${error.description.replace(/"/g, "'")}"`);
  return new HttpError(
    401,
    "unauthorized",
    {
      message: error
        ? error.description
        : "Connect with a Credo personal access token (Authorization: Bearer credo_pat_…) or OAuth.",
    },
    { "WWW-Authenticate": `Bearer realm="credo", ${params.join(", ")}` },
  );
}

/**
 * Authenticate a request: 503 when accounts are disabled, 401 (with `WWW-Authenticate`) for a
 * missing, malformed, unknown, revoked or expired token, 429 over the per-token rate limit.
 */
export async function authenticateMcpRequest(request: Request, urls: McpUrls, now: number = Date.now()): Promise<McpPrincipal> {
  if (!getFeatures().accounts) throw accountsDisabled();
  const header = request.headers.get("authorization");
  const secret = bearerFrom(header);
  if (!secret) {
    throw unauthorized(urls, header ? { code: "invalid_request", description: "Use the Bearer authorization scheme." } : undefined);
  }
  const kind = secretKind(secret);
  let principal: McpPrincipal | null = null;
  if (kind === "pat") {
    const p = await verifyPat(secret, now);
    if (p) principal = { kind: "pat", principal: p.principal, userId: p.userId, scope: p.scope, label: "Personal access token" };
  } else if (kind === "access") {
    const p = await verifyAccessToken(secret, urls, now);
    if (p) principal = { kind: "oauth", principal: p.principal, userId: p.userId, scope: p.scope, label: p.clientName };
  }
  if (!principal) {
    throw unauthorized(urls, { code: "invalid_token", description: "The token is invalid, expired or revoked." });
  }
  await enforceRateLimit(`mcp:${principal.principal}`, MCP_RATE_LIMIT);
  await assertMcpAllowed(principal.userId);
  return principal;
}

/**
 * Entitlement gate for MCP access (a Pro feature in the plan). Always allows for now; the
 * payments work plugs the `can("mcp")` check in here (async, so it can read the entitlement table). Throw an `HttpError` 403 to refuse.
 */
export async function assertMcpAllowed(userId: string): Promise<void> {
  void userId;
}
