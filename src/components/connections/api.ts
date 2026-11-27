/**
 * Client calls for the Connections screen (`/api/mcp/tokens`, `/api/mcp/oauth/connections`).
 * Every call resolves to `{ ok: true, … }` or `{ ok: false, error, status }`; nothing throws.
 */

export type Scope = "read" | "read_write";

export interface TokenSummary {
  id: string;
  name: string;
  hint: string;
  scope: Scope;
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
  revokedAt: number | null;
}

export interface OauthConnection {
  id: string;
  clientName: string;
  clientUri: string | null;
  scope: Scope;
  createdAt: number;
  lastUsedAt: number | null;
}

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

const NETWORK = "Can't reach Credo right now. Check your connection and try again.";

async function request<T>(path: string, init: RequestInit = {}): Promise<Result<{ data: T }>> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: init.body ? { "Content-Type": "application/json", ...init.headers } : init.headers,
    });
  } catch {
    return { ok: false, error: NETWORK, status: 0 };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // empty
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; message?: string; retryAfterS?: number };
    const error =
      res.status === 401
        ? "Your session has ended. Sign in again."
        : res.status === 429
          ? `Too many attempts. Try again in ${b.retryAfterS ?? 60} seconds.`
          : res.status === 503
            ? "Accounts aren't available on this server."
            : (b.message ?? "Something went wrong. Try again.");
    return { ok: false, error, status: res.status };
  }
  return { ok: true, data: body as T };
}

export async function listConnections(): Promise<
  Result<{ tokens: TokenSummary[]; connections: OauthConnection[]; mcpAllowed: boolean }>
> {
  const r = await request<{
    tokens: TokenSummary[];
    connections: OauthConnection[];
    mcpAllowed?: boolean;
  }>("/api/mcp/tokens");
  // `mcpAllowed`: the server's answer (MCP access is Pro); older servers did not send it.
  return r.ok
    ? {
        ok: true,
        tokens: r.data.tokens,
        connections: r.data.connections,
        mcpAllowed: r.data.mcpAllowed ?? true,
      }
    : r;
}

export async function createToken(input: {
  name: string;
  scope: Scope;
  expiresInDays: number | null;
}): Promise<Result<{ token: string; summary: TokenSummary }>> {
  const r = await request<{ token: string; summary: TokenSummary }>("/api/mcp/tokens", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return r.ok ? { ok: true, token: r.data.token, summary: r.data.summary } : r;
}

export async function revokeToken(id: string): Promise<Result<object>> {
  const r = await request(`/api/mcp/tokens/${encodeURIComponent(id)}`, { method: "DELETE" });
  return r.ok ? { ok: true } : r;
}

export async function disconnectApp(id: string): Promise<Result<object>> {
  const r = await request(`/api/mcp/oauth/connections/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return r.ok ? { ok: true } : r;
}

/** "just now", "5 min ago", "3 days ago", or a date. */
export function relativeTime(ts: number, now: number = Date.now()): string {
  const s = Math.round((now - ts) / 1000);
  // A few minutes of skew (a clock read before a fresh record was created) still reads as "just now".
  if (s < 0 && s > -300) return "just now";
  if (s < 0) {
    const days = Math.ceil(-s / 86_400);
    return days <= 1 ? "in a day" : `in ${days} days`;
  }
  if (s < 60) return "just now";
  if (s < 3_600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3_600)} h ago`;
  if (s < 30 * 86_400) {
    const d = Math.round(s / 86_400);
    return d === 1 ? "yesterday" : `${d} days ago`;
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(ts);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
