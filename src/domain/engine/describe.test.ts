import { describe, expect, it } from "vitest";
import type { ProgressionMode } from "../types";
import { describePlanPreferences, describeProgression, liftingStyleParts } from "./describe";

describe("describePlanPreferences", () => {
  it("summarises the owner's setup in one sentence", () => {
    expect(describePlanPreferences({ daysPerWeek: 3, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly" })).toBe(
      "Full body, 3 days, hypertrophy, 7–12 reps, mostly supersets",
    );
  });

  it("resolves unset preferences the way the generator does", () => {
    expect(describePlanPreferences({ daysPerWeek: 4 }, { goal: "increase_strength" })).toBe("Upper/lower, 4 days, strength, 4–6 reps, straight sets");
    expect(describePlanPreferences({ daysPerWeek: 3, split: "upper_lower", enableSupersets: true }, { goal: "longevity" })).toBe("Upper/lower/full, 3 days, balanced, 7–12 reps, some supersets");
    expect(describePlanPreferences({ daysPerWeek: 2, sessionMinutes: 30 }, { goal: "longevity", withMinutes: true })).toBe("Full body, 2 × 30 min, balanced, 7–12 reps, straight sets");
  });
});

describe("liftingStyleParts", () => {
  it("is split, emphasis, rep range and supersets, resolved like the generator", () => {
    expect(liftingStyleParts({ daysPerWeek: 3, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly" })).toEqual([
      "Full body",
      "hypertrophy",
      "7–12 reps",
      "mostly supersets",
    ]);
    expect(liftingStyleParts({ daysPerWeek: 4 }, { goal: "increase_strength" })).toEqual(["Upper/lower", "strength", "4–6 reps", "straight sets"]);
  });
});

describe("describeProgression", () => {
  it("has one plain line per mode", () => {
    const modes: ProgressionMode[] = ["linear", "double", "top_set", "reps_to_load", "time_distance"];
    const lines = modes.map(describeProgression);
    expect(new Set(lines).size).toBe(modes.length);
    for (const l of lines) {
      expect(l.length).toBeLessThan(140);
      expect(l).toMatch(/\.$/);
    }
    expect(describeProgression("double")).toMatch(/reps.*then add load/);
  });
});
