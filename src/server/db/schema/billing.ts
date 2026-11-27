import { bigint, boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Billing state, one row per user (created the first time the server sees the user, which also
 * fixes the trial start). Subscription and lifetime fields are written only from Stripe state
 * read back after a verified webhook (or a reconcile), never from anything the client sends.
 * Times are ms since the epoch. See `src/server/billing/` and `docs/BILLING.md`.
 */
export const billingAccounts = pgTable(
  "billing_accounts",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Start of the no-card Pro trial; set once on first sight and never moved later. */
    trialStartedAt: bigint("trial_started_at", { mode: "number" }),
    stripeCustomerId: text("stripe_customer_id").unique(),

    /** The subscription that currently decides the plan (best of the customer's subscriptions). */
    subscriptionId: text("subscription_id"),
    /** Stripe subscription status (`active`, `past_due`, `canceled`, …). */
    subscriptionStatus: text("subscription_status"),
    priceId: text("price_id"),
    /** `month` | `year`, from the price. */
    interval: text("interval"),
    currentPeriodEnd: bigint("current_period_end", { mode: "number" }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),

    /** A paid, unrefunded lifetime purchase. */
    lifetime: boolean("lifetime").notNull().default(false),
    lifetimePaymentIntentId: text("lifetime_payment_intent_id"),
    lifetimePurchasedAt: bigint("lifetime_purchased_at", { mode: "number" }),

    /** The open Checkout Session, reused on double taps until it completes or expires. */
    pendingCheckoutId: text("pending_checkout_id"),
    pendingCheckoutInterval: text("pending_checkout_interval"),
    pendingCheckoutUrl: text("pending_checkout_url"),
    pendingCheckoutExpiresAt: bigint("pending_checkout_expires_at", { mode: "number" }),

    /** Last time Stripe state was written here (ms). */
    syncedAt: bigint("synced_at", { mode: "number" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("billing_accounts_subscription_idx").on(t.subscriptionId)],
);

/** Webhook events already processed, by Stripe event id (idempotency). */
export const billingEvents = pgTable("billing_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  /** The user the event resolved to, when it did (no foreign key: kept after account deletion). */
  userId: text("user_id"),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});

export type BillingAccountRow = typeof billingAccounts.$inferSelect;
