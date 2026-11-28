import { describe, expect, it } from "vitest";
import { at, DAY, emptyData, setting, workout } from "../testing/fixtures";
import type { Program } from "../types";
import { getExercise } from "../catalog/exercises";
import { keyLifts, liftMetric, liftsByImportance, liftTrend, planMainLifts, repBests } from "./lifts";

const WEEK = 7 * DAY;
const t0 = at(2026, 1, 5, 10); // a Monday

/** One bench session per week for `n` weeks, load rising 2.5 kg a week, 5 reps. */
function weekly(n: number, opts: { deloadWeek?: number; start?: number } = {}) {
  return Array.from({ length: n }, (_, i) =>
    workout(
      (opts.start ?? t0) + i * WEEK,
      [{ id: "bench_press", sets: [[opts.deloadWeek === i ? 60 : 80 + i * 2.5, 5, 2], [opts.deloadWeek === i ? 60 : 80 + i * 2.5, 5, 2]] }],
      { isDeload: opts.deloadWeek === i },
    ),
  );
}

describe("liftMetric", () => {
  it("measures each lift by its one measure", () => {
    expect(liftMetric(getExercise("bench_press"))).toBe("e1rm");
    expect(liftMetric(getExercise("hammer_curl"))).toBe("best_set");
    expect(liftMetric(getExercise("kettlebell_swing"))).toBe("load");
    expect(liftMetric(getExercise("pullup"))).toBe("reps");
    expect(liftMetric(getExercise("plank"))).toBe("duration");
    expect(liftMetric(getExercise("farmer_carry"))).toBe("distance");
  });
});

/** One bench session a week at these e1RM-ish loads (5 reps each); null = a deload at 60 kg. */
function series(loads: Array<number | null>, gapWeeks: Record<number, number> = {}) {
  let t = t0;
  return loads.map((kg, i) => {
    t += (i === 0 ? 0 : 1 + (gapWeeks[i] ?? 0)) * WEEK;
    return workout(t, [{ id: "bench_press", sets: [[kg ?? 60, 5, 2]] }], { isDeload: kg == null });
  });
}
const e5 = (kg: number) => kg * (1 + 5 / 30);

describe("liftTrend: level and change", () => {
  it("reads a steady climb over eight weeks as a rise, not ±0", () => {
    // The demo's shape: up, a plateau at the peak, a deload, back a step under the peak.
    const t = liftTrend(series([100, 105, 107.5, 110, 110, 110, null, 107.5]), "bench_press");
    expect(t.current).toBeCloseTo(e5(110));
    expect(t.change!.value).toBeCloseTo(e5(110) - e5(100));
    expect(t.change!.since).toBe(t.sessions[0]!.at);
    expect(t.change!.weeks).toBe(7);
    expect(t.change!.from.massKg).toBe(100);
    expect(t.change!.to.massKg).toBe(110);
  });

  it("is the same number as the chart's last point", () => {
    const t = liftTrend(series([100, 105, 110, 102]), "bench_press");
    const lastLive = t.sessions.filter((s) => !s.deload).at(-1)!;
    expect(t.current).toBe(lastLive.level);
  });

  it("is not pulled down by one bad session", () => {
    const t = liftTrend(series([100, 105, 110, 90]), "bench_press");
    expect(t.current).toBeCloseTo(e5(110));
    expect(t.change!.value).toBeGreaterThan(0);
  });

  it("does go down when the last three sessions are all lower", () => {
    const t = liftTrend(series([110, 110, 110, 100, 100, 100]), "bench_press");
    expect(t.current).toBeCloseTo(e5(100));
    expect(t.change!.value).toBeLessThan(0);
  });

  it("ignores a deload at either end", () => {
    const start = liftTrend(series([null, 100, 105, 110]), "bench_press");
    expect(start.change!.from.massKg).toBe(100);
    expect(start.change!.value).toBeCloseTo(e5(110) - e5(100));
    const end = liftTrend(series([100, 105, 110, null]), "bench_press");
    expect(end.sessions.at(-1)!.deload).toBe(true);
    expect(end.sessions.at(-1)!.level).toBeNull();
    expect(end.current).toBeCloseTo(e5(110));
  });

  it("after a layoff, the level is only what was done since", () => {
    // 10 weeks off between sessions 3 and 4: the old peak is outside the level's six weeks.
    const t = liftTrend(series([100, 105, 110, 95, 97.5], { 3: 10 }), "bench_press", { windowWeeks: 52 });
    expect(t.current).toBeCloseTo(e5(97.5));
    expect(t.change!.value).toBeLessThan(0);
  });

  it("over a long history compares with the level at the window's start", () => {
    const loads = Array.from({ length: 104 }, (_, i) => 80 + i * 0.5);
    const t = liftTrend(series(loads), "bench_press", { windowWeeks: 12 });
    expect(t.change!.weeks).toBe(12);
    expect(t.change!.value).toBeCloseTo(e5(80 + 103 * 0.5) - e5(80 + 91 * 0.5));
  });

  it("needs two weeks of history before it reports a change", () => {
    expect(liftTrend(series([100, 105]), "bench_press").change).toBeNull();
    expect(liftTrend(series([100, 102.5, 105]), "bench_press").change!.weeks).toBe(2);
  });

  it("measures power work by the heaviest load done for the prescribed reps", () => {
    const ws = [
      workout(t0, [{ id: "kettlebell_swing", sets: [[16, 10], [16, 10]], target: { repMin: 10, repMax: 10 } }]),
      workout(t0 + WEEK, [{ id: "kettlebell_swing", sets: [[20, 10], [24, 6]], target: { repMin: 10, repMax: 10 } }]),
      workout(t0 + 2 * WEEK, [{ id: "kettlebell_swing", sets: [[20, 10], [20, 10]], target: { repMin: 10, repMax: 10 } }]),
    ];
    const t = liftTrend(ws, "kettlebell_swing");
    expect(t.metric).toBe("load");
    // 24 kg × 6 was short of 10: it does not count.
    expect(t.sessions.map((s) => s.value)).toEqual([16, 20, 20]);
    expect(t.current).toBe(20);
    expect(t.change!.value).toBe(4);
  });

  it("measures isolation work by its best set", () => {
    const ws = [
      workout(t0, [{ id: "hammer_curl", sets: [[9, 10], [9, 10]] }]),
      workout(t0 + WEEK, [{ id: "hammer_curl", sets: [[9, 12], [9, 11]] }]),
      workout(t0 + 2 * WEEK, [{ id: "hammer_curl", sets: [[9, 13], [9, 12]] }]),
    ];
    const t = liftTrend(ws, "hammer_curl");
    expect(t.metric).toBe("best_set");
    expect(t.currentSet).toMatchObject({ massKg: 9, reps: 13 });
    expect(t.change!.from).toMatchObject({ massKg: 9, reps: 10 });
  });
});

