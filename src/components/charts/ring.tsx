"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { toneTrackVar, toneVar, type Tone } from "@/components/ui/tone";
import { clamp01 } from "./geometry";

export interface RingProps {
  value: number;
  /** Default 1 (so `value` is a fraction). Values above max show a full ring. */
  max?: number;
  /** Diameter in px. Default 72. */
  size?: number;
  /** Stroke width in px. Default size × 0.09. */
  thickness?: number;
  tone?: Tone;
  /** Accessible description, e.g. "Protein 96 of 140 g". */
  label: string;
  /** Centre content (keep it short: a number and unit). */
  children?: ReactNode;
  className?: string;
}

/** Single-value progress ring, e.g. today's protein against target. */
export function Ring({
  value,
  max = 1,
  size = 72,
  thickness,
  tone = "nutrition",
  label,
  children,
  className,
}: RingProps) {
  const reduced = useReducedMotion();
  const stroke = thickness ?? Math.max(4, size * 0.09);
  const r = size / 2 - stroke / 2;
  const fraction = clamp01(max > 0 ? value / max : 0);
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={toneTrackVar[tone]}
          strokeWidth={stroke}
        />
        {fraction > 0 ? (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={toneVar[tone]}
            strokeWidth={stroke}
            strokeLinecap="round"
            // Same first render on server and client; reduced motion only drops the transition.
            initial={{ pathLength: 0 }}
            animate={{ pathLength: fraction }}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 70, damping: 18 }}
          />
        ) : null}
      </svg>
      {children ? (
        <div aria-hidden className="relative flex flex-col items-center leading-none">
          {children}
        </div>
      ) : null}
    </div>
  );
}
