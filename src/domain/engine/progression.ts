/**
 * Progression (PROGRAMMING.md §3.4, §3.6): per-exercise progression modes that return per-set
 * targets `{ massKg, reps, rir }` with a one-line reason in the lifter's units.
 *
 * Modes
 *  - linear (beginner main lifts): every set hit the rep target → add one increment (two when it
 *    was clearly easy, 3+ in reserve). A miss repeats the load; a third miss in a row resets −10%.
 *  - double (most work): hold the load and add reps until every set reaches the top of the range,
 *    then add the smallest increment and return to the bottom. When that increment is more than
 *    7.5% of the load (light dumbbells), the range first widens by 3 reps so the jump lands on a
 *    lifter who has outgrown the lighter weight.
 *  - top_set (intermediate/advanced main barbell lifts): one top set at the day's target reps and
 *    reps in reserve, chosen from the RIR-aware e1RM of the last top set; back-offs at 90%.
 *  - reps_to_load (bodyweight reps): add reps to the top of the range, then climb the exercise's
 *    ladder (or add external load where the gym allows it).
 *  - time_distance (holds and carries): add seconds or metres to the cap, then load or a harder
 *    variation.
 *
 * Effort (owner rule): 1–2 reps in reserve. A reported 1–2 is on target; 3+ is too easy and
 * progresses faster; 0 is an overshoot and holds (repeated 0s feed the stall logic).
 *
 * Safety: no working-load jump above 10% between sessions, except a ladder change or when the
 * smallest available increment is itself bigger than 10% (then only after the widened range is
 * complete, and reps drop back to the bottom of the range). Layoffs cut loads by tier; stalls
 * (three sessions without progress at 0–1 in reserve) trigger an automatic response.
 */
import { getExercise, isAvailable, alternativesFor, difficultyRank, type CustomLookup } from "../catalog/exercises";
import type {
  BenchmarkResult,
  Equipment,
  ExerciseDefinition,
  ExerciseRole,
  Id,
  MassUnit,
  Profile,
  ProgressionMode,
  Timestamp,
  TrainingEmphasis,
  Workout,
} from "../types";
import { MS_PER_DAY, ageFrom, defaultBarKg, displayIncrement, formatMass, fromDisplayMass, isBarbellLoaded, roundLoadKg } from "../units";
import { bestE1rm, effectiveReps, epley, exerciseHistory, loadForReps, type ExerciseSession } from "./e1rm";
import { type BlockPosition, type LayoffState, DELOAD_LOAD_FACTOR, deloadSets, targetRirForSet, rirPhrase } from "./block";
import { formatTarget, targetUnitFor } from "./format";
import { isCardio, progressionModeFor } from "./roles";

// ───────────────────────────── types ─────────────────────────────

export interface SetTarget {
  kind: "top" | "backoff" | "straight";
  /** Load per set in kg (per hand for per-side exercises); 0 = bodyweight/unloaded. */
  massKg: number;
  /** Target reps (seconds for holds, metres for carries). */
  reps: number;
  /** Target reps in reserve. */
  rir: number;
}

export type LoadSource = "history" | "e1rm" | "derived" | "estimate" | "bodyweight";

export interface StallResponse {
  action: "reset" | "drop_and_shift" | "rotate" | "step_down" | "hold";
  detail: string;
  /** Exercise to rotate to (action "rotate"). */
  rotateTo?: Id;
}

export interface SetsRecommendation {
  /** The exercise to perform — differs from the requested one after a ladder move or rotation. */
  exerciseId: Id;
  mode: ProgressionMode;
  /** Working load of the first working set (top set for top_set). */
  massKg: number;
  sets: SetTarget[];
  /** Rep range in force (widened, shifted or the rung's own). */
  repRange: { repMin: number; repMax: number };
  /** The full reasoning, in the lifter's units. */
  rationale: string;
  /** The same decision in one short line (about 60 characters), shown by default. */
  brief: string;
  source: LoadSource;
  ladder: { from: Id; to: Id; direction: "up" | "down" } | null;
  stall: StallResponse | null;
  /**
   * The rep range was widened past the plan's range because the next load step is a big jump
   * (light dumbbells): the session keeps showing the plan's range and the per-set targets go past
   * it, with a reason that says why.
   */
  widened?: boolean;
  /** True when the lifter has never logged this exercise. */
  firstExposure: boolean;
}

export interface ProgressionContext {
  workouts: readonly Workout[];
  benchmarks?: readonly BenchmarkResult[];
  profile: Pick<Profile, "sex" | "experience" | "goal" | "birthYear">;
  bodyMassKg: number;
  asOf: Timestamp;
  unit?: MassUnit;
  /** Prescribed rep range (seconds for holds, metres for carries). */
  target?: { repMin: number; repMax: number };
  custom?: CustomLookup;
  role?: ExerciseRole | null;
  progression?: ProgressionMode | null;
  emphasis?: TrainingEmphasis;
  /** Working sets prescribed (default: the exercise default). */
  sets?: number;
  position?: BlockPosition | null;
  deload?: boolean;
  layoff?: LayoffState | null;
  lowReadiness?: boolean;
  /** The plan day this prescription is for: a lift on two days with different rep ranges progresses each from its own sessions. */
  programDayId?: Id | null;
  /** The plan's rep range for this exercise on each plan day it is on (by plan day id). */
  dayRanges?: ReadonlyMap<Id, { repMin: number; repMax: number }>;
  /** Fixed RIR override from the plan. */
  targetRir?: number | null;
  /** Equipment available (ladder rungs and added load must be possible). */
  equipment?: readonly Equipment[];
  /** Exercises already in today's session (a ladder rung or rotation must not duplicate one). */
  usedIds?: ReadonlySet<Id>;
  /** Avoided exercise ids (never rotated in). */
  avoid?: readonly Id[];
}

// ───────────────────────────── constants ─────────────────────────────

/** Hard cap on a session-to-session working-load jump (§3.4). */
export const MAX_JUMP = 0.1;
/** Reps in reserve from which a set was far too light rather than easy: re-base instead of a step (§3.6a). */
export const FAR_TOO_LIGHT_RIR = 4;
/** Hard cap on one correction of a far-too-light load, within a session or to the next one. */
export const MAX_CORRECTION = 0.25;
/** Above this, the smallest increment is a "large jump" and the rep range widens first. */
export const LARGE_JUMP = 0.075;
/** Reps the range widens by before a large jump. */
export const WIDEN_REPS = 3;
/**
 * After a deload a block restarts just above where the last one started, but never more than 5%
 * under the peak: with effort fixed at 1–2 in reserve a deeper restart only produces easy,
 * sub-threshold weeks (deviation from §3.5's wording, see PROGRAMMING.md).
 */
export const RESTART_FLOOR = 0.95;
/** Back-off sets work at this fraction of the top set. */
export const BACKOFF_FACTOR = 0.9;
/** Stall responses. */
export const LINEAR_RESET = 0.9;
export const STALL_DROP = 0.925;
export const STALL_SHIFT_REPS = 2;
/** How recent a same-range session must be to set "last time" for a lift trained in two rep ranges. */
export const SAME_RANGE_DAYS = 21;
/** Power work goes up one load step after this many clean sessions in a row… */
export const POWER_CLEAN_SESSIONS = 2;
/** …each with every rep done at this many reps in reserve or more. */
export const POWER_CLEAN_RIR = 3;
/** Holds add this many seconds per session; carries this many metres. */
export const HOLD_STEP_S = 5;
export const CARRY_STEP_M = 5;
/**
 * Bodyweight reps never extend past the top of the range (owner review: "4 × 16–19" reads oddly):
 * with no harder rung and no load to add, the next step is a slower tempo at the same range
 * (3-second lowering, a pause at the bottom). Kept as a constant at 0 so the rule is explicit.
 */
export const BODYWEIGHT_EXTEND = 0;
/** History older than this (with no global layoff) is re-based from e1RM with −10%. */
export const STALE_DAYS = 28;
const E1RM_WINDOW_DAYS = 90;
/** First sessions from an e1RM never start above this fraction of it. */
export const START_CAP = 0.8;

// ───────────────────────────── helpers ─────────────────────────────

/** Effort of a session: the mean of its logged per-set RIRs (two or more), else its exercise RIR. */
function sessionRir(s: ExerciseSession): number | null {
  const logged = s.setRirs.filter((r): r is number => r != null);
  return logged.length >= 2 ? logged.reduce((a, b) => a + b, 0) / logged.length : s.rir;
}

