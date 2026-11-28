import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { at, DAY, profile, workout } from "../testing/fixtures";
import type { ExerciseDefinition, Workout } from "../types";
import { lbToKg } from "../units";
import { layoffState } from "./block";
import { BRIEF_MAX, briefRationale, detectStall, linearTarget, recommendSets, withNote, type ProgressionContext } from "./progression";
import { exerciseHistory } from "./e1rm";

const ex = (id: string): ExerciseDefinition => getExercise(id)!;
const NOW = at(2026, 3, 2);
const ctx = (over: Partial<ProgressionContext> = {}): ProgressionContext => ({ workouts: [], profile: profile(), bodyMassKg: 84, asOf: NOW, ...over });

/** n weekly sessions of one exercise with per-set [kg, reps, rir]. */
function weekly(id: string, rows: Array<Array<[number, number, number?]>>, target: { repMin: number; repMax: number }, start = NOW - rows.length * 7 * DAY): Workout[] {
  return rows.map((sets, i) => workout(start + i * 7 * DAY, [{ id, sets, target }]));
}

describe("double progression", () => {
  const t = { repMin: 8, repMax: 12 };
  it("holds the load and adds reps, then adds the smallest increment at the top", () => {
    const mid = recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 9, 2], [80, 9, 2], [80, 9, 2]]], t), target: t, sets: 3, role: "secondary" }));
    expect(mid.mode).toBe("double");
    expect(mid.massKg).toBe(80);
    expect(mid.sets.map((s) => s.reps).every((r) => r >= 10)).toBe(true);
    expect(mid.sets.every((s) => s.rir === 2)).toBe(true);
    const top = recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 12, 2], [80, 12, 2], [80, 12, 2]]], t), target: t, sets: 3, role: "secondary" }));
    expect(top.massKg).toBe(82.5);
    expect(top.rationale).toMatch(/82\.5 kg/);
  });

  it("widens the range before a big dumbbell jump (light dumbbells)", () => {
    // 2 kg on 10 kg is 20%: build to 15 first.
    const atTop = recommendSets(ex("lateral_raise"), ctx({ workouts: weekly("lateral_raise", [[[10, 12, 1], [10, 12, 1], [10, 12, 1]]], t), target: t, sets: 3, role: "accessory" }));
    expect(atTop.massKg).toBe(10);
    expect(atTop.repRange.repMax).toBe(15);
    expect(atTop.rationale).toMatch(/big jump/);
    // The session keeps the plan's range on screen; the short reason says why reps go past it.
    expect(atTop.widened).toBe(true);
    expect(atTop.brief).toMatch(/^2 kg jump next → 1[3-5] reps first$/);
    const holding = recommendSets(ex("lateral_raise"), ctx({ workouts: weekly("lateral_raise", [[[10, 13, 2], [10, 13, 2], [10, 13, 2]]], t), target: t, sets: 3, role: "accessory" }));
    expect(holding.massKg).toBe(10);
    expect(holding.sets.some((s) => s.reps > t.repMax)).toBe(true);
    expect(holding.brief).toMatch(/2 kg jump next(,| →) .*1[4-5] reps first/);
    const widened = recommendSets(ex("lateral_raise"), ctx({ workouts: weekly("lateral_raise", [[[10, 15, 1], [10, 15, 1], [10, 15, 1]]], t), target: t, sets: 3, role: "accessory" }));
    expect(widened.massKg).toBe(12);
    expect(widened.sets.every((s) => s.reps >= t.repMin)).toBe(true);
  });

  it("keeps a widened range until every set completes it (one short last set does not reset it)", () => {
    const wide = { repMin: 8, repMax: 15 };
    // Last session was prescribed in the widened range; the fourth set fell short.
    const rec = recommendSets(ex("lateral_raise"), ctx({ workouts: weekly("lateral_raise", [[[10, 16, 1], [10, 14, 1], [10, 14, 1], [10, 10, 1]]], wide), target: t, sets: 4, role: "accessory" }));
    expect(rec.massKg).toBe(10);
    expect(rec.repRange.repMax).toBe(15);
    expect(rec.sets.slice(0, 3).every((s) => s.reps >= 14)).toBe(true);
    expect(rec.rationale).toMatch(/toward 15/);
  });

  it("never jumps more than 10% when the increment allows it, and speeds up when too easy", () => {
    const easy = recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[40, 9, 3], [40, 9, 3], [40, 9, 3]]], t), target: t, sets: 3, role: "secondary" }));
    expect(easy.massKg).toBe(42.5);
    expect(easy.massKg / 40).toBeLessThanOrEqual(1.1);
  });

  it("reports in the user's units", () => {
    const r = recommendSets(ex("bench_press"), ctx({ unit: "lb", workouts: weekly("bench_press", [[[lbToKg(185), 12, 2], [lbToKg(185), 12, 2]]], t), target: t, sets: 2, role: "secondary" }));
    expect(r.rationale).toContain("185 lb");
    expect(r.rationale).toContain("190 lb");
  });
});

