import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireDb } from "../db";
import { user } from "../db/schema";
import { resetEnvForTests } from "../env";
import type { SessionUser } from "../session";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { startCheckout } from "./checkout";
import { getAccount } from "./store";
import { createStripeProvider } from "./stripe";
import { FakeStripeAccount, TEST_PRICES, TEST_WEBHOOK_SECRET } from "./stripe-fixtures";

/**
 * Checkout through the real Stripe provider against an in-memory account that applies Stripe's
 * idempotency rule: a reused key replays the first answer, or fails when the parameters differ.
 */

process.env.STRIPE_SECRET_KEY = "sk_test_credo_unit";
process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
process.env.STRIPE_PRICE_PRO_MONTHLY = TEST_PRICES.month;
process.env.STRIPE_PRICE_PRO_YEARLY = TEST_PRICES.year;
process.env.STRIPE_PRICE_PRO_LIFETIME = TEST_PRICES.lifetime;
const reachable = await setupTestDatabase();
resetEnvForTests();
afterAll(teardownTestDatabase);

/** The start of a ten-minute window, so every step below falls inside the same one. */
const T0 = Math.ceil(Date.now() / 600_000) * 600_000;
const MINUTE = 60_000;

async function createUser(): Promise<SessionUser> {
  const id = randomUUID();
  const email = `${id}@test.local`;
  await requireDb().insert(user).values({ id, name: "t", email, updatedAt: new Date() });
  return { id, email, name: "t", createdAt: new Date() };
}

describe.skipIf(!reachable)("Stripe checkout idempotency", () => {
  const acct = new FakeStripeAccount();
  const sessionsOf = (u: SessionUser) => [...acct.sessions.values()].filter((s) => s.client_reference_id === u.id);
  beforeEach(() => {
    // Only the clock: the database driver keeps its real timers.
    vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const tap = (u: SessionUser, interval: "month" | "year", atMinute: number) => {
    vi.setSystemTime(T0 + atMinute * MINUTE);
    return startCheckout(u, interval, { provider: createStripeProvider({ client: acct.client }) });
  };

  it("yearly → monthly → yearly within ten minutes opens a fresh, payable session each time", async () => {
    const u = await createUser();
    const first = await tap(u, "year", 0);
    const second = await tap(u, "month", 1);
    const third = await tap(u, "year", 2);
    expect(new Set([first.url, second.url, third.url]).size).toBe(3);
    expect([first, second, third].every((r) => !r.reused)).toBe(true);

    const open = sessionsOf(u).filter((s) => s.status === "open");
    expect(open.map((s) => s.url)).toEqual([third.url]);
    expect((await getAccount(u.id))!.pendingCheckoutId).toBe(open[0]!.id);
  });

  it("a double tap still gets one session", async () => {
    const u = await createUser();
    const [a, b] = await Promise.all([tap(u, "year", 0), tap(u, "year", 0)]);
    expect(b.url).toBe(a.url);
    expect((await tap(u, "year", 3)).url).toBe(a.url);
    expect(sessionsOf(u)).toHaveLength(1);
  });

  it("a retry after a failed attempt is not refused", async () => {
    const u = await createUser();
    // Stripe made the session but the answer never arrived, so nothing was stored.
    const create = acct.client.checkout.sessions.create.bind(acct.client.checkout.sessions);
    acct.client.checkout.sessions.create = (async (...args: Parameters<typeof create>) => {
      await create(...args);
      throw new Error("connection lost");
    }) as typeof create;
    await expect(tap(u, "year", 0)).rejects.toThrow("connection lost");
    acct.client.checkout.sessions.create = create;
    await expect(tap(u, "year", 1)).resolves.toMatchObject({ reused: false });
  });
});
