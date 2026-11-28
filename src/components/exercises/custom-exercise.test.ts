import { describe, expect, it } from "vitest";
import { getExercise, sidesPerSet } from "@/domain";
import { definitionFromDraft, draftFrom } from "./custom-exercise";

const base = { ...draftFrom(null), name: "Single-arm cable row", primaryMuscles: ["back" as const], equipment: ["cable" as const], pattern: "pull" as const };

describe("custom exercises", () => {
  it("per hand is the load one hand holds; one side at a time is timed as two sides a set", () => {
    const perHand = definitionFromDraft("c1", { ...base, perSide: true, unilateral: false });
    expect(perHand.perSide).toBe(true);
    expect(sidesPerSet(perHand)).toBe(1);
    const oneSide = definitionFromDraft("c2", { ...base, perSide: true, unilateral: true });
    expect(oneSide.tags).toContain("unilateral");
    expect(sidesPerSet(oneSide)).toBe(2);
  });

  it("round-trips the one-side setting and keeps other tags", () => {
    const def = definitionFromDraft("c3", { ...base, perSide: false, unilateral: true }, { ...getExercise("bench_press")!, tags: ["grip"] });
    expect(def.tags).toEqual(["grip", "unilateral"]);
    expect(draftFrom(def).unilateral).toBe(true);
    expect(definitionFromDraft("c3", { ...draftFrom(def), unilateral: false }, def).tags).toEqual(["grip"]);
  });
});
