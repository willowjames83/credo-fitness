import { isScoreCategory, type Pillar, type ScoreCategory } from "@/domain";
import type { Tone } from "@/components/ui/tone";

/** Display order everywhere outside the ring (the ring has its own clockwise order). */
export const PILLAR_ORDER: readonly Pillar[] = ["strength", "cardio", "stability", "nutrition"];

/** Name, colours and one-line description of every category the score can count. */
export const PILLAR_META: Record<
  ScoreCategory,
  { name: string; tone: Tone; dot: string; ink: string; blurb: string }
> = {
  strength: {
    name: "Strength",
    tone: "strength",
    dot: "bg-strength",
    ink: "text-strength-ink",
    blurb: "Your best lifts, holds and carries against people your age, and how consistently you hit your sessions goal.",
  },
  cardio: {
    name: "Cardio",
    tone: "cardio",
    dot: "bg-cardio",
    ink: "text-cardio-ink",
    blurb: "Zone 2 minutes, frequency, consistency and VO₂ max.",
  },
  stability: {
    name: "Stability",
    tone: "stability",
    dot: "bg-stability",
    ink: "text-stability-ink",
    blurb: "Warm-ups, core work, single-leg work and mobility practice.",
  },
  nutrition: {
    name: "Nutrition",
    tone: "nutrition",
    dot: "bg-nutrition",
    ink: "text-nutrition-ink",
    blurb: "Protein against your daily target, and how often you log it.",
  },
  sleep: {
    name: "Sleep",
    tone: "sleep",
    dot: "bg-sleep",
    ink: "text-sleep-ink",
    blurb: "Hours slept against your goal, and how often you log it.",
  },
  mind: {
    name: "Mind",
    tone: "mind",
    dot: "bg-mind",
    ink: "text-mind-ink",
    blurb: "Days you meditated or journaled, against your goal.",
  },
  steps: {
    name: "Steps",
    tone: "steps",
    dot: "bg-steps",
    ink: "text-steps-ink",
    blurb: "Your average daily steps against your goal, and how often you log them.",
  },
  alcohol: {
    name: "Alcohol",
    tone: "alcohol",
    dot: "bg-alcohol",
    ink: "text-alcohol-ink",
    blurb: "Drinks against your weekly limit. Fewer is better; a dry day counts when you log 0.",
  },
};

export function isPillar(x: string): x is Pillar {
  return (PILLAR_ORDER as readonly string[]).includes(x);
}

/** Any category with a page under /app/progress/. */
export const isCategory = isScoreCategory;
