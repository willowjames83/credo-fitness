import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { requireDb, type Database } from "../db";
import { mcpTokens, type McpScope } from "../db/schema";

/**
 * Bearer secrets for the MCP endpoint.
 *
 * Every secret is `<prefix><43 chars of base64url>` = 256 bits of randomness. Only its SHA-256
 * (hex) is stored, so a database leak does not leak usable tokens; lookups go by hash and the
 * stored hash is compared again in constant time.
 *
 *   credo_pat_…  personal access token (You → Connections)
 *   credo_oat_…  OAuth access token (1 hour)
 *   credo_ort_…  OAuth refresh token (30 days, rotated on use)
 *   credo_oac_…  OAuth authorization code (10 minutes, single use)
 */

export const TOKEN_PREFIX = {
  pat: "credo_pat_",
  access: "credo_oat_",
  refresh: "credo_ort_",
  code: "credo_oac_",
} as const;

export type TokenKind = keyof typeof TOKEN_PREFIX;

const BODY = /^[A-Za-z0-9_-]{43}$/;

export const MCP_SCOPES = ["read", "read_write"] as const satisfies readonly McpScope[];

export function isMcpScope(value: unknown): value is McpScope {
  return value === "read" || value === "read_write";
}

/** Whether a principal with `granted` may use something that needs `required`. */
export function scopeAllows(granted: McpScope, required: McpScope): boolean {
  return required === "read" || granted === "read_write";
}

/** A fresh secret of the given kind. */
export function generateSecret(kind: TokenKind): string {
  return TOKEN_PREFIX[kind] + randomBytes(32).toString("base64url");
}

/** The kind of a well-formed secret, or null for anything else (wrong prefix, length, alphabet). */
export function secretKind(secret: string): TokenKind | null {
  for (const [kind, prefix] of Object.entries(TOKEN_PREFIX) as [TokenKind, string][]) {
    if (secret.startsWith(prefix)) return BODY.test(secret.slice(prefix.length)) ? kind : null;
  }
  return null;
}

/** Hex SHA-256. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

/** Constant-time equality of two hex digests. */
export function hashesEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/**
 * The secret from an `Authorization: Bearer …` header, or null when the header is absent or
 * not a bearer credential. The scheme is case-insensitive (RFC 9110).
 */
export function bearerFrom(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer[ \t]+([^\s]+)[ \t]*$/i.exec(header);
  return match ? match[1]! : null;
}

// ───────────────────────────── personal access tokens ─────────────────────────────

export const TOKEN_LIMITS = {
  /** Live (not revoked, not expired) tokens per user. */
  maxActivePerUser: 20,
  nameMax: 60,
  maxExpiryDays: 365,
  /** `last_used_at` is written at most this often per token. */
  lastUsedResolutionMs: 5 * 60_000,
} as const;

export interface TokenSummary {
  id: string;
  name: string;
  hint: string;
  scope: McpScope;
  createdAt: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
  revokedAt: number | null;
}

export class TokenLimitError extends Error {
  constructor() {
    super(`You can have at most ${TOKEN_LIMITS.maxActivePerUser} active tokens. Revoke one first.`);
    this.name = "TokenLimitError";
  }
}

function summary(row: typeof mcpTokens.$inferSelect): TokenSummary {
  return {
    id: row.id,
    name: row.name,
    hint: row.hint,
    scope: row.scope,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

/** Create a token. The secret is returned once and never again. */
export async function createToken(
  userId: string,
  input: { name: string; scope: McpScope; expiresAt: number | null },
  now: number = Date.now(),
  db: Database = requireDb(),
): Promise<{ token: string; summary: TokenSummary }> {
  const active = await listTokens(userId, now, db);
  if (active.filter((t) => t.revokedAt === null && (t.expiresAt === null || t.expiresAt > now)).length >= TOKEN_LIMITS.maxActivePerUser) {
    throw new TokenLimitError();
  }
  const token = generateSecret("pat");
  const [row] = await db
    .insert(mcpTokens)
    .values({
      id: randomUUID(),
      userId,
      name: input.name,
      tokenHash: hashSecret(token),
      hint: token.slice(-4),
      scope: input.scope,
      createdAt: now,
      expiresAt: input.expiresAt,
    })
    .returning();
  return { token, summary: summary(row!) };
}

/**
 * The user's tokens, newest first: live ones plus those revoked or expired in the last 30 days
 * (so the list explains why a client stopped working, then forgets).
 */
export async function listTokens(userId: string, now: number = Date.now(), db: Database = requireDb()): Promise<TokenSummary[]> {
  const cutoff = now - 30 * 86_400_000;
  const rows = await db.select().from(mcpTokens).where(eq(mcpTokens.userId, userId)).orderBy(desc(mcpTokens.createdAt));
  return rows
    .map(summary)
    .filter((t) => (t.revokedAt === null || t.revokedAt > cutoff) && (t.expiresAt === null || t.expiresAt > cutoff));
}

/** Revoke one of the user's tokens. False when it does not exist (or is not theirs). */
export async function revokeToken(userId: string, tokenId: string, now: number = Date.now(), db: Database = requireDb()): Promise<boolean> {
  const rows = await db
    .update(mcpTokens)
    .set({ revokedAt: now })
    .where(and(eq(mcpTokens.id, tokenId), eq(mcpTokens.userId, userId), isNull(mcpTokens.revokedAt)))
    .returning({ id: mcpTokens.id });
  if (rows.length > 0) return true;
  // Already revoked counts as success for the owner; anyone else's id is "not found".
  const existing = await db
    .select({ id: mcpTokens.id })
    .from(mcpTokens)
    .where(and(eq(mcpTokens.id, tokenId), eq(mcpTokens.userId, userId)))
    .limit(1);
  return existing.length > 0;
}

export interface PatPrincipal {
  kind: "pat";
  /** Stable id used for rate limiting and the write marker. */
  principal: string;
  tokenId: string;
  userId: string;
  scope: McpScope;
}

/** Resolve a personal access token to its principal, or null (unknown, revoked, expired). */
export async function verifyPat(secret: string, now: number = Date.now(), db: Database = requireDb()): Promise<PatPrincipal | null> {
  if (secretKind(secret) !== "pat") return null;
  const hash = hashSecret(secret);
  const [row] = await db.select().from(mcpTokens).where(eq(mcpTokens.tokenHash, hash)).limit(1);
  if (!row || !hashesEqual(row.tokenHash, hash)) return null;
  if (row.revokedAt !== null) return null;
  if (row.expiresAt !== null && row.expiresAt <= now) return null;
  if (row.lastUsedAt === null || now - row.lastUsedAt >= TOKEN_LIMITS.lastUsedResolutionMs) {
    // Coarse and conditional, so concurrent calls do not all write.
    await db
      .update(mcpTokens)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(mcpTokens.id, row.id),
          or(isNull(mcpTokens.lastUsedAt), lt(mcpTokens.lastUsedAt, now - TOKEN_LIMITS.lastUsedResolutionMs)),
        ),
      );
  }
  return { kind: "pat", principal: `pat:${row.id}`, tokenId: row.id, userId: row.userId, scope: row.scope };
}
