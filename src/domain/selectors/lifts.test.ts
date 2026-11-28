import { describe, expect, it } from "vitest";
import { at, DAY, emptyData, setting, workout } from "../testing/fixtures";
import type { Program } from "../types";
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
  it("measures each tracking mode by its own number", () => {
    expect(liftMetric({ tracking: "weight_reps" })).toBe("e1rm");
    expect(liftMetric({ tracking: "bodyweight_reps" })).toBe("reps");
    expect(liftMetric({ tracking: "duration" })).toBe("duration");
    expect(liftMetric({ tracking: "carry" })).toBe("distance");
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

  it("reports the change between the first and last four weeks of the window", () => {
    const t = liftTrend(weekly(12), "bench_press", { windowWeeks: 12 });
    const e = (kg: number) => kg * (1 + 5 / 30);
    expect(t.current).toBeCloseTo(e(80 + 11 * 2.5));
    expect(t.change!.value).toBeCloseTo(e(80 + 11 * 2.5) - e(80 + 3 * 2.5));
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

  it("needs two weeks of history before it reports a change, and halves the spans for a short one", () => {
    expect(liftTrend(weekly(2), "bench_press").change).toBeNull();
    const t = liftTrend(weekly(3), "bench_press");
    // Week 0 against week 2: the spans never overlap.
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

  it("leaves out lifts not trained in the window and rarely trained extras", () => {
    const ws = [workout(t0, [{ id: "bench_press", sets: [[80, 5]] }])];
    const data = emptyData({ workouts: ws });
    expect(keyLifts(data, t0 + WEEK)).toEqual([]);
    expect(liftsByImportance(data, t0 + WEEK)).toHaveLength(1);
    expect(keyLifts(emptyData({ workouts: weekly(3) }), t0 + 3 * WEEK).map((l) => l.exerciseId)).toEqual(["bench_press"]);
    expect(keyLifts(emptyData({ workouts: weekly(3) }), t0 + 30 * WEEK)).toEqual([]);
  });
});
