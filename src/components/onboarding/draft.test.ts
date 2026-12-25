import { describe, expect, it } from "vitest";
import { epley, lbToKg } from "@/domain";
import { FITNESS_TEST_WEIGHT_KG, massUnitForLocale } from "@/domain/scoring/fitness-test";
import {
  CHOICE_STEPS,
  goalPatch,
  trackedCategories,
  trackingPatch,
  STEPS,
  WEIGHT_RANGE_KG,
  answeredPatch,
  buildOnboardingRecords,
  planReportFor,
  defaultDraft,
  firstInvalidStep,
  hasAnyLift,
  heightCmOf,
  isAnswered,
  isStep,
  liftE1rmKg,
  massUnitPatch,
  nextStep,
  prefillDraft,
  previousStep,
  progressOf,
  restoreDraft,
  stepDirection,
  stepsFor,
  unitsForLocale,
  validateStep,
  type OnboardingDraft,
} from "./draft";

const NOW = new Date(2026, 10, 27, 9).getTime();
const PREFS = {
  daysPerWeek: 3 as const,
  sessionMinutes: 60 as const,
  enableSupersets: false,
  variety: "medium" as const,
  focusMuscles: [],
  excludeMuscles: [],
  activeGymProfileId: null,
  defaultRestS: null,
  autoStartRestTimer: true,
  zone2TargetMinPerWeek: 150,
  maxHrOverride: null,
  proteinTargetG: null,
  warmupBeforeWorkout: true,
};

function complete(over: Partial<OnboardingDraft> = {}): OnboardingDraft {
  return {
    ...defaultDraft("en-US"),
    name: "Sam",
    age: 41,
    sex: "female",
    weight: 150,
    experience: "intermediate",
    ...over,
  };
}

describe("unitsForLocale", () => {
  it("uses pounds and miles in the US, kilograms elsewhere", () => {
    expect(unitsForLocale("en-US")).toEqual({ mass: "lb", distance: "mi" });
    expect(unitsForLocale("en-GB")).toEqual({ mass: "kg", distance: "mi" });
    expect(unitsForLocale("de-DE")).toEqual({ mass: "kg", distance: "km" });
    expect(unitsForLocale(undefined)).toEqual({ mass: "kg", distance: "km" });
  });
});

