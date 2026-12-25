/**
 * Onboarding answers: the draft shape, defaults, per-step validation and the conversion into the
 * records that finish onboarding. Pure (no React, no storage) so it is unit tested.
 *
 * The draft keeps what the user typed in their display units; everything written to the
 * database is converted to SI here.
 */
import { EQUIPMENT_PRESETS, epley, fromDisplayMass, ftInToCm, generateProgramWithReport, getProgramTemplate, instantiateProgram, type BenchmarkId, type BenchmarkResult, type DistanceUnit, type Equipment, type ExperienceLevel, type GenerationReport, type GymProfile, type MassUnit, type Preferences, type Profile, type Program, type RepRangePreference, type SplitPreference, type SupersetStyle, type TrainingEmphasis, type Sex, type TrainingGoal, planPrefsOf, prefsPatch, type PlanPrefs, DEFAULT_IMPORTANCE, SCORE_CATEGORIES, enabledCategories, importanceWhenOn, type Importance, type ScoreCategory } from "@/domain";

/**
 * Every step, in order. What to track (which categories count toward the score) follows the goal,
 * with the four pillars preselected. The rep range is asked (one tap; the goal's default is marked); the rest
 * of how you lift (split, emphasis, supersets) is not a step: the engine defaults it from the
 * goal, and it is one tap away on the plan step (or later).
 */
export const STEPS = [
  "welcome",
  "name",
  "about",
  "experience",
  "goal",
  "track",
  "reps",
  "schedule",
  "equipment",
  "lifts",
  "plan",
] as const;
export type StepId = (typeof STEPS)[number];

/** The steps this draft goes through: known lifts are only asked of people who have trained. */
export function stepsFor(d: Pick<OnboardingDraft, "experience">): StepId[] {
  return STEPS.filter((s) => s !== "lifts" || (d.experience != null && d.experience !== "beginner"));
}

export function isStep(s: string | null | undefined): s is StepId {
  return s != null && (STEPS as readonly string[]).includes(s);
}

/** The step after `step` for this draft, or null at the end. */
export function nextStep(step: StepId, d: Pick<OnboardingDraft, "experience">): StepId | null {
  const steps = stepsFor(d);
  const i = steps.indexOf(step);
  return i < 0 ? null : (steps[i + 1] ?? null);
}

/** The step before `step` for this draft (welcome at the start). */
export function previousStep(step: StepId, d: Pick<OnboardingDraft, "experience">): StepId {
  const steps = stepsFor(d);
  const i = steps.indexOf(step);
  return steps[Math.max(0, i - 1)] ?? "welcome";
}

/** 1 when `to` comes after `from` in the flow, -1 when before, 0 when the same. */
export function stepDirection(from: StepId, to: StepId): -1 | 0 | 1 {
  const d = STEPS.indexOf(to) - STEPS.indexOf(from);
  return d > 0 ? 1 : d < 0 ? -1 : 0;
}

/**
 * How far through the flow a step is, 0–1. The denominator is fixed (every question step, known
 * lifts included), so the bar never changes length mid-flow: someone who skips known lifts just
 * moves on a step further.
 */
export function progressOf(step: StepId): number {
  const questions = STEPS.length - 1;
  return Math.max(0, STEPS.indexOf(step)) / questions;
}

/**
 * Steps answered by one tap on a choice: choosing advances. (Every other step has a Continue
 * button, because it has several fields or is optional.)
 */
export const CHOICE_STEPS: ReadonlySet<StepId> = new Set<StepId>(["experience", "goal", "reps", "equipment"]);

/** Whether the person has answered this step themselves (not just carrying the default). */
export function isAnswered(d: Pick<OnboardingDraft, "answered">, step: StepId): boolean {
  return d.answered?.includes(step) ?? false;
}

/** The patch that marks a step answered. */
export function answeredPatch(d: Pick<OnboardingDraft, "answered">, step: StepId): Pick<OnboardingDraft, "answered"> {
  return { answered: isAnswered(d, step) ? (d.answered ?? []) : [...(d.answered ?? []), step] };
}