describe("double progression follows its own targets (review: a once-a-week lift never progressed)", () => {
  const t = { repMin: 7, repMax: 12 };
  /** One session whose working sets carry the per-set targets the engine prescribed. */
  function prescribed(when: number, id: string, rows: Array<[number, number, number, number]>, extra: Partial<Workout> = {}): Workout {
    const w = workout(when, [{ id, sets: rows.map(([kg, reps, rir]) => [kg, reps, rir] as [number, number, number]), target: t }], extra);
    const e = w.exercises[0]!;
    return { ...w, exercises: [{ ...e, sets: e.sets.map((s, i) => ({ ...s, targetReps: rows[i]![3], targetRir: 2 })) }] };
  }

  it("adds load when every per-set target was met and the first set reached the top", () => {
    // The engine asked for 12, 11, 11, 10 (fatigue allowed for); the lifter did exactly that at 2 in reserve.
    const w = prescribed(NOW - 7 * DAY, "bench_press", [[50, 12, 2, 12], [50, 11, 2, 11], [50, 11, 2, 11], [50, 10, 2, 10]]);
    const rec = recommendSets(ex("bench_press"), ctx({ workouts: [w], target: t, sets: 4, role: "main", progression: "double" }));
    expect(rec.massKg).toBe(52.5);
    expect(rec.rationale).toMatch(/every target met/);
    expect(rec.sets.every((s) => s.reps >= t.repMin && s.reps < 12)).toBe(true);
  });

  it("holds when a target was missed, even with the first set at the top", () => {
    const w = prescribed(NOW - 7 * DAY, "bench_press", [[50, 12, 1, 12], [50, 11, 1, 11], [50, 9, 1, 11], [50, 9, 1, 10]]);
    const rec = recommendSets(ex("bench_press"), ctx({ workouts: [w], target: t, sets: 4, role: "main", progression: "double" }));
    expect(rec.massKg).toBe(50);
  });

  it("reads effort at the same load directly: 11 reps at 3 in reserve means 12 at the target", () => {
    // The capped RIR-aware e1RM would claim only ~10 reps are possible at 50 kg.
    const w = workout(NOW - 7 * DAY, [{ id: "bench_press", sets: [[50, 11, 3], [50, 10, 2], [50, 10, 2]], target: t }]);
    const rec = recommendSets(ex("bench_press"), ctx({ workouts: [w], target: t, sets: 3, role: "secondary" }));
    expect(rec.massKg).toBeGreaterThan(50);
  });

  it("after a deload at an unchanged load, the new block keeps the reps it earned", () => {
    const pre = prescribed(NOW - 14 * DAY, "bench_press", [[50, 11, 2, 11], [50, 10, 2, 10], [50, 10, 2, 10], [50, 10, 2, 10]]);
    const deload = prescribed(NOW - 7 * DAY, "bench_press", [[45, 10, 4, 10], [45, 10, 4, 10]], { isDeload: true });
    const rec = recommendSets(ex("bench_press"), ctx({ workouts: [pre, deload], target: t, sets: 4, role: "main", progression: "double" }));
    expect(rec.massKg).toBe(50);
    expect(rec.sets.map((s) => s.reps)).toEqual([11, 10, 10, 10]);
  });

  it("a demo-style lifter who does exactly what is asked adds load within one block", () => {
    // Weekly bench, targets climbing one rep a session, first set one rep over every other week.
    let workouts: Workout[] = [];
    const loads: number[] = [];
    for (let wk = 0; wk < 6; wk++) {
      const when = NOW - (6 - wk) * 7 * DAY;
      const rec = recommendSets(ex("bench_press"), ctx({ workouts, asOf: when, target: t, sets: 4, role: "main", progression: "double" }));
      loads.push(rec.massKg);
      const rows = rec.sets.map((s, i) => [s.massKg, s.reps + (i === 0 && wk % 2 === 1 ? 1 : 0), 2, s.reps] as [number, number, number, number]);
      workouts = [...workouts, prescribed(when + 3600_000, "bench_press", rows)];
    }
    expect(Math.max(...loads)).toBeGreaterThan(loads[0]!);
  });
});

