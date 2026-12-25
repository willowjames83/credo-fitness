import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { like, sql } from "drizzle-orm";
import { getAllSlugs } from "@/lib/blog";
import { GROWTH_LANDINGS } from "@/lib/growth";
import { cancelBillingForUser } from "../billing/checkout";
import { createStripeProvider } from "../billing/stripe";
import {
  FakeStripeAccount,
  TEST_PRICES,
  TEST_WEBHOOK_SECRET,
  sign,
  stripeCharge,
  stripeCheckoutSession,
  stripeEvent,
  stripeInvoice,
  stripeSubscription,
} from "../billing/stripe-fixtures";
import { ensureAccount, updateAccount } from "../billing/store";
import { handleWebhook } from "../billing/webhooks";
import { requireDb } from "../db";
import { billingAccounts, growthCounters, rateLimit, syncRecords, user } from "../db/schema";
import { resetEnvForTests } from "../env";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { EVENT_LIMIT, recordServerEvent, utcDay } from "./counters";
import { growthSummary } from "./summary";

// `connection()` needs a Next request scope; route handlers are called directly here.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

process.env.STRIPE_SECRET_KEY = "sk_test_credo_unit";
process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
process.env.STRIPE_PRICE_PRO_MONTHLY = TEST_PRICES.month;
process.env.STRIPE_PRICE_PRO_YEARLY = TEST_PRICES.year;
process.env.STRIPE_PRICE_PRO_LIFETIME = TEST_PRICES.lifetime;
const reachable = await setupTestDatabase();
resetEnvForTests();
afterAll(teardownTestDatabase);

const ORIGIN = "http://localhost:3202";
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1";

const { POST } = await import("@/app/api/growth/event/route");
const { GET } = await import("@/app/api/growth/summary/route");

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request(`${ORIGIN}/api/growth/event`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "user-agent": PHONE, "x-forwarded-for": "203.0.113.7", ...headers },
      body: JSON.stringify(body),
    }),
  );
const counters = async () =>
  (await requireDb().select().from(growthCounters)).map((r) => [r.event, r.source, r.landing, r.count] as const);
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  resetEnvForTests();
};

async function addUser(createdAt = new Date()): Promise<string> {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: `${id}@test.local`, createdAt, updatedAt: createdAt });
  return id;
}

async function addWorkout(userId: string, at: number, data: Record<string, unknown> = {}, deletedAt: number | null = null) {
  const id = randomUUID();
  await requireDb()
    .insert(syncRecords)
    .values({ userId, collection: "workouts", id, updatedAt: at, deletedAt, data: { id, status: "completed", startedAt: at - 3_600_000, endedAt: at, ...data } });
}

it("no post's slug is also the name of a page", () => {
  expect(getAllSlugs().filter((s) => (GROWTH_LANDINGS as readonly string[]).includes(s))).toEqual([]);
});