/** Choosing a weight unit also picks the matching distance unit (kg → km, lb → mi). */
export function massUnitPatch(mass: MassUnit): Pick<OnboardingDraft, "massUnit" | "distanceUnit" | "weight"> {
  return { massUnit: mass, distanceUnit: mass === "kg" ? "km" : "mi", weight: null };
}

export type EquipmentPreset = keyof typeof EQUIPMENT_PRESETS;

export interface KnownLift {
  /** In the draft's mass unit. */
  weight: number | null;
  reps: number | null;
}

export const KNOWN_LIFTS: ReadonlyArray<{
  id: Extract<BenchmarkId, "bench_press" | "back_squat" | "hex_bar_deadlift">;
  name: string;
}> = [
  { id: "bench_press", name: "Bench press" },
  { id: "back_squat", name: "Back squat" },
  { id: "hex_bar_deadlift", name: "Deadlift" },
];

export interface OnboardingDraft {
  version: 1;
  name: string;
  age: number | null;
  sex: Sex | null;
  massUnit: MassUnit;
  distanceUnit: DistanceUnit;
  /** Centimetres when `massUnit` is kg; feet + inches otherwise. */
  heightCm: number | null;
  heightFt: number | null;
  heightIn: number | null;
  /** In `massUnit`. */
  weight: number | null;
  experience: ExperienceLevel | null;
  goal: TrainingGoal;
  daysPerWeek: Preferences["daysPerWeek"];
  sessionMinutes: Preferences["sessionMinutes"];
  /** How you train. `null` emphasis / rep range follow the goal until chosen. */
  split?: SplitPreference;
  emphasis?: TrainingEmphasis | null;
  repRange?: RepRangePreference | null;
  supersetStyle?: SupersetStyle;
  /** The categories that count toward the score; absent → the four pillars. */
  track?: ScoreCategory[] | null;
  equipmentPreset: EquipmentPreset;
  equipment: Equipment[];
  lifts: Record<(typeof KNOWN_LIFTS)[number]["id"], KnownLift>;
  /** "adaptive" or a library template id. */
  plan: string;
  /**
   * Choice steps the person has answered. The defaults above stay in the draft (so skipping
   * still builds a sensible plan), but a choice is only shown as selected once it was made.
   */
  answered?: StepId[];
}

/** US, Liberia and Myanmar use pounds and miles; the UK keeps miles with kilograms. */
export function unitsForLocale(locale: string | undefined | null): {
  mass: MassUnit;
  distance: DistanceUnit;
} {
  const region = (locale ?? "").split(/[-_]/)[1]?.toUpperCase() ?? "";
  if (["US", "LR", "MM"].includes(region)) return { mass: "lb", distance: "mi" };
  if (region === "GB") return { mass: "kg", distance: "mi" };
  if (!region && (locale ?? "").toLowerCase().startsWith("en"))
    return { mass: "lb", distance: "mi" };
  return { mass: "kg", distance: "km" };
}

export function defaultDraft(locale?: string | null): OnboardingDraft {
  const u = unitsForLocale(locale);
  return {
    version: 1,
    name: "",
    age: null,
    sex: null,
    massUnit: u.mass,
    distanceUnit: u.distance,
    heightCm: null,
    heightFt: null,
    heightIn: null,
    weight: null,
    experience: "beginner",
    goal: "longevity",
    daysPerWeek: 3,
    sessionMinutes: 60,
    split: "auto",
    emphasis: null,
    repRange: null,
    supersetStyle: "some",
    equipmentPreset: "full_gym",
    equipment: [...EQUIPMENT_PRESETS.full_gym],
    lifts: {
      bench_press: { weight: null, reps: null },
      back_squat: { weight: null, reps: null },
      hex_bar_deadlift: { weight: null, reps: null },
    },
    plan: "adaptive",
    answered: [],
  };
}