describe("power work stays crisp (review: swings crept to 12, 11 reps)", () => {
  const t = { repMin: 10, repMax: 10 };
  it("never widens the reps; adds a step after two clean sessions", () => {
    const one = weekly("kettlebell_swing", [[[12, 10, 3], [12, 10, 3]]], t);
    const hold = recommendSets(ex("kettlebell_swing"), ctx({ workouts: one, target: t, sets: 2, role: "power", progression: "double" }));
    expect(hold.massKg).toBe(12);
    expect(hold.sets.every((s) => s.reps === 10)).toBe(true);
    expect(hold.repRange).toEqual({ repMin: 10, repMax: 10 });
    const two = weekly("kettlebell_swing", [[[12, 10, 3], [12, 10, 3]], [[12, 10, 3], [12, 10, 3]]], t);
    const up = recommendSets(ex("kettlebell_swing"), ctx({ workouts: two, target: t, sets: 2, role: "power", progression: "double" }));
    expect(up.massKg).toBeGreaterThan(12);
    expect(up.sets.every((s) => s.reps === 10)).toBe(true);
  });

  it("holds when the reps slowed (little in reserve)", () => {
    const two = weekly("kettlebell_swing", [[[16, 10, 3], [16, 10, 3]], [[16, 10, 1], [16, 9, 0]]], t);
    const rec = recommendSets(ex("kettlebell_swing"), ctx({ workouts: two, target: t, sets: 2, role: "power", progression: "double" }));
    expect(rec.massKg).toBe(16);
    expect(rec.sets.every((s) => s.reps === 10)).toBe(true);
    expect(rec.brief).toMatch(/slowed/);
  });

  it("steps back when the reps fell well short", () => {
    const two = weekly("kettlebell_swing", [[[16, 10, 3], [16, 10, 3]], [[20, 6, 0], [20, 5, 0]]], t);
    const rec = recommendSets(ex("kettlebell_swing"), ctx({ workouts: two, target: t, sets: 2, role: "power", progression: "double" }));
    expect(rec.massKg).toBe(16);
    expect(rec.brief).toMatch(/^Short of 10 fast reps → back to 16 kg$/);
  });
});

