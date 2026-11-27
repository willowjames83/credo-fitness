import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { requireDb } from "../../db";
import { user } from "../../db/schema";

/**
 * Integration harness: an in-process `fetch` that routes URLs on the test origin to the real
 * Next route handlers, so the MCP SDK client (Streamable HTTP + OAuth) runs against exactly the
 * code that serves production, without a server.
 */

export const ORIGIN = "http://localhost:3202";
export const MCP_URL = `${ORIGIN}/api/mcp`;

type Handler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
type RouteModule = Partial<Record<"GET" | "POST" | "DELETE" | "OPTIONS", Handler>>;

const ROUTES: Array<{ pattern: RegExp; load: () => Promise<RouteModule>; params?: string[] }> = [
  { pattern: /^\/api\/mcp$/, load: () => import("@/app/api/mcp/route") as Promise<RouteModule> },
  { pattern: /^\/api\/mcp\/oauth\/register$/, load: () => import("@/app/api/mcp/oauth/register/route") as Promise<RouteModule> },
  { pattern: /^\/api\/mcp\/oauth\/token$/, load: () => import("@/app/api/mcp/oauth/token/route") as Promise<RouteModule> },
  { pattern: /^\/api\/mcp\/oauth\/revoke$/, load: () => import("@/app/api/mcp/oauth/revoke/route") as Promise<RouteModule> },
  { pattern: /^\/api\/mcp\/oauth\/authorize$/, load: () => import("@/app/api/mcp/oauth/authorize/route") as Promise<RouteModule> },
  {
    pattern: /^\/api\/mcp\/oauth\/connections\/([^/]+)$/,
    params: ["id"],
    load: () => import("@/app/api/mcp/oauth/connections/[id]/route") as unknown as Promise<RouteModule>,
  },
  { pattern: /^\/api\/mcp\/tokens$/, load: () => import("@/app/api/mcp/tokens/route") as Promise<RouteModule> },
  { pattern: /^\/api\/mcp\/tokens\/([^/]+)$/, params: ["id"], load: () => import("@/app/api/mcp/tokens/[id]/route") as unknown as Promise<RouteModule> },
  { pattern: /^\/api\/sync$/, load: () => import("@/app/api/sync/route") as Promise<RouteModule> },
  {
    pattern: /^\/\.well-known\/oauth-protected-resource\/api\/mcp$/,
    load: () => import("@/app/.well-known/oauth-protected-resource/api/mcp/route") as Promise<RouteModule>,
  },
  {
    pattern: /^\/\.well-known\/oauth-protected-resource$/,
    load: () => import("@/app/.well-known/oauth-protected-resource/route") as Promise<RouteModule>,
  },
  {
    pattern: /^\/\.well-known\/oauth-authorization-server$/,
    load: () => import("@/app/.well-known/oauth-authorization-server/route") as Promise<RouteModule>,
  },
];

/** Every request the fake network saw (method + path), for assertions on the OAuth dance. */
export const requestLog: string[] = [];

export async function appFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? new Request(input, init) : new Request(String(input), init);
  const url = new URL(request.url);
  requestLog.push(`${request.method} ${url.pathname}`);
  if (url.origin !== ORIGIN) return new Response("not found", { status: 404 });
  for (const route of ROUTES) {
    const m = route.pattern.exec(url.pathname);
    if (!m) continue;
    const mod = await route.load();
    const handler = mod[request.method as keyof RouteModule];
    if (!handler) return new Response(null, { status: 405 });
    const params: Record<string, string> = {};
    route.params?.forEach((name, i) => (params[name] = decodeURIComponent(m[i + 1]!)));
    return handler(request, { params: Promise.resolve(params) });
  }
  return new Response("not found", { status: 404 });
}

export async function createUser(email?: string): Promise<string> {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: email ?? `${id}@test.local`, updatedAt: new Date() });
  return id;
}

/** A connected SDK client using a bearer token. */
export async function connectWithToken(token: string): Promise<Client> {
  const client = new Client({ name: "credo-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    fetch: appFetch,
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

/** Raw JSON-RPC over POST, as a non-SDK client would send it. */
export async function rpc(
  token: string | null,
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<{ status: number; body: unknown; headers: Headers }> {
  const res = await appFetch(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep text
  }
  return { status: res.status, body, headers: res.headers };
}

/** In-memory OAuth client provider for the SDK's OAuth flow. */
export class MemoryOAuthProvider implements OAuthClientProvider {
  info: Parameters<NonNullable<OAuthClientProvider["saveClientInformation"]>>[0] | undefined;
  saved: Parameters<OAuthClientProvider["saveTokens"]>[0] | undefined;
  verifier = "";
  authorizationUrl: URL | null = null;

  constructor(readonly redirect = "http://localhost:33418/callback") {}

  get redirectUrl() {
    return this.redirect;
  }
  get clientMetadata() {
    return {
      client_name: "Credo test client",
      redirect_uris: [this.redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }
  clientInformation() {
    return this.info;
  }
  saveClientInformation(info: NonNullable<MemoryOAuthProvider["info"]>) {
    this.info = info;
  }
  tokens() {
    return this.saved;
  }
  saveTokens(tokens: NonNullable<MemoryOAuthProvider["saved"]>) {
    this.saved = tokens;
  }
  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }
  saveCodeVerifier(v: string) {
    this.verifier = v;
  }
  codeVerifier() {
    return this.verifier;
  }
  state() {
    return "test-state-123";
  }
}
