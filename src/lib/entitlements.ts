/**
 * Plans and entitlements: who has Pro, and what Pro unlocks. Pure TypeScript (no React, no I/O,
 * no clock reads), shared by the server (`src/server/billing/entitlements.ts`), the client
 * (`src/components/billing/use-entitlement.ts`) and the marketing pricing section.
 *
 *   can("credo_score", entitlement)    → boolean
 *   resolvePlan({ billingEnabled, subscription, lifetime, trialStartedAt, billingLaunchedAt, now })
 *                                      → Entitlement
 *
 * Everything not listed in `FEATURES` is free for good: logging, the library, favourites, two
 * programs, the Strength Score, basic charts and history, body metrics, export/import, accounts
 * and sync. When billing is not configured on the server every feature is unlocked.
 */

// ───────────────────────────── features ─────────────────────────────

/** Every Pro feature. Anything not in this list is free. */
export const FEATURES = [
  "adaptive_plans",
  "ai_plans",
  "coach",
  "credo_score",
  "pillar_scores",
  "generated_warmups",
  "guided_cardio",
  "credo_ten",
  "long_trends",
  "unlimited_programs",
  "share_links",
  "mcp",
] as const;

export type Feature = (typeof FEATURES)[number];

export function isFeature(x: unknown): x is Feature {
  return typeof x === "string" && (FEATURES as readonly string[]).includes(x);
}

/** Plain-language name and one line of value for each Pro feature (gates, errors, the plan page). */
export const FEATURE_COPY: Record<Feature, { name: string; value: string }> = {
  adaptive_plans: {
    name: "Adaptive plans",
    value: "A plan built from your schedule, equipment and favourites, rebuilt as they change.",
  },
  ai_plans: { name: "AI plans", value: "Describe what you want and get a full program written for you." },
  coach: { name: "The coach", value: "Ask anything about your training, answered from your own data." },
  credo_score: {
    name: "The full Credo Score",
    value: "Strength, cardio, stability and nutrition in one number you can move.",
  },
  pillar_scores: {
    name: "Pillar scores",
    value: "See what builds your cardio, stability and nutrition scores, and what would move them most.",
  },
  generated_warmups: {
    name: "Generated warm-ups",
    value: "A warm-up built from the movements in your next session.",
  },
  guided_cardio: {
    name: "Guided cardio",
    value: "Norwegian 4×4, intervals and tempo, with cues for every block.",
  },
  credo_ten: {
    name: "Credo Ten percentiles",
    value: "See where each benchmark puts you against people your age and sex, and how it is trending.",
  },
  long_trends: { name: "Long-range trends", value: "Score trends over 8 and 12 weeks and all time." },
  unlimited_programs: { name: "Unlimited programs", value: "Keep as many programs as you like." },
  share_links: { name: "Share links", value: "Share a workout or a program with a public link." },
  mcp: { name: "Connect Claude", value: "Use your Credo data from Claude." },
};

/** Free keeps this many saved programs (library copies or custom). */
export const FREE_PROGRAM_LIMIT = 2;
/** Free sees score trends over this many weeks. */
export const FREE_TREND_WEEKS = 4;

// ───────────────────────────── plans and prices ─────────────────────────────

/** New users get this many days of Pro, no card, from onboarding. `0` disables the trial. */
export const TRIAL_DAYS = 14;
/** The one calm notice appears when this many days (or fewer) are left. */
export const TRIAL_NOTICE_DAYS = 3;

export type BillingInterval = "month" | "year" | "lifetime";
export const BILLING_INTERVALS: readonly BillingInterval[] = ["month", "year", "lifetime"];

export function isBillingInterval(x: unknown): x is BillingInterval {
  return x === "month" || x === "year" || x === "lifetime";
}

/**
 * Display prices for Pro. The amounts charged come from the Stripe prices in the environment
 * (`STRIPE_PRICE_PRO_*`); keep these in step with them. Shared by the plan page and the
 * marketing pricing section.
 */
export const PRO_PRICING: Record<
  BillingInterval,
  { amountCents: number; price: string; unit: string; label: string; note: string; cta: string }
> = {
  month: {
    amountCents: 1999,
    price: "$19.99",
    unit: "/ month",
    label: "Monthly",
    note: "Billed monthly. Cancel anytime.",
    cta: "Get Pro monthly",
  },
  year: {
    amountCents: 14999,
    price: "$149.99",
    unit: "/ year",
    label: "Yearly",
    note: "$12.50 a month, billed yearly. Save 37%.",
    cta: "Get Pro yearly",
  },
  lifetime: {
    amountCents: 29999,
    price: "$299.99",
    unit: "once",
    label: "Lifetime",
    note: "One payment, no renewals.",
    cta: "Get Pro lifetime",
  },
};

