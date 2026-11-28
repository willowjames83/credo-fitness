import { describe, expect, it } from "vitest";
import type { WorkoutExercise, WorkoutSet } from "@/domain";
import { blockLine, layoffMessage, musclesByRegion, prescriptionLine, progressionLine, progressionName, repsText, setKindLabel, setPlanSummary, setTargetText, splitChoices, supersetStructure } from "./programming";

const set = (id: string, p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id, kind: "working", massKg: 100, reps: 8, completedAt: null, ...p });
const ex = (sets: WorkoutSet[], p: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: "e",
  exerciseId: "bench_press",
  target: { sets: sets.length, repMin: 8, repMax: 12, restS: 120 },
  sets,
  ...p,
});

describe("one-line prescription", () => {
  it("reads like a programme: sets × today's target span · load", () => {
    const four = ex([12, 11, 11, 10].map((r, i) => set(String(i), { massKg: 49.9, targetReps: r })));
    expect(prescriptionLine(four, "lb")).toBe("4 × 10–12 · 110 lb");
    expect(prescriptionLine(ex([set("a", { targetReps: 8 }), set("b", { targetReps: 8 })]), "kg")).toBe("2 × 8 · 100 kg");
    const top = ex([set("a", { massKg: 102.06, targetReps: 5 }), set("b", { massKg: 92, targetReps: 7 }), set("c", { massKg: 92, targetReps: 7 })], { progression: "top_set" });
    expect(prescriptionLine(top, "lb")).toBe("1 × 5 + 2 × 7 · 225 lb");
    expect(prescriptionLine(ex([set("a", { massKg: 0, targetReps: 8 }), set("b", { massKg: 0, targetReps: 10 })]), "kg")).toBe("2 × 8–10");
    expect(prescriptionLine(ex([set("a", { massKg: 0, reps: null, targetReps: 20 }), set("b", { massKg: 0, reps: null, targetReps: 20 })]), "kg", { tracking: "duration", perSide: false })).toBe("2 × 20 s");
    expect(prescriptionLine(ex([set("a", { massKg: 9.07, targetReps: 10 })]), "lb", { tracking: "weight_reps", perSide: true })).toBe("1 × 10 · 20 lb / hand");
  });
});

describe("per-set targets", () => {
  it("summarises straight sets, varying reps and top sets without a degenerate range", () => {
    expect(setPlanSummary(ex([set("a", { targetReps: 8, targetRir: 2 }), set("b", { targetReps: 8, targetRir: 2 })])).text).toBe("2 × 8");
    expect(setPlanSummary(ex([set("a", { targetReps: 9 }), set("b", { targetReps: 9 }), set("c", { targetReps: 8 })])).text).toBe("9, 9, 8");
    const top = ex([set("a", { targetReps: 5, targetRir: 2 }), set("b", { targetReps: 7, targetRir: 2 }), set("c", { targetReps: 7, targetRir: 2 })], { progression: "top_set" });
    expect(setPlanSummary(top)).toEqual({ text: "1 × 5 + 2 × 7", effort: "1–2 in reserve", topSet: true });
    expect(setKindLabel(top, top.sets[0]!)).toBe("Top set");
    expect(setKindLabel(top, top.sets[1]!)).toBe("Back-off");
    expect(setPlanSummary(ex([], { target: { sets: 3, repMin: 8, repMax: 8, restS: 60 } })).text).toBe("3 × 8");
  });

  it("says the target for one set and handles holds", () => {
    expect(setTargetText({ targetReps: 8, targetRir: 1 })).toBe("Aim 8 · 1 in reserve");
    expect(setTargetText({ targetReps: 30, targetRir: null }, "duration")).toBe("Aim 30 s");
    expect(repsText([40, 40], "carry")).toBe("2 × 40 m");
  });
});

describe("block position", () => {
  const base = { reason: null, skipped: null, blockWeeks: 6, detail: "Week 4 of 6. Next deload in 3 weeks." } as const;
  it("counts down to the deload", () => {
    expect(blockLine({ ...base, isDeload: false, weekInBlock: 4, weeksUntilDeload: 3 })).toMatchObject({ title: "Week 4 of 6", line: "Deload in 3 weeks", notable: false });
    expect(blockLine({ ...base, isDeload: false, weekInBlock: 6, weeksUntilDeload: 1 })?.line).toBe("Deload next week");
  });
  it("explains a deload brought forward or skipped", () => {
    expect(blockLine({ ...base, isDeload: true, reason: "readiness", weekInBlock: "deload", weeksUntilDeload: 0 })).toMatchObject({ title: "Deload week", notable: true });
    expect(blockLine({ ...base, isDeload: false, skipped: "low_volume", weekInBlock: 1, weeksUntilDeload: 6 })?.notable).toBe(true);
    expect(blockLine({ ...base, blockWeeks: 0, isDeload: false, weekInBlock: 1, weeksUntilDeload: 0 })).toBeNull();
  });
  it("welcomes the lifter back after a layoff", () => {
    expect(layoffMessage({ tier: "medium", gapDays: 24, loadCut: 0.2, firstWeek: true, restartBlock: false })).toContain("24 days");
    expect(layoffMessage({ tier: "none", gapDays: 0, loadCut: 0, firstWeek: false, restartBlock: false })).toBeNull();
  });
});

describe("preferences", () => {
  it("offers the splits valid for each day count, Credo's choice first", () => {
    expect(splitChoices(3).map((c) => c.title)).toEqual(["Let Credo choose", "Full body ×3", "Push / Pull / Legs", "Upper / Lower / Full"]);
    expect(splitChoices(2).map((c) => c.title)).toEqual(["Let Credo choose", "Full body ×2", "Upper / Lower", "Push / Pull"]);
    expect(splitChoices(4).map((c) => c.value)).toEqual(["auto", "upper_lower", "push_pull", "full_body", "push_pull_legs"]);
    expect(splitChoices(3)[1]!.days).toEqual(["Full Body A", "Full Body B", "Full Body C"]);
  });

  it("names progression modes from the domain's description", () => {
    expect(progressionName("double")).toBe("Double progression");
    expect(progressionLine("double")).toMatch(/^Add reps/);
  });
});

describe("plans and volume", () => {
  it("sorts muscles by region", () => {
    expect(musclesByRegion().slice(0, 3)).toEqual(["chest", "back", "traps"]);
  });

  it("describes supersets", () => {
    expect(supersetStructure([{ supersetGroup: "A" }, { supersetGroup: "A" }, { supersetGroup: null }])).toBe("1 pair · 1 straight");
    expect(supersetStructure([{ supersetGroup: null }])).toBeNull();
  });
});
