import type Stripe from "stripe";
import { createStripeClient } from "./stripe";

/**
 * Test helpers: realistic Stripe objects and events signed with the SDK's own
 * `webhooks.generateTestHeaderString`, plus a Stripe client whose API calls read from an
 * in-memory "account" instead of the network. Test-only (imported by `*.test.ts`).
 */

export const TEST_WEBHOOK_SECRET = "whsec_test_credo_0123456789";
export const TEST_PRICES = { month: "price_month_test", year: "price_year_test", lifetime: "price_life_test" };

const sec = (ms: number) => Math.floor(ms / 1000);

export function stripeSubscription(o: {
  id: string;
  customer: string;
  status?: Stripe.Subscription.Status;
  interval?: "month" | "year";
  periodEnd: number;
  cancelAtPeriodEnd?: boolean;
  cancelAt?: number | null;
  created?: number;
}): Stripe.Subscription {
  const interval = o.interval ?? "month";
  return {
    id: o.id,
    object: "subscription",
    customer: o.customer,
    status: o.status ?? "active",
    cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
    cancel_at: o.cancelAt != null ? sec(o.cancelAt) : null,
    created: sec(o.created ?? o.periodEnd - 30 * 86_400_000),
    metadata: {},
    items: {
      object: "list",
      data: [
        {
          id: `si_${o.id}`,
          object: "subscription_item",
          current_period_end: sec(o.periodEnd),
          current_period_start: sec(o.periodEnd - 30 * 86_400_000),
          price: { id: TEST_PRICES[interval], object: "price", recurring: { interval, interval_count: 1 } },
        },
      ],
      has_more: false,
      url: "/v1/subscription_items",
    },
  } as unknown as Stripe.Subscription;
}

export function stripeCheckoutSession(o: {
  id: string;
  customer: string;
  userId: string;
  mode: "subscription" | "payment";
  interval: "month" | "year" | "lifetime";
  status?: "open" | "complete" | "expired";
  paid?: boolean;
  subscription?: string | null;
  paymentIntent?: string | null;
}): Stripe.Checkout.Session {
  return {
    id: o.id,
    object: "checkout.session",
    customer: o.customer,
    client_reference_id: o.userId,
    metadata: { userId: o.userId, interval: o.interval },
    mode: o.mode,
    status: o.status ?? "complete",
    payment_status: o.paid === false ? "unpaid" : "paid",
    subscription: o.subscription ?? null,
    payment_intent: o.paymentIntent ?? null,
    url: o.status === "open" ? `https://checkout.stripe.com/c/pay/${o.id}` : null,
    expires_at: sec(Date.now() + 3_600_000),
  } as unknown as Stripe.Checkout.Session;
}

export function stripeInvoice(o: { id: string; customer: string; subscription: string }): Stripe.Invoice {
  return {
    id: o.id,
    object: "invoice",
    customer: o.customer,
    parent: { type: "subscription_details", quote_details: null, subscription_details: { subscription: o.subscription, metadata: {} } },
  } as unknown as Stripe.Invoice;
}

export function stripeCharge(o: { id: string; customer: string; paymentIntent: string; refunded: boolean }): Stripe.Charge {
  return {
    id: o.id,
    object: "charge",
    customer: o.customer,
    payment_intent: o.paymentIntent,
    amount: 29999,
    amount_refunded: o.refunded ? 29999 : 0,
    refunded: o.refunded,
    disputed: false,
  } as unknown as Stripe.Charge;
}

export function stripeRefund(o: { id: string; paymentIntent: string; charge: string }): Stripe.Refund {
  return { id: o.id, object: "refund", payment_intent: o.paymentIntent, charge: o.charge, status: "succeeded" } as unknown as Stripe.Refund;
}

let eventSeq = 0;

/** A Stripe event envelope, as Stripe would POST it. */
export function stripeEvent(type: string, object: unknown, o: { id?: string; created?: number } = {}): string {
  const event = {
    id: o.id ?? `evt_test_${++eventSeq}_${Math.random().toString(36).slice(2, 8)}`,
    object: "event",
    api_version: "2026-11-18.endive",
    created: sec(o.created ?? Date.now()),
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object },
  };
  return JSON.stringify(event, null, 2);
}

