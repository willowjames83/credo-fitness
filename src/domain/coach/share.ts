/**
 * Share snapshots: self-contained, public copies of a workout summary or a program. A share
 * link stores one of these, never a pointer into the owner's private data, so revoking the
 * link or deleting the workout later leaves nothing reachable. Pure.
 */
import { EXERCISE_BY_ID, getExercise } from "../catalog/exercises";
import { prsForWorkout } from "../engine/prs";
import { completedWorkingSets } from "../records";
import { workoutVolumeKg } from "../selectors/activity";
import type {
  DayKey,
  DistanceUnit,
  ExperienceLevel,
  Id,
  MassUnit,
  MuscleGroup,
  Program,
  Timestamp,
  TrackingMode,
  TrainingGoal,
  UserData,
  Workout,
} from "../types";
import { dayKey, roundTo } from "../units";
import { bestSetOf, type CoachSetSummary } from "./context";

export const SHARE_SNAPSHOT_VERSION = 1;
export const SHARE_LIMITS = { exercises: 24, prs: 12, days: 7, dayExercises: 16, name: 120, text: 1_000 } as const;

export interface WorkoutShareSnapshot {
  kind: "workout";
  v: typeof SHARE_SNAPSHOT_VERSION;
  name: string;
  date: DayKey;
  startedAt: Timestamp;
  durationS: number | null;
  volumeKg: number;
  sets: number;
  prCount: number;
  /** The sharer's display units, so the public page reads like their app. */
  units: { mass: MassUnit; distance: DistanceUnit };
  exercises: Array<{ name: string; sets: number; best: CoachSetSummary | null; pr: boolean }>;
  /** `kind: "reps"` marks a rep record (accessory lifts); absent = an e1RM record. Optional (older snapshots). */
  prs: Array<{ exercise: string; massKg: number; reps: number; e1rmKg: number; kind?: "reps" }>;
}

export interface ProgramShareSnapshot {
  kind: "program";
  v: typeof SHARE_SNAPSHOT_VERSION;
  name: string;
  summary: string;
  description: string;
  goal: TrainingGoal;
  difficulty: ExperienceLevel;
  progression: Program["progression"];
  blockWeeks: number;
  units: { mass: MassUnit; distance: DistanceUnit };
  days: Array<{
    label: string;
    focus: MuscleGroup[];
    exercises: Array<{
      exerciseId: Id;
      name: string;
      tracking: TrackingMode;
      sets: number;
      repMin: number;
      repMax: number;
      restS: number;
      supersetGroup: string | null;
      notes: string | null;
    }>;
  }>;
  /** Custom exercises left out (they only exist on the sharer's devices). */
  omittedExercises: number;
}

export type ShareSnapshot = WorkoutShareSnapshot | ProgramShareSnapshot;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Snapshot of a completed workout, with its PRs. */
export function workoutShareSnapshot(
  workout: Workout,
  data: Pick<UserData, "workouts" | "benchmarkResults" | "customExercises" | "profile">,
): WorkoutShareSnapshot {
  const prs = prsForWorkout(data.workouts, workout.id, data.benchmarkResults);
  const prIds = new Set(prs.map((p) => p.exerciseId));
  const name = (id: string) => clip(getExercise(id, data.customExercises)?.name ?? "Exercise", SHARE_LIMITS.name);
  const exercises = workout.exercises
    .filter((e) => !e.skipped)
    .map((e) => {
      const done = completedWorkingSets(e);
      const def = getExercise(e.exerciseId, data.customExercises);
      return { name: name(e.exerciseId), sets: done.length, best: bestSetOf(done, def?.tracking ?? "weight_reps"), pr: prIds.has(e.exerciseId) };
    })
    .filter((e) => e.sets > 0);
  return {
    kind: "workout",
    v: SHARE_SNAPSHOT_VERSION,
    name: clip(workout.name || "Workout", SHARE_LIMITS.name),
    date: dayKey(workout.startedAt),
    startedAt: workout.startedAt,
    durationS: workout.endedAt ? Math.max(60, Math.round((workout.endedAt - workout.startedAt) / 1000)) : null,
    volumeKg: Math.round(workoutVolumeKg(workout, data.customExercises)),
    sets: exercises.reduce((a, e) => a + e.sets, 0),
    prCount: prs.length,
    units: data.profile?.units ?? { mass: "lb", distance: "mi" },
    exercises: exercises.slice(0, SHARE_LIMITS.exercises),
    prs: prs.slice(0, SHARE_LIMITS.prs).map((p) => ({
      exercise: name(p.exerciseId),
      massKg: roundTo(p.set.massKg, 1),
      reps: p.set.reps,
      e1rmKg: roundTo(p.e1rmKg, 1),
      ...(p.kind === "reps" ? { kind: "reps" as const } : {}),
    })),
  };
}

