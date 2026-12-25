"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { cn } from "@/lib/cn";
import { useFeatures } from "@/lib/features";

export interface CoachEntryProps {
  /** Prefill the coach's message field (`/app/coach?q=…`). */
  prompt?: string;
  /** Open the plan builder instead of the chat. */
  intent?: "plan";
  /** Defaults: "Ask your coach" / "Build a plan with the coach". */
  title?: string;
  /** One line under the title. */
  description?: string;
  /** `card` (default) is a bordered card; `row` is a compact inline link for lists. */
  variant?: "card" | "row";
  className?: string;
}

/** The coach's URL: `/app/coach`, `?intent=plan` for the plan builder, `?q=` to prefill a question. */
export function coachHref({
  prompt,
  intent,
}: Pick<CoachEntryProps, "prompt" | "intent"> = {}): string {
  const params = new URLSearchParams();
  if (intent) params.set("intent", intent);
  if (prompt) params.set("q", prompt.slice(0, 500));
  return `/app/coach${params.size ? `?${params}` : ""}`;
}

/**
 * A small way into the coach from any screen (Today, a score, an exercise…). Nothing where the
 * server has no coach, so it never leads to a dead end.
 *
 *   <CoachEntry />
 *   <CoachEntry prompt="Why did my bench stall?" description="Your bench has been flat for 4 weeks" />
 *   <CoachEntry intent="plan" />
 */
export function CoachEntry({
  prompt,
  intent,
  title,
  description,
  variant = "card",
  className,
}: CoachEntryProps) {
  const { ai } = useFeatures();
  if (!ai) return null;
  const href = coachHref({ prompt, intent });
  const heading = title ?? (intent === "plan" ? "Build a plan with the coach" : "Ask your coach");
  const line =
    description ??
    (intent === "plan"
      ? "A week around your days, gym and favourites."
      : prompt
        ? `“${prompt}”`
        : "Answers grounded in your own numbers.");

  if (variant === "row") {
    return (
      <Link
        href={href}
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-control py-2 text-15 text-text transition-colors duration-150 hover:text-text-2",
          className,
        )}
      >
        <CredoMark size={16} />
        <span className="min-w-0 flex-1 truncate">{heading}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        "group flex items-center gap-3.5 rounded-card border border-border bg-surface px-4 py-3.5 transition-colors duration-150 hover:bg-surface-2 active:bg-surface-2",
        className,
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2">
        <CredoMark size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-15 font-semibold text-text">{heading}</span>
        <span className="mt-0.5 block truncate text-13 text-text-2">{line}</span>
      </span>
      <ChevronRight
        aria-hidden
        className="size-4 shrink-0 text-text-3 transition-transform duration-150 group-hover:translate-x-0.5"
      />
    </Link>
  );
}
