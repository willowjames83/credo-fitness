"use client";

import { useState } from "react";
import { CreditCard, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { IconButton } from "@/components/ui/icon-button";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { trialNoticeDue } from "@/lib/entitlements";
import { useEntitlement } from "./use-entitlement";

const DISMISS_KEY = "credo-plan-notice-dismissed";

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

/**
 * The one calm plan notice on Today. It appears only:
 * - in the last few days of the trial ("ends in 2 days"),
 * - on the day the trial ends ("you're on Free now"),
 * - when a renewal payment failed (with a fix action).
 * Each notice can be dismissed and stays dismissed. Never a modal, never on every screen.
 */
export function TrialBanner({ className }: { className?: string }) {
  const e = useEntitlement();
  const now = useNow();
  const [dismissed, setDismissed] = useState<string | null>(() => (typeof window === "undefined" ? null : readDismissed()));
  if (!e.known || !e.billingEnabled || !now) return null;

  const due = trialNoticeDue(e, now);
  let key: string | null = null;
  let title = "";
  let body = "";
  let action = { label: "See plans", href: "/app/you/plan" };
  let icon = <Sparkles aria-hidden className="size-[18px]" />;

  if (e.paymentProblem && e.source === "subscription") {
    key = `payment:${e.currentPeriodEnd ?? ""}`;
    title = "Your last payment didn't go through";
    body = "Pro stays on while Stripe retries. Update your card to keep it.";
    action = { label: "Fix payment", href: "/app/you/plan" };
    icon = <CreditCard aria-hidden className="size-[18px]" />;
  } else if (due === "ending") {
    key = `ending:${e.trialEndsAt}`;
    const d = e.trialDaysLeft ?? 0;
    title = d <= 1 ? "Your Pro trial ends today" : `Your Pro trial ends in ${d} days`;
    body = "After that you're on Free. Everything you've logged stays, and logging stays free.";
  } else if (due === "ended") {
    key = `ended:${e.trialEndsAt}`;
    title = "Your Pro trial has ended";
    body = "You're on Free: workouts, cardio, protein, your Strength Score and your history carry on.";
    action = { label: "See Pro", href: "/app/you/plan" };
  }
  if (!key || dismissed === key) return null;

  return (
    <aside
      aria-label="Plan notice"
      data-testid="plan-notice"
      className={cn("flex items-start gap-3 rounded-card border border-border bg-surface-2 py-3 pr-1.5 pl-4 animate-rise", className)}
    >
      <span className="mt-0.5 text-text-2">{icon}</span>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-15 font-semibold text-text">{title}</p>
        <p className="mt-0.5 text-13 text-text-2">{body}</p>
        <Link
          href={action.href}
          className="mt-1.5 inline-flex min-h-11 items-center text-15 font-semibold text-text underline-offset-4 hover:underline"
        >
          {action.label}
        </Link>
      </div>
      <IconButton
        label="Dismiss"
        icon={<X />}
        size="sm"
        onClick={() => {
          try {
            localStorage.setItem(DISMISS_KEY, key!);
          } catch {
            // Not persisted: hidden for this visit only.
          }
          setDismissed(key);
        }}
      />
    </aside>
  );
}
