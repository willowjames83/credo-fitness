/**
 * Turning the active program into today's session: which day is next (with the block, deload
 * and layoff state derived from the log and the calendar), a ready-to-log workout with rotation,
 * per-set targets, warm-ups, deloads and readiness applied, and advancing the program after a
 * session.
 */
import { ALL_EQUIPMENT, allExercises, alternativesFor, getExercise, isAvailable, type AlternativesOptions } from "../catalog/exercises";
import { isLive } from "../records";
import { currentBodyMassKg } from "../selectors/current";
import { exercisePreferences } from "../selectors/exercises";
import type {
  Equipment,
  ExerciseDefinition,
  ExerciseRole,
  GymProfile,
  Id,
  MassUnit,
  Profile,
  Program,
  ProgramDay,
  ProgramExercise,
  ProgramState,
  ProgressionMode,
  Readiness,
  Timestamp,
  TrainingEmphasis,
  UserData,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "../types";
import { ageFrom, roundLoadKg } from "../units";
import { DELOAD_SET_FACTOR, deloadStatus, isScheduledDeloadWeek, layoffState, positionFromWeek, type BlockPosition, type DeloadStatus, type LayoffState } from "./block";
import { FAVORITE_RATIONALE } from "./generator";
import { BRIEF_MAX, recommendSets, withNote, type SetsRecommendation } from "./progression";
import { regionOf } from "./recovery";
import { isMetcon, metconNote, metconSwaps, metconTarget } from "./metcon";
import { emphasisForGoal, inferRole, isCardio, suitsRole } from "./roles";
import { rotateExercises } from "./rotation";
import { estimateSessionMinutes } from "./time";
import { warmupSets } from "./weights";

/** First engine's positional rule (weeks `blockWeeks + 1`, `2 × (blockWeeks + 1)`, …). */
export function isDeloadWeek(week: number, blockWeeks: number): boolean {
  return isScheduledDeloadWeek(week, blockWeeks);
}

/** Deload volume: about half the sets (§3.5). */
export const DELOAD_VOLUME = DELOAD_SET_FACTOR;

/** Low readiness removes at most this share of the session's working sets (accessories first). */
export const LOW_READINESS_MAX_SET_CUT = 0.25;
/** Only exercises with at least this many working sets lose one on a low-readiness day. */
export const LOW_READINESS_MIN_SETS = 3;
const LOW_READINESS_ORDER: readonly ExerciseRole[] = ["accessory", "core", "carry", "secondary", "main"];
const LOW_READINESS_NOTE = "One set fewer today.";
const LOW_READINESS_ROUND_NOTE = "One round fewer today.";

/**
 * The low-readiness set cut for a whole session: one round off a metcon with 3 or more (all of its
 * movements, so the rounds stay whole), then one working set off exercises with 3 or more
 * still to do, accessories first (then core, carries, secondary, main lifts; later exercises
 * first within a role), never more than ~25% of the session's working sets. Primers and power
 * work keep their sets. Exercises already started are untouched. Returns the trimmed exercises.
 */
export function lowReadinessTrim(exercises: readonly WorkoutExercise[], custom?: UserData["customExercises"]): WorkoutExercise[] {
  const roleOf = (e: WorkoutExercise, i: number): ExerciseRole =>
    e.role ?? inferRole(exercises.map((x) => ({ exerciseId: x.exerciseId, sets: x.target.sets, repMin: x.target.repMin, repMax: x.target.repMax, restS: x.target.restS })), i, custom);
  const working = (e: WorkoutExercise) => e.sets.filter((s) => s.kind === "working");
  const live = exercises.map((e, i) => ({ e, i, role: roleOf(e, i) })).filter((x) => !x.e.skipped && x.role !== "primer" && x.role !== "power");
  const total = live.reduce((a, x) => a + working(x.e).length, 0);
  let budget = Math.floor(total * LOW_READINESS_MAX_SET_CUT);
  const eligible = live
    .filter((x) => working(x.e).length >= LOW_READINESS_MIN_SETS && !x.e.sets.some((s) => s.completedAt) && LOW_READINESS_ORDER.includes(x.role))
    .sort((a, b) => LOW_READINESS_ORDER.indexOf(a.role) - LOW_READINESS_ORDER.indexOf(b.role) || b.i - a.i);
  const drop = new Set<number>();
  const round = live.filter((x) => isMetcon(x));
  if (round.length > 0 && round.length <= budget && round.every((x) => working(x.e).length >= LOW_READINESS_MIN_SETS && !x.e.sets.some((s) => s.completedAt))) {
    for (const x of round) drop.add(x.i);
    budget -= round.length;
  }
  for (const x of eligible) {
    if (budget <= 0) break;
    drop.add(x.i);
    budget--;
  }
  return exercises.map((e, i) => {
    if (!drop.has(i)) return e;
    const w = working(e);
    const lastId = w[w.length - 1]!.id;
    const sets = e.sets.filter((s) => s.id !== lastId);
    return { ...e, sets, target: { ...e.target, sets: w.length - 1 }, rationale: [e.rationale, isMetcon(e) ? LOW_READINESS_ROUND_NOTE : LOW_READINESS_NOTE].filter(Boolean).join(" "), rationaleShort: withNote(e.rationaleShort, isMetcon(e) ? "one round fewer" : "one set fewer") };
  });
}

/** Any available exercise for the same primary muscle when no same-pattern alternative exists. */
function muscleFallback(
  def: ExerciseDefinition,
  equipment: readonly Equipment[],
  used: ReadonlySet<Id>,
  avoid: readonly Id[],
  custom: UserData["customExercises"],
  role?: ExerciseRole,
): ExerciseDefinition | undefined {
  return allExercises(custom)
    .filter((e) => !used.has(e.id) && !avoid.includes(e.id) && isAvailable(e, equipment) && suitsRole(e, role))
    .filter((e) => e.primaryMuscles.some((m) => def.primaryMuscles.includes(m)))
    .sort(
      (a, b) =>
        Number(b.compound === def.compound) - Number(a.compound === def.compound) ||
        Number(b.tracking === def.tracking) - Number(a.tracking === def.tracking) ||
        a.name.localeCompare(b.name),
    )[0];
}

export interface NextSession {
  program: Program;
  day: ProgramDay;
  dayIndex: number;
  week: number;
  /** The next session is a deload (scheduled after six training weeks, or brought forward). */
  isDeload: boolean;
  /** Block position, deload state and the reason for it, derived from the log and the calendar. */
  deload: DeloadStatus;
  /** Days since the last strength session and what the engine does about it. */
  layoff: LayoffState;
}

type SessionData = Pick<UserData, "programs" | "programState"> & Partial<Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences">>;

/** The active program's next day, or null when there is no active program. Uses `asOf` for layoffs and deloads. */
export function nextSession(data: SessionData, asOf: Timestamp): NextSession | null {
  const state = data.programState;
  if (!state?.activeProgramId) return null;
  const program = data.programs.find((p) => p.id === state.activeProgramId && isLive(p));
  if (!program || program.days.length === 0) return null;
  const dayIndex = ((state.nextDayIndex % program.days.length) + program.days.length) % program.days.length;
  const day = program.days[dayIndex]!;
  const week = Math.max(1, state.week);
  const full = { workouts: [], customExercises: [], profile: null, preferences: null, ...data };
  const deload = deloadStatus(full, program, asOf);
  const layoff = layoffState(full.workouts, asOf, program.days.length);
  return { program, day, dayIndex, week, isDeload: deload.isDeload, deload, layoff };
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
  /** Override the deload decision (defaults to `deloadStatus` for the program as of `now`). */
  isDeload?: boolean;
  /** Readiness check-in: "low" trims the session (`lowReadinessTrim`) and adds a rep in reserve. */
  readiness?: Readiness | null;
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

/** The plan's rep range for an exercise on each plan day it is on, by plan day id. */
export function dayRangesFor(programs: readonly Program[], exerciseId: Id): Map<Id, { repMin: number; repMax: number }> {
  const out = new Map<Id, { repMin: number; repMax: number }>();
  for (const p of programs) {
    if (!isLive(p)) continue;
    for (const d of p.days) for (const e of d.exercises) if (e.exerciseId === exerciseId) out.set(d.id, { repMin: e.repMin, repMax: e.repMax });
  }
  return out;
}

interface Ctx {
  data: UserData;
  now: Timestamp;
  unit: MassUnit;
  bodyMassKg: number;
  profile: Pick<Profile, "sex" | "experience" | "goal" | "birthYear">;
  newId: () => Id;
  equipment: readonly Equipment[];
  emphasis: TrainingEmphasis;
  position: BlockPosition | null;
  deload: boolean;
  layoff: LayoffState | null;
  lowReadiness: boolean;
  avoid: readonly Id[];
  used: Set<Id>;
  warmedRegions: Set<string>;
  /** The plan day being built (a lift on two days progresses each day from its own sessions). */
  programDayId?: Id | null;
}

function makeSets(def: ExerciseDefinition | undefined, role: ExerciseRole | null | undefined, rec: SetsRecommendation, warmups: Array<{ massKg: number; reps: number }>, newId: () => Id): WorkoutSet[] {
  const out: WorkoutSet[] = warmups.map((w) => ({ id: newId(), kind: "warmup", massKg: w.massKg, reps: w.reps, completedAt: null }));
  for (const t of rec.sets) {
    const s: WorkoutSet = { id: newId(), kind: "working", massKg: t.massKg, completedAt: null, targetReps: t.reps, targetRir: t.rir };
    // Reps in reserve mean nothing on a run, and nobody counts them mid-round.
    if (role === "metcon" || (def && isCardio(def))) delete s.targetRir;
    if (def?.tracking === "duration") s.durationS = t.reps;
    else if (def?.tracking === "carry") s.distanceM = t.reps;
    else s.reps = t.reps;
    out.push(s);
  }
  return out;
}

interface ExerciseSpec {
  exerciseId: Id;
  sets: number;
  repMin: number;
  repMax: number;
  restS: number;
  role: ExerciseRole;
  progression: ProgressionMode | null;
  targetRir: number | null;
  warmup: boolean;
  favorite: boolean;
  prefix?: string;
  supersetGroup?: string | null;
  notes?: string;
}

function buildExercise(ctx: Ctx, spec: ExerciseSpec): WorkoutExercise {
  let def = getExercise(spec.exerciseId, ctx.data.customExercises);
  const parts: string[] = [];
  if (spec.prefix) parts.push(spec.prefix);
  if (spec.favorite) parts.push(`${FAVORITE_RATIONALE}.`);
  let warmups: Array<{ massKg: number; reps: number }> = [];
  let rec: SetsRecommendation | null = null;
  let brief: string | null = null;
  const age = ageFrom(ctx.profile.birthYear, ctx.now);
  if (def) {
    const run = (d: ExerciseDefinition, progression: ProgressionMode | null) =>
      recommendSets(d, {
        workouts: ctx.data.workouts,
        benchmarks: ctx.data.benchmarkResults,
        profile: ctx.profile,
        bodyMassKg: ctx.bodyMassKg,
        asOf: ctx.now,
        unit: ctx.unit,
        target: { repMin: spec.repMin, repMax: spec.repMax },
        custom: ctx.data.customExercises,
        role: spec.role,
        progression,
        emphasis: ctx.emphasis,
        sets: spec.sets,
        position: ctx.position,
        deload: ctx.deload,
        layoff: ctx.layoff,
        lowReadiness: ctx.lowReadiness,
        targetRir: spec.targetRir,
        programDayId: ctx.programDayId ?? null,
        dayRanges: dayRangesFor(ctx.data.programs, d.id),
        equipment: ctx.equipment,
        usedIds: ctx.used,
        avoid: ctx.avoid,
      });
    rec = run(def, spec.progression);
    if (rec.stall?.action === "rotate" && rec.stall.rotateTo) {
      const alt = getExercise(rec.stall.rotateTo, ctx.data.customExercises);
      if (alt) {
        parts.push(rec.stall.detail);
        brief = `Rotated in: ${rec.stall.detail.split(" → ")[0]}`;
        ctx.used.add(alt.id);
        def = alt;
        rec = run(alt, null);
      }
    } else if (rec.exerciseId !== def.id) {
      const moved = getExercise(rec.exerciseId, ctx.data.customExercises);
      if (moved) {
        ctx.used.add(moved.id);
        def = moved;
      }
    }
    parts.push(rec.rationale);
    brief = brief && brief.length <= BRIEF_MAX ? brief : rec.brief;
    const region = regionOf(def.primaryMuscles[0] ?? "core");
    const wantsWarmup = spec.warmup && def.compound && def.tracking === "weight_reps" && !ctx.warmedRegions.has(region) && (rec.massKg ?? 0) > 0;
    if (wantsWarmup) {
      warmups = warmupSets(rec.massKg, def, ctx.unit, { bodyMassKg: ctx.bodyMassKg, age });
      if (warmups.length > 0) ctx.warmedRegions.add(region);
    }
  }
  const target = rec
    ? // A range widened before a big load step still shows the plan's range; the set targets go past it.
      { sets: rec.sets.length, repMin: rec.repRange.repMin, repMax: rec.widened ? spec.repMax : rec.repRange.repMax, restS: spec.restS }
    : { sets: spec.sets, repMin: spec.repMin, repMax: spec.repMax, restS: spec.restS };
  const we: WorkoutExercise = {
    id: ctx.newId(),
    exerciseId: def?.id ?? spec.exerciseId,
    target,
    recommendedKg: rec?.massKg ?? null,
    rationale: parts.join(" ") || null,
    rationaleShort: brief,
    supersetGroup: spec.supersetGroup ?? null,
    sets: rec
      ? makeSets(def, spec.role, rec, warmups, ctx.newId)
      : Array.from({ length: spec.sets }, () => ({ id: ctx.newId(), kind: "working" as const, massKg: 0, reps: spec.repMin, completedAt: null })),
    rir: null,
    role: spec.role,
    progression: rec?.mode ?? spec.progression ?? null,
  };
  if (spec.notes) we.notes = spec.notes;
  return we;
}

function ctxFor(data: UserData, now: Timestamp, newId: () => Id, extra: Partial<Ctx> & { equipment: readonly Equipment[] }): Ctx {
  const profile = data.profile ?? FALLBACK_PROFILE;
  const prefs = exercisePreferences(data, now);
  return {
    data,
    now,
    unit: data.profile?.units.mass ?? "kg",
    bodyMassKg: currentBodyMassKg(data, now),
    profile,
    newId,
    emphasis: data.preferences?.emphasis ?? emphasisForGoal(profile.goal),
    position: null,
    deload: false,
    layoff: null,
    lowReadiness: false,
    avoid: prefs.avoid,
    used: new Set(),
    warmedRegions: new Set(),
    ...extra,
  };
}

/**
 * A ready-to-log workout (status "active") for a program day: rotation and favourites applied,
 * unavailable exercises swapped for an available alternative, per-set targets (load, reps, RIR)
 * from each exercise's progression mode with a one-line reason, ladder moves and stall
 * responses, warm-up ramps for the first loaded compound of each body region, and the deload,
 * layoff and readiness adjustments. Stamps `Workout.isDeload` and `Workout.readiness`.
 */
export function buildWorkout(data: UserData, opts: BuildWorkoutOptions): Workout {
  const state = data.programState;
  const program =
    opts.program ??
    data.programs.find((p) => p.id === state?.activeProgramId && p.days.some((d) => d.id === opts.programDay.id)) ??
    null;
  const week = Math.max(1, opts.week ?? state?.week ?? 1);
  const status = program ? deloadStatus(data, program, opts.now) : null;
  const deload = opts.isDeload ?? status?.isDeload ?? false;
  const equipment = resolveEquipment(data, opts.gym);
  const prefs = exercisePreferences(data, opts.now);
  const layoff = layoffState(data.workouts, opts.now, program?.days.length ?? 3);
  const position = status?.position ?? (program ? positionFromWeek(week, program.blockWeeks) : null);
  const ctx = ctxFor(data, opts.now, opts.newId, {
    equipment,
    position: deload && position ? { ...position, isDeloadWeek: true } : position,
    deload,
    layoff: layoff.tier === "none" ? null : layoff,
    lowReadiness: opts.readiness === "low",
  });
  ctx.programDayId = opts.programDay.id;

  const slots = rotateExercises(opts.programDay, {
    week,
    variety: data.preferences?.variety ?? "medium",
    // A rotated-in exercise is never above the lifter's level (no Nordic curls for an intermediate).
    maxDifficulty: data.profile?.experience,
    equipment,
    excludeMuscles: data.preferences?.excludeMuscles,
    custom: data.customExercises,
    exercisePrefs: prefs,
  });

  // Main lifts never rotate (only accessories and secondary work do): progression needs continuity.
  opts.programDay.exercises.forEach((pe, i) => {
    const slot = slots[i]!;
    const role = pe.role ?? inferRole(opts.programDay.exercises, i, data.customExercises);
    if (role === "main" && slot.rotated && !slot.favorite) slots[i] = { ...slot, exerciseId: slot.originalExerciseId, rotated: false };
  });
  for (const s of slots) ctx.used.add(s.exerciseId);
  const exercises = opts.programDay.exercises.map((pe: ProgramExercise, i) => {
    const slot = slots[i]!;
    let exerciseId = slot.exerciseId;
    let favorite = slot.favorite;
    let prefix: string | undefined;
    let def = getExercise(exerciseId, data.customExercises);
    let range = { repMin: pe.repMin, repMax: pe.repMax };
    let note = pe.notes;
    const role = pe.role ?? inferRole(opts.programDay.exercises, i, data.customExercises);
    if (def && !isAvailable(def, equipment)) {
      const alt =
        (role === "metcon" ? metconSwaps(def.id, (d) => isAvailable(d, equipment) && !ctx.used.has(d.id) && !prefs.avoid.includes(d.id))[0] : undefined) ??
        alternativesFor(def, { equipment, exclude: [...ctx.used], avoid: prefs.avoid, favorites: prefs.favorites, custom: data.customExercises, limit: 6 }).find((a) =>
          suitsRole(a, role),
        ) ?? muscleFallback(def, equipment, ctx.used, prefs.avoid, data.customExercises, role);
      if (alt) {
        prefix = `${alt.name} instead of ${def.name} (not available here).`;
        ctx.used.add(alt.id);
        if (role === "metcon") {
          range = metconTarget(alt, pe);
          note = metconNote(alt, pe.exerciseId);
        }
        exerciseId = alt.id;
        favorite = prefs.favorites.includes(alt.id);
        def = alt;
      }
    } else if (slot.rotated && !favorite && def) {
      const orig = getExercise(slot.originalExerciseId, data.customExercises);
      prefix = `Rotated in for ${orig?.name ?? slot.originalExerciseId} this block.`;
    }
    const same = exerciseId === pe.exerciseId;
    const notes = [note, deload ? "Deload week: about half the sets at ~90% loads — leave 4+ reps in the tank." : null].filter(Boolean).join(" ");
    return buildExercise(ctx, {
      exerciseId,
      sets: pe.sets,
      ...range,
      restS: pe.restS,
      role,
      progression: same ? (pe.progression ?? null) : null,
      targetRir: pe.targetRir ?? null,
      warmup: role === "main" || role === "secondary",
      favorite,
      prefix,
      supersetGroup: pe.supersetGroup ?? null,
      notes: notes || undefined,
    });
  });

  const w: Workout = {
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
    isDeload: deload,
    exercises: ctx.lowReadiness && !deload ? lowReadinessTrim(exercises, data.customExercises) : exercises,
  };
  if (opts.readiness) w.readiness = opts.readiness;
  return w;
}

/**
 * Apply a readiness check-in to a freshly built (not yet started) workout. "low": one more rep
 * in reserve on every working set — the load drops by one rep's worth of Epley (~3%), or the
 * rep target drops by one when the plates cannot go lighter — and the session-level set cut of
 * `lowReadinessTrim` (one set off exercises with 3+ sets, accessories first, at most ~25% of
 * the session's working sets). "great" and "normal" change nothing (never push load up on a
 * feeling). Exercises already started are untouched. To undo "low", rebuild with `buildWorkout`.
 */
export function applyReadiness(workout: Workout, readiness: Readiness, opts: { data: Pick<UserData, "customExercises" | "profile">; now?: Timestamp }): Workout {
  if (readiness !== "low" || workout.readiness === "low") return { ...workout, readiness, updatedAt: opts.now ?? workout.updatedAt };
  const unit = opts.data.profile?.units.mass ?? "kg";
  const exercises = workout.exercises.map((e) => {
    // A metcon eases off by the round (`lowReadinessTrim`), at whatever pace today allows.
    if (e.skipped || isMetcon(e) || e.sets.some((s) => s.completedAt)) return e;
    const def = getExercise(e.exerciseId, opts.data.customExercises);
    const sets = e.sets.map((s) => {
      if (s.kind !== "working") return s;
      const rir = (s.targetRir ?? 2) + 1;
      const reps = s.targetReps ?? s.reps ?? e.target.repMin;
      if (s.massKg > 0 && def) {
        const lighter = roundLoadKg(s.massKg * ((1 + (reps + rir - 1) / 30) / (1 + (reps + rir) / 30)), def, unit, "down");
        if (lighter < s.massKg - 1e-6 && lighter > 0) return { ...s, massKg: lighter, targetRir: rir };
      }
      if (def && isCardio(def)) return s;
      if (def?.tracking === "duration" || def?.tracking === "carry") return { ...s, targetRir: rir };
      const r = Math.max(1, reps - 1);
      return { ...s, reps: s.reps != null ? r : s.reps, targetReps: r, targetRir: rir };
    });
    return { ...e, sets, rationale: [e.rationale, "Run down today: an extra rep in reserve."].filter(Boolean).join(" "), rationaleShort: withNote(e.rationaleShort, "eased today"), recommendedKg: sets.find((s) => s.kind === "working")?.massKg ?? e.recommendedKg };
  });
  return { ...workout, readiness, exercises: workout.isDeload ? exercises : lowReadinessTrim(exercises, opts.data.customExercises), updatedAt: opts.now ?? workout.updatedAt };
}

/**
 * Replace one exercise in a workout with another: same prescription, fresh sets and new
 * per-set targets. Sets logged for the replaced exercise are discarded.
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
  const c = ctxFor(ctx.data, ctx.now, ctx.newId, {
    equipment: resolveEquipment(ctx.data),
    bodyMassKg: workout.bodyMassKg || currentBodyMassKg(ctx.data, ctx.now),
    deload: workout.isDeload === true,
    lowReadiness: workout.readiness === "low",
  });
  for (const e of workout.exercises) if (e.id !== old.id) c.used.add(e.exerciseId);
  const newDef = getExercise(newExerciseId, ctx.data.customExercises);
  const role = old.role ?? (newDef?.compound ? "secondary" : "accessory");
  const range = role === "metcon" && newDef ? metconTarget(newDef, { exerciseId: old.exerciseId, repMin: old.target.repMin, repMax: old.target.repMax }) : { repMin: old.target.repMin, repMax: old.target.repMax };
  const replacement = buildExercise(c, {
    exerciseId: newExerciseId,
    sets: old.target.sets,
    ...range,
    restS: old.target.restS,
    role,
    progression: null,
    targetRir: null,
    warmup: hadWarmups,
    favorite: prefs.favorites.includes(newExerciseId),
    prefix: `Swapped in for ${oldName}.`,
    supersetGroup: old.supersetGroup ?? null,
    notes: role === "metcon" && newDef ? metconNote(newDef, old.exerciseId) : old.notes,
  });
  // A swap keeps the prescription shape.
  replacement.target = { ...old.target, repMin: replacement.target.repMin, repMax: replacement.target.repMax, sets: replacement.target.sets };
  if (replacement.target.repMin === old.target.repMin && replacement.target.repMax === old.target.repMax) replacement.target = { ...old.target, sets: replacement.target.sets };
  const exercises = [...workout.exercises];
  exercises[idx] = replacement;
  return { ...workout, exercises, updatedAt: ctx.now };
}

/**
 * What to offer in an exercise's place, best first: same-pattern alternatives, and in a metcon the
 * station's own stand-ins ahead of them (a sled push swaps for squats, not for another carry).
 */
export function swapsFor(exercise: Pick<WorkoutExercise, "role">, def: ExerciseDefinition, opts: AlternativesOptions = {}): ExerciseDefinition[] {
  const same = alternativesFor(def, opts);
  if (!isMetcon(exercise)) return same;
  const out = new Set([...(opts.exclude ?? []), ...(opts.avoid ?? [])]);
  const first = metconSwaps(def.id, (d) => !out.has(d.id) && (!opts.equipment || isAvailable(d, opts.equipment)) && !d.primaryMuscles.some((m) => (opts.excludeMuscles ?? []).includes(m)));
  const all = [...first, ...same.filter((d) => !first.includes(d))];
  return opts.limit ? all.slice(0, opts.limit) : all;
}

type Prescribed = Pick<ProgramExercise, "exerciseId" | "sets" | "repMin" | "repMax" | "restS" | "supersetGroup"> & Partial<ProgramExercise>;

/**
 * Estimated session length in minutes for program exercises or a built workout — delegates to
 * the time model (`estimateSessionMinutes`), so every screen shows the same number.
 */
export function estimateDurationMin(exercises: ReadonlyArray<Prescribed | WorkoutExercise>, custom?: UserData["customExercises"]): number {
  return estimateSessionMinutes(exercises as ReadonlyArray<ProgramExercise | WorkoutExercise>, { custom });
}
