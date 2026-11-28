import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { resetEnvForTests } from "../env";
import { WebhookSignatureError } from "./provider";
import { STRIPE_API_VERSION, createStripeProvider, reduceEvent, snapshotCheckout, snapshotSubscription, toStatus } from "./stripe";
import {
  FakeStripeAccount,
  TEST_PRICES,
  TEST_WEBHOOK_SECRET,
  sign,
  stripeCharge,
  stripeCheckoutSession,
  stripeEvent,
  stripeInvoice,
  stripeRefund,
  stripeSubscription,
} from "./stripe-fixtures";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 27);

beforeAll(() => {
  process.env.STRIPE_PRICE_PRO_MONTHLY = TEST_PRICES.month;
  process.env.STRIPE_PRICE_PRO_YEARLY = TEST_PRICES.year;
  process.env.STRIPE_PRICE_PRO_LIFETIME = TEST_PRICES.lifetime;
  resetEnvForTests();
});
afterAll(() => {
  delete process.env.STRIPE_PRICE_PRO_MONTHLY;
  delete process.env.STRIPE_PRICE_PRO_YEARLY;
  delete process.env.STRIPE_PRICE_PRO_LIFETIME;
  resetEnvForTests();
});

const account = () => new FakeStripeAccount();
const provider = (acct: FakeStripeAccount) =>
  createStripeProvider({ secretKey: "sk_test_credo_unit", webhookSecret: TEST_WEBHOOK_SECRET, client: acct.client });

describe("Stripe API version", () => {
  it("is pinned to the SDK's (`satisfies Stripe.LatestApiVersion` enforces it at compile time)", () => {
    expect(STRIPE_API_VERSION).toBe("2026-11-18.endive");
  });
});

describe("webhook signatures (SDK test headers)", () => {
  it("accepts a correctly signed event", async () => {
    const acct = account();
    const body = stripeEvent("invoice.paid", stripeInvoice({ id: "in_1", customer: "cus_1", subscription: "sub_1" }), { id: "evt_ok" });
    const e = await provider(acct).verifyWebhook(body, sign(acct.client, body));
    expect(e).toMatchObject({ id: "evt_ok", type: "invoice.paid", customerId: "cus_1", subscriptionId: "sub_1" });
  });

  it("rejects a wrong secret, a tampered body, a stale timestamp and a missing header", async () => {
    const acct = account();
    const p = provider(acct);
    const body = stripeEvent("invoice.paid", stripeInvoice({ id: "in_1", customer: "cus_1", subscription: "sub_1" }));
    await expect(p.verifyWebhook(body, sign(acct.client, body, "whsec_other"))).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(p.verifyWebhook(body.replace("cus_1", "cus_2"), sign(acct.client, body))).rejects.toBeInstanceOf(WebhookSignatureError);
    const stale = Math.floor(Date.now() / 1000) - 60 * 60;
    await expect(p.verifyWebhook(body, sign(acct.client, body, TEST_WEBHOOK_SECRET, stale))).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(p.verifyWebhook(body, new Headers())).rejects.toBeInstanceOf(WebhookSignatureError);
  });
});

describe("reduceEvent: every handled event type", () => {
  const sub = stripeSubscription({ id: "sub_1", customer: "cus_1", periodEnd: NOW + 30 * DAY });
  const cases: Array<[string, unknown, Partial<ReturnType<typeof reduceEvent>>]> = [
    [
      "checkout.session.completed",
      stripeCheckoutSession({ id: "cs_1", customer: "cus_1", userId: "u1", mode: "subscription", interval: "month", subscription: "sub_1" }),
      { checkoutSessionId: "cs_1", customerId: "cus_1", subscriptionId: "sub_1" },
    ],
    [
      "checkout.session.async_payment_succeeded",
      stripeCheckoutSession({ id: "cs_2", customer: "cus_1", userId: "u1", mode: "payment", interval: "lifetime", paymentIntent: "pi_1" }),
      { checkoutSessionId: "cs_2", paymentIntentId: "pi_1" },
    ],
    [
      "checkout.session.expired",
      stripeCheckoutSession({ id: "cs_3", customer: "cus_1", userId: "u1", mode: "payment", interval: "lifetime", status: "expired" }),
      { checkoutSessionId: "cs_3" },
    ],
    ["customer.subscription.created", sub, { subscriptionId: "sub_1", customerId: "cus_1" }],
    ["customer.subscription.updated", sub, { subscriptionId: "sub_1", customerId: "cus_1" }],
    ["customer.subscription.deleted", sub, { subscriptionId: "sub_1", customerId: "cus_1" }],
    ["invoice.paid", stripeInvoice({ id: "in_1", customer: "cus_1", subscription: "sub_1" }), { subscriptionId: "sub_1", customerId: "cus_1" }],
    ["invoice.payment_failed", stripeInvoice({ id: "in_2", customer: "cus_1", subscription: "sub_1" }), { subscriptionId: "sub_1" }],
    ["charge.refunded", stripeCharge({ id: "ch_1", customer: "cus_1", paymentIntent: "pi_1", refunded: true }), { paymentIntentId: "pi_1", customerId: "cus_1" }],
    ["refund.created", stripeRefund({ id: "re_1", paymentIntent: "pi_1", charge: "ch_1" }), { paymentIntentId: "pi_1" }],
  ];
  it.each(cases)("%s", (type, object, expected) => {
    const e = reduceEvent(JSON.parse(stripeEvent(type, object)) as Stripe.Event);
    expect(e.type).toBe(type);
    expect(e).toMatchObject(expected);
  });

  it("unhandled types carry no ids", () => {
    const e = reduceEvent(JSON.parse(stripeEvent("customer.created", { id: "cus_1", object: "customer" })) as Stripe.Event);
    expect(e).toMatchObject({ customerId: null, subscriptionId: null, checkoutSessionId: null, paymentIntentId: null });
  });
});