describe("defaults and steps", () => {
  it("preselects the common answers", () => {
    const d = defaultDraft("en-US");
    expect(d.experience).toBe("beginner");
    expect(d.goal).toBe("longevity");
    expect(d.plan).toBe("adaptive");
  });

  it("asks for known lifts only after some training, and never asks how you lift", () => {
    expect(stepsFor({ experience: "beginner" })).not.toContain("lifts");
    expect(stepsFor({ experience: "intermediate" })).toContain("lifts");
    expect(stepsFor({ experience: null })).not.toContain("lifts");
    expect(stepsFor({ experience: "advanced" })).toEqual([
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
    ]);
  });

  it("moves forward and back through the steps this draft takes", () => {
    expect(nextStep("welcome", { experience: "beginner" })).toBe("name");
    expect(nextStep("equipment", { experience: "beginner" })).toBe("plan");
    expect(nextStep("equipment", { experience: "advanced" })).toBe("lifts");
    expect(nextStep("plan", { experience: "advanced" })).toBeNull();
    expect(previousStep("plan", { experience: "beginner" })).toBe("equipment");
    expect(previousStep("plan", { experience: "intermediate" })).toBe("lifts");
    expect(previousStep("name", { experience: "beginner" })).toBe("welcome");
    expect(previousStep("welcome", { experience: "beginner" })).toBe("welcome");
    expect(stepDirection("goal", "schedule")).toBe(1);
    expect(stepDirection("goal", "about")).toBe(-1);
    expect(stepDirection("goal", "goal")).toBe(0);
    expect(isStep("goal")).toBe(true);
    expect(isStep("nope")).toBe(false);
    expect(isStep(null)).toBe(false);
  });

  it("keeps the progress total fixed whichever steps are taken", () => {
    expect(progressOf("welcome")).toBe(0);
    expect(progressOf("plan")).toBe(1);
    const order = STEPS.map(progressOf);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // A beginner skips known lifts: the bar jumps past it rather than changing length.
    expect(progressOf("plan") - progressOf("equipment")).toBeCloseTo(2 / (STEPS.length - 1), 9);
  });

  it("advances on one tap only for single-choice steps", () => {
    expect([...CHOICE_STEPS].sort()).toEqual(["equipment", "experience", "goal", "reps"]);
    for (const s of ["name", "about", "schedule", "lifts", "plan"] as const) expect(CHOICE_STEPS.has(s)).toBe(false);
  });

  it("shows a choice as made only once it was made, keeping the default meanwhile", () => {
    const d = defaultDraft("en-US");
    expect(isAnswered(d, "goal")).toBe(false);
    expect(d.goal).toBe("longevity");
    const p = answeredPatch(d, "goal");
    expect(p.answered).toEqual(["goal"]);
    expect(isAnswered({ ...d, ...p }, "goal")).toBe(true);
    // Answering twice does not repeat it.
    expect(answeredPatch({ ...d, ...p }, "goal").answered).toEqual(["goal"]);
  });

  it("knows when known lifts were started", () => {
    expect(hasAnyLift(complete())).toBe(false);
    const d = complete();
    d.lifts.back_squat = { weight: null, reps: 5 };
    expect(hasAnyLift(d)).toBe(true);
  });

  it("defaults distance to match the weight unit", () => {
    expect(massUnitPatch("kg")).toEqual({ massUnit: "kg", distanceUnit: "km", weight: null });
    expect(massUnitPatch("lb")).toEqual({ massUnit: "lb", distanceUnit: "mi", weight: null });
  });
});

describe("validateStep", () => {
  it("asks for a name, then the required answers on About you", () => {
    expect(Object.keys(validateStep("name", defaultDraft("en-US")))).toEqual(["name"]);
    expect(validateStep("name", complete({ name: "  " })).name).toBeDefined();
    expect(validateStep("name", complete())).toEqual({});
    const e = validateStep("about", defaultDraft("en-US"));
    expect(Object.keys(e).sort()).toEqual(["age", "sex", "weight"]);
    expect(validateStep("about", complete())).toEqual({});
  });

  it("catches implausible values and unit slips", () => {
    expect(validateStep("about", complete({ age: 12 })).age).toMatch(/between/);
    // 150 entered as kg is fine; 150 lb entered while units are kg is 150 kg (fine); 700 kg is not.
    expect(validateStep("about", complete({ massUnit: "kg", weight: 700 })).weight).toMatch(
      /looks off/,
    );
    expect(validateStep("about", complete({ massUnit: "kg", heightCm: 18 })).height).toMatch(
      /looks off/,
    );
  });

  it("validates optional known lifts only when started", () => {
    expect(validateStep("lifts", complete())).toEqual({});
    const d = complete();
    d.lifts.bench_press = { weight: 135, reps: null };
    expect(validateStep("lifts", d)["lift:bench_press"]).toMatch(/reps/);
    d.lifts.bench_press = { weight: 135, reps: 20 };
    expect(validateStep("lifts", d)["lift:bench_press"]).toMatch(/12/);
  });

  it("requires equipment unless bodyweight only", () => {
    expect(validateStep("equipment", complete({ equipment: [] })).equipment).toBeDefined();
    expect(
      validateStep(
        "equipment",
        complete({ equipment: ["bodyweight"], equipmentPreset: "bodyweight_only" }),
      ),
    ).toEqual({});
  });
});

