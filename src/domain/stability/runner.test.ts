import { describe, expect, it } from "vitest";
import { buildSteps } from "./player";
import {
  READY_S,
  SWITCH_READY_S,
  completedSteps,
  finishRun,
  nextStep,
  pauseRun,
  previousStep,
  resolveRun,
  resumeRun,
  runDurationS,
  runView,
  skipReady,
  startRun,
} from "./runner";

const T0 = 1_800_000_000_000;
const s = (seconds: number) => T0 + seconds * 1000;

// side plank left (10 s), side plank right (10 s), glute bridge × 10 (tap), deep squat hold (30 s)
const steps = buildSteps({
  items: [
    { drillId: "side_plank", durationS: 10 },
    { drillId: "glute_bridge", reps: 10 },
    { drillId: "deep_squat_hold", durationS: 30 },
  ],
});

describe("routine runner", () => {
  it("starts with a get-ready beat before a timed step", () => {
    const run = startRun(steps, T0);
    const view = runView(run, steps, s(2));
    expect(view.phase).toBe("ready");
    expect(view.remainingS).toBe(READY_S - 2);
    expect(view.step?.side).toBe("left");
  });

  it("auto-advances timed steps from timestamps alone, with a shorter beat between sides", () => {
    const run = startRun(steps, T0);
    let r = resolveRun(run, steps, s(READY_S + 4));
    expect(r.stepIndex).toBe(0);
    expect(runView(r, steps, s(READY_S + 4)).remainingS).toBe(6);
    // Left ends at 15 s; the right side gets a 3 s beat, then 10 s.
    r = resolveRun(run, steps, s(READY_S + 10 + 1));
    expect(r).toMatchObject({ stepIndex: 1, phase: "ready" });
    expect(runView(r, steps, s(16)).remainingS).toBe(SWITCH_READY_S - 1);
    // A long sleep stops at the rep step, which waits for a tap.
    r = resolveRun(run, steps, s(600));
    expect(r).toMatchObject({ stepIndex: 2, phase: "active", finishedAt: null });
    expect(runView(r, steps, s(600)).remainingS).toBeNull();
  });

  it("advances rep steps on tap and finishes after the last timed step", () => {
    let r = resolveRun(startRun(steps, T0), steps, s(100));
    r = nextStep(r, steps, s(100));
    expect(r).toMatchObject({ stepIndex: 3, phase: "ready" });
    r = resolveRun(r, steps, s(100 + READY_S + 30));
    expect(r.finishedAt).toBe(s(100 + READY_S + 30));
    expect(completedSteps(r, steps)).toBe(steps.length);
    expect(runDurationS(r, s(999))).toBe(135);
    expect(runView(r, steps, s(999)).done).toBe(true);
  });

  it("pauses the countdown and shifts it on resume", () => {
    let r = startRun(steps, T0);
    r = pauseRun(r, steps, s(READY_S + 4)); // 6 s left on the left side
    expect(resolveRun(r, steps, s(300)).stepIndex).toBe(0);
    expect(runView(r, steps, s(300)).remainingS).toBe(6);
    expect(runView(r, steps, s(300)).paused).toBe(true);
    r = resumeRun(r, s(60));
    expect(runView(r, steps, s(62)).remainingS).toBe(4);
    expect(runDurationS(r, s(62))).toBe(62 - (60 - READY_S - 4));
  });

  it("moves back, skips the beat and finishes early", () => {
    let r = startRun(steps, T0);
    r = skipReady(r, steps, s(1));
    expect(runView(r, steps, s(1))).toMatchObject({ phase: "active", remainingS: 10 });
    r = nextStep(r, steps, s(2));
    expect(r.stepIndex).toBe(1);
    r = previousStep(r, steps, s(3));
    expect(r).toMatchObject({ stepIndex: 0, phase: "ready" });
    r = finishRun(r, steps, s(5));
    expect(r.finishedAt).toBe(s(5));
    expect(previousStep(r, steps, s(6)).stepIndex).toBe(steps.length - 1);
  });

  it("finishes an empty routine immediately", () => {
    expect(startRun([], T0).finishedAt).toBe(T0);
  });
});
