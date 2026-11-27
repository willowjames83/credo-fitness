import { describe, expect, it } from "vitest";
import {
  FEATURES,
  FREE_PROGRAM_LIMIT,
  PRO_PRICING,
  RENEWAL_GRACE_MS,
  TRIAL_DAYS,
  UNLOCKED,
  can,
  canAddProgram,
  isBillingInterval,
  isFeature,
  isGuidedProtocol,
  maxTrendWeeks,
  planLabel,
  resolvePlan,
  subscriptionGrantsPro,
  trialInfo,
  trialNoticeDue,
  type PlanTier,
  type SubscriptionState,
} from "./entitlements";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 27, 12);

const sub = (over: Partial<SubscriptionState> = {}): SubscriptionState => ({
  status: "active",
  interval: "month",
  currentPeriodEnd: NOW + 20 * DAY,
  cancelAtPeriodEnd: false,
  ...over,
});

describe("can", () => {
  it.each<[PlanTier, boolean]>([
    ["free", false],
    ["trial", true],
    ["pro", true],
  ])("every feature on %s → %s", (plan, expected) => {
    for (const f of FEATURES) expect(can(f, plan)).toBe(expected);
  });

  it("accepts an entitlement", () => {
    expect(can("coach", UNLOCKED)).toBe(true);
    expect(can("coach", resolvePlan({ billingEnabled: true, now: NOW }))).toBe(false);
  });

  it("guards feature names", () => {
    expect(isFeature("mcp")).toBe(true);
    expect(isFeature("logging")).toBe(false);
    expect(isBillingInterval("year")).toBe(true);
    expect(isBillingInterval("week")).toBe(false);
  });
});

describe("trialInfo", () => {
  it("counts whole days left, rounding up", () => {
    const t = trialInfo(NOW, NOW, 14)!;
    expect(t.daysLeft).toBe(14);
    expect(t.endsAt).toBe(NOW + 14 * DAY);
    expect(trialInfo(NOW, NOW + 5 * DAY + 1, 14)!.daysLeft).toBe(9);
    expect(trialInfo(NOW, NOW + 14 * DAY - 1, 14)!.daysLeft).toBe(1);
    // A clock a moment behind the trial start never shows more than the trial length.
    expect(trialInfo(NOW, NOW - 2_000, 14)!.daysLeft).toBe(14);
  });

  it("ends exactly at start + days", () => {
    const t = trialInfo(NOW, NOW + 14 * DAY, 14)!;
    expect(t.active).toBe(false);
    expect(t.daysLeft).toBe(0);
  });

  it("is off without a start or with 0 days", () => {
    expect(trialInfo(null, NOW)).toBeNull();
    expect(trialInfo(NOW, NOW, 0)).toBeNull();
  });

  it("uses TRIAL_DAYS by default", () => {
    expect(trialInfo(NOW, NOW)!.daysLeft).toBe(TRIAL_DAYS);
  });
});