describe("liftTrend", () => {
  it("uses the performed e1RM, never crediting reps in reserve", () => {
    const t = liftTrend([workout(t0, [{ id: "bench_press", sets: [[100, 5, 3]], rir: 3 }])], "bench_press");
    expect(t.metric).toBe("e1rm");
    expect(t.sessions).toHaveLength(1);
    expect(t.sessions[0]!.value).toBeCloseTo(100 * (1 + 5 / 30));
    expect(t.best?.best).toMatchObject({ massKg: 100, reps: 5 });
    // One session: no change yet.
    expect(t.change).toBeNull();
  });

  it("reports the change from the window's first level", () => {
    const t = liftTrend(weekly(12), "bench_press", { windowWeeks: 12 });
    const e = (kg: number) => kg * (1 + 5 / 30);
    expect(t.current).toBeCloseTo(e(80 + 11 * 2.5));
    expect(t.change!.value).toBeCloseTo(e(80 + 11 * 2.5) - e(80));
    expect(t.change!.weeks).toBe(11);
    expect(t.change!.ratio).toBeGreaterThan(0);
  });

  it("keeps deload sessions but never lets them set the current value or the baseline", () => {
    const t = liftTrend(weekly(8, { deloadWeek: 7 }), "bench_press");
    expect(t.sessions.at(-1)!.deload).toBe(true);
    // The deload (60 kg) is the latest session, yet the current value is the best real session.
    expect(t.current).toBeCloseTo((80 + 6 * 2.5) * (1 + 5 / 30));
    expect(t.change!.value).toBeGreaterThan(0);
  });

  it("needs two weeks of history before it reports a change", () => {
    expect(liftTrend(weekly(2), "bench_press").change).toBeNull();
    const t = liftTrend(weekly(3), "bench_press");
    // Week 0 against week 2.
    expect(t.change!.value).toBeCloseTo(5 * (1 + 5 / 30));
    expect(t.change!.weeks).toBe(2);
  });

  it("ignores deleted and active workouts and sets after asOf", () => {
    const ws = weekly(3);
    ws[2] = { ...ws[2]!, deletedAt: 1 };
    ws.push(workout(t0 + 3 * WEEK, [{ id: "bench_press", sets: [[200, 5]] }], { status: "active" }));
    const t = liftTrend(ws, "bench_press", { asOf: t0 + 10 * WEEK });
    expect(t.sessions).toHaveLength(2);
    expect(liftTrend(ws, "bench_press", { asOf: t0 + DAY }).sessions).toHaveLength(1);
  });

  it("measures bodyweight lifts by reps and holds by time", () => {
    const ws = [
      workout(t0, [{ id: "pullup", sets: [{ reps: 6 }, { reps: 8 }] }, { id: "plank", sets: [{ durationS: 60 }] }]),
      workout(t0 + WEEK, [{ id: "pullup", sets: [{ reps: 9 }] }, { id: "plank", sets: [{ durationS: 75 }] }]),
    ];
    expect(liftTrend(ws, "pullup").sessions.map((s) => s.value)).toEqual([8, 9]);
    expect(liftTrend(ws, "plank").best?.value).toBe(75);
  });
});

