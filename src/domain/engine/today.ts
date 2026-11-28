/**
 * Changing today's session (PROGRAMMING.md §3.7): the session you actually have time and kit for.
 *
 *  - `fitWorkoutToTime` trims a built workout to the minutes available by role priority (sets
 *    before exercises, accessories before secondary lifts) and keeps every main lift, with at
 *    least two sets. Supersets stay valid.
 *  - `autoFocus` picks a focus from this week's logged volume and muscle recovery: the half of
 *    the body that is short this week and recovered, else full body.
 *  - `focusDay` builds a one-off day for a focus (full body, upper, lower, push, pull) with the
 *    plan generator itself, so it follows every engine rule: roles, favourites and avoided
 *    exercises, the superset style, the rep range and emphasis, and the place's equipment.
 *  - `oneOffSession` turns that day into a ready-to-log workout with per-set targets from history
 *    (1–2 in reserve, deload and layoff applied), fitted to the time.
 *
 * A one-off is not a programme day: it has no `programId`, so finishing it never moves the plan
 * (the next planned day stays next), while its sets count toward the week's logged volume like
 * every other strength session. Pure: everything comes in through the arguments.
 */
import { ALL_EQUIPMENT } from "../catalog/exercises";
import { isLive } from "../records";
import { exercisePreferences } from "../selectors/exercises";
import { weekVolume } from "../selectors/volume";
import type { Equipment, ExerciseRole, GymProfile, Preferences, Id, MuscleGroup, ProgramDay, SplitPreference, Timestamp, UserData, Workout, WorkoutExercise } from "../types";
import { ageFrom, startOfIsoWeek } from "../units";
import { generateProgram } from "./generator";
import { regionRecovery } from "./recovery";
import { buildWorkout, nextSession } from "./session";
import { estimateSessionMinutes } from "./time";

export type SessionFocus = "auto" | "full_body" | "upper" | "lower" | "push" | "pull";
export type ConcreteFocus = Exclude<SessionFocus, "auto">;

export const SESSION_FOCI: readonly SessionFocus[] = ["auto", "full_body", "upper", "lower", "push", "pull"];

/** Session names for a focus. */
export const FOCUS_LABEL: Readonly<Record<ConcreteFocus, string>> = {
  full_body: "Full body",
  upper: "Upper body",
  lower: "Lower body",
  push: "Push",
  pull: "Pull",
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
type TrimStep = { kind: "set"; roles: ExerciseRole[]; floor: number } | { kind: "drop"; roles: ExerciseRole[]; favourites?: boolean };
const TRIM_STEPS: readonly TrimStep[] = [
  { kind: "set", roles: ["accessory"], floor: 2 },
  { kind: "set", roles: ["primer"], floor: 1 },
  { kind: "set", roles: ["core", "carry"], floor: 2 },
  { kind: "set", roles: ["secondary"], floor: 2 },
  { kind: "drop", roles: ["power"] },
  { kind: "drop", roles: ["accessory"] },
  { kind: "set", roles: ["main"], floor: 3 },
  { kind: "drop", roles: ["core", "carry"] },
  { kind: "drop", roles: ["primer"] },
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
 * primer to one round, core, carry and secondary sets to two, then the power movement, then
 * accessories, main lifts to three sets, core and carries, the primer, secondary lifts, main lifts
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

/** Which generated split holds a day for each focus, and which days of it qualify. */
const FOCUS_SPLIT: Record<ConcreteFocus, { split: Exclude<SplitPreference, "auto">; days: 2 | 3 | 4; pick: number[] }> = {
  full_body: { split: "full_body", days: 3, pick: [0, 1, 2] },
  upper: { split: "upper_lower", days: 2, pick: [0] },
  lower: { split: "upper_lower", days: 2, pick: [1] },
  push: { split: "push_pull_legs", days: 3, pick: [0] },
  pull: { split: "push_pull_legs", days: 3, pick: [1] },
};

/**
 * A one-off day for a focus, built by the plan generator from the lifter's own preferences
 * (superset style, emphasis, rep range, favourites, avoided exercises) for the given minutes and
 * equipment. Of the generator's candidate days for the focus, the one whose exercises were
 * trained least recently wins, so repeated one-offs vary.
 */
export function focusDay(data: UserData, focus: ConcreteFocus, opts: { minutes: SessionLength; equipment: readonly Equipment[]; asOf: Timestamp }): ProgramDay {
  const spec = FOCUS_SPLIT[focus];
  const profile = data.profile ?? { experience: "beginner" as const, goal: "general_fitness" as const, birthYear: undefined };
  const prefs = data.preferences;
  const exercisePrefs = exercisePreferences(data, opts.asOf);
  const program = generateProgram(
    { experience: profile.experience, goal: profile.goal, birthYear: profile.birthYear },
    {
      daysPerWeek: spec.days,
      sessionMinutes: opts.minutes,
      enableSupersets: prefs?.enableSupersets ?? false,
      supersetStyle: prefs?.supersetStyle,
      emphasis: prefs?.emphasis,
      repRange: prefs?.repRange,
      split: spec.split,
      focusMuscles: prefs?.focusMuscles ?? [],
      excludeMuscles: prefs?.excludeMuscles ?? [],
      updatedAt: opts.asOf,
    },
    opts.equipment,
    { now: opts.asOf, id: `oneoff-${focus}`, exercisePrefs },
  );
  const last = exercisePrefs.lastUsed;
  const staleness = (d: ProgramDay) => d.exercises.filter((e) => e.role === "main" || e.role === "secondary").reduce((acc, e) => acc + (last?.get(e.exerciseId) ?? 0), 0);
  const candidates = spec.pick.map((i) => program.days[i]).filter((d): d is ProgramDay => !!d);
  const day = [...candidates].sort((a, b) => staleness(a) - staleness(b))[0] ?? program.days[0]!;
  return { ...day, id: `oneoff:${focus}`, label: FOCUS_LABEL[focus] };
}

// ───────────────────────────── one-off session ─────────────────────────────

export interface OneOffOptions {
  focus: SessionFocus;
  minutes: SessionLength;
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
export function oneOffSession(data: UserData, opts: OneOffOptions): OneOffSession {
  const auto = opts.focus === "auto" ? autoFocus(data, opts.now) : null;
  const focus: ConcreteFocus = auto?.focus ?? (opts.focus as ConcreteFocus);
  const equipment = equipmentOf(data, opts.gym);
  const day = focusDay(data, focus, { minutes: opts.minutes, equipment, asOf: opts.now });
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