describe("resolvePlan", () => {
  it("unlocks everything when billing is not configured", () => {
    const e = resolvePlan({ billingEnabled: false, now: NOW, trialStartedAt: NOW - 100 * DAY });
    expect(e).toMatchObject({ plan: "pro", source: "unconfigured", billingEnabled: false });
    expect(planLabel(e)).toBe("All features");
  });

  it("is Free with nothing on record", () => {
    expect(resolvePlan({ billingEnabled: true, now: NOW })).toMatchObject({ plan: "free", source: "none" });
  });

  it("gives the trial from its start", () => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, trialStartedAt: NOW - 5 * DAY });
    expect(e).toMatchObject({ plan: "trial", source: "trial", trialDaysLeft: 9 });
    expect(planLabel(e)).toBe("Pro trial · 9 days left");
  });

  it("ends the trial quietly into Free", () => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, trialStartedAt: NOW - 15 * DAY });
    expect(e).toMatchObject({ plan: "free", source: "none", trialDaysLeft: null });
    expect(e.trialEndsAt).toBe(NOW - DAY);
  });

  it("respects trialDays = 0", () => {
    expect(resolvePlan({ billingEnabled: true, now: NOW, trialStartedAt: NOW, trialDays: 0 }).plan).toBe("free");
  });

  it("subscription beats the trial", () => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, trialStartedAt: NOW, subscription: sub({ interval: "year" }) });
    expect(e).toMatchObject({ plan: "pro", source: "subscription", interval: "year" });
    expect(planLabel(e)).toBe("Pro · Yearly");
  });

  it("lifetime beats everything", () => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, lifetime: true, subscription: sub({ status: "canceled" }) });
    expect(e).toMatchObject({ plan: "pro", source: "lifetime", interval: "lifetime", paymentProblem: false });
    expect(planLabel(e)).toBe("Pro · Lifetime");
  });

  it.each<[SubscriptionState["status"], PlanTier, boolean]>([
    ["active", "pro", false],
    ["trialing", "pro", false],
    ["past_due", "pro", true],
    ["unpaid", "free", true],
    ["incomplete", "free", true],
    ["incomplete_expired", "free", false],
    ["canceled", "free", false],
    ["paused", "free", false],
  ])("status %s → %s (payment problem %s)", (status, plan, problem) => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, subscription: sub({ status }) });
    expect(e.plan).toBe(plan);
    expect(e.paymentProblem).toBe(problem);
  });

  it("keeps a cancelling subscription until its period end, then a grace window", () => {
    const s = sub({ cancelAtPeriodEnd: true, currentPeriodEnd: NOW });
    expect(resolvePlan({ billingEnabled: true, now: NOW, subscription: s })).toMatchObject({
      plan: "pro",
      cancelAtPeriodEnd: true,
    });
    expect(subscriptionGrantsPro(s, NOW + RENEWAL_GRACE_MS)).toBe(true);
    expect(subscriptionGrantsPro(s, NOW + RENEWAL_GRACE_MS + 1)).toBe(false);
  });

  it("a lapsed subscription falls back to an active trial", () => {
    const e = resolvePlan({ billingEnabled: true, now: NOW, trialStartedAt: NOW - DAY, subscription: sub({ status: "canceled" }) });
    expect(e.plan).toBe("trial");
  });
});

describe("limits", () => {
  it("free keeps two programs", () => {
    expect(canAddProgram("free", FREE_PROGRAM_LIMIT - 1)).toBe(true);
    expect(canAddProgram("free", FREE_PROGRAM_LIMIT)).toBe(false);
    expect(canAddProgram("trial", 40)).toBe(true);
    expect(canAddProgram("pro", 40)).toBe(true);
  });

  it("free trends stop at four weeks", () => {
    expect(maxTrendWeeks("free")).toBe(4);
    expect(maxTrendWeeks("pro")).toBe(Number.POSITIVE_INFINITY);
  });

  it("guided cardio excludes the plain timer and steady Zone 2", () => {
    expect(isGuidedProtocol("free")).toBe(false);
    expect(isGuidedProtocol("zone2")).toBe(false);
    expect(isGuidedProtocol("norwegian_4x4")).toBe(true);
    expect(isGuidedProtocol("intervals")).toBe(true);
    expect(isGuidedProtocol("tempo")).toBe(true);
  });
});

describe("trialNoticeDue", () => {
  it("speaks up only near the end and on the day it ends", () => {
    const at = (daysIn: number) =>
      trialNoticeDue(resolvePlan({ billingEnabled: true, now: NOW + daysIn * DAY, trialStartedAt: NOW }), NOW + daysIn * DAY);
    expect(at(0)).toBeNull();
    expect(at(10)).toBeNull();
    expect(at(11.5)).toBe("ending");
    expect(at(14.2)).toBe("ended");
    expect(at(15.5)).toBeNull();
  });

  it("never shows without billing", () => {
    expect(trialNoticeDue(UNLOCKED, NOW)).toBeNull();
  });
});

describe("pricing", () => {
  it("matches the published prices", () => {
    expect(PRO_PRICING.month.price).toBe("$19.99");
    expect(PRO_PRICING.year.price).toBe("$149.99");
    expect(PRO_PRICING.lifetime.price).toBe("$299.99");
    expect(PRO_PRICING.year.amountCents).toBe(14999);
  });
});