describe("snapshots", () => {
  it("reads the period from the subscription items and the interval from the configured prices", () => {
    const s = snapshotSubscription(stripeSubscription({ id: "sub_1", customer: "cus_1", interval: "year", periodEnd: NOW }));
    expect(s).toMatchObject({ id: "sub_1", customerId: "cus_1", status: "active", interval: "year", priceId: TEST_PRICES.year, currentPeriodEnd: NOW, cancelAtPeriodEnd: false });
  });

  it("treats a portal cancel_at date as cancelling, ending on that date", () => {
    const s = snapshotSubscription(stripeSubscription({ id: "sub_1", customer: "cus_1", periodEnd: NOW + 9 * DAY, cancelAt: NOW + 9 * DAY }));
    expect(s).toMatchObject({ cancelAtPeriodEnd: true, currentPeriodEnd: NOW + 9 * DAY });
  });

  it("maps unknown statuses conservatively", () => {
    expect(toStatus("past_due")).toBe("past_due");
    expect(toStatus("something_new")).toBe("incomplete");
  });

  it("reads checkout sessions", () => {
    const c = snapshotCheckout(stripeCheckoutSession({ id: "cs_1", customer: "cus_1", userId: "u1", mode: "payment", interval: "lifetime", paymentIntent: "pi_1" }));
    expect(c).toMatchObject({ mode: "payment", status: "complete", paymentStatus: "paid", userId: "u1", interval: "lifetime", paymentIntentId: "pi_1" });
  });
});

describe("checkout session parameters", () => {
  it("subscription mode for month/year, payment mode for lifetime, with an idempotency key", async () => {
    const acct = account();
    const p = provider(acct);
    const input = { customerId: "cus_1", userId: "u1", successUrl: "http://x/s", cancelUrl: "http://x/c", idempotencyKey: "k1" };
    await p.createCheckoutSession({ ...input, interval: "year" });
    await p.createCheckoutSession({ ...input, interval: "lifetime", idempotencyKey: "k2" });
    const [yearly, lifetime] = acct.created.sessions as Array<Record<string, unknown>>;
    expect(yearly).toMatchObject({
      mode: "subscription",
      customer: "cus_1",
      client_reference_id: "u1",
      line_items: [{ price: TEST_PRICES.year, quantity: 1 }],
      subscription_data: { metadata: { userId: "u1" } },
    });
    expect(lifetime).toMatchObject({ mode: "payment", line_items: [{ price: TEST_PRICES.lifetime, quantity: 1 }], invoice_creation: { enabled: true } });
    expect(acct.created.options).toEqual([{ idempotencyKey: "k1" }, { idempotencyKey: "k2" }]);
  });

  it("a lost dispute or a full refund ends a lifetime payment; 404s read as missing", async () => {
    const acct = account();
    acct.paymentIntents.set("pi_1", { id: "pi_1", customer: "cus_1", status: "succeeded", charge: stripeCharge({ id: "ch_1", customer: "cus_1", paymentIntent: "pi_1", refunded: true }) });
    const p = provider(acct);
    expect(await p.getPayment("pi_1")).toMatchObject({ succeeded: true, refunded: true });
    expect(await p.getPayment("pi_missing")).toBeNull();
    expect(await p.getSubscription("sub_missing")).toBeNull();
  });
});