describe("firstInvalidStep", () => {
  it("sends a reloaded draft back to the first unanswered step", () => {
    expect(firstInvalidStep(defaultDraft("en-US"), "plan")).toBe("name");
    expect(firstInvalidStep({ ...defaultDraft("en-US"), name: "Kai" }, "plan")).toBe("about");
    expect(firstInvalidStep(complete(), "plan")).toBeNull();
    expect(firstInvalidStep(defaultDraft("en-US"), "name")).toBeNull();
  });
});

describe("restoreDraft", () => {
  it("falls back to defaults for unknown data and keeps known answers", () => {
    expect(restoreDraft(null, "en-US")).toEqual(defaultDraft("en-US"));
    expect(restoreDraft({ version: 2, name: "x" }, "en-US").name).toBe("");
    const r = restoreDraft(
      { version: 1, name: "Kai", lifts: { bench_press: { weight: 100, reps: 5 } } },
      "de",
    );
    expect(r.name).toBe("Kai");
    expect(r.lifts.bench_press.weight).toBe(100);
    expect(r.lifts.back_squat).toEqual({ weight: null, reps: null });
  });

  it("restores which choices were made, dropping unknown steps", () => {
    expect(restoreDraft({ version: 1, answered: ["goal", "nope", 3] }, "en-US").answered).toEqual(["goal"]);
    expect(restoreDraft({ version: 1, answered: "goal" }, "en-US").answered).toEqual([]);
  });
});

describe("prefillDraft", () => {
  it("fills in what the fitness test asked and leaves the rest to onboarding", () => {
    const d = prefillDraft(
      { age: 44, sex: "female", massUnit: "kg", weight: 64, lifts: { bench_press: { weight: 50, reps: 5 } } },
      "en-US",
    );
    expect(d).toEqual({
      ...defaultDraft("en-US"),
      massUnit: "kg",
      distanceUnit: "km",
      age: 44,
      sex: "female",
      weight: 64,
      lifts: { ...defaultDraft("en-US").lifts, bench_press: { weight: 50, reps: 5 } },
    });
    expect(d.answered).toEqual([]);
    // It is a draft the flow restores as it stands, still asking for a name first.
    expect(restoreDraft(JSON.parse(JSON.stringify(d)), "en-US")).toEqual(d);
    expect(firstInvalidStep(d, "plan")).toBe("name");
  });

  it("keeps the region's own distance unit when the weight unit matches", () => {
    expect(prefillDraft({ massUnit: "kg" }, "en-GB")).toMatchObject({ massUnit: "kg", distanceUnit: "mi" });
  });

  it("drops anything onboarding would reject", () => {
    const d = prefillDraft(
      { age: 140, sex: null, massUnit: "kg", weight: 700, lifts: { back_squat: { weight: 100, reps: 20 }, hex_bar_deadlift: { weight: 140, reps: null } } },
      "de",
    );
    expect(d).toEqual(defaultDraft("de"));
  });

  it("agrees with the fitness test, which keeps its own copy of these two rules", () => {
    expect(FITNESS_TEST_WEIGHT_KG).toEqual(WEIGHT_RANGE_KG);
    for (const l of ["en-US", "en", "en-GB", "en-AU", "de", "de-DE", "my-MM", "", undefined])
      expect(massUnitForLocale(l), String(l)).toBe(unitsForLocale(l).mass);
  });
});

describe("height and lifts", () => {
  it("converts feet and inches", () => {
    expect(heightCmOf(complete({ heightFt: 5, heightIn: 10 }))).toBeCloseTo(177.8, 1);
    expect(heightCmOf(complete())).toBeNull();
  });
  it("estimates 1RM in kg from display units", () => {
    expect(liftE1rmKg({ weight: 225, reps: 5 }, "lb")).toBeCloseTo(epley(lbToKg(225), 5), 6);
    expect(liftE1rmKg({ weight: 100, reps: null }, "kg")).toBeNull();
  });
});

