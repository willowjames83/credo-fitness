"use client";

import { Feather, Sunrise } from "lucide-react";
import type { DeloadStatus, LayoffState } from "@/domain";
import { cn } from "@/lib/cn";
import { DELOAD_EXPLAINER, blockLine, layoffMessage } from "@/lib/programming";

/**
 * Where the lifter is in the block, said calmly: "Week 4 of 6 · Deload in 3 weeks", the engine's
 * reason when it moved or skipped a deload, a positive explanation in a deload week, and a
 * welcome back after a layoff. Used on the Train hub, Today and in the session.
 */
export function BlockNote({
  status,
  layoff,
  isDeload,
  variant = "full",
  className,
}: {
  status: Pick<DeloadStatus, "isDeload" | "reason" | "skipped" | "weekInBlock" | "weeksUntilDeload" | "blockWeeks" | "detail"> | null;
  layoff?: Pick<LayoffState, "tier" | "gapDays" | "loadCut" | "firstWeek" | "restartBlock"> | null;
  /** Override (a built workout knows whether it was built as a deload). */
  isDeload?: boolean;
  /** `line`: just the position line. */
  variant?: "full" | "line";
  className?: string;
}) {
  const line = status ? blockLine(isDeload != null ? { ...status, isDeload } : status) : null;
  const welcome = layoff ? layoffMessage(layoff) : null;
  if (!line && !welcome) return null;
  if (variant === "line") {
    return line ? (
      <p className={cn("text-13 text-text-2", className)} data-testid="block-position">
        <span className="font-medium text-text">{line.title}</span>
        <span aria-hidden className="text-text-3"> · </span>
        {line.line}
      </p>
    ) : null;
  }
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {line && !line.isDeload ? (
        <div data-testid="block-position">
          <p className="text-15 text-text-2">
            <span className="font-semibold text-text">{line.title}</span>
            <span aria-hidden className="text-text-3"> · </span>
            {line.line}
          </p>
          {line.notable ? <p className="mt-0.5 text-13 text-text-2">{line.detail}</p> : null}
        </div>
      ) : null}
      {line?.isDeload ? (
        <div className="flex gap-3 rounded-card border border-border bg-surface-2 px-4 py-3" data-testid="block-position" role="note">
          <Feather aria-hidden className="mt-0.5 size-[18px] shrink-0 text-text-2" />
          <div className="min-w-0">
            <p className="text-15 font-semibold text-text">Deload week</p>
            <p className="mt-0.5 text-13 text-text-2">{DELOAD_EXPLAINER}</p>
            {line.notable ? <p className="mt-1 text-13 text-text-2">{line.detail}</p> : null}
          </div>
        </div>
      ) : null}
      {welcome ? (
        <div className="flex gap-3 rounded-card border border-border bg-surface-2 px-4 py-3" role="note" data-testid="layoff-note">
          <Sunrise aria-hidden className="mt-0.5 size-[18px] shrink-0 text-text-2" />
          <p className="min-w-0 text-13 text-text-2">{welcome}</p>
        </div>
      ) : null}
    </div>
  );
}
