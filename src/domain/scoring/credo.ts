/**
 * The Credo Score: a weighted mean of the categories that count for this person and have a
 * score. By default that is strength 35%, cardio 35%, stability 15%, nutrition 15%; preferences
 * can switch categories on and off and set each one's importance (`personal.ts`). Null until at
 * least one counted category scores.
 */
import type { CategoryScore, CredoScores, PersonalScores, Pillar, PillarScore, ScoreCategory, Timestamp, UserData } from "../types";
import { cardioScore } from "./cardio";
import { alcoholScore, mindScore, sleepScore, stepsScore } from "./daily";
import { nutritionScore } from "./nutrition";
import { IMPORTANCE_WEIGHT, SCORE_CATEGORIES, categoryShares, enabledCategories, scoringOf } from "./personal";
import { stabilityScore } from "./stability";
import { strengthScore } from "./strength";
import { PILLAR_WEIGHTS, PILLARS, clampScore, tierLabel } from "./tiers";

/** The four pillars at their default weights (the score of someone who changed nothing). */
export function compositeScore(pillars: Record<Pillar, PillarScore>): number | null {
  let w = 0;
  let sum = 0;
  for (const p of PILLARS) {
    const s = pillars[p].score;
    if (s == null) continue;
    w += PILLAR_WEIGHTS[p];
    sum += s * PILLAR_WEIGHTS[p];
  }
  return w > 0 ? clampScore(sum / w) : null;
}

/** Weighted mean over the categories with a weight and a score, re-normalised; null if none. */
export function personalComposite(categories: Record<ScoreCategory, CategoryScore>, weights: Record<ScoreCategory, number>): number | null {
  let w = 0;
  let sum = 0;
  for (const c of SCORE_CATEGORIES) {
    const s = categories[c].score;
    if (s == null || !(weights[c] > 0)) continue;
    w += weights[c];
    sum += s * weights[c];
  }
  return w > 0 ? clampScore(sum / w) : null;
}

export function computeScores(data: UserData, asOf: Timestamp): PersonalScores {
  const pillars: Record<Pillar, PillarScore> = {
    strength: strengthScore(data, asOf),
    cardio: cardioScore(data, asOf),
    stability: stabilityScore(data, asOf),
    nutrition: nutritionScore(data, asOf),
  };
  const categories: Record<ScoreCategory, CategoryScore> = {
    ...pillars,
    sleep: sleepScore(data, asOf),
    mind: mindScore(data, asOf),
    steps: stepsScore(data, asOf),
    alcohol: alcoholScore(data, asOf),
  };
  const importance = scoringOf(data.preferences);
  const weights = {} as Record<ScoreCategory, number>;
  for (const c of SCORE_CATEGORIES) weights[c] = IMPORTANCE_WEIGHT[importance[c]];
  const credo = personalComposite(categories, weights);
  return { asOf, credo, label: tierLabel(credo, "credo"), pillars, categories, enabled: enabledCategories(importance), shares: categoryShares(importance) };
}

/**
 * The lowest-scoring pillar that has a score (Today flags it), or null. A pillar the person has
 * switched off is never flagged.
 */
export function weakestPillar(scores: CredoScores | PersonalScores): Pillar | null {
  const counts = (p: Pillar) => !("enabled" in scores) || scores.enabled.includes(p);
  let worst: Pillar | null = null;
  for (const p of PILLARS) {
    const s = scores.pillars[p].score;
    if (s == null || !counts(p)) continue;
    if (worst == null || s < (scores.pillars[worst].score ?? Infinity)) worst = p;
  }
  return worst;
}
