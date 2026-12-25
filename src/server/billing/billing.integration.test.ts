import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { requireDb } from "../db";
import { resetEnvForTests } from "../env";
import { billingEvents, syncRecords, user } from "../db/schema";
import { HttpError } from "../http";
import type { SessionUser } from "../session";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { billingStatus, cancelBillingForUser, openPortal, startCheckout } from "./checkout";
import { assertCan, getEntitlement } from "./entitlements";
import { createFakeBilling, type FakeBilling } from "./fake";
import { setBillingProviderForTests } from "./registry";
import { getAccount, updateAccount } from "./store";
import { handleWebhook } from "./webhooks";
import { TRIAL_DAYS, resolvePlan } from "@/lib/entitlements";

process.env.CREDO_BILLING_FAKE = "1";
const reachable = await setupTestDatabase();
afterAll(async () => {
  setBillingProviderForTests(null);
  await teardownTestDatabase();
});

const DAY = 86_400_000;

async function createUser(): Promise<SessionUser> {
  const id = randomUUID();
  const email = `${id}@test.local`;
  await requireDb().insert(user).values({ id, name: "t", email, updatedAt: new Date() });
  return { id, email, name: "t", createdAt: new Date() };
}

let fake: FakeBilling;

/** Follow a checkout URL the way a browser would: pay, then wait for the webhooks. */
async function pay(u: SessionUser, interval: "month" | "year" | "lifetime") {
  const { url } = await startCheckout(u, interval, { provider: fake, now: fake.now() });
  const id = new URL(url).searchParams.get("session")!;
  fake.completeCheckout(id);
  await fake.flush();
  return id;
}

