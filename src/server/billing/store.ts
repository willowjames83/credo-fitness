import { eq, sql } from "drizzle-orm";
import { requireDb, type Database, type Tx } from "../db";
import { billingAccounts, billingEvents, type BillingAccountRow } from "../db/schema/billing";
import type { SubscriptionSnapshot } from "./provider";
import type { SubscriptionState, SubscriptionStatus } from "@/lib/entitlements";

/** Database access for billing. Every function filters by the user id it is given. */

type Db = Database | Tx;

export async function getAccount(userId: string, db: Db = requireDb()): Promise<BillingAccountRow | null> {
  const rows = await db.select().from(billingAccounts).where(eq(billingAccounts.userId, userId)).limit(1);
  return rows[0] ?? null;
}

/**
 * The user's billing row, created on first sight with the trial starting at `trialStartedAt`.
 * An existing row's trial start only ever moves earlier (to an earlier trustworthy signal, such
 * as the device's onboarding time arriving after a read created the row), never later, so
 * reinstalling, a new device or a late hint can never reset or extend the trial.
 */
export async function ensureAccount(
  userId: string,
  trialStartedAt: number,
  db: Db = requireDb(),
): Promise<BillingAccountRow> {
  await db
    .insert(billingAccounts)
    .values({ userId, trialStartedAt })
    .onConflictDoUpdate({
      target: billingAccounts.userId,
      set: { trialStartedAt: sql`least(${billingAccounts.trialStartedAt}, excluded.trial_started_at)` },
      setWhere: sql`${billingAccounts.trialStartedAt} is null or ${billingAccounts.trialStartedAt} > excluded.trial_started_at`,
    });
  const row = await getAccount(userId, db);
  if (!row) throw new Error("billing account missing after insert");
  return row;
}

export async function findUserByCustomer(customerId: string, db: Db = requireDb()): Promise<string | null> {
  const rows = await db
    .select({ userId: billingAccounts.userId })
    .from(billingAccounts)
    .where(eq(billingAccounts.stripeCustomerId, customerId))
    .limit(1);
  return rows[0]?.userId ?? null;
}

export async function findUserByPaymentIntent(paymentIntentId: string, db: Db = requireDb()): Promise<string | null> {
  const rows = await db
    .select({ userId: billingAccounts.userId })
    .from(billingAccounts)
    .where(eq(billingAccounts.lifetimePaymentIntentId, paymentIntentId))
    .limit(1);
  return rows[0]?.userId ?? null;
}

export async function updateAccount(
  userId: string,
  patch: Partial<Omit<BillingAccountRow, "userId" | "createdAt" | "updatedAt">>,
  db: Db = requireDb(),
): Promise<void> {
  await db.update(billingAccounts).set(patch).where(eq(billingAccounts.userId, userId));
}

/** Serialise billing writes for one user (checkout creation, reconciles) inside a transaction. */
export async function lockBilling(tx: Tx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`billing:${userId}`}))`);
}

export async function wasProcessed(eventId: string, db: Db = requireDb()): Promise<boolean> {
  const rows = await db.select({ id: billingEvents.id }).from(billingEvents).where(eq(billingEvents.id, eventId)).limit(1);
  return rows.length > 0;
}

export async function markProcessed(
  eventId: string,
  type: string,
  userId: string | null,
  db: Db = requireDb(),
): Promise<void> {
  await db.insert(billingEvents).values({ id: eventId, type, userId }).onConflictDoNothing({ target: billingEvents.id });
}

/** Subscription fields of a row as the pure model sees them. */
export function subscriptionOf(row: BillingAccountRow): SubscriptionState | null {
  if (!row.subscriptionId || !row.subscriptionStatus) return null;
  return {
    status: row.subscriptionStatus as SubscriptionStatus,
    interval: row.interval === "year" ? "year" : row.interval === "month" ? "month" : null,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

/** Row fields for a subscription snapshot (or cleared when there is none). */
export function subscriptionPatch(sub: SubscriptionSnapshot | null) {
  return {
    subscriptionId: sub?.id ?? null,
    subscriptionStatus: sub?.status ?? null,
    priceId: sub?.priceId ?? null,
    interval: sub?.interval ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
  };
}
