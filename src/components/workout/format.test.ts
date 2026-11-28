import { describe, expect, it } from "vitest";
import { nextStepText, recordText, summaryHeadline } from "./format";

describe("nextStepText", () => {
  it("names the step in the lifter's units", () => {
    expect(nextStepText({ metric: "load", from: 60, to: 62.5 }, "kg")).toBe("60 → 62.5 kg");
    expect(nextStepText({ metric: "load", from: 20, to: 22.5 }, "kg", true)).toBe("20 → 22.5 kg / hand");
    expect(nextStepText({ metric: "load", from: 45.359237, to: 47.627199 }, "lb")).toBe("100 → 105 lb");
    expect(nextStepText({ metric: "reps", from: 8, to: 9 }, "kg")).toBe("8 → 9 reps");
    expect(nextStepText({ metric: "time", from: 40, to: 45 }, "kg")).toBe("40 → 45 s");
    expect(nextStepText({ metric: "distance", from: 30, to: 35 }, "lb")).toBe("30 → 35 m");
    expect(nextStepText({ metric: "reps", from: 44, to: 46, total: true }, "kg")).toBe("+2 reps total");
    expect(nextStepText({ metric: "reps", from: 44, to: 45, total: true }, "kg")).toBe("+1 rep total");
  });
});

describe("summaryHeadline", () => {
  const base = { targets: { hit: 12, total: 12 }, records: [], previous: null, volumeKg: 5000, workingSets: 12 };
  it("leads with the targets, then records and the comparison with last time", () => {
    expect(summaryHeadline(base)).toBe("Every target hit");
    const rec = { exerciseId: "x", workoutId: "w", achievedAt: 0, e1rmKg: 1, previousE1rmKg: 0, set: { massKg: 1, reps: 1 } };
    expect(summaryHeadline({ ...base, targets: { hit: 10, total: 12 }, records: [rec, rec], previous: { workoutId: "p", at: 0, volumeKg: 4700, workingSets: 12 } })).toBe(
      "10 of 12 targets hit · 2 new records · 6% more volume than last time",
    );
    expect(summaryHeadline({ ...base, records: [rec], previous: { workoutId: "p", at: 0, volumeKg: 5010, workingSets: 12 } })).toBe("Every target hit · a new record · same volume as last time");
    expect(summaryHeadline({ ...base, targets: { hit: 0, total: 0 }, workingSets: 1 })).toBe("1 working set");
  });
});

describe("recordText", () => {
  it("reads an e1RM record as the estimate and its gain", () => {
    expect(recordText({ e1rmKg: 100, previousE1rmKg: 97.5, set: { massKg: 90, reps: 4 } }, "kg")).toEqual({ value: "100 kg", label: "est. 1RM", gain: "+3 kg" });
    expect(recordText({ kind: "e1rm", e1rmKg: 100, previousE1rmKg: null, set: { massKg: 90, reps: 4 } }, "kg").gain).toBeNull();
  });

  it("reads a rep record as reps, never as an estimated 1RM", () => {
    const r = recordText({ kind: "reps", e1rmKg: 20, previousE1rmKg: null, set: { massKg: 14, reps: 12 }, previousReps: 10 }, "kg");
    expect(r).toEqual({ value: "12 reps", label: "rep record", gain: "+2 reps" });
    expect(recordText({ kind: "reps", e1rmKg: 20, previousE1rmKg: null, set: { massKg: 14, reps: 11 }, previousReps: 10 }, "lb").gain).toBe("+1 rep");
  });
});
