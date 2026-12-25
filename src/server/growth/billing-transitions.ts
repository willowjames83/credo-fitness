import type { BillingAccountRow } from "../db/schema/billing";
import type { ServerEvent } from "./counters";

type BillingState = Pick<
  BillingAccountRow,
  "subscriptionId" | "subscriptionStatus" | "interval" | "cancelAtPeriodEnd" | "lifetime"
>;

const PAYING = new Set(["active", "trialing", "past_due"]);
/** Will be charged again unless something changes (a paused or unpaid one can resume). */
const RENEWABLE = new Set([...PAYING, "unpaid", "paused"]);

const paying = (s: BillingState) => PAYING.has(s.subscriptionStatus ?? "");
const renewing = (s: BillingState) => RENEWABLE.has(s.subscriptionStatus ?? "") && !s.cancelAtPeriodEnd;

/**
 * What to count when a user's stored billing state goes from `before` to `after`. Compares states
 * rather than reading webhook events, so a replayed, repeated or out-of-order event finds nothing
 * changed and counts nothing.
 */
export function billingTransitions(before: BillingState, after: BillingState): ServerEvent[] {
  const events: ServerEvent[] = [];
  const same = after.subscriptionId === before.subscriptionId;

  // A new subscription, or an incomplete one whose first payment went through. The same one
  // coming back from `unpaid` or `paused` started long ago.
  if (paying(after) && !paying(before) && (!same || before.subscriptionStatus === "incomplete")) {
    events.push(after.interval === "year" ? "subscription_started_year" : "subscription_started_month");
  }
  // Counted when it stops renewing (the decision), not again when the paid period runs out.
  if (renewing(before) && !renewing(after) && (same || after.subscriptionId === null)) {
    events.push("subscription_canceled");
  }
  if (after.lifetime && !before.lifetime) events.push("lifetime_purchased");
  if (before.lifetime && !after.lifetime) events.push("refund");
  return events;
}
