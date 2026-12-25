import { getEnv, getFeatures, isProduction } from "../env";
import type { BillingInterval } from "@/lib/entitlements";

/**
 * Which billing provider runs, read at request time:
 *
 * - `"stripe"` — the five Stripe variables are set (`features.billing`) and accounts are on.
 * - `"fake"` — `CREDO_BILLING_FAKE=1` outside production, with accounts on: the deterministic
 *   provider in `fake.ts` (tests, local development, e2e).
 * - `"off"` — neither: every feature is unlocked and no upgrade UI appears.
 *
 * Billing needs accounts (a purchase belongs to an account), so without a database and auth
 * secret billing is off too.
 */
export type BillingMode = "stripe" | "fake" | "off";

const globalForBilling = globalThis as typeof globalThis & { __credoBillingModeOverride?: BillingMode | null };

export function billingMode(): BillingMode {
  const override = globalForBilling.__credoBillingModeOverride;
  if (override !== undefined && override !== null && fakeAllowed()) return override;
  const features = getFeatures();
  if (!features.accounts) return "off";
  if (features.billing) return "stripe";
  if (fakeAllowed()) return "fake";
  return "off";
}

/** The fake may run only when asked for and never in production. */
export function fakeAllowed(): boolean {
  return process.env.CREDO_BILLING_FAKE === "1" && !isProduction();
}

/**
 * Test/e2e hook (fake mode only): force `"off"` to see the unconfigured experience, `null` to go
 * back to the environment's answer.
 */
export function setBillingModeOverride(mode: BillingMode | null): void {
  globalForBilling.__credoBillingModeOverride = mode;
}

export function billingActive(): boolean {
  return billingMode() !== "off";
}

/** When billing went live (`CREDO_BILLING_LAUNCHED_AT`, ms), or `null` when not configured. */
export function billingLaunchedAt(): number | null {
  return getEnv().CREDO_BILLING_LAUNCHED_AT ?? null;
}

/** The Stripe price for each interval (only meaningful in `"stripe"` mode). */
export function priceIdFor(interval: BillingInterval): string | null {
  const env = getEnv();
  if (interval === "month") return env.STRIPE_PRICE_PRO_MONTHLY ?? null;
  if (interval === "year") return env.STRIPE_PRICE_PRO_YEARLY ?? null;
  return env.STRIPE_PRICE_PRO_LIFETIME ?? null;
}

/** Interval for a price id from the environment, or `null` for a price Credo does not sell. */
export function intervalForPrice(priceId: string | null | undefined): BillingInterval | null {
  if (!priceId) return null;
  const env = getEnv();
  if (priceId === env.STRIPE_PRICE_PRO_MONTHLY) return "month";
  if (priceId === env.STRIPE_PRICE_PRO_YEARLY) return "year";
  if (priceId === env.STRIPE_PRICE_PRO_LIFETIME) return "lifetime";
  return null;
}

/** Absolute URL on the app for redirects (success/cancel/portal return). */
export function appUrl(path: string, request?: Request): string {
  const base = getEnv().NEXT_PUBLIC_APP_URL ?? (request ? new URL(request.url).origin : "http://localhost:3000");
  return new URL(path, base).toString();
}
