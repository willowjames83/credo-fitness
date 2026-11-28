/**
 * Stability Score (PLAN §4): warm-up adherence 30%, core work 30%, unilateral work 20%,
 * mobility and balance practice 20%. Recovery is shown on Today but is not part of the score.
 *
 *  - Warm-up adherence: share of strength sessions in the last 14 days with a warm-up
 *    (`warmupDone`, or a warm-up mobility session linked to the workout or on the same day).
 *    Omitted (weights re-normalised) when there were no strength sessions in the window.
 *  - Core work: completed core-pattern / McGill sets in the last 7 days vs 6.
 *  - Unilateral work: completed sets of unilateral- or balance-tagged exercises in the last
 *    7 days vs 4.
 *  - Mobility & balance: mobility, stretch, yoga, foam-roll and balance sessions in the last
 *    7 days vs the person's goal (default 3).
 *
 * Null when the user has never logged a workout or a mobility session.
 */
import { getExercise } from "../catalog/exercises";
import { completedWorkingSetsAsOf, isCompletedSession, isLive, workoutsAsOf } from "../records";
import type { PillarScore, Timestamp, UserData } from "../types";
import { MS_PER_DAY, dayKey } from "../units";
import { tierLabel, weightedScore } from "./tiers";

export const CORE_SETS_TARGET = 6;
export const UNILATERAL_SETS_TARGET = 4;
export const MOBILITY_SESSIONS_TARGET = 3;

/** Mobility, stretching and balance sessions a week this person aims for (default 3). */
export function stabilitySessionsTarget(prefs: { stabilitySessionsTarget?: number | null } | null | undefined): number {
  const t = prefs?.stabilitySessionsTarget;
  return t != null && t >= 1 && t <= 14 ? Math.round(t) : MOBILITY_SESSIONS_TARGET;
}

const pct = (x: number, target: number) => Math.round(Math.min(1, Math.max(0, x) / target) * 100);

export function stabilityScore(
  data: Pick<UserData, "workouts" | "mobilitySessions" | "customExercises"> & Partial<Pick<UserData, "preferences">>,
  asOf: Timestamp,
): PillarScore {
  const workouts = workoutsAsOf(data.workouts, asOf);
  const mobility = data.mobilitySessions.filter((m) => isLive(m) && m.startedAt <= asOf);
  if (workouts.length === 0 && mobility.length === 0) {
    return { pillar: "stability", score: null, label: tierLabel(null, "stability"), components: [] };
  }
  const weekAgo = asOf - 7 * MS_PER_DAY;
  const twoWeeksAgo = asOf - 14 * MS_PER_DAY;
  const components: PillarScore["components"] = [];

  const recentSessions = workouts.filter((w) => w.startedAt >= twoWeeksAgo && w.kind === "strength" && isCompletedSession(w));
  if (recentSessions.length > 0) {
    const warmups = mobility.filter((m) => m.kind === "warmup");
    const warmed = recentSessions.filter(
      (w) => w.warmupDone || warmups.some((m) => m.workoutId === w.id || (m.workoutId == null && dayKey(m.startedAt) === dayKey(w.startedAt) && m.startedAt <= w.startedAt + 30 * 60_000)),
    ).length;
    components.push({ key: "warmup", label: "Warm-ups", score: pct(warmed, recentSessions.length), weight: 0.3, detail: `${warmed} of ${recentSessions.length} sessions in the last 14 days` });
  }

  let coreSets = 0;
  let unilateralSets = 0;
  for (const w of workouts) {
    if (w.startedAt < weekAgo - MS_PER_DAY) continue;
    for (const e of w.exercises) {
      const def = getExercise(e.exerciseId, data.customExercises);
      if (!def) continue;
      const n = completedWorkingSetsAsOf(e, w, asOf).filter((s) => (s.completedAt ?? w.startedAt) >= weekAgo).length;
      if (def.pattern === "core" || def.tags?.includes("mcgill")) coreSets += n;
      // Core moves done one side at a time (side plank, dead bug) are core work, not single-leg work.
      if ((def.tags?.includes("unilateral") && def.pattern !== "core") || def.tags?.includes("balance")) unilateralSets += n;
    }
  }
  components.push({ key: "core", label: "Core work", score: pct(coreSets, CORE_SETS_TARGET), weight: 0.3, detail: `${coreSets} core sets in the last 7 days (target ${CORE_SETS_TARGET})` });
  components.push({ key: "unilateral", label: "Single-leg & balance", score: pct(unilateralSets, UNILATERAL_SETS_TARGET), weight: 0.2, detail: `${unilateralSets} unilateral sets in the last 7 days (target ${UNILATERAL_SETS_TARGET})` });

  const practice = mobility.filter((m) => m.kind !== "warmup" && m.startedAt >= weekAgo).length;
  const practiceGoal = stabilitySessionsTarget(data.preferences);
  components.push({ key: "mobility", label: "Mobility & balance", score: pct(practice, practiceGoal), weight: 0.2, detail: `${practice} sessions in the last 7 days (goal ${practiceGoal})` });

  const score = weightedScore(components);
  return { pillar: "stability", score, label: tierLabel(score, "stability"), components };
}