/** Per-set rep targets the session prescribed for the completed working sets at `kg`, in order (null where unknown). */
function targetsOf(w: Workout | undefined, exerciseId: Id, kg: number): Array<number | null> {
  if (!w) return [];
  return w.exercises
    .filter((e) => e.exerciseId === exerciseId)
    .flatMap((e) => e.sets.filter((s) => s.kind === "working" && s.completedAt != null && Math.abs(s.massKg - kg) < 1e-6).map((s) => s.targetReps ?? null));
}

/** Lightest working load: the empty bar for barbell compounds, else one increment. */
export function minimumLoad(def: ExerciseDefinition, unit: MassUnit): number {
  if (isBarbellLoaded(def) && def.compound) return def.equipment.includes("trap_bar") ? 25 : defaultBarKg(unit);
  return fromDisplayMass(displayIncrement(def, unit), unit);
}
export function stepKg(def: Pick<ExerciseDefinition, "equipment" | "incrementKg">, unit: MassUnit): number {
  return fromDisplayMass(displayIncrement(def, unit), unit);
}
function round(kg: number, def: ExerciseDefinition, unit: MassUnit, mode: "nearest" | "down" = "nearest"): number {
  return roundLoadKg(kg, def, unit, mode);
}
function floorLoad(kg: number, def: ExerciseDefinition, unit: MassUnit): number {
  return Math.max(minimumLoad(def, unit), round(kg, def, unit, "down"));
}
/**
 * The load for `target`, from a set of `reps` that had `rir` left (§3.6a). Plain Epley on all the
 * reps the lifter had: the 12-rep cap on e1RM estimates would hide exactly the error this
 * corrects. High answers are rough, so it is one step (never above +25%), not a max.
 */
export function correctedLoadKg(set: { massKg: number; reps: number }, rir: number, target: { reps: number; rir: number }): number {
  const kg = (set.massKg * (1 + (set.reps + rir) / 30)) / (1 + (target.reps + target.rir) / 30);
  return Math.min(kg, set.massKg * (1 + MAX_CORRECTION));
}

/**
 * Whether a lift's weight is still being found after these sessions (deloads left out): there has
 * never been an effort answer for it, or the last one said the load was too easy (§3.6a).
 */
export function stillFinding(history: readonly Pick<ExerciseSession, "rir">[]): boolean {
  if (history.every((s) => s.rir == null)) return true;
  const last = history[history.length - 1]!.rir;
  return last != null && last >= 3;
}

/** Load used for jump percentages: external load, plus bodyweight for bodyweight exercises. */
function effectiveLoad(def: ExerciseDefinition, kg: number, bodyMassKg: number): number {
  return def.tracking === "bodyweight_reps" ? kg + bodyMassKg : kg;
}
/** Can the lifter add external load to this exercise with the gym they have? */
function canAddLoad(def: ExerciseDefinition, equipment?: readonly Equipment[]): boolean {
  if (def.incrementKg <= 0) return false;
  if (def.tracking === "weight_reps" || def.tracking === "carry") return true;
  if (def.id.startsWith("weighted_")) return true;
  const eq = equipment ?? [];
  return eq.includes("dumbbell") || eq.includes("kettlebell") || eq.includes("barbell");
}

function legacyMode(def: ExerciseDefinition): ProgressionMode {
  if (def.tracking === "duration" || def.tracking === "carry") return "time_distance";
  if (def.tracking === "bodyweight_reps") return "reps_to_load";
  return "double";
}

/** Rep target for a linear session: the middle of the range, rounded down. */
export function linearTarget(range: { repMin: number; repMax: number }): number {
  return range.repMin + Math.floor((range.repMax - range.repMin) / 2);
}

/** The value a session achieved per set for the exercise's tracking mode. */
function achieved(def: ExerciseDefinition, s: ExerciseSession): number[] {
  if (def.tracking === "duration") return [s.maxDurationS];
  if (def.tracking === "carry") return [s.maxDistanceM];
  return s.topMassKg > 0 ? s.topSetReps : s.reps;
}

function joinWorkouts(workouts: readonly Workout[]): Map<Id, Workout> {
  return new Map(workouts.map((w) => [w.id, w]));
}

// ───────────────────────────── ladder ─────────────────────────────

function rungEligible(rung: ExerciseDefinition, ctx: ProgressionContext): boolean {
  if (ctx.equipment && !isAvailable(rung, ctx.equipment)) return false;
  if (ctx.usedIds?.has(rung.id)) return false;
  if ((ctx.avoid ?? []).includes(rung.id)) return false;
  // One level up for an ordinary rung; an advanced rung (Nordic curls, pistols, archer push-ups) only for advanced lifters.
  return difficultyRank(rung.difficulty) <= difficultyRank(ctx.profile.experience) + (rung.difficulty === "advanced" ? 0 : 1);
}

interface RungChoice {
  def: ExerciseDefinition;
  move: SetsRecommendation["ladder"];
  why: string | null;
  brief?: string;
}

/**
 * Resolve the ladder rung to perform today: continue on the most recently trained rung of the
 * planned exercise's ladder, move up when every set hit the top of the range, down when the last
 * session fell 2+ reps under the floor on a rung above the planned one.
 */
function resolveRung(planned: ExerciseDefinition, range: { repMin: number; repMax: number }, ctx: ProgressionContext): RungChoice {
  const ladder = planned.ladder;
  if (!ladder || ladder.length < 2 || planned.tracking === "weight_reps") return { def: planned, move: null, why: null };
  let current = planned;
  let last: ExerciseSession | undefined;
  // Rungs below the planned one belong to another slot (a stalled chin-up stepping down to
  // eccentric pull-ups shares the pull-up ladder): they never set this slot's rung.
  const from = Math.max(0, ladder.indexOf(planned.id));
  for (const id of ladder.slice(from)) {
    const h = exerciseHistory(ctx.workouts, id, { asOf: ctx.asOf, custom: ctx.custom });
    const l = h[h.length - 1];
    if (l && (!last || l.at > last.at)) {
      last = l;
      current = getExercise(id, ctx.custom) ?? current;
    }
  }
  if (!last) return { def: planned, move: null, why: null };
  const idx = ladder.indexOf(current.id);
  const plannedIdx = ladder.indexOf(planned.id);
  const reps = achieved(current, last);
  const minReps = Math.min(...reps);
  const top = current.id === planned.id ? range.repMax : current.defaults.repMax;
  const floor = current.id === planned.id ? range.repMin : current.defaults.repMin;
  const unit = ctx.unit ?? "kg";
  // Up: every set at the top and nothing loaded on (loaded work progresses by load instead).
  if (minReps >= top && last.topMassKg === 0) {
    for (let k = idx + 1; k < ladder.length; k++) {
      const next = getExercise(ladder[k]!, ctx.custom);
      if (!next || !rungEligible(next, ctx)) continue;
      if (k > idx + 2) break; // never skip more than one rung
      return {
        def: next,
        move: { from: current.id, to: next.id, direction: "up" },
        why: `${current.name}: every set hit ${top} last time → moving up to ${next.name}.`,
        brief: `Up a rung to ${next.name}`,
      };
    }
  }
  if (idx > plannedIdx && minReps <= floor - 2) {
    for (let k = idx - 1; k >= 0; k--) {
      const prev = getExercise(ladder[k]!, ctx.custom);
      if (!prev || (ctx.equipment && !isAvailable(prev, ctx.equipment)) || ctx.usedIds?.has(prev.id)) continue;
      return { def: prev, move: { from: current.id, to: prev.id, direction: "down" }, why: `${current.name} was a stretch last time (${formatTarget(minReps)}) → back to ${prev.name} to build up.`, brief: `Back a rung to ${prev.name}` };
    }
  }
  void unit;
  if (current.id !== planned.id && rungEligible(current, { ...ctx, usedIds: undefined })) {
    return { def: current, move: null, why: null };
  }
  return { def: planned, move: null, why: null };
}

// ───────────────────────────── stalls ─────────────────────────────

interface StallInfo {
  stalled: boolean;
  /** The range was already shifted by an earlier stall response this block. */
  shifted: boolean;
  /** When the latest stalled session happened. */
  lastAt: Timestamp | null;
}

/**
 * Stall: the last three non-deload sessions made no progress over the best before them, with
 * effort at 0–1 reps in reserve (§3.6). Progress is performed e1RM for loaded work, best reps or
 * seconds otherwise.
 */