describe("buildOnboardingRecords", () => {
  it("writes how-you-train preferences and builds the plan from them", () => {
    const d = complete({ goal: "build_muscle", daysPerWeek: 3, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly" });
    const r = buildOnboardingRecords(d, PREFS, NOW, { gym: "g1", program: "p1" });
    expect(r.preferences).toMatchObject({ split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly", enableSupersets: true });
    expect(r.program.blockWeeks).toBe(6);
    const paired = r.program.days.flatMap((day) => day.exercises).filter((e) => e.supersetGroup).length;
    expect(paired).toBeGreaterThan(4);
    expect(planReportFor(d, NOW, { program: "p1" })?.audit.errors).toEqual([]);
  });

  it("writes SI values, the answers and an adaptive plan", () => {
    const d = complete({ heightFt: 5, heightIn: 6, daysPerWeek: 4, sessionMinutes: 45 });
    d.lifts.back_squat = { weight: 185, reps: 5 };
    const r = buildOnboardingRecords(d, PREFS, NOW, { gym: "g1", program: "p1" });
    expect(r.profile.massKg).toBeCloseTo(lbToKg(150), 6);
    expect(r.profile.birthYear).toBe(2026 - 41);
    expect(r.profile.onboardedAt).toBe(NOW);
    expect(r.profile.units).toEqual({ mass: "lb", distance: "mi" });
    expect(r.preferences).toMatchObject({
      daysPerWeek: 4,
      sessionMinutes: 45,
      activeGymProfileId: "g1",
      warmupBeforeWorkout: true,
    });
    expect(r.gym.equipment).toContain("bodyweight");
    expect(r.benchmarks).toHaveLength(1);
    expect(r.benchmarks[0]).toMatchObject({ benchmarkId: "back_squat", testedAt: NOW });
    expect(r.benchmarks[0]!.value).toBeCloseTo(epley(lbToKg(185), 5), 1);
    expect(r.program).toMatchObject({ id: "p1", source: "adaptive", daysPerWeek: 4 });
    expect(r.program.days).toHaveLength(4);
  });

  it("instantiates a library plan when chosen", () => {
    const r = buildOnboardingRecords(complete({ plan: "longevity_foundations_3day" }), PREFS, NOW, {
      gym: "g",
      program: "p",
    });
    expect(r.program).toMatchObject({
      id: "p",
      source: "library",
      libraryId: "longevity_foundations_3day",
    });
  });

  it("refuses an incomplete draft", () => {
    expect(() =>
      buildOnboardingRecords(defaultDraft("en-US"), PREFS, NOW, { gym: "g", program: "p" }),
    ).toThrow();
  });
});

describe("goalPatch", () => {
  it("lets a rep range that was the goal's recommendation follow a new goal", () => {
    // Longevity recommends 7–12; switching to strength clears it so 4–6 applies.
    expect(goalPatch({ goal: "longevity", repRange: "7-12" }, "increase_strength")).toEqual({ goal: "increase_strength", repRange: null });
  });
  it("keeps a rep range picked against the goal's recommendation", () => {
    expect(goalPatch({ goal: "longevity", repRange: "8-15" }, "increase_strength")).toEqual({ goal: "increase_strength" });
  });
  it("changes only the goal when no rep range was chosen", () => {
    expect(goalPatch({ goal: "longevity", repRange: null }, "build_muscle")).toEqual({ goal: "build_muscle" });
  });
});

describe("what to track", () => {
  it("is the four pillars until answered, and then stores nothing extra", () => {
    expect(trackedCategories({})).toEqual(["strength", "cardio", "stability", "nutrition"]);
    expect(trackingPatch({})).toEqual({});
    expect(trackingPatch({ track: ["strength", "cardio", "stability", "nutrition"] })).toEqual({});
  });
  it("switches ticked extras on at medium and unticked pillars off", () => {
    expect(trackingPatch({ track: ["strength", "sleep", "mind"] })).toEqual({
      scoring: { strength: "high", cardio: "off", stability: "off", nutrition: "off", sleep: "medium", mind: "medium", steps: "off", alcohol: "off" },
    });
  });
});
