import type { BillingInterval, SubscriptionStatus } from "@/lib/entitlements";

/**
 * The thin seam between Credo and its payment processor. `stripe.ts` implements it with the
 * Stripe SDK; `fake.ts` implements it deterministically for tests and local development
 * (`CREDO_BILLING_FAKE=1`). Everything above it (checkout guards, webhook handling, entitlement
 * resolution) is shared, so the fake exercises the same code paths as production.
 *
 * All times are ms since the epoch.
 */

export interface CheckoutSessionInfo {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  mode: "subscription" | "payment";
  /** `paid` once a one-time payment has succeeded. */
  paymentStatus: "paid" | "unpaid" | "no_payment_required";
  customerId: string | null;
  /** Set by Credo when creating the session (`client_reference_id`). */
  userId: string | null;
  interval: BillingInterval | null;
  subscriptionId: string | null;
  paymentIntentId: string | null;
  expiresAt: number;
}

export interface SubscriptionSnapshot {
  id: string;
  customerId: string;
  status: SubscriptionStatus;
  priceId: string | null;
  interval: "month" | "year" | null;
  currentPeriodEnd: number | null;
  /** Will not renew: `cancel_at_period_end`, or a `cancel_at` date set by the portal. */
  cancelAtPeriodEnd: boolean;
  created: number;
}

export interface PaymentState {
  id: string;
  customerId: string | null;
  succeeded: boolean;
  /** Fully refunded (or the charge was disputed and lost): the purchase no longer grants Pro. */
  refunded: boolean;
}

/** The webhook event types Credo acts on (everything else is acknowledged and ignored). */
export const HANDLED_EVENT_TYPES = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_succeeded",
  "invoice.payment_failed",
  "charge.refunded",
  "refund.created",
  "refund.updated",
  "charge.dispute.closed",
] as const;

export type HandledEventType = (typeof HANDLED_EVENT_TYPES)[number];

/**
 * A verified webhook event reduced to the ids it points at. The handler never trusts the event's
 * snapshot of an object: it re-reads current state through the provider, so delivery order does
 * not matter.
 */
export interface BillingEvent {
  id: string;
  type: string;
  created: number;
  customerId: string | null;
  subscriptionId: string | null;
  checkoutSessionId: string | null;
  paymentIntentId: string | null;
}

export class WebhookSignatureError extends Error {
  constructor(message = "Invalid webhook signature.") {
    super(message);
    this.name = "WebhookSignatureError";
  }
}

export interface BillingProvider {
  readonly kind: "stripe" | "fake";
  createCustomer(input: { userId: string; email: string }): Promise<string>;
  createCheckoutSession(input: {
    customerId: string;
    userId: string;
    interval: BillingInterval;
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<CheckoutSessionInfo>;
  getCheckoutSession(id: string): Promise<CheckoutSessionInfo | null>;
  /** Expire an open Checkout Session (a newer one replaces it). */
  expireCheckoutSession(id: string): Promise<void>;
  createPortalSession(input: { customerId: string; returnUrl: string }): Promise<{ url: string }>;
  getSubscription(id: string): Promise<SubscriptionSnapshot | null>;
  listSubscriptions(customerId: string): Promise<SubscriptionSnapshot[]>;
  /** Cancel immediately (account deletion). */
  cancelSubscription(id: string): Promise<void>;
  getPayment(paymentIntentId: string): Promise<PaymentState | null>;
  /** Verify a raw webhook body and reduce it to a `BillingEvent`; throws `WebhookSignatureError`. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<BillingEvent>;
}
