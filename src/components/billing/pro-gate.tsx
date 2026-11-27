"use client";

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FEATURE_COPY, can, type BillingInterval, type Feature } from "@/lib/entitlements";
import { useCan, useEntitlement } from "./use-entitlement";

/**
 * Gating UI. Locked surfaces show what Pro adds (the real screen, softened, or a summary) with
 * one line of value and one action, never an empty wall, and never hide logged data: gate the
 * derived view (a score, a percentile, a generated plan), not the records.
 *
 *   <ProGate feature="pillar_scores">…the breakdown…</ProGate>
 *   <ProGate feature="credo_ten" preview={<Summary />} title="…" description="…" />
 *   <UpgradePrompt feature="unlimited_programs" />
 *   <ProBadge />
 *
 * Everything renders children (or nothing) when the feature is allowed, which includes billing
 * not being configured on the server.
 */

export function planHref(options: { interval?: BillingInterval; feature?: Feature } = {}): string {
  const params = new URLSearchParams();
  if (options.interval) params.set("interval", options.interval);
  if (options.feature) params.set("from", options.feature);
  const q = params.toString();
  return `/app/you/plan${q ? `?${q}` : ""}`;
}

/** A small "Pro" marker for a locked option. Renders nothing when the user has the feature. */
export function ProBadge({
  className,
  feature = "credo_score",
}: {
  className?: string;
  feature?: Feature;
}) {
  const e = useEntitlement();
  if (!e.known || can(feature, e)) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-border-strong/40 px-2 text-11 font-semibold tracking-[0.08em] text-text-2 uppercase",
        className,
      )}
    >
      <Lock aria-hidden className="!size-2.5" />
      Pro
    </span>
  );
}

export interface UpgradePromptProps {
  feature: Feature;
  /** Defaults to the feature's name. */
  title?: ReactNode;
  /** One line of value. Defaults to the feature's line. */
  description?: ReactNode;
  /** Defaults to "Upgrade to Pro". */
  actionLabel?: string;
  /** `card` (default) is a bordered inline card; `overlay` floats over a preview; `inline` is a slim row. */
  variant?: "card" | "overlay" | "inline";
  /**
   * Show the prompt even if this device thinks the feature is open: the server refused it
   * (`402 payment_required`), so the cached plan is stale. Pair it with `refreshBillingStatus()`.
   */
  locked?: boolean;
  className?: string;
}

/** Inline upgrade card: badge, title, one line of value, one action. Nothing when allowed. */
export function UpgradePrompt(props: UpgradePromptProps) {
  const allowed = useCan(props.feature);
  if (allowed && !props.locked) return null;
  return <UpgradeCard {...props} />;
}

function UpgradeCard({
  feature,
  title,
  description,
  actionLabel,
  variant = "card",
  className,
}: Omit<UpgradePromptProps, "locked">) {
  const copy = FEATURE_COPY[feature];
  const href = planHref({ feature });
  if (variant === "inline") {
    return (
      <div
        data-upgrade={feature}
        className={cn(
          "flex items-center gap-3 rounded-control bg-surface-2 px-3.5 py-3",
          className,
        )}
      >
        <Lock aria-hidden className="size-4 shrink-0 text-text-3" />
        <p className="min-w-0 flex-1 text-13 text-text-2">{description ?? copy.value}</p>
        <Button href={href} variant="secondary" size="sm">
          {actionLabel ?? "See Pro"}
        </Button>
      </div>
    );
  }
  return (
    <div
      data-upgrade={feature}
      className={cn(
        "flex flex-col items-start gap-1.5 rounded-card border border-border bg-surface p-5",
        variant === "overlay" && "max-w-sm border-border-strong/30 shadow-float",
        className,
      )}
    >
      <span className="flex items-center gap-1.5 label-caps text-text-2">
        <Lock aria-hidden className="size-3" />
        Credo Pro
      </span>
      <p className="font-display display-tight text-22 text-balance text-text">
        {title ?? copy.name}
      </p>
      <p className="text-15 text-pretty text-text-2">{description ?? copy.value}</p>
      <Button href={href} variant="primary" size="md" className="mt-3">
        {actionLabel ?? "Upgrade to Pro"}
      </Button>
    </div>
  );
}

export interface ProGateProps extends Omit<UpgradePromptProps, "variant" | "feature"> {
  /** The Pro feature, or `null` for "not gated here" (renders children). */
  feature: Feature | null;
  /** The Pro content. Rendered as-is when allowed; softened behind the prompt when not (unless `preview`). */
  children?: ReactNode;
  /** What to show behind the prompt instead of `children` (a summary, sample shape). */
  preview?: ReactNode;
  /** Prompt placement over the preview. */
  align?: "center" | "top";
  /** Minimum height of the locked area, so a short preview still frames the prompt. */
  minHeight?: number;
}

/** Wrap a Pro feature: children when allowed, otherwise a softened preview with an upgrade prompt. */
export function ProGate({
  children,
  preview,
  align = "center",
  minHeight = 220,
  quiet = false,
  className,
  feature,
  locked = false,
  ...rest
}: ProGateProps & {
  /** Soften without a prompt of its own (a second locked block right under a gated one). */
  quiet?: boolean;
}) {
  const e = useEntitlement();
  if (feature == null || (can(feature, e) && !locked)) return <>{children}</>;
  const prompt = { ...rest, feature };
  if (quiet) {
    return (
      <div
        aria-hidden
        inert
        data-locked={prompt.feature}
        className={cn(
          "pointer-events-none select-none opacity-65 blur-[3px] saturate-75 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]",
          className,
        )}
      >
        {preview ?? children}
      </div>
    );
  }
  return (
    <div
      className={cn("relative isolate overflow-hidden rounded-card", className)}
      style={{ minHeight }}
      data-locked={prompt.feature}
    >
      <div
        aria-hidden
        inert
        className="pointer-events-none select-none opacity-75 blur-[4px] saturate-75 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
      >
        {preview ?? children}
      </div>
      <div
        className={cn(
          "absolute inset-0 z-10 flex justify-center px-4",
          align === "top" ? "items-start pt-6" : "items-center",
        )}
      >
        <UpgradeCard {...prompt} variant="overlay" />
      </div>
    </div>
  );
}

/** A locked number: a lock and "Pro" in place of a score. For data that Free does not compute. */
export function LockedValue({ className, label = "Pro" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-text-3", className)}>
      <Lock aria-hidden className="size-[0.6em]" />
      <span className="text-13 font-semibold tracking-[0.08em] uppercase">{label}</span>
    </span>
  );
}
