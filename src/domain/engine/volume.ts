/**
 * The volume model and plan audit (PROGRAMMING.md §3.1).
 *
 * A hard set is a working set taken within about four reps of failure. Each counts 1.0 for every
 * primary muscle and 0.5 for every secondary muscle. Primer (McGill) and power sets are kept far
 * from failure by design, so they are not hard sets; carries and core work are.
 *
 * Weekly bands per muscle (hard sets) by goal × experience come from the dose–response
 * literature (Schoenfeld, Ogborn & Krieger 2017; Baz-Valle et al. 2022; Pelland et al. 2024):
 * roughly 10–20 weekly sets maximise hypertrophy in trained lifters, fewer suffice for strength
 * and health, and about 4 sets is the minimum that reliably maintains or builds muscle. Small
 * muscles that get heavy indirect work take the lower half of the band. The training emphasis
 * picks the target inside the band; focus muscles target the top, excluded muscles zero.
 *
 * `auditProgram` works on any plan (generated, library, custom, AI): volume table, pattern and
 * plane coverage, minutes per day, balance checks and plain-language errors and notes.
 */
import { ALL_MUSCLE_GROUPS, getExercise, isAvailable, type CustomLookup } from "../catalog/exercises";
import type {
  Equipment,
  ExerciseDefinition,
  ExperienceLevel,
  MovementPattern,
  MuscleGroup,
  Program,
  ProgramExercise,
  TrainingEmphasis,
  TrainingGoal,
} from "../types";
import { RACE_STATIONS, stationsTrained } from "./metcon";
import { countsAsPull, METCON_SET_CREDIT, emphasisForGoal, hardSetCredit, inferRole, isBracingCore, isCardio, isPower, isUnilateralLower, planeOf, redundantGroups, type Plane } from "./roles";
import { estimateSessionMinutes } from "./time";

/** Hard-set credit for a primary and a secondary muscle. */
export const PRIMARY_CREDIT = 1;
export const SECONDARY_CREDIT = 0.5;
/** Minimum effective dose: weekly hard sets below this barely maintain a muscle. */
export const MIN_EFFECTIVE_SETS = 4;
/** Above this many hard sets for one muscle in one session, extra sets add little (note). */
export const SESSION_SET_SOFT_CAP = 10;
/** Above this it is junk volume (error). */
export const SESSION_SET_HARD_CAP = 14;
/** Weekly volume above band max × this is an error (recoverable volume exceeded). */
export const EXCESSIVE_FACTOR = 1.5;

export type Band = readonly [min: number, max: number];

/** Weekly hard sets per muscle group, PROGRAMMING.md §3.1. */
export const VOLUME_BANDS: Readonly<Record<TrainingGoal, Record<ExperienceLevel, Band>>> = {
  build_muscle: { beginner: [8, 12], intermediate: [12, 18], advanced: [14, 22] },
  increase_strength: { beginner: [6, 10], intermediate: [8, 14], advanced: [10, 16] },
  longevity: { beginner: [6, 10], intermediate: [8, 12], advanced: [8, 14] },
  general_fitness: { beginner: [6, 10], intermediate: [8, 12], advanced: [8, 14] },
  get_lean: { beginner: [6, 10], intermediate: [8, 12], advanced: [10, 14] },
  // Running decides the race, so lifting stays at a dose that builds strength without costing the runs (§3.9).
  hyrox: { beginner: [4, 9], intermediate: [5, 12], advanced: [6, 14] },
};

/** Small muscles with plenty of indirect work from compounds: they take the lower half of the band. */
export const SMALL_MUSCLES: ReadonlySet<MuscleGroup> = new Set(["biceps", "triceps", "calves"]);
/**
 * Muscles trained mostly as a by-product: grip and traps work hard in every pull, hinge and
 * carry, recover quickly, and coaches rarely program them directly. Their band runs from the
 * minimum effective dose (4) to the band top, and the generator aims at the bottom of it: it
 * never adds direct trap or forearm work just to climb inside the band.
 */
export const INDIRECT_MUSCLES: ReadonlySet<MuscleGroup> = new Set(["forearms", "traps"]);
/**
 * "Core" is the whole trunk — abs, obliques and spinal erectors — braced in nearly every standing
 * lift, so half-credit from squats, presses, rows, hinges and carries piles up fast. Trunk muscles
 * recover quickly from isometric bracing; their band top sits 25% higher than other muscles'.
 */
