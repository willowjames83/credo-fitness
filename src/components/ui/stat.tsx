import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";

export interface StatDelta {
  /** Signed change; formatted with an explicit + / −. */
  value: number;
  /** Override the formatted text (e.g. "+2.5 kg"). */
  label?: string;
  /** Which direction is good. Default "up". "neutral" never colours the delta. */
  goodWhen?: "up" | "down" | "neutral";
  /** Short context, e.g. "vs last week". */
  context?: string;
}

export interface StatProps {
  label: ReactNode;
  /** The number (or preformatted string). `null` renders "—". */
  value: number | string | null;
  unit?: ReactNode;
  delta?: StatDelta;
  size?: "sm" | "md" | "lg";
  /** Colour the value (rarely; e.g. a pillar's own colour). */
  valueClassName?: string;
  className?: string;
}

const valueSize = { sm: "text-22", md: "text-30", lg: "text-44" } as const;

function signed(n: number): string {
  const abs = Math.abs(n);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return n > 0 ? `+${text}` : n < 0 ? `−${text}` : "0";
}

/** Label + large mono value + unit, with an optional coloured delta. */
export function Stat({ label, value, unit, delta, size = "md", valueClassName, className }: StatProps) {
  const empty = value === null || value === "";
  let deltaTone = "text-text-2";
  if (delta && delta.value !== 0 && delta.goodWhen !== "neutral") {
    const good = (delta.goodWhen ?? "up") === "up" ? delta.value > 0 : delta.value < 0;
    deltaTone = good ? "text-success-ink" : "text-danger-ink";
  }
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="label-caps text-text-2">{label}</span>
      <span className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "font-mono font-medium tracking-[-0.03em]",
            valueSize[size],
            empty ? "text-text-3" : "text-text",
            valueClassName,
          )}
        >
          {empty ? "—" : value}
        </span>
        {unit && !empty ? <span className="text-13 text-text-2">{unit}</span> : null}
      </span>
      {delta ? (
        <span className={cn("flex items-center gap-1 text-13", deltaTone)}>
          {delta.value > 0 ? (
            <ArrowUpRight aria-hidden className="size-3.5" />
          ) : delta.value < 0 ? (
            <ArrowDownRight aria-hidden className="size-3.5" />
          ) : null}
          <span className="font-mono">{delta.label ?? signed(delta.value)}</span>
          {delta.context ? <span className="text-text-3">{delta.context}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