/** What Free keeps, in plain language (marketing and the plan page). */
export const FREE_INCLUDES = [
  "Workout logging, with the rest timer and steppers",
  "Cardio, mobility and protein logging",
  "Strength Score",
  "Two programs",
  "Works offline, data on your device",
  "The exercise library and favourites",
  "Basic charts and history",
  "Export, accounts and sync",
] as const;

/** What Pro adds, in plain language (marketing and the plan page). */
export const PRO_INCLUDES = [
  "Adaptive and AI-generated programming",
  "The full Credo Score and all four pillar scores",
  "AI coach grounded in your data",
  "Guided Norwegian 4×4, intervals and tempo",
  "The Credo Ten percentiles and history",
  "Warm-ups generated from each session",
  "Trends beyond four weeks",
  "Unlimited programs and share links",
  "Connect Claude via MCP",
] as const;

// ───────────────────────────── entitlement ─────────────────────────────

/** `trial` is Pro for a limited time; it unlocks everything Pro does. */
export type PlanTier = "free" | "trial" | "pro";

/**
 * Why the user has their plan:
 * - `subscription` — a monthly or yearly Stripe subscription
 * - `lifetime` — a one-time lifetime purchase
 * - `trial` — the no-card trial from onboarding
 * - `unconfigured` — billing is not set up on this server, so everything is unlocked
 * - `none` — Free
 */
export type PlanSource = "subscription" | "lifetime" | "trial" | "unconfigured" | "none";

/** Stripe subscription statuses (other values are treated like `incomplete`). */
export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "unpaid"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "paused";

export interface SubscriptionState {
  status: SubscriptionStatus;
  interval: "month" | "year" | null;
  /** End of the current paid period (ms). */
  currentPeriodEnd: number | null;
  /** True when it will not renew (cancelled in the portal but still paid up). */
  cancelAtPeriodEnd: boolean;
}

export interface Entitlement {
  plan: PlanTier;
  source: PlanSource;
  /** False when the server has no billing: every feature is unlocked and no upgrade UI shows. */
  billingEnabled: boolean;
  /** Billing period of the current plan (`lifetime` for a lifetime purchase). */
  interval: BillingInterval | null;
  /** Subscription status, when there is a subscription on record. */
  status: SubscriptionStatus | null;
  /** Renewal date, or the date access ends when cancelling (ms). */
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  /** A renewal payment failed: still Pro while Stripe retries, but the card needs fixing. */
  paymentProblem: boolean;
  /** The effective start: the recorded one, or the billing launch when that is later. */
  trialStartedAt: number | null;
  trialEndsAt: number | null;
  /** Whole days left in the trial, rounded up (`1` on the last day); `null` without a trial. */
  trialDaysLeft: number | null;
}

/**
 * A subscription still counts as Pro for this long after its period end, so a renewal webhook
 * that arrives late never locks a paying user out.
 */
export const RENEWAL_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface TrialInfo {
  startedAt: number;
  endsAt: number;
  active: boolean;
  /** Whole days left, rounded up (1 on the last day, 0 once it has ended). */
  daysLeft: number;
}

/** Trial window from its start. `null` when there is no start or the trial is disabled. */
export function trialInfo(
  startedAt: number | null | undefined,
  now: number,
  days: number = TRIAL_DAYS,
): TrialInfo | null {
  if (startedAt == null || !Number.isFinite(startedAt) || days <= 0) return null;
  const endsAt = startedAt + days * DAY_MS;
  const active = now < endsAt;
  // Clamped to `days`: a device clock slightly behind the server's must not read "15 days left".
  return { startedAt, endsAt, active, daysLeft: active ? Math.min(days, Math.ceil((endsAt - now) / DAY_MS)) : 0 };
}

/**
 * When a trial counts from. Nobody's trial starts before billing launched: people who onboarded
 * while everything was free get the full trial from launch day instead of losing Pro unannounced.
 * Without a launch time the recorded start stands; without a recorded start there is no trial.
 */
export function effectiveTrialStart(
  recorded: number | null | undefined,
  billingLaunchedAt: number | null | undefined,
): number | null {
  if (recorded == null) return null;
  return billingLaunchedAt == null ? recorded : Math.max(recorded, billingLaunchedAt);
}

/** True when the subscription grants Pro right now. */
export function subscriptionGrantsPro(sub: SubscriptionState | null | undefined, now: number): boolean {
  if (!sub) return false;
  if (sub.status !== "active" && sub.status !== "trialing" && sub.status !== "past_due") return false;
  if (sub.currentPeriodEnd != null && now > sub.currentPeriodEnd + RENEWAL_GRACE_MS) return false;
  return true;
}

