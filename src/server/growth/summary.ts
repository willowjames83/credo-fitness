import { and, asc, count, eq, gt, sql, sum } from "drizzle-orm";
import { PRO_PRICING } from "@/lib/entitlements";
import { entitlementFromRow } from "../billing/entitlements";
import type { Database } from "../db";
import { billingAccounts, growthCounters, user } from "../db/schema";
import { utcDay } from "./counters";

/**
 * `GET /api/growth/summary`: the daily counters plus totals worked out from accounts, billing and
 * synced workouts. Totals only: no ids, emails or records leave this file. Days and weeks are UTC,
 * weeks start on Monday. How to read it: `docs/GROWTH.md`.
 */

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
/** Weekly cohorts reported, the current week included. */
const COHORTS = 16;
/** Weeks after sign-up whose retention is reported. */
export const RETENTION_WEEKS = [1, 2, 4, 8] as const;
/** A cohort number below this is `null`, so it can never describe a handful of people. */
export const MIN_CELL = 5;

export interface Cohort {
  /** The Monday the sign-up week starts. */
  week: string;
  size: number | null;
  /**
   * Accounts that finished a workout in the nth week after their own sign-up. `null` = fewer than
   * `MIN_CELL`; a missing week is not over yet for everyone in the cohort.
   */
  retained: Partial<Record<(typeof RETENTION_WEEKS)[number], number | null>>;
}

export interface GrowthSummary {
  generatedAt: string;
  from: string;
  to: string;
  counters: { day: string; event: string; source: string; landing: string; count: number }[];
  accounts: {
    total: number;
    newPerWeek: { week: string; count: number }[];
    /** Accounts with a finished workout in the last 7 and 28 days. */
    trainedLast7Days: number;
    trainedLast28Days: number;
  };
  retention: Cohort[];
  billing: {
    trialsActive: number;
    paying: { month: number; year: number };
    /** List prices, a yearly plan as a twelfth; lifetime purchases are not in it. */
    estimatedMrrCents: number;
    lifetimeOwners: number;
    canceledLast28Days: number;
  };
}

const suppress = (n: number): number | null => (n < MIN_CELL ? null : n);

/** Midnight UTC of the Monday of `now`'s week. */
function weekStart(now: number): number {
  const day = Math.floor(now / DAY_MS);
  return (day - ((day + 3) % 7)) * DAY_MS; // 1970-01-01 was a Thursday.
}

/** Finished workouts as `(user_id, at)`, `at` in UTC like `user.created_at`. */
const FINISHED = sql`
  select user_id,
    to_timestamp(coalesce((data->>'endedAt')::float8, (data->>'startedAt')::float8) / 1000) at time zone 'UTC' as at
  from sync_records
  where collection = 'workouts' and deleted_at is null and data->>'status' = 'completed'`;

export async function growthSummary(db: Database, days: number, now: number = Date.now()): Promise<GrowthSummary> {
  const thisWeek = weekStart(now);
  const weeks = Array.from({ length: COHORTS }, (_, i) => thisWeek - (COHORTS - 1 - i) * WEEK_MS);
  const ago = (ms: number) => sql`${new Date(now - ms).toISOString()}::timestamp`;
  const c = growthCounters;

  const [counters, [accounts], [trained], cohorts, billingRows, [canceled]] = await Promise.all([
    db
      .select()
      .from(c)
      .where(gt(c.day, utcDay(now - days * DAY_MS)))
      .orderBy(asc(c.day), asc(c.event), asc(c.source), asc(c.landing)),
    db.select({ total: count() }).from(user),
    db.execute<{ last7: string; last28: string }>(sql`
      with finished as (${FINISHED})
      select count(distinct user_id) filter (where at > ${ago(WEEK_MS)}) as last7,
        count(distinct user_id) as last28
      from finished where at > ${ago(4 * WEEK_MS)} and at <= ${ago(0)}`),
    db.execute<{ week: string; size: string } & Record<`w${number}`, string>>(sql`
      with finished as (${FINISHED}),
      people as (
        select date_trunc('week', u.created_at) as week,
          array_agg(distinct floor(extract(epoch from f.at - u.created_at) / 604800)) as trained
        from "user" u left join finished f on f.user_id = u.id and f.at >= u.created_at
        where u.created_at >= ${new Date(weeks[0]!).toISOString()}::timestamp
        group by u.id
      )
      select to_char(week, 'YYYY-MM-DD') as week, count(*) as size,
        ${sql.join(
          RETENTION_WEEKS.map((n) => sql`count(*) filter (where ${n} = any(trained)) as ${sql.identifier(`w${n}`)}`),
          sql`, `,
        )}
      from people group by people.week`),
    db.select().from(billingAccounts),
    db
      .select({ n: sum(c.count) })
      .from(c)
      .where(and(eq(c.event, "subscription_canceled"), gt(c.day, utcDay(now - 4 * WEEK_MS)))),
  ]);

  const byWeek = new Map(cohorts.map((r) => [r.week, r]));
  const newPerWeek = weeks.map((w) => ({ week: utcDay(w), count: Number(byWeek.get(utcDay(w))?.size ?? 0) }));
  const retention = weeks.map((w): Cohort => {
    const row = byWeek.get(utcDay(w));
    const over = RETENTION_WEEKS.filter((n) => w + WEEK_MS + (n + 1) * WEEK_MS <= now);
    return {
      week: utcDay(w),
      size: suppress(Number(row?.size ?? 0)),
      retained: Object.fromEntries(over.map((n) => [n, suppress(Number(row?.[`w${n}`] ?? 0))])),
    };
  });

  // The same rule that unlocks Pro decides who is on a trial and who pays.
  const plans = billingRows.map((row) => entitlementFromRow(row, now));
  const paying = (interval: "month" | "year") =>
    plans.filter((p) => p.source === "subscription" && p.interval === interval).length;
  const month = paying("month");
  const year = paying("year");

  return {
    generatedAt: new Date(now).toISOString(),
    from: utcDay(now - (days - 1) * DAY_MS),
    to: utcDay(now),
    counters,
    accounts: {
      total: accounts!.total,
      newPerWeek,
      trainedLast7Days: Number(trained!.last7),
      trainedLast28Days: Number(trained!.last28),
    },
    retention,
    billing: {
      trialsActive: plans.filter((p) => p.source === "trial").length,
      paying: { month, year },
      estimatedMrrCents: month * PRO_PRICING.month.amountCents + Math.round((year * PRO_PRICING.year.amountCents) / 12),
      lifetimeOwners: plans.filter((p) => p.source === "lifetime").length,
      canceledLast28Days: Number(canceled?.n ?? 0),
    },
  };
}
