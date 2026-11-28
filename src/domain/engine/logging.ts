/**
 * Pure helpers for the live workout logger: editing an active `Workout` (sets, exercises,
 * order), superset labels, where focus goes after a set, how long to rest, the previous
 * session's sets, and finishing. Every function returns a new object; nothing is mutated.
 */
import { getExercise } from "../catalog/exercises";
import { isLive } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import { exercisePreferences } from "../selectors/exercises";
import type {
  ExerciseDefinition,
  Id,
  MassUnit,
  ProgramDay,
  ProgramExercise,
  Timestamp,
  TrainingGoal,
  UserData,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "../types";
import { FAVORITE_RATIONALE } from "./generator";
import { goalRepRange, recommendedLoad } from "./weights";

/** Rest between superset partners (owner spec: 30–45 s; one full rest per round, after the last partner). */
export const SUPERSET_TRANSITION_S = 30;
/** Rest after a warm-up set. */
export const WARMUP_REST_S = 60;

// ───────────────────────────── list helpers ─────────────────────────────

/** Move one item from `from` to `to` (both clamped). Returns a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const target = Math.max(0, Math.min(out.length - 1, to));
  const [item] = out.splice(from, 1);
  out.splice(target, 0, item as T);
  return out;
}

// ───────────────────────────── supersets ─────────────────────────────

/**
 * "A1", "A2", "B1"… for exercises that are part of a superset (consecutive exercises sharing a
 * `supersetGroup`). A group label used by a single exercise is not a superset. Letters follow
 * the order groups appear in the session.
 */
export function supersetLabels(exercises: ReadonlyArray<{ id: Id; supersetGroup?: string | null }>): Map<Id, string> {
  const out = new Map<Id, string>();
  let letter = 0;
  let i = 0;
  while (i < exercises.length) {
    const g = exercises[i]!.supersetGroup;
    let j = i + 1;
    if (g != null && g !== "") {
      while (j < exercises.length && exercises[j]!.supersetGroup === g) j++;
    }
    if (j - i > 1) {
      const l = String.fromCharCode(65 + (letter % 26));
      for (let k = i; k < j; k++) out.set(exercises[k]!.id, `${l}${k - i + 1}`);
      letter++;
    }
    i = j;
  }
  return out;
}

/** Indices of the superset block containing `index` (just `[index]` when not in a superset). */
export function supersetBlock(exercises: ReadonlyArray<{ supersetGroup?: string | null }>, index: number): number[] {
  const g = exercises[index]?.supersetGroup;
  if (g == null || g === "") return [index];
  let start = index;
  while (start > 0 && exercises[start - 1]!.supersetGroup === g) start--;
  let end = index;
  while (end < exercises.length - 1 && exercises[end + 1]!.supersetGroup === g) end++;
  const out: number[] = [];
  for (let k = start; k <= end; k++) out.push(k);
  return out;
}

// ───────────────────────────── progress ─────────────────────────────

/** Index of the first set not yet checked off, or -1. */
export function nextSetIndex(exercise: Pick<WorkoutExercise, "sets">): number {
  return exercise.sets.findIndex((s) => !s.completedAt);
}

/** Skipped, or every set checked off (an exercise with no sets counts as done). */
export function isExerciseDone(exercise: Pick<WorkoutExercise, "sets" | "skipped">): boolean {
  return exercise.skipped === true || exercise.sets.every((s) => !!s.completedAt);
}

/** True once every working set of the exercise is checked off (and it has at least one). */
export function workingSetsDone(exercise: Pick<WorkoutExercise, "sets">): boolean {
  const working = exercise.sets.filter((s) => s.kind === "working");
  return working.length > 0 && working.every((s) => !!s.completedAt);
}

export interface WorkoutProgress {
  completedSets: number;
  totalSets: number;
  /** Sets not checked off in exercises that are not skipped. */
  pendingSets: number;
  doneExercises: number;
  totalExercises: number;
}

export function workoutProgress(workout: Pick<Workout, "exercises">): WorkoutProgress {
  let completedSets = 0;
  let totalSets = 0;
  let pendingSets = 0;
  let doneExercises = 0;
  for (const e of workout.exercises) {
    if (isExerciseDone(e)) doneExercises++;
    if (e.skipped) continue;
    for (const s of e.sets) {
      totalSets++;
      if (s.completedAt) completedSets++;
      else pendingSets++;
    }
  }
  return { completedSets, totalSets, pendingSets, doneExercises, totalExercises: workout.exercises.length };
}

/** The first exercise that still has work, starting the search at `fromIndex` (wrapping). */
export function firstOpenExercise(workout: Pick<Workout, "exercises">, fromIndex = 0): number {
  const n = workout.exercises.length;
  for (let k = 0; k < n; k++) {
    const i = (fromIndex + k) % n;
    if (!isExerciseDone(workout.exercises[i]!)) return i;
  }
  return -1;
}

export interface FocusAfterSet {
  /** Workout exercise to focus next (null when the session is done). */
  exerciseId: Id | null;
  /** Rest to take before it, seconds. */
  restS: number;
  /** True when the next set belongs to a superset partner (short transition). */
  partner: boolean;
}

/**
 * Where focus goes after a set of `exerciseId` is checked off, and how long to rest.
 *  - Superset: the next partner in the round that still has work, after a short transition;
 *    wrapping back to the first partner takes the full rest.
 *  - Otherwise: stay on the exercise while it has sets left, else the next exercise with work.
 *  - Warm-up sets rest at most `WARMUP_REST_S`.
 */
export function focusAfterSet(
  workout: Pick<Workout, "exercises">,
  exerciseId: Id,
  setId: Id,
  defaultRestS?: number | null,
): FocusAfterSet {
  const list = workout.exercises;
  const idx = list.findIndex((e) => e.id === exerciseId);
  if (idx < 0) return { exerciseId: null, restS: 0, partner: false };
  const ex = list[idx]!;
  const set = ex.sets.find((s) => s.id === setId);
  const fullRest = Math.max(0, defaultRestS ?? ex.target.restS);
  const rest = set?.kind === "warmup" ? Math.min(WARMUP_REST_S, fullRest) : fullRest;

  const block = supersetBlock(list, idx);
  if (block.length > 1 && set?.kind !== "warmup") {
    const pos = block.indexOf(idx);
    for (let k = 1; k <= block.length; k++) {
      const j = block[(pos + k) % block.length]!;
      const cand = list[j]!;
      if (isExerciseDone(cand)) continue;
      const wraps = pos + k >= block.length;
      if (j === idx) return { exerciseId: ex.id, restS: rest, partner: false };
      return wraps
        ? { exerciseId: cand.id, restS: rest, partner: false }
        : { exerciseId: cand.id, restS: SUPERSET_TRANSITION_S, partner: true };
    }
    const after = firstOpenExercise(workout, block[block.length - 1]! + 1);
    return { exerciseId: after >= 0 ? list[after]!.id : null, restS: after >= 0 ? rest : 0, partner: false };
  }

  if (!isExerciseDone(ex)) return { exerciseId: ex.id, restS: rest, partner: false };
  const next = firstOpenExercise(workout, idx + 1);
  return { exerciseId: next >= 0 ? list[next]!.id : null, restS: next >= 0 ? rest : 0, partner: false };
}

// ───────────────────────────── edits ─────────────────────────────

function mapExercise(workout: Workout, exerciseId: Id, fn: (e: WorkoutExercise) => WorkoutExercise): Workout {
  return { ...workout, exercises: workout.exercises.map((e) => (e.id === exerciseId ? fn(e) : e)) };
}

export type SetPatch = Partial<Pick<WorkoutSet, "massKg" | "reps" | "durationS" | "distanceM" | "rir" | "kind">>;

/**
 * Edit one set. With `cascade`, a new load is carried forward to the later unchecked working
 * sets that had the same load (changing the first set's weight sets up the rest; back-offs
 * after a top set keep theirs). Reps, seconds and metres are what happened on this set, so they
 * carry only to later sets that have no target of their own and had the same value (typing a
 * session by hand), never over a prescribed target.
 */
export function updateSet(workout: Workout, exerciseId: Id, setId: Id, patch: SetPatch, opts: { cascade?: boolean } = {}): Workout {
  return mapExercise(workout, exerciseId, (e) => {
    const i = e.sets.findIndex((s) => s.id === setId);
    if (i < 0) return e;
    const source = e.sets[i]!;
    return {
      ...e,
      sets: e.sets.map((s, k) => {
        if (k === i) return { ...s, ...patch };
        if (opts.cascade && k > i && !s.completedAt && s.kind === "working" && source.kind === "working") {
          const carry: SetPatch = {};
          if (patch.massKg != null && Math.abs(s.massKg - source.massKg) < 1e-6) carry.massKg = patch.massKg;
          if (s.targetReps == null) {
            if (patch.reps !== undefined && s.reps === source.reps) carry.reps = patch.reps;
            if (patch.durationS !== undefined && s.durationS === source.durationS) carry.durationS = patch.durationS;
            if (patch.distanceM !== undefined && s.distanceM === source.distanceM) carry.distanceM = patch.distanceM;
          }
          return Object.keys(carry).length > 0 ? { ...s, ...carry } : s;
        }
        return s;
      }),
    };
  });
}

/** Check a set off (optionally with final values). */
export function completeSet(workout: Workout, exerciseId: Id, setId: Id, now: Timestamp, patch: SetPatch = {}): Workout {
  return mapExercise(workout, exerciseId, (e) => ({
    ...e,
    skipped: false,
    sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch, completedAt: now } : s)),
  }));
}

