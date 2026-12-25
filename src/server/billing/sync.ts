import { requireDb, type Database } from "../db";
import { billingTransitions } from "../growth/billing-transitions";
import { recordServerEvent } from "../growth/counters";
import type { BillingProvider, CheckoutSessionInfo, SubscriptionSnapshot } from "./provider";
import { getAccount, lockBilling, subscriptionPatch, updateAccount } from "./store";

/**
 * Re-read a user's billing state from the provider and store it. This is the only writer of
 * subscription and lifetime fields: webhooks call it after verifying an event, the status
 * endpoint calls it on an explicit refresh. Because it always reads current state from the
 * provider instead of trusting an event's payload, delivery order and duplicates do not matter.
 */

const RANK: Record<SubscriptionSnapshot["status"], number> = {
  active: 4,
  trialing: 4,
  past_due: 3,
  unpaid: 2,
  incomplete: 1,
  paused: 1,
  canceled: 0,
  incomplete_expired: 0,
};

/** The subscription that decides the plan: the most alive one, then the latest period end. */
export function pickSubscription(subs: SubscriptionSnapshot[]): SubscriptionSnapshot | null {
  let best: SubscriptionSnapshot | null = null;
  for (const s of subs) {
    if (!best) {
      best = s;
      continue;
    }
    const a = RANK[s.status] ?? 0;
    const b = RANK[best.status] ?? 0;
    if (a > b || (a === b && (s.currentPeriodEnd ?? 0) > (best.currentPeriodEnd ?? 0)) || (a === b && s.currentPeriodEnd === best.currentPeriodEnd && s.created > best.created)) {
      best = s;
    }
  }
  return best;
}

export interface ReconcileOptions {
  provider: BillingProvider;
  db?: Database;
  now?: number;
  /** A Checkout Session to verify (from a webhook or the success redirect). */
  checkoutSessionId?: string | null;
  /** Re-check the lifetime payment for refunds and lost disputes. */
  checkPayments?: boolean;
}

/** True when the session is a completed, paid lifetime purchase by this customer. */
function isPaidLifetime(s: CheckoutSessionInfo, customerId: string): boolean {
  return s.mode === "payment" && s.status === "complete" && s.paymentStatus === "paid" && s.customerId === customerId;
}

export async function reconcileUser(userId: string, options: ReconcileOptions): Promise<void> {
  const db = options.db ?? requireDb();
  const { provider } = options;
  const now = options.now ?? Date.now();
  const events = await db.transaction(async (tx) => {
    await lockBilling(tx, userId);
    const row = await getAccount(userId, tx);
    if (!row?.stripeCustomerId) return [];
    const customerId = row.stripeCustomerId;
    const patch: Parameters<typeof updateAccount>[1] = { syncedAt: now };

    // Subscriptions: always the customer's current list.
    const subs = (await provider.listSubscriptions(customerId)).filter((s) => s.customerId === customerId);
    Object.assign(patch, subscriptionPatch(pickSubscription(subs)));

    // Checkout sessions: the one named by the event, and any pending one.
    const sessionIds = new Set([options.checkoutSessionId, row.pendingCheckoutId].filter((x): x is string => !!x));
    for (const id of sessionIds) {
      const s = await provider.getCheckoutSession(id);
      if (!s || s.customerId !== customerId) continue;
      if (isPaidLifetime(s, customerId) && s.paymentIntentId && row.lifetimePaymentIntentId !== s.paymentIntentId) {
        const payment = await provider.getPayment(s.paymentIntentId);
        if (payment?.succeeded && !payment.refunded) {
          patch.lifetime = true;
          patch.lifetimePaymentIntentId = s.paymentIntentId;
          patch.lifetimePurchasedAt = now;
        }
      }
      if (id === row.pendingCheckoutId && s.status !== "open") {
        patch.pendingCheckoutId = null;
        patch.pendingCheckoutInterval = null;
        patch.pendingCheckoutUrl = null;
        patch.pendingCheckoutExpiresAt = null;
      }
    }

    // Lifetime refunds: only the payment we granted lifetime for.
    const lifetimePi = patch.lifetimePaymentIntentId ?? row.lifetimePaymentIntentId;
    if (options.checkPayments && lifetimePi && (patch.lifetime ?? row.lifetime)) {
      const payment = await provider.getPayment(lifetimePi);
      if (payment && (payment.refunded || !payment.succeeded)) patch.lifetime = false;
    }

    await updateAccount(userId, patch, tx);
    return billingTransitions(row, { ...row, ...patch });
  });
  for (const event of events) await recordServerEvent(event, db);
}
