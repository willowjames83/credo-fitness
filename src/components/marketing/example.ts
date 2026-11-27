import type { Pillar } from "@/domain/types";

/**
 * Illustrative numbers for the landing page. Labelled "Example" wherever they appear; the product
 * itself never shows a number the user has not earned.
 */

/** Composite weights (PLAN §4): strength 35, cardio 35, stability 15, nutrition 15. */
export const PILLAR_WEIGHTS: Record<Pillar, number> = {
  strength: 35,
  cardio: 35,
  stability: 15,
  nutrition: 15,
};

export const PILLAR_LABEL: Record<Pillar, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
};

export const PILLAR_ORDER: Pillar[] = ["strength", "cardio", "stability", "nutrition"];

export const EXAMPLE_SCORES: Record<Pillar, number> = {
  strength: 68,
  cardio: 76,
  stability: 41,
  nutrition: 85,
};

/** Score tiers (legacy SCORE_TIERS.credo). */
export const TIERS = [
  { min: 0, max: 20, label: "Starting" },
  { min: 21, max: 40, label: "Building" },
  { min: 41, max: 60, label: "Progressing" },
  { min: 61, max: 80, label: "Thriving" },
  { min: 81, max: 100, label: "Credo-proof" },
] as const;

export function tierFor(score: number): string {
  return [...TIERS].reverse().find((t) => score >= t.min)?.label ?? "Starting";
}

export function compositeOf(scores: Record<Pillar, number>): number {
  const total = PILLAR_ORDER.reduce((s, p) => s + PILLAR_WEIGHTS[p], 0);
  return Math.round(PILLAR_ORDER.reduce((s, p) => s + scores[p] * PILLAR_WEIGHTS[p], 0) / total);
}

export const EXAMPLE_COMPOSITE = compositeOf(EXAMPLE_SCORES);

export const EXAMPLE_PILLARS = Object.fromEntries(
  PILLAR_ORDER.map((p) => [p, { score: EXAMPLE_SCORES[p], weight: PILLAR_WEIGHTS[p] }]),
) as Record<Pillar, { score: number; weight: number }>;

/** Token classes for pillar markers (data colour) and pillar text (AA ink). */
export const PILLAR_DOT: Record<Pillar, string> = {
  strength: "bg-strength",
  cardio: "bg-cardio",
  stability: "bg-stability",
  nutrition: "bg-nutrition",
};
export const PILLAR_INK: Record<Pillar, string> = {
  strength: "text-strength-ink",
  cardio: "text-cardio-ink",
  stability: "text-stability-ink",
  nutrition: "text-nutrition-ink",
};
export const PILLAR_STROKE: Record<Pillar, string> = {
  strength: "var(--ember)",
  cardio: "var(--cardio)",
  stability: "var(--stability)",
  nutrition: "var(--nutrition)",
};