export function detectStall(
  def: ExerciseDefinition,
  sessions: readonly ExerciseSession[],
  byId: ReadonlyMap<Id, Workout>,
  plannedRepMin: number,
): StallInfo {
  // Deload sessions are left out; a new block restarting lighter is not a stall because its
  // sessions sit well inside the 1–2 reps-in-reserve target (the "hard" test below).
  const live = sessions.filter((s) => !byId.get(s.workoutId)?.isDeload);
  if (live.length < 4) return { stalled: false, shifted: false, lastAt: null };
  const recent = live.slice(-3);
  const before = live.slice(0, -3);
  const score = (s: ExerciseSession) =>
    s.performedE1rmKg > 0 ? s.performedE1rmKg : def.tracking === "duration" ? s.maxDurationS : def.tracking === "carry" ? s.maxDistanceM * Math.max(1, s.topMassKg) : s.maxReps;
  const bestBefore = Math.max(...before.map(score));
  const noProgress = recent.every((s) => score(s) <= bestBefore * 1.005);
  const rirs = recent
    .map((s) => {
      const logged = s.setRirs.filter((r): r is number => r != null);
      return logged.length >= 2 ? logged.reduce((a, b) => a + b, 0) / logged.length : s.rir;
    })
    .filter((r): r is number => r != null);
  // Every one of the three sessions hard: an easy session (the lighter load after a stall
  // response, done with 3 in reserve) is not "no progress at 0–1 in reserve".
  const hard = rirs.length === recent.length && rirs.every((r) => r <= 1);
  const last = recent[recent.length - 1]!;
  const shifted = (last.target?.repMin ?? plannedRepMin) >= plannedRepMin + STALL_SHIFT_REPS;
  return { stalled: noProgress && hard, shifted, lastAt: last.at };
}

// ───────────────────────────── recommendation ─────────────────────────────

function setsFor(def: ExerciseDefinition, ctx: ProgressionContext): number {
  return Math.max(1, ctx.sets ?? def.defaults.sets);
}

function rirFor(i: number, n: number, role: ExerciseRole, def: ExerciseDefinition, ctx: ProgressionContext, first: boolean): number {
  if (ctx.targetRir != null && !ctx.deload) return ctx.targetRir + (ctx.lowReadiness ? 1 : 0);
  return targetRirForSet(i, n, {
    role,
    def,
    experience: ctx.profile.experience,
    age: ageFrom(ctx.profile.birthYear, ctx.asOf),
    position: ctx.position,
    deload: ctx.deload,
    firstExposure: first,
    layoffReturn: !!ctx.layoff?.firstWeek && ctx.layoff.tier !== "none",
    lowReadiness: ctx.lowReadiness,
  });
}

function defaultRole(def: ExerciseDefinition): ExerciseRole {
  if (def.pattern === "carry") return "carry";
  if (def.pattern === "power") return "power";
  if (def.pattern === "core") return "core";
  if ((def.tags ?? []).includes("mcgill")) return "primer";
  return def.compound ? "secondary" : "accessory";
}

/** Rep range for an exercise: the prescription, else the exercise defaults. */
function rangeOf(def: ExerciseDefinition, ctx: ProgressionContext) {
  return ctx.target ?? { repMin: def.defaults.repMin, repMax: def.defaults.repMax };
}

/** A prescription's reason: one short line shown by default, and the full reasoning on tap. */
interface Reason {
  brief: string;
  why: string;
}

function why(brief: string, full: string): Reason {
  return { brief, why: full };
}

/** "12, 11, 11" for up to three sets, else the best and worst ("12 to 9"). */
function repsShort(reps: readonly number[]): string {
  if (reps.length <= 3) return reps.join(", ");
  return `${Math.max(...reps)} to ${Math.min(...reps)}`;
}

/** Length a brief reason aims to stay under. */
export const BRIEF_MAX = 60;

/** Adds a short note to a brief reason when it still fits, else the note alone. */
export function withNote(brief: string | null | undefined, note: string): string {
  const joined = `${brief} · ${note}`;
  return brief && joined.length <= BRIEF_MAX ? joined : note.charAt(0).toUpperCase() + note.slice(1);
}

/**
 * The one-line reason to show for a prescription: the stored short line, else (records made
 * before it existed) the full rationale when it is short, or its conclusion after the last "→".
 * Null when there is no reason or no short form of it; the full rationale stays available.
 */
