import { describe, expect, it } from "vitest";
import { nextStepText, recordText, setAside, summaryHeadline, weekHardSetsText } from "./format";

describe("nextStepText", () => {
  it("names the step in the lifter's units", () => {
    expect(nextStepText({ metric: "load", from: 60, to: 62.5 }, "kg")).toBe("+2.5 → 62.5 kg");
    expect(nextStepText({ metric: "load", from: 20, to: 22.5 }, "kg", true)).toBe("+2.5 → 22.5 kg / hand");
    expect(nextStepText({ metric: "load", from: 45.359237, to: 47.627199 }, "lb")).toBe("+5 → 105 lb");
    expect(nextStepText({ metric: "reps", from: 8, to: 9 }, "kg")).toBe("+1 rep a set");
    expect(nextStepText({ metric: "time", from: 40, to: 45 }, "kg")).toBe("+5 s");
    expect(nextStepText({ metric: "distance", from: 30, to: 35 }, "lb")).toBe("+5 m");
    expect(nextStepText({ metric: "reps", from: 44, to: 46, total: true }, "kg")).toBe("+2 reps");
    expect(nextStepText({ metric: "reps", from: 44, to: 45, total: true }, "kg")).toBe("+1 rep");
  });
});

describe("setAside", () => {
  const set = { kind: "working" as const, targetReps: 10, targetRir: 2, reps: 10 };
  it("says nothing the row already says", () => {
    expect(setAside(set, "weight_reps", "1–2 in reserve")).toBeNull();
    expect(setAside({ ...set, kind: "warmup" }, "weight_reps", null)).toBeNull();
  });
  it("shows the target once the value is off it, and an effort that differs from the exercise's", () => {
    expect(setAside({ ...set, reps: 8 }, "weight_reps", "1–2 in reserve")).toBe("Aim 10");
    expect(setAside({ ...set, targetRir: 3 }, "weight_reps", "1–2 in reserve")).toBe("3 in reserve");
    expect(setAside({ kind: "working", targetReps: 40, durationS: 35 }, "duration", null)).toBe("Aim 40 s");
  });
});

describe("summaryHeadline", () => {
  const base = { targets: { hit: 12, total: 12 }, records: [], previous: null, volumeKg: 5000, workingSets: 12 };
  it("leads with the targets, then records and the comparison with last time", () => {
    expect(summaryHeadline(base)).toBe("Every target hit");
    const rec = { exerciseId: "x", workoutId: "w", achievedAt: 0, e1rmKg: 1, previousE1rmKg: 0, set: { massKg: 1, reps: 1 } };
    expect(summaryHeadline({ ...base, targets: { hit: 10, total: 12 }, records: [rec, rec], previous: { workoutId: "p", at: 0, volumeKg: 4700, workingSets: 12, skippedExercises: 0 } })).toBe(
      "10 of 12 targets hit · 2 new records · 6% more volume than last time",
    );
    expect(summaryHeadline({ ...base, records: [rec], previous: { workoutId: "p", at: 0, volumeKg: 5010, workingSets: 12, skippedExercises: 0 } })).toBe("Every target hit · a new record · same volume as last time");
    expect(summaryHeadline({ ...base, targets: { hit: 0, total: 0 }, workingSets: 1 })).toBe("1 working set");
  });

  it("leads a session cut short with what was done, and never compares its volume", () => {
    const rec = { exerciseId: "x", workoutId: "w", achievedAt: 0, e1rmKg: 1, previousE1rmKg: 0, set: { massKg: 1, reps: 1 } };
    const prev = { workoutId: "p", at: 0, volumeKg: 9000, workingSets: 24, skippedExercises: 0 };
    expect(summaryHeadline({ ...base, exercises: [1], skippedExercises: 8, records: [rec], previous: prev })).toBe("1 of 9 exercises · every target hit · a new record");
    expect(summaryHeadline({ ...base, targets: { hit: 0, total: 0 }, exercises: [1, 2], skippedExercises: 1 })).toBe("2 of 3 exercises");
    // A whole session is not compared with a cut-short one either.
    expect(summaryHeadline({ ...base, previous: { ...prev, volumeKg: 1000, skippedExercises: 5 } })).toBe("Every target hit");
  });
});

describe("recordText", () => {
  it("reads an e1RM record as the estimate and its gain", () => {
    expect(recordText({ e1rmKg: 100, previousE1rmKg: 97.5, set: { massKg: 90, reps: 4 } }, "kg")).toEqual({ value: "100 kg", label: "est. 1RM", gain: "+3 kg" });
    expect(recordText({ kind: "e1rm", e1rmKg: 100, previousE1rmKg: null, set: { massKg: 90, reps: 4 } }, "kg").gain).toBeNull();
  });

  it("reads a rep record as reps, never as an estimated 1RM", () => {
    const r = recordText({ kind: "reps", e1rmKg: 20, previousE1rmKg: null, set: { massKg: 14, reps: 12 }, previousReps: 10 }, "kg");
    expect(r).toEqual({ value: null, label: "rep record", gain: "+2 reps" });
  });

  it("reads a heavier load at the prescribed reps as heaviest yet", () => {
    expect(recordText({ kind: "reps", e1rmKg: 20, previousE1rmKg: null, set: { massKg: 16, reps: 10 }, previousReps: null }, "kg")).toEqual({ value: null, label: "heaviest yet", gain: null });
    expect(recordText({ kind: "reps", e1rmKg: 20, previousE1rmKg: null, set: { massKg: 14, reps: 11 }, previousReps: 10 }, "lb").gain).toBe("+1 rep");
  });
});

describe("weekHardSetsText", () => {
  it("says the week against the plan in words", () => {
    expect(weekHardSetsText(45, 60)).toBe("45 of 60 hard sets");
    expect(weekHardSetsText(60, 60)).toBe("60 hard sets, as planned");
    expect(weekHardSetsText(80, 60)).toBe("80 hard sets, 20 over plan");
    expect(weekHardSetsText(12.5, null)).toBe("12.5 hard sets");
  });
});
