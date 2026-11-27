import { getFeatures } from "../env";
import { HttpError } from "../http";
import { checkRateLimit } from "../rate-limit";
import { OAuthError } from "./oauth";

/**
 * HTTP plumbing for the OAuth endpoints: they are called cross-origin by MCP clients (some in a
 * browser), carry no cookies, and answer RFC 6749-shaped JSON errors.
 */

export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "600",
} as const;

export function oauthJson(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...OAUTH_CORS,
      ...extra,
    },
  });
}

export function oauthPreflight(): Response {
  return new Response(null, { status: 204, headers: OAUTH_CORS });
}

/** Read a form-encoded (RFC 6749) or JSON body of at most `maxBytes`. */
export async function readOauthBody(request: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  const declared = Number(request.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) throw new OAuthError("invalid_request", "Request body too large.", 413);
  const text = await request.text();
  if (text.length > maxBytes) throw new OAuthError("invalid_request", "Request body too large.", 413);
  if (type.startsWith("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
  if (type.startsWith("application/json")) {
    try {
      const v = JSON.parse(text) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      // fall through
    }
    throw new OAuthError("invalid_request", "Body is not a JSON object.");
  }
  throw new OAuthError("invalid_request", "Use application/x-www-form-urlencoded or application/json.", 415);
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

/** Per-IP fixed-window limit for unauthenticated OAuth endpoints. */
export async function limitByIp(request: Request, name: string, max: number, windowMs: number): Promise<void> {
  const r = await checkRateLimit(`oauth:${name}:${clientIp(request)}`, { max, windowMs });
  if (!r.allowed) throw new OAuthError("invalid_request", `Too many requests. Retry in ${r.retryAfterS} s.`, 429);
}

/** Run an OAuth endpoint: OAuthError → its JSON; accounts off → 503; anything else → server_error. */
export async function handleOauth(fn: () => Promise<Response>): Promise<Response> {
  try {
    if (!getFeatures().accounts) {
      return oauthJson({ error: "temporarily_unavailable", error_description: "Accounts are not configured on this server." }, 503);
    }
    return await fn();
  } catch (error) {
    if (error instanceof OAuthError) {
      return oauthJson(error.toJSON(), error.status, error.status === 401 ? { "WWW-Authenticate": 'Basic realm="credo"' } : {});
    }
    if (error instanceof HttpError) return oauthJson({ error: error.code }, error.status, error.headers);
    console.error("[credo] OAuth endpoint failed", error);
    return oauthJson({ error: "server_error", error_description: "Unexpected error." }, 500);
  }
}