/** Snapshot of a program. Only built-in catalogue exercises travel; custom ones are counted. */
export function programShareSnapshot(
  program: Program,
  units: { mass: MassUnit; distance: DistanceUnit } = { mass: "lb", distance: "mi" },
): ProgramShareSnapshot {
  let omitted = 0;
  const days = program.days.slice(0, SHARE_LIMITS.days).map((d) => ({
    label: clip(d.label, 100),
    focus: d.focus,
    exercises: d.exercises.slice(0, SHARE_LIMITS.dayExercises).flatMap((e) => {
      const def = EXERCISE_BY_ID.get(e.exerciseId);
      if (!def) {
        omitted++;
        return [];
      }
      return [
        {
          exerciseId: e.exerciseId,
          name: def.name,
          tracking: def.tracking,
          sets: e.sets,
          repMin: e.repMin,
          repMax: e.repMax,
          restS: e.restS,
          supersetGroup: e.supersetGroup ?? null,
          notes: e.notes ? clip(e.notes, 500) : null,
        },
      ];
    }),
  }));
  return {
    kind: "program",
    v: SHARE_SNAPSHOT_VERSION,
    name: clip(program.name, SHARE_LIMITS.name),
    summary: clip(program.summary, SHARE_LIMITS.text),
    description: clip(program.description ?? "", SHARE_LIMITS.text),
    goal: program.goal,
    difficulty: program.difficulty,
    progression: program.progression,
    blockWeeks: program.blockWeeks,
    units,
    days,
    omittedExercises: omitted,
  };
}

/**
 * The viewer's own copy of a shared program (source `"custom"`). Exercises the catalogue no
 * longer knows are dropped. Not activated: the caller decides.
 */
export function programFromSnapshot(snapshot: ProgramShareSnapshot, opts: { id: Id; now: Timestamp }): Program {
  const days = snapshot.days.map((d, i) => ({
    id: `${opts.id}-d${i + 1}`,
    label: d.label,
    focus: d.focus,
    exercises: d.exercises
      .filter((e) => EXERCISE_BY_ID.has(e.exerciseId))
      .map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        restS: e.restS,
        supersetGroup: e.supersetGroup,
        ...(e.notes ? { notes: e.notes } : {}),
      })),
  }));
  return {
    id: opts.id,
    createdAt: opts.now,
    updatedAt: opts.now,
    deletedAt: null,
    name: snapshot.name,
    summary: snapshot.summary,
    description: snapshot.description,
    source: "custom",
    libraryId: null,
    goal: snapshot.goal,
    difficulty: snapshot.difficulty,
    daysPerWeek: days.length,
    days,
    progression: snapshot.progression,
    blockWeeks: snapshot.blockWeeks,
  };
}

// ───────────────────────────── codes ─────────────────────────────

/** URL-safe alphabet without look-alikes (no 0/O, 1/l/I). 56 symbols. */
export const SHARE_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** 12 symbols × log2(56) ≈ 69.7 bits: unguessable, still short. */
export const SHARE_CODE_LENGTH = 12;
export const SHARE_CODE_PATTERN = new RegExp(`^[${SHARE_CODE_ALPHABET}]{${SHARE_CODE_LENGTH}}$`);

/**
 * A share code from random bytes (pass `crypto.getRandomValues`). Rejection sampling keeps the
 * distribution uniform over the alphabet.
 */
export function shareCodeFrom(random: (bytes: Uint8Array) => Uint8Array): string {
  const n = SHARE_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < SHARE_CODE_LENGTH) {
    const bytes = random(new Uint8Array(SHARE_CODE_LENGTH * 2));
    for (const b of bytes) {
      if (b >= limit) continue;
      out += SHARE_CODE_ALPHABET[b % n];
      if (out.length === SHARE_CODE_LENGTH) break;
    }
  }
  return out;
}

export function isShareCode(code: string): boolean {
  return SHARE_CODE_PATTERN.test(code);
}
