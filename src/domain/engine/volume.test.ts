import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS } from "../catalog/exercises";
import type { Program, ProgramExercise } from "../types";
import { MIN_EFFECTIVE_SETS, VOLUME_BANDS, auditProgram, volumeTargets, weeklyVolume } from "./volume";

const pe = (exerciseId: string, sets: number, extra: Partial<ProgramExercise> = {}): ProgramExercise => ({ exerciseId, sets, repMin: 8, repMax: 12, restS: 90, ...extra });
const plan = (...days: ProgramExercise[][]): Pick<Program, "days"> => ({ days: days.map((exercises, i) => ({ id: `d${i}`, label: `Day ${i + 1}`, focus: ["chest"], exercises })) });

describe("volume targets", () => {
  it("follows the goal × experience table, small muscles take the lower half, focus the top", () => {
    expect(VOLUME_BANDS.build_muscle.intermediate).toEqual([12, 18]);
    const t = volumeTargets({ goal: "build_muscle", experience: "intermediate", focusMuscles: ["chest"], excludeMuscles: ["calves"] });
    expect(t.back).toMatchObject({ min: 12, max: 18, target: 16.8 });
    expect(t.biceps).toMatchObject({ min: 12, max: 15 });
    expect(t.chest.target).toBe(18);
    expect(t.calves).toMatchObject({ excluded: true, max: 0 });
    expect(volumeTargets({ goal: "increase_strength", experience: "beginner" }).quads.target).toBe(7);
  });
});

describe("weeklyVolume", () => {
  it("counts primary 1.0 and secondary 0.5; primer and power are not hard sets", () => {
    const v = weeklyVolume(plan([pe("bird_dog", 2, { role: "primer" }), pe("kettlebell_swing", 3, { role: "power" }), pe("bench_press", 4), pe("barbell_row", 3)]));
    expect(v.muscles.chest).toBe(4);
    expect(v.muscles.triceps).toBe(2);
    expect(v.muscles.back).toBe(3);
    expect(v.muscles.glutes).toBe(0);
    expect(v.patterns).toMatchObject({ push: 4, pull: 3, power: 3, hinge: 0 });
    expect(v.planes).toMatchObject({ push_horizontal: 4, pull_horizontal: 3 });
    expect(v.hardSets).toBe(7);
  });

  it("hinges count the back as secondary work", () => {
    expect(weeklyVolume(plan([pe("deadlift", 4)])).muscles.back).toBe(2);
  });
});

describe("auditProgram", () => {
  const good = plan(
    [pe("goblet_squat", 3, { role: "main" }), pe("db_bench_press", 4, { role: "main" }), pe("cable_row", 3), pe("b_stance_rdl", 2), pe("farmer_carry", 2, { role: "carry", repMin: 40, repMax: 40 })],
    [pe("trap_bar_deadlift", 3, { role: "main" }), pe("lat_pulldown", 3, { role: "main" }), pe("db_ohp", 3), pe("reverse_lunge", 2), pe("pallof_press", 2, { role: "core" }), pe("med_ball_slam", 2, { role: "power" })],
  );

  it("passes a balanced plan", () => {
    const a = auditProgram(good, { goal: "longevity", experience: "beginner", equipment: ALL_EQUIPMENT });
    expect(a.errors).toEqual([]);
    expect(a.ok).toBe(true);
    expect(a.dayMinutes).toHaveLength(2);
    expect(a.balance.find((b) => b.key === "carry")!.status).toBe("pass");
  });

  it("flags missing patterns, floors, imbalance and longevity basics in plain language", () => {
    const pushOnly = plan([pe("bench_press", 4), pe("ohp", 4), pe("back_squat", 3)]);
    const a = auditProgram(pushOnly, { goal: "longevity", experience: "intermediate" });
    const codes = a.errors.map((e) => e.code);
    expect(codes).toContain("coverage");
    expect(codes).toContain("pull_vs_push");
    expect(codes).toContain("below_floor");
    expect(codes).toContain("carry");
    expect(codes).toContain("power");
    expect(a.errors.find((e) => e.code === "below_floor")!.message).toMatch(new RegExp(`minimum effective dose of ${MIN_EFFECTIVE_SETS}`));
  });

  it("flags excessive volume and junk sessions", () => {
    const tooMuch = plan([pe("bench_press", 8), pe("incline_bench", 8), pe("db_bench_press", 8), pe("barbell_row", 10), pe("cable_row", 10), pe("back_squat", 4), pe("rdl", 4)]);
    const a = auditProgram(tooMuch, { goal: "build_muscle", experience: "beginner" });
    expect(a.errors.some((e) => e.code === "excessive")).toBe(true);
    expect(a.errors.some((e) => e.code === "session_cap")).toBe(true);
  });

  it("flags unavailable equipment and times outside ±10%", () => {
    const a = auditProgram(good, { goal: "longevity", experience: "beginner", equipment: EQUIPMENT_PRESETS.dumbbells_home, sessionMinutes: 90 });
    expect(a.errors.some((e) => e.code === "equipment")).toBe(true);
    expect(a.notes.some((n) => n.code === "time")).toBe(true);
  });

  it("respects excluded muscles", () => {
    const noLegs = plan([pe("bench_press", 4), pe("barbell_row", 5), pe("ohp", 3), pe("lat_pulldown", 3)]);
    const a = auditProgram(noLegs, { goal: "build_muscle", experience: "beginner", excludeMuscles: ["quads", "hamstrings", "glutes", "calves", "core"] });
    expect(a.errors.map((e) => e.code)).not.toContain("coverage");
    expect(a.volume.find((r) => r.muscle === "quads")!.status).toBe("excluded");
  });
});
