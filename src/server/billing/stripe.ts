import Stripe from "stripe";
import { getEnv } from "../env";
import { intervalForPrice, priceIdFor } from "./config";
import type { SubscriptionStatus } from "@/lib/entitlements";
import {
  WebhookSignatureError,
  type BillingEvent,
  type BillingProvider,
  type CheckoutSessionInfo,
  type PaymentState,
  type SubscriptionSnapshot,
} from "./provider";

/**
 * The real provider, on the official Stripe SDK. The API version is pinned to the one this SDK
 * release ships with (`stripe@23.2.0`), so a dashboard default change never alters responses.
 * Nothing is created at import time; `createStripeProvider()` is called per request.
 */
export const STRIPE_API_VERSION = "2026-11-18.endive" as const satisfies Stripe.LatestApiVersion;

/** How long an unpaid Checkout Session stays reusable (Stripe's minimum is 30 minutes). */
const CHECKOUT_TTL_S = 60 * 60;

type Expandable = string | { id: string } | null | undefined;
const idOf = (x: Expandable): string | null => (x == null ? null : typeof x === "string" ? x : x.id);

const STATUSES: readonly SubscriptionStatus[] = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "paused",
];

export function toStatus(status: string): SubscriptionStatus {
  return (STATUSES as readonly string[]).includes(status) ? (status as SubscriptionStatus) : "incomplete";
}

/** Reduce a Stripe subscription to what Credo stores. Pure; exported for tests. */
export function snapshotSubscription(sub: Stripe.Subscription): SubscriptionSnapshot {
  const item = sub.items.data[0];
  const priceId = item?.price?.id ?? null;
  const fromEnv = intervalForPrice(priceId);
  const recurring: string | undefined = item?.price?.recurring?.interval;
  const interval: "month" | "year" | null =
    fromEnv === "month" || fromEnv === "year"
      ? fromEnv
      : recurring === "month"
        ? "month"
        : recurring === "year"
          ? "year"
          : null;
  // Since the 2025 API versions the period lives on each item.
  const periodEnds = sub.items.data.map((i) => i.current_period_end).filter((n) => Number.isFinite(n));
  const periodEnd = periodEnds.length ? Math.min(...periodEnds) : null;
  return {
    id: sub.id,
    customerId: idOf(sub.customer) ?? "",
    status: toStatus(sub.status),
    priceId,
    interval,
    currentPeriodEnd: sub.cancel_at != null ? sub.cancel_at * 1000 : periodEnd != null ? periodEnd * 1000 : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at != null,
    created: sub.created * 1000,
  };
}

/** Reduce a Checkout Session. Pure; exported for tests. */
export function snapshotCheckout(s: Stripe.Checkout.Session): CheckoutSessionInfo {
  const interval = s.metadata?.interval;
  return {
    id: s.id,
    url: s.url,
    status: s.status === "complete" ? "complete" : s.status === "expired" ? "expired" : "open",
    mode: s.mode === "payment" ? "payment" : "subscription",
    paymentStatus:
      s.payment_status === "paid" ? "paid" : s.payment_status === "no_payment_required" ? "no_payment_required" : "unpaid",
    customerId: idOf(s.customer),
    userId: s.client_reference_id,
    interval: interval === "month" || interval === "year" || interval === "lifetime" ? interval : null,
    subscriptionId: idOf(s.subscription),
    paymentIntentId: idOf(s.payment_intent),
    expiresAt: s.expires_at * 1000,
  };
}

/** Reduce a verified Stripe event to the ids the handler re-reads. Pure; exported for tests. */
export function reduceEvent(event: Stripe.Event): BillingEvent {
  const base: BillingEvent = {
    id: event.id,
    type: event.type,
    created: event.created * 1000,
    customerId: null,
    subscriptionId: null,
    checkoutSessionId: null,
    paymentIntentId: null,
  };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const s = event.data.object;
      return {
        ...base,
        checkoutSessionId: s.id,
        customerId: idOf(s.customer),
        subscriptionId: idOf(s.subscription),
        paymentIntentId: idOf(s.payment_intent),
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      const sub = event.data.object;
      return { ...base, subscriptionId: sub.id, customerId: idOf(sub.customer) };
    }
    case "invoice.paid":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed": {
      const inv = event.data.object;
      return {
        ...base,
        customerId: idOf(inv.customer),
        subscriptionId: idOf(inv.parent?.subscription_details?.subscription ?? null),
      };
    }
    case "charge.refunded": {
      const ch = event.data.object;
      return { ...base, customerId: idOf(ch.customer), paymentIntentId: idOf(ch.payment_intent) };
    }
    case "refund.created":
    case "refund.updated": {
      const r = event.data.object;
      return { ...base, paymentIntentId: idOf(r.payment_intent) };
    }
    case "charge.dispute.closed": {
      const d = event.data.object;
      return { ...base, paymentIntentId: idOf(d.payment_intent) };
    }
    default:
      return base;
  }
}

