// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientEntitlement, refreshBillingStatus, resetBillingStoreForTests, type BillingStatus } from "./use-entitlement";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 27, 12);

const status = (over: Partial<BillingStatus> = {}): BillingStatus => ({
  billingEnabled: true,
  mode: "fake",
  signedIn: false,
  userId: null,
  trialDays: 14,
  account: null,
  serverNow: NOW,
  ...over,
});

describe("clientEntitlement", () => {
  it("is unlocked and unknown before the server answers", () => {
    expect(clientEntitlement(null, NOW, NOW)).toMatchObject({ known: false, plan: "pro", billingEnabled: false });
  });

  it("unlocks everything when billing is off", () => {
    expect(clientEntitlement(status({ billingEnabled: false, mode: "off" }), NOW - 99 * DAY, NOW)).toMatchObject({
      known: true,
      plan: "pro",
      source: "unconfigured",
    });
  });

  it("guests: the trial runs from onboarding, and is unknown until the profile loads", () => {
    expect(clientEntitlement(status(), undefined, NOW).known).toBe(false);
    expect(clientEntitlement(status(), NOW - 5 * DAY, NOW)).toMatchObject({ plan: "trial", trialDaysLeft: 9 });
    expect(clientEntitlement(status(), NOW - 20 * DAY, NOW)).toMatchObject({ plan: "free" });
    expect(clientEntitlement(status(), null, NOW)).toMatchObject({ plan: "free" });
  });

  it("accounts: the server's trial start and subscription win over the device", () => {
    const signedIn = status({
      signedIn: true,
      userId: "u1",
      account: {
        trialStartedAt: NOW - 20 * DAY,
        subscription: { status: "active", interval: "year", currentPeriodEnd: NOW + 100 * DAY, cancelAtPeriodEnd: false },
        lifetime: false,
        hasBillingAccount: true,
        pendingCheckout: null,
      },
    });
    // A fresh onboarding on this device does not restart the trial.
    expect(clientEntitlement(signedIn, NOW, NOW)).toMatchObject({ plan: "pro", source: "subscription", interval: "year" });
    const lapsed = { ...signedIn, account: { ...signedIn.account!, subscription: null } };
    expect(clientEntitlement(lapsed, NOW, NOW)).toMatchObject({ plan: "free" });
  });

  it("nobody's trial, guest or account, counts from before billing launched", () => {
    const launched = { billingLaunchedAt: NOW - 2 * DAY };
    expect(clientEntitlement(status(launched), NOW - 60 * DAY, NOW)).toMatchObject({ plan: "trial", trialDaysLeft: 12 });
    // Onboarded after launch: the device's own start stands.
    expect(clientEntitlement(status(launched), NOW - DAY, NOW)).toMatchObject({ plan: "trial", trialDaysLeft: 13 });
    // Not onboarded: still no trial.
    expect(clientEntitlement(status(launched), null, NOW)).toMatchObject({ plan: "free" });

    const account = { trialStartedAt: NOW - 60 * DAY, subscription: null, lifetime: false, hasBillingAccount: false, pendingCheckout: null };
    const signedIn = { signedIn: true, userId: "u1", account };
    expect(clientEntitlement(status({ ...signedIn, ...launched }), null, NOW)).toMatchObject({ plan: "trial", trialDaysLeft: 12 });
    // Unset (null, or missing from an older cached copy): as recorded.
    expect(clientEntitlement(status({ ...signedIn, billingLaunchedAt: null }), null, NOW)).toMatchObject({ plan: "free" });
    expect(clientEntitlement(status(signedIn), null, NOW)).toMatchObject({ plan: "free" });
  });

  it("offline, a cached trial still ends on time", () => {
    const signedIn = status({
      signedIn: true,
      userId: "u1",
      account: { trialStartedAt: NOW, subscription: null, lifetime: false, hasBillingAccount: false, pendingCheckout: null },
    });
    expect(clientEntitlement(signedIn, null, NOW + 13 * DAY).plan).toBe("trial");
    expect(clientEntitlement(signedIn, null, NOW + 14 * DAY).plan).toBe("free");
  });
});

describe("the cached status", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    resetBillingStoreForTests();
  });

  it("keeps the launch time, so a floored trial also works offline", async () => {
    resetBillingStoreForTests();
    const fetched = status({ billingLaunchedAt: NOW - DAY });
    vi.stubGlobal("fetch", async () => Response.json(fetched));
    await refreshBillingStatus();
    const cached = JSON.parse(localStorage.getItem("credo-billing-status")!) as { status: BillingStatus };
    expect(cached.status.billingLaunchedAt).toBe(NOW - DAY);
    expect(clientEntitlement(cached.status, NOW - 60 * DAY, NOW)).toMatchObject({ plan: "trial", trialDaysLeft: 13 });
  });
});
