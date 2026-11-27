/**
 * The Credo Score: strength 35%, cardio 35%, stability 15%, nutrition 15%, re-normalised over
 * the pillars that have a score. Null until at least one pillar scores.
 */
import type { CredoScores, Pillar, PillarScore, Timestamp, UserData } from "../types";
import { cardioScore } from "./cardio";
import { nutritionScore } from "./nutrition";
import { stabilityScore } from "./stability";
import { strengthScore } from "./strength";
import { PILLAR_WEIGHTS, PILLARS, clampScore, tierLabel } from "./tiers";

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

export function computeScores(data: UserData, asOf: Timestamp): CredoScores {
  const pillars: Record<Pillar, PillarScore> = {
    strength: strengthScore(data, asOf),
    cardio: cardioScore(data, asOf),
    stability: stabilityScore(data, asOf),
    nutrition: nutritionScore(data, asOf),
  };
  const credo = compositeScore(pillars);
  return { asOf, credo, label: tierLabel(credo, "credo"), pillars };
}

/** The lowest-scoring pillar that has a score (Today flags it), or null. */
export function weakestPillar(scores: CredoScores): Pillar | null {
  let worst: Pillar | null = null;
  for (const p of PILLARS) {
    const s = scores.pillars[p].score;
    if (s == null) continue;
    if (worst == null || s < (scores.pillars[worst].score ?? Infinity)) worst = p;
  }
  return worst;
}
