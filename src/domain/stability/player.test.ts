import { describe, expect, it } from "vitest";
import { ROUTINES, ROUTINE_BY_ID, type MobilityRoutine } from "../catalog/mobility";
import {
  buildSteps,
  itemDurationS,
  progressFraction,
  remainingDurationS,
  repSeconds,
  routineDrillIds,
  stepLabel,
  stepStartS,
  totalDurationS,
} from "./player";

const routine = (items: MobilityRoutine["items"]): MobilityRoutine => ({
  id: "test",
  name: "Test",
  kind: "mobility",
  summary: "Test routine",
  estimatedMinutes: 1,
  items,
});

describe("buildSteps", () => {
  it("expands per-side drills into left then right for each set", () => {
    const steps = buildSteps(routine([{ drillId: "side_plank", durationS: 10, sets: 2 }]));
    expect(steps.map((s) => [s.side, s.setIndex])).toEqual([
      ["left", 0],
      ["right", 0],
      ["left", 1],
      ["right", 1],
    ]);
    for (const step of steps) {
      expect(step.kind).toBe("timed");
      expect(step.durationS).toBe(10);
      expect(step.reps).toBeNull();
      expect(step.setCount).toBe(2);
    }
    expect(steps.map((s) => s.index)).toEqual([0, 1, 2, 3]);
  });

  it("produces one step per set for bilateral drills", () => {
    const steps = buildSteps(routine([{ drillId: "cat_cow", sets: 3 }]));
    expect(steps).toHaveLength(3);
    expect(steps.every((s) => s.side === null && s.kind === "reps" && s.reps === 8)).toBe(true);
  });

  it("uses the drill's default dose and lets items override it", () => {
    const [byDefault] = buildSteps(routine([{ drillId: "glute_bridge" }]));
    expect(byDefault).toMatchObject({ kind: "reps", reps: 12, durationS: null });
    const [overridden] = buildSteps(routine([{ drillId: "glute_bridge", durationS: 30 }]));
    expect(overridden).toMatchObject({ kind: "timed", durationS: 30, reps: null, estimatedS: 30 });
  });

  it("estimates rep steps from seconds per rep", () => {
    const [curlUp] = buildSteps(routine([{ drillId: "mcgill_curlup", reps: 5 }]));
    expect(curlUp?.estimatedS).toBe(5 * repSeconds("mcgill_curlup"));
    expect(repSeconds("mcgill_curlup")).toBe(10);
    expect(repSeconds("glute_bridge")).toBe(3);
  });

  it("carries drill name, kind, cues and source item index", () => {
    const steps = buildSteps(routine([{ drillId: "cat_cow" }, { drillId: "box_breathing" }]));
    expect(steps[1]!).toMatchObject({
      itemIndex: 1,
      drillId: "box_breathing",
      name: "Box breathing",
      drillKind: "breath",
    });
    expect(steps[1]!.cues.length).toBeGreaterThan(0);
  });

  it("rejects unknown drills and invalid doses", () => {
    expect(() => buildSteps(routine([{ drillId: "nope" }]))).toThrow(/Unknown drill/);
    expect(() => buildSteps(routine([{ drillId: "cat_cow", sets: 0 }]))).toThrow(/set count/);
    expect(() => buildSteps(routine([{ drillId: "cat_cow", reps: 0 }]))).toThrow(/dose/);
  });

  it("builds every built-in routine", () => {
    for (const r of ROUTINES)
      expect(buildSteps(r).length, r.id).toBeGreaterThanOrEqual(r.items.length);
  });
});

describe("durations", () => {
  const steps = buildSteps(
    routine([
      { drillId: "side_plank", durationS: 10 }, // 2 × 10
      { drillId: "glute_bridge", reps: 10 }, // 10 × 3
    ]),
  );

  it("totals the step estimates and matches item estimates", () => {
    expect(totalDurationS(steps)).toBe(50);
    expect(itemDurationS({ drillId: "side_plank", durationS: 10, sets: 3 })).toBe(60);
    expect(totalDurationS([])).toBe(0);
  });

  it("computes step start, remaining time and progress", () => {
    expect(stepStartS(steps, 0)).toBe(0);
    expect(stepStartS(steps, 2)).toBe(20);
    expect(stepStartS(steps, 99)).toBe(50);
    expect(remainingDurationS(steps, 1)).toBe(40);
    expect(progressFraction(steps, 0)).toBe(0);
    expect(progressFraction(steps, 2)).toBeCloseTo(0.4);
    expect(progressFraction(steps, 3)).toBe(1);
    expect(progressFraction([], 0)).toBe(1);
  });

  it("McGill Big 3 pyramid lasts about 7.5 minutes", () => {
    expect(totalDurationS(buildSteps(ROUTINE_BY_ID.mcgill_big_3!))).toBe(450);
  });
});

describe("helpers", () => {
  it("lists unique drill ids in order", () => {
    expect(routineDrillIds(ROUTINE_BY_ID.mcgill_big_3!)).toEqual([
      "mcgill_curlup",
      "side_plank",
      "bird_dog",
    ]);
  });

  it("labels side and set", () => {
    const steps = buildSteps(routine([{ drillId: "side_plank", sets: 2 }, { drillId: "cat_cow" }]));
    expect(stepLabel(steps[1]!)).toBe("Right · set 1 of 2");
    expect(stepLabel(steps[4]!)).toBe("");
  });
});
