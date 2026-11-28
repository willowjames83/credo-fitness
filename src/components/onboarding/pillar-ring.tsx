"use client";

import { motion, useReducedMotion } from "motion/react";
import { PILLAR_WEIGHTS, type Pillar } from "@/domain";
import { arcPath, layoutArcs } from "@/components/charts/geometry";
import { SCORE_RING_ORDER } from "@/components/charts/score-ring";
import { cn } from "@/lib/cn";

const NAME: Record<Pillar, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
};
const STROKE: Record<Pillar, string> = {
  strength: "var(--ember)",
  cardio: "var(--cardio)",
  stability: "var(--stability)",
  nutrition: "var(--nutrition)",
};
const INK: Record<Pillar, string> = {
  strength: "text-ember-ink",
  cardio: "text-cardio-ink",
  stability: "text-stability-ink",
  nutrition: "text-nutrition-ink",
};

const DRAW = { duration: 0.55, ease: [0.2, 0, 0, 1] } as const;
const STAGGER = 0.14;

/**
 * The idea of Credo in one picture, for the welcome screen: the score ring's four arcs (sized by
 * each pillar's weight) draw in one after another, each pillar's name appearing with its arc, and
 * the centre reads "One score". Illustrative only: it never shows a number.
 */
export function PillarRing({ size = 184, className }: { size?: number; className?: string }) {
  const reduced = useReducedMotion();
  const stroke = Math.max(5, size * 0.052);
  const r = size / 2 - stroke / 2 - 1;
  const c = size / 2;
  const gapDeg = ((Math.max(3, size * 0.022) + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    SCORE_RING_ORDER.map((p) => PILLAR_WEIGHTS[p]),
    gapDeg,
  );
  const animated = !reduced;

  return (
    <figure className={cn("flex flex-col items-center gap-5", className)}>
      {/* Drawn at `size`, shown smaller on short screens (a phone in landscape, a 568 px SE). */}
      <div
        className="relative flex aspect-square items-center justify-center"
        style={{ width: `min(${size}px, 30dvh)` }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} aria-hidden className="absolute inset-0 size-full overflow-visible">
          {SCORE_RING_ORDER.map((p, i) => (
            <motion.path
              key={p}
              d={arcPath(c, c, r, spans[i]![0], spans[i]![1])}
              fill="none"
              stroke={STROKE[p]}
              strokeWidth={stroke}
              strokeLinecap="round"
              initial={animated ? { pathLength: 0, opacity: 0 } : false}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={animated ? { ...DRAW, delay: 0.1 + i * STAGGER, opacity: { duration: 0.01, delay: 0.1 + i * STAGGER } } : { duration: 0 }}
            />
          ))}
        </svg>
        <motion.span
          aria-hidden
          className="font-display display-tight text-center text-22 text-text min-[360px]:text-30"
          initial={animated ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          transition={animated ? { duration: 0.3, delay: 0.1 + 4 * STAGGER + 0.15 } : { duration: 0 }}
        >
          One
          <br />
          score
        </motion.span>
      </div>
      <figcaption className="grid grid-cols-2 justify-items-center gap-x-4 gap-y-1 label-caps min-[360px]:flex min-[360px]:gap-x-3">
        <span className="sr-only">Four pillars make one Credo Score: </span>
        {SCORE_RING_ORDER.map((p, i) => (
          <motion.span
            key={p}
            className={INK[p]}
            initial={animated ? { opacity: 0, y: 4 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={animated ? { duration: 0.3, delay: 0.2 + i * STAGGER } : { duration: 0 }}
          >
            {NAME[p]}
          </motion.span>
        ))}
      </figcaption>
    </figure>
  );
}
