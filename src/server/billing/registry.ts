import { HttpError } from "../http";
import { billingMode, fakeAllowed } from "./config";
import { createFakeBilling, type FakeBilling } from "./fake";
import type { BillingProvider } from "./provider";
import { createStripeProvider } from "./stripe";
import { handleWebhook } from "./webhooks";

/** Which `BillingProvider` serves this request: Stripe, the process-wide fake, or a test override. */

const globalForFake = globalThis as typeof globalThis & {
  __credoFakeBilling?: FakeBilling;
  __credoBillingProviderOverride?: BillingProvider | null;
};

/** The process-wide fake (dev server, e2e). Its webhooks are delivered to this process. */
export function getFakeBilling(): FakeBilling {
  if (!globalForFake.__credoFakeBilling) {
    const fake = createFakeBilling({ delayMs: process.env.NODE_ENV === "test" ? 0 : 600 });
    fake.setDeliver((raw, headers) => handleWebhook(raw, headers, { provider: fake }));
    globalForFake.__credoFakeBilling = fake;
  }
  return globalForFake.__credoFakeBilling;
}

/** Tests: use this provider instead of the environment's. `null` restores the default. */
export function setBillingProviderForTests(provider: BillingProvider | null): void {
  globalForFake.__credoBillingProviderOverride = provider;
}

/** The provider for the current mode. Throws 503 `billing_unavailable` when billing is off. */
export function getBillingProvider(): BillingProvider {
  const override = globalForFake.__credoBillingProviderOverride;
  if (override) return override;
  const mode = billingMode();
  if (mode === "stripe") return createStripeProvider();
  if (mode === "fake" && fakeAllowed()) return getFakeBilling();
  throw billingUnavailable();
}

export const billingUnavailable = () =>
  new HttpError(503, "billing_unavailable", {
    message: "Billing is not configured on this server. Every Pro feature is already enabled.",
  });

