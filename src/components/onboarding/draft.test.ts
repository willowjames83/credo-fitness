import { describe, expect, it } from "vitest";
import { epley, lbToKg } from "@/domain";
import {
  buildOnboardingRecords,
  planReportFor,
  defaultDraft,
  firstInvalidStep,
  heightCmOf,
  liftE1rmKg,
  massUnitPatch,
  restoreDraft,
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
      "about",
      "experience",
      "goal",
      "schedule",
      "equipment",
      "lifts",
      "plan",
    ]);
  });

  it("defaults distance to match the weight unit", () => {
    expect(massUnitPatch("kg")).toEqual({ massUnit: "kg", distanceUnit: "km", weight: null });
    expect(massUnitPatch("lb")).toEqual({ massUnit: "lb", distanceUnit: "mi", weight: null });
  });
});

describe("validateStep", () => {
  it("asks for the required answers on About you", () => {
    const e = validateStep("about", defaultDraft("en-US"));
    expect(Object.keys(e).sort()).toEqual(["age", "name", "sex", "weight"]);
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
    expect(firstInvalidStep(defaultDraft("en-US"), "plan")).toBe("about");
    expect(firstInvalidStep(complete(), "plan")).toBeNull();
    expect(firstInvalidStep(defaultDraft("en-US"), "about")).toBeNull();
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
