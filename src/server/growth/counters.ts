import { createHmac } from "node:crypto";
import { and, like, lte, sql } from "drizzle-orm";
import type { GrowthEvent, GrowthSource } from "@/lib/growth";
import { getDb, type Database } from "../db";
import { growthCounters, rateLimit } from "../db/schema";
import { getEnv } from "../env";
import { HttpError } from "../http";
import { clientIp } from "../ip";
import { checkRateLimit, type RateLimitRule } from "../rate-limit";

/**
 * Usage counts: daily totals and nothing else (`docs/GROWTH.md`). Browser events arrive through
 * `POST /api/growth/event`; the server counts what only it knows with `recordServerEvent`.
 */

/** What the server counts itself. Never accepted from a browser. */
export type ServerEvent =
  | "account_created"
  | "subscription_started_month"
  | "subscription_started_year"
  | "lifetime_purchased"
  | "subscription_canceled"
  | "refund";

/** Source and landing of server events: the server does not know either, and does not guess. */
const SERVER = "server";

/** The UTC calendar day of `now`, `YYYY-MM-DD`. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

async function bump(event: string, source: string, landing: string, db: Database, now: number): Promise<void> {
  await db
    .insert(growthCounters)
    .values({ day: utcDay(now), event, source, landing, count: 1 })
    .onConflictDoUpdate({
      target: [growthCounters.day, growthCounters.event, growthCounters.source, growthCounters.landing],
      set: { count: sql`${growthCounters.count} + 1` },
    });
}

export function countBrowserEvent(
  input: { event: GrowthEvent; source: GrowthSource; landing: string },
  db: Database,
  now: number = Date.now(),
): Promise<void> {
  return bump(input.event, input.source, input.landing, db, now);
}

/**
 * Count something the server saw happen. Never throws, and does nothing without a database, so
 * it can follow any main path: call it after that path's transaction has committed.
 */
export async function recordServerEvent(event: ServerEvent, db?: Database, now: number = Date.now()): Promise<void> {
  try {
    const target = db ?? getDb();
    if (target) await bump(event, SERVER, SERVER, target, now);
  } catch (error) {
    console.error(`[credo] Could not count ${event}`, error);
  }
}

/** Per address. A browser sends each event once, so this leaves room for a shared network. */
export const EVENT_LIMIT: RateLimitRule = { windowMs: 10 * 60_000, max: 120 };

/**
 * The event endpoint's rate limit (429 when exceeded). The address is stored only as a keyed hash
 * that changes daily, and hashes from past windows are deleted as new ones arrive.
 */
export async function limitEvents(request: Request, db: Database, now: number = Date.now()): Promise<void> {
  const env = getEnv();
  const who = createHmac("sha256", env.BETTER_AUTH_SECRET ?? env.DATABASE_URL ?? "")
    .update(`${utcDay(now)}:${clientIp(request, env)}`)
    .digest("base64url");
  const result = await checkRateLimit(`growth:${who}`, EVENT_LIMIT, now, db);
  if (result.remaining === EVENT_LIMIT.max - 1) {
    // First request of a window.
    await db
      .delete(rateLimit)
      .where(and(like(rateLimit.key, "app:growth:%"), lte(rateLimit.lastRequest, now - EVENT_LIMIT.windowMs)));
  }
  if (!result.allowed) {
    throw new HttpError(429, "rate_limited", { retryAfterS: result.retryAfterS }, { "Retry-After": String(result.retryAfterS) });
  }
}
