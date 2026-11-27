import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { BillingInterval } from "@/lib/entitlements";
import {
  WebhookSignatureError,
  type BillingEvent,
  type BillingProvider,
  type CheckoutSessionInfo,
  type PaymentState,
  type SubscriptionSnapshot,
} from "./provider";

/**
 * A deterministic, in-memory stand-in for Stripe (tests, local development and e2e with
 * `CREDO_BILLING_FAKE=1`). It keeps customers, Checkout Sessions, subscriptions and payments,
 * has its own clock, and emits signed webhook events for every change, delivered through the
 * same `verifyWebhook` → `processBillingEvent` path as Stripe's.
 *
 *   const fake = createFakeBilling({ deliver });
 *   fake.completeCheckout(sessionId)     // pay: creates the subscription or the lifetime payment
 *   fake.renew(subId) / fake.failRenewal(subId) / fake.fixPayment(subId)
 *   fake.setCancelAtPeriodEnd(subId, true) / fake.advance(days * DAY)   // lapses at period end
 *   fake.refund(paymentIntentId)
 *   await fake.flush()                   // wait for queued webhook deliveries
 *
 * Ids come from a per-instance tag plus counters, and time from `now()` (real time plus `advance`d offset), so a test that
 * drives it gets the same results every run.
 */

export const FAKE_WEBHOOK_SECRET = "whsec_credo_fake";
const SIGNATURE_HEADER = "x-credo-fake-signature";
const DAY = 24 * 60 * 60 * 1000;
const PERIOD_MS: Record<"month" | "year", number> = { month: 30 * DAY, year: 365 * DAY };

export type Deliver = (rawBody: string, headers: Headers) => Promise<unknown>;

interface FakeSession extends CheckoutSessionInfo {
  successUrl: string;
  cancelUrl: string;
}

interface FakeSub extends SubscriptionSnapshot {
  paymentFailing: boolean;
}

interface FakePortal {
  id: string;
  customerId: string;
  returnUrl: string;
}

export interface FakeBilling extends BillingProvider {
  readonly kind: "fake";
  now(): number;
  advance(ms: number): void;
  completeCheckout(sessionId: string): FakeSession;
  renew(subscriptionId: string): void;
  failRenewal(subscriptionId: string): void;
  fixPayment(subscriptionId: string): void;
  setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): void;
  refund(paymentIntentId: string): void;
  /** Resend an already-delivered event (duplicate delivery). */
  redeliver(eventId: string): Promise<void>;
  /** Wait until every queued delivery has settled. */
  flush(): Promise<void>;
  /** Deliver events in reverse order from now on (out-of-order delivery). */
  setReverseOrder(on: boolean): void;
  setDeliver(deliver: Deliver | null, delayMs?: number): void;
  session(id: string): FakeSession | null;
  portal(id: string): FakePortal | null;
  subscriptionsFor(customerId: string): SubscriptionSnapshot[];
  paymentsFor(customerId: string): PaymentState[];
  events(): BillingEvent[];
  sign(rawBody: string): string;
  reset(): void;
}

