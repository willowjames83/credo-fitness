import type { CollectionName, Collections } from "@/domain/types";
import type { DirtyBatch } from "../sync-support";

/**
 * The sync engine's only door to the network. `fetchTransport()` talks to `POST /api/sync` and
 * Better Auth's `GET /api/auth/get-session`; tests pass a fake.
 */

export interface RecordRef {
  collection: CollectionName;
  id: string;
  updatedAt: number;
}

export interface SyncRequestBody {
  cursor: number;
  changes: DirtyBatch;
  /** The account this device's data belongs to; the server refuses a different session (409). */
  userId?: string;
  /** The server epoch the cursor belongs to (from a previous response). */
  epoch?: string;
}

export interface SyncResponseBody {
  cursor: number;
  changes: { [K in CollectionName]?: Collections[K][] };
  accepted: RecordRef[];
  hasMore: boolean;
  userId: string;
  /** The server database's sync epoch; sent back with the cursor. */
  epoch?: string;
  /**
   * The server had nothing at or beyond our cursor (its database was reset or restored): this
   * page starts from zero, and everything local must be pushed again.
   */
  cursorReset?: boolean;
}

export interface RecordIssue {
  collection: CollectionName;
  id: string | null;
  index: number;
  path: (string | number)[];
  message: string;
}

export type SyncFailure =
  | { kind: "unauthorized" }
  | { kind: "user_mismatch" }
  | { kind: "disabled" }
  | { kind: "invalid_record"; issue: RecordIssue }
  | { kind: "rate_limited"; retryAfterS: number }
  | { kind: "network"; message: string }
  | { kind: "server"; status: number; message: string };

export type SyncResult = { ok: true; body: SyncResponseBody } | ({ ok: false } & SyncFailure);

export interface SessionInfo {
  userId: string;
  email: string;
}

export interface SyncTransport {
  sync(body: SyncRequestBody): Promise<SyncResult>;
  /** The signed-in user, `null` when signed out; throws on network failure. */
  getSession(): Promise<SessionInfo | null>;
}

export function fetchTransport(base = ""): SyncTransport {
  return {
    async sync(body) {
      let res: Response;
      try {
        res = await fetch(`${base}/api/sync`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch (error) {
        return { ok: false, kind: "network", message: (error as Error).message || "Network error" };
      }
      let payload: Record<string, unknown> = {};
      try {
        payload = (await res.json()) as Record<string, unknown>;
      } catch {
        // Non-JSON (proxy error page): handled by status below.
      }
      if (res.ok) return { ok: true, body: payload as unknown as SyncResponseBody };
      const code = payload.error;
      if (res.status === 401) return { ok: false, kind: "unauthorized" };
      if (res.status === 409 && code === "user_mismatch") return { ok: false, kind: "user_mismatch" };
      if (res.status === 503 && code === "accounts_disabled") return { ok: false, kind: "disabled" };
      if (res.status === 429) {
        const retry = Number(payload.retryAfterS ?? res.headers.get("Retry-After") ?? 60);
        return { ok: false, kind: "rate_limited", retryAfterS: Number.isFinite(retry) ? retry : 60 };
      }
      if (res.status === 400 && code === "invalid_record") {
        return { ok: false, kind: "invalid_record", issue: payload as unknown as RecordIssue };
      }
      return {
        ok: false,
        kind: "server",
        status: res.status,
        message: typeof payload.message === "string" ? payload.message : `Server error (${res.status})`,
      };
    },

    async getSession() {
      const res = await fetch(`${base}/api/auth/get-session`, { credentials: "same-origin", cache: "no-store" });
      if (res.status === 503) return null;
      if (!res.ok) throw new Error(`Session check failed (${res.status})`);
      const body = (await res.json()) as { user?: { id?: string; email?: string } } | null;
      if (!body?.user?.id) return null;
      return { userId: body.user.id, email: body.user.email ?? "" };
    },
  };
}
