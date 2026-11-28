import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getEnv, isProduction } from "../env";
import { HttpError } from "../http";
import { authenticateMcpRequest } from "./auth";
import { createCredoMcpServer } from "./server";
import { appOrigin, mcpUrls } from "./urls";

/**
 * `/api/mcp` — MCP over Streamable HTTP, stateless: every POST gets a fresh server and transport
 * (no session ids, no affinity, nothing kept in memory between requests), answered with a JSON
 * body (`enableJsonResponse`). There is no server-initiated stream, so GET and DELETE answer 405.
 */

export const MCP_LIMITS = {
  /** Largest JSON-RPC body accepted (a big log_workout is a few KB). */
  maxBodyBytes: 256 * 1024,
} as const;

/** Browser origins that may call the endpoint (DNS-rebinding defence: the spec requires validating Origin). */
export function allowedMcpOrigins(request: Request): Set<string> {
  const origins = new Set<string>([appOrigin(request), "https://claude.ai", "https://claude.com"]);
  const app = getEnv().NEXT_PUBLIC_APP_URL;
  if (app) origins.add(new URL(app).origin);
  return origins;
}

function originAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients (Claude Code, Desktop, servers) send none.
  if (allowedMcpOrigins(request).has(origin)) return true;
  // The MCP Inspector and other local tools during development.
  if (!isProduction()) {
    try {
      const host = new URL(origin).hostname;
      return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    } catch {
      return false;
    }
  }
  return false;
}

function jsonRpcError(status: number, code: number, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

/** Map an HttpError (auth, rate limit, accounts disabled) onto a JSON-RPC-shaped HTTP error. */
function fromHttpError(error: HttpError): Response {
  const message =
    typeof error.details.message === "string"
      ? error.details.message
      : error.code === "rate_limited"
        ? `Too many requests. Retry in ${String(error.details.retryAfterS ?? 60)} s.`
        : error.code;
  return jsonRpcError(error.status, -32001, message, { ...error.headers });
}

function withCors(response: Response, request: Request): Response {
  const origin = request.headers.get("origin");
  if (origin && originAllowed(request)) {
    const headers = new Headers(response.headers);
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version");
    headers.append("Vary", "Origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  return response;
}

export async function handleMcpPost(request: Request): Promise<Response> {
  if (!originAllowed(request)) return jsonRpcError(403, -32000, "Forbidden origin.");
  const urls = mcpUrls(request);
  let principal;
  try {
    principal = await authenticateMcpRequest(request, urls);
  } catch (error) {
    if (error instanceof HttpError) return withCors(fromHttpError(error), request);
    console.error("[credo] MCP auth failed", error);
    return jsonRpcError(500, -32603, "Internal error.");
  }

  const server = createCredoMcpServer(principal, Date.now(), urls.origin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MCP_LIMITS.maxBodyBytes,
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    return withCors(response, request);
  } catch (error) {
    console.error("[credo] MCP request failed", error);
    return jsonRpcError(500, -32603, "Internal error.");
  } finally {
    // JSON responses are complete once handleRequest resolves; nothing outlives the request.
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

/** GET (server-initiated SSE stream) and DELETE (session end) are not offered by a stateless server. */
export function mcpMethodNotAllowed(request: Request): Response {
  if (!originAllowed(request)) return jsonRpcError(403, -32000, "Forbidden origin.");
  return withCors(
    jsonRpcError(405, -32000, "Method not allowed: this server is stateless; send JSON-RPC with POST.", { Allow: "POST, OPTIONS" }),
    request,
  );
}

/** CORS preflight for browser-based MCP clients on an allowed origin. */
export function mcpPreflight(request: Request): Response {
  if (!originAllowed(request) || !request.headers.get("origin")) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": request.headers.get("origin")!,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
      "Access-Control-Max-Age": "600",
      Vary: "Origin",
    },
  });
}
