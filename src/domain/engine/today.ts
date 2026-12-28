/**
 * Changing today's session (PROGRAMMING.md §3.7): the session you actually have time and kit for.
 *
 *  - `fitWorkoutToTime` trims a built workout to the minutes available by role priority (sets
 *    before exercises, accessories before secondary lifts) and keeps every main lift, with at
 *    least two sets. Supersets stay valid.
 *  - `autoFocus` picks a focus from this week's logged volume and muscle recovery: the half of
 *    the body that is short this week and recovered, else full body.
 *  - `focusDay` builds a one-off day for a focus (full body, upper, lower, push, pull; a metcon
 *    comes from `metcon.ts`) with the plan generator itself, so it follows every engine rule: roles, favourites and avoided
 *    exercises, the superset style, the rep range and emphasis, and the place's equipment.
 *  - `oneOffSession` turns that day into a ready-to-log workout with per-set targets from history
 *    (1–2 in reserve, deload and layoff applied), fitted to the time.
 *
 * A one-off is not a programme day: it has no `programId`, so finishing it never moves the plan
 * (the next planned day stays next), while its sets count toward the week's logged volume like
 * every other strength session. Pure: everything comes in through the arguments.
 */
import { ALL_EQUIPMENT, getExercise, isAvailable } from "../catalog/exercises";
import { isLive } from "../records";
import { exercisePreferences } from "../selectors/exercises";
import { weekVolume } from "../selectors/volume";
import type { Equipment, ExerciseDefinition, ExerciseRole, GymProfile, MetconRun, Preferences, Id, MuscleGroup, ProgramDay, SplitPreference, Timestamp, UserData, Workout, WorkoutExercise } from "../types";
import { ageFrom, MS_PER_DAY, startOfIsoWeek } from "../units";
import { COMPACT_SESSION_MINUTES, generateProgram } from "./generator";
import { buildMetcon, DEFAULT_METCON_RUN, isMetcon, MIN_ROUNDS, stationUse } from "./metcon";
import { bodyHalf, emphasisForGoal, isCardio } from "./roles";
import { regionRecovery } from "./recovery";
import { buildWorkout, nextSession } from "./session";
import { estimateSessionMinutes } from "./time";

export type SessionFocus = "auto" | "full_body" | "upper" | "lower" | "push" | "pull" | "metcon";
export type ConcreteFocus = Exclude<SessionFocus, "auto">;
/** The focuses that are lifting days, built by the plan generator. */
type LiftingFocus = Exclude<ConcreteFocus, "metcon">;

export const SESSION_FOCI: readonly SessionFocus[] = ["auto", "full_body", "upper", "lower", "push", "pull", "metcon"];

/** Session names for a focus. */
export const FOCUS_LABEL: Readonly<Record<ConcreteFocus, string>> = {
  full_body: "Full body",
  upper: "Upper body",
  lower: "Lower body",
  push: "Push",
  pull: "Pull",
  metcon: "Metcon",
};

/** Session lengths offered for today (minutes). */
export type SessionLength = Preferences["sessionMinutes"];
export const TODAY_MINUTES: readonly SessionLength[] = [30, 45, 60, 75, 90];

const UPPER: readonly MuscleGroup[] = ["chest", "back", "shoulders", "biceps", "triceps"];
const LOWER: readonly MuscleGroup[] = ["quads", "hamstrings", "glutes", "calves"];
/** How much a set short of the band matters, by muscle (big movers most). */
const NEED_WEIGHT: Partial<Record<MuscleGroup, number>> = { chest: 1, back: 1, shoulders: 0.8, biceps: 0.5, triceps: 0.5, quads: 1, hamstrings: 1, glutes: 0.8, calves: 0.4 };


// ───────────────────────────── fit to time ─────────────────────────────

/** Trim order: the first matching step that still applies is taken, one set or one exercise at a time. */
type TrimStep =
  | { kind: "set"; roles: ExerciseRole[]; floor: number }
  | { kind: "drop"; roles: ExerciseRole[]; favourites?: boolean }
  /** A whole round off a metcon: every movement loses a set. */
  | { kind: "round"; floor: number }
  /** A strength day's station finisher goes; a metcon with a run in it is the session and stays. */
  | { kind: "drop_finisher" };