describe("linear progression", () => {
  const t = { repMin: 5, repMax: 5 };
  it("adds an increment after a full session, repeats after a miss, resets after three", () => {
    expect(linearTarget({ repMin: 8, repMax: 12 })).toBe(10);
    const ok = recommendSets(ex("back_squat"), ctx({ profile: profile({ experience: "beginner" }), workouts: weekly("back_squat", [[[60, 5, 2], [60, 5, 2], [60, 5, 2]]], t), target: t, sets: 3, role: "main" }));
    expect(ok.mode).toBe("linear");
    expect(ok.massKg).toBe(62.5);
    const miss = recommendSets(ex("back_squat"), ctx({ profile: profile({ experience: "beginner" }), workouts: weekly("back_squat", [[[60, 5, 1], [60, 4, 0], [60, 3, 0]]], t), target: t, sets: 3, role: "main" }));
    expect(miss.massKg).toBe(60);
    const three = weekly("back_squat", [0, 1, 2].map(() => [[60, 5, 0], [60, 4, 0], [60, 4, 0]] as Array<[number, number, number]>), t);
    const reset = recommendSets(ex("back_squat"), ctx({ profile: profile({ experience: "beginner" }), workouts: three, target: t, sets: 3, role: "main" }));
    expect(reset.massKg).toBe(52.5);
    expect(reset.stall?.action).toBe("reset");
  });
});

describe("top set + back-offs", () => {
  it("builds a top set from the RIR-aware e1RM and back-offs at 90%", () => {
    const t = { repMin: 4, repMax: 6 };
    const r = recommendSets(ex("back_squat"), ctx({ profile: profile({ experience: "advanced" }), emphasis: "strength", workouts: weekly("back_squat", [[[140, 5, 2], [125, 6, 3], [125, 6, 3]]], t), target: t, sets: 3, role: "main" }));
    expect(r.mode).toBe("top_set");
    expect(r.sets[0]).toMatchObject({ kind: "top", reps: 4, rir: 2 });
    expect(r.sets[0]!.massKg).toBeGreaterThan(140);
    expect(r.sets[0]!.massKg).toBeLessThanOrEqual(154);
    expect(r.sets[1]!.kind).toBe("backoff");
    expect(r.sets[1]!.massKg).toBeLessThanOrEqual(r.sets[0]!.massKg * 0.9 + 1e-6);
  });
});

