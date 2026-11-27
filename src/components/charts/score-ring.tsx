"use client";

import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { Pillar } from "@/domain/types";
import { cn } from "@/lib/cn";
import { arcPath, clamp01 } from "./geometry";

/** Draw order around the ring, clockwise from the top. */
export const SCORE_RING_ORDER: Pillar[] = ["strength", "cardio", "stability", "nutrition"];

const PILLAR_LABEL: Record<Pillar, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
};

const FILL: Record<Pillar, string> = {
  strength: "var(--ember)",
  cardio: "var(--cardio)",
  stability: "var(--stability)",
  nutrition: "var(--nutrition)",
};

const TRACK: Record<Pillar, string> = {
  strength: "var(--ember-track)",
  cardio: "var(--cardio-track)",
  stability: "var(--stability-track)",
  nutrition: "var(--nutrition-track)",
};

export interface ScoreRingPillar {
  /** 0–100, or null when the pillar has no score yet (track only). */
  score: number | null;
  /** Relative weight; arc length is proportional to it (e.g. 35/35/15/15). */
  weight: number;
}

export interface ScoreRingProps {
  /** Composite score 0–100, or null ("—"). */
  score: number | null;
  /** Tier label under the numeral, e.g. "Thriving". */
  tier?: string | null;
  pillars: Record<Pillar, ScoreRingPillar>;
  /** Diameter in px, 96–280. Default 240. */
  size?: number;
  /** Show the tier label. Default: on from 140 px. */
  showLabel?: boolean;
  /** Animate fill and number on mount/change. Default true (always off with reduced motion). */
  animate?: boolean;
  /** Accessible name prefix. Default "Credo Score". */
  label?: string;
  className?: string;
}

const SPRING = { type: "spring", stiffness: 70, damping: 18, mass: 1 } as const;

/**
 * The signature: four arcs (strength, cardio, stability, nutrition), each sized by its weight and
 * filled by its score, around the composite score set as a large serif numeral.
 */
export function ScoreRing({
  score,
  tier,
  pillars,
  size: sizeProp = 240,
  showLabel,
  animate: animateProp = true,
  label = "Credo Score",
  className,
}: ScoreRingProps) {
  const size = Math.min(280, Math.max(96, sizeProp));
  const reduced = useReducedMotion();
  const shouldAnimate = animateProp && !reduced;

  const stroke = Math.max(5, size * 0.052);
  const r = size / 2 - stroke / 2 - 1;
  const c = size / 2;
  // Visible gap between arcs, in px, plus the round caps' overhang.
  const gapPx = Math.max(3, size * 0.022);
  const gapDeg = ((gapPx + stroke) / r) * (180 / Math.PI);

  const totalWeight = SCORE_RING_ORDER.reduce((sum, p) => sum + Math.max(0, pillars[p].weight), 0) || 1;
  const available = 360 - gapDeg * SCORE_RING_ORDER.length;
  let cursor = gapDeg / 2;
  const arcs = SCORE_RING_ORDER.map((pillar) => {
    const sweep = (Math.max(0, pillars[pillar].weight) / totalWeight) * available;
    const start = cursor;
    cursor += sweep + gapDeg;
    const s = pillars[pillar].score;
    return { pillar, start, end: start + sweep, fraction: s === null ? null : clamp01(s / 100) };
  });

  const value = useMotionValue(shouldAnimate ? 0 : (score ?? 0));
  const shown = useTransform(value, (v) => String(Math.round(v)));
  useEffect(() => {
    if (score === null) return;
    if (!shouldAnimate) {
      value.set(score);
      return;
    }
    const controls = animate(value, score, { ...SPRING, stiffness: 55, damping: 20 });
    return () => controls.stop();
  }, [score, shouldAnimate, value]);

  const withLabel = showLabel ?? size >= 140;
  const numeralSize = size * (withLabel ? 0.37 : 0.4);

  const description = SCORE_RING_ORDER.map((p) => {
    const s = pillars[p].score;
    return `${PILLAR_LABEL[p]} ${s === null ? "not scored yet" : Math.round(s)}`;
  }).join(", ");
  const ariaLabel =
    score === null
      ? `${label}: not scored yet. ${description}.`
      : `${label}: ${Math.round(score)}${tier ? `, ${tier}` : ""}. ${description}.`;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="absolute inset-0 overflow-visible">
        {arcs.map((arc) => (
          <path
            key={`track-${arc.pillar}`}
            d={arcPath(c, c, r, arc.start, arc.end)}
            fill="none"
            stroke={TRACK[arc.pillar]}
            strokeWidth={stroke}
            strokeLinecap="round"
          />
        ))}
        {arcs.map((arc, i) =>
          arc.fraction === null || arc.fraction === 0 ? null : (
            <motion.path
              key={`fill-${arc.pillar}`}
              d={arcPath(c, c, r, arc.start, arc.end)}
              fill="none"
              stroke={FILL[arc.pillar]}
              strokeWidth={stroke}
              strokeLinecap="round"
              initial={shouldAnimate ? { pathLength: 0 } : false}
              animate={{ pathLength: arc.fraction }}
              transition={shouldAnimate ? { ...SPRING, delay: 0.08 + i * 0.06 } : { duration: 0 }}
            />
          ),
        )}
      </svg>

      <div aria-hidden className="relative flex flex-col items-center">
        <span
          className={cn(
            "font-display display-tight leading-[0.82]",
            score === null ? "text-text-3" : "text-text",
          )}
          style={{ fontSize: numeralSize, marginTop: withLabel ? size * 0.03 : size * 0.02 }}
        >
          {score === null ? "—" : <motion.span>{shown}</motion.span>}
        </span>
        {withLabel ? (
          <span
            className="mt-[0.35em] label-caps text-text-2"
            style={{ fontSize: Math.max(11, size * 0.046), letterSpacing: "0.12em" }}
          >
            {score === null ? "Not scored yet" : (tier ?? "")}
          </span>
        ) : null}
      </div>
    </div>
  );
}
