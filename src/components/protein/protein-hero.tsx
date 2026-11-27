"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { Ring } from "@/components/charts";
import { proteinPacing } from "@/domain/nutrition/pacing";

export interface ProteinHeroProps {
  eaten: number;
  target: number;
  isToday: boolean;
  now: number;
  /** Changes on every add, to play the ring's response. */
  pulse: { key: number; grams: number } | null;
}

/** The day's ring: grams against target, what is left in plain words, and a pacing hint. */
export function ProteinHero({ eaten, target, isToday, now, pulse }: ProteinHeroProps) {
  const reduced = useReducedMotion();
  const grams = Math.round(eaten);
  const remaining = Math.max(0, Math.round(target - eaten));
  const hit = target > 0 && eaten >= target;
  const pacing = isToday ? proteinPacing(eaten, target, now) : null;

  let headline: string;
  if (!(target > 0)) headline = "Set a target to track against";
  else if (hit) headline = "Target hit";
  else headline = isToday ? `${remaining} g to go` : `${remaining} g short`;

  let hint: string;
  if (!(target > 0)) hint = "Add your bodyweight in your profile and Credo works out a target.";
  else if (!isToday)
    hint =
      grams === 0
        ? "Nothing logged on this day. Add what you remember."
        : hit
          ? grams > target
            ? `${grams - Math.round(target)} g over the ${Math.round(target)} g target.`
            : "Right on target."
          : `Ended the day at ${grams} of ${Math.round(target)} g.`;
  else if (hit)
    hint =
      grams > target ? `${grams - Math.round(target)} g over. Done for today.` : "Done for today.";
  else if (grams === 0)
    hint =
      pacing?.state === "early"
        ? pacing.message
        : "Nothing logged yet today. Tap an amount below to start.";
  else hint = pacing?.message ?? "";

  return (
    <section aria-label="Today's protein" className="flex flex-col items-center pt-2 text-center">
      <motion.div
        key={pulse?.key ?? "still"}
        initial={reduced || !pulse ? false : { scale: 1 }}
        animate={reduced || !pulse ? undefined : { scale: [1, 1.045, 1] }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="relative"
      >
        <Ring
          value={eaten}
          max={target > 0 ? target : 1}
          size={216}
          thickness={16}
          tone="nutrition"
          label={target > 0 ? `Protein ${grams} of ${Math.round(target)} g` : `Protein ${grams} g`}
        >
          <span
            className="font-mono text-72 leading-none font-medium tracking-[-0.04em] text-text tabular-nums"
            data-testid="protein-eaten"
          >
            {grams}
          </span>
          <span className="mt-2 text-15 text-text-2">
            {target > 0 ? (
              <>
                of <span className="font-mono tabular-nums">{Math.round(target)}</span> g
              </>
            ) : (
              "grams"
            )}
          </span>
        </Ring>
        <AnimatePresence>
          {pulse && !reduced ? (
            <motion.span
              key={pulse.key}
              aria-hidden
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: [0, 1, 1, 0], y: [8, -6, -14, -26], scale: 1 }}
              transition={{ duration: 1.1, times: [0, 0.15, 0.6, 1], ease: "easeOut" }}
              className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-nutrition-tint px-2.5 py-1 font-mono text-13 font-semibold text-nutrition-ink"
            >
              +{Math.round(pulse.grams)} g
            </motion.span>
          ) : null}
        </AnimatePresence>
      </motion.div>

      <p
        className="mt-5 flex items-center gap-1.5 text-22 font-semibold tracking-[-0.01em] text-text"
        data-testid="protein-remaining"
      >
        {hit ? <Check aria-hidden className="size-5 text-nutrition-ink" strokeWidth={2.5} /> : null}
        {headline}
      </p>
      {hint ? <p className="mt-1 max-w-[32ch] text-15 text-pretty text-text-2">{hint}</p> : null}
    </section>
  );
}
