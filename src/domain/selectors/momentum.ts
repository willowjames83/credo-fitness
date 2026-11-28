/**
 * Momentum between sessions: what the last strength session did and what the engine has already
 * moved up for the next one. Today says these in two rows, so the feedback after a session is a
 * specific, true thing ("2 records", "3 lifts go up") rather than a score that rarely moves.
 */
import { personalRecords } from "../engine/prs";
import { completedWorkingSetsAsOf, isCompletedSession, workoutsAsOf } from "../records";
import type { Id, PersonalRecord, ProgressionInsight, Timestamp, UserData } from "../types";

export interface LastSession {
  workoutId: Id;
  name: string;
  at: Timestamp;
  sets: number;
  isDeload: boolean;
  /** Records set in it, the most impressive first (e1RM records by gain, then rep records). */
  records: PersonalRecord[];
}

/** The most recent completed strength session up to `asOf`, with its records. */
export function lastStrengthSession(
  data: Pick<UserData, "workouts" | "benchmarkResults" | "customExercises">,
  asOf: Timestamp,
): LastSession | null {
  const w = workoutsAsOf(data.workouts, asOf).filter(isCompletedSession).at(-1);
  if (!w) return null;
  const gain = (p: PersonalRecord) =>
    p.kind === "reps" ? -1 : p.previousE1rmKg ? (p.e1rmKg - p.previousE1rmKg) / p.previousE1rmKg : 0;
  const records = personalRecords(data.workouts, { asOf, benchmarks: data.benchmarkResults, custom: data.customExercises })
    .filter((p) => p.workoutId === w.id)
    .sort((a, b) => gain(b) - gain(a));
  return {
    workoutId: w.id,
    name: w.name,
    at: w.startedAt,
    sets: w.exercises.reduce((a, e) => a + completedWorkingSetsAsOf(e, w, asOf).length, 0),
    isDeload: !!w.isDeload,
    records,
  };
}

export interface NextUp {
  /** Lifts whose next-session load is already higher. */
  increases: ProgressionInsight[];
  /** Lifts the engine reset or that have been flat. */
  stalls: ProgressionInsight[];
}

/** Split progression insights into what goes up next time and what stalled. */
export function nextUp(insights: readonly ProgressionInsight[]): NextUp {
  return {
    increases: insights.filter((i) => i.kind === "increase"),
    stalls: insights.filter((i) => i.kind === "deload" || i.kind === "plateau"),
  };
}