export const CORE_TOP_FACTOR = 1.25;
/**
 * Nearly every race station lands on the quads and glutes, light and stopped far short of failure.
 * A race week carries more of that work than of heavy sets, so their band tops sit higher; the
 * target the lifts aim at does not move.
 */
export const RACE_LEG_TOP_FACTOR = 1.75;
/** Muscles whose absence is a programming error, not a detail. */
export const MAJOR_MUSCLES: ReadonlySet<MuscleGroup> = new Set(["chest", "back", "shoulders", "quads", "hamstrings", "glutes", "core"]);

/** Where the target sits inside the band for each emphasis (0 = min, 1 = max). */
export const EMPHASIS_TARGET: Readonly<Record<TrainingEmphasis, number>> = { strength: 0.25, balanced: 0.5, hypertrophy: 0.8 };

export interface MuscleTarget {
  min: number;
  max: number;
  /** Where the generator aims. */
  target: number;
  focus: boolean;
  excluded: boolean;
}

export interface VolumeContext {
  goal: TrainingGoal;
  experience: ExperienceLevel;
  emphasis?: TrainingEmphasis | null;
  focusMuscles?: readonly MuscleGroup[];
  excludeMuscles?: readonly MuscleGroup[];
}

/** Weekly target per muscle for a lifter. */
export function volumeTargets(ctx: VolumeContext): Record<MuscleGroup, MuscleTarget> {
  const [lo, hi] = VOLUME_BANDS[ctx.goal][ctx.experience];
  const emphasis = ctx.emphasis ?? emphasisForGoal(ctx.goal);
  const pos = EMPHASIS_TARGET[emphasis];
  const out = {} as Record<MuscleGroup, MuscleTarget>;
  for (const m of ALL_MUSCLE_GROUPS) {
    const excluded = (ctx.excludeMuscles ?? []).includes(m);
    const focus = !excluded && (ctx.focusMuscles ?? []).includes(m);
    const indirect = INDIRECT_MUSCLES.has(m);
    const min = indirect ? Math.min(lo, MIN_EFFECTIVE_SETS) : lo;
    // A focus muscle trains like a large one: a small muscle in focus gets the whole band.
    const max = SMALL_MUSCLES.has(m) && !focus ? Math.round((lo + hi) / 2) : m === "core" ? Math.round(hi * CORE_TOP_FACTOR) : hi;
    const raceLegs = ctx.goal === "hyrox" && (m === "quads" || m === "glutes");
    if (excluded) out[m] = { min: 0, max: 0, target: 0, focus: false, excluded: true };
    else out[m] = { min, max: raceLegs ? Math.round(max * RACE_LEG_TOP_FACTOR) : max, target: focus ? max : indirect ? min : min + (max - min) * pos, focus, excluded: false };
  }
  return out;
}

export interface WeeklyVolume {
  /** Hard sets per muscle (primary 1.0, secondary 0.5). */
  muscles: Record<MuscleGroup, number>;
  /** Working sets per movement pattern (primer excluded). */
  patterns: Record<MovementPattern, number>;
  /** Working sets per upper-body plane. */
  planes: Record<Plane, number>;
  /** Hard sets per muscle for each day. */
  perDay: Array<Record<MuscleGroup, number>>;
  /** Working sets in the week (primer included). */
  totalSets: number;
  /** Hard sets in the week. */
  hardSets: number;
  /** Pulling sets for the pull ≥ push rule: the pull pattern plus scapular isolation (rear-delt flies, Y raises). Optional, additive. */
  pullForBalance?: number;
}

/** A zero per muscle group (a literal: this sits on the generator's hot path). */
function zeroMuscles(): Record<MuscleGroup, number> {
  return { chest: 0, back: 0, shoulders: 0, biceps: 0, triceps: 0, forearms: 0, traps: 0, core: 0, quads: 0, hamstrings: 0, glutes: 0, calves: 0 };
}