const TRIM_STEPS: readonly TrimStep[] = [
  { kind: "set", roles: ["accessory"], floor: 2 },
  { kind: "set", roles: ["primer"], floor: 1 },
  { kind: "set", roles: ["core", "carry"], floor: 2 },
  { kind: "round", floor: MIN_ROUNDS },
  { kind: "set", roles: ["secondary"], floor: 2 },
  { kind: "drop", roles: ["power"] },
  { kind: "drop", roles: ["accessory"] },
  { kind: "round", floor: 2 },
  { kind: "set", roles: ["main"], floor: 3 },
  { kind: "drop", roles: ["core", "carry"] },
  { kind: "drop", roles: ["primer"] },
  { kind: "drop_finisher" },
  { kind: "drop", roles: ["secondary"] },
  { kind: "set", roles: ["main"], floor: 2 },
  { kind: "drop", roles: ["accessory", "core", "carry"], favourites: true },
];

export interface FitResult {
  workout: Workout;
  /** Estimated minutes after fitting. */
  minutes: number;
  /** Working sets and exercises removed. */
  setsCut: number;
  exercisesCut: number;
}

const roleOf = (e: WorkoutExercise): ExerciseRole => e.role ?? "accessory";
const workingCount = (e: WorkoutExercise) => e.sets.filter((s) => s.kind === "working").length;

/** Removes the last working set (and nothing else) of an exercise. */
function withoutLastWorkingSet(e: WorkoutExercise): WorkoutExercise {
  let idx = -1;
  e.sets.forEach((s, i) => {
    if (s.kind === "working") idx = i;
  });
  if (idx < 0) return e;
  const sets = e.sets.filter((_, i) => i !== idx);
  return { ...e, sets, target: { ...e.target, sets: Math.max(1, e.target.sets - 1) } };
}

/** A superset partner left alone becomes a straight exercise. */
function tidyGroups(list: WorkoutExercise[]): WorkoutExercise[] {
  const counts = new Map<string, number>();
  for (const e of list) if (e.supersetGroup) counts.set(e.supersetGroup, (counts.get(e.supersetGroup) ?? 0) + 1);
  return list.map((e) => (e.supersetGroup && (counts.get(e.supersetGroup) ?? 0) < 2 ? { ...e, supersetGroup: null } : e));
}

/**
 * Trim a built workout to `minutes` (within 5%) by role priority: accessory sets to two, the
 * primer to one round, core and carry sets to two, a metcon to three rounds, secondary sets to two,
 * then the power movement, then accessories, a metcon to two rounds, main lifts to three sets, core and carries, the primer, a station finisher, secondary lifts, main lifts
 * to two sets, and favourite accessories last. Main lifts are never removed
 * and keep at least two sets; favourites are the last accessories to go. A workout already
 * inside the time is returned unchanged.
 */
export function fitWorkoutToTime(workout: Workout, minutes: number, opts: { custom?: UserData["customExercises"]; age?: number; favorites?: readonly Id[] } = {}): FitResult {
  const est = (list: WorkoutExercise[]) => estimateSessionMinutes(list, { custom: opts.custom, age: opts.age });
  const fav = new Set(opts.favorites ?? []);
  const limit = minutes * 1.05;
  let list = workout.exercises.filter((e) => !e.skipped);
  let setsCut = 0;
  let exercisesCut = 0;
  for (let guard = 0; guard < 200 && est(list) > limit; guard++) {
    let changed = false;
    for (const step of TRIM_STEPS) {
      if (step.kind === "round" || step.kind === "drop_finisher") {
        const block = list.filter(isMetcon);
        if (block.length === 0 || block.some((e) => e.sets.some((s) => s.completedAt))) continue;
        const rounds = Math.max(...block.map(workingCount));
        if (step.kind === "round") {
          if (rounds <= step.floor) continue;
          list = list.map((e) => (isMetcon(e) && workingCount(e) === rounds ? withoutLastWorkingSet(e) : e));
          setsCut += block.length;
        } else {
          const hasRun = block.some((e) => isCardio(getExercise(e.exerciseId, opts.custom) ?? { pattern: "isolation" }));
          if (hasRun || block.length === list.length) continue;
          list = list.filter((e) => !isMetcon(e));
          setsCut += block.reduce((a, e) => a + workingCount(e), 0);
          exercisesCut += block.length;
        }
        changed = true;
        break;
      }
      // Later exercises go first (accessories at the end of the day are the least important).
      for (let i = list.length - 1; i >= 0 && !changed; i--) {
        const e = list[i]!;
        if (!step.roles.includes(roleOf(e)) || e.sets.some((s) => s.completedAt)) continue;
        if (step.kind === "set") {
          if (workingCount(e) <= step.floor) continue;
          list = list.map((x, k) => (k === i ? withoutLastWorkingSet(x) : x));
          setsCut++;
          changed = true;
        } else {
          if (fav.has(e.exerciseId) !== !!step.favourites) continue;
          setsCut += workingCount(e);
          exercisesCut++;
          list = tidyGroups(list.filter((_, k) => k !== i));
          changed = true;
        }
      }
      if (changed) break;
    }
    if (!changed) break;
  }
  const skipped = workout.exercises.filter((e) => e.skipped);
  return { workout: { ...workout, exercises: [...list, ...skipped] }, minutes: est(list), setsCut, exercisesCut };
}

