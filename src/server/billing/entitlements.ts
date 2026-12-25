import { and, eq, isNull } from "drizzle-orm";
import { requireDb, type Database } from "../db";
import { user } from "../db/schema/auth";
import { syncRecords } from "../db/schema/sync";
import { HttpError } from "../http";
import { billingActive, billingLaunchedAt } from "./config";
import { ensureAccount, subscriptionOf } from "./store";
import {
  FEATURE_COPY,
  TRIAL_DAYS,
  can,
  resolvePlan,
  type Entitlement,
  type Feature,
} from "@/lib/entitlements";
import type { BillingAccountRow } from "../db/schema/billing";

/**
 * Server-side entitlement checks. Call these from any route that serves a Pro feature (coach,
 * AI plans, share links, MCP):
 *
 *   const user = await requireUser(request);
 *   await assertCan(user.id, "coach");           // throws 402 payment_required when not allowed
 *   const ent = await getEntitlement(user.id);   // { plan, source, interval, … }
 *
 * When billing is not configured on the server, every feature is allowed and nothing touches
 * the database.
 */

const MAX_TRIAL_BACKDATE_MS = 365 * 24 * 60 * 60 * 1000;

export interface EntitlementOptions {
  now?: number;
  /**
   * When the user finished onboarding on their device (the client's hint on the status call).
   * It can only start the trial earlier, never later: it is clamped to [now − 1 year, now] and
   * an existing trial start only ever moves earlier.
   */
  onboardedAt?: number | null;
  db?: Database;
}

/** A trial-start candidate clamped to [now − 1 year, now]; null when it is not a usable time. */
function clampStart(now: number, t: number | null | undefined): number | null {
  if (t == null || !Number.isFinite(t) || t <= 0) return null;
  return Math.max(now - MAX_TRIAL_BACKDATE_MS, Math.min(now, t));
}

/** Trial start from the given signals: the earliest usable one, else now. */
export function firstSightTrialStart(now: number, ...signals: Array<number | null | undefined>): number {
  const ok = signals.map((t) => clampStart(now, t)).filter((t): t is number => t != null);
  return ok.length > 0 ? Math.min(...ok) : now;
}

/**
 * The earliest trustworthy trial start the server knows for a user: the device's `onboardedAt`
 * hint (status call), the `onboardedAt` of the profile the device synced, and when the account
 * was created. Reads (coach, AI plans, share, MCP) have no hint, but they still never start a
 * trial later than the device's once its profile has synced, and never later than sign-up.
 */
export async function trialStartFor(userId: string, now: number, hint: number | null | undefined, db: Database): Promise<number> {
  const [account] = await db.select({ createdAt: user.createdAt }).from(user).where(eq(user.id, userId)).limit(1);
  const [profile] = await db
    .select({ data: syncRecords.data })
    .from(syncRecords)
    .where(and(eq(syncRecords.userId, userId), eq(syncRecords.collection, "profile"), isNull(syncRecords.deletedAt)))
    .limit(1);
  const synced = profile?.data?.onboardedAt;
  return firstSightTrialStart(now, hint, typeof synced === "number" ? synced : null, account?.createdAt ? account.createdAt.getTime() : null);
}

export function entitlementFromRow(row: BillingAccountRow, now: number): Entitlement {
  return resolvePlan({
    billingEnabled: true,
    subscription: subscriptionOf(row),
    lifetime: row.lifetime,
    trialStartedAt: row.trialStartedAt,
    billingLaunchedAt: billingLaunchedAt(),
    now,
    trialDays: TRIAL_DAYS,
  });
}

/**
 * The user's current plan. Creates their billing row on first sight, with the trial starting at
 * the earliest trustworthy signal (`trialStartFor`); a later call can only move it earlier.
 */
export async function getEntitlement(userId: string, options: EntitlementOptions = {}): Promise<Entitlement> {
  const now = options.now ?? Date.now();
  if (!billingActive()) return resolvePlan({ billingEnabled: false, now });
  const db = options.db ?? requireDb();
  const row = await ensureAccount(userId, await trialStartFor(userId, now, options.onboardedAt, db), db);
  return entitlementFromRow(row, now);
}

/** The 402 thrown when a feature needs Pro. Body: `{ error: "payment_required", feature, message }`. */
export function paymentRequired(feature: Feature): HttpError {
  return new HttpError(402, "payment_required", {
    feature,
    message: `${FEATURE_COPY[feature].name} is part of Credo Pro.`,
    upgradeUrl: "/app/you/plan",
  });
}

/** Throws `paymentRequired(feature)` unless the user's plan includes it. Returns the entitlement. */
export async function assertCan(
  userId: string,
  feature: Feature,
  options: EntitlementOptions = {},
): Promise<Entitlement> {
  const entitlement = await getEntitlement(userId, options);
  if (!can(feature, entitlement)) throw paymentRequired(feature);
  return entitlement;
}

/** Non-throwing variant of `assertCan`. */
export async function userCan(userId: string, feature: Feature, options: EntitlementOptions = {}): Promise<boolean> {
  return can(feature, await getEntitlement(userId, options));
}