/**
 * Glutes assist rather than lead in bilateral squats (the quads lead) and in hinges led by the
 * hamstrings or the back (RDLs, deadlifts, trap-bar pulls). Counting them as a full set in every
 * squat, lunge and hinge made glute volume roughly quads + hamstrings — every plan "over" on
 * glutes with no direct glute work at all. Lunges, single-leg squats and glute-led hinges (hip
 * thrusts, bridges, swings, sumo) still count 1.0.
 */
export function glutesAssist(def: ExerciseDefinition): boolean {
  if (!def.primaryMuscles.includes("glutes")) return false;
  if (def.pattern === "squat") return !(def.tags ?? []).includes("unilateral");
  if (def.pattern === "hinge") return def.primaryMuscles[0] !== "glutes";
  return false;
}

/**
 * Rows: the mid traps and rhomboids are prime movers of scapular retraction. The catalogue files
 * them under "back"; the traps group gets the usual secondary 0.5 from every row.
 */
export function rowsTrainTraps(def: ExerciseDefinition): boolean {
  return def.compound && planeOf(def) === "pull_horizontal" && !def.primaryMuscles.includes("traps") && !def.secondaryMuscles.includes("traps");
}

/** Hard-set credit one set of `def` gives `muscle` (0 when it does not train it). */
export function muscleCredit(def: ExerciseDefinition, muscle: MuscleGroup): number {
  if (def.primaryMuscles.includes(muscle)) {
    // Hinges load the back (erectors) isometrically; lat and upper-back growth comes from pulling,
    // so a hinge's "back" counts as secondary work.
    if (muscle === "back" && def.pattern === "hinge") return SECONDARY_CREDIT;
    if (muscle === "glutes" && glutesAssist(def)) return SECONDARY_CREDIT;
    return PRIMARY_CREDIT;
  }
  if (def.secondaryMuscles.includes(muscle)) return SECONDARY_CREDIT;
  if (muscle === "traps" && rowsTrainTraps(def)) return SECONDARY_CREDIT;
  return 0;
}

/** Credit `sets` hard sets of `def` into `into`. */
export function creditSets(into: Record<MuscleGroup, number>, def: ExerciseDefinition, sets: number): void {
  for (const m of def.primaryMuscles) into[m] += sets * muscleCredit(def, m);
  for (const m of def.secondaryMuscles) if (!def.primaryMuscles.includes(m)) into[m] += sets * SECONDARY_CREDIT;
  if (rowsTrainTraps(def)) into.traps += sets * SECONDARY_CREDIT;
}

/** Hard-set and pattern accounting for a plan's week (one pass through `days`). */
export function weeklyVolume(program: Pick<Program, "days">, custom?: CustomLookup): WeeklyVolume {
  const muscles = zeroMuscles();
  const patterns = Object.fromEntries(
    ["push", "pull", "hinge", "squat", "lunge", "carry", "core", "power", "isolation", "cardio"].map((p) => [p, 0]),
  ) as Record<MovementPattern, number>;
  const planes: Record<Plane, number> = { push_horizontal: 0, push_vertical: 0, pull_horizontal: 0, pull_vertical: 0 };
  const perDay: WeeklyVolume["perDay"] = [];
  let totalSets = 0;
  let hardSets = 0;
  let pullForBalance = 0;
  for (const day of program.days) {
    const d = zeroMuscles();
    day.exercises.forEach((pe, i) => {
      const def = getExercise(pe.exerciseId, custom);
      if (!def) return;
      const role = inferRole(day.exercises, i, custom);
      totalSets += pe.sets;
      if (role === "primer") return;
      // Power work is light and explosive: counted as power, not as loading of its pattern.
      if (role === "power") {
        patterns.power += pe.sets;
        return;
      }
      patterns[def.pattern] += pe.sets * (role === "metcon" && !isCardio(def) ? METCON_SET_CREDIT : 1);
      // Runs and ergs are distance, not hard sets; a metcon station counts half.
      const worth = hardSetCredit(def, role);
      if (worth === 0) return;
      const sets = pe.sets * worth;
      if (countsAsPull(def)) pullForBalance += sets;
      const plane = planeOf(def);
      if (plane) planes[plane] += sets;
      hardSets += sets;
      creditSets(d, def, sets);
    });
    for (const m of ALL_MUSCLE_GROUPS) muscles[m] += d[m];
    perDay.push(d);
  }
  return { muscles, patterns, planes, perDay, totalSets, hardSets, pullForBalance };
}

