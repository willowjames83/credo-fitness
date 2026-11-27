import { describe, expect, it } from "vitest";
import { HOUR, at, workout } from "../testing/fixtures";
import { BASE_RECOVERY_HOURS, fatiguedRegions, recoveryStatus, regionOf, regionRecovery } from "./recovery";

const T = at(2026, 3, 2, 10);

function byRegion(list: ReturnType<typeof regionRecovery>) {
  return Object.fromEntries(list.map((r) => [r.region, r]));
}

describe("regionRecovery", () => {
  it("is fresh everywhere with no training", () => {
    const r = regionRecovery([], T);
    expect(r).toHaveLength(6);
    expect(r.every((x) => x.fatigue === 0 && x.status === "fresh" && x.lastTrainedAt === null)).toBe(true);
  });

  it("decays linearly over the base recovery time", () => {
    // 4 sets of squats: legs primary (4 sets < 9 → base 72 h), core secondary.
    const w = workout(T - 5 * 60_000, [{ id: "back_squat", sets: [[100, 5], [100, 5], [100, 5], [100, 5]] }]);
    const lastSet = w.exercises[0]!.sets[3]!.completedAt!;
    const r0 = byRegion(regionRecovery([w], lastSet));
    expect(r0.legs!.fatigue).toBe(100);
    expect(r0.legs!.status).toBe("fatigued");
    const r36 = byRegion(regionRecovery([w], lastSet + 36 * HOUR));
    expect(r36.legs!.fatigue).toBe(50);
    expect(r36.legs!.status).toBe("recovering");
    expect(r36.legs!.readyAt).toBe(lastSet + 72 * HOUR);
    // Core (24 h base) is already recovered.
    expect(r36.core!.fatigue).toBe(0);
    expect(byRegion(regionRecovery([w], lastSet + 72 * HOUR)).legs!.fatigue).toBe(0);
    expect(r36.chest!.lastTrainedAt).toBeNull();
  });

  it("scales by the latest session's volume, not the whole week's", () => {
    const six = Array.from({ length: 6 }, () => [100, 5] as [number, number]);
    const mon = workout(T - 96 * HOUR, [{ id: "back_squat", sets: six }]);
    const wed = workout(T - 48 * HOUR, [{ id: "back_squat", sets: six }]);
    const fri = workout(T, [{ id: "back_squat", sets: six }]);
    const lastSet = fri.exercises[0]!.sets[5]!.completedAt!;
    // 6 sets on Friday (< 9) → base 72 h, not 18 sets' worth (144 h).
    expect(byRegion(regionRecovery([mon, wed, fri], lastSet)).legs!.readyAt).toBe(lastSet + 72 * HOUR);
  });

  it("extends recovery with volume beyond 9 sets", () => {
    const heavy = workout(T, [
      { id: "back_squat", sets: Array.from({ length: 9 }, () => [100, 5] as [number, number]) },
      { id: "leg_press", sets: Array.from({ length: 9 }, () => [150, 10] as [number, number]) },
    ]);
    const lastSet = Math.max(...heavy.exercises.flatMap((e) => e.sets.map((s) => s.completedAt!)));
    const r = byRegion(regionRecovery([heavy], lastSet + 72 * HOUR));
    // 18 sets → 2 × 72 h; halfway at 72 h.
    expect(r.legs!.fatigue).toBe(50);
  });

  it("counts secondary muscles at half volume and ignores old workouts", () => {
    const w = workout(T, [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }]);
    const r = byRegion(regionRecovery([w], T + 12 * HOUR));
    expect(r.chest!.fatigue).toBeGreaterThan(70);
    expect(r.arms!.fatigue).toBeGreaterThan(0);
    const old = workout(T - 8 * 24 * HOUR, [{ id: "bench_press", sets: [[80, 8]] }]);
    expect(byRegion(regionRecovery([old], T)).chest!.lastTrainedAt).toBeNull();
  });

  it("maps muscles to regions and labels statuses", () => {
    expect(regionOf("glutes")).toBe("legs");
    expect(regionOf("traps")).toBe("back");
    expect(regionOf("forearms")).toBe("arms");
    expect(recoveryStatus(0)).toBe("fresh");
    expect(recoveryStatus(40)).toBe("recovering");
    expect(recoveryStatus(80)).toBe("fatigued");
    expect(BASE_RECOVERY_HOURS.legs).toBe(72);
    const w = workout(T, [{ id: "deadlift", sets: [[140, 5]] }]);
    expect(fatiguedRegions(regionRecovery([w], T + HOUR))).toContain("legs");
  });
});
