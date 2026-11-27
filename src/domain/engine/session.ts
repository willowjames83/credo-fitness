/**
 * Turning the active program into today's session: which day is next, a ready-to-log workout
 * with rotation, recommended loads, warm-ups and deloads applied, and advancing the program
 * after a session.
 */
import { ALL_EQUIPMENT, allExercises, alternativesFor, getExercise, isAvailable } from "../catalog/exercises";
import { isLive } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import { exercisePreferences } from "../selectors/exercises";
import type {
  Equipment,
  ExerciseDefinition,
  GymProfile,
  Id,
  MassUnit,
  Profile,
  Program,
  ProgramDay,
  ProgramExercise,
  ProgramState,
  Timestamp,
  UserData,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "../types";
import { FAVORITE_RATIONALE } from "./generator";
import { rotateExercises } from "./rotation";
import { recommendedLoad, warmupSets } from "./weights";

/** Weeks `blockWeeks + 1`, `2 × (blockWeeks + 1)`, … are deload weeks. */
export function isDeloadWeek(week: number, blockWeeks: number): boolean {
  return blockWeeks > 0 && week > 0 && week % (blockWeeks + 1) === 0;
}

/** Any available exercise for the same primary muscle when no same-pattern alternative exists. */
function muscleFallback(
  def: ExerciseDefinition,
  equipment: readonly Equipment[],
  used: ReadonlySet<Id>,
  avoid: readonly Id[],
  custom: UserData["customExercises"],
): ExerciseDefinition | undefined {
  return allExercises(custom)
    .filter((e) => !used.has(e.id) && !avoid.includes(e.id) && isAvailable(e, equipment))
    .filter((e) => e.primaryMuscles.some((m) => def.primaryMuscles.includes(m)))
    .sort(
      (a, b) =>
        Number(b.compound === def.compound) - Number(a.compound === def.compound) ||
        Number(b.tracking === def.tracking) - Number(a.tracking === def.tracking) ||
        a.name.localeCompare(b.name),
    )[0];
}

/** Deload volume: −40% sets, at least one. */
export const DELOAD_VOLUME = 0.6;

export interface NextSession {
  program: Program;
  day: ProgramDay;
  dayIndex: number;
  week: number;
  isDeload: boolean;
}

/** The active program's next day, or null when there is no active program. */
export function nextSession(data: Pick<UserData, "programs" | "programState">, asOf: Timestamp): NextSession | null {
  void asOf; // the next day is positional; asOf is accepted for API symmetry and future scheduling
  const state = data.programState;
  if (!state?.activeProgramId) return null;
  const program = data.programs.find((p) => p.id === state.activeProgramId && isLive(p));
  if (!program || program.days.length === 0) return null;
  const dayIndex = ((state.nextDayIndex % program.days.length) + program.days.length) % program.days.length;
  const day = program.days[dayIndex]!;
  const week = Math.max(1, state.week);
  return { program, day, dayIndex, week, isDeload: isDeloadWeek(week, program.blockWeeks) };
}

/** After a completed session: next day, and a new week after a full cycle. */
export function advanceProgramState(state: ProgramState, program: Program, now?: Timestamp): ProgramState {
  const len = Math.max(1, program.days.length);
  const next = state.nextDayIndex + 1;
  const wraps = next >= len;
  return {
    ...state,
    nextDayIndex: wraps ? 0 : next,
    week: wraps ? Math.max(1, state.week) + 1 : Math.max(1, state.week),
    updatedAt: now ?? state.updatedAt,
  };
}

const FALLBACK_PROFILE: Pick<Profile, "sex" | "experience" | "goal" | "birthYear"> = {
  sex: "male",
  experience: "beginner",
  goal: "general_fitness",
  birthYear: 1985,
};

export interface BuildWorkoutOptions {
  programDay: ProgramDay;
  /** Program the day belongs to (defaults to the active program when it contains the day). */
  program?: Program | null;
  /** Program week (defaults to the program state's week). */
  week?: number;
  /** Override the deload decision (defaults from week and `blockWeeks`). */
  isDeload?: boolean;
  /** Gym to train in (defaults to the active gym profile, else everything). */
  gym?: GymProfile | null;
  now: Timestamp;
  newId: () => Id;
}

function resolveEquipment(data: Pick<UserData, "gymProfiles" | "preferences">, gym?: GymProfile | null): readonly Equipment[] {
  if (gym) return gym.equipment;
  const active = data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId && isLive(g));
  return active?.equipment ?? ALL_EQUIPMENT;
}

interface Ctx {
  data: UserData;
  now: Timestamp;
  unit: MassUnit;
  bodyMassKg: number;
  profile: Pick<Profile, "sex" | "experience" | "goal" | "birthYear">;
  newId: () => Id;
}

