import { and, asc, count, eq, gt, lte, sql } from "drizzle-orm";
import { requireDb, type Database } from "../db";
import { coachUsage } from "../db/schema";

/**
 * Rolling 24-hour quotas for AI requests, per user, stored in Postgres so they hold across
 * serverless instances. Each counted request is a row; a check counts the rows in the window.
 * Writers for one user and kind are serialised with a transaction-scoped advisory lock, so two
 * concurrent requests cannot both take the last slot.
 */

export type QuotaKind = "coach" | "plan";

export const QUOTAS: Record<QuotaKind, { max: number; windowMs: number }> = {
  /** Coach messages sent by the user. */
  coach: { max: 50, windowMs: 24 * 3_600_000 },
  /** Plan generations (each may make two model calls). */
  plan: { max: 6, windowMs: 24 * 3_600_000 },
};

export interface QuotaState {
  kind: QuotaKind;
  limit: number;
  used: number;
  remaining: number;
  /** When the oldest counted request leaves the window (epoch ms), or null when nothing is used. */
  resetAt: number | null;
}

export class QuotaExceededError extends Error {
  constructor(readonly state: QuotaState) {
    super("quota exceeded");
    this.name = "QuotaExceededError";
  }
}

async function stateIn(db: Pick<Database, "select">, userId: string, kind: QuotaKind, now: number): Promise<QuotaState> {
  const { max, windowMs } = QUOTAS[kind];
  const since = now - windowMs;
  const where = and(eq(coachUsage.userId, userId), eq(coachUsage.kind, kind), gt(coachUsage.createdAt, since));
  const [row] = await db.select({ n: count() }).from(coachUsage).where(where);
  const used = Number(row?.n ?? 0);
  let resetAt: number | null = null;
  if (used > 0) {
    const [oldest] = await db
      .select({ at: coachUsage.createdAt })
      .from(coachUsage)
      .where(where)
      .orderBy(asc(coachUsage.createdAt))
      .limit(1);
    resetAt = oldest ? Number(oldest.at) + windowMs : null;
  }
  return { kind, limit: max, used, remaining: Math.max(0, max - used), resetAt };
}

export async function readQuota(userId: string, kind: QuotaKind, now = Date.now(), db: Database = requireDb()): Promise<QuotaState> {
  return stateIn(db, userId, kind, now);
}

/**
 * Take one slot. Returns the state after taking it and the row id (for `refundQuota`), or
 * throws `QuotaExceededError` with the current state when none is left.
 */
export async function consumeQuota(
  userId: string,
  kind: QuotaKind,
  now = Date.now(),
  db: Database = requireDb(),
): Promise<{ state: QuotaState; usageId: number }> {
  const { windowMs } = QUOTAS[kind];
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`credo:quota:${kind}:${userId}`}))`);
    // Prune this user's expired rows (keeps the table small; the window check does not need it).
    await tx
      .delete(coachUsage)
      .where(and(eq(coachUsage.userId, userId), eq(coachUsage.kind, kind), lte(coachUsage.createdAt, now - windowMs)));
    const before = await stateIn(tx, userId, kind, now);
    if (before.remaining <= 0) throw new QuotaExceededError(before);
    const [row] = await tx.insert(coachUsage).values({ userId, kind, createdAt: now }).returning({ id: coachUsage.id });
    return {
      usageId: Number(row!.id),
      state: {
        ...before,
        used: before.used + 1,
        remaining: before.remaining - 1,
        resetAt: before.resetAt ?? now + windowMs,
      },
    };
  });
}

/** Give a slot back (the request failed before the user got anything). */
export async function refundQuota(userId: string, usageId: number, db: Database = requireDb()): Promise<void> {
  await db.delete(coachUsage).where(and(eq(coachUsage.id, usageId), eq(coachUsage.userId, userId)));
}

/** Headers that tell the UI where the user stands. */
export function quotaHeaders(state: QuotaState): Record<string, string> {
  return {
    "X-Credo-Quota-Limit": String(state.limit),
    "X-Credo-Quota-Remaining": String(state.remaining),
    ...(state.resetAt ? { "X-Credo-Quota-Reset": String(state.resetAt) } : {}),
  };
}
