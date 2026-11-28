/**
 * Billing entry point (server only). See `docs/BILLING.md` and the "Billing" section of
 * `src/server/README.md`.
 *
 *   assertCan(userId, "coach")     → Entitlement, or throws 402 payment_required
 *   getEntitlement(userId)         → Entitlement
 *   cancelBillingForUser(userId)   → cancels any live subscription (account deletion)
 */
export { billingActive, billingMode } from "./config";
export { assertCan, getEntitlement, paymentRequired, userCan } from "./entitlements";
export { cancelBillingForUser } from "./checkout";
export { billingUnavailable, getBillingProvider, getFakeBilling, setBillingProviderForTests } from "./registry";
export type { Entitlement, Feature } from "@/lib/entitlements";