describe("reps → load and ladders", () => {
  it("adds reps, then climbs the ladder", () => {
    const t = { repMin: 8, repMax: 15 };
    const more = recommendSets(ex("push_up"), ctx({ workouts: weekly("push_up", [[[0, 10, 2], [0, 10, 2]]], t), target: t, sets: 2, role: "secondary", equipment: ["bodyweight"] }));
    expect(more.mode).toBe("reps_to_load");
    expect(more.sets.map((s) => s.reps)).toEqual([11, 11]);
    const up = recommendSets(ex("push_up"), ctx({ workouts: weekly("push_up", [[[0, 15, 1], [0, 15, 1]]], t), target: t, sets: 2, role: "secondary", equipment: ["bodyweight"] }));
    expect(up.exerciseId).toBe("decline_push_up");
    expect(up.ladder).toMatchObject({ from: "push_up", to: "decline_push_up", direction: "up" });
    expect(up.rationale).toMatch(/moving up to Decline Push-?up/i);
    // The next session continues on the new rung.
    const later = [...weekly("push_up", [[[0, 15, 1], [0, 15, 1]]], t), workout(at(2026, 1, 20), [{ id: "decline_push_up", sets: [[0, 9, 2], [0, 9, 2]] }])];
    expect(recommendSets(ex("push_up"), ctx({ workouts: later, target: t, sets: 2, role: "secondary", equipment: ["bodyweight"] })).exerciseId).toBe("decline_push_up");
  });

  it("at the top with no harder rung and no load to add, slows the tempo inside the same range (never 4 × 16–19-style extended reps)", () => {
    const t = { repMin: 12, repMax: 20 };
    const r = recommendSets(ex("single_leg_calf_raise"), ctx({ workouts: weekly("single_leg_calf_raise", [[[0, 20, 2], [0, 20, 2], [0, 20, 2]]], t), target: t, sets: 3, role: "accessory", equipment: ["bodyweight"] }));
    expect(r.repRange).toEqual(t);
    expect(r.sets.map((s) => s.reps)).toEqual([20, 20, 20]);
    expect(r.rationale).toMatch(/3-second lowering/);
    // With a dumbbell in the gym, the next step is load instead.
    const loaded = recommendSets(ex("single_leg_calf_raise"), ctx({ workouts: weekly("single_leg_calf_raise", [[[0, 20, 2], [0, 20, 2], [0, 20, 2]]], t), target: t, sets: 3, role: "accessory", equipment: ["bodyweight", "dumbbell"] }));
    expect(loaded.massKg).toBeGreaterThan(0);
    expect(loaded.sets[0]!.reps).toBe(12);
  });

  it("keeps advanced rungs for advanced lifters (no Nordic curls for an intermediate at the top of slider curls)", () => {
    const t = { repMin: 8, repMax: 12 };
    const hist = weekly("slider_leg_curl", [[[0, 12, 2], [0, 12, 2], [0, 12, 2]]], t);
    const mid = recommendSets(ex("slider_leg_curl"), ctx({ workouts: hist, target: t, sets: 3, role: "accessory", equipment: ["bodyweight"], profile: { ...ctx({}).profile, experience: "intermediate" } }));
    expect(mid.exerciseId).toBe("slider_leg_curl");
    const adv = recommendSets(ex("slider_leg_curl"), ctx({ workouts: hist, target: t, sets: 3, role: "accessory", equipment: ["bodyweight"], profile: { ...ctx({}).profile, experience: "advanced" } }));
    expect(adv.exerciseId).toBe("nordic_curl");
  });

  it("moves onto weighted pull-ups with the smallest plate, and a lower rung trained in another slot never resets the climb", () => {
    const t = { repMin: 6, repMax: 8 };
    const top = weekly("pullup", [[[0, 8, 2], [0, 8, 2]]], t);
    const up = recommendSets(ex("pullup"), ctx({ workouts: top, target: t, sets: 2, role: "main", equipment: ["pull_up_bar"] }));
    expect(up.exerciseId).toBe("weighted_pullup");
    expect(up.massKg).toBe(2.5);
    // Weighted pull-ups at 2.5 kg, then eccentric pull-ups in a stalled chin-up slot later the same week.
    const later = [...top, workout(at(2026, 1, 20), [{ id: "weighted_pullup", sets: [[2.5, 7, 2], [2.5, 6, 2]] }]), workout(at(2026, 1, 22), [{ id: "negative_pullup", sets: [[0, 6, 2], [0, 6, 2]] }])];
    const next = recommendSets(ex("pullup"), ctx({ workouts: later, target: t, sets: 2, role: "main", equipment: ["pull_up_bar"] }));
    expect(next.exerciseId).toBe("weighted_pullup");
    expect(next.massKg).toBe(2.5);
  });

  it("pull-ups climb from assistance and add load at the top", () => {
    const t = { repMin: 5, repMax: 8 };
    const neg = recommendSets(ex("pullup"), ctx({ workouts: weekly("negative_pullup", [[[0, 6, 1], [0, 6, 1]]], { repMin: 3, repMax: 6 }), target: t, sets: 2, role: "main", equipment: ["pull_up_bar", "bands"] }));
    expect(neg.exerciseId).toBe("pullup");
    const weighted = recommendSets(ex("weighted_pullup"), ctx({ workouts: weekly("weighted_pullup", [[[10, 8, 3], [10, 8, 3]]], t), target: t, sets: 2, role: "main" }));
    expect(weighted.massKg).toBe(12.5);
  });

  it("every ladder rung is in the catalogue and ordered easier → harder", () => {
    for (const id of ["push_up", "pullup", "chin_up", "dip", "bodyweight_squat", "doorway_row", "plank", "glute_bridge", "nordic_curl"]) {
      const l = ex(id).ladder!;
      expect(l, id).toBeDefined();
      expect(l).toContain(id);
      for (const r of l) expect(getExercise(r), r).toBeDefined();
      const ranks = l.map((r) => ["beginner", "intermediate", "advanced"].indexOf(getExercise(r)!.difficulty));
      expect(ranks[ranks.length - 1]!).toBeGreaterThanOrEqual(ranks[0]!);
    }
  });
});

