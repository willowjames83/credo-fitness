import { requireDb, type Database } from "../db";
import { HttpError } from "../http";
import { billingActive } from "./config";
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
   * When the user finished onboarding on their device. Used only the first time the server
   * sees the user, and only to start the trial earlier (never later) than now.
   */
  onboardedAt?: number | null;
  db?: Database;
}

/** Trial start on first sight: `onboardedAt` if it is a plausible past time, else now. */
export function firstSightTrialStart(now: number, onboardedAt?: number | null): number {
  if (onboardedAt == null || !Number.isFinite(onboardedAt)) return now;
  return Math.max(now - MAX_TRIAL_BACKDATE_MS, Math.min(now, onboardedAt));
}

export function entitlementFromRow(row: BillingAccountRow, now: number): Entitlement {
  return resolvePlan({
    billingEnabled: true,
    subscription: subscriptionOf(row),
    lifetime: row.lifetime,
    trialStartedAt: row.trialStartedAt,
    now,
    trialDays: TRIAL_DAYS,
  });
}

/** The user's current plan. Creates their billing row (and so fixes the trial start) on first sight. */
export async function getEntitlement(userId: string, options: EntitlementOptions = {}): Promise<Entitlement> {
  const now = options.now ?? Date.now();
  if (!billingActive()) return resolvePlan({ billingEnabled: false, now });
  const row = await ensureAccount(userId, firstSightTrialStart(now, options.onboardedAt), options.db ?? requireDb());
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
