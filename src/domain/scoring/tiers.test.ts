import { describe, expect, it } from "vitest";
import { PILLAR_WEIGHTS, SCORE_TIERS, UNSCORED_LABEL, clampScore, scoreFromTarget, tierLabel, weightedScore } from "./tiers";

describe("tiers", () => {
  it("labels scores at the boundaries", () => {
    expect(tierLabel(0, "credo")).toBe("Starting");
    expect(tierLabel(20, "credo")).toBe("Starting");
    expect(tierLabel(21, "credo")).toBe("Building");
    expect(tierLabel(61, "credo")).toBe("Thriving");
    expect(tierLabel(81, "credo")).toBe("Credo-proof");
    expect(tierLabel(100, "strength")).toBe("Exceptional");
    expect(tierLabel(40, "stability")).toBe("Inconsistent");
    expect(tierLabel(41, "cardio")).toBe("On track");
    expect(tierLabel(90, "nutrition")).toBe("Consistent");
    expect(tierLabel(91, "nutrition")).toBe("Locked in");
  });

  it("has an unscored label for null", () => {
    expect(tierLabel(null, "credo")).toBe(UNSCORED_LABEL);
    expect(tierLabel(Number.NaN, "cardio")).toBe(UNSCORED_LABEL);
  });

  it("covers every domain with five tiers", () => {
    for (const tiers of Object.values(SCORE_TIERS)) expect(tiers).toHaveLength(5);
  });

  it("weights pillars 35/35/15/15", () => {
    expect(PILLAR_WEIGHTS).toEqual({ strength: 0.35, cardio: 0.35, stability: 0.15, nutrition: 0.15 });
  });
});

describe("scoreFromTarget (Swift curve)", () => {
  it("is linear to 90 below target and adds up to 10 above", () => {
    expect(scoreFromTarget(0, 150)).toBe(0);
    expect(scoreFromTarget(75, 150)).toBe(45);
    expect(scoreFromTarget(150, 150)).toBe(90);
    expect(scoreFromTarget(225, 150)).toBe(95);
    expect(scoreFromTarget(300, 150)).toBe(100);
    expect(scoreFromTarget(1000, 150)).toBe(100);
    expect(scoreFromTarget(10, 0)).toBe(0);
    expect(scoreFromTarget(-5, 10)).toBe(0);
  });

  it("clamps and re-normalises weighted scores", () => {
    expect(clampScore(120)).toBe(100);
    expect(clampScore(-3)).toBe(0);
    expect(weightedScore([])).toBeNull();
    expect(weightedScore([{ score: 80, weight: 0.4 }, { score: 40, weight: 0.2 }])).toBe(67);
  });
});