/** Sign a payload exactly like Stripe does, with the SDK's helper. */
export function sign(stripe: Stripe, payload: string, secret = TEST_WEBHOOK_SECRET, timestamp?: number): Headers {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp });
  return new Headers({ "stripe-signature": header, "content-type": "application/json" });
}

/** An in-memory Stripe account behind a real SDK client (no network). */
export class FakeStripeAccount {
  subscriptions = new Map<string, Stripe.Subscription>();
  sessions = new Map<string, Stripe.Checkout.Session>();
  paymentIntents = new Map<string, { id: string; customer: string; status: string; charge: Stripe.Charge }>();
  created: { customers: unknown[]; sessions: unknown[]; options: unknown[] } = { customers: [], sessions: [], options: [] };
  /** Idempotency keys seen by session creation: the parameters and the first answer, as Stripe keeps them. */
  private idempotent = new Map<string, { params: string; session: Stripe.Checkout.Session }>();
  readonly client: Stripe;

  constructor() {
    const client = createStripeClient("sk_test_credo_unit");
    const notFound = (id: string) => {
      const err = new (client.errors.StripeInvalidRequestError as unknown as new (raw: object) => Error)({
        message: `No such object: ${id}`,
        statusCode: 404,
      });
      return err;
    };
    Object.assign(client.subscriptions, {
      retrieve: async (id: string) => {
        const s = this.subscriptions.get(id);
        if (!s) throw notFound(id);
        return s;
      },
      list: async (p: { customer: string }) => ({
        object: "list",
        data: [...this.subscriptions.values()].filter((s) => s.customer === p.customer),
        has_more: false,
      }),
      cancel: async (id: string) => {
        const s = this.subscriptions.get(id);
        if (s) this.subscriptions.set(id, { ...s, status: "canceled" });
        return s;
      },
    });
    Object.assign(client.checkout.sessions, {
      retrieve: async (id: string) => {
        const s = this.sessions.get(id);
        if (!s) throw notFound(id);
        return s;
      },
      create: async (params: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
        const key = options?.idempotencyKey;
        const seen = key ? this.idempotent.get(key) : undefined;
        if (seen && seen.params !== JSON.stringify(params)) {
          throw new (client.errors.StripeIdempotencyError as unknown as new (raw: object) => Error)({
            message: "Keys for idempotent requests can only be used with the same parameters they were first used with.",
            statusCode: 400,
          });
        }
        if (seen) return seen.session;
        this.created.sessions.push(params);
        this.created.options.push(options);
        const id = `cs_test_${this.sessions.size + 1}`;
        const s = stripeCheckoutSession({
          id,
          customer: String(params.customer),
          userId: String(params.client_reference_id),
          mode: params.mode as "subscription" | "payment",
          interval: (params.metadata as { interval: "month" }).interval,
          status: "open",
          paid: false,
        });
        this.sessions.set(id, s);
        if (key) this.idempotent.set(key, { params: JSON.stringify(params), session: s });
        return s;
      },
      expire: async (id: string) => {
        const s = this.sessions.get(id);
        if (!s) throw notFound(id);
        const expired = { ...s, status: "expired", url: null } as Stripe.Checkout.Session;
        this.sessions.set(id, expired);
        return expired;
      },
    });
    Object.assign(client.customers, {
      create: async (params: unknown, options: unknown) => {
        this.created.customers.push({ params, options });
        return { id: `cus_test_${this.created.customers.length}` };
      },
    });
    Object.assign(client.paymentIntents, {
      retrieve: async (id: string) => {
        const pi = this.paymentIntents.get(id);
        if (!pi) throw notFound(id);
        return { id: pi.id, object: "payment_intent", customer: pi.customer, status: pi.status, latest_charge: pi.charge };
      },
    });
    Object.assign(client.disputes, { list: async () => ({ object: "list", data: [], has_more: false }) });
    Object.assign(client.billingPortal.sessions, {
      create: async (p: { customer: string }) => ({ url: `https://billing.stripe.com/p/session/${p.customer}` }),
    });
    this.client = client;
  }
}
