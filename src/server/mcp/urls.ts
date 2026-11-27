import { getEnv } from "../env";

/**
 * Canonical URLs of the MCP server and its OAuth authorization server.
 *
 * The origin is `NEXT_PUBLIC_APP_URL` when set (production: always set it, so tokens are bound
 * to one stable resource URL), else the request's own origin (local development).
 */

export function appOrigin(request?: Request): string {
  // Read the request first, always: under Cache Components that is what keeps a GET handler
  // dynamic, so metadata reflects the runtime environment rather than the build's.
  const own = request ? new URL(request.url).origin : null;
  const configured = getEnv().NEXT_PUBLIC_APP_URL;
  if (configured) return new URL(configured).origin;
  return own ?? "http://localhost:3000";
}

export interface McpUrls {
  origin: string;
  /** The protected resource (RFC 8707 `resource`, RFC 9728 `resource`). */
  resource: string;
  protectedResourceMetadata: string;
  authorizationServerMetadata: string;
  authorize: string;
  token: string;
  register: string;
  revoke: string;
}

export function mcpUrls(request?: Request): McpUrls {
  const origin = appOrigin(request);
  return {
    origin,
    resource: `${origin}/api/mcp`,
    protectedResourceMetadata: `${origin}/.well-known/oauth-protected-resource/api/mcp`,
    authorizationServerMetadata: `${origin}/.well-known/oauth-authorization-server`,
    authorize: `${origin}/oauth/authorize`,
    token: `${origin}/api/mcp/oauth/token`,
    register: `${origin}/api/mcp/oauth/register`,
    revoke: `${origin}/api/mcp/oauth/revoke`,
  };
}

/** Compare resource indicators loosely on a trailing slash only (`…/api/mcp` = `…/api/mcp/`). */
export function sameResource(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\/+$/, "");
  return norm(a) === norm(b);
}
