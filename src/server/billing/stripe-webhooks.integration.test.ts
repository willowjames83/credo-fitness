import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { requireDb } from "../db";
import { billingEvents, user } from "../db/schema";
import { resetEnvForTests } from "../env";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { getEntitlement } from "./entitlements";
import { setBillingProviderForTests } from "./registry";
import { createStripeProvider } from "./stripe";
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
import { ensureAccount, getAccount, updateAccount } from "./store";
import { handleWebhook } from "./webhooks";

/**
 * Webhook handling with the real Stripe provider: events are built as Stripe sends them, signed
 * with the SDK's `generateTestHeaderString`, verified by `constructEventAsync`, and the handler
 * re-reads state through a Stripe client backed by an in-memory account.
 */

process.env.STRIPE_SECRET_KEY = "sk_test_credo_unit";
process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
process.env.STRIPE_PRICE_PRO_MONTHLY = TEST_PRICES.month;
process.env.STRIPE_PRICE_PRO_YEARLY = TEST_PRICES.year;
process.env.STRIPE_PRICE_PRO_LIFETIME = TEST_PRICES.lifetime;
const reachable = await setupTestDatabase();
resetEnvForTests();
afterAll(async () => {
  setBillingProviderForTests(null);
  await teardownTestDatabase();
});

const DAY = 86_400_000;
let acct: FakeStripeAccount;

function deps() {
  const provider = createStripeProvider({ client: acct.client });
  setBillingProviderForTests(provider);
  return { provider };
}

async function post(type: string, object: unknown, id?: string) {
  const body = stripeEvent(type, object, { id });
  const res = await handleWebhook(body, sign(acct.client, body), deps());
  return (await res.json()) as { outcome: string };
}

async function customerUser() {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: `${id}@test.local`, updatedAt: new Date() });
  // Old trial, so the plan reflects billing only.
  await ensureAccount(id, Date.now() - 60 * DAY);
  const customer = `cus_${id.slice(0, 8)}`;
  await updateAccount(id, { stripeCustomerId: customer });
  return { id, customer };
}