export interface ResolveInput {
  billingEnabled: boolean;
  subscription?: SubscriptionState | null;
  /** A paid, unrefunded lifetime purchase. */
  lifetime?: boolean;
  /** The recorded trial start (`profile.onboardedAt`, or what the server stored). */
  trialStartedAt?: number | null;
  /** When billing went live on this server (`CREDO_BILLING_LAUNCHED_AT`), if configured. */
  billingLaunchedAt?: number | null;
  now: number;
  trialDays?: number;
}

/** The single rule for who has Pro. Pure: the same answer on the server, the client and offline. */
export function resolvePlan(input: ResolveInput): Entitlement {
  const { billingEnabled, now } = input;
  const sub = input.subscription ?? null;
  const trialStart = effectiveTrialStart(input.trialStartedAt, input.billingLaunchedAt);
  const trial = trialInfo(trialStart, now, input.trialDays ?? TRIAL_DAYS);
  const base: Entitlement = {
    plan: "free",
    source: "none",
    billingEnabled,
    interval: null,
    status: sub?.status ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    paymentProblem: sub ? sub.status === "past_due" || sub.status === "unpaid" || sub.status === "incomplete" : false,
    trialStartedAt: trial?.startedAt ?? null,
    trialEndsAt: trial?.endsAt ?? null,
    trialDaysLeft: trial?.active ? trial.daysLeft : null,
  };

  if (!billingEnabled) return { ...base, plan: "pro", source: "unconfigured", paymentProblem: false };
  if (input.lifetime) return { ...base, plan: "pro", source: "lifetime", interval: "lifetime", paymentProblem: false };
  if (subscriptionGrantsPro(sub, now)) {
    return { ...base, plan: "pro", source: "subscription", interval: sub!.interval };
  }
  if (trial?.active) return { ...base, plan: "trial", source: "trial" };
  return base;
}

/** The entitlement used while nothing is known yet, and when billing is off: everything unlocked. */
export const UNLOCKED: Entitlement = resolvePlan({ billingEnabled: false, now: 0 });

/** Does this plan include the feature? Pro and the trial include everything. */
export function can(feature: Feature, plan: PlanTier | Pick<Entitlement, "plan">): boolean {
  const tier = typeof plan === "string" ? plan : plan.plan;
  void feature; // Every listed feature is Pro; free features are simply not gated.
  return tier === "pro" || tier === "trial";
}

/** Can another program be saved? Free keeps `FREE_PROGRAM_LIMIT` live programs. */
export function canAddProgram(plan: PlanTier | Pick<Entitlement, "plan">, livePrograms: number): boolean {
  return can("unlimited_programs", plan) || livePrograms < FREE_PROGRAM_LIMIT;
}

/** Longest score-trend range in weeks (`Infinity` = all time). */
export function maxTrendWeeks(plan: PlanTier | Pick<Entitlement, "plan">): number {
  return can("long_trends", plan) ? Number.POSITIVE_INFINITY : FREE_TREND_WEEKS;
}

/**
 * Cardio protocols that need the guided player (Pro). Free keeps the plain timer (`free`) and
 * steady Zone 2, which is one continuous block with a zone target.
 */
export function isGuidedProtocol(protocol: string): boolean {
  return protocol !== "free" && protocol !== "zone2";
}

/** "Pro trial · 9 days left", "Pro · Yearly", "Free"… — the short label for the current plan. */
export function planLabel(e: Entitlement): string {
  if (e.source === "unconfigured") return "All features";
  if (e.plan === "trial") {
    const d = e.trialDaysLeft ?? 0;
    return d <= 1 ? "Pro trial · last day" : `Pro trial · ${d} days left`;
  }
  if (e.plan === "pro") {
    if (e.source === "lifetime") return "Pro · Lifetime";
    return `Pro · ${e.interval === "year" ? "Yearly" : "Monthly"}`;
  }
  return "Free";
}

/** True when the calm end-of-trial notice should show (the last few days, and the day it ends). */
export function trialNoticeDue(e: Entitlement, now: number): "ending" | "ended" | null {
  if (!e.billingEnabled) return null;
  if (e.plan === "trial" && (e.trialDaysLeft ?? 0) <= TRIAL_NOTICE_DAYS) return "ending";
  if (e.plan === "free" && e.trialEndsAt != null && now >= e.trialEndsAt && now - e.trialEndsAt < DAY_MS) return "ended";
  return null;
}
