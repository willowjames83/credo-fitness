import { getIP } from "@better-auth/core/utils/ip";
import { getEnv, type ServerEnv } from "./env";

/**
 * The client's IP address, for rate limiting only (never for authorization).
 *
 * The leftmost `X-Forwarded-For` entry is whatever the client sent, so it is never trusted on
 * its own. The rule is the same one Better Auth applies to its own limiter (both read this
 * configuration, so sign-in limits and Credo's limits key on the same address):
 *
 * - `CREDO_CLIENT_IP_HEADERS` (default `x-forwarded-for`): the headers to read, in order. Set it
 *   to the header your platform writes and clients cannot forge, e.g. `x-real-ip` or
 *   `x-vercel-forwarded-for` on Vercel, `cf-connecting-ip` behind Cloudflare, `fly-client-ip`
 *   on Fly.io.
 * - `CREDO_TRUSTED_PROXIES` (default none): IPs/CIDRs of your own proxies that *append* to
 *   `X-Forwarded-For` (nginx, a load balancer). The chain is then read from the right, skipping
 *   them; the first untrusted hop is the client.
 * - Without trusted proxies, a header is used only when it holds exactly one address (what
 *   Vercel and most edge platforms send). A forged multi-entry chain resolves to no address.
 *
 * Requests without a resolvable address share one `unknown` bucket per limiter (stricter, never
 * looser). Outside production Better Auth falls back to 127.0.0.1.
 */

export interface IpConfig {
  ipAddressHeaders: string[];
  trustedProxies: string[];
}

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export function ipConfig(env: ServerEnv = getEnv()): IpConfig {
  const headers = list(env.CREDO_CLIENT_IP_HEADERS).map((h) => h.toLowerCase());
  return {
    ipAddressHeaders: headers.length > 0 ? headers : ["x-forwarded-for"],
    trustedProxies: list(env.CREDO_TRUSTED_PROXIES),
  };
}

/** The resolved client address, or `"unknown"`. */
export function clientIp(request: Request | Headers, env: ServerEnv = getEnv()): string {
  const headers = request instanceof Headers ? request : request.headers;
  const config = ipConfig(env);
  const ip = getIP(headers, { advanced: { ipAddress: config } });
  return ip ?? "unknown";
}