/** Merge a stored draft over the defaults, dropping anything malformed. */
export function restoreDraft(raw: unknown, locale?: string | null): OnboardingDraft {
  const base = defaultDraft(locale);
  if (!raw || typeof raw !== "object" || (raw as { version?: unknown }).version !== 1) return base;
  const r = raw as Partial<OnboardingDraft>;
  return {
    ...base,
    ...r,
    equipment: Array.isArray(r.equipment) ? r.equipment : base.equipment,
    lifts: { ...base.lifts, ...(r.lifts ?? {}) },
    answered: Array.isArray(r.answered) ? r.answered.filter((s) => isStep(s)) : [],
  };
}

export const AGE_RANGE = { min: 16, max: 100 } as const;
/** Plausible bodyweight in kg. */
export const WEIGHT_RANGE_KG = { min: 30, max: 300 } as const;
export const HEIGHT_RANGE_CM = { min: 120, max: 230 } as const;

/** Where the flow keeps its draft (localStorage; the same key as `onboarding-flow.tsx`). */
export const ONBOARDING_STORAGE_KEY = "credo.onboarding.v1";

/** Answers someone already gave before onboarding (the public fitness test). */
export interface DraftPrefill {
  age?: number | null;
  sex?: Sex | null;
  massUnit: MassUnit;
  /** Bodyweight, in `massUnit`. */
  weight?: number | null;
  /** Loads in `massUnit`. */
  lifts?: Partial<Record<(typeof KNOWN_LIFTS)[number]["id"], KnownLift>>;
}

/**
 * A fresh draft with those answers filled in. Anything onboarding would reject is left blank to be
 * asked as usual, and no step counts as answered.
 */
export function prefillDraft(p: DraftPrefill, locale?: string | null): OnboardingDraft {
  const base = defaultDraft(locale);
  const d: OnboardingDraft = {
    ...base,
    ...(p.massUnit === base.massUnit ? {} : massUnitPatch(p.massUnit)),
    age: p.age ?? null,
    sex: p.sex ?? null,
    weight: p.weight ?? null,
  };
  const errors = validateStep("about", d);
  if (errors.age) d.age = null;
  if (errors.weight) d.weight = null;
  for (const { id } of KNOWN_LIFTS) {
    const lift = p.lifts?.[id];
    if (lift && liftE1rmKg(lift, d.massUnit) != null) d.lifts[id] = { ...lift };
  }
  return d;
}

export type DraftErrors = Partial<
  Record<
    "name" | "age" | "sex" | "weight" | "height" | "experience" | "track" | "equipment" | `lift:${string}`,
    string
  >
>;

export function heightCmOf(d: OnboardingDraft): number | null {
  if (d.massUnit === "kg") return d.heightCm && d.heightCm > 0 ? d.heightCm : null;
  if (d.heightFt == null && d.heightIn == null) return null;
  const cm = ftInToCm(d.heightFt ?? 0, d.heightIn ?? 0);
  return cm > 0 ? Math.round(cm * 10) / 10 : null;
}

export function weightKgOf(d: OnboardingDraft): number | null {
  return d.weight && d.weight > 0 ? fromDisplayMass(d.weight, d.massUnit) : null;
}

/** Kind, specific messages for whatever blocks the step. Empty when the step can continue. */
export function validateStep(step: StepId, d: OnboardingDraft): DraftErrors {
  const e: DraftErrors = {};
  if (step === "name" && !d.name.trim()) e.name = "Add a name, or a nickname.";
  if (step === "about") {
    if (d.age == null) e.age = "Add your age so we can compare you with people like you.";
    else if (d.age < AGE_RANGE.min || d.age > AGE_RANGE.max)
      e.age = `Enter an age between ${AGE_RANGE.min} and ${AGE_RANGE.max}.`;
    if (!d.sex) e.sex = "Choose which standards to compare against.";
    const kg = weightKgOf(d);
    if (kg == null) e.weight = "Your weight sets starting loads and your protein target.";
    else if (kg < WEIGHT_RANGE_KG.min || kg > WEIGHT_RANGE_KG.max)
      e.weight = "That weight looks off. Check the number and the unit.";
    const cm = heightCmOf(d);
    if (cm != null && (cm < HEIGHT_RANGE_CM.min || cm > HEIGHT_RANGE_CM.max))
      e.height = "That height looks off. Leave it blank if you prefer.";
  }
  if (step === "track" && d.track != null && d.track.length === 0) e.track = "Pick at least one thing to track.";
  if (step === "experience" && !d.experience)
    e.experience = "Pick the one that fits best. You can change it later.";
  if (
    step === "equipment" &&
    d.equipment.filter((x) => x !== "bodyweight").length === 0 &&
    d.equipmentPreset !== "bodyweight_only"
  ) {
    e.equipment = "Choose at least one piece of equipment, or pick Bodyweight only.";
  }
  if (step === "lifts") {
    for (const l of KNOWN_LIFTS) {
      const v = d.lifts[l.id];
      const has = v.weight != null || v.reps != null;
      if (!has) continue;
      if (!(v.weight && v.weight > 0)) e[`lift:${l.id}`] = "Add the weight, or clear the reps.";
      else if (!(v.reps && v.reps >= 1)) e[`lift:${l.id}`] = "Add how many reps you did.";
      else if (v.reps > 12)
        e[`lift:${l.id}`] = "Use a set of 12 reps or fewer for a reliable estimate.";
    }
  }
  return e;
}

