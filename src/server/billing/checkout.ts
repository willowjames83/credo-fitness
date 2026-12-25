import { randomUUID } from "node:crypto";
import { requireDb, type Database } from "../db";
import { HttpError } from "../http";
import type { SessionUser } from "../session";
import { appUrl, billingActive, billingLaunchedAt, billingMode } from "./config";
import { entitlementFromRow, trialStartFor } from "./entitlements";
import type { BillingProvider } from "./provider";
import { getBillingProvider } from "./registry";
import { ensureAccount, getAccount, lockBilling, updateAccount } from "./store";
import { reconcileUser } from "./sync";
import { TRIAL_DAYS, type BillingInterval, type Entitlement, type SubscriptionState } from "@/lib/entitlements";

/**
 * Purchases and account-level billing actions: Checkout, the customer portal, status for the
 * client, and cancelling on account deletion.
 */

export const PLAN_PATH = "/app/you/plan";
/** A reused open session must have at least this long left, or a fresh one is made. */
const REUSE_MARGIN_MS = 5 * 60_000;

export interface BillingDeps {
  provider?: BillingProvider;
  db?: Database;
  now?: number;
}

export interface CheckoutResult {
  url: string;
  /** True when an open session from an earlier tap was returned. */
  reused: boolean;
}

const alreadySubscribed = (message: string) => new HttpError(409, "already_subscribed", { message });

/**
 * Start (or resume) a Checkout Session for `interval`. Guards:
 * - a lifetime owner cannot buy again;
 * - an active, renewing subscription blocks any new purchase (manage it in the portal);
 * - a subscription that is cancelling blocks a new subscription (resume it instead) but allows
 *   lifetime;
 * - a second tap within the session's life returns the same session.
 * State is re-read from the provider first, so a webhook that has not arrived yet cannot let a
 * second subscription through.
 */
export async function startCheckout(
  user: SessionUser,
  interval: BillingInterval,
  deps: BillingDeps = {},
): Promise<CheckoutResult> {
  const provider = deps.provider ?? getBillingProvider();
  const db = deps.db ?? requireDb();
  const now = deps.now ?? Date.now();

  await ensureAccount(user.id, await trialStartFor(user.id, now, null, db), db);
  const before = await getAccount(user.id, db);
  if (before?.stripeCustomerId) await reconcileUser(user.id, { provider, db, now });

  return db.transaction(async (tx) => {
    await lockBilling(tx, user.id);
    const row = (await getAccount(user.id, tx))!;
    const ent = entitlementFromRow(row, now);

    if (ent.source === "lifetime") throw alreadySubscribed("You already have Pro for life.");
    if (ent.source === "subscription" && !ent.cancelAtPeriodEnd) {
      throw alreadySubscribed("You already have Pro. Change or cancel it from Manage billing.");
    }
    if (ent.source === "subscription" && ent.cancelAtPeriodEnd && interval !== "lifetime") {
      throw alreadySubscribed("Your subscription is still active until its end date. Resume it from Manage billing.");
    }

    // Double tap: the same open session.
    if (
      row.pendingCheckoutId &&
      row.pendingCheckoutUrl &&
      row.pendingCheckoutInterval === interval &&
      (row.pendingCheckoutExpiresAt ?? 0) > now + REUSE_MARGIN_MS
    ) {
      const existing = await provider.getCheckoutSession(row.pendingCheckoutId);
      if (existing?.status === "open" && existing.url) return { url: existing.url, reused: true };
    }
    if (row.pendingCheckoutId) {
      const old = await provider.getCheckoutSession(row.pendingCheckoutId);
      if (old?.status === "open") await provider.expireCheckoutSession(old.id);
    }

    let customerId = row.stripeCustomerId;
    if (!customerId) {
      customerId = await provider.createCustomer({ userId: user.id, email: user.email });
      await updateAccount(user.id, { stripeCustomerId: customerId }, tx);
    }

    const session = await provider.createCheckoutSession({
      customerId,
      userId: user.id,
      interval,
      successUrl: appUrl(`${PLAN_PATH}?checkout=success&session_id={CHECKOUT_SESSION_ID}`),
      cancelUrl: appUrl(`${PLAN_PATH}?checkout=cancelled&interval=${interval}`),
      // One key per session, so only the SDK's own network retries share it. Double taps are
      // handled above (the lock and the stored open session). A key shared by separate attempts
      // breaks switching yearly → monthly → yearly: Stripe refuses a reused key whose parameters
      // differ (`expires_at` moves), or answers with the session that was just expired.
      idempotencyKey: `credo-checkout-${randomUUID()}`,
    });
    if (!session.url) throw new HttpError(502, "billing_unavailable", { message: "Checkout could not be started." });
    await updateAccount(
      user.id,
      {
        pendingCheckoutId: session.id,
        pendingCheckoutInterval: interval,
        pendingCheckoutUrl: session.url,
        pendingCheckoutExpiresAt: session.expiresAt,
      },
      tx,
    );
    return { url: session.url, reused: false };
  });
}