// ───────────────────────────── focus ─────────────────────────────

export interface FocusChoice {
  focus: ConcreteFocus;
  /** One short line: why this focus today. */
  reason: string;
}

/**
 * The focus for "Auto": what this week's logged volume is short on and recovery allows. A half
 * of the body that is still fatigued is left alone; otherwise the half clearly further below its
 * weekly bands wins, else full body.
 */
export function autoFocus(data: UserData, asOf: Timestamp): FocusChoice {
  const week = weekVolume(data, startOfIsoWeek(asOf), asOf);
  const need = (ms: readonly MuscleGroup[]) =>
    ms.reduce((acc, m) => {
      const r = week.muscles.find((x) => x.muscle === m);
      if (!r || r.status === "excluded") return acc;
      return acc + (NEED_WEIGHT[m] ?? 0.5) * Math.max(0, (r.min + r.max) / 2 - r.sets);
    }, 0);
  const upperNeed = need(UPPER);
  const lowerNeed = need(LOWER);
  const recovery = regionRecovery(
    data.workouts.filter((w) => w.status === "completed" && isLive(w)),
    asOf,
    { custom: data.customExercises },
  );
  const tired = (r: string) => recovery.find((x) => x.region === r)?.status === "fatigued";
  const legsTired = tired("legs");
  const upperTired = ["chest", "back", "shoulders"].filter(tired).length >= 2;
  const sets = (n: number) => `${Math.round(n)} ${Math.round(n) === 1 ? "set" : "sets"}`;
  if (legsTired && !upperTired) return { focus: "upper", reason: "Legs are still recovering, so upper body today" };
  if (upperTired && !legsTired) return { focus: "lower", reason: "Upper body is still recovering, so legs today" };
  if (upperNeed >= 1.5 * lowerNeed && upperNeed - lowerNeed >= 4) return { focus: "upper", reason: `Upper body is furthest behind this week (${sets(upperNeed - lowerNeed)} more)` };
  if (lowerNeed >= 1.5 * upperNeed && lowerNeed - upperNeed >= 4) return { focus: "lower", reason: `Legs are furthest behind this week (${sets(lowerNeed - upperNeed)} more)` };
  if (upperNeed + lowerNeed < 1) return { focus: "full_body", reason: "This week's volume is in; a balanced full-body session" };
  return { focus: "full_body", reason: "Both halves need work this week" };
}

/**
 * Which generated split holds a day for each focus, and which days of it qualify. The source week
 * is sized from the minutes, not the other way round: a one-off is one session of a week whose
 * days carry about what the minutes hold. Short and middle sessions come from a 3-day full-body or
 * 4-day upper/lower week; an hour and more from a 2-day week (a 2-day lower day packs a week of
 * leg work into one session — nine exercises in 45 minutes — so it is only the source when the
 * lifter has the time for it).
 */
function focusSplit(focus: LiftingFocus, minutes: SessionLength): { split: Exclude<SplitPreference, "auto">; days: 2 | 3 | 4; pick: number[] } {
  const long = minutes >= 60;
  switch (focus) {
    case "full_body":
      return long ? { split: "full_body", days: 2, pick: [0, 1] } : { split: "full_body", days: 3, pick: [0, 1, 2] };
    case "upper":
      return long ? { split: "upper_lower", days: 2, pick: [0] } : { split: "upper_lower", days: 4, pick: [0, 2] };
    case "lower":
      return long ? { split: "upper_lower", days: 2, pick: [1] } : { split: "upper_lower", days: 4, pick: [1, 3] };
    case "push":
      return { split: "push_pull_legs", days: 3, pick: [0] };
    case "pull":
      return { split: "push_pull_legs", days: 3, pick: [1] };
  }
}

const LOWER_BODY: readonly MuscleGroup[] = ["quads", "hamstrings", "glutes", "calves"];
/**
 * Muscles a focus leaves out. The generator treats them as excluded (no floors or balance rules
 * pull them in), and anything left that leads with one is dropped: no calf raise in a push
 * session, no Y raise in a lower one. Pull keeps the shoulders (face pulls, rear-delt flies).
 */