describe("time / distance", () => {
  it("adds seconds to the cap and load to carries", () => {
    const plank = recommendSets(ex("plank"), ctx({ workouts: weekly("plank", [[{ durationS: 40 } as never]], { repMin: 30, repMax: 60 }), target: { repMin: 30, repMax: 60 }, sets: 2, role: "core" }));
    expect(plank.mode).toBe("time_distance");
    expect(plank.sets[0]!.reps).toBe(45);
    const carry = recommendSets(ex("farmer_carry"), ctx({ workouts: [workout(at(2026, 3, 1), [{ id: "farmer_carry", sets: [{ kg: 24, distanceM: 40 }, { kg: 24, distanceM: 40 }], rir: 2 }])], target: { repMin: 40, repMax: 40 }, sets: 2, role: "carry" }));
    expect(carry.massKg).toBeGreaterThan(24);
    expect(carry.massKg).toBeLessThanOrEqual(26.4);
  });

  it("steps a carry back when it fell well short of the distance", () => {
    const short = [workout(at(2026, 2, 25), [{ id: "farmer_carry", sets: [{ kg: 32, distanceM: 24 }, { kg: 32, distanceM: 24 }] }])];
    const rec = recommendSets(ex("farmer_carry"), ctx({ workouts: short, target: { repMin: 40, repMax: 40 }, sets: 2, role: "carry" }));
    expect(rec.massKg).toBeLessThan(32);
    expect(rec.sets[0]!.reps).toBe(40);
    expect(rec.brief).toMatch(/^Short of 40 m → /);
    // Back at the lighter load for the full distance: hold it once more before trying again.
    const back = [...short, workout(at(2026, 2, 27), [{ id: "farmer_carry", sets: [{ kg: rec.massKg, distanceM: 40 }, { kg: rec.massKg, distanceM: 40 }] }])];
    const hold = recommendSets(ex("farmer_carry"), ctx({ workouts: back, target: { repMin: 40, repMax: 40 }, sets: 2, role: "carry" }));
    expect(hold.massKg).toBe(rec.massKg);
    expect(hold.brief).toMatch(/hold .* once more/);
  });
});

describe("layoffs and stalls", () => {
  const t = { repMin: 6, repMax: 8 };
  it("starts lighter by tier after a break, framed as a welcome back", () => {
    const ws = weekly("bench_press", [[[100, 8, 2], [100, 8, 2]]], t, at(2026, 1, 5));
    const asOf = at(2026, 1, 5) + 25 * DAY;
    const r = recommendSets(ex("bench_press"), ctx({ workouts: ws, asOf, target: t, sets: 3, role: "main", layoff: layoffState(ws, asOf) }));
    expect(r.massKg).toBeLessThanOrEqual(80);
    expect(r.sets).toHaveLength(2); // one fewer set the first week back
    expect(r.rationale).toMatch(/^Welcome back/);
    expect(r.sets[0]!.rir).toBe(3);
  });

  it("detects a stall (three flat sessions at 0–1 in reserve) and responds", () => {
    const rows = [[[80, 8, 2]], [[82.5, 8, 1]], [[82.5, 8, 0]], [[82.5, 8, 0]], [[82.5, 8, 1]]] as Array<Array<[number, number, number]>>;
    const ws = weekly("db_bench_press", rows.map((r) => [r[0]!, r[0]!, r[0]!]), t);
    const h = exerciseHistory(ws, "db_bench_press");
    expect(detectStall(ex("db_bench_press"), h, new Map(ws.map((w) => [w.id, w])), 6).stalled).toBe(true);
    const r = recommendSets(ex("db_bench_press"), ctx({ workouts: ws, target: t, sets: 3, role: "secondary" }));
    expect(r.stall?.action).toBe("drop_and_shift");
    expect(r.massKg).toBeLessThan(82.5);
    expect(r.repRange).toEqual({ repMin: 8, repMax: 10 });
  });

  it("an easy session at the lighter load after a stall response is not 'still stuck'", () => {
    // Two grinding sessions at 82.5, then the stall response (75 kg, 2 reps more) done with 3 in reserve.
    const rows = [[[80, 8, 2]], [[82.5, 8, 1]], [[82.5, 8, 0]], [[82.5, 8, 0]], [[75, 10, 3]]] as Array<Array<[number, number, number]>>;
    const ws = rows.map((r, i) => workout(NOW - (rows.length - i) * 7 * DAY, [{ id: "db_bench_press", sets: [r[0]!, r[0]!, r[0]!], target: i === 4 ? { repMin: 8, repMax: 10 } : t }]));
    const h = exerciseHistory(ws, "db_bench_press");
    expect(detectStall(ex("db_bench_press"), h, new Map(ws.map((w) => [w.id, w])), 6).stalled).toBe(false);
    const r = recommendSets(ex("db_bench_press"), ctx({ workouts: ws, target: t, sets: 3, role: "secondary" }));
    expect(r.stall).toBeNull();
    expect(r.brief).not.toMatch(/stuck|Stalled/);
  });
});

