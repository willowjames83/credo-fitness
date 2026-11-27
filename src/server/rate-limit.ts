import { sql } from "drizzle-orm";
import { requireDb, type Database } from "./db";
import { HttpError } from "./http";

/**
 * Fixed-window rate limiting backed by Postgres (the `rate_limit` table Better Auth also uses,
 * under an `app:` key prefix), so limits hold across serverless instances. One atomic upsert per
 * check.
 */

export interface RateLimitRule {
  /** Window length in ms. */
  windowMs: number;
  /** Requests allowed per window. */
  max: number;
}

export const RATE_LIMITS = {
  /** Per user. A big first pull is ~1 request per 500 records, so this leaves ample room. */
  sync: { windowMs: 60_000, max: 120 },
  /** Per user: account deletion attempts (password checks). */
  accountDelete: { windowMs: 15 * 60_000, max: 5 },
} satisfies Record<string, RateLimitRule>;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until the window resets. */
  retryAfterS: number;
}

export async function checkRateLimit(
  key: string,
  rule: RateLimitRule,
  now: number = Date.now(),
  db: Database = requireDb(),
): Promise<RateLimitResult> {
  const k = `app:${key}`;
  const windowStart = now - rule.windowMs;
  const rows = await db.execute<{ count: number; last_request: string | number }>(sql`
    insert into rate_limit (id, key, count, last_request)
    values (${k}, ${k}, 1, ${now})
    on conflict (key) do update set
      count = case when rate_limit.last_request <= ${windowStart} then 1 else rate_limit.count + 1 end,
      last_request = case when rate_limit.last_request <= ${windowStart} then ${now} else rate_limit.last_request end
    returning count, last_request
  `);
  const row = rows[0];
  const count = Number(row?.count ?? 1);
  const started = Number(row?.last_request ?? now);
  return {
    allowed: count <= rule.max,
    remaining: Math.max(0, rule.max - count),
    retryAfterS: Math.max(1, Math.ceil((started + rule.windowMs - now) / 1000)),
  };
}

/** Throws a 429 `HttpError` (with `Retry-After`) when the limit is exceeded. */
export async function enforceRateLimit(key: string, rule: RateLimitRule, db?: Database): Promise<void> {
  const result = await checkRateLimit(key, rule, Date.now(), db);
  if (!result.allowed) {
    throw new HttpError(
      429,
      "rate_limited",
      { retryAfterS: result.retryAfterS },
      { "Retry-After": String(result.retryAfterS) },
    );
  }
}