// ───────────────────────────── audit ─────────────────────────────

export type MuscleStatus = "excluded" | "below_floor" | "below" | "in" | "above" | "excessive";

export interface AuditRow {
  muscle: MuscleGroup;
  sets: number;
  min: number;
  max: number;
  target: number;
  status: MuscleStatus;
  /** Most hard sets in one day. */
  maxPerSession: number;
}

export interface BalanceCheck {
  key: "pull_vs_push" | "hinge_vs_knee" | "unilateral_lower" | "push_planes" | "pull_planes" | "carry" | "bracing_core" | "power" | "stations";
  label: string;
  status: "pass" | "note" | "error";
  detail: string;
}

/** This many near-identical exercises in one session is an audit error (two is the generator's concern only). */
export const REDUNDANT_GROUP_ERROR = 3;

export interface AuditIssue {
  level: "error" | "note";
  code: string;
  message: string;
}

export interface AuditContext extends VolumeContext {
  /** Equipment the lifter has; when given, unavailable exercises are errors. */
  equipment?: readonly Equipment[];
  /** Target session length; days outside ±10% get a note. */
  sessionMinutes?: number;
  age?: number;
  custom?: CustomLookup;
  /** Skip the per-day time estimate (the generator's inner loop only needs errors). */
  skipTime?: boolean;
}

export interface ProgramAudit {
  ok: boolean;
  volume: AuditRow[];
  patterns: Record<MovementPattern, number>;
  planes: Record<Plane, number>;
  dayMinutes: Array<{ dayId: string; label: string; minutes: number }>;
  balance: BalanceCheck[];
  errors: AuditIssue[];
  notes: AuditIssue[];
  totalSets: number;
  hardSets: number;
}

