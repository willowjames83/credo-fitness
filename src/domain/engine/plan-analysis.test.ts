import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { getProgramTemplate, instantiateProgram } from "../catalog/programs";
import { at, emptyData, preferences, profile } from "../testing/fixtures";
import type { ProgramDay } from "../types";
import { auditContextFor, bandStatus, contributors, ladderMove, nextTargetFor, planChanges } from "./plan-analysis";
import { muscleCredit } from "./volume";

const program = instantiateProgram(getProgramTemplate("longevity_foundations_3day")!, 0, { id: "p" });

describe("plan analysis", () => {
  it("judges a band with a quarter-set of tolerance", () => {
    expect([bandStatus(3, 8, 12), bandStatus(10, 8, 12), bandStatus(14, 8, 12), bandStatus(0, 0, 0, true), bandStatus(7.8, 8, 12)]).toEqual(["below", "in", "above", "excluded", "in"]);
  });

  it("lists contributors with the domain's credit, biggest first, primer and power excluded", () => {
    const list = contributors(program, "glutes");
    expect(list.length).toBeGreaterThan(0);
    for (const c of list) expect(c.credit).toBe(muscleCredit(getExercise(c.exerciseId)!, "glutes"));
    expect(list[0]!.hardSets).toBeGreaterThanOrEqual(list.at(-1)!.hardSets);
    expect(list.some((c) => c.exerciseId === "kettlebell_swing")).toBe(false);
  });

  it("says what a refresh changed", () => {
    expect(planChanges(program, program)).toMatch(/^Same exercises/);
    const fewer = { days: program.days.map((d, i) => (i === 0 ? { ...d, exercises: d.exercises.slice(1) } : d)) };
    expect(planChanges(program, fewer)).toMatch(/sets a week/);
  });

  it("finds a bodyweight ladder move", () => {
    const def = getExercise("push_up")!;
    const ladder = def.ladder!;
    const i = ladder.indexOf("push_up");
    const day: ProgramDay = { id: "d", label: "D", focus: ["chest"], exercises: [{ exerciseId: "push_up", sets: 3, repMin: 8, repMax: 12, restS: 60 }] };
    if (i + 1 < ladder.length) expect(ladderMove(day, 0, ladder[i + 1]!)).toMatchObject({ direction: "up", from: def.name });
    expect(ladderMove(day, 0, "push_up")).toBeNull();
    expect(ladderMove(day, 0, "back_squat")).toBeNull();
  });

  it("builds the audit context for the lifter and their next target for one exercise", () => {
    const now = at(2026, 3, 2);
    const data = emptyData({ profile: profile({ goal: "build_muscle", birthYear: 1980 }), preferences: preferences({ sessionMinutes: 45 }) });
    expect(auditContextFor(data, now)).toMatchObject({ goal: "build_muscle", emphasis: "hypertrophy", sessionMinutes: 45, age: 46 });
    const t = nextTargetFor(data, getExercise("db_curl")!, now);
    expect(t).toMatchObject({ role: "accessory", inPlan: false });
    expect(t.rec.sets.length).toBeGreaterThan(0);
  });
});