describe("a lift on two plan days with different rep ranges", () => {
  it("progresses each day from its own last session", () => {
    const heavy = { repMin: 7, repMax: 12 };
    const light = { repMin: 10, repMax: 15 };
    const ws = [
      workout(NOW - 9 * DAY, [{ id: "trap_bar_deadlift", sets: [[100, 9, 2], [100, 9, 2], [100, 9, 2]], target: heavy }], { programDayId: "A" }),
      workout(NOW - 7 * DAY, [{ id: "trap_bar_deadlift", sets: [[80, 13, 2], [80, 13, 2], [80, 13, 2]], target: light }], { programDayId: "B" }),
    ];
    const a = recommendSets(ex("trap_bar_deadlift"), ctx({ workouts: ws, target: heavy, sets: 3, role: "main", progression: "double", programDayId: "A", dayRanges: new Map([["A", heavy], ["B", light]]) }));
    expect(a.massKg).toBe(100);
    expect(a.sets[0]!.reps).toBeGreaterThanOrEqual(10);
    expect(a.brief).toMatch(/Hold 100 kg/);
    // Without the plan day the latest session (another range) is "last time", as before.
    const any = recommendSets(ex("trap_bar_deadlift"), ctx({ workouts: ws, target: heavy, sets: 3, role: "main", progression: "double" }));
    expect(any.brief).not.toMatch(/Hold 100 kg/);
  });
});

describe("a deload never adds load", () => {
  it("holds the load a double-progression lift earned at the top of its range", () => {
    const t = { repMin: 8, repMax: 12 };
    const ws = weekly("bench_press", [[[80, 12, 2], [80, 12, 2], [80, 12, 2]]], t);
    const r = recommendSets(ex("bench_press"), ctx({ workouts: ws, target: t, sets: 3, role: "secondary", deload: true }));
    expect(r.massKg).toBeLessThanOrEqual(80);
  });

  it("does not put the first plate on a bodyweight lift in a deload week", () => {
    const t = { repMin: 5, repMax: 8 };
    const ws = weekly("weighted_pullup", [[[0, 8, 2], [0, 8, 2]]], t);
    const normal = recommendSets(ex("weighted_pullup"), ctx({ workouts: ws, target: t, sets: 2, role: "main", equipment: ["pull_up_bar", "dumbbell"] }));
    expect(normal.massKg).toBeGreaterThan(0);
    const deload = recommendSets(ex("weighted_pullup"), ctx({ workouts: ws, target: t, sets: 2, role: "main", equipment: ["pull_up_bar", "dumbbell"], deload: true }));
    expect(deload.sets.every((s) => s.massKg === 0)).toBe(true);
  });
});

