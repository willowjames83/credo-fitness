import { describe, expect, it } from "vitest";
import { getProgramTemplate, instantiateProgram, muscleCredit, getExercise, type WorkoutExercise, type WorkoutSet } from "@/domain";
import {
  blockLine,
  contributors,
  defaultRepRangeFor,
  layoffMessage,
  musclesByRegion,
  planChanges,
  planPrefsOf,
  prefsPatch,
  progressionLine,
  progressionName,
  repsText,
  setKindLabel,
  setPlanSummary,
  setTargetText,
  splitChoices,
  supersetStructure,
  validSplit,
  bandStatus,
} from "./programming";

const set = (id: string, p: Partial<WorkoutSet> = {}): WorkoutSet => ({ id, kind: "working", massKg: 100, reps: 8, completedAt: null, ...p });
const ex = (sets: WorkoutSet[], p: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: "e",
  exerciseId: "bench_press",
  target: { sets: sets.length, repMin: 8, repMax: 12, restS: 120 },
  sets,
  ...p,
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
    expect(validSplit("push_pull_legs", 2)).toBe("auto");
  });

  it("fills defaults from the goal and keeps enableSupersets consistent", () => {
    const p = planPrefsOf({ daysPerWeek: 6, enableSupersets: true }, "build_muscle");
    expect(p).toMatchObject({ daysPerWeek: 4, emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "some" });
    expect(prefsPatch({ ...p, supersetStyle: "none" }).enableSupersets).toBe(false);
    expect(prefsPatch({ ...p, supersetStyle: "mostly" }).enableSupersets).toBe(true);
  });

  it("moves a default rep range with the emphasis but keeps a chosen one", () => {
    expect(defaultRepRangeFor({ emphasis: "balanced", repRange: "7-12" }, "strength")).toBe("4-6");
    expect(defaultRepRangeFor({ emphasis: "balanced", repRange: "8-15" }, "strength")).toBe("8-15");
  });

  it("names progression modes from the domain's description", () => {
    expect(progressionName("double")).toBe("Double progression");
    expect(progressionLine("double")).toMatch(/^Add reps/);
  });
});

describe("plans and volume", () => {
  const program = instantiateProgram(getProgramTemplate("longevity_foundations_3day")!, 0, { id: "p" });

  it("sorts muscles by region and judges a band", () => {
    expect(musclesByRegion().slice(0, 3)).toEqual(["chest", "back", "traps"]);
    expect([bandStatus(3, 8, 12), bandStatus(10, 8, 12), bandStatus(14, 8, 12), bandStatus(0, 0, 0, true)]).toEqual(["below", "in", "above", "excluded"]);
  });

  it("lists contributors with the domain's credit", () => {
    const list = contributors(program, "glutes");
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) expect(c.credit).toBe(muscleCredit(getExercise(c.exerciseId)!, "glutes"));
    expect(list[0]!.hardSets).toBeGreaterThanOrEqual(list.at(-1)!.hardSets);
  });

  it("describes supersets and what a refresh changed", () => {
    expect(supersetStructure([{ supersetGroup: "A" }, { supersetGroup: "A" }, { supersetGroup: null }])).toBe("1 pair · 1 straight");
    expect(supersetStructure([{ supersetGroup: null }])).toBeNull();
    expect(planChanges(program, program)).toMatch(/^Same exercises/);
    const fewer = { days: program.days.map((d, i) => (i === 0 ? { ...d, exercises: d.exercises.slice(1) } : d)) };
    expect(planChanges(program, fewer)).toMatch(/sets a week/);
  });
});