export function briefRationale(e: { rationale?: string | null; rationaleShort?: string | null }): string | null {
  if (e.rationaleShort) return e.rationaleShort;
  const full = e.rationale?.trim();
  if (!full) return null;
  const tidy = (t: string) => t.trim().replace(/\.$/, "");
  if (full.length <= BRIEF_MAX) return tidy(full);
  const arrow = full.lastIndexOf("→");
  if (arrow < 0) return null;
  const tail = tidy(full.slice(arrow + 1).split(/[.(]/)[0]!.replace(/,\s*$/, ""));
  if (!tail || tail.length > BRIEF_MAX) return null;
  return tail.charAt(0).toUpperCase() + tail.slice(1);
}

/**
 * Per-set targets for the next session of an exercise, with the reason in the lifter's units.
 * Pure: everything it needs comes in through `ctx` (history, block, layoff, readiness).
 */
export function recommendSets(planned: ExerciseDefinition, ctx: ProgressionContext): SetsRecommendation {
  const unit = ctx.unit ?? "kg";
  const fmt = (kg: number) => formatMass(kg, unit);
  const plannedRange = rangeOf(planned, ctx);
  const role = ctx.role ?? defaultRole(planned);
  const rung = resolveRung(planned, plannedRange, ctx);
  const def = rung.def;
  const mode: ProgressionMode =
    ctx.progression ??
    (ctx.role ? progressionModeFor(def, ctx.role, ctx.profile.experience, ctx.emphasis) : legacyMode(def));
  let range = def.id === planned.id ? plannedRange : { repMin: def.defaults.repMin, repMax: def.defaults.repMax };
  const sessions = exerciseHistory(ctx.workouts, def.id, { asOf: ctx.asOf, custom: ctx.custom });
  const byId = joinWorkouts(ctx.workouts);
  const first = sessions.length === 0;
  let n = setsFor(def, ctx);
  if (ctx.deload) n = deloadSets(n);
  else if (ctx.layoff?.firstWeek && ctx.layoff.tier !== "none") n = Math.max(1, n - 1);
  // Low readiness removes sets at the session level (`lowReadinessTrim` in session.ts), not here.
  const rir = (i: number) => rirFor(i, n, role, def, ctx, first);
  const step = stepKg(def, unit);
  const ladderWhy = rung.why ? `${rung.why} ` : "";
  let stall: StallResponse | null = null;

  const build = (massKg: number, reps: number | number[], reason: Reason, source: LoadSource, kinds?: SetTarget["kind"][]): SetsRecommendation => {
    const { why } = reason;
    let short = rung.brief ?? reason.brief;
    let kg = massKg;
    const repsArr = Array.isArray(reps) ? reps : Array.from({ length: n }, () => reps);
    let sets: SetTarget[] = Array.from({ length: n }, (_, i) => ({
      kind: kinds?.[i] ?? "straight",
      massKg: kg,
      reps: Math.max(1, Math.round(repsArr[i] ?? repsArr[repsArr.length - 1] ?? range.repMin)),
      rir: rir(i),
    }));
    let text = why;
    // A deload is about 90% of the last normal session (this slot's, for a lift on two plan days
    // with different ranges): it never adds load (a progression earned last time, or the first
    // plate on a bodyweight lift, waits for the next block), and a lift trained twice in a deload
    // week does not get lighter again from its first deload session.
    if (ctx.deload) {
      const pool = lastSession !== lastAny ? sessions.filter(fromSlot) : sessions;
      const base = pool.findLast((s) => !byId.get(s.workoutId)?.isDeload)?.topMassKg;
      if (base != null) {
        kg = base;
        sets = sets.map((s) => ({ ...s, massKg: kg }));
      }
    }
    if (ctx.deload && kg > 0) {
      kg = floorLoad(kg * DELOAD_LOAD_FACTOR, def, unit);
      sets = sets.map((s) => ({ ...s, kind: "straight", massKg: kg }));
      text = `Deload week: ${n} easy set${n === 1 ? "" : "s"} at ${fmt(kg)} (about 90% of a normal session), stopping with 4+ in reserve.`;
      short = `Deload: ${n} easy set${n === 1 ? "" : "s"} at ${fmt(kg)}`;
    } else if (ctx.deload) {
      // A run keeps its distance: a deload takes rounds off, not metres.
      sets = sets.map((s) => ({ ...s, kind: "straight", reps: isCardio(def) ? s.reps : Math.max(1, Math.round(s.reps * 0.8)) }));
      text += " Deload: fewer, easier sets.";
      short = "Deload: fewer, easier sets";
    }
    if (ctx.lowReadiness && !ctx.deload) {
      sets = sets.map((s) => {
        if (s.massKg <= 0) return { ...s, reps: Math.max(1, s.reps - (def.tracking === "duration" || def.tracking === "carry" ? 0 : 1)) };
        const lighter = floorLoad(s.massKg * ((1 + (s.reps + s.rir - 1) / 30) / (1 + (s.reps + s.rir) / 30)), def, unit);
        return lighter < s.massKg - 1e-6 ? { ...s, massKg: lighter } : { ...s, reps: Math.max(1, s.reps - 1) };
      });
      kg = sets[0]?.massKg ?? kg;
      text += " Run down today: an extra rep in reserve.";
      short = withNote(short, "eased today");
    }
    // Widened past the plan's range (a big next step): say why the reps go past it.
    const widened = def.id === planned.id && def.tracking === "weight_reps" && range.repMin === plannedRange.repMin && range.repMax > plannedRange.repMax;
    if (widened && !ctx.deload && !short.includes("jump next")) {
      short = withNote(short.replace(/, add reps to \d+$/, ""), `${fmt(step)} jump next, so ${Math.max(...sets.map((s) => s.reps))} reps first`);
    }
    return { exerciseId: def.id, mode, massKg: sets[0]?.massKg ?? kg, sets, repRange: range, widened, rationale: (ladderWhy + text).trim(), brief: short, source, ladder: rung.move, stall, firstExposure: first };
  };

  const loaded = sessions.filter((s) => s.topMassKg > 0);
  const last = sessions[sessions.length - 1];
  // A lift trained on two plan days with different rep ranges (a 7–12 day and a 10–15 day)
  // progresses each day's slot from its own last session, when there is a recent one: "last
  // time" at 10–15 reps says nothing about the load for 7–12.
  const fromSlot = (s: ExerciseSession) => ctx.programDayId != null && byId.get(s.workoutId)?.programDayId === ctx.programDayId;
  const lastAny = loaded[loaded.length - 1];
  // (By the plan's ranges, not the stored targets: a stall response shifts a range on purpose.)
  const lastDay = lastAny ? byId.get(lastAny.workoutId)?.programDayId : undefined;
  const lastPlan = lastDay != null ? ctx.dayRanges?.get(lastDay) : undefined;
  // A day where it stood in for another exercise (a favourite, a rotation) has no plan range of
  // its own: its stored range counts unless it is this range shifted by a stall response.
  const shift = (lastAny?.target?.repMin ?? Number.NaN) - plannedRange.repMin;
  const storedOther = !!lastAny?.target && !((shift === 0 || shift === STALL_SHIFT_REPS) && lastAny.target.repMax - plannedRange.repMax === shift);
  const otherRange = !!lastAny && !fromSlot(lastAny) && (lastPlan ? lastPlan.repMin !== plannedRange.repMin || lastPlan.repMax !== plannedRange.repMax : storedOther);
  const lastSession = (otherRange && role !== "power" ? loaded.findLast((s) => fromSlot(s) && ctx.asOf - s.at <= SAME_RANGE_DAYS * MS_PER_DAY) : undefined) ?? lastAny;
  const slotLoaded = lastSession !== lastAny ? loaded.filter(fromSlot) : loaded;
  // While the weight was being found, a first set with nothing left brought the load down: the
  // weight that was found is the lighter one, not the one that was too heavy (§3.6a).
  const eased = lastSession?.eased && mode !== "top_set" && stillFinding(loaded.slice(0, loaded.indexOf(lastSession))) ? lastSession.eased : null;
  const lastLoaded = lastSession && eased ? { ...lastSession, topMassKg: eased.massKg, topSetReps: eased.reps, settledRirs: eased.rirs } : lastSession;

  // ── time / distance ──
  if (mode === "time_distance") {
    const cap = range.repMax;
    const isCarry = def.tracking === "carry";
    const u = targetUnitFor(def);
    const tt = (n: number | { repMin: number; repMax: number }) => formatTarget(n, u);
    // Runs and ergs: the plan's distance every time. Pace is the lifter's to improve.
    if (isCardio(def)) {
      return { ...build(0, range.repMin, why(`${tt(range.repMin)} at a pace you can repeat`, `${tt(range.repMin)} at a pace you can repeat every round.`), "bodyweight"), stall: null };
    }
    if (!last) {
      const kg = (isCarry && def.incrementKg > 0) || def.bodyweightMultiplier > 0 ? estimateStart(def, ctx, range.repMax).kg : 0;
      return build(kg, range.repMin, kg > 0 ? why(`First time: ${fmt(kg)}, an easy start`, `First time: ${fmt(kg)} for ${tt(range.repMin)} — a conservative start.`) : why(`${def.tracking === "duration" ? "Hold" : "Cover"} ${tt(range)}`, `${def.tracking === "duration" ? "Hold" : "Cover"} ${tt(range)}.`), kg > 0 ? "estimate" : "bodyweight");
    }
    const best = isCarry ? last.maxDistanceM : last.maxDurationS;
    let L = last.topMassKg;
    if (ctx.layoff && ctx.layoff.tier !== "none" && last.at < (ctx.layoff.returnedAt ?? Number.POSITIVE_INFINITY)) {
      L = L > 0 ? floorLoad(L * (1 - ctx.layoff.loadCut), def, unit) : 0;
      const t = Math.max(range.repMin, Math.round(best * (1 - ctx.layoff.loadCut)));
      return build(L, Math.min(cap, t), why(`Back after ${ctx.layoff.gapDays} days: ${Math.round(ctx.layoff.loadCut * 100)}% easier`, `Welcome back — ${ctx.layoff.gapDays} days off, so this starts ${Math.round(ctx.layoff.loadCut * 100)}% easier.`), "history");
    }
    if (best >= cap) {
      if (canAddLoad(def, ctx.equipment) && (L > 0 || isCarry)) {
        const easy = (last.rir ?? 2) >= 1;
        if (!easy) return build(L, cap, why(`Last was a grind → hold ${L > 0 ? fmt(L) : "the load"}`, `Last time ${L > 0 ? fmt(L) + " for " : ""}${tt(best)} at 0 in reserve → hold the load.`), "history");
        let kg = round(L * 1.05, def, unit);
        if (kg <= L + 1e-6) kg = L + step;
        if (kg > effectiveLoad(def, L, ctx.bodyMassKg) * (1 + MAX_JUMP) && L > 0) kg = Math.max(L + step, floorLoad(L * (1 + MAX_JUMP), def, unit));
        // That load fell short in the last few sessions: own this one twice before trying again.
        const recent = sessions.slice(-4, -1);
        const failedAt = recent.find((s) => s.topMassKg >= kg - 1e-6 && (isCarry ? s.maxDistanceM : s.maxDurationS) < cap);
        const fullHere = sessions.slice(-2).filter((s) => Math.abs(s.topMassKg - L) < 1e-6 && (isCarry ? s.maxDistanceM : s.maxDurationS) >= cap).length;
        if (failedAt && fullHere < 2) return build(L, cap, why(`Full ${tt(cap)} → hold ${fmt(L)} once more`, `Last time ${fmt(L)} for the full ${tt(cap)}; ${fmt(failedAt.topMassKg)} fell short recently, so own ${fmt(L)} twice before trying it again.`), "history");
        return build(kg, range.repMin, why(`Full ${tt(best)} done → ${fmt(kg)}`, `Last time ${fmt(L)} for the full ${tt(best)} → ${fmt(kg)}.`), "history");
      }
      if (isCarry) return build(L, cap, why(`Full ${tt(cap)} → same distance, quicker`, `You cover the full ${tt(cap)} — keep the distance and move a little quicker.`), L > 0 ? "history" : "bodyweight");
      return build(L, cap, why(`Full ${tt(cap)} held → slow the breathing`, `You hold the full ${tt(cap)} — keep it crisp; slow, controlled breathing makes it harder.`), L > 0 ? "history" : "bodyweight");
    }
    // A carry well short of the distance (under three quarters) at a load: too heavy to walk with
    // good posture. One step lighter rather than the same miss again.
    if (isCarry && L > 0 && best < cap * 0.75 && L - step >= minimumLoad(def, unit) - 1e-6) {
      const kg = L - step;
      return build(kg, cap, why(`Short of ${tt(cap)} → ${fmt(kg)}`, `Last time ${fmt(L)} for ${tt(best)} of ${tt(cap)} → ${fmt(kg)} for the full ${tt(cap)}, tall and steady.`), "history");
    }
    const t = Math.min(cap, Math.max(range.repMin, best + (isCarry ? CARRY_STEP_M : HOLD_STEP_S)));
    return build(L, t, why(`Last ${tt(best)} → aim for ${tt(t)}`, `Last time ${tt(best)} → aim for ${tt(t)}.`), L > 0 ? "history" : "bodyweight");
  }

  // ── reps → load (bodyweight) ──
  if (mode === "reps_to_load" && (!lastLoaded || def.tracking === "bodyweight_reps")) {
    // Onto a weighted rung (pull-ups at the top of their range): start with the smallest plate, not "weighted" at zero.
    if (rung.move && rung.move.direction === "up" && def.id.startsWith("weighted_") && canAddLoad(def, ctx.equipment)) return build(step, range.repMin, why(`Start with ${fmt(step)} added`, `Start with ${fmt(step)} added for ${formatTarget(range.repMin)}.`), "history");
    if (!last) {
      return build(0, range.repMin, why(`Bodyweight, ${formatTarget(range)}`, `Bodyweight — ${formatTarget(range)}, stopping with ${rirPhrase(rir(0))}.`), "bodyweight");
    }
    const reps = achieved(def, last);
    const minReps = Math.min(...reps);
    const L = last.topMassKg;
    const lastText = `Last time ${L > 0 ? fmt(L) + " added × " : ""}${reps.join(", ")}`;
    if (rung.move) return build(0, range.repMin, why(`Start at ${formatTarget(range)}`, `Start at ${formatTarget(range)}.`), "bodyweight");
    const stallInfo = detectStall(def, sessions, byId, range.repMin);
    if (stallInfo.stalled && def.ladder) {
      const idx = def.ladder.indexOf(def.id);
      const prevId = idx > 0 ? def.ladder[idx - 1] : undefined;
      const prev = prevId ? getExercise(prevId, ctx.custom) : undefined;
      if (prev && rungEligible(prev, { ...ctx, profile: { ...ctx.profile, experience: "advanced" } })) {
        stall = { action: "step_down", detail: `No progress in three hard sessions → ${prev.name} for higher reps this block, then back up.` };
        return { ...build(0, prev.defaults.repMax, why(`Stalled → ${prev.name} this block`, stall.detail), "bodyweight"), exerciseId: prev.id, repRange: { repMin: prev.defaults.repMin, repMax: prev.defaults.repMax }, ladder: { from: def.id, to: prev.id, direction: "down" } };
      }
    }
    if (minReps >= range.repMax) {
      if (canAddLoad(def, ctx.equipment) && (L > 0 || (def.ladder ? def.ladder[def.ladder.length - 1] === def.id : true))) {
        const kg = L + step;
        return build(kg, range.repMin, why(`Top of the range → add ${fmt(step)}`, `${lastText} — the top of the range → add ${fmt(step)} (${fmt(kg)} total added), back to ${formatTarget(range.repMin)}.`), "history");
      }
      const cap = range.repMax + BODYWEIGHT_EXTEND;
      const t = Math.min(cap, Math.max(...reps) + 1);
      range = { repMin: range.repMin, repMax: cap };
      if (minReps >= cap) return build(L, cap, why("Maxed reps → slow the lowering", `${lastText}. Make every rep harder: 3-second lowering and a pause at the bottom.`), L > 0 ? "history" : "bodyweight");
      return build(L, t, why(`Last ${repsShort(reps)} → aim for ${t}`, `${lastText} → extend to ${formatTarget(t)}.`), L > 0 ? "history" : "bodyweight");
    }
    if (minReps <= range.repMin - 2) return build(L, range.repMin, why(`Last ${repsShort(reps)} → work back up to ${range.repMin}`, `${lastText} → hold and work back up to ${range.repMin}.`), L > 0 ? "history" : "bodyweight");
    const perSet = reps.map((r) => Math.min(range.repMax, Math.max(range.repMin, r + ((last.rir ?? 1) === 0 ? 0 : 1))));
    while (perSet.length < n) perSet.push(perSet[perSet.length - 1] ?? range.repMin);
    return build(L, perSet.slice(0, n), why(`Last ${repsShort(reps)} → one more rep a set`, `${lastText} → one more rep a set (${perSet.slice(0, n).join(", ")}), ${rirPhrase(rir(0))}.`), L > 0 ? "history" : "bodyweight");
  }

  // ── loaded modes ──
  const repTarget = mode === "linear" ? linearTarget(range) : range.repMin;
  if (!lastLoaded) {
    const start = estimateStart(def, ctx, repTarget);
    if (mode === "top_set") return topSet(start.kg, repTarget, why(start.brief, start.why), start.source);
    return build(start.kg, repTarget, why(start.brief, start.why), start.source);
  }

  const L = lastLoaded.topMassKg;
  const days = (ctx.asOf - lastLoaded.at) / MS_PER_DAY;
  // Effort of the last session: the average of logged per-set RIRs (a last set at 0 after three
  // at 2 is normal fatigue, not an overshoot), else the post-exercise RIR.
  // A session that worked its way up (finding the weight) counts from the load it ended on.
  const loggedSetRirs = lastLoaded.settledRirs.filter((r): r is number => r != null);
  const lastRir = loggedSetRirs.length >= 2 ? Math.round(loggedSetRirs.reduce((a, b) => a + b, 0) / loggedSetRirs.length) : lastLoaded.rir;
  const lastReps = lastLoaded.topSetReps;
  const minReps = Math.min(...lastReps);
  const base = `Last time ${fmt(L)} × ${lastReps.join(", ")}${lastRir != null ? ` (${lastRir} in reserve)` : ""}`;

  // Layoff: exercise last trained before the gap → re-base from e1RM with the tier's cut.
  if (ctx.layoff && ctx.layoff.tier !== "none" && lastLoaded.at < (ctx.layoff.returnedAt ?? Number.POSITIVE_INFINITY)) {
    const e = lastLoaded.e1rmKg;
    const kg = Math.min(floorLoad(loadForReps(e, repTarget + rir(0)) * (1 - ctx.layoff.loadCut), def, unit), floorLoad(L * (1 - ctx.layoff.loadCut), def, unit));
    const reason = why(`Back after ${ctx.layoff.gapDays} days: ${Math.round(ctx.layoff.loadCut * 100)}% lighter`, `Welcome back — ${ctx.layoff.gapDays} days since you last trained, so we start ${Math.round(ctx.layoff.loadCut * 100)}% lighter (${fmt(kg)}) and build back up.`);
    return mode === "top_set" ? topSet(kg, repTarget, reason, "e1rm") : build(kg, repTarget, reason, "e1rm");
  }

  // Power work stays crisp: fixed reps at the bottom of its range, never widened into
  // conditioning; one load step after two clean sessions (every rep at 3+ in reserve).
  if (role === "power" && mode === "double") {
    const T = range.repMin;
    range = { repMin: T, repMax: T };
    const normal = loaded.filter((x) => !byId.get(x.workoutId)?.isDeload);
    const ref = normal[normal.length - 1] ?? lastLoaded;
    const P = ref.topMassKg;
    const clean = (x: ExerciseSession) => Math.abs(x.topMassKg - P) < 1e-6 && x.topSetReps.length > 0 && Math.min(...x.topSetReps) >= T && (sessionRir(x) ?? 0) >= POWER_CLEAN_RIR;
    const recent = normal.slice(-POWER_CLEAN_SESSIONS);
    if (ctx.deload) return build(P, T, why(`Hold ${fmt(P)}: ${T} fast reps`, `Power work stays at ${T} fast reps.`), "history");
    if (recent.length === POWER_CLEAN_SESSIONS && recent.every(clean)) {
      const kg = P + step;
      return build(kg, T, why(`Two crisp sessions → ${fmt(kg)}`, `Two sessions of ${fmt(P)} × ${T} with plenty in reserve → ${fmt(kg)}, still ${T} fast reps.`), "history");
    }
    // Well short of the reps (3+ missing): the load is too heavy to move fast; one step back.
    if (Math.min(...ref.topSetReps) <= T - 3 && P - step >= minimumLoad(def, unit) - 1e-6) {
      const kg = P - step;
      return build(kg, T, why(`Short of ${T} fast reps → back to ${fmt(kg)}`, `Last time ${fmt(P)} × ${ref.topSetReps.join(", ")} — power work is ${T} fast reps, so back to ${fmt(kg)} and move it crisply.`), "history");
    }
    const slow = Math.min(...ref.topSetReps) < T || (sessionRir(ref) ?? POWER_CLEAN_RIR) <= 1;
    return build(P, T, why(slow ? `Reps slowed → hold ${fmt(P)}, ${T} fast reps` : `Hold ${fmt(P)}: ${T} fast reps`, slow ? `Last time ${fmt(P)} × ${ref.topSetReps.join(", ")} — power work stays fast and crisp, so the load holds until it moves easily.` : `Power work stays at ${T} fast reps; the load goes up after two crisp sessions at ${fmt(P)}.`), "history");
  }

  // After a deload: the new block starts just above where the last one started, never more than
  // 10% under the peak (§3.5) — room to build past the peak instead of grinding from it.
  if (byId.get(lastLoaded.workoutId)?.isDeload && !ctx.deload) {
    const pre = slotLoaded.filter((x) => !byId.get(x.workoutId)?.isDeload);
    const peak = pre[pre.length - 1];
    if (peak) {
      let k = slotLoaded.indexOf(peak);
      while (k > 0 && !byId.get(slotLoaded[k - 1]!.workoutId)?.isDeload) k--;
      const start = slotLoaded[k]!;
      const lo = floorLoad(peak.topMassKg * RESTART_FLOOR, def, unit);
      const kg = Math.min(peak.topMassKg, Math.max(lo, start.topMassKg + step));
      const atPeak = Math.abs(kg - peak.topMassKg) < 1e-6;
      const reason = atPeak
        ? why(`New block: back at ${fmt(kg)}`, `New block after the deload: back at your peak load of ${fmt(kg)}, aiming for the reps you earned there before stepping up.`)
        : why(`New block: ${fmt(kg)}, a step under your peak`, `New block after the deload: ${fmt(kg)} — a step back from your peak of ${fmt(peak.topMassKg)} (last block started at ${fmt(start.topMassKg)}), so you build past it rather than grind from it.`);
      if (mode === "top_set") return topSet(kg, repTarget, reason, "history");
      const ePeak = peak.e1rmKg;
      // At the peak's own load the reps it earned stand (the RIR-aware e1RM caps at 12 reps and
      // would hand back fewer than were done); lighter loads take reps from the e1RM.
      const samePeak = Math.abs(kg - peak.topMassKg) < 1e-6;
      const reps = Array.from({ length: n }, (_, i) => {
        const fromE1rm = Math.floor(30 * (ePeak / kg - 1) - rir(i) - 0.5 * i);
        const k = Math.min(i, peak.topSetReps.length - 1);
        const setRir = peak.settledRirs[k] ?? peak.rir;
        // Reps at the target reserve: what was done, give or take the reserve it was done at.
        const earned = samePeak && k >= 0 ? (peak.topSetReps[k] ?? 0) + (setRir != null ? setRir - rir(i) : 0) : 0;
        return Math.max(range.repMin, Math.min(range.repMax, Math.max(fromE1rm, earned)));
      });
      return build(kg, mode === "linear" ? repTarget : reps, reason, "history");
    }
  }

  // The last set at this load still had 4 or more in reserve: the load was far too light, not one
  // step too light. Start from the lifter's own answer (§3.6a) instead of climbing 10% a session.
  const left = lastLoaded.settledRirs.slice(0, lastLoaded.topSetReps.length).findLast((r) => r != null) ?? null;
  if (left != null && left >= FAR_TOO_LIGHT_RIR && days <= STALE_DAYS && !byId.get(lastLoaded.workoutId)?.isDeload) {
    const kg = floorLoad(correctedLoadKg({ massKg: L, reps: lastReps[lastReps.length - 1] ?? repTarget }, left, { reps: repTarget, rir: rir(0) }), def, unit);
    if (kg > L + 1e-6) {
      const had = left >= 10 ? "10+" : `about ${left}`;
      const reason = why(`${had.charAt(0).toUpperCase()}${had.slice(1)} left last time → ${fmt(kg)}`, `Last time ${fmt(L)} × ${lastReps.join(", ")} with ${had} reps left — too light → ${fmt(kg)} for ${formatTarget(repTarget)} with ${rirPhrase(rir(0))}.`);
      return mode === "top_set" ? topSet(kg, repTarget, reason, "history") : build(kg, repTarget, reason, "history");
    }
  }

  // Per-exercise staleness or a changed rep range → re-base from the recent best e1RM.
  const widenTop = def.tracking === "weight_reps" && step / Math.max(1e-6, effectiveLoad(def, L, ctx.bodyMassKg)) > LARGE_JUMP ? range.repMax + WIDEN_REPS : range.repMax;
  const avgReps = lastReps.reduce((a, b) => a + b, 0) / Math.max(1, lastReps.length);
  const prevTarget = lastLoaded.target;
  const shiftedBefore = prevTarget && prevTarget.repMin === range.repMin + STALL_SHIFT_REPS;
  const rangeChanged = !shiftedBefore && (avgReps < range.repMin - 2 || avgReps > widenTop + 2);
  if (days > STALE_DAYS || rangeChanged) {
    const best = bestE1rm(ctx.workouts, def.id, { asOf: ctx.asOf, since: ctx.asOf - E1RM_WINDOW_DAYS * MS_PER_DAY, benchmarks: ctx.benchmarks });
    const e = best?.e1rmKg ?? lastLoaded.e1rmKg;
    const detrain = days > STALE_DAYS ? 0.9 : 1;
    let kg = floorLoad(loadForReps(e, repTarget + rir(0)) * detrain, def, unit);
    if (kg > L * (1 + MAX_JUMP)) kg = floorLoad(L * (1 + MAX_JUMP), def, unit);
    const reason = days > STALE_DAYS ? `${Math.round(days)} days since you last trained it, so −10%` : "new rep range";
    const full = why(days > STALE_DAYS ? `${Math.round(days)} days off → ${fmt(kg)}, 10% lighter` : `New rep range → ${fmt(kg)} from your 1RM`, `From your estimated 1RM of ${fmt(e)}: ${fmt(kg)} for ${formatTarget(repTarget)} with ${rirPhrase(rir(0))} (${reason}).`);
    return mode === "top_set" ? topSet(kg, repTarget, full, "e1rm") : build(kg, repTarget, full, "e1rm");
  }

  // Stalls.
  const stallInfo = detectStall(def, loaded, byId, plannedRange.repMin);
  if (stallInfo.stalled) {
    if (mode === "linear") {
      const kg = floorLoad(L * LINEAR_RESET, def, unit);
      stall = { action: "reset", detail: `No progress in three hard sessions at ${fmt(L)} → reset 10% to ${fmt(kg)} and rebuild.` };
      return build(kg, repTarget, why(`Stalled at ${fmt(L)} → reset to ${fmt(kg)}`, stall.detail), "history");
    }
    if (stallInfo.shifted) {
      const alt = rotationFor(def, ctx);
      const pos = ctx.position;
      const lastBlock = pos?.previousBlockStart != null && pos.blockStart != null && stallInfo.lastAt != null && stallInfo.lastAt >= pos.previousBlockStart && stallInfo.lastAt < pos.blockStart;
      if (alt && lastBlock && pos?.weekInBlock === 1) {
        stall = { action: "rotate", detail: `${def.name} stalled twice last block → ${alt.name} this block for a fresh stimulus.`, rotateTo: alt.id };
      } else {
        stall = { action: "hold", detail: `Still stuck at ${fmt(L)} after the rep change → hold; ${alt ? `${alt.name} replaces it next block` : "a variation comes in next block"}.` };
        range = { repMin: range.repMin + STALL_SHIFT_REPS, repMax: range.repMax + STALL_SHIFT_REPS };
        const held = why(`Still stuck → hold ${fmt(L)}, ${formatTarget(range)}`, stall.detail);
        return mode === "top_set" ? topSet(L, range.repMin, held, "history") : build(L, range.repMin, held, "history");
      }
    } else {
      const kg = floorLoad(L * STALL_DROP, def, unit);
      range = { repMin: range.repMin + STALL_SHIFT_REPS, repMax: range.repMax + STALL_SHIFT_REPS };
      stall = { action: "drop_and_shift", detail: `No progress in three hard sessions at ${fmt(L)} → ${fmt(kg)} and ${formatTarget(range)} for the rest of the block.` };
      const dropped = why(`Stalled → ${fmt(kg)} for ${formatTarget(range)}`, stall.detail);
      return mode === "top_set" ? topSet(kg, range.repMin, dropped, "history") : build(kg, range.repMin, dropped, "history");
    }
  }
  // A shift from an earlier stall response holds for the rest of that block.
  if (shiftedBefore && prevTarget) {
    const sameBlock = lastLoaded.at >= (ctx.position?.blockStart ?? Number.NEGATIVE_INFINITY);
    if (sameBlock) range = { repMin: prevTarget.repMin, repMax: prevTarget.repMax };
  }
  // A widened range (the next load step is a big jump) holds until every set completes it: one
  // short last set must not drop the targets back under the old top and stall the lift there.
  // (A session built in a widened range shows the plan's range with per-set targets past it.)
  const prevWide = Math.max(0, ...targetsOf(byId.get(lastLoaded.workoutId), def.id, L).map((t) => t ?? 0)) > range.repMax;
  if (mode === "double" && widenTop > range.repMax && (prevTarget?.repMax === widenTop || prevWide) && minReps < widenTop) range = { repMin: range.repMin, repMax: widenTop };

  const progressed = (factor: number): number => {
    let kg = round(L * factor, def, unit);
    if (kg <= L + 1e-6) kg = L + step;
    const cap = L * (1 + MAX_JUMP);
    if (kg > cap + 1e-6) kg = Math.max(floorLoad(cap, def, unit), L + step);
    return kg;
  };

  if (mode === "linear") {
    const T = repTarget;
    if (minReps >= T) {
      if (lastRir === 0) return build(L, T, why(`Last was a grind → repeat ${fmt(L)}`, `${base} — every rep, but a grind → repeat ${fmt(L)} and own it.`), "history");
      const kg = progressed((lastRir ?? 1) >= 3 ? 1.05 : 1.0001);
      return build(kg, T, why(`Every set at ${T} → ${fmt(kg)}`, `${base} — every set at ${T} → ${fmt(kg)} × ${T}, ${rirPhrase(rir(0))}.`), "history");
    }
    let misses = 0;
    for (let i = loaded.length - 1; i >= 0; i--) {
      const s = loaded[i]!;
      if (Math.abs(s.topMassKg - L) > 1e-6 || Math.min(...s.topSetReps) >= T) break;
      misses++;
    }
    if (misses >= 3) {
      const kg = floorLoad(L * LINEAR_RESET, def, unit);
      stall = { action: "reset", detail: `Missed ${formatTarget(T)} at ${fmt(L)} three times → reset 10% to ${fmt(kg)} and rebuild.` };
      return build(kg, T, why(`Missed ${T} three times → reset to ${fmt(kg)}`, stall.detail), "history");
    }
    return build(L, T, why(`Short of ${T} → repeat ${fmt(L)}`, `${base} — short of ${T} → repeat ${fmt(L)}${misses >= 2 ? " once more" : ""}.`), "history");
  }

  if (mode === "top_set") {
    const T = repTarget;
    const topRir = lastRir ?? byId.get(lastLoaded.workoutId)?.exercises.find((e) => e.exerciseId === def.id)?.sets.find((s) => s.kind === "working")?.targetRir ?? 2;
    const topReps = lastReps[0] ?? T;
    const e = epley(L, effectiveReps(topReps, topRir));
    let kg = floorLoad(loadForReps(e, T + rir(0)), def, unit);
    const lastT = lastLoaded.target?.repMin ?? T;
    if (lastRir === 0) kg = Math.min(kg, L);
    else if (topReps >= lastT && T <= lastT && kg <= L + 1e-6 && topRir >= 1) kg = L + step;
    if ((lastRir ?? 2) >= 3 && T <= lastT && kg < L + 2 * step && L + 2 * step <= L * (1 + MAX_JUMP)) kg = L + 2 * step;
    if (kg > L * (1 + MAX_JUMP) + 1e-6) kg = Math.max(floorLoad(L * (1 + MAX_JUMP), def, unit), Math.min(kg, L + step));
    if (minReps <= range.repMin - 2 && T <= lastT) kg = Math.min(kg, floorLoad(L * 0.95, def, unit));
    return topSet(kg, T, why(`Top set ${fmt(kg)} × ${T}, back-offs at 90%`, `${base} → top set ${fmt(kg)} × ${T} with ${rirPhrase(rir(0))}, back-offs at 90%.`), "history");
  }

  // double progression
  // Reps the lifter can do at `kg` leaving the target in reserve, from the RIR-aware e1RM of the
  // last session, with half a rep less per later set (normal within-session fatigue).
  const e = lastLoaded.e1rmKg;
  const repsAt = (kg: number, i: number) => (kg > 0 && e > 0 ? Math.floor(30 * (e / kg - 1) - rir(i) - 0.5 * i) : 0);
  /**
   * Reps at `kg` from the last session's own set at the same position (reps + its reserve,
   * uncapped Epley): accurate for the small step after a completed range, where the capped
   * e1RM would drop a 12-rep lifter to 7 for a 2.5% jump. Never more than the reps last done.
   */
  const repsFromLast = (kg: number, i: number) => {
    const k = Math.min(i, lastReps.length - 1);
    const r = lastReps[k] ?? 0;
    const setRir = lastLoaded.settledRirs[k] ?? lastRir;
    if (!(kg > 0) || r <= 0 || setRir == null) return 0;
    return Math.min(r, Math.floor(30 * ((L * (1 + (r + setRir) / 30)) / kg - 1) - rir(i)));
  };
  const targetsAt = (kg: number, lo: number, hi: number, floorReps?: readonly number[]) =>
    Array.from({ length: n }, (_, i) => Math.max(lo, Math.min(hi, Math.max(floorReps?.[i] ?? 0, repsAt(kg, i)))));
  const missedHard = minReps <= range.repMin - 2 && (lastRir == null || lastRir <= 1);
  if (missedHard) {
    const kg = Math.min(round(L * 0.9, def, unit), L - step);
    const lighter = Math.max(minimumLoad(def, unit), kg);
    return build(lighter, range.repMin, why(`Under ${range.repMin} reps → ${fmt(lighter)}, 10% lighter`, `${base}, 2+ reps under the floor of ${range.repMin} → −10%.`), "history");
  }
  if (minReps < range.repMin) return build(L, range.repMin, why(`Just under ${range.repMin} → hold ${fmt(L)}`, `${base}, just under ${formatTarget(range.repMin)} → hold and own it.`), "history");
  // A big jump (light dumbbells) waits for the whole widened range instead (§3.4 safety).
  const bigJump = def.tracking === "weight_reps" && step / Math.max(1e-6, effectiveLoad(def, L, ctx.bodyMassKg)) > LARGE_JUMP;
  // The engine's own per-set targets allow for fatigue (12, 11, 11, 10): every target met with
  // the first set at the top means the range is done — waiting for 12 on every set never comes.
  const lastTargets = targetsOf(byId.get(lastLoaded.workoutId), def.id, L);
  const knownTargets = lastTargets.length === lastReps.length && lastTargets.every((t) => t != null);
  const metTargets = knownTargets && lastTargets.every((t, i) => (lastReps[i] ?? 0) >= t!);
  const readyByTargets = !bigJump && metTargets && (lastReps[0] ?? 0) >= widenTop;
  // Same load, same lifter: the first set's reps plus what it had left over the target reserve
  // (inverting the capped e1RM would say 12 reps at 2 in reserve are "10 reps possible") — as
  // long as the later sets held up (their targets met, or within two reps of the top).
  const firstRir = lastLoaded.settledRirs[0] ?? lastLoaded.rir;
  const firstCould = firstRir != null ? (lastReps[0] ?? 0) + Math.max(0, firstRir - rir(0)) : 0;
  const heldUp = knownTargets ? metTargets : minReps >= widenTop - 2;
  const readyByEffort = lastRir != null && (repsAt(L, 0) >= widenTop || (!bigJump && heldUp && firstCould >= widenTop));
  if (minReps >= widenTop || readyByEffort || readyByTargets || (lastRir == null && minReps >= range.repMax && widenTop === range.repMax)) {
    if (lastRir === 0) return build(L, targetsAt(L, range.repMin, range.repMax), why(`Top of the range, nothing left → hold ${fmt(L)}`, `${base} — the top of the range, but with nothing left → hold and own it before adding load.`), "history");
    const kg = progressed(lastRir != null && lastRir >= 3 ? 1.05 : 1.025);
    const reps = targetsAt(kg, range.repMin, range.repMax, lastReps.map((_, i) => repsFromLast(kg, i)));
    const widened = widenTop > range.repMax ? ` (the ${fmt(step)} jump is big, so you earned it at ${formatTarget(widenTop)})` : "";
    const because = minReps >= widenTop ? `every set at the top${widened}` : readyByTargets ? `every target met, the first set at the top${widened}` : `the top of the range is there with ${rirPhrase(rir(0))}`;
    return build(kg, reps, why(`Top of the range → ${fmt(kg)}`, `${base} — ${because} → ${fmt(kg)}, aim for ${reps.join(", ")} with ${rirPhrase(rir(0))}.`), "history");
  }
  if (minReps >= range.repMax && widenTop > range.repMax) {
    range = { repMin: range.repMin, repMax: widenTop };
    const perSet = targetsAt(L, range.repMin, widenTop, lastReps.map((r) => Math.min(widenTop, r + 1)));
    return build(L, perSet, why(`${fmt(step)} jump next → ${Math.max(...perSet)} reps first`, `${base} — the next step (${fmt(step)}) is a big jump at this weight, so build past the top of the range to ${formatTarget(widenTop)} at ${fmt(L)} first, then step up.`), "history");
  }
  if (lastRir != null && lastRir >= 3 && L + step <= L * (1 + MAX_JUMP) + 1e-6) {
    const kg = L + step;
    const reps = targetsAt(kg, range.repMin, range.repMax, lastReps.map((r) => Math.max(range.repMin, r - 1)));
    return build(kg, reps, why(`Too easy last time → ${fmt(kg)}`, `${base} — too easy → ${fmt(kg)} now, aim for ${reps.join(", ")} with ${rirPhrase(rir(0))}.`), "history");
  }
  const add = lastRir === 0 ? 0 : 1;
  const perSet = Array.from({ length: n }, (_, i) => {
    const last = lastReps[i] ?? lastReps[lastReps.length - 1] ?? range.repMin;
    const byEffort = lastRir != null && lastRir > 0 ? Math.min(last + 2, repsAt(L, i)) : 0;
    return Math.min(range.repMax, Math.max(range.repMin, last + add, byEffort));
  });
  return build(L, perSet, why(`Hold ${fmt(L)}, add reps to ${range.repMax}`, `${base} → hold ${fmt(L)} and add reps toward ${range.repMax} (${perSet.join(", ")}), ${rirPhrase(rir(0))}.`), "history");

  function topSet(kg: number, T: number, why: Reason, source: LoadSource): SetsRecommendation {
    const back = floorLoad(kg * BACKOFF_FACTOR, def, unit);
    const backReps = Math.min(range.repMax, T + 2);
    const kinds: SetTarget["kind"][] = Array.from({ length: n }, (_, i) => (i === 0 ? "top" : "backoff"));
    const r = build(kg, [T, ...Array.from({ length: n - 1 }, () => backReps)], why, source, kinds);
    if (ctx.deload) return r;
    return { ...r, sets: r.sets.map((s, i) => (i === 0 ? s : { ...s, massKg: Math.min(back, s.massKg) })) };
  }
}

function rotationFor(def: ExerciseDefinition, ctx: ProgressionContext): ExerciseDefinition | undefined {
  return alternativesFor(def, {
    equipment: ctx.equipment,
    exclude: [...(ctx.usedIds ?? [])],
    avoid: ctx.avoid,
    maxDifficulty: ctx.profile.experience,
    custom: ctx.custom,
    limit: 3,
  }).find((a) => a.tracking === def.tracking && a.compound === def.compound);
}

// ───────────────────────────── starting loads ─────────────────────────────

export const EXPERIENCE_FACTOR = { beginner: 0.65, intermediate: 1.0, advanced: 1.25 } as const;
export const CONSERVATIVE_START = 0.8;

/** Women's strength relative to men's, from the medians of the strength standards tables. */
export function sexFactor(sex: Profile["sex"], exercise: Pick<ExerciseDefinition, "pattern">): number {
  if (sex === "male") return 1;
  switch (exercise.pattern) {
    case "squat":
    case "hinge":
    case "lunge":
      return 0.75;
    case "carry":
      return 0.7;
    case "push":
    case "pull":
    case "isolation":
      return 0.6;
    default:
      return 0.65;
  }
}

/** Age decline relative to under-40s, from the medians of the strength standards tables. */
export function ageFactor(age: number): number {
  if (age < 40) return 1;
  if (age < 50) return 0.95;
  if (age < 60) return 0.85;
  return 0.7;
}

/** 1RM ratios relative to a parent lift (per hand for per-side exercises). */
export const DERIVED_RATIOS: Readonly<Record<Id, { from: Id; ratio: number }>> = {
  incline_bench: { from: "bench_press", ratio: 0.85 },
  close_grip_bench: { from: "bench_press", ratio: 0.9 },
  incline_db_press: { from: "bench_press", ratio: 0.35 },
  db_bench_press: { from: "bench_press", ratio: 0.38 },
  db_floor_press: { from: "bench_press", ratio: 0.35 },
  ohp: { from: "bench_press", ratio: 0.62 },
  db_ohp: { from: "bench_press", ratio: 0.25 },
  front_squat: { from: "back_squat", ratio: 0.8 },
  box_squat: { from: "back_squat", ratio: 0.9 },
  leg_press: { from: "back_squat", ratio: 1.5 },
  bulgarian_split_squat: { from: "back_squat", ratio: 0.3 },
  walking_lunge: { from: "back_squat", ratio: 0.25 },
  reverse_lunge: { from: "back_squat", ratio: 0.25 },
  goblet_squat: { from: "back_squat", ratio: 0.35 },
  deadlift: { from: "trap_bar_deadlift", ratio: 0.95 },
  rdl: { from: "trap_bar_deadlift", ratio: 0.67 },
  single_leg_rdl: { from: "trap_bar_deadlift", ratio: 0.19 },
  db_rdl: { from: "trap_bar_deadlift", ratio: 0.25 },
  hip_thrust: { from: "trap_bar_deadlift", ratio: 0.9 },
};

/** Reps credited above the target when starting from an e1RM: lands the first set at ~2 RIR. */
export const START_RIR = 2;
/** Derived ratios are approximate: one more rep of margin. */
export const DERIVED_EXTRA_RIR = 1;

/** Conservative first-session load: own 1RM → parent lift → bodyweight estimate. */
export function estimateStart(def: ExerciseDefinition, ctx: ProgressionContext, reps: number): { kg: number; why: string; brief: string; source: LoadSource } {
  const unit = ctx.unit ?? "kg";
  const fmt = (kg: number) => formatMass(kg, unit);
  const direct = bestE1rm(ctx.workouts, def.id, { asOf: ctx.asOf, benchmarks: ctx.benchmarks });
  if (direct) {
    const kg = floorLoad(Math.min(loadForReps(direct.e1rmKg, reps + START_RIR), direct.e1rmKg * START_CAP), def, unit);
    return { kg, why: `From your 1RM of ${fmt(direct.e1rmKg)}: ${fmt(kg)} for ${formatTarget(reps)} should leave 1–2 in reserve.`, brief: `From your 1RM of ${fmt(direct.e1rmKg)}`, source: "e1rm" };
  }
  const derived = DERIVED_RATIOS[def.id];
  if (derived) {
    const parent = bestE1rm(ctx.workouts, derived.from, { asOf: ctx.asOf, since: ctx.asOf - E1RM_WINDOW_DAYS * MS_PER_DAY, benchmarks: ctx.benchmarks });
    if (parent) {
      const est = parent.e1rmKg * derived.ratio;
      const kg = floorLoad(Math.min(loadForReps(est, reps + START_RIR + DERIVED_EXTRA_RIR), est * START_CAP), def, unit);
      const parentName = getExercise(derived.from)?.name ?? derived.from;
      return { kg, why: `From your ${parentName} 1RM of ${fmt(parent.e1rmKg)}: ${fmt(kg)} for ${formatTarget(reps)}, a little in hand on a new lift.`, brief: `New lift: from your ${parentName} 1RM`, source: "derived" };
    }
  }
  const age = ageFrom(ctx.profile.birthYear, ctx.asOf);
  // Multipliers are typical working loads for ~8–10 reps; scale to the target reps by Epley.
  // The previous engine scaled by the prescribed range's top; kept so first sessions stay as light.
  const top = ctx.target?.repMax ?? def.defaults.repMax;
  void reps;
  const repAdjust = loadForReps(1, top + 1) / loadForReps(1, def.defaults.repMax + 1);
  const raw = ctx.bodyMassKg * def.bodyweightMultiplier * EXPERIENCE_FACTOR[ctx.profile.experience] * sexFactor(ctx.profile.sex, def) * ageFactor(age) * CONSERVATIVE_START * Math.min(1.15, repAdjust);
  return { kg: floorLoad(raw, def, unit), why: `A conservative start from your bodyweight and ${ctx.profile.experience} level. After the first set, say how many more you could have done and the rest adjusts.`, brief: "A careful first guess; set 1 finds your weight", source: "estimate" };
}
