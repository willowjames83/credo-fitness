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

  // Hand-worked days (PROGRAMMING.md §3.6). Stimulus in hard-set equivalents, 4 = fully fatigued.
  const n = (k: number, kg: number, reps: number, rir?: number) => Array.from({ length: k }, () => (rir == null ? [kg, reps] : [kg, reps, rir]) as [number, number]);
  it("a lower day with swings and carries tires the legs and core, not the shoulders and arms (the review's 96%)", () => {
    const lower = workout(T, [
      { id: "back_squat", sets: n(4, 100, 6) }, // legs 4 → 100; core 2
      { id: "rdl", sets: n(3, 90, 8) }, // legs 3; back 0.75 (hinge: erectors, not upper back); core 1.5
      { id: "kettlebell_swing", sets: n(2, 24, 10) }, // power: legs 1; core, shoulders, back 0.4 each
      { id: "farmer_carry", sets: n(2, 32, 40) }, // carry: arms (grip) and back (traps) 0.6; core, shoulders 0.3
      { id: "calf_raise", sets: n(3, 80, 12) },
    ]);
    const r = byRegion(regionRecovery([lower], T + 2 * HOUR));
    expect(r.legs!.status).toBe("fatigued");
    expect(r.core!.status).toBe("fatigued");
    // Shoulders: 0.4 + 0.3 = 0.7 → 17%, minus two hours of 36. Arms: 0.6 → 15%. Back: 1.75 → 43%.
    expect(r.shoulders!.status).toBe("fresh");
    expect(r.arms!.status).toBe("fresh");
    expect(r.back!.status).toBe("recovering");
    expect(r.back!.fatigue).toBeLessThan(45);
    expect(r.chest!.lastTrainedAt).toBeNull();
  });

  it("an upper day tires the upper regions and leaves the legs fresh", () => {
    const upper = workout(T, [
      { id: "bench_press", sets: n(4, 80, 8) },
      { id: "barbell_row", sets: n(4, 70, 8) },
      { id: "ohp", sets: n(3, 45, 8) },
      { id: "db_curl", sets: n(3, 14, 12) },
    ]);
    const r = byRegion(regionRecovery([upper], T + 2 * HOUR));
    for (const region of ["chest", "back", "shoulders", "arms"] as const) expect(r[region]!.status, region).toBe("fatigued");
    expect(r.legs!.status).toBe("fresh");
  });

  it("scales with sets and effort, and sessions add up", () => {
    // Two hard sets of squats: half fatigued; two easy sets (5 in reserve): a quarter.
    const end = (w: ReturnType<typeof workout>) => Math.max(...w.exercises.flatMap((e) => e.sets.map((s) => s.completedAt!)));
    const hard = workout(T, [{ id: "back_squat", sets: n(2, 100, 5) }]);
    const easy = workout(T, [{ id: "back_squat", sets: n(2, 60, 5, 5) }]);
    expect(byRegion(regionRecovery([hard], end(hard))).legs!.fatigue).toBe(50);
    expect(byRegion(regionRecovery([easy], end(easy))).legs!.fatigue).toBe(25);
    // Monday 3 sets (75), Wednesday 3 sets: Monday's 25 left over plus Wednesday's 75.
    const mon = workout(T - 48 * HOUR, [{ id: "back_squat", sets: n(3, 100, 5) }]);
    const wed = workout(T, [{ id: "back_squat", sets: n(3, 100, 5) }]);
    const lastSet = wed.exercises[0]!.sets[2]!.completedAt!;
    const monSet = mon.exercises[0]!.sets[2]!.completedAt!;
    const both = byRegion(regionRecovery([mon, wed], lastSet)).legs!.fatigue;
    const expected = Math.floor(75 + 75 * (1 - (lastSet - monSet) / HOUR / 72));
    expect(both).toBe(expected);
    expect(byRegion(regionRecovery([wed], lastSet)).legs!.fatigue).toBe(75);
  });

  it("maps muscles to regions and labels statuses", () => {
    expect(regionOf("glutes")).toBe("legs");
    expect(regionOf("traps")).toBe("back");
    expect(regionOf("forearms")).toBe("arms");
    expect(recoveryStatus(0)).toBe("fresh");
    expect(recoveryStatus(40)).toBe("recovering");
    expect(recoveryStatus(80)).toBe("fatigued");
    expect(BASE_RECOVERY_HOURS.legs).toBe(72);
    // Four hard sets of primary work leave a region fully fatigued (one set no longer does).
    const w = workout(T, [{ id: "deadlift", sets: [[140, 5], [140, 5], [140, 5], [140, 5]] }]);
    expect(fatiguedRegions(regionRecovery([w], T + HOUR))).toContain("legs");
  });
});
