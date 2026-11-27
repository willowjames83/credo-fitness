import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { clamp } from "@/lib/number";
import { toneFill, type Tone } from "./tone";

export interface ProgressBarProps {
  value: number;
  /** Default 100. */
  max?: number;
  tone?: Tone;
  /** Accessible label; shown above the bar unless `hideLabel`. */
  label: string;
  /** Text at the right of the label row, e.g. "86 / 140 g". */
  valueLabel?: ReactNode;
  hideLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/** Linear progress toward a target. Overflow beyond `max` is capped visually. */
export function ProgressBar({
  value,
  max = 100,
  tone = "neutral",
  label,
  valueLabel,
  hideLabel,
  size = "md",
  className,
}: ProgressBarProps) {
  const pct = max > 0 ? clamp(value / max, 0, 1) * 100 : 0;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {hideLabel ? null : (
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-13 font-medium text-text-2">{label}</span>
          {valueLabel ? <span className="font-mono text-13 text-text">{valueLabel}</span> : null}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.round(value * 100) / 100}
        className={cn("overflow-hidden rounded-full bg-surface-2", size === "sm" ? "h-1" : "h-1.5")}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500 ease-out", toneFill[tone])}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