describe.skipIf(!reachable)("growth counts", () => {
  beforeEach(async () => {
    await requireDb().execute(sql`truncate growth_counters, rate_limit, sync_records, billing_accounts, billing_events, "user" cascade`);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("POST /api/growth/event", () => {
    it("adds up one row per day, event, source and landing, under concurrency too", async () => {
      const slug = getAllSlugs()[0]!;
      const all = await Promise.all(
        Array.from({ length: 10 }, () => post({ event: "landing_viewed", source: "https://www.reddit.com/r/x", landing: slug })),
      );
      expect(all.map((r) => r.status)).toEqual(Array(10).fill(204));
      await post({ event: "app_opened" });
      await post({ event: "app_opened", source: "whatever", landing: "not-a-post" });
      expect((await counters()).sort()).toEqual([
        ["app_opened", "direct", "other", 1],
        ["app_opened", "other", "other", 1],
        ["landing_viewed", "reddit", slug, 10],
      ]);
      const [row] = await requireDb().select().from(growthCounters);
      expect(Object.keys(row!).sort()).toEqual(["count", "day", "event", "landing", "source"]);
      expect(row!.day).toBe(utcDay(Date.now()));
    });

    it.each([
      ["an unknown event", { event: "clicked" }],
      ["an event only the server counts", { event: "account_created" }],
      ["an extra field", { event: "app_opened", userId: "u1" }],
      ["no event", {}],
    ])("refuses %s", async (_name, body) => {
      expect((await post(body)).status).toBe(400);
      expect(await counters()).toEqual([]);
    });

    it("refuses another site's posts", async () => {
      expect((await post({ event: "app_opened" }, { origin: "https://evil.example" })).status).toBe(403);
      expect(await counters()).toEqual([]);
    });

    it.each([
      ["DNT", { dnt: "1" }],
      ["Sec-GPC", { "sec-gpc": "1" }],
      ["a crawler", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" }],
    ])("answers 204 and counts nothing for %s", async (_name, headers) => {
      expect((await post({ event: "app_opened" }, headers)).status).toBe(204);
      expect(await counters()).toEqual([]);
      expect(await requireDb().select().from(rateLimit)).toEqual([]);
    });

    it("answers 204 and does nothing without a database", async () => {
      const url = process.env.DATABASE_URL;
      setEnv("DATABASE_URL", undefined);
      try {
        expect((await post({ event: "app_opened" })).status).toBe(204);
      } finally {
        setEnv("DATABASE_URL", url);
      }
      expect(await counters()).toEqual([]);
    });

    it("limits one address, never stores it, and drops old limiter rows", async () => {
      const db = requireDb();
      await db.insert(rateLimit).values([
        { id: "old", key: "app:growth:old", count: 3, lastRequest: Date.now() - 2 * EVENT_LIMIT.windowMs },
        { id: "sync", key: "app:sync:u1", count: 3, lastRequest: Date.now() - DAY },
      ]);
      await post({ event: "app_opened" });
      const keys = async () => (await db.select().from(rateLimit)).map((r) => r.key);
      expect(await keys()).toHaveLength(2);
      expect(await keys()).toContain("app:sync:u1");
      expect((await keys()).join()).not.toContain("203.0.113.7");

      await db.update(rateLimit).set({ count: EVENT_LIMIT.max }).where(like(rateLimit.key, "app:growth:%"));
      const limited = await post({ event: "app_opened" });
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBeTruthy();
      expect((await post({ event: "app_opened" }, { "x-forwarded-for": "203.0.113.8" })).status).toBe(204);
    });
  });

  describe("server events", () => {
    it("never throws, whatever the database does", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const broken = { insert: () => { throw new Error("down"); } } as unknown as Parameters<typeof recordServerEvent>[1];
      await expect(recordServerEvent("account_created", broken)).resolves.toBeUndefined();
      expect(log).toHaveBeenCalled();
      await recordServerEvent("account_created");
      expect(await counters()).toEqual([["account_created", "server", "server", 1]]);
    });

    describe("from Stripe webhooks", () => {
      let acct: FakeStripeAccount;
      let customer: string;
      let userId: string;

      beforeEach(async () => {
        acct = new FakeStripeAccount();
        userId = await addUser();
        customer = `cus_${userId.slice(0, 8)}`;
        await ensureAccount(userId, Date.now());
        await updateAccount(userId, { stripeCustomerId: customer });
      });

      const provider = () => createStripeProvider({ client: acct.client });
      async function deliver(type: string, object: unknown, id?: string) {
        const body = stripeEvent(type, object, { id });
        const res = await handleWebhook(body, sign(acct.client, body), { provider: provider() });
        return ((await res.json()) as { outcome: string }).outcome;
      }
      const subscription = (o: Partial<Parameters<typeof stripeSubscription>[0]> = {}) => {
        const s = stripeSubscription({ id: "sub_1", customer, interval: "year", periodEnd: Date.now() + 365 * DAY, ...o });
        acct.subscriptions.set(s.id, s);
        return s;
      };
      const events = async () => Object.fromEntries((await counters()).map(([event, , , n]) => [event, n]));

      it("counts a start and a cancellation once, through replays and repeated events", async () => {
        const s = subscription();
        expect(await deliver("customer.subscription.created", s, "evt_1")).toBe("processed");
        expect(await deliver("customer.subscription.created", s, "evt_1")).toBe("duplicate");
        await deliver("invoice.paid", stripeInvoice({ id: "in_1", customer, subscription: "sub_1" }));
        await Promise.all([1, 2, 3].map(() => deliver("customer.subscription.updated", s)));
        expect(await events()).toEqual({ subscription_started_year: 1 });

        await deliver("customer.subscription.updated", subscription({ cancelAtPeriodEnd: true }));
        const ended = subscription({ status: "canceled", periodEnd: Date.now() - DAY });
        await deliver("customer.subscription.deleted", ended);
        await deliver("customer.subscription.deleted", ended);
        expect(await events()).toEqual({ subscription_started_year: 1, subscription_canceled: 1 });
      });

      it("counts concurrent first deliveries once", async () => {
        const s = subscription({ interval: "month" });
        await Promise.all(["created", "updated", "updated"].map((t) => deliver(`customer.subscription.${t}`, s)));
        expect(await events()).toEqual({ subscription_started_month: 1 });
      });

      it("counts a lifetime purchase and its refund once", async () => {
        const charge = stripeCharge({ id: "ch_1", customer, paymentIntent: "pi_1", refunded: false });
        acct.paymentIntents.set("pi_1", { id: "pi_1", customer, status: "succeeded", charge });
        const session = stripeCheckoutSession({ id: "cs_1", customer, userId, mode: "payment", interval: "lifetime", paymentIntent: "pi_1" });
        acct.sessions.set(session.id, session);
        await deliver("checkout.session.completed", session);
        await deliver("checkout.session.completed", session);
        const refunded = { ...charge, refunded: true, amount_refunded: charge.amount };
        acct.paymentIntents.set("pi_1", { id: "pi_1", customer, status: "succeeded", charge: refunded });
        await deliver("charge.refunded", refunded);
        await deliver("charge.refunded", refunded);
        await deliver("checkout.session.completed", session);
        expect(await events()).toEqual({ lifetime_purchased: 1, refund: 1 });
      });

      it("counts the cancellation when the account is deleted", async () => {
        await deliver("customer.subscription.created", subscription());
        expect(await cancelBillingForUser(userId, { provider: provider() })).toEqual({ canceled: 1 });
        await deliver("customer.subscription.deleted", acct.subscriptions.get("sub_1"));
        expect(await events()).toEqual({ subscription_started_year: 1, subscription_canceled: 1 });
      });

      it("a count that fails leaves billing correct", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        await requireDb().execute(sql`alter table growth_counters rename to growth_counters_away`);
        try {
          expect(await deliver("customer.subscription.created", subscription())).toBe("processed");
        } finally {
          await requireDb().execute(sql`alter table growth_counters_away rename to growth_counters`);
        }
        const [row] = await requireDb().select().from(billingAccounts);
        expect(row!.subscriptionStatus).toBe("active");
      });
    });
  });

  describe("GET /api/growth/summary", () => {
    const TOKEN = "t".repeat(20) + "0123456789abcdef";
    const get = (authorization?: string, query = "") =>
      GET(new Request(`${ORIGIN}/api/growth/summary${query}`, { headers: authorization ? { authorization } : {} }));
    afterEach(() => setEnv("CREDO_GROWTH_TOKEN", undefined));

    it("does not exist without a token, or with one too short to be safe", async () => {
      expect((await get(`Bearer ${TOKEN}`)).status).toBe(404);
      vi.spyOn(console, "error").mockImplementation(() => {});
      setEnv("CREDO_GROWTH_TOKEN", "short");
      expect((await get("Bearer short")).status).toBe(404);
    });

    it("needs the exact token", async () => {
      setEnv("CREDO_GROWTH_TOKEN", TOKEN);
      for (const wrong of [undefined, "Bearer ", `Bearer ${TOKEN}x`, `Bearer ${TOKEN.slice(1)}`, `Basic ${TOKEN}`]) {
        const res = await get(wrong);
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ error: "unauthorized" });
      }
      const ok = await get(`Bearer ${TOKEN}`);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("cache-control")).toBe("no-store");
    });

    it("returns the days asked for, and checks the number", async () => {
      setEnv("CREDO_GROWTH_TOKEN", TOKEN);
      const now = Date.now();
      await recordServerEvent("account_created", undefined, now);
      await recordServerEvent("account_created", undefined, now - 6 * DAY);
      await recordServerEvent("account_created", undefined, now - 7 * DAY);
      const body = (await (await get(`Bearer ${TOKEN}`, "?days=7")).json()) as { from: string; counters: { day: string }[] };
      expect(body.from).toBe(utcDay(now - 6 * DAY));
      expect(body.counters.map((c) => c.day)).toEqual([utcDay(now - 6 * DAY), utcDay(now)]);
      for (const bad of ["0", "367", "1.5", "all"]) expect((await get(`Bearer ${TOKEN}`, `?days=${bad}`)).status).toBe(400);
    });
  });

  describe("the summary's totals", () => {
    // A Wednesday; its week starts on Monday 2026-12-21.
    const NOW = Date.UTC(2026, 11, 23, 12);
    const monday = (weeksAgo: number) => Date.UTC(2026, 11, 21) - weeksAgo * WEEK;

    it("reports cohorts by sign-up week and hides groups under five", async () => {
      // Ten weeks ago: 6 accounts; 5 train in week 1, 4 in week 2, all 6 in week 8.
      const joined = monday(10) + 3 * DAY;
      const big = await Promise.all(Array.from({ length: 6 }, () => addUser(new Date(joined))));
      for (const [i, id] of big.entries()) {
        if (i < 5) await addWorkout(id, joined + WEEK + DAY);
        if (i < 5) await addWorkout(id, joined + WEEK + 2 * DAY); // A second one adds nobody.
        if (i < 4) await addWorkout(id, joined + 2 * WEEK);
        await addWorkout(id, joined + 9 * WEEK - 1);
      }
      // Neither unfinished nor deleted workouts are training.
      await addWorkout(big[4]!, joined + 2 * WEEK, { status: "active" });
      await addWorkout(big[5]!, joined + 2 * WEEK, {}, NOW);
      // Three weeks ago: 4 accounts.
      const small = await Promise.all(Array.from({ length: 4 }, () => addUser(new Date(monday(3)))));
      for (const id of small) await addWorkout(id, monday(3) + WEEK);

      const { accounts, retention } = await growthSummary(requireDb(), 28, NOW);
      const cohort = (weeksAgo: number) => retention.find((r) => r.week === utcDay(monday(weeksAgo)));
      expect(retention).toHaveLength(16);
      expect(cohort(10)).toEqual({ week: "2026-10-12", size: 6, retained: { 1: 5, 2: null, 4: null, 8: 6 } });
      expect(cohort(3)).toEqual({ week: "2026-11-30", size: null, retained: { 1: null } });
      expect(cohort(0)).toEqual({ week: "2026-12-21", size: null, retained: {} });
      expect(accounts.total).toBe(10);
      expect(accounts.newPerWeek.filter((w) => w.count > 0)).toEqual([
        { week: "2026-10-12", count: 6 },
        { week: "2026-11-30", count: 4 },
      ]);
    });

    it("counts accounts that trained in the last 7 and 28 days once each", async () => {
      const [a, b, c, d] = await Promise.all([1, 2, 3, 4].map(() => addUser(new Date(monday(12)))));
      await addWorkout(a!, NOW - DAY);
      await addWorkout(a!, NOW - 2 * DAY);
      await addWorkout(b!, NOW, { startedAt: NOW - 8 * DAY, endedAt: null });
      await addWorkout(c!, NOW - 29 * DAY);
      await addWorkout(d!, NOW + 2 * DAY);
      const { accounts } = await growthSummary(requireDb(), 28, NOW);
      expect(accounts).toMatchObject({ trainedLast7Days: 1, trainedLast28Days: 2 });
    });

    it("adds up trials, plans, estimated MRR and cancellations", async () => {
      const add = async (trialStartedAt: number, patch: Parameters<typeof updateAccount>[1] = { syncedAt: NOW }) => {
        const id = await addUser();
        await ensureAccount(id, trialStartedAt);
        await updateAccount(id, patch);
      };
      const old = NOW - 60 * DAY;
      const pays = (interval: string, status = "active", currentPeriodEnd = NOW + 10 * DAY) => ({
        subscriptionId: `sub_${randomUUID()}`, subscriptionStatus: status, interval, currentPeriodEnd,
      });
      await add(NOW - 3 * DAY);
      await add(old); // The trial is over.
      await add(old, pays("month"));
      await add(old, pays("month", "past_due"));
      await add(old, { ...pays("month"), cancelAtPeriodEnd: true });
      await add(old, pays("month", "canceled"));
      await add(old, pays("year"));
      await add(NOW - DAY, pays("year")); // Bought during the trial: paying, not on trial.
      await add(old, { lifetime: true });
      await recordServerEvent("subscription_canceled", undefined, NOW - 27 * DAY);
      await recordServerEvent("subscription_canceled", undefined, NOW - 28 * DAY);

      // Asking for one day of counters does not shorten the 28-day total.
      const { billing } = await growthSummary(requireDb(), 1, NOW);
      expect(billing).toEqual({
        trialsActive: 1,
        paying: { month: 3, year: 2 },
        estimatedMrrCents: 3 * 1999 + 2500, // 2 × $149.99 / 12 = $24.998
        lifetimeOwners: 1,
        canceledLast28Days: 1,
      });
    });

    it("contains no account ids or emails", async () => {
      const id = await addUser(new Date(NOW - DAY));
      await addWorkout(id, NOW - DAY);
      await ensureAccount(id, NOW - DAY);
      const text = JSON.stringify(await growthSummary(requireDb(), 28, NOW));
      expect(text).not.toContain(id);
      expect(text).not.toContain("@");
    });
  });
});

describe.skipIf(!reachable)("a new account", () => {
  it("is counted once, through the real sign-up", async () => {
    const { getAuth } = await import("../auth");
    const before = (await counters()).find(([event]) => event === "account_created")?.[3] ?? 0;
    await getAuth()!.api.signUpEmail({
      body: { name: "t", email: `${randomUUID()}@test.local`, password: "correct horse battery" },
      headers: new Headers({ origin: ORIGIN }),
    });
    expect((await counters()).find(([event]) => event === "account_created")).toEqual([
      "account_created",
      "server",
      "server",
      before + 1,
    ]);
  });
});
