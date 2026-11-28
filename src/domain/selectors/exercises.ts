/**
 * Per-exercise user state: favourites, avoided exercises and usage (for "most used" /
 * "recently used" sorting and for sharing work among favourites).
 */
import { completedWorkingSets, isLive, workoutsAsOf } from "../records";
import type { Id, Timestamp, UserData, Workout } from "../types";

type SettingsData = Pick<UserData, "exerciseSettings">;

/** Ids of live favourite exercises. */
export function favoriteIds(data: SettingsData): Id[] {
  return (data.exerciseSettings ?? []).filter((s) => isLive(s) && s.favorite && !s.avoid).map((s) => s.id);
}

/** Ids of live avoided exercises ("Don't recommend"). */
export function avoidedIds(data: SettingsData): Id[] {
  return (data.exerciseSettings ?? []).filter((s) => isLive(s) && s.avoid).map((s) => s.id);
}

export function isFavorite(data: SettingsData, exerciseId: Id): boolean {
  return favoriteIds(data).includes(exerciseId);
}

export function isAvoided(data: SettingsData, exerciseId: Id): boolean {
  return avoidedIds(data).includes(exerciseId);
}

/** The user's note on an exercise, if any. */
export function exerciseNote(data: SettingsData, exerciseId: Id): string | null {
  const s = (data.exerciseSettings ?? []).find((x) => x.id === exerciseId && isLive(x));
  return s?.note ?? null;
}

export interface ExerciseUsage {
  /** Workouts in which the exercise had at least one completed working set. */
  sessions: number;
  lastUsedAt: Timestamp;
}

/** Usage per exercise id. Exercises never logged are absent. */
export function exerciseUsage(workouts: readonly Workout[], asOf?: Timestamp): Map<Id, ExerciseUsage> {
  const out = new Map<Id, ExerciseUsage>();
  for (const w of workoutsAsOf(workouts, asOf)) {
    const seen = new Set<Id>();
    for (const e of w.exercises) {
      if (seen.has(e.exerciseId) || completedWorkingSets(e).length === 0) continue;
      seen.add(e.exerciseId);
      const cur = out.get(e.exerciseId);
      out.set(e.exerciseId, { sessions: (cur?.sessions ?? 0) + 1, lastUsedAt: Math.max(cur?.lastUsedAt ?? 0, w.startedAt) });
    }
  }
  return out;
}

/** Sort ids by most sessions (ties: most recent). */
export function sortByMostUsed(ids: readonly Id[], usage: ReadonlyMap<Id, ExerciseUsage>): Id[] {
  return [...ids].sort((a, b) => {
    const ua = usage.get(a);
    const ub = usage.get(b);
    return (ub?.sessions ?? 0) - (ua?.sessions ?? 0) || (ub?.lastUsedAt ?? 0) - (ua?.lastUsedAt ?? 0);
  });
}

/** Sort ids by most recently used; never-used last. */
export function sortByRecentlyUsed(ids: readonly Id[], usage: ReadonlyMap<Id, ExerciseUsage>): Id[] {
  return [...ids].sort((a, b) => (usage.get(b)?.lastUsedAt ?? -1) - (usage.get(a)?.lastUsedAt ?? -1));
}

/** Last-used timestamps as a plain lookup, the shape the generator and rotation take. */
export function lastUsedMap(workouts: readonly Workout[], asOf?: Timestamp): Map<Id, Timestamp> {
  const m = new Map<Id, Timestamp>();
  for (const [id, u] of exerciseUsage(workouts, asOf)) m.set(id, u.lastUsedAt);
  return m;
}

/**
 * Everything the engine needs to honour the user's stance on exercises in one object.
 * Pass it to `generateProgram`, `rotateExercises` and `alternativesFor`.
 */
export interface ExercisePreferences {
  favorites: readonly Id[];
  avoid: readonly Id[];
  /** Exercise id → last time it was trained (least recently used favourites go first). */
  lastUsed?: ReadonlyMap<Id, Timestamp>;
}

export function exercisePreferences(data: Pick<UserData, "exerciseSettings" | "workouts">, asOf?: Timestamp): ExercisePreferences {
  return { favorites: favoriteIds(data), avoid: avoidedIds(data), lastUsed: lastUsedMap(data.workouts, asOf) };
}