const LABEL: Record<MuscleGroup, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  traps: "Traps",
  core: "Core",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
};

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** Audit any plan against the lifter's goal, experience, equipment and session length. */
export function auditProgram(program: Pick<Program, "days">, ctx: AuditContext): ProgramAudit {
  const errors: AuditIssue[] = [];
  const notes: AuditIssue[] = [];
  const err = (code: string, message: string) => errors.push({ level: "error", code, message });
  const note = (code: string, message: string) => notes.push({ level: "note", code, message });
  const custom = ctx.custom;
  const exclude = new Set(ctx.excludeMuscles ?? []);
  const goal = ctx.goal;
  /** What is wrong in a lifting plan is worth a mention in a race plan, where the runs and the stations lead. */
  const race = goal === "hyrox";
  const lifting = race ? note : err;

  // Structural problems.
  const defs: ExerciseDefinition[] = [];
  for (const day of program.days) {
    if (day.exercises.length === 0) err("empty_day", `${day.label} has no exercises.`);
    // Three near-identical exercises in one session (push-up, decline and diamond push-up): one would do.
    const dayDefs = day.exercises.filter((pe) => pe.role !== "primer" && pe.role !== "power").flatMap((pe) => getExercise(pe.exerciseId, custom) ?? []);
    for (const g of redundantGroups(dayDefs)) {
      if (g.length >= REDUNDANT_GROUP_ERROR) err("redundant", `${day.label}: ${g.map((d) => d.name).join(", ")} do the same job — keep one or two and give them the sets.`);
    }
    for (const pe of day.exercises) {
      const def = getExercise(pe.exerciseId, custom);
      if (!def) {
        err("unknown_exercise", `${day.label}: "${pe.exerciseId}" is not a known exercise.`);
        continue;
      }
      defs.push(def);
      if (ctx.equipment && !isAvailable(def, ctx.equipment)) err("equipment", `${day.label}: ${def.name} needs equipment you don't have.`);
      if (pe.sets <= 0 || pe.repMax < pe.repMin) err("prescription", `${day.label}: ${def.name} has an impossible prescription.`);
    }
  }

  const wv = weeklyVolume(program, custom);
  const targets = volumeTargets(ctx);
  const volume: AuditRow[] = ALL_MUSCLE_GROUPS.map((m) => {
    const t = targets[m];
    const sets = Math.round(wv.muscles[m] * 10) / 10;
    const maxPerSession = Math.max(0, ...wv.perDay.map((d) => d[m]));
    let status: MuscleStatus;
    if (t.excluded) status = "excluded";
    else if (sets < MIN_EFFECTIVE_SETS) status = "below_floor";
    else if (sets < t.min) status = "below";
    else if (sets <= t.max) status = "in";
    else if (sets <= t.max * EXCESSIVE_FACTOR) status = "above";
    else status = "excessive";
    return { muscle: m, sets, min: t.min, max: t.max, target: Math.round(t.target * 10) / 10, status, maxPerSession };
  });

  for (const r of volume) {
    const L = LABEL[r.muscle];
    if (r.status === "below_floor") {
      if (MAJOR_MUSCLES.has(r.muscle)) lifting("below_floor", `${L} gets ${fmt(r.sets)} hard sets a week — under the minimum effective dose of ${MIN_EFFECTIVE_SETS}.`);
      else note("below_floor", `${L} gets ${fmt(r.sets)} hard sets a week (below ${MIN_EFFECTIVE_SETS}); fine if it is not a priority.`);
    } else if (r.status === "below") note("below_band", `${L}: ${fmt(r.sets)} sets a week, under the ${r.min}–${r.max} band.`);
    else if (r.status === "above") note("above_band", `${L}: ${fmt(r.sets)} sets a week, above the ${r.min}–${r.max} band.`);
    else if (r.status === "excessive") lifting("excessive", `${L}: ${fmt(r.sets)} hard sets a week is more than you can recover from (band ${r.min}–${r.max}).`);
    if (r.status !== "excluded") {
      if (r.maxPerSession > SESSION_SET_HARD_CAP) err("session_cap", `${L}: ${fmt(r.maxPerSession)} hard sets in one session — past the point where extra sets help.`);
      else if (r.maxPerSession > SESSION_SET_SOFT_CAP) note("session_cap", `${L}: ${fmt(r.maxPerSession)} hard sets in one session; spreading them across days works better.`);
    }
  }

  // Pattern coverage.
  const p = wv.patterns;
  const allExcluded = (ms: MuscleGroup[]) => ms.every((m) => exclude.has(m));
  const coverage: Array<[string, number, MuscleGroup[]]> = [
    ["a squat or lunge", p.squat + p.lunge, ["quads"]],
    ["a hinge", p.hinge, ["hamstrings", "glutes"]],
    ["a push", p.push, ["chest", "shoulders"]],
    ["a pull", p.pull, ["back"]],
  ];
  for (const [what, sets, ms] of coverage) {
    if (sets === 0 && !allExcluded(ms)) lifting("coverage", `The week has no ${what.replace(/^a /, "")} pattern — add ${what}.`);
  }

  const longevity = goal === "longevity" || goal === "general_fitness";
  const balance: BalanceCheck[] = [];
  const add = (check: BalanceCheck) => {
    const b: BalanceCheck = race && check.status === "error" ? { ...check, status: "note" } : check;
    balance.push(b);
    if (b.status === "error") err(b.key, b.detail);
    else if (b.status === "note") note(b.key, b.detail);
  };

  // Pull ≥ push (shoulder health; most people are over-pressed already).
  if (!allExcluded(["back"]) && !allExcluded(["chest", "shoulders"])) {
    // Rows, pulldowns and face pulls, plus rear-delt and scapular isolation (see `countsAsPull`).
    const pull = wv.pullForBalance ?? p.pull;
    const status = pull >= p.push ? "pass" : pull >= p.push * 0.8 ? "note" : "error";
    add({ key: "pull_vs_push", label: "Pull ≥ push", status, detail: status === "pass" ? `${pull} pull vs ${p.push} push sets.` : `Only ${pull} pulling sets against ${p.push} pushing — pull at least as much as you push.` });
  }
  // Hinge within 30% of squat + lunge.
  const knee = p.squat + p.lunge;
  if (!allExcluded(["quads"]) && !allExcluded(["hamstrings", "glutes"])) {
    const hi = Math.max(knee, p.hinge);
    const gap = hi > 0 ? Math.abs(knee - p.hinge) / hi : 0;
    const status = gap <= 0.3 ? "pass" : gap <= 0.6 ? "note" : "error";
    add({
      key: "hinge_vs_knee",
      label: "Hinge ≈ squat + lunge",
      status,
      detail: status === "pass" ? `${p.hinge} hinge vs ${knee} squat/lunge sets.` : `${p.hinge} hinge sets against ${knee} squat and lunge sets — keep them within 30% of each other.`,
    });
  }
  // Unilateral lower body.
  if (!allExcluded(["quads", "glutes", "hamstrings"])) {
    const has = defs.some(isUnilateralLower);
    add({ key: "unilateral_lower", label: "Single-leg work", status: has ? "pass" : longevity ? "error" : "note", detail: has ? "Includes single-leg work." : "No single-leg lower-body exercise — add a split squat, lunge or single-leg hinge for balance and hip stability." });
  }
  // Planes.
  const pl = wv.planes;
  if (!allExcluded(["chest", "shoulders"])) {
    const ok = pl.push_horizontal > 0 && pl.push_vertical > 0;
    add({ key: "push_planes", label: "Horizontal and vertical push", status: ok ? "pass" : "note", detail: ok ? "Both pressing planes covered." : `No ${pl.push_vertical === 0 ? "overhead" : "horizontal"} pressing this week.` });
  }
  if (!allExcluded(["back"])) {
    const ok = pl.pull_horizontal > 0 && pl.pull_vertical > 0;
    add({ key: "pull_planes", label: "Horizontal and vertical pull", status: ok ? "pass" : "note", detail: ok ? "Both pulling planes covered." : `No ${pl.pull_vertical === 0 ? "vertical (pull-up or pulldown)" : "rowing"} work this week${pl.pull_vertical === 0 && ctx.equipment && !ctx.equipment.includes("pull_up_bar") && !ctx.equipment.includes("cable") && !ctx.equipment.includes("bands") ? " — a door-frame pull-up bar or bands would add it" : ""}.` });
  }
  if (longevity) {
    const carry = defs.some((d) => d.pattern === "carry");
    add({ key: "carry", label: "Loaded carry", status: carry ? "pass" : "error", detail: carry ? "Includes a loaded carry." : "No loaded carry — carries build grip, trunk stiffness and real-world capacity." });
    const brace = defs.some(isBracingCore);
    add({ key: "bracing_core", label: "Anti-rotation / anti-extension core", status: brace ? "pass" : "error", detail: brace ? "Includes bracing core work." : "No anti-rotation or anti-extension core work (Pallof press, dead bug, side plank…)." });
    const power = defs.some(isPower);
    add({ key: "power", label: "Power", status: power ? "pass" : "error", detail: power ? "Includes a power movement." : "No power movement — fast, light work preserves the muscle fibres that decline first with age." });
  }

  if (race) {
    const trained = stationsTrained(program);
    const missing = RACE_STATIONS.filter((s) => !trained.includes(s)).map((s) => s.name);
    add({
      key: "stations",
      label: "Race stations",
      status: trained.length >= 5 ? "pass" : "note",
      detail: missing.length === 0 ? "All eight race stations, or their closest stand-ins." : `${trained.length} of the eight race stations this week; not yet: ${missing.join(", ")}.`,
    });
  }

  const dayMinutes = ctx.skipTime ? [] : program.days.map((d) => ({ dayId: d.id, label: d.label, minutes: estimateSessionMinutes(d.exercises, { custom, age: ctx.age }) }));
  if (ctx.sessionMinutes) {
    for (const d of dayMinutes) {
      if (d.minutes > ctx.sessionMinutes * 1.1) note("time", `${d.label} runs about ${d.minutes} min — longer than your ${ctx.sessionMinutes}.`);
      else if (d.minutes < ctx.sessionMinutes * 0.9) note("time", `${d.label} takes about ${d.minutes} min, shorter than your ${ctx.sessionMinutes}.`);
    }
  }

  return { ok: errors.length === 0, volume, patterns: wv.patterns, planes: wv.planes, dayMinutes, balance, errors, notes, totalSets: wv.totalSets, hardSets: wv.hardSets };
}

/** Hard sets a single program exercise adds per muscle (for deficit maths). */
export function exerciseCredit(pe: Pick<ProgramExercise, "sets">, def: ExerciseDefinition): Record<MuscleGroup, number> {
  const d = zeroMuscles();
  creditSets(d, def, pe.sets);
  return d;
}

export { zeroMuscles };
