import { describe, expect, it } from "vitest";
import { SPLITS_FOR_DAYS, defaultRepRangeFor, planPrefsOf, prefsPatch, validSplit } from "./plan-preferences";
import { splitFor } from "./generator";

describe("plan preferences", () => {
  it("knows which splits are valid for each day count, and falls back to auto", () => {
    expect(SPLITS_FOR_DAYS[2]).not.toContain("push_pull_legs");
    expect(validSplit("push_pull_legs", 2)).toBe("auto");
    expect(validSplit("push_pull_legs", 3)).toBe("push_pull_legs");
    expect(validSplit("auto", 4)).toBe("auto");
    // Every listed split builds the day count it is listed for.
    for (const days of [2, 3, 4] as const) for (const s of SPLITS_FOR_DAYS[days]) expect(splitFor(days, s).days).toHaveLength(days);
  });

  it("fills defaults from the goal and keeps enableSupersets consistent", () => {
    const p = planPrefsOf({ daysPerWeek: 6, enableSupersets: true }, "build_muscle");
    expect(p).toMatchObject({ daysPerWeek: 4, emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "some" });
    expect(planPrefsOf(null, "increase_strength")).toMatchObject({ daysPerWeek: 3, sessionMinutes: 60, split: "auto", emphasis: "strength", repRange: "4-6", supersetStyle: "none" });
    expect(planPrefsOf({ daysPerWeek: 2, split: "push_pull_legs" }, "longevity").split).toBe("auto");
    expect(prefsPatch({ ...p, supersetStyle: "none" }).enableSupersets).toBe(false);
    expect(prefsPatch({ ...p, supersetStyle: "mostly" }).enableSupersets).toBe(true);
  });

  it("moves a default rep range with the emphasis but keeps a chosen one", () => {
    expect(defaultRepRangeFor({ emphasis: "balanced", repRange: "7-12" }, "strength")).toBe("4-6");
    expect(defaultRepRangeFor({ emphasis: "balanced", repRange: "8-15" }, "strength")).toBe("8-15");
  });
});
