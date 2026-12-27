import { describe, expect, it } from "vitest";
import {
  STRENGTH_SUBSCORES,
  type StrengthBreakdown,
  type StrengthSubscore,
} from "@/domain/scoring/strength";
import {
  WHEEL_ORDER,
  levelLine,
  movementLine,
  movementShare,
  outOf100,
  peers,
  subscoreLine,
  wedgeDescription,
} from "./strength-meaning";

const NOW = new Date(2026, 11, 27, 12).getTime();
const EMPTY = {
  score: null,
  keyLift: null,
  e1rmKg: null,
  relativeStrength: null,
  percentile: null,
  value: null,
  unit: null,
  at: null,
};
const sub = (
  key: StrengthSubscore["key"],
  over: Partial<StrengthSubscore> = {},
): StrengthSubscore => ({
  ...STRENGTH_SUBSCORES.find((s) => s.key === key)!,
  ...EMPTY,
  ...over,
});

function breakdown(
  percentiles: Array<number | null>,
  consistency: number | null,
): StrengthBreakdown {
  const subscores = STRENGTH_SUBSCORES.map((m, i) =>
    sub(m.key, { score: percentiles[i] ?? null, percentile: percentiles[i] ?? null }),
  );
  const scored = subscores.filter((s) => s.score != null);
  return {
    subscores,
    percentile: 50,
    consistency: null,
    demographic: "",
    score: {
      pillar: "strength",
      score: scored.length >= 2 ? 50 : null,
      label: "",
      components:
        consistency == null
          ? []
          : [{ key: "consistency", label: "Consistency", score: consistency, weight: 0.2 }],
    },
  };
}

describe("the wheel's order", () => {
  it("has every movement once", () => {
    expect([...WHEEL_ORDER].sort()).toEqual(STRENGTH_SUBSCORES.map((s) => s.key).sort());
  });
  it("mirrors pull and push: each half is half the weight, upper on top, lower below", () => {
    const weight = (k: string) => STRENGTH_SUBSCORES.find((s) => s.key === k)!.weight;
    expect(WHEEL_ORDER.slice(0, 4).map(weight)).toEqual(
      [...WHEEL_ORDER.slice(4)].reverse().map(weight),
    );
    expect([WHEEL_ORDER[0], WHEEL_ORDER[7]]).toEqual(["upper_pull", "upper_push"]);
    expect([WHEEL_ORDER[3], WHEEL_ORDER[4]]).toEqual(["lower_pull", "lower_push"]);
  });
});

describe("what a percentile means", () => {
  it("names the people it is measured against", () => {
    expect([peers("male"), peers("female"), peers(undefined)]).toEqual([
      "men your age",
      "women your age",
      "people your age",
    ]);
  });
  it("never claims to beat everyone, or no one", () => {
    expect(outOf100(100, "female")).toBe("99 in 100 women your age");
    expect(outOf100(0, "male")).toBe("1 in 100 men your age");
  });
  it("says it for the whole score and for one movement", () => {
    expect(levelLine(57.4, "male")).toBe("Stronger than about 57 in 100 men your age.");
    expect(levelLine(null, "male")).toBe("Two movements with a result give you a score.");
    expect(movementLine(sub("grip", { percentile: 80 }), "female")).toBe(
      "Better than about 80 in 100 women your age.",
    );
    expect(movementLine(sub("grip"), "female")).toBe(
      "No result yet, so it isn't part of your score.",
    );
  });
  it("describes a wedge for a screen reader", () => {
    expect(wedgeDescription(sub("carry", { percentile: 29.2 }))).toBe("Carry, 29th percentile");
    expect(wedgeDescription(sub("carry"))).toBe("Carry, no result yet");
  });
});

describe("movementShare", () => {
  const total = (b: StrengthBreakdown) =>
    b.subscores.reduce((a, s) => a + (movementShare(b, s) ?? 0), 0);
  it("is the movement's weight in the 80% that is not consistency", () => {
    const b = breakdown([50, 50, 50, 50, 50, 50, 50, 50], 100);
    expect(movementShare(b, b.subscores[0]!)).toBeCloseTo(0.12);
    expect(movementShare(b, b.subscores[4]!)).toBeCloseTo(0.08);
    expect(total(b)).toBeCloseTo(0.8);
  });
  it("is shared over the movements that have a result", () => {
    const b = breakdown([50, 50, 50, 50, null, null, 50, 50], 100);
    expect(movementShare(b, b.subscores[0]!)).toBeCloseTo(0.15);
    expect(movementShare(b, b.subscores[4]!)).toBeNull();
    expect(total(b)).toBeCloseTo(0.8);
  });
  it("is all of the score with no session logged, and nothing while there is no score", () => {
    expect(total(breakdown([50, 50, null, null, null, null, null, null], null))).toBeCloseTo(1);
    const one = breakdown([50, null, null, null, null, null, null, null], null);
    expect(movementShare(one, one.subscores[0]!)).toBeNull();
  });
});

describe("subscoreLine", () => {
  const plain = (s: string) => s.replaceAll("\u00a0", " ");
  const at = new Date(2026, 11, 21, 9).getTime();
  it("gives a lift's 1RM, a carry's load per hand and a test's reps or seconds, each with its date", () => {
    const squat = sub("lower_push", {
      keyLift: { id: "back_squat", name: "Back Squat" },
      e1rmKg: 100,
      value: 100,
      unit: "kg",
      relativeStrength: 1.25,
      at,
    });
    expect(plain(subscoreLine(squat, "kg", NOW))).toBe(
      "Back Squat · est. 1RM 100 kg · 1.25× bodyweight · 21 Dec",
    );
    const carry = sub("carry", {
      keyLift: { id: "farmer_carry", name: "Farmer Carry" },
      value: 40,
      unit: "kg",
      relativeStrength: 0.5,
      at,
    });
    expect(plain(subscoreLine(carry, "kg", NOW))).toBe(
      "Farmer Carry · 40 kg per hand · 0.50× bodyweight · 21 Dec",
    );
    const pull = sub("upper_pull", {
      keyLift: { id: "pullup", name: "Pull-up" },
      e1rmKg: 12,
      value: 8,
      unit: "reps",
      relativeStrength: 0.15,
      at,
    });
    expect(plain(subscoreLine(pull, "kg", NOW))).toBe("Pull-up · 8 reps · 21 Dec");
    const plank = sub("core", {
      keyLift: { id: "plank", name: "Plank" },
      value: 120,
      unit: "seconds",
      at,
    });
    expect(plain(subscoreLine(plank, "kg", NOW))).toBe("Plank · 120 s · 21 Dec");
  });
  it("only breaks between facts", () => {
    const plank = sub("core", {
      keyLift: { id: "plank", name: "Side Plank" },
      value: 60,
      unit: "seconds",
      at,
    });
    expect(subscoreLine(plank, "kg", NOW).split(" ")).toEqual([
      "Side\u00a0Plank",
      "·",
      "60\u00a0s",
      "·",
      "21\u00a0Dec",
    ]);
  });
  it("says how to earn a missing one", () => {
    expect(subscoreLine(sub("grip"), "kg", NOW)).toBe("Log a set or a benchmark to score it.");
  });
});
