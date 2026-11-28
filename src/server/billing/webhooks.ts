import { requireDb, type Database } from "../db";
import { HttpError, json } from "../http";
import {
  HANDLED_EVENT_TYPES,
  WebhookSignatureError,
  type BillingEvent,
  type BillingProvider,
} from "./provider";
import { findUserByCustomer, findUserByPaymentIntent, markProcessed, wasProcessed } from "./store";
import { reconcileUser } from "./sync";

/**
 * Webhook handling, shared by Stripe and the fake:
 *
 * 1. `provider.verifyWebhook` checks the signature over the raw body (else 400).
 * 2. Already-processed event ids are acknowledged without doing anything (idempotency).
 * 3. The event is mapped to a user through ids Credo stored itself (customer id, lifetime
 *    payment intent), never through metadata alone.
 * 4. `reconcileUser` re-reads that user's state from the provider and stores it.
 * 5. The event id is recorded. A failure before this answers 500 so Stripe retries.
 */

export type ProcessOutcome = "processed" | "duplicate" | "ignored";

export interface WebhookDeps {
  provider: BillingProvider;
  db?: Database;
  now?: number;
}

const HANDLED = new Set<string>(HANDLED_EVENT_TYPES);

async function resolveUser(event: BillingEvent, deps: WebhookDeps): Promise<string | null> {
  const db = deps.db ?? requireDb();
  let customerId = event.customerId;
  if (!customerId && event.checkoutSessionId) {
    customerId = (await deps.provider.getCheckoutSession(event.checkoutSessionId))?.customerId ?? null;
  }
  if (!customerId && event.subscriptionId) {
    customerId = (await deps.provider.getSubscription(event.subscriptionId))?.customerId ?? null;
  }
  if (customerId) {
    const user = await findUserByCustomer(customerId, db);
    if (user) return user;
  }
  if (event.paymentIntentId) {
    const user = await findUserByPaymentIntent(event.paymentIntentId, db);
    if (user) return user;
    const payment = await deps.provider.getPayment(event.paymentIntentId);
    if (payment?.customerId) return findUserByCustomer(payment.customerId, db);
  }
  return null;
}

export async function processBillingEvent(event: BillingEvent, deps: WebhookDeps): Promise<ProcessOutcome> {
  const db = deps.db ?? requireDb();
  if (await wasProcessed(event.id, db)) return "duplicate";
  if (!HANDLED.has(event.type)) {
    await markProcessed(event.id, event.type, null, db);
    return "ignored";
  }
  const userId = await resolveUser(event, deps);
  if (!userId) {
    // Not one of ours (another app on the same Stripe account, or a deleted account).
    await markProcessed(event.id, event.type, null, db);
    return "ignored";
  }
  const refundish =
    event.type === "charge.refunded" ||
    event.type.startsWith("refund.") ||
    event.type === "charge.dispute.closed";
  await reconcileUser(userId, {
    provider: deps.provider,
    db,
    now: deps.now,
    checkoutSessionId: event.checkoutSessionId,
    checkPayments: refundish,
  });
  await markProcessed(event.id, event.type, userId, db);
  return "processed";
}

/** The body of `POST /api/billing/webhook`, given the raw body and headers. */
export async function handleWebhook(rawBody: string, headers: Headers, deps: WebhookDeps): Promise<Response> {
  let event: BillingEvent;
  try {
    event = await deps.provider.verifyWebhook(rawBody, headers);
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      throw new HttpError(400, "invalid_request", { message: "Invalid signature." });
    }
    throw error;
  }
  const outcome = await processBillingEvent(event, deps);
  return json({ received: true, outcome });
}