const OFF_FOCUS: Readonly<Record<LiftingFocus, readonly MuscleGroup[]>> = {
  full_body: [],
  upper: LOWER_BODY,
  lower: ["chest", "back", "shoulders", "biceps", "triceps", "traps"],
  push: ["back", "biceps", "traps", ...LOWER_BODY],
  pull: ["chest", "triceps", ...LOWER_BODY],
};

/** Power work that suits a focus: jumps and swings for legs, throws and presses for the upper body, none for pull. */
function powerSuits(focus: LiftingFocus, def: ExerciseDefinition): boolean {
  if (focus === "full_body") return true;
  if (focus === "pull") return false;
  return (bodyHalf(def) === "lower") === (focus === "lower");
}

/** Stations trained in the last two weeks give way to the others. */
const STATION_MEMORY_DAYS = 14;

/**
 * A one-off metcon that fills the minutes: rounds of two or three race stations (or what the gym
 * has instead) with a run between, the stations done least in the last two weeks first.
 */
function metconDay(data: UserData, opts: { minutes: SessionLength; equipment: readonly Equipment[]; asOf: Timestamp; runM?: MetconRun }): ProgramDay {
  const avoid = new Set(exercisePreferences(data, opts.asOf).avoid);
  const out = new Set(data.preferences?.excludeMuscles ?? []);
  const recent = data.workouts.filter((w) => isLive(w) && w.status === "completed" && w.startedAt <= opts.asOf && opts.asOf - w.startedAt <= STATION_MEMORY_DAYS * MS_PER_DAY);
  const { exercises } = buildMetcon({
    minutes: opts.minutes,
    limit: opts.minutes * 1.05,
    runM: opts.runM ?? data.preferences?.metconRunM ?? DEFAULT_METCON_RUN,
    experience: data.profile?.experience ?? "beginner",
    canDo: (d) => isAvailable(d, opts.equipment) && !avoid.has(d.id) && !d.primaryMuscles.some((m) => out.has(m)),
    used: stationUse(recent.flatMap((w) => w.exercises.filter((e) => isMetcon(e) && !e.skipped).map((e) => e.exerciseId))),
  });
  return { id: "oneoff:metcon", label: FOCUS_LABEL.metcon, focus: [], exercises };
}

/**
 * A one-off day for a focus, built by the plan generator from the lifter's own preferences
 * (superset style, emphasis, rep range, favourites, avoided exercises) for the given minutes and
 * equipment. Of the generator's candidate days for the focus, the one whose exercises were
 * trained least recently wins, so repeated one-offs vary. The day is the work asked for: a power
 * movement only when it matches the focus (no skater jumps opening an upper session), and up to
 * 35 minutes at most one primer movement (the rest of the McGill Big 3 belongs to the warm-up).
 */
export function focusDay(data: UserData, focus: ConcreteFocus, opts: { minutes: SessionLength; equipment: readonly Equipment[]; asOf: Timestamp; runM?: MetconRun }): ProgramDay {
  if (focus === "metcon") return metconDay(data, opts);
  const spec = focusSplit(focus, opts.minutes);
  const profile = data.profile ?? { experience: "beginner" as const, goal: "general_fitness" as const, birthYear: undefined };
  const prefs = data.preferences;
  const exercisePrefs = exercisePreferences(data, opts.asOf);
  const off = new Set<MuscleGroup>(OFF_FOCUS[focus]);
  const program = generateProgram(
    // A race goal generates race days; the lifting focuses want the lifting.
    { experience: profile.experience, goal: profile.goal === "hyrox" ? "general_fitness" : profile.goal, birthYear: profile.birthYear },
    {
      daysPerWeek: spec.days,
      sessionMinutes: opts.minutes,
      enableSupersets: prefs?.enableSupersets ?? false,
      supersetStyle: prefs?.supersetStyle,
      emphasis: prefs?.emphasis ?? emphasisForGoal(profile.goal),
      repRange: prefs?.repRange,
      split: spec.split,
      focusMuscles: (prefs?.focusMuscles ?? []).filter((m) => !off.has(m)),
      excludeMuscles: [...new Set([...(prefs?.excludeMuscles ?? []), ...off])],
      updatedAt: opts.asOf,
    },
    opts.equipment,
    { now: opts.asOf, id: `oneoff-${focus}`, exercisePrefs },
  );
  const last = exercisePrefs.lastUsed;
  const staleness = (d: ProgramDay) => d.exercises.filter((e) => e.role === "main" || e.role === "secondary").reduce((acc, e) => acc + (last?.get(e.exerciseId) ?? 0), 0);
  const candidates = spec.pick.map((i) => program.days[i]).filter((d): d is ProgramDay => !!d);
  const day = [...candidates].sort((a, b) => staleness(a) - staleness(b))[0] ?? program.days[0]!;
  let primers = 0;
  const exercises = day.exercises.filter((pe) => {
    const def = getExercise(pe.exerciseId, data.customExercises);
    if (!def) return true;
    if (pe.role === "primer") return opts.minutes > COMPACT_SESSION_MINUTES || primers++ === 0;
    if (pe.role === "power") return powerSuits(focus, def);
    if (pe.role === "core" || pe.role === "carry") return true;
    return !off.has(def.primaryMuscles[0]!);
  });
  const kept = exercises.map((pe) => (pe.role === "primer" && opts.minutes <= COMPACT_SESSION_MINUTES ? { ...pe, sets: 1 } : pe));
  // A superset partner left alone becomes a straight exercise.
  const groups = new Map<string, number>();
  for (const pe of kept) if (pe.supersetGroup) groups.set(pe.supersetGroup, (groups.get(pe.supersetGroup) ?? 0) + 1);
  const tidy = kept.map((pe) => (pe.supersetGroup && (groups.get(pe.supersetGroup) ?? 0) < 2 ? { ...pe, supersetGroup: undefined } : pe));
  return { ...day, exercises: tidy, id: `oneoff:${focus}`, label: FOCUS_LABEL[focus] };
}

