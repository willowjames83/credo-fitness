import { describe, expect, it } from "vitest";
import { auditProgram, buildWorkout, getExercise, isPower, nextSession } from "@/domain";
import { buildDemoData } from "./dev-seed";

// A Sunday evening, so the eighth week is complete.
const NOW = new Date(2026, 10, 29, 20).getTime();

describe("demo data", () => {
  const data = buildDemoData(NOW);

  it("follows the engine: six training weeks, then the week-7 deload", () => {
    const weeks = [...new Set(data.workouts.map((w) => w.programWeek))];
    expect(weeks).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const deload = data.workouts.filter((w) => w.isDeload).map((w) => w.programWeek);
    expect(deload).toEqual([7, 7, 7]);
    expect(nextSession(data, NOW)!.isDeload).toBe(false);
  });

  it("uses a plan that passes its audit and progresses the main lifts", () => {
    const program = data.programs[0]!;
    expect(auditProgram(program, { goal: "longevity", experience: "intermediate" }).errors).toEqual([]);
    const first = data.workouts[0]!.exercises.find((e) => e.role === "main")!;
    const last = data.workouts
      .filter((w) => !w.isDeload)
      .flatMap((w) => w.exercises)
      .filter((e) => e.exerciseId === first.exerciseId)
      .pop()!;
    expect(last.recommendedKg!).toBeGreaterThan(first.recommendedKg!);
  });

  it("never prescribes a favourite heavy lift as the power movement (logged or next)", () => {
    const logged = data.workouts.flatMap((w) => w.exercises);
    let n = 1;
    const next = nextSession(data, NOW)!;
    const built = next.program.days.map((day) => buildWorkout(data, { programDay: day, program: next.program, now: NOW, newId: () => `t${n++}` }));
    const all = [...logged, ...built.flatMap((w) => w.exercises)];
    expect(all.some((e) => e.role === "power")).toBe(true);
    for (const e of all.filter((x) => x.role === "power")) expect(isPower(getExercise(e.exerciseId)!), e.exerciseId).toBe(true);
  });
});
