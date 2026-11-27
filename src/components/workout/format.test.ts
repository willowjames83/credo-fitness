import { describe, expect, it } from "vitest";
import { recordText } from "./format";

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
