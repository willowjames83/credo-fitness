"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Check, CloudOff, CreditCard, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { countOnce } from "@/lib/growth";
import {
  BILLING_INTERVALS,
  FREE_INCLUDES,
  PRO_INCLUDES,
  PRO_PRICING,
  isBillingInterval,
  type BillingInterval,
  type Entitlement,
} from "@/lib/entitlements";
import { clientEntitlement, refreshBillingStatus, useEntitlement, type ClientEntitlement } from "./use-entitlement";

const longDate = new Intl.DateTimeFormat("en-GB", { month: "long", day: "numeric", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric" });

const POLL_MS = 1_500;
const POLL_TRIES = 12;

/** Bought (not trial, not unconfigured). */
function isPaid(e: Pick<Entitlement, "billingEnabled" | "source">): boolean {
  return e.billingEnabled && (e.source === "subscription" || e.source === "lifetime");
}

/** `/app/you/plan`: current plan, what Pro adds, purchase, return from Checkout, manage billing. */
export function PlanScreen() {
  const e = useEntitlement();
  const router = useRouter();
  const params = useSearchParams();
  const now = useNow();

  const requested = params.get("interval");
  const [interval, setInterval] = useState<BillingInterval>(isBillingInterval(requested) ? requested : "year");
  const [busy, setBusy] = useState<null | "checkout" | "portal" | "refresh">(null);
  const [error, setError] = useState<string | null>(null);
  const [returned] = useState(() => params.get("checkout"));
  const [confirm, setConfirm] = useState<"waiting" | "done" | "slow" | null>(returned === "success" ? "waiting" : null);

  const paid = isPaid(e);

  // Only where there is a plan to choose: a view while everything is free must not use up the count.
  useEffect(() => (e.billingEnabled ? countOnce("plan_viewed") : undefined), [e.billingEnabled]);

  // Back from Checkout: unlock as soon as the webhook lands (re-reading Stripe while we wait).
  useEffect(() => {
    if (returned !== "success") return;
    let cancelled = false;
    void (async () => {
      let done = false;
      for (let i = 0; i < POLL_TRIES && !cancelled; i++) {
        const status = await refreshBillingStatus({ fromStripe: i > 0 });
        if (cancelled) return;
        done = isPaid(clientEntitlement(status, null, Date.now()));
        if (done) {
          setConfirm("done");
          window.history.replaceState(null, "", "/app/you/plan");
          return;
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
      if (!cancelled) setConfirm(done ? "done" : "slow");
    })();
    return () => {
      cancelled = true;
    };
  }, [returned]);

  const returnState = confirm === "waiting" && paid ? "done" : confirm;

  async function buy() {
    setError(null);
    if (!e.signedIn) {
      router.push(`/signup?next=${encodeURIComponent(`/app/you/plan?interval=${interval}`)}`);
      return;
    }
    setBusy("checkout");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ interval }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; message?: string; error?: string };
      if (res.ok && body.url) {
        countOnce("checkout_started");
        window.location.assign(body.url);
        return;
      }
      if (body.error === "already_subscribed") void refreshBillingStatus({ fromStripe: true });
      setError(body.message ?? "Checkout couldn't start. Try again in a moment.");
    } catch {
      setError("You're offline. Connect to the internet to upgrade.");
    }
    setBusy(null);
  }

  async function manage() {
    setError(null);
    setBusy("portal");
    try {
      const res = await fetch("/api/billing/portal", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
      const body = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (res.ok && body.url) {
        window.location.assign(body.url);
        return;
      }
      setError(body.message ?? "Billing couldn't open. Try again in a moment.");
    } catch {
      setError("You're offline. Connect to the internet to manage billing.");
    }
    setBusy(null);
  }

  async function refresh() {
    setBusy("refresh");
    await refreshBillingStatus({ fromStripe: e.signedIn });
    setBusy(null);
  }

  if (!e.known) return <PlanSkeleton />;

  if (!e.billingEnabled) {
    return (
      <div className="flex flex-col gap-8" data-testid="plan-unconfigured">
        <section className="rounded-card border border-border bg-surface p-5">
          <p className="label-caps text-text-2">Your plan</p>
          <h2 className="mt-1.5 font-display display-tight text-44 text-text">All features</h2>
          <p className="mt-1 text-15 text-text">Every Pro feature is included, free.</p>
        </section>
        <Included paid compare={false} />
      </div>
    );
  }

  const offline = e.offline;
  return (
    <div className="flex flex-col gap-8">
      {returnState ? <CheckoutReturn state={returnState} onRefresh={refresh} busy={busy === "refresh"} /> : null}
      {returned === "cancelled" && !paid ? (
        <p role="status" className="rounded-control bg-surface-2 px-4 py-3 text-15 text-text-2">
          Checkout closed. Nothing was charged.
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="flex items-center gap-2.5 rounded-control bg-surface-2 px-4 py-3 text-13 text-text-2">
          <CloudOff aria-hidden className="size-4 shrink-0" />
          You&rsquo;re offline. This is your plan as of {e.fetchedAt ? shortDate.format(e.fetchedAt) : "your last visit"}.
        </p>
      ) : null}

      <CurrentPlan e={e} now={now} onManage={manage} busy={busy === "portal"} disabled={offline} />

      {error ? (
        <p role="alert" className="flex gap-2.5 rounded-control bg-danger-tint px-4 py-3 text-15 text-danger-ink">
          <AlertCircle aria-hidden className="mt-0.5 size-[18px] shrink-0" />
          {error}
        </p>
      ) : null}

      {!paid ? (
        <section aria-labelledby="choose" className="rounded-card border border-border bg-surface p-5" data-testid="plan-purchase">
          <h2 id="choose" className="label-caps text-text-2">
            {e.plan === "trial" ? "Keep Pro after your trial" : "Go Pro"}
          </h2>
          <SegmentedControl<BillingInterval>
            label="Billing period"
            value={interval}
            onValueChange={setInterval}
            className="mt-4"
            options={BILLING_INTERVALS.map((i) => ({ value: i, label: PRO_PRICING[i].label }))}
          />
          <p className="mt-6 flex items-baseline gap-2" aria-live="polite">
            <span className="font-display display-tight text-72 text-text">{PRO_PRICING[interval].price}</span>
            <span className="text-15 text-text-2">{PRO_PRICING[interval].unit}</span>
          </p>
          <p className="mt-1 text-13 text-text-2">{PRO_PRICING[interval].note}</p>
          <Button
            variant="ember"
            size="lg"
            block
            className="mt-6"
            loading={busy === "checkout"}
            disabled={offline || busy != null}
            onClick={buy}
          >
            {e.signedIn ? PRO_PRICING[interval].cta : "Create an account to continue"}
          </Button>
          {e.signedIn ? (
            <p className="mt-3 text-center text-13 text-text-3">
              {e.mode === "fake" ? "Test mode: no real payment is taken. " : "Secure payment by Stripe. "}
              {interval === "lifetime" ? "One payment." : "Cancel any time."}
            </p>
          ) : (
            <p className="mt-3 text-center text-13 text-text-2">
              Already have an account?{" "}
              <a
                href={`/login?next=${encodeURIComponent(`/app/you/plan?interval=${interval}`)}`}
                className="font-semibold text-text underline-offset-4 hover:underline"
              >
                Sign in
              </a>
            </p>
          )}
        </section>
      ) : null}

      <Included paid={paid} />

      {e.signedIn ? (
        <div className="flex justify-center pb-2">
          <Button variant="ghost" size="sm" leadingIcon={<RefreshCw />} loading={busy === "refresh"} disabled={offline} onClick={refresh}>
            Restore purchases
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function CurrentPlan({
  e,
  now,
  onManage,
  busy,
  disabled,
}: {
  e: ClientEntitlement;
  now: number;
  onManage: () => void;
  busy: boolean;
  disabled: boolean;
}) {
  let title: string;
  let line: string;
  let note: string | null = null;
  if (e.source === "lifetime") {
    title = "Pro";
    line = "Lifetime · paid once, nothing renews";
  } else if (e.source === "subscription") {
    title = "Pro";
    const period = e.interval === "year" ? "Yearly" : "Monthly";
    const end = e.currentPeriodEnd ? longDate.format(e.currentPeriodEnd) : null;
    line = e.paymentProblem
      ? `${period} · renewal payment pending`
      : e.cancelAtPeriodEnd
      ? `${period} · cancels on ${end ?? "the period end"}`
      : `${period} · renews ${end ?? "automatically"}`;
    if (e.cancelAtPeriodEnd) note = `You keep Pro until ${end ?? "then"}, then move to Free. Your data stays.`;
  } else if (e.plan === "trial") {
    title = "Pro trial";
    const d = e.trialDaysLeft ?? 0;
    line = `${d <= 1 ? "Last day" : `${d} days left`} · ends ${e.trialEndsAt ? shortDate.format(e.trialEndsAt) : "soon"}`;
    note = "No card needed. Then you move to Free and keep everything you've logged.";
  } else {
    title = "Free";
    line =
      e.trialEndsAt && e.trialEndsAt <= now
        ? `Your Pro trial ended ${shortDate.format(e.trialEndsAt)}`
        : "Logging, your Strength Score and your history, free for good";
    if (e.status === "canceled") line = "Your Pro subscription has ended";
  }

  return (
    <section aria-labelledby="current-plan" className="rounded-card border border-border bg-surface p-5" data-testid="current-plan">
      <p className="label-caps text-text-2">Your plan</p>
      <h2 id="current-plan" className="mt-1.5 font-display display-tight text-44 text-text">
        {title}
      </h2>
      <p className="mt-1 text-15 text-text" data-testid="plan-line">
        {line}
      </p>
      {note ? <p className="mt-2 text-13 text-text-2">{note}</p> : null}
      {e.paymentProblem && e.source === "subscription" ? (
        <div className="mt-4 rounded-control bg-warning-tint px-4 py-3" role="status">
          <p className="text-15 font-semibold text-warning-ink">Your last payment didn&rsquo;t go through</p>
          <p className="mt-0.5 text-13 text-warning-ink">Pro stays on while Stripe retries. Update your card to keep it.</p>
          <Button variant="primary" size="md" leadingIcon={<CreditCard />} className="mt-3" loading={busy} disabled={disabled} onClick={onManage}>
            Update payment method
          </Button>
        </div>
      ) : null}
      {e.hasBillingAccount && !(e.paymentProblem && e.source === "subscription") ? (
        <Button
          variant="secondary"
          size="md"
          trailingIcon={<ExternalLink />}
          className="mt-5"
          loading={busy}
          disabled={disabled}
          onClick={onManage}
        >
          Manage billing
        </Button>
      ) : null}
    </section>
  );
}

function CheckoutReturn({ state, onRefresh, busy }: { state: "waiting" | "done" | "slow"; onRefresh: () => void; busy: boolean }) {
  return (
    <section
      role="status"
      aria-live="polite"
      data-testid="checkout-return"
      className={cn("rounded-card px-5 py-4 animate-rise", state === "done" ? "bg-success-tint" : "bg-surface-2")}
    >
      {state === "done" ? (
        <>
          <p className="flex items-center gap-2 text-17 font-semibold text-success-ink">
            <Check aria-hidden className="size-5" /> Pro is on. Thank you.
          </p>
        </>
      ) : state === "waiting" ? (
        <>
          <p className="text-17 font-semibold text-text">Thank you. Unlocking Pro…</p>
        </>
      ) : (
        <>
          <p className="text-17 font-semibold text-text">Payment received. Your plan is still updating.</p>
          <p className="mt-1 text-15 text-text-2">Usually within a minute. Nothing more to pay.</p>
          <Button variant="secondary" size="sm" leadingIcon={<RefreshCw />} className="mt-3" loading={busy} onClick={onRefresh}>
            Check again
          </Button>
        </>
      )}
    </section>
  );
}

/** How many Pro items show before "See everything". */
const SHORT_LIST = 4;

/**
 * One short list of what Pro adds; "See everything" opens the full list and, when billing is on,
 * the comparison with what is always free. Local-only mode (everything included) has no free list.
 */
function Included({ paid = false, compare = true }: { paid?: boolean; compare?: boolean }) {
  const [all, setAll] = useState(false);
  const pro = all ? PRO_INCLUDES : PRO_INCLUDES.slice(0, SHORT_LIST);
  return (
    <section aria-labelledby="included" className="flex flex-col gap-6">
      <div>
        <h2 id="included" className="text-17 font-semibold text-text">
          {paid ? "Pro includes" : "What Pro adds"}
        </h2>
        <FeatureList items={pro} strong />
      </div>
      {all && compare ? (
        <div>
          <h3 className="text-15 font-semibold text-text-2">Always free</h3>
          <FeatureList items={FREE_INCLUDES} />
          <p className="mt-4 text-13 text-text-3">Your data is yours on every plan, and exports always include everything.</p>
        </div>
      ) : null}
      {all || (!compare && PRO_INCLUDES.length <= SHORT_LIST) ? null : (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
          See everything
        </Button>
      )}
    </section>
  );
}

function FeatureList({ items, strong = false }: { items: readonly string[]; strong?: boolean }) {
  return (
    <ul className="mt-3 flex flex-col gap-2.5">
      {items.map((f) => (
        <li key={f} className={cn("flex gap-3 text-15", strong ? "text-text" : "text-text-2")}>
          <Check aria-hidden className={cn("mt-[3px] size-4 shrink-0", strong ? "text-text" : "text-text-3")} />
          {f}
        </li>
      ))}
    </ul>
  );
}

function PlanSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your plan" className="flex flex-col gap-6">
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-80 w-full rounded-card" />
    </div>
  );
}