describe.skipIf(!reachable)("billing with the fake provider", () => {
  beforeAll(() => {
    fake = createFakeBilling({ baseUrl: "http://localhost:3202" });
  });
  beforeEach(() => {
    fake.reset();
    fake.setDeliver((raw, headers) => handleWebhook(raw, headers, { provider: fake, now: fake.now() }), 0);
    setBillingProviderForTests(fake);
  });

  it("trial → monthly → renew → cancel at period end → lapse to Free", async () => {
    const u = await createUser();
    const start = fake.now();

    // First sight starts the trial, and later calls never move it.
    let ent = await getEntitlement(u.id, { now: start });
    expect(ent).toMatchObject({ plan: "trial", source: "trial", trialDaysLeft: TRIAL_DAYS });
    ent = await getEntitlement(u.id, { now: start + 5 * DAY, onboardedAt: start + 5 * DAY });
    expect(ent.trialDaysLeft).toBe(TRIAL_DAYS - 5);
    await expect(assertCan(u.id, "coach", { now: start })).resolves.toMatchObject({ plan: "trial" });

    // Trial over: Free, and Pro features answer 402.
    fake.advance(15 * DAY);
    expect((await getEntitlement(u.id, { now: fake.now() })).plan).toBe("free");
    const err = await assertCan(u.id, "mcp", { now: fake.now() }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 402, code: "payment_required", details: { feature: "mcp" } });

    // Subscribe monthly.
    await pay(u, "month");
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "pro", source: "subscription", interval: "month", cancelAtPeriodEnd: false });
    const firstEnd = ent.currentPeriodEnd!;
    expect(firstEnd).toBeGreaterThan(fake.now() + 29 * DAY);
    expect((await getAccount(u.id))!.pendingCheckoutId).toBeNull();

    // Renew: the period moves on.
    fake.advance(31 * DAY);
    await fake.flush();
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent.plan).toBe("pro");
    expect(ent.currentPeriodEnd!).toBeGreaterThan(firstEnd);

    // Cancel in the portal: still Pro until the period end.
    const sub = fake.subscriptionsFor((await getAccount(u.id))!.stripeCustomerId!)[0]!;
    fake.setCancelAtPeriodEnd(sub.id, true);
    await fake.flush();
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "pro", cancelAtPeriodEnd: true });

    // Period ends: Free.
    fake.advance(31 * DAY);
    await fake.flush();
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "free", status: "canceled" });
  });

  it("lifetime purchase, then a refund removes it", async () => {
    const u = await createUser();
    await pay(u, "lifetime");
    let ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "pro", source: "lifetime", interval: "lifetime" });
    await expect(startCheckout(u, "month", { provider: fake })).rejects.toMatchObject({ code: "already_subscribed" });

    const row = (await getAccount(u.id))!;
    fake.refund(row.lifetimePaymentIntentId!);
    await fake.flush();
    // Within the trial window the user falls back to the trial, so move it out of the way.
    await updateAccount(u.id, { trialStartedAt: fake.now() - 30 * DAY });
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "free", source: "none" });
  });

  it("payment failure keeps Pro with a payment problem, fixing it clears it", async () => {
    const u = await createUser();
    await pay(u, "year");
    const sub = fake.subscriptionsFor((await getAccount(u.id))!.stripeCustomerId!)[0]!;
    fake.failRenewal(sub.id);
    await fake.flush();
    let ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "pro", status: "past_due", paymentProblem: true, interval: "year" });
    fake.fixPayment(sub.id);
    await fake.flush();
    ent = await getEntitlement(u.id, { now: fake.now() });
    expect(ent).toMatchObject({ plan: "pro", status: "active", paymentProblem: false });
  });

  it("checkout guards: double taps reuse the session, a second subscription is blocked", async () => {
    const u = await createUser();
    const a = await startCheckout(u, "year", { provider: fake });
    const b = await startCheckout(u, "year", { provider: fake });
    expect(b.url).toBe(a.url);
    expect(b.reused).toBe(true);

    // Switching interval replaces (and expires) the open session.
    const c = await startCheckout(u, "month", { provider: fake });
    expect(c.url).not.toBe(a.url);
    expect(fake.session(new URL(a.url).searchParams.get("session")!)!.status).toBe("expired");

    fake.completeCheckout(new URL(c.url).searchParams.get("session")!);
    // No webhook delivered yet: the guard still sees the subscription by re-reading Stripe.
    await expect(startCheckout(u, "year", { provider: fake })).rejects.toMatchObject({ code: "already_subscribed" });
    await fake.flush();
    await expect(startCheckout(u, "lifetime", { provider: fake })).rejects.toMatchObject({ code: "already_subscribed" });

    // Cancelling: a new subscription is still blocked (resume instead), lifetime is allowed.
    const sub = fake.subscriptionsFor((await getAccount(u.id))!.stripeCustomerId!)[0]!;
    fake.setCancelAtPeriodEnd(sub.id, true);
    await fake.flush();
    await expect(startCheckout(u, "month", { provider: fake })).rejects.toMatchObject({ code: "already_subscribed" });
    await expect(startCheckout(u, "lifetime", { provider: fake })).resolves.toMatchObject({ reused: false });
  });

  it("duplicate and out-of-order webhooks end in the same state", async () => {
    const u = await createUser();
    fake.setReverseOrder(true);
    await pay(u, "month");
    fake.setReverseOrder(false);
    expect((await getEntitlement(u.id, { now: fake.now() })).plan).toBe("pro");

    const events = fake.events();
    const before = await getAccount(u.id);
    for (const e of events) await fake.redeliver(e.id);
    const after = await getAccount(u.id);
    expect(after!.subscriptionStatus).toBe(before!.subscriptionStatus);
    expect(after!.currentPeriodEnd).toBe(before!.currentPeriodEnd);
    const processed = await requireDb().select().from(billingEvents);
    expect(processed.filter((p) => events.some((e) => e.id === p.id))).toHaveLength(events.length);
  });

  it("a read on first contact never gives a device that onboarded weeks ago a fresh trial", async () => {
    const onboardedAt = Date.now() - 20 * DAY;
    // 1. The device's profile synced before the first Pro read (the usual order after sign-in).
    const a = await createUser();
    await requireDb().insert(syncRecords).values({ userId: a.id, collection: "profile", id: "me", data: { id: "me", onboardedAt }, updatedAt: onboardedAt });
    const ea = await getEntitlement(a.id);
    expect(ea.plan).toBe("free");
    expect((await getAccount(a.id))!.trialStartedAt).toBe(onboardedAt);

    // 2. Nothing synced yet: GET /api/coach creates the row (from sign-up time), then the status
    // call's onboardedAt hint moves the start back to the device's — and a reload cannot undo it.
    const b = await createUser();
    expect((await getEntitlement(b.id)).plan).toBe("trial");
    const sb = await billingStatus(b, { onboardedAt });
    expect(sb.account!.trialStartedAt).toBe(onboardedAt);
    expect(sb.entitlement!.plan).toBe("free");
    expect((await getEntitlement(b.id)).plan).toBe("free");

    // 3. The hint cannot extend a trial: a later or future onboardedAt never moves it, and an
    // absurdly old one is clamped to a year back.
    expect((await billingStatus(b, { onboardedAt: Date.now() })).account!.trialStartedAt).toBe(onboardedAt);
    expect((await billingStatus(b, { onboardedAt: Date.now() + 30 * DAY })).account!.trialStartedAt).toBe(onboardedAt);
    const c = await createUser();
    const sc = await billingStatus(c, { onboardedAt: 1 });
    expect(sc.account!.trialStartedAt).toBeGreaterThanOrEqual(Date.now() - 366 * DAY);
  });

  it("billing launch: an early user gets the full trial from launch, and nothing stored changes", async () => {
    const now = Date.now();
    const launch = now - 2 * DAY;
    const onboardedAt = now - 60 * DAY;
    const early = await createUser();
    expect((await billingStatus(early, { onboardedAt, now })).entitlement!.plan).toBe("free");

    process.env.CREDO_BILLING_LAUNCHED_AT = new Date(launch).toISOString();
    resetEnvForTests();
    try {
      const s = await billingStatus(early, { onboardedAt, now });
      expect(s.billingLaunchedAt).toBe(launch);
      expect(s.account!.trialStartedAt).toBe(onboardedAt);
      expect((await getAccount(early.id))!.trialStartedAt).toBe(onboardedAt);
      expect(s.entitlement).toMatchObject({ plan: "trial", trialDaysLeft: TRIAL_DAYS - 2, trialEndsAt: launch + TRIAL_DAYS * DAY });
      await expect(assertCan(early.id, "coach", { now })).resolves.toMatchObject({ plan: "trial" });
      // The client, resolving from the same fields, agrees with the server.
      expect(
        resolvePlan({
          billingEnabled: s.billingEnabled,
          subscription: s.account!.subscription,
          lifetime: s.account!.lifetime,
          trialStartedAt: s.account!.trialStartedAt,
          billingLaunchedAt: s.billingLaunchedAt,
          trialDays: s.trialDays,
          now,
        }),
      ).toEqual(s.entitlement);
      await expect(assertCan(early.id, "coach", { now: launch + TRIAL_DAYS * DAY })).rejects.toMatchObject({ status: 402 });

      // Onboarded after launch: their own start. Guests get the launch time too.
      const late = await createUser();
      expect((await billingStatus(late, { onboardedAt: now - DAY, now })).entitlement!.trialDaysLeft).toBe(TRIAL_DAYS - 1);
      expect((await billingStatus(null)).billingLaunchedAt).toBe(launch);
    } finally {
      delete process.env.CREDO_BILLING_LAUNCHED_AT;
      resetEnvForTests();
    }
    expect((await billingStatus(early, { now })).billingLaunchedAt).toBeNull();
    expect((await getEntitlement(early.id, { now })).plan).toBe("free");
  });

  it("rejects a forged webhook", async () => {
    const body = JSON.stringify({ id: "evt_forged", type: "invoice.paid", created: 0, customerId: "cus_x", subscriptionId: null, checkoutSessionId: null, paymentIntentId: null });
    await expect(handleWebhook(body, new Headers({ "x-credo-fake-signature": "nope" }), { provider: fake })).rejects.toMatchObject({ status: 400 });
  });

  it("status: signed out, signed in, refresh, and users never see each other's state", async () => {
    const out = await billingStatus(null);
    expect(out).toMatchObject({ billingEnabled: true, mode: "fake", signedIn: false, account: null, trialDays: TRIAL_DAYS });

    const a = await createUser();
    const b = await createUser();
    const onboardedAt = Date.now() - 3 * DAY;
    const sa = await billingStatus(a, { onboardedAt });
    expect(sa.account!.trialStartedAt).toBe(onboardedAt);
    expect(sa.entitlement).toMatchObject({ plan: "trial", trialDaysLeft: TRIAL_DAYS - 3 });
    // A later (or future) onboardedAt never moves an existing trial start.
    expect((await billingStatus(a, { onboardedAt: Date.now() + 99 * DAY })).account!.trialStartedAt).toBe(onboardedAt);
    // A future onboardedAt on first sight is clamped to now.
    const sb = await billingStatus(b, { onboardedAt: Date.now() + 99 * DAY });
    expect(sb.account!.trialStartedAt).toBeLessThanOrEqual(Date.now());

    await pay(a, "year");
    expect((await billingStatus(a)).entitlement).toMatchObject({ plan: "pro", interval: "year" });
    expect((await billingStatus(b)).entitlement).toMatchObject({ plan: "trial" });
    expect((await billingStatus(b)).account!.hasBillingAccount).toBe(false);
    await expect(openPortal(b, { provider: fake })).rejects.toMatchObject({ status: 404 });
    await expect(openPortal(a, { provider: fake })).resolves.toMatchObject({ url: expect.stringContaining("/api/billing/fake/portal") });

    // Refresh re-reads state even when a webhook was lost.
    fake.setDeliver(null);
    const sub = fake.subscriptionsFor((await getAccount(a.id))!.stripeCustomerId!)[0]!;
    fake.setCancelAtPeriodEnd(sub.id, true);
    expect((await billingStatus(a)).entitlement!.cancelAtPeriodEnd).toBe(false);
    expect((await billingStatus(a, { refresh: true })).entitlement!.cancelAtPeriodEnd).toBe(true);
  });

  it("account deletion cancels the live subscription", async () => {
    const u = await createUser();
    await pay(u, "month");
    expect(await cancelBillingForUser(u.id, { provider: fake })).toEqual({ canceled: 1 });
    await fake.flush();
    const customer = (await getAccount(u.id))!.stripeCustomerId!;
    expect(fake.subscriptionsFor(customer).every((s) => s.status === "canceled")).toBe(true);
    expect(await cancelBillingForUser(randomUUID(), { provider: fake })).toEqual({ canceled: 0 });
  });
});
