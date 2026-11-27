import { describe, expect, it } from "vitest";
import { at, preferences, profile, protein } from "../testing/fixtures";
import { dayProtein, proteinByDay, proteinGramsPerKg, proteinTargetG, proteinTargetSource } from "./targets";

describe("protein target", () => {
  it("uses 2.2 g/kg for muscle and strength goals and 1.8 g/kg otherwise, rounded to 5 g", () => {
    expect(proteinGramsPerKg("build_muscle")).toBe(2.2);
    expect(proteinGramsPerKg("longevity")).toBe(1.8);
    expect(proteinTargetG(profile({ goal: "build_muscle" }), preferences(), 84)).toBe(185); // 184.8
    expect(proteinTargetG(profile({ goal: "increase_strength" }), preferences(), 70)).toBe(155); // 154
    expect(proteinTargetG(profile({ goal: "longevity" }), preferences(), 84)).toBe(150); // 151.2
    expect(proteinTargetG(profile({ goal: "get_lean" }), preferences(), 61)).toBe(110); // 109.8
  });

  it("lets a manual override win", () => {
    expect(proteinTargetG(profile(), preferences({ proteinTargetG: 140 }), 84)).toBe(140);
    expect(proteinTargetSource(preferences({ proteinTargetG: 140 }))).toBe("manual");
    expect(proteinTargetSource(preferences())).toBe("computed");
    expect(proteinTargetG(null, preferences({ proteinTargetG: 120 }), 0)).toBe(120);
  });

  it("returns 0 without a profile or bodyweight", () => {
    expect(proteinTargetG(null, null, 84)).toBe(0);
    expect(proteinTargetG(profile(), null, 0)).toBe(0);
  });
});

describe("protein totals", () => {
  const e = [
    protein(at(2026, 3, 1, 8), 30),
    protein(at(2026, 3, 1, 13), 45),
    protein(at(2026, 3, 2, 8), 25),
    protein(at(2026, 3, 2, 9), 50, { deletedAt: 1 }),
  ];

  it("sums by day, ignoring deleted entries", () => {
    expect(dayProtein(e, "2026-03-01")).toBe(75);
    expect(dayProtein(e, "2026-03-02")).toBe(25);
    expect(dayProtein(e, "2026-03-03")).toBe(0);
    expect([...proteinByDay(e)]).toEqual([
      ["2026-03-01", 75],
      ["2026-03-02", 25],
    ]);
  });
});