/** First step (in order) that is not valid, or null. Used to resume a reloaded draft safely. */
export function firstInvalidStep(d: OnboardingDraft, upTo: StepId): StepId | null {
  for (const s of STEPS) {
    if (s === upTo) return null;
    if (Object.keys(validateStep(s, d)).length > 0) return s;
  }
  return null;
}

/** Whether anything was typed into known lifts (the step's one button reads Skip until then). */
export function hasAnyLift(d: Pick<OnboardingDraft, "lifts">): boolean {
  return KNOWN_LIFTS.some((l) => d.lifts[l.id].weight != null || d.lifts[l.id].reps != null);
}

/** Estimated 1RM in kg for a known lift, or null when incomplete. */
export function liftE1rmKg(lift: KnownLift, unit: MassUnit): number | null {
  if (!(lift.weight && lift.weight > 0) || !(lift.reps && lift.reps >= 1 && lift.reps <= 12))
    return null;
  return epley(fromDisplayMass(lift.weight, unit), lift.reps);
}

export interface OnboardingRecords {
  profile: Omit<Profile, "id" | "createdAt" | "updatedAt" | "deletedAt">;
  preferences: Omit<Preferences, "id" | "createdAt" | "updatedAt" | "deletedAt">;
  gym: Omit<GymProfile, "createdAt" | "updatedAt" | "deletedAt">;
  benchmarks: Array<Omit<BenchmarkResult, "id" | "createdAt" | "updatedAt" | "deletedAt">>;
  program: Program;
}

const GYM_NAME: Record<EquipmentPreset, { name: string; location: GymProfile["location"] }> = {
  full_gym: { name: "My gym", location: "commercial_gym" },
  dumbbells_home: { name: "Home", location: "home" },
  bodyweight_only: { name: "Anywhere", location: "outdoor" },
};

/** How-you-train answers with the engine's defaults filled in (days limited to 2–4). */
/**
 * Changing the goal: a rep range that was the old goal's recommendation follows the new goal
 * (cleared back to the default); one the person picked against it is kept.
 */
export function goalPatch(d: Pick<OnboardingDraft, "goal" | "repRange">, goal: TrainingGoal): Partial<OnboardingDraft> {
  const followed = d.repRange != null && d.repRange === planPrefsOf(null, d.goal).repRange;
  return followed ? { goal, repRange: null } : { goal };
}

/** The categories ticked on the "track" step (the four pillars until it is answered). */
export function trackedCategories(d: Pick<OnboardingDraft, "track">): ScoreCategory[] {
  return d.track ?? enabledCategories(DEFAULT_IMPORTANCE);
}

/**
 * The scoring preference for what was ticked: each ticked category at its first-time importance,
 * the rest off. Nothing is stored when the choice is the default four pillars.
 */