export function createFakeBilling(options: { deliver?: Deliver; delayMs?: number; baseUrl?: string } = {}): FakeBilling {
  let deliver: Deliver | null = options.deliver ?? null;
  let delayMs = options.delayMs ?? 0;
  let reverse = false;
  let offset = 0;
  let seq = 0;
  // Ids are unique per instance (a restarted dev server must not reuse a stored customer id).
  let tag = randomBytes(3).toString("hex");
  const customers = new Map<string, { id: string; userId: string; email: string }>();
  const sessions = new Map<string, FakeSession>();
  const idempotent = new Map<string, string>();
  const subs = new Map<string, FakeSub>();
  const payments = new Map<string, PaymentState>();
  const portals = new Map<string, FakePortal>();
  const log: BillingEvent[] = [];
  const raw = new Map<string, string>();
  let inflight: Promise<unknown>[] = [];

  const now = () => Date.now() + offset;
  const next = (prefix: string) => `${prefix}_fake_${tag}${String(++seq).padStart(4, "0")}`;
  const sign = (body: string) => createHmac("sha256", FAKE_WEBHOOK_SECRET).update(body).digest("hex");

  function send(body: string) {
    if (!deliver) return;
    const d = deliver;
    const headers = new Headers({ "content-type": "application/json", [SIGNATURE_HEADER]: sign(body) });
    const p = new Promise<void>((resolve) => setTimeout(resolve, delayMs))
      .then(() => d(body, headers))
      .catch((error) => console.error("[credo] fake billing delivery failed", error));
    inflight.push(p);
  }

  /** Emit events for one change, in order (or reversed, to test out-of-order delivery). */
  function emit(...events: Array<Omit<BillingEvent, "id" | "created">>) {
    const built = events.map((e) => ({ ...e, id: next("evt"), created: now() }));
    for (const e of built) {
      log.push(e);
      raw.set(e.id, JSON.stringify(e));
    }
    for (const e of reverse ? [...built].reverse() : built) send(raw.get(e.id)!);
  }

  const subEvent = (type: string, s: FakeSub) => ({
    type,
    customerId: s.customerId,
    subscriptionId: s.id,
    checkoutSessionId: null,
    paymentIntentId: null,
  });

  const snapshot = (s: FakeSub): SubscriptionSnapshot => {
    const { paymentFailing: _ignored, ...rest } = s;
    void _ignored;
    return { ...rest };
  };

  function requireSub(id: string): FakeSub {
    const s = subs.get(id);
    if (!s) throw new Error(`fake: no subscription ${id}`);
    return s;
  }

  function charge(s: FakeSub) {
    const period = PERIOD_MS[s.interval ?? "month"];
    s.currentPeriodEnd = Math.max(s.currentPeriodEnd ?? now(), now()) + period;
    s.status = "active";
    s.paymentFailing = false;
  }

  const fake: FakeBilling = {
    kind: "fake",
    now,
    advance(ms) {
      offset += ms;
      for (const s of subs.values()) {
        while (s.currentPeriodEnd != null && now() >= s.currentPeriodEnd && (s.status === "active" || s.status === "trialing")) {
          if (s.cancelAtPeriodEnd) {
            s.status = "canceled";
            emit(subEvent("customer.subscription.deleted", s));
          } else if (s.paymentFailing) {
            s.status = "past_due";
            emit(subEvent("invoice.payment_failed", s), subEvent("customer.subscription.updated", s));
          } else {
            charge(s);
            emit(subEvent("invoice.paid", s), subEvent("customer.subscription.updated", s));
          }
        }
      }
    },

    async createCustomer({ userId, email }) {
      for (const c of customers.values()) if (c.userId === userId) return c.id;
      const id = next("cus");
      customers.set(id, { id, userId, email });
      return id;
    },

    async createCheckoutSession({ customerId, userId, interval, successUrl, cancelUrl, idempotencyKey }) {
      const existing = idempotent.get(idempotencyKey);
      if (existing && sessions.get(existing)?.status === "open") return { ...sessions.get(existing)! };
      const id = next("cs");
      const base = options.baseUrl ?? new URL(successUrl).origin;
      const s: FakeSession = {
        id,
        url: `${base}/api/billing/fake/checkout?session=${id}`,
        status: "open",
        mode: interval === "lifetime" ? "payment" : "subscription",
        paymentStatus: "unpaid",
        customerId,
        userId,
        interval,
        subscriptionId: null,
        paymentIntentId: null,
        expiresAt: now() + 60 * 60 * 1000,
        successUrl: successUrl.replace("{CHECKOUT_SESSION_ID}", id),
        cancelUrl,
      };
      sessions.set(id, s);
      idempotent.set(idempotencyKey, id);
      return { ...s };
    },

    async getCheckoutSession(id) {
      const s = sessions.get(id);
      if (!s) return null;
      if (s.status === "open" && now() > s.expiresAt) s.status = "expired";
      return { ...s };
    },

    async expireCheckoutSession(id) {
      const s = sessions.get(id);
      if (s && s.status === "open") {
        s.status = "expired";
        emit({ type: "checkout.session.expired", customerId: s.customerId, subscriptionId: null, checkoutSessionId: id, paymentIntentId: null });
      }
    },

    async createPortalSession({ customerId, returnUrl }) {
      const id = next("bps");
      portals.set(id, { id, customerId, returnUrl });
      return { url: `${options.baseUrl ?? new URL(returnUrl).origin}/api/billing/fake/portal?session=${id}` };
    },

    async getSubscription(id) {
      const s = subs.get(id);
      return s ? snapshot(s) : null;
    },

    async listSubscriptions(customerId) {
      return [...subs.values()].filter((s) => s.customerId === customerId).map(snapshot);
    },

    async cancelSubscription(id) {
      const s = subs.get(id);
      if (!s || s.status === "canceled") return;
      s.status = "canceled";
      s.currentPeriodEnd = now();
      emit(subEvent("customer.subscription.deleted", s));
    },

    async getPayment(id) {
      const p = payments.get(id);
      return p ? { ...p } : null;
    },

    async verifyWebhook(rawBody, headers) {
      const given = headers.get(SIGNATURE_HEADER) ?? "";
      const expected = sign(rawBody);
      const a = Buffer.from(given);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) throw new WebhookSignatureError();
      try {
        return JSON.parse(rawBody) as BillingEvent;
      } catch {
        throw new WebhookSignatureError("Unreadable event.");
      }
    },

    completeCheckout(sessionId) {
      const s = sessions.get(sessionId);
      if (!s) throw new Error(`fake: no session ${sessionId}`);
      if (s.status !== "open") return { ...s };
      s.status = "complete";
      s.paymentStatus = "paid";
      const ref = { customerId: s.customerId, checkoutSessionId: s.id };
      if (s.mode === "payment") {
        const pi = next("pi");
        payments.set(pi, { id: pi, customerId: s.customerId, succeeded: true, refunded: false });
        s.paymentIntentId = pi;
        emit({ type: "checkout.session.completed", ...ref, subscriptionId: null, paymentIntentId: pi });
      } else {
        const interval = (s.interval === "year" ? "year" : "month") satisfies Exclude<BillingInterval, "lifetime">;
        const sub: FakeSub = {
          id: next("sub"),
          customerId: s.customerId!,
          status: "active",
          priceId: `price_fake_${interval}`,
          interval,
          currentPeriodEnd: now() + PERIOD_MS[interval],
          cancelAtPeriodEnd: false,
          created: now(),
          paymentFailing: false,
        };
        subs.set(sub.id, sub);
        s.subscriptionId = sub.id;
        emit(
          { type: "checkout.session.completed", ...ref, subscriptionId: sub.id, paymentIntentId: null },
          subEvent("customer.subscription.created", sub),
          subEvent("invoice.paid", sub),
        );
      }
      return { ...s };
    },

    renew(id) {
      const s = requireSub(id);
      charge(s);
      emit(subEvent("invoice.paid", s), subEvent("customer.subscription.updated", s));
    },

    failRenewal(id) {
      const s = requireSub(id);
      s.paymentFailing = true;
      s.status = "past_due";
      emit(subEvent("invoice.payment_failed", s), subEvent("customer.subscription.updated", s));
    },

    fixPayment(id) {
      const s = requireSub(id);
      if (s.status !== "past_due" && s.status !== "unpaid") return;
      s.paymentFailing = false;
      s.status = "active";
      emit(subEvent("invoice.paid", s), subEvent("customer.subscription.updated", s));
    },

    setCancelAtPeriodEnd(id, cancel) {
      const s = requireSub(id);
      s.cancelAtPeriodEnd = cancel;
      emit(subEvent("customer.subscription.updated", s));
    },

    refund(id) {
      const p = payments.get(id);
      if (!p) throw new Error(`fake: no payment ${id}`);
      p.refunded = true;
      emit({ type: "charge.refunded", customerId: p.customerId, subscriptionId: null, checkoutSessionId: null, paymentIntentId: id });
    },

    async redeliver(eventId) {
      const body = raw.get(eventId);
      if (!body) throw new Error(`fake: no event ${eventId}`);
      send(body);
      await fake.flush();
    },

    async flush() {
      while (inflight.length) {
        const batch = inflight;
        inflight = [];
        await Promise.all(batch);
      }
    },

    setReverseOrder(on) {
      reverse = on;
    },

    setDeliver(d, delay) {
      deliver = d;
      if (delay !== undefined) delayMs = delay;
    },

    session: (id) => {
      const s = sessions.get(id);
      return s ? { ...s } : null;
    },
    portal: (id) => portals.get(id) ?? null,
    subscriptionsFor: (customerId) => [...subs.values()].filter((s) => s.customerId === customerId).map(snapshot),
    paymentsFor: (customerId) => [...payments.values()].filter((p) => p.customerId === customerId).map((p) => ({ ...p })),
    events: () => [...log],
    sign,

    reset() {
      offset = 0;
      seq = 0;
      tag = randomBytes(3).toString("hex");
      reverse = false;
      customers.clear();
      sessions.clear();
      idempotent.clear();
      subs.clear();
      payments.clear();
      portals.clear();
      log.length = 0;
      raw.clear();
      inflight = [];
    },
  };
  return fake;
}

export { SIGNATURE_HEADER as FAKE_SIGNATURE_HEADER };
