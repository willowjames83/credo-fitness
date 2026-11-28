/**
 * Tier labels (the previous web app's `SCORE_TIERS`), composite weights (PLAN §4)
 * and the shared target-to-score curve (CardioScoreCalculator.swift `scoreFromTarget`).
 */
import type { Pillar, ScoreDomain } from "../types";

export const SCORE_TIERS: Readonly<Record<ScoreDomain, ReadonlyArray<{ min: number; label: string }>>> = {
  credo: [
    { min: 81, label: "Credo-proof" },
    { min: 61, label: "Thriving" },
    { min: 41, label: "Progressing" },
    { min: 21, label: "Building" },
    { min: 0, label: "Starting" },
  ],
  strength: [
    { min: 81, label: "Exceptional" },
    { min: 61, label: "Strong" },
    { min: 41, label: "Solid" },
    { min: 21, label: "Building" },
    { min: 0, label: "Foundation" },
  ],
  stability: [
    { min: 81, label: "Resilient" },
    { min: 61, label: "Capable" },
    { min: 41, label: "Developing" },
    { min: 21, label: "Inconsistent" },
    { min: 0, label: "Neglected" },
  ],
  cardio: [
    { min: 81, label: "Elite" },
    { min: 61, label: "Fit" },
    { min: 41, label: "On track" },
    { min: 21, label: "Below target" },
    { min: 0, label: "At risk" },
  ],
  nutrition: [
    { min: 91, label: "Locked in" },
    { min: 71, label: "Consistent" },
    { min: 51, label: "Getting there" },
    { min: 31, label: "Inconsistent" },
    { min: 0, label: "Underfeeding" },
  ],
  sleep: [
    { min: 81, label: "Well rested" },
    { min: 61, label: "Rested" },
    { min: 41, label: "Getting there" },
    { min: 21, label: "Short" },
    { min: 0, label: "Running on empty" },
  ],
  mind: [
    { min: 81, label: "Grounded" },
    { min: 61, label: "Steady" },
    { min: 41, label: "Building" },
    { min: 21, label: "Occasional" },
    { min: 0, label: "Just starting" },
  ],
  steps: [
    { min: 81, label: "On the move" },
    { min: 61, label: "Active" },
    { min: 41, label: "Getting there" },
    { min: 21, label: "Light" },
    { min: 0, label: "Sedentary" },
  ],
  alcohol: [
    { min: 81, label: "Clear" },
    { min: 61, label: "Within limit" },
    { min: 41, label: "Near the limit" },
    { min: 21, label: "Over the limit" },
    { min: 0, label: "Well over" },
  ],
};

/** Label shown instead of a tier when there is not enough data to score. */
export const UNSCORED_LABEL = "Not scored yet";

export function tierLabel(score: number | null, domain: ScoreDomain): string {
  if (score == null || !Number.isFinite(score)) return UNSCORED_LABEL;
  const tiers = SCORE_TIERS[domain];
  for (const t of tiers) if (score >= t.min) return t.label;
  return tiers[tiers.length - 1]!.label;
}

/** Composite weights: strength 35%, cardio 35%, stability 15%, nutrition 15%. */
export const PILLAR_WEIGHTS: Readonly<Record<Pillar, number>> = {
  strength: 0.35,
  cardio: 0.35,
  stability: 0.15,
  nutrition: 0.15,
};

export const PILLARS: readonly Pillar[] = ["strength", "cardio", "stability", "nutrition"];

/** 0–90 linearly up to the target, then up to +10 for exceeding it (capped at 100). */
export function scoreFromTarget(current: number, target: number): number {
  if (!(target > 0)) return 0;
  const ratio = Math.max(0, current) / target;
  if (ratio >= 1) return Math.min(100, Math.round(90 + Math.min((ratio - 1) * 10, 10)));
  return Math.max(0, Math.round(ratio * 90));
}

export function clampScore(x: number): number {
  return Math.max(0, Math.min(100, Math.round(x)));
}

/** Weighted mean of the components that exist, re-normalised over their weights. */
export function weightedScore(components: ReadonlyArray<{ score: number; weight: number }>): number | null {
  const w = components.reduce((a, c) => a + c.weight, 0);
  if (w <= 0) return null;
  return clampScore(components.reduce((a, c) => a + c.score * c.weight, 0) / w);
}