describe("repBests", () => {
  it("lists the heaviest load for each rep count, dropping counts a longer set already beats", () => {
    const ws = [
      workout(t0, [{ id: "bench_press", sets: [[100, 3], [90, 5], [80, 8]] }]),
      workout(t0 + WEEK, [{ id: "bench_press", sets: [[92.5, 5], [92.5, 6]] }]),
    ];
    const bests = repBests(liftTrend(ws, "bench_press").sessions);
    // 5 reps at 92.5 is beaten by 6 reps at 92.5: only the 6 stays.
    expect(bests.map((b) => [b.reps, b.massKg])).toEqual([
      [3, 100],
      [6, 92.5],
      [8, 80],
    ]);
  });

  it("dates a best by when it was first lifted", () => {
    const ws = [workout(t0, [{ id: "bench_press", sets: [[100, 5]] }]), workout(t0 + WEEK, [{ id: "bench_press", sets: [[100, 5]] }])];
    const [b] = repBests(liftTrend(ws, "bench_press").sessions);
    expect(b!.workoutId).toBe(ws[0]!.id);
  });
});

describe("key lifts", () => {
  const program: Program = {
    id: "p",
    createdAt: 0,
    updatedAt: 0,
    name: "Plan",
    summary: "",
    source: "adaptive",
    goal: "longevity",
    difficulty: "intermediate",
    daysPerWeek: 1,
    progression: "double",
    blockWeeks: 6,
    days: [
      {
        id: "d",
        label: "A",
        focus: [],
        exercises: [
          { exerciseId: "back_squat", sets: 3, repMin: 5, repMax: 8, restS: 180, role: "main" },
          { exerciseId: "db_curl", sets: 3, repMin: 10, repMax: 12, restS: 60, role: "accessory" },
        ],
      },
    ],
  };
  const state = { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 0 };

  it("finds the plan's main lifts", () => {
    expect([...planMainLifts({ programs: [program], programState: state, customExercises: [] })]).toEqual(["back_squat"]);
  });

  it("puts plan main lifts first, then favourites, then the most trained", () => {
    const ws = [0, 1, 2, 3].map((i) =>
      workout(t0 + i * WEEK, [
        { id: "db_curl", sets: [[12, 10]] },
        { id: "bench_press", sets: [[80, 5]] },
        ...(i === 0 ? [{ id: "back_squat", sets: [[100, 5]] as Array<[number, number]> }] : []),
        ...(i === 3 ? [{ id: "rdl", sets: [[90, 8]] as Array<[number, number]> }] : []),
      ]),
    );
    const data = emptyData({ workouts: ws, programs: [program], programState: state, exerciseSettings: [setting("rdl", { favorite: true })] });
    const asOf = t0 + 4 * WEEK;
    expect(liftsByImportance(data, asOf).map((l) => [l.exerciseId, l.reason])).toEqual([
      ["back_squat", "plan"],
      ["rdl", "favorite"],
      ["bench_press", "frequent"],
      ["db_curl", "frequent"],
    ]);
    expect(keyLifts(data, asOf, { limit: 3 }).map((l) => l.exerciseId)).toEqual(["back_squat", "rdl", "bench_press"]);
  });

  it("shows a squat, a hinge and a press first, heavy lifts over dumbbells, a small slip last", () => {
    const many: Program = {
      ...program,
      days: [
        {
          id: "d",
          label: "A",
          focus: [],
          exercises: ["goblet_squat", "barbell_row", "bench_press", "trap_bar_deadlift", "back_squat", "ohp"].map((exerciseId) => ({ exerciseId, sets: 3, repMin: 6, repMax: 10, restS: 120, role: "main" as const })),
        },
      ],
    };
    // Every lift climbs except bench, which slips about 1% over its last three sessions.
    const ws = [0, 1, 2, 3, 4, 5].map((i) =>
      workout(t0 + i * WEEK, [
        { id: "goblet_squat", sets: [[20 + i, 10]] },
        { id: "barbell_row", sets: [[70 + i, 8]] },
        { id: "bench_press", sets: [[i < 3 ? 80 : 79, 8]] },
        { id: "trap_bar_deadlift", sets: [[120 + i, 8]] },
        { id: "back_squat", sets: [[100 + i, 8]] },
        { id: "ohp", sets: [[45 + i, 8]] },
      ]),
    );
    const data = emptyData({ workouts: ws, programs: [many], programState: state });
    const lifts = keyLifts(data, t0 + 6 * WEEK);
    expect(lifts.map((l) => l.exerciseId)).toEqual(["back_squat", "trap_bar_deadlift", "bench_press"]);
    expect(lifts.at(-1)!.trend.change!.ratio).toBeLessThan(0);
  });

  it("leaves out lifts not trained in the window and rarely trained extras", () => {
    const ws = [workout(t0, [{ id: "bench_press", sets: [[80, 5]] }])];
    const data = emptyData({ workouts: ws });
    expect(keyLifts(data, t0 + WEEK)).toEqual([]);
    expect(liftsByImportance(data, t0 + WEEK)).toHaveLength(1);
    expect(keyLifts(emptyData({ workouts: weekly(3) }), t0 + 3 * WEEK).map((l) => l.exerciseId)).toEqual(["bench_press"]);
    expect(keyLifts(emptyData({ workouts: weekly(3) }), t0 + 30 * WEEK)).toEqual([]);
  });
});