function makeSets(
  def: ExerciseDefinition | undefined,
  target: WorkoutExercise["target"],
  workingKg: number,
  warmups: Array<{ massKg: number; reps: number }>,
  newId: () => Id,
): WorkoutSet[] {
  const out: WorkoutSet[] = warmups.map((w) => ({ id: newId(), kind: "warmup", massKg: w.massKg, reps: w.reps, completedAt: null }));
  for (let i = 0; i < target.sets; i++) {
    const s: WorkoutSet = { id: newId(), kind: "working", massKg: workingKg, completedAt: null };
    if (def?.tracking === "duration") s.durationS = target.repMin;
    else if (def?.tracking === "carry") s.distanceM = target.repMin;
    else s.reps = target.repMin;
    out.push(s);
  }
  return out;
}

function buildExercise(
  ctx: Ctx,
  exerciseId: Id,
  target: WorkoutExercise["target"],
  opts: { warmup: boolean; favorite: boolean; prefix?: string; supersetGroup?: string | null; notes?: string },
): WorkoutExercise {
  const def = getExercise(exerciseId, ctx.data.customExercises);
  let recommendedKg: number | null = null;
  const parts: string[] = [];
  if (opts.prefix) parts.push(opts.prefix);
  if (opts.favorite) parts.push(`${FAVORITE_RATIONALE}.`);
  let warmups: Array<{ massKg: number; reps: number }> = [];
  if (def) {
    const rec = recommendedLoad(def, {
      workouts: ctx.data.workouts,
      benchmarks: ctx.data.benchmarkResults,
      profile: ctx.profile,
      bodyMassKg: ctx.bodyMassKg,
      asOf: ctx.now,
      unit: ctx.unit,
      target: { repMin: target.repMin, repMax: target.repMax },
      custom: ctx.data.customExercises,
    });
    recommendedKg = rec.massKg;
    parts.push(rec.rationale);
    if (opts.warmup) warmups = warmupSets(rec.massKg, def, ctx.unit);
  }
  const we: WorkoutExercise = {
    id: ctx.newId(),
    exerciseId,
    target,
    recommendedKg,
    rationale: parts.join(" ") || null,
    supersetGroup: opts.supersetGroup ?? null,
    sets: makeSets(def, target, recommendedKg ?? 0, warmups, ctx.newId),
    rir: null,
  };
  if (opts.notes) we.notes = opts.notes;
  return we;
}

/**
 * A ready-to-log workout (status "active") for a program day: rotation and favourites applied,
 * unavailable exercises swapped for an available alternative, recommended loads with
 * rationale, warm-up sets for the first two loaded compounds, and −40% sets in deload weeks.
 */
export function buildWorkout(data: UserData, opts: BuildWorkoutOptions): Workout {
  const state = data.programState;
  const program =
    opts.program ??
    data.programs.find((p) => p.id === state?.activeProgramId && p.days.some((d) => d.id === opts.programDay.id)) ??
    null;
  const week = Math.max(1, opts.week ?? state?.week ?? 1);
  const deload = opts.isDeload ?? (program ? isDeloadWeek(week, program.blockWeeks) : false);
  const equipment = resolveEquipment(data, opts.gym);
  const prefs = exercisePreferences(data, opts.now);
  const unit = data.profile?.units.mass ?? "kg";
  const ctx: Ctx = {
    data,
    now: opts.now,
    unit,
    bodyMassKg: currentBodyMassKg(data, opts.now),
    profile: data.profile ?? FALLBACK_PROFILE,
    newId: opts.newId,
  };

  const slots = rotateExercises(opts.programDay, {
    week,
    variety: data.preferences?.variety ?? "medium",
    equipment,
    excludeMuscles: data.preferences?.excludeMuscles,
    custom: data.customExercises,
    exercisePrefs: prefs,
  });

  const used = new Set(slots.map((s) => s.exerciseId));
  let compoundsWarmed = 0;
  const exercises = opts.programDay.exercises.map((pe: ProgramExercise, i) => {
    const slot = slots[i]!;
    let exerciseId = slot.exerciseId;
    let favorite = slot.favorite;
    let prefix: string | undefined;
    let def = getExercise(exerciseId, data.customExercises);
    if (def && !isAvailable(def, equipment)) {
      const alt = alternativesFor(def, {
        equipment,
        exclude: [...used],
        avoid: prefs.avoid,
        favorites: prefs.favorites,
        custom: data.customExercises,
        limit: 1,
      })[0] ?? muscleFallback(def, equipment, used, prefs.avoid, data.customExercises);
      if (alt) {
        prefix = `${alt.name} instead of ${def.name} (not available here).`;
        used.add(alt.id);
        exerciseId = alt.id;
        favorite = prefs.favorites.includes(alt.id);
        def = alt;
      }
    } else if (slot.rotated && !favorite && def) {
      const orig = getExercise(slot.originalExerciseId, data.customExercises);
      prefix = `Rotated in for ${orig?.name ?? slot.originalExerciseId} this block.`;
    }
    const sets = deload ? Math.max(1, Math.round(pe.sets * DELOAD_VOLUME)) : pe.sets;
    const target = { sets, repMin: pe.repMin, repMax: pe.repMax, restS: pe.restS };
    const warmup = !!def && def.compound && def.tracking === "weight_reps" && compoundsWarmed < 2;
    if (warmup) compoundsWarmed++;
    const notes = [pe.notes, deload ? "Deload week: fewer sets, same loads — leave reps in the tank." : null].filter(Boolean).join(" ");
    return buildExercise(ctx, exerciseId, target, {
      warmup,
      favorite,
      prefix,
      supersetGroup: pe.supersetGroup ?? null,
      notes: notes || undefined,
    });
  });

  return {
    id: opts.newId(),
    createdAt: opts.now,
    updatedAt: opts.now,
    deletedAt: null,
    status: "active",
    kind: "strength",
    name: deload ? `${opts.programDay.label} · Deload` : opts.programDay.label,
    startedAt: opts.now,
    endedAt: null,
    programId: program?.id ?? null,
    programDayId: opts.programDay.id,
    programWeek: week,
    gymProfileId: opts.gym?.id ?? data.preferences?.activeGymProfileId ?? null,
    bodyMassKg: ctx.bodyMassKg,
    warmupDone: false,
    exercises,
  };
}