// ───────────────────────────── one-off session ─────────────────────────────

export interface OneOffOptions {
  focus: SessionFocus;
  minutes: SessionLength;
  /** Metres run between the rounds of a metcon; default the lifter's preference. */
  runM?: MetconRun;
  /** Where: a gym profile or an equipment preset; default the active gym profile. */
  gym?: GymProfile | null;
  now: Timestamp;
  newId: () => Id;
}

export interface OneOffSession {
  workout: Workout;
  focus: ConcreteFocus;
  /** Why this focus (Auto) or null when the lifter chose it. */
  reason: string | null;
  minutes: number;
}

function equipmentOf(data: UserData, gym?: GymProfile | null): readonly Equipment[] {
  if (gym) return gym.equipment;
  const active = data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId && isLive(g));
  return active?.equipment ?? ALL_EQUIPMENT;
}

/**
 * A ready-to-log one-off session for a focus and a place, fitted to the minutes. Per-set targets
 * come from history exactly as in a planned session; a deload week or a layoff applies here too.
 * The workout has no `programId`, so finishing it does not move the plan.
 */
/** A length is offered only when the session it builds comes within this many minutes of it. */
export const FILL_TOLERANCE_MIN = 10;

/**
 * The one-off sessions at every length the engine can actually fill for this focus and place,
 * shortest first. A length is left out when its session would run more than `FILL_TOLERANCE_MIN`
 * short (a 90-minute push day with dumbbells builds about 45: offering 90 would promise a length
 * it cannot build). The shortest length is always kept.
 */
export function oneOffLengths(data: UserData, opts: Omit<OneOffOptions, "minutes">): Array<{ minutes: SessionLength; session: OneOffSession }> {
  const out: Array<{ minutes: SessionLength; session: OneOffSession }> = [];
  for (const m of TODAY_MINUTES) {
    const session = oneOffSession(data, { ...opts, minutes: m });
    if (out.length === 0 || session.minutes >= m - FILL_TOLERANCE_MIN) out.push({ minutes: m, session });
  }
  return out;
}

export function oneOffSession(data: UserData, opts: OneOffOptions): OneOffSession {
  const auto = opts.focus === "auto" ? autoFocus(data, opts.now) : null;
  const focus: ConcreteFocus = auto?.focus ?? (opts.focus as ConcreteFocus);
  const equipment = equipmentOf(data, opts.gym);
  const day = focusDay(data, focus, { minutes: opts.minutes, equipment, asOf: opts.now, runM: opts.runM });
  const next = nextSession(data, opts.now);
  const built = buildWorkout(data, {
    programDay: day,
    week: next?.week ?? data.programState?.week ?? 1,
    isDeload: next?.isDeload ?? false,
    gym: opts.gym ?? undefined,
    now: opts.now,
    newId: opts.newId,
  });
  // `buildWorkout` looks the day up in the active program; a one-off belongs to none.
  const workout: Workout = { ...built, programId: null };
  const fitted = fitWorkoutToTime(workout, opts.minutes, {
    custom: data.customExercises,
    age: data.profile?.birthYear != null ? ageFrom(data.profile.birthYear, opts.now) : undefined,
    favorites: exercisePreferences(data, opts.now).favorites,
  });
  return { workout: fitted.workout, focus, reason: auto?.reason ?? null, minutes: fitted.minutes };
}
