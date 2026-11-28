/**
 * What counts toward the Credo Score, per person: each category is off, or low, medium or high
 * importance. With no settings the four pillars count as before (strength and cardio high,
 * stability and nutrition low: 35/35/15/15) and the extras are off, so a score only changes when
 * its owner changes what counts.
 */
import type { ExtraCategory, Importance, Pillar, Preferences, ScoreCategory } from "../types";

/** Display order: the four pillars, then the daily check-ins. */
export const SCORE_CATEGORIES: readonly ScoreCategory[] = ["strength", "cardio", "stability", "nutrition", "sleep", "mind", "steps", "alcohol"];
export const EXTRA_CATEGORIES: readonly ExtraCategory[] = ["sleep", "mind", "steps", "alcohol"];

export function isScoreCategory(x: string): x is ScoreCategory {
  return (SCORE_CATEGORIES as readonly string[]).includes(x);
}
export function isExtraCategory(x: string): x is ExtraCategory {
  return (EXTRA_CATEGORIES as readonly string[]).includes(x);
}

/** Relative weight of each importance level; shares are these, normalised over what is on. */
export const IMPORTANCE_WEIGHT: Readonly<Record<Importance, number>> = { off: 0, low: 15, medium: 25, high: 35 };

export const DEFAULT_IMPORTANCE: Readonly<Record<ScoreCategory, Importance>> = {
  strength: "high",
  cardio: "high",
  stability: "low",
  nutrition: "low",
  sleep: "off",
  mind: "off",
  steps: "off",
  alcohol: "off",
};

/** The importance a category gets when it is first switched on. */
export function importanceWhenOn(category: ScoreCategory): Exclude<Importance, "off"> {
  const d = DEFAULT_IMPORTANCE[category];
  return d === "off" ? "medium" : d;
}

/**
 * Every category's importance for these preferences. If the settings would switch everything
 * off, the defaults apply: a score always counts something.
 */
export function scoringOf(prefs: Pick<Preferences, "scoring"> | null | undefined): Record<ScoreCategory, Importance> {
  const set = prefs?.scoring ?? {};
  const out = {} as Record<ScoreCategory, Importance>;
  for (const c of SCORE_CATEGORIES) out[c] = set[c] ?? DEFAULT_IMPORTANCE[c];
  return SCORE_CATEGORIES.some((c) => out[c] !== "off") ? out : { ...DEFAULT_IMPORTANCE };
}

/** The categories that count, in display order. */
export function enabledCategories(importance: Record<ScoreCategory, Importance>): ScoreCategory[] {
  return SCORE_CATEGORIES.filter((c) => importance[c] !== "off");
}

/** Each category's share of the total (0–1, summing to 1 over what is on). */
export function categoryShares(importance: Record<ScoreCategory, Importance>): Record<ScoreCategory, number> {
  const total = SCORE_CATEGORIES.reduce((a, c) => a + IMPORTANCE_WEIGHT[importance[c]], 0);
  const out = {} as Record<ScoreCategory, number>;
  for (const c of SCORE_CATEGORIES) out[c] = total > 0 ? IMPORTANCE_WEIGHT[importance[c]] / total : 0;
  return out;
}

/**
 * Whole-number percentages that add up to exactly 100 (largest remainders get the spare points),
 * for showing shares: "Strength 28%".
 */
export function sharePercents(shares: Record<ScoreCategory, number>): Record<ScoreCategory, number> {
  const on = SCORE_CATEGORIES.filter((c) => shares[c] > 0);
  const out = {} as Record<ScoreCategory, number>;
  for (const c of SCORE_CATEGORIES) out[c] = 0;
  const raw = on.map((c) => ({ c, v: shares[c] * 100 }));
  let left = 100 - raw.reduce((a, r) => a + Math.floor(r.v), 0);
  for (const r of raw) out[r.c] = Math.floor(r.v);
  for (const r of [...raw].sort((a, b) => (b.v % 1) - (a.v % 1) || SCORE_CATEGORIES.indexOf(a.c) - SCORE_CATEGORIES.indexOf(b.c))) {
    if (left <= 0) break;
    out[r.c]++;
    left--;
  }
  return out;
}

/** The settings patch that switches a category on (at its first-time importance), off, or re-weights it. */
export function setImportance(
  prefs: Pick<Preferences, "scoring"> | null | undefined,
  category: ScoreCategory,
  importance: Importance,
): { scoring: Partial<Record<ScoreCategory, Importance>> } {
  return { scoring: { ...(prefs?.scoring ?? {}), [category]: importance } };
}

export const CORE_PILLARS: readonly Pillar[] = ["strength", "cardio", "stability", "nutrition"];