describe("starting loads", () => {
  it("first sets land at ~2 RIR from a known 1RM and stay conservative without one", () => {
    const fromBench = recommendSets(ex("bench_press"), ctx({ benchmarks: [{ id: "b", createdAt: 0, updatedAt: 0, benchmarkId: "bench_press", value: 100, testedAt: at(2026, 1, 1), bodyMassKg: 84 }], target: { repMin: 8, repMax: 12 }, sets: 3, role: "main" }));
    // Epley load for 8 + 2 reps = 75 kg.
    expect(fromBench.massKg).toBe(75);
    expect(fromBench.firstExposure).toBe(true);
    expect(fromBench.sets[0]!.rir).toBe(3);
  });
});

describe("brief reasons", () => {
  const t = { repMin: 8, repMax: 12 };
  it("every prescription carries a one-line reason next to the full one", () => {
    const cases = [
      recommendSets(ex("bench_press"), ctx({ target: t, sets: 3, role: "secondary" })),
      recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 9, 2], [80, 9, 2], [80, 9, 2]]], t), target: t, sets: 3, role: "secondary" })),
      recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 12, 2], [80, 12, 2], [80, 12, 2]]], t), target: t, sets: 3, role: "secondary" })),
      recommendSets(ex("lateral_raise"), ctx({ workouts: weekly("lateral_raise", [[[10, 12, 1], [10, 12, 1], [10, 12, 1]]], t), target: t, sets: 3, role: "accessory" })),
      recommendSets(ex("back_squat"), ctx({ workouts: weekly("back_squat", [[[100, 5, 2], [90, 7, 2], [90, 7, 2]]], { repMin: 5, repMax: 5 }), target: { repMin: 5, repMax: 5 }, sets: 3, role: "main", progression: "top_set" })),
      recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 9, 2], [80, 9, 2], [80, 9, 2]]], t), target: t, sets: 3, role: "secondary", deload: true })),
    ];
    for (const r of cases) {
      expect(r.brief.length).toBeGreaterThan(0);
      expect(r.brief.length).toBeLessThanOrEqual(BRIEF_MAX);
      expect(r.rationale.length).toBeGreaterThan(r.brief.length);
    }
  });

  it("says the decision, not the history", () => {
    const hold = recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 9, 2], [80, 9, 2], [80, 9, 2]]], t), target: t, sets: 3, role: "secondary" }));
    expect(hold.brief).toBe("Hold 80 kg, add reps to 12");
    const top = recommendSets(ex("bench_press"), ctx({ workouts: weekly("bench_press", [[[80, 12, 2], [80, 12, 2], [80, 12, 2]]], t), target: t, sets: 3, role: "secondary" }));
    expect(top.brief).toBe("Top of the range → 82.5 kg");
    const easy = recommendSets(ex("bench_press"), ctx({ target: t, sets: 3, role: "secondary", lowReadiness: true }));
    expect(easy.brief).toMatch(/eased today$/);
  });

  it("withNote keeps the reason when the note fits, else the note alone", () => {
    expect(withNote("Hold 80 kg", "eased today")).toBe("Hold 80 kg · eased today");
    expect(withNote(null, "one set fewer")).toBe("One set fewer");
    expect(withNote("x".repeat(55), "eased today")).toBe("Eased today");
  });

  it("briefRationale reads stored short lines and shortens older records", () => {
    expect(briefRationale({ rationale: "long", rationaleShort: "Hold 50 kg" })).toBe("Hold 50 kg");
    expect(briefRationale({ rationale: "Start at 8–12 reps." })).toBe("Start at 8–12 reps");
    expect(
      briefRationale({ rationale: "Last time 110 lb × 12, 10, 10, 9 (2 in reserve) → hold 110 lb and add reps toward 12 (12, 11, 11, 10), 1–2 in reserve." }),
    ).toBe("Hold 110 lb and add reps toward 12");
    expect(briefRationale({ rationale: null })).toBeNull();
    expect(briefRationale({ rationale: "A".repeat(80) })).toBeNull();
  });
});
