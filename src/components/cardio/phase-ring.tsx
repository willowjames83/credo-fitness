import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The big countdown ring of the guided players. Unlike `Ring` it takes any CSS colour token
 * (heart-rate zones, pillar accents), and it does not animate between values so a 4 Hz ticker
 * reads as a smooth sweep instead of a spring.
 */
export function PhaseRing({
  fraction,
  color,
  size,
  thickness = 10,
  dimmed,
  children,
  className,
  label,
}: {
  /** 0–1, how much of the ring is filled. */
  fraction: number;
  /** A CSS colour, e.g. `var(--zone-4)`. */
  color: string;
  size: number | string;
  thickness?: number;
  dimmed?: boolean;
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  const r = 50 - thickness / 4;
  const c = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  const style = { width: size, height: size, "--ring": color } as CSSProperties;
  return (
    <div
      className={cn("relative flex aspect-square shrink-0 items-center justify-center", className)}
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 size-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth={thickness / 2}
          style={{ stroke: "color-mix(in srgb, var(--ring) 16%, var(--surface-2))" }}
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth={thickness / 2}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className={cn(
            "transition-[stroke-dashoffset,opacity] duration-300 ease-linear motion-reduce:transition-none",
            dimmed && "opacity-40",
          )}
          style={{ stroke: "var(--ring)", opacity: f === 0 ? 0 : undefined }}
        />
      </svg>
      <div className="relative flex flex-col items-center">{children}</div>
    </div>
  );
}
