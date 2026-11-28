"use client";

/**
 * Starting, resuming and finishing the active workout. The active workout is an ordinary
 * `Workout` record with `status: "active"`, written on every change, so a reload, a crash or a
 * locked phone loses nothing.
 */
import { linkRecentWarmup } from "@/components/stability/warmup-link";
import { getDb } from "@/data/db";
import { newId, now, put, remove, updateProgramState } from "@/data/repo";
import {
  advanceProgramState,
  buildWorkout,
  isLive,
  moveSessionTo,
  nextSession,
  type Id,
  type SessionWindow,
  type UserData,
  type Workout,
} from "@/domain";
import {
  emptyWorkout,
  finalizeWorkout,
  insertExercises,
  makeWorkoutExercise,
} from "@/domain/engine/logging";

export const SESSION_PATH = "/app/train/session";

/** The newest active workout in a snapshot, if any. */
export function activeWorkoutOf(data: Pick<UserData, "workouts">): Workout | null {
  let best: Workout | null = null;
  for (const w of data.workouts) {
    if (w.status !== "active" || !isLive(w)) continue;
    if (!best || w.startedAt > best.startedAt) best = w;
  }
  return best;
}

async function activeFromDb(): Promise<Workout | null> {
  const rows = await getDb()
    .workouts.where("status")
    .equals("active")
    .filter((w) => w.deletedAt == null)
    .toArray();
  return activeWorkoutOf({ workouts: rows });
}

let pending: Promise<Workout> | null = null;

/**
 * Create an active workout unless one already exists (then that one is returned). Guarded so a
 * double effect or a double tap never creates two.
 */
export function beginWorkout(build: () => Workout): Promise<Workout> {
  if (pending) return pending;
  pending = (async () => {
    const existing = await activeFromDb();
    if (existing) return existing;
    const w = await put("workouts", build());
    // A warm-up finished in the last 45 minutes counts for this workout.
    return (await linkRecentWarmup(w)) ? { ...w, warmupDone: true } : w;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

export type StartRequest =
  | { kind: "next" }
  | { kind: "empty" }
  | { kind: "day"; dayId: Id }
  | { kind: "exercise"; exerciseId: Id };

/** Build the workout a start request asks for. Null when it cannot be built (no program/day). */
export function buildRequested(data: UserData, req: StartRequest, t: number): Workout | null {
  if (req.kind === "empty") return emptyWorkout(data, { now: t, newId });
  if (req.kind === "exercise") {
    const w = emptyWorkout(data, { now: t, newId });
    return insertExercises(w, [
      makeWorkoutExercise(data, req.exerciseId, { now: t, newId, bodyMassKg: w.bodyMassKg }),
    ]);
  }
  const next = nextSession(data, t);
  if (req.kind === "next") {
    if (!next) return null;
    return buildWorkout(data, {
      programDay: next.day,
      program: next.program,
      week: next.week,
      isDeload: next.isDeload,
      now: t,
      newId,
    });
  }
  for (const p of data.programs) {
    const day = p.days.find((d) => d.id === req.dayId);
    if (!day || !isLive(p)) continue;
    const isActive = p.id === data.programState?.activeProgramId;
    return buildWorkout(data, {
      programDay: day,
      program: p,
      week: isActive ? next?.week : 1,
      isDeload: isActive ? next?.isDeload : false,
      now: t,
      newId,
    });
  }
  return null;
}

/** Read `?start=next|empty`, `?day=<id>` or `?exercise=<id>` from a query string. */
export function parseStartRequest(search: string): StartRequest | null {
  const q = new URLSearchParams(search);
  const day = q.get("day");
  if (day) return { kind: "day", dayId: day };
  const exercise = q.get("exercise");
  if (exercise) return { kind: "exercise", exerciseId: exercise };
  const start = q.get("start");
  if (start === "next") return { kind: "next" };
  if (start === "empty") return { kind: "empty" };
  return null;
}

/** Start (or resume) a workout from anywhere: builds it, saves it, returns it. */
export async function startWorkout(data: UserData, req: StartRequest): Promise<Workout | null> {
  const existing = await activeFromDb();
  if (existing) return existing;
  const built = buildRequested(data, req, now());
  if (!built) return null;
  return beginWorkout(() => built);
}

/** Add an exercise to the active workout, or start a new workout with it. */
export async function addExerciseToToday(
  data: UserData,
  exerciseId: Id,
): Promise<{ workout: Workout; started: boolean }> {
  const existing = await activeFromDb();
  if (existing) {
    const t = now();
    const next = insertExercises(existing, [
      makeWorkoutExercise(data, exerciseId, { now: t, newId, bodyMassKg: existing.bodyMassKg }),
    ]);
    return { workout: await put("workouts", next), started: false };
  }
  const w = await beginWorkout(() =>
    buildRequested(data, { kind: "exercise", exerciseId }, now())!,
  );
  return { workout: w, started: true };
}

/**
 * Finish: drop unchecked sets, mark completed, then advance the program when the session was a
 * day of the active program (to the day after the one performed). With `window` ("Change date",
 * or a session logged after the fact) the session and every set move into that window
 * (`moveSessionTo`), so everything derived from the log dates it there.
 */
export async function finishWorkout(workout: Workout, data: UserData, window?: SessionWindow): Promise<Workout> {
  const t = now();
  const db = getDb();
  // Finished already (another tab got there first): show that one; never advance the plan twice.
  const result = await db.transaction("rw", db.workouts, db.dirty, async (): Promise<{ already: Workout } | { done: Workout }> => {
    const current = await db.workouts.get(workout.id);
    if (current && current.deletedAt == null && current.status === "completed") return { already: current };
    const finished = finalizeWorkout(workout, t);
    return { done: await put("workouts", window ? moveSessionTo(finished, window, t) : finished) };
  });
  if ("already" in result) return result.already;
  const done = result.done;
  const state = data.programState;
  const program = data.programs.find((p) => p.id === state?.activeProgramId && isLive(p));
  // Only a session with something logged moves the plan on to the next day.
  if (state && program && workout.programId === program.id && done.exercises.some((e) => e.sets.some((x) => x.completedAt))) {
    const idx = program.days.findIndex((d) => d.id === workout.programDayId);
    const base = idx >= 0 ? { ...state, nextDayIndex: idx } : state;
    const next = advanceProgramState(base, program, t);
    await updateProgramState({ nextDayIndex: next.nextDayIndex, week: next.week });
  }
  return done;
}

/**
 * Save an edit to the active workout, unless it was finished or discarded in the meantime (in
 * another tab, on another device through sync, or by a Finish already under way). Never turns a
 * finished workout back into an active one or brings a discarded one back.
 */
export async function saveActive(workout: Workout): Promise<{ saved: Workout } | { closed: "finished" | "discarded" }> {
  const db = getDb();
  return db.transaction("rw", db.workouts, db.dirty, async () => {
    const current = await db.workouts.get(workout.id);
    if (current && current.deletedAt != null) return { closed: "discarded" as const };
    if (current && current.status !== "active") return { closed: "finished" as const };
    return { saved: await put("workouts", workout) };
  });
}

/** Discard the active workout (soft delete, so it syncs as a delete). */
export async function discardWorkout(workout: Workout): Promise<void> {
  await remove("workouts", workout.id);
}
