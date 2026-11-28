import { describe, expect, it } from "vitest";
import { auditProgram, buildWorkout, displayMassValue, getExercise, isPower, nextSession, personalRecords } from "@/domain";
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

  it("is what an lb lifter would log: whole-plate lb loads, never more reps than the target", () => {
    for (const w of data.workouts)
      for (const e of w.exercises)
        for (const s of e.sets) {
          if (s.massKg > 0) {
            const lb = displayMassValue(s.massKg, "lb");
            // Plates and dumbbells in lb: 2.5 lb steps at most (no "104.9 lb" from kg rounding).
            expect(Math.abs(lb * 2 - Math.round(lb * 2)), `${e.exerciseId} ${lb} lb`).toBeLessThan(0.02);
            expect(Math.round(lb * 10) % 25 === 0 || Math.round(lb * 10) % 10 === 0, `${e.exerciseId} ${lb} lb`).toBe(true);
          }
          if (s.kind === "working" && s.targetReps != null && s.reps != null) expect(s.reps).toBeLessThanOrEqual(s.targetReps);
        }
  });

  it("sets records only when the lifter really got stronger, and is deterministic", () => {
    const records = personalRecords(data.workouts, { asOf: NOW, benchmarks: data.benchmarkResults });
    expect(records.length).toBeGreaterThan(0);
    // The deload week is lighter on purpose: no records there.
    const deload = new Set(data.workouts.filter((w) => w.isDeload).map((w) => w.id));
    expect(records.filter((r) => deload.has(r.workoutId))).toEqual([]);
    // Every record is a set as logged: the target reps or fewer, never an invented extra rep.
    for (const r of records) {
      const w = data.workouts.find((x) => x.id === r.workoutId)!;
      const set = w.exercises.flatMap((e) => e.sets).find((s) => s.kind === "working" && s.massKg === r.set.massKg && s.reps === r.set.reps)!;
      expect(set.reps!).toBeLessThanOrEqual(set.targetReps!);
    }
    expect(JSON.stringify(buildDemoData(NOW))).toBe(JSON.stringify(data));
  });
});