/** A customer-portal session to manage, cancel or fix payment. */
export async function openPortal(user: SessionUser, deps: BillingDeps = {}): Promise<{ url: string }> {
  const provider = deps.provider ?? getBillingProvider();
  const db = deps.db ?? requireDb();
  const row = await getAccount(user.id, db);
  if (!row?.stripeCustomerId) {
    throw new HttpError(404, "not_found", { message: "There is no billing account to manage yet." });
  }
  return provider.createPortalSession({ customerId: row.stripeCustomerId, returnUrl: appUrl(`${PLAN_PATH}?portal=return`) });
}

/**
 * Cancel any live subscription immediately (account deletion). Lifetime purchases have nothing
 * to cancel. Safe to call when billing is off or the user never paid.
 */
export async function cancelBillingForUser(userId: string, deps: BillingDeps = {}): Promise<{ canceled: number }> {
  if (!deps.provider && !billingActive()) return { canceled: 0 };
  const db = deps.db ?? requireDb();
  const row = await getAccount(userId, db);
  if (!row?.stripeCustomerId) return { canceled: 0 };
  const provider = deps.provider ?? getBillingProvider();
  const subs = await provider.listSubscriptions(row.stripeCustomerId);
  let canceled = 0;
  for (const s of subs) {
    if (s.status === "canceled" || s.status === "incomplete_expired") continue;
    await provider.cancelSubscription(s.id);
    canceled += 1;
  }
  if (row.pendingCheckoutId) await provider.expireCheckoutSession(row.pendingCheckoutId);
  // Store it (and count the cancellation) now: the webhook comes after the account is gone.
  if (canceled > 0) await reconcileUser(userId, { provider, db, now: deps.now }).catch((e) => console.error("[credo] Could not store the cancellation", e));
  return { canceled };
}

// ───────────────────────────── status ─────────────────────────────

export interface BillingAccountStatus {
  /** As stored; `resolvePlan` applies `billingLaunchedAt` to it. */
  trialStartedAt: number | null;
  subscription: SubscriptionState | null;
  lifetime: boolean;
  hasBillingAccount: boolean;
  pendingCheckout: { interval: BillingInterval; expiresAt: number } | null;
}

/** `GET /api/billing/status`. The client resolves the plan from these fields with `resolvePlan`. */
export interface BillingStatus {
  billingEnabled: boolean;
  /** `"fake"` lets the UI say it is a test checkout. */
  mode: "stripe" | "fake" | "off";
  signedIn: boolean;
  userId: string | null;
  trialDays: number;
  /** When billing went live (ms), if configured: no trial, guest or account, counts from earlier. */
  billingLaunchedAt: number | null;
  account: BillingAccountStatus | null;
  /** Resolved on the server at `serverNow` (accounts only). */
  entitlement: Entitlement | null;
  serverNow: number;
}

export async function billingStatus(
  user: SessionUser | null,
  options: BillingDeps & { onboardedAt?: number | null; refresh?: boolean } = {},
): Promise<BillingStatus> {
  const now = options.now ?? Date.now();
  const mode = billingMode();
  const base: BillingStatus = {
    billingEnabled: mode !== "off",
    mode,
    signedIn: user != null,
    userId: user?.id ?? null,
    trialDays: TRIAL_DAYS,
    billingLaunchedAt: billingLaunchedAt(),
    account: null,
    entitlement: null,
    serverNow: now,
  };
  if (mode === "off" || !user) return base;
  const db = options.db ?? requireDb();
  let row = await ensureAccount(user.id, await trialStartFor(user.id, now, options.onboardedAt, db), db);
  if (options.refresh && row.stripeCustomerId) {
    await reconcileUser(user.id, { provider: options.provider ?? getBillingProvider(), db, now, checkPayments: true });
    row = (await getAccount(user.id, db))!;
  }
  const entitlement = entitlementFromRow(row, now);
  const pendingInterval = row.pendingCheckoutInterval;
  return {
    ...base,
    account: {
      trialStartedAt: row.trialStartedAt,
      subscription: entitlement.status
        ? {
            status: entitlement.status,
            interval: row.interval === "year" ? "year" : row.interval === "month" ? "month" : null,
            currentPeriodEnd: row.currentPeriodEnd,
            cancelAtPeriodEnd: row.cancelAtPeriodEnd,
          }
        : null,
      lifetime: row.lifetime,
      hasBillingAccount: row.stripeCustomerId != null,
      pendingCheckout:
        row.pendingCheckoutId &&
        (pendingInterval === "month" || pendingInterval === "year" || pendingInterval === "lifetime") &&
        (row.pendingCheckoutExpiresAt ?? 0) > now
          ? { interval: pendingInterval, expiresAt: row.pendingCheckoutExpiresAt! }
          : null,
    },
    entitlement,
  };
}
