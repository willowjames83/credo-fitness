import { describe, expect, it } from "vitest";
import type { PillarScore } from "@/domain";
import { STRENGTH_SUBSCORES, type StrengthSubscore } from "@/domain/scoring/strength";
import { biggestGap, earnLever, ordinal, pillarLever, strengthLever } from "./levers";

const sub = (scores: Array<number | null>): StrengthSubscore[] =>
  STRENGTH_SUBSCORES.map((m, i) => ({
    ...m,
    score: scores[i] ?? null,
    keyLift: null,
    e1rmKg: null,
    relativeStrength: null,
    percentile: scores[i] ?? null,
    value: null,
    unit: null,
    at: null,
  }));

describe("biggestGap", () => {
  it("weighs the shortfall by the component weight", () => {
    expect(
      biggestGap([
        { key: "a", score: 50, weight: 0.2 },
        { key: "b", score: 70, weight: 0.4 },
      ])?.key,
    ).toBe("b");
    expect(biggestGap([{ key: "a", score: 100, weight: 1 }])).toBeNull();
  });
});

describe("strengthLever", () => {
  it("asks to test the heaviest-weighted missing movement first", () => {
    const l = strengthLever(sub([60, null, 70, 70, null, 50, 40, 40]));
    expect(l?.href).toBe("/app/progress/credo-ten?log=pull_ups");
  });
  it("otherwise targets the weakest weighted movement", () => {
    const l = strengthLever(sub([60, 60, 70, 70, 80, 80, 80, 20]));
    expect(l?.action).toMatch(/endurance/);
    expect(l?.why).toMatch(/20th percentile/);
  });
  it("never calls a movement the weakest when a lighter-weighted one is lower", () => {
    // Lower push (15%) at 44 costs more score than carry (10%) at 29, but carry is the weakest.
    const l = strengthLever(sub([60, 68, 44, 47, 79, 80, 29, 79]));
    expect(l?.action).toMatch(/lower push/);
    expect(l?.why).toMatch(/44th percentile it has the most to add/);
    expect(l?.why).not.toMatch(/weakest/);
  });
});

describe("pillarLever", () => {
  const cardio = (components: PillarScore["components"]): PillarScore => ({
    pillar: "cardio",
    score: 60,
    label: "",
    components,
  });
  it("explains how to earn an unscored pillar", () => {
    expect(
      pillarLever("nutrition", { pillar: "nutrition", score: null, label: "", components: [] }),
    ).toEqual(earnLever("nutrition"));
  });
  it("points at the biggest gap", () => {
    const l = pillarLever(
      "cardio",
      cardio([
        { key: "zone2", label: "", score: 40, weight: 0.4 },
        { key: "frequency", label: "", score: 90, weight: 0.2 },
      ]),
    );
    expect(l.href).toBe("/app/train/cardio");
    expect(l.action).toMatch(/Zone 2/);
  });
  it("suggests VO₂ max once cardio habits are in place", () => {
    const l = pillarLever("cardio", cardio([{ key: "zone2", label: "", score: 95, weight: 0.4 }]));
    expect(l.href).toMatch(/log=vo2max/);
  });
});

describe("ordinal", () => {
  it("formats ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 72.4].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "72nd",
    ]);
  });
});