export function uncompleteSet(workout: Workout, exerciseId: Id, setId: Id): Workout {
  return mapExercise(workout, exerciseId, (e) => ({
    ...e,
    sets: e.sets.map((s) => (s.id === setId ? { ...s, completedAt: null } : s)),
  }));
}

/** Append a working set copying the last set's values (or the recommendation). */
export function addSet(workout: Workout, exerciseId: Id, newId: () => Id): Workout {
  return mapExercise(workout, exerciseId, (e) => {
    const last = [...e.sets].reverse().find((s) => s.kind === "working") ?? e.sets[e.sets.length - 1];
    const set: WorkoutSet = {
      id: newId(),
      kind: "working",
      massKg: last?.massKg ?? e.recommendedKg ?? 0,
      reps: last ? (last.reps ?? null) : e.target.repMin,
      durationS: last?.durationS ?? null,
      distanceM: last?.distanceM ?? null,
      completedAt: null,
    };
    if (set.durationS == null) delete set.durationS;
    if (set.distanceM == null) delete set.distanceM;
    if (set.reps == null && (set.durationS != null || set.distanceM != null)) delete set.reps;
    return { ...e, skipped: false, sets: [...e.sets, set] };
  });
}

export function removeSet(workout: Workout, exerciseId: Id, setId: Id): Workout {
  return mapExercise(workout, exerciseId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
}

/** Set the load of every remaining (unchecked) working set, e.g. to apply an autoregulation drop. */
export function setRemainingLoad(workout: Workout, exerciseId: Id, massKg: number): Workout {
  return mapExercise(workout, exerciseId, (e) => ({
    ...e,
    sets: e.sets.map((s) => (!s.completedAt && s.kind === "working" ? { ...s, massKg } : s)),
  }));
}

export function setExerciseRir(workout: Workout, exerciseId: Id, rir: number | null): Workout {
  return mapExercise(workout, exerciseId, (e) => ({ ...e, rir }));
}

export function setExerciseNotes(workout: Workout, exerciseId: Id, notes: string): Workout {
  return mapExercise(workout, exerciseId, (e) => {
    const next = { ...e };
    if (notes.trim()) next.notes = notes;
    else delete next.notes;
    return next;
  });
}

export function setSkipped(workout: Workout, exerciseId: Id, skipped: boolean): Workout {
  return mapExercise(workout, exerciseId, (e) => ({ ...e, skipped }));
}

export function removeExercise(workout: Workout, exerciseId: Id): Workout {
  return { ...workout, exercises: workout.exercises.filter((e) => e.id !== exerciseId) };
}

/**
 * Move an exercise. A moved exercise leaves its superset (it would no longer be adjacent to
 * its partners); a partner left alone is no longer a superset either, which `supersetLabels`
 * already reflects.
 */
export function moveExercise(workout: Workout, from: number, to: number): Workout {
  if (from === to) return workout;
  const moved = moveItem(workout.exercises, from, to);
  const target = Math.max(0, Math.min(moved.length - 1, to));
  const item = moved[target]!;
  const g = item.supersetGroup;
  if (g != null) {
    const neighbourShares = moved[target - 1]?.supersetGroup === g || moved[target + 1]?.supersetGroup === g;
    if (!neighbourShares) moved[target] = { ...item, supersetGroup: null };
  }
  return { ...workout, exercises: moved };
}

/** Insert exercises after `afterIndex` (default: at the end). */
export function insertExercises(workout: Workout, exercises: WorkoutExercise[], afterIndex?: number): Workout {
  const list = [...workout.exercises];
  const at = afterIndex == null ? list.length : Math.max(0, Math.min(list.length, afterIndex + 1));
  list.splice(at, 0, ...exercises);
  return { ...workout, exercises: list };
}

// ───────────────────────────── building ─────────────────────────────

/** Session target for an exercise added by hand: the goal's rep range and the exercise defaults. */
export function defaultTarget(def: ExerciseDefinition, goal: TrainingGoal): WorkoutExercise["target"] {
  const range = goalRepRange(goal, def);
  return { sets: def.defaults.sets, repMin: range.repMin, repMax: range.repMax, restS: def.defaults.restS };
}

/**
 * A ready-to-log exercise added by hand (add exercise, custom exercise, "Add to today's
 * session"): target from the goal and defaults, the recommended load and its rationale.
 */
export function makeWorkoutExercise(
  data: UserData,
  exerciseId: Id,
  opts: { now: Timestamp; newId: () => Id; target?: WorkoutExercise["target"]; supersetGroup?: string | null; notes?: string; bodyMassKg?: number },
): WorkoutExercise {
  const def = getExercise(exerciseId, data.customExercises);
  const goal = data.profile?.goal ?? "general_fitness";
  const unit: MassUnit = data.profile?.units.mass ?? "kg";
  const target = opts.target ?? (def ? defaultTarget(def, goal) : { sets: 3, repMin: 8, repMax: 12, restS: 90 });
  let recommendedKg: number | null = null;
  let brief: string | null = null;
  const parts: string[] = [];
  if (def) {
    const prefs = exercisePreferences(data, opts.now);
    if (prefs.favorites.includes(def.id)) parts.push(`${FAVORITE_RATIONALE}.`);
    const rec = recommendedLoad(def, {
      workouts: data.workouts,
      benchmarks: data.benchmarkResults,
      profile: data.profile ?? { sex: "male", experience: "beginner", goal, birthYear: 1985 },
      bodyMassKg: opts.bodyMassKg ?? currentBodyMassKg(data, opts.now),
      asOf: opts.now,
      unit,
      target: { repMin: target.repMin, repMax: target.repMax },
      custom: data.customExercises,
    });
    recommendedKg = rec.massKg;
    brief = rec.brief;
    parts.push(rec.rationale);
  }
  const sets: WorkoutSet[] = [];
  for (let i = 0; i < target.sets; i++) {
    const s: WorkoutSet = { id: opts.newId(), kind: "working", massKg: recommendedKg ?? 0, completedAt: null };
    if (def?.tracking === "duration") s.durationS = target.repMin;
    else if (def?.tracking === "carry") s.distanceM = target.repMin;
    else s.reps = target.repMin;
    sets.push(s);
  }
  const we: WorkoutExercise = {
    id: opts.newId(),
    exerciseId,
    target,
    recommendedKg,
    rationale: parts.join(" ") || null,
    rationaleShort: brief,
    supersetGroup: opts.supersetGroup ?? null,
    sets,
    rir: null,
  };
  if (opts.notes) we.notes = opts.notes;
  return we;
}

/** A blank active workout ("quick start"). */
export function emptyWorkout(
  data: UserData,
  opts: { now: Timestamp; newId: () => Id; name?: string },
): Workout {
  return {
    id: opts.newId(),
    createdAt: opts.now,
    updatedAt: opts.now,
    deletedAt: null,
    status: "active",
    kind: "strength",
    name: opts.name ?? "Workout",
    startedAt: opts.now,
    endedAt: null,
    programId: null,
    programDayId: null,
    programWeek: null,
    gymProfileId: data.preferences?.activeGymProfileId ?? null,
    bodyMassKg: currentBodyMassKg(data, opts.now),
    warmupDone: false,
    exercises: [],
  };
}

/** The prescription of a workout, as program exercises (to save a preview edit back to a day). */
export function toProgramExercises(exercises: readonly WorkoutExercise[]): ProgramExercise[] {
  return exercises.map((e) => {
    const pe: ProgramExercise = {
      exerciseId: e.exerciseId,
      sets: e.target.sets,
      repMin: e.target.repMin,
      repMax: e.target.repMax,
      restS: e.target.restS,
      supersetGroup: e.supersetGroup ?? null,
    };
    if (e.notes) pe.notes = e.notes;
    return pe;
  });
}

/** Swap one exercise of a program day for another, keeping the prescription. */
export function swapInDay(day: ProgramDay, index: number, exerciseId: Id): ProgramDay {
  return { ...day, exercises: day.exercises.map((e, i) => (i === index ? { ...e, exerciseId, rationale: null } : e)) };
}

// ───────────────────────────── history ─────────────────────────────

export interface PreviousPerformance {
  workoutId: Id;
  at: Timestamp;
  /** Completed working sets, in order. */
  sets: WorkoutSet[];
}

/** The most recent other session's completed working sets of an exercise, or null. */
export function previousPerformance(workouts: readonly Workout[], exerciseId: Id, excludeWorkoutId?: Id): PreviousPerformance | null {
  let best: PreviousPerformance | null = null;
  for (const w of workouts) {
    if (!isLive(w) || w.id === excludeWorkoutId || w.status !== "completed") continue;
    if (best && w.startedAt <= best.at) continue;
    const sets = w.exercises
      .filter((e) => e.exerciseId === exerciseId)
      .flatMap((e) => e.sets.filter((s) => s.kind === "working" && !!s.completedAt));
    if (sets.length > 0) best = { workoutId: w.id, at: w.startedAt, sets };
  }
  return best;
}

// ───────────────────────────── finishing ─────────────────────────────

/**
 * Close a workout: unchecked sets are dropped (they never count), exercises left with no sets
 * are marked skipped, status becomes "completed" and `endedAt` is set.
 */
export function finalizeWorkout(workout: Workout, now: Timestamp): Workout {
  return {
    ...workout,
    status: "completed",
    endedAt: now,
    updatedAt: now,
    exercises: workout.exercises.map((e) => {
      const sets = e.sets.filter((s) => !!s.completedAt);
      return sets.length === 0 ? { ...e, sets, skipped: true } : { ...e, sets };
    }),
  };
}

/** Elapsed whole seconds between two timestamps (never negative). */
export function elapsedSeconds(from: Timestamp, now: Timestamp): number {
  return Math.max(0, Math.floor((now - from) / 1000));
}