export function trackingPatch(d: Pick<OnboardingDraft, "track">): Pick<Preferences, "scoring"> | Record<string, never> {
  const on = new Set(trackedCategories(d));
  const scoring = Object.fromEntries(SCORE_CATEGORIES.map((c) => [c, on.has(c) ? importanceWhenOn(c) : "off"])) as Record<ScoreCategory, Importance>;
  return SCORE_CATEGORIES.every((c) => scoring[c] === DEFAULT_IMPORTANCE[c]) ? {} : { scoring };
}

export function draftPlanPrefs(d: OnboardingDraft): PlanPrefs {
  return planPrefsOf(
    {
      daysPerWeek: d.daysPerWeek,
      sessionMinutes: d.sessionMinutes,
      split: d.split ?? "auto",
      emphasis: d.emphasis ?? null,
      repRange: d.repRange ?? null,
      supersetStyle: d.supersetStyle ?? "some",
      enableSupersets: (d.supersetStyle ?? "some") !== "none",
    },
    d.goal,
  );
}

/** The adaptive plan and its audit for the draft, or null when a library plan is chosen. */
export function planReportFor(d: OnboardingDraft, now: number, ids: { program: string }): GenerationReport | null {
  if (d.plan !== "adaptive" && getProgramTemplate(d.plan)) return null;
  const age = d.age ?? undefined;
  return generateProgramWithReport(
    { experience: d.experience ?? "beginner", goal: d.goal, birthYear: age != null ? new Date(now).getFullYear() - Math.round(age) : undefined },
    { ...prefsPatch(draftPlanPrefs(d)), focusMuscles: [], excludeMuscles: [], updatedAt: now },
    equipmentOf(d),
    { now, id: ids.program },
  );
}

/** The plan the draft would produce, without writing anything (also the first-week preview). */
export function planFor(d: OnboardingDraft, now: number, ids: { program: string }): Program {
  if (d.plan !== "adaptive") {
    const template = getProgramTemplate(d.plan);
    if (template) return instantiateProgram(template, now, { id: ids.program });
  }
  return planReportFor(d, now, ids)!.program;
}

export function equipmentOf(d: OnboardingDraft): Equipment[] {
  const set = new Set<Equipment>(d.equipment);
  set.add("bodyweight");
  return [...set];
}

/**
 * Everything onboarding writes, in SI. Throws when a required answer is missing (the flow
 * validates every step first, so this only guards against a corrupted draft).
 */
export function buildOnboardingRecords(
  d: OnboardingDraft,
  defaults: Omit<Preferences, "id" | "createdAt" | "updatedAt" | "deletedAt">,
  now: number,
  ids: { gym: string; program: string },
): OnboardingRecords {
  const massKg = weightKgOf(d);
  if (!d.name.trim() || d.age == null || !d.sex || massKg == null || !d.experience) {
    throw new Error("Onboarding is incomplete.");
  }
  const birthYear = new Date(now).getFullYear() - Math.round(d.age);
  const gymMeta = GYM_NAME[d.equipmentPreset];
  const benchmarks: OnboardingRecords["benchmarks"] = [];
  for (const l of KNOWN_LIFTS) {
    const v = d.lifts[l.id];
    const e1rm = liftE1rmKg(v, d.massUnit);
    if (e1rm == null) continue;
    benchmarks.push({
      benchmarkId: l.id,
      value: Math.round(e1rm * 100) / 100,
      detail: { massKg: fromDisplayMass(v.weight!, d.massUnit), reps: v.reps! },
      testedAt: now,
      bodyMassKg: massKg,
      notes: "From onboarding",
    });
  }
  return {
    profile: {
      name: d.name.trim(),
      birthYear,
      sex: d.sex,
      heightCm: heightCmOf(d),
      massKg,
      experience: d.experience,
      goal: d.goal,
      units: { mass: d.massUnit, distance: d.distanceUnit },
      onboardedAt: now,
    },
    preferences: {
      ...defaults,
      ...prefsPatch(draftPlanPrefs(d)),
      activeGymProfileId: ids.gym,
      ...trackingPatch(d),
    },
    gym: { id: ids.gym, name: gymMeta.name, location: gymMeta.location, equipment: equipmentOf(d) },
    benchmarks,
    program: planFor(d, now, { program: ids.program }),
  };
}