export function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: 2,
    timeout: 15_000,
    appInfo: { name: "Credo" },
  });
}

export function createStripeProvider(
  options: { secretKey?: string; webhookSecret?: string; client?: Stripe } = {},
): BillingProvider {
  const env = getEnv();
  const secretKey = options.secretKey ?? env.STRIPE_SECRET_KEY;
  const webhookSecret = options.webhookSecret ?? env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) throw new Error("Stripe is not configured.");
  const stripe = options.client ?? createStripeClient(secretKey);

  const retrieveOrNull = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) return null;
      throw error;
    }
  };

  return {
    kind: "stripe",

    async createCustomer({ userId, email }) {
      const customer = await stripe.customers.create(
        { email, metadata: { userId } },
        { idempotencyKey: `credo-customer-${userId}` },
      );
      return customer.id;
    },

    async createCheckoutSession({ customerId, userId, interval, successUrl, cancelUrl, idempotencyKey }) {
      const price = priceIdFor(interval);
      if (!price) throw new Error(`No Stripe price configured for ${interval}.`);
      const common = {
        customer: customerId,
        client_reference_id: userId,
        metadata: { userId, interval },
        line_items: [{ price, quantity: 1 }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        allow_promotion_codes: true,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_TTL_S,
      } satisfies Stripe.Checkout.SessionCreateParams;
      const params: Stripe.Checkout.SessionCreateParams =
        interval === "lifetime"
          ? {
              ...common,
              mode: "payment",
              payment_intent_data: { metadata: { userId, credo: "lifetime" } },
              invoice_creation: { enabled: true },
            }
          : { ...common, mode: "subscription", subscription_data: { metadata: { userId } } };
      const session = await stripe.checkout.sessions.create(params, { idempotencyKey });
      return snapshotCheckout(session);
    },

    async getCheckoutSession(id) {
      const s = await retrieveOrNull(() => stripe.checkout.sessions.retrieve(id));
      return s ? snapshotCheckout(s) : null;
    },

    async expireCheckoutSession(id) {
      try {
        await stripe.checkout.sessions.expire(id);
      } catch {
        // Already complete or expired: nothing to do.
      }
    },

    async createPortalSession({ customerId, returnUrl }) {
      const session = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl });
      return { url: session.url };
    },

    async getSubscription(id) {
      const sub = await retrieveOrNull(() => stripe.subscriptions.retrieve(id));
      return sub ? snapshotSubscription(sub) : null;
    },

    async listSubscriptions(customerId) {
      const list = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
      return list.data.map(snapshotSubscription);
    },

    async cancelSubscription(id) {
      try {
        await stripe.subscriptions.cancel(id);
      } catch (error) {
        // Already canceled: fine.
        if (error instanceof Stripe.errors.StripeInvalidRequestError) return;
        throw error;
      }
    },

    async getPayment(paymentIntentId): Promise<PaymentState | null> {
      const pi = await retrieveOrNull(() =>
        stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] }),
      );
      if (!pi) return null;
      const charge = pi.latest_charge && typeof pi.latest_charge !== "string" ? pi.latest_charge : null;
      const fullyRefunded = charge ? charge.refunded || charge.amount_refunded >= charge.amount : false;
      let lostDispute = false;
      if (charge?.disputed) {
        const disputes = await stripe.disputes.list({ payment_intent: pi.id, limit: 5 });
        lostDispute = disputes.data.some((d) => d.status === "lost");
      }
      return {
        id: pi.id,
        customerId: idOf(pi.customer),
        succeeded: pi.status === "succeeded",
        refunded: fullyRefunded || lostDispute,
      };
    },

    async verifyWebhook(rawBody, headers) {
      const signature = headers.get("stripe-signature");
      if (!signature) throw new WebhookSignatureError("Missing Stripe-Signature header.");
      let event: Stripe.Event;
      try {
        event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
      } catch {
        throw new WebhookSignatureError();
      }
      return reduceEvent(event);
    },
  };
}
