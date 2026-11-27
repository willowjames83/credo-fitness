/**
 * Progression insights, ported from ios/Credo/Credo/Services/OverloadEngine.swift with
 * kg-based steps (barbell lower body +5 kg, barbell upper body +2.5 kg, other loads one
 * exercise increment — the iOS app used +10 lb / +5 lb).
 *
 * Kinds, in priority order: pr, increase, deload, plateau, milestone. Per exercise a deload
 * suppresses plateau and increase; a plateau suppresses increase.
 */
import { getExercise } from "../catalog/exercises";
import type { Id, MassUnit, ProgressionInsight, Timestamp, UserData } from "../types";
import { MS_PER_DAY, formatMass, isBarbellLoaded, roundLoadKg } from "../units";
import { bestE1rm, exerciseHistory, loggedExerciseIds, type ExerciseSession } from "./e1rm";

const PRIORITY: Record<ProgressionInsight["kind"], number> = { pr: 0, increase: 1, deload: 2, plateau: 3, milestone: 4 };
export const MILESTONES = [10, 25, 50, 100] as const;
const RECENT_DAYS = 7;
const PLATEAU_WEEKS = 4;
const FLAT = 0.02;

function avg(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
}

/** Swift `detectDeload`: three sessions with no meaningful e1RM gain and average RIR ≤ 1. */
export function detectDeload(sessions: readonly ExerciseSession[]): boolean {
  if (sessions.length < 3) return false;
  const recent = sessions.slice(-3);
  const e = recent.map((s) => s.e1rmKg);
  const max = Math.max(...e);
  const min = Math.min(...e);
  const flat = max > 0 && (max - min) / max < FLAT;
  const before = sessions.slice(0, -3).map((s) => s.e1rmKg);
  const allTimeBefore = before.length > 0 ? Math.max(...before) : 0;
  const noImprovement = allTimeBefore > 0 && max <= allTimeBefore;
  const rirs = recent.map((s) => s.rir).filter((r): r is number => r != null);
  if (rirs.length === 0) return false;
  return (flat || noImprovement) && avg(rirs) <= 1;
}

/** Swift `detectPlateau`: compound lift, ≥ 4 weeks of history, ≥ 3 sessions in the last 4 weeks within 2%. */
export function detectPlateau(sessions: readonly ExerciseSession[], asOf: Timestamp, compound: boolean): boolean {
  if (!compound || sessions.length < 3) return false;
  const span = sessions[sessions.length - 1]!.at - sessions[0]!.at;
  if (span < PLATEAU_WEEKS * 7 * MS_PER_DAY) return false;
  const recent = sessions.filter((s) => s.at >= asOf - PLATEAU_WEEKS * 7 * MS_PER_DAY);
  if (recent.length < 3) return false;
  const e = recent.map((s) => s.e1rmKg);
  const max = Math.max(...e);
  return max > 0 && (max - Math.min(...e)) / max < FLAT;
}

export function progressionInsights(
  data: Pick<UserData, "workouts" | "benchmarkResults" | "customExercises" | "profile">,
  asOf: Timestamp,
  opts: { unit?: MassUnit } = {},
): ProgressionInsight[] {
  const unit = opts.unit ?? data.profile?.units.mass ?? "kg";
  const fmt = (kg: number) => formatMass(kg, unit);
  const out: Array<ProgressionInsight & { at: Timestamp }> = [];
  for (const exerciseId of loggedExerciseIds(data.workouts, asOf)) {
    const def = getExercise(exerciseId, data.customExercises);
    if (!def) continue;
    const all = exerciseHistory(data.workouts, exerciseId, { asOf, custom: data.customExercises });
    if (all.length === 0) continue;
    const last = all[all.length - 1]!;
    const recentEnough = asOf - last.at <= RECENT_DAYS * MS_PER_DAY;
    const loaded = all.filter((s) => s.e1rmKg > 0);
    const push = (i: Omit<ProgressionInsight, "exerciseId">) => out.push({ ...i, exerciseId, at: last.at });

    if (loaded.length > 0) {
      const latest = loaded[loaded.length - 1]!;
      // PR: the latest session beat every earlier session and any benchmark 1RM before it.
      const earlier = loaded.slice(0, -1).map((s) => s.e1rmKg);
      const bench = bestE1rm([], exerciseId, { asOf: latest.at - 1, benchmarks: data.benchmarkResults })?.e1rmKg ?? 0;
      const prevBest = Math.max(0, bench, ...earlier);
      if (prevBest > 0 && latest.e1rmKg > prevBest + 0.05 && asOf - latest.at <= RECENT_DAYS * MS_PER_DAY && latest.bestSet) {
        push({
          kind: "pr",
          title: `New estimated 1RM: ${fmt(latest.e1rmKg)}`,
          detail: `Set during your last session with ${fmt(latest.bestSet.massKg)} × ${latest.bestSet.reps}.`,
          currentKg: latest.e1rmKg,
        });
      }

      if (detectDeload(loaded)) {
        const suggested = roundLoadKg(latest.topMassKg * 0.9, def, unit);
        push({
          kind: "deload",
          title: `Consider a deload to ${fmt(suggested)}`,
          detail: "No 1RM improvement in 3+ sessions with low RIR. A short deload can help you push past this.",
          currentKg: latest.topMassKg,
          suggestedKg: suggested,
        });
        continue;
      }

      const compound = def.compound && ["push", "pull", "hinge", "squat"].includes(def.pattern);
      if (detectPlateau(loaded, asOf, compound)) {
        push({
          kind: "plateau",
          title: "1RM has been flat for 4+ weeks",
          detail: "Try varying rep ranges, adding paused reps, or changing exercise selection to break through.",
          currentKg: Math.max(...loaded.map((s) => s.e1rmKg)),
        });
        continue;
      }

      if (loaded.length >= 2) {
        const recent = loaded.slice(-3);
        const easy = recent.filter((s) => (s.rir ?? 0) >= 2).length;
        if (easy >= 2 && latest.topMassKg > 0) {
          const lower = ["squat", "hinge", "lunge"].includes(def.pattern);
          const step = isBarbellLoaded(def) ? (lower ? 5 : 2.5) : Math.max(1, def.incrementKg);
          const suggested = roundLoadKg(latest.topMassKg + step, def, unit);
          const rirs = recent.map((s) => s.rir).filter((r): r is number => r != null);
          push({
            kind: "increase",
            title: `Ready for ${fmt(suggested)}`,
            detail: `Avg RIR of ${avg(rirs).toFixed(1)} across your last ${recent.length} sessions suggests you have room to grow. Increase by ${fmt(step)}.`,
            currentKg: latest.topMassKg,
            suggestedKg: suggested,
          });
        }
      }
    }

    if ((MILESTONES as readonly number[]).includes(all.length) && recentEnough) {
      push({
        kind: "milestone",
        title: `${all.length} sessions tracked`,
        detail: "Consistency is the foundation of progress. Keep it up!",
      });
    }
  }
  return out
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || b.at - a.at || a.exerciseId.localeCompare(b.exerciseId))
    .map((i) => {
      const { at, ...insight } = i;
      void at;
      return insight;
    });
}

/** Insights for one exercise (exercise detail page). */
export function insightsFor(data: Parameters<typeof progressionInsights>[0], exerciseId: Id, asOf: Timestamp): ProgressionInsight[] {
  return progressionInsights(data, asOf).filter((i) => i.exerciseId === exerciseId);
}