describe.skipIf(!reachable)("Stripe webhooks against Postgres", () => {
  beforeEach(() => {
    acct = new FakeStripeAccount();
  });

  it("checkout.session.completed (subscription) grants Pro from the re-read subscription", async () => {
    const u = await customerUser();
    const sub = stripeSubscription({ id: "sub_a", customer: u.customer, interval: "year", periodEnd: Date.now() + 365 * DAY });
    acct.subscriptions.set(sub.id, sub);
    const session = stripeCheckoutSession({ id: "cs_a", customer: u.customer, userId: u.id, mode: "subscription", interval: "year", subscription: "sub_a" });
    acct.sessions.set(session.id, session);
    expect(await post("checkout.session.completed", session)).toEqual({ received: true, outcome: "processed" });
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "pro", source: "subscription", interval: "year" });
  });

  it("subscription updated / deleted, invoice paid / failed follow Stripe's current state", async () => {
    const u = await customerUser();
    const end = Date.now() + 30 * DAY;
    acct.subscriptions.set("sub_b", stripeSubscription({ id: "sub_b", customer: u.customer, periodEnd: end }));
    await post("customer.subscription.created", acct.subscriptions.get("sub_b"));
    expect((await getEntitlement(u.id)).plan).toBe("pro");

    acct.subscriptions.set("sub_b", stripeSubscription({ id: "sub_b", customer: u.customer, periodEnd: end, status: "past_due" }));
    await post("invoice.payment_failed", stripeInvoice({ id: "in_1", customer: u.customer, subscription: "sub_b" }));
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "pro", paymentProblem: true });

    acct.subscriptions.set("sub_b", stripeSubscription({ id: "sub_b", customer: u.customer, periodEnd: end + 30 * DAY }));
    await post("invoice.paid", stripeInvoice({ id: "in_2", customer: u.customer, subscription: "sub_b" }));
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "pro", paymentProblem: false, currentPeriodEnd: Math.floor((end + 30 * DAY) / 1000) * 1000 });

    acct.subscriptions.set("sub_b", stripeSubscription({ id: "sub_b", customer: u.customer, periodEnd: end, cancelAtPeriodEnd: true }));
    await post("customer.subscription.updated", acct.subscriptions.get("sub_b"));
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "pro", cancelAtPeriodEnd: true });

    acct.subscriptions.set("sub_b", stripeSubscription({ id: "sub_b", customer: u.customer, periodEnd: Date.now() - 5 * DAY, status: "canceled" }));
    await post("customer.subscription.deleted", acct.subscriptions.get("sub_b"));
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "free", status: "canceled" });
  });

  it("out of order: a stale 'deleted' snapshot arriving after a new subscription does not revoke Pro", async () => {
    const u = await customerUser();
    const old = stripeSubscription({ id: "sub_old", customer: u.customer, periodEnd: Date.now() - DAY, status: "canceled", created: Date.now() - 90 * DAY });
    const fresh = stripeSubscription({ id: "sub_new", customer: u.customer, periodEnd: Date.now() + 30 * DAY });
    acct.subscriptions.set(old.id, old);
    acct.subscriptions.set(fresh.id, fresh);
    await post("customer.subscription.created", fresh);
    await post("customer.subscription.deleted", old);
    // An "updated" event whose payload says active arrives after the cancellation: still re-read.
    await post("customer.subscription.updated", { ...old, status: "active" });
    const row = await getAccount(u.id);
    expect(row).toMatchObject({ subscriptionId: "sub_new", subscriptionStatus: "active" });
  });

  it("duplicates are processed once", async () => {
    const u = await customerUser();
    acct.subscriptions.set("sub_d", stripeSubscription({ id: "sub_d", customer: u.customer, periodEnd: Date.now() + 30 * DAY }));
    const evt = `evt_dup_${u.id}`;
    expect((await post("invoice.paid", stripeInvoice({ id: "in_d", customer: u.customer, subscription: "sub_d" }), evt)).outcome).toBe("processed");
    expect((await post("invoice.paid", stripeInvoice({ id: "in_d", customer: u.customer, subscription: "sub_d" }), evt)).outcome).toBe("duplicate");
    const rows = await requireDb().select().from(billingEvents).where(eq(billingEvents.id, evt));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe(u.id);
  });

  it("lifetime: checkout completed in payment mode grants it; a refund (charge or refund event) takes it back", async () => {
    const u = await customerUser();
    const charge = stripeCharge({ id: "ch_l", customer: u.customer, paymentIntent: "pi_l", refunded: false });
    acct.paymentIntents.set("pi_l", { id: "pi_l", customer: u.customer, status: "succeeded", charge });
    const session = stripeCheckoutSession({ id: "cs_l", customer: u.customer, userId: u.id, mode: "payment", interval: "lifetime", paymentIntent: "pi_l" });
    acct.sessions.set(session.id, session);
    await post("checkout.session.completed", session);
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "pro", source: "lifetime" });

    // Refund event first (payload not trusted, payment re-read): still not refunded → kept.
    await post("refund.created", stripeRefund({ id: "re_0", paymentIntent: "pi_l", charge: "ch_l" }));
    expect((await getEntitlement(u.id)).source).toBe("lifetime");

    acct.paymentIntents.set("pi_l", { id: "pi_l", customer: u.customer, status: "succeeded", charge: { ...charge, refunded: true, amount_refunded: 29999 } });
    await post("charge.refunded", { ...charge, refunded: true });
    expect(await getEntitlement(u.id)).toMatchObject({ plan: "free" });

    // Replaying the original completion never re-grants a refunded purchase.
    await post("checkout.session.completed", session);
    expect((await getEntitlement(u.id)).plan).toBe("free");
  });

  it("unpaid or foreign sessions grant nothing; unknown customers and unhandled types are ignored", async () => {
    const u = await customerUser();
    const unpaid = stripeCheckoutSession({ id: "cs_u", customer: u.customer, userId: u.id, mode: "payment", interval: "lifetime", paid: false, paymentIntent: "pi_u" });
    acct.sessions.set(unpaid.id, unpaid);
    await post("checkout.session.completed", unpaid);
    expect((await getEntitlement(u.id)).plan).toBe("free");

    // A session claiming this user but paid by another customer.
    const other = await customerUser();
    acct.paymentIntents.set("pi_x", { id: "pi_x", customer: other.customer, status: "succeeded", charge: stripeCharge({ id: "ch_x", customer: other.customer, paymentIntent: "pi_x", refunded: false }) });
    const foreign = stripeCheckoutSession({ id: "cs_x", customer: other.customer, userId: u.id, mode: "payment", interval: "lifetime", paymentIntent: "pi_x" });
    acct.sessions.set(foreign.id, foreign);
    await post("checkout.session.completed", foreign);
    expect((await getEntitlement(u.id)).plan).toBe("free");
    expect((await getEntitlement(other.id)).plan).toBe("pro");

    expect((await post("invoice.paid", stripeInvoice({ id: "in_z", customer: "cus_nobody", subscription: "sub_z" }))).outcome).toBe("ignored");
    expect((await post("customer.created", { id: "cus_q", object: "customer" })).outcome).toBe("ignored");
  });

  it("rejects bad signatures with 400", async () => {
    const body = stripeEvent("invoice.paid", stripeInvoice({ id: "in_1", customer: "cus_1", subscription: "sub_1" }));
    const headers = sign(acct.client, body, "whsec_wrong");
    await expect(handleWebhook(body, headers, deps())).rejects.toMatchObject({ status: 400 });
  });
});
