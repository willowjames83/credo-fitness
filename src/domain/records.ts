/**
 * Shared helpers for reading logged records consistently: what counts as live, completed and
 * "as of" a point in time. Every derived-state function goes through these.
 */
import type { SyncMeta, Timestamp, Workout, WorkoutExercise, WorkoutSet } from "./types";

/** Not soft-deleted. */
export function isLive<T extends Pick<SyncMeta, "deletedAt">>(r: T): boolean {
  return r.deletedAt == null;
}

/** Live workouts that started at or before `asOf`, sorted oldest first. */
export function workoutsAsOf(workouts: readonly Workout[], asOf: Timestamp = Number.POSITIVE_INFINITY): Workout[] {
  return workouts.filter((w) => isLive(w) && w.startedAt <= asOf).sort((a, b) => a.startedAt - b.startedAt);
}

/** When a set counts as having happened. */
export function setTime(set: WorkoutSet, workout: Workout): Timestamp {
  return set.completedAt ?? workout.startedAt;
}

/** Checked-off working sets of an exercise (warm-ups and unchecked sets are ignored). */
export function completedWorkingSets(exercise: WorkoutExercise): WorkoutSet[] {
  if (exercise.skipped) return [];
  return exercise.sets.filter((s) => s.kind === "working" && s.completedAt != null);
}

/** Checked-off working sets that happened at or before `asOf`. */
export function completedWorkingSetsAsOf(exercise: WorkoutExercise, workout: Workout, asOf: Timestamp): WorkoutSet[] {
  return completedWorkingSets(exercise).filter((s) => setTime(s, workout) <= asOf);
}

/** A workout counts as a training session when it is completed and has at least one completed set. */
export function isCompletedSession(w: Workout): boolean {
  return w.status === "completed" && w.exercises.some((e) => completedWorkingSets(e).length > 0);
}