/**
 * Replace one exercise in a workout with another: same prescription, fresh sets and a new
 * recommended load. Sets logged for the replaced exercise are discarded.
 */
export function swapExercise(
  workout: Workout,
  workoutExerciseId: Id,
  newExerciseId: Id,
  ctx: { data: UserData; now: Timestamp; newId: () => Id },
): Workout {
  const idx = workout.exercises.findIndex((e) => e.id === workoutExerciseId);
  if (idx < 0) return workout;
  const old = workout.exercises[idx]!;
  const prefs = exercisePreferences(ctx.data, ctx.now);
  const oldName = getExercise(old.exerciseId, ctx.data.customExercises)?.name ?? old.exerciseId;
  const hadWarmups = old.sets.some((s) => s.kind === "warmup");
  const def = getExercise(newExerciseId, ctx.data.customExercises);
  const c: Ctx = {
    data: ctx.data,
    now: ctx.now,
    unit: ctx.data.profile?.units.mass ?? "kg",
    bodyMassKg: workout.bodyMassKg || currentBodyMassKg(ctx.data, ctx.now),
    profile: ctx.data.profile ?? FALLBACK_PROFILE,
    newId: ctx.newId,
  };
  const replacement = buildExercise(c, newExerciseId, { ...old.target }, {
    warmup: hadWarmups && !!def?.compound && def.tracking === "weight_reps",
    favorite: prefs.favorites.includes(newExerciseId),
    prefix: `Swapped in for ${oldName}.`,
    supersetGroup: old.supersetGroup ?? null,
    notes: old.notes,
  });
  const exercises = [...workout.exercises];
  exercises[idx] = replacement;
  return { ...workout, exercises, updatedAt: ctx.now };
}

type Prescribed = Pick<ProgramExercise, "exerciseId" | "sets" | "repMin" | "repMax" | "restS" | "supersetGroup">;

function isWorkoutExercise(e: Prescribed | WorkoutExercise): e is WorkoutExercise {
  return "target" in e;
}

/**
 * Estimated session length in minutes: work time per set (≈ 4 s per rep, holds and carries at
 * their target), rest between sets (superset partners share one rest), and ~1 minute of setup
 * per exercise.
 */
export function estimateDurationMin(
  exercises: ReadonlyArray<Prescribed | WorkoutExercise>,
  custom?: UserData["customExercises"],
): number {
  let seconds = 0;
  const list = exercises.map((e) => {
    if (isWorkoutExercise(e)) {
      return {
        exerciseId: e.exerciseId,
        sets: Math.max(e.sets.length, 1),
        repMin: e.target.repMin,
        repMax: e.target.repMax,
        restS: e.target.restS,
        supersetGroup: e.supersetGroup ?? null,
        skipped: e.skipped === true,
      };
    }
    return { ...e, supersetGroup: e.supersetGroup ?? null, skipped: false };
  });
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    if (e.skipped) continue;
    const def = getExercise(e.exerciseId, custom);
    const mid = (e.repMin + e.repMax) / 2;
    let work: number;
    if (def?.tracking === "duration") work = mid;
    else if (def?.tracking === "carry") work = mid * 1.2; // ~1.2 s per metre with load
    else work = mid * 4;
    if (def?.perSide) work *= 2;
    const nextSameGroup = e.supersetGroup != null && list[i + 1]?.supersetGroup === e.supersetGroup;
    const rest = nextSameGroup ? 15 : e.restS;
    seconds += e.sets * work + Math.max(0, e.sets - (nextSameGroup ? 0 : 1)) * rest + 60;
  }
  return Math.max(1, Math.round(seconds / 60));
}
