import { describe, expect, it } from "vitest";
import { at, emptyData, preferences, profile, workout } from "../testing/fixtures";
import type { Program } from "../types";
import { exerciseLogged, liftedOver, loggedContributors, loggedVolume, plannedVsLogged, sessionVolume } from "./volume";

const NOW = at(2026, 3, 5, 20); // Thursday
const program: Program = {
  id: "p",
  createdAt: 0,
  updatedAt: 0,
  name: "P",
  summary: "P",
  source: "custom",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 2,
  progression: "double",
  blockWeeks: 6,
  days: [
    { id: "a", label: "A", focus: ["chest"], exercises: [{ exerciseId: "bench_press", sets: 4, repMin: 8, repMax: 12, restS: 90 }] },
    { id: "b", label: "B", focus: ["back"], exercises: [{ exerciseId: "barbell_row", sets: 4, repMin: 8, repMax: 12, restS: 90 }] },
  ],
};

describe("sessionVolume", () => {
  it("counts hard sets (RIR ≤ 4 or unknown), muscles, patterns and volume load", () => {
    const w = workout(at(2026, 3, 3), [
      { id: "bench_press", sets: [[80, 8, 2], [80, 8, 5], [80, 8]] },
      { id: "db_bench_press", sets: [[30, 10]] },
      { id: "pullup", sets: [[0, 8], [10, 6]] },
    ]);
    const v = sessionVolume(w);
    expect(v.workingSets).toBe(6);
    expect(v.hardSets).toBe(5); // the RIR 5 set is not hard
    expect(v.muscles.chest).toBe(3);
    expect(v.patterns.push).toBe(4);
    // 80 × 8 × 3 + 30 × 10 × 2 (per hand × 2) + 10 × 6 (added load only).
    expect(v.volumeLoadKg).toBe(1920 + 600 + 60);
  });
});

describe("sessionVolume patterns", () => {
  it("counts power-role work under Power, not its lift pattern", () => {
    const w = workout(at(2026, 3, 3), [
      { id: "kettlebell_swing", sets: [[24, 10], [24, 10], [24, 10]] },
      { id: "rdl", sets: [[80, 8]] },
    ]);
    w.exercises[0]!.role = "power";
    const v = sessionVolume(w);
    expect(v.patterns.power).toBe(3);
    expect(v.patterns.hinge).toBe(1);
    // Power work is still not a hard set.
    expect(v.hardSets).toBe(1);
  });
});

describe("loggedVolume", () => {
  it("groups by ISO week with bands and status", () => {
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      workouts: [workout(at(2026, 3, 3), [{ id: "bench_press", sets: [[80, 8], [80, 8]] }]), workout(at(2026, 2, 24), [{ id: "bench_press", sets: [[80, 8]] }])],
    });
    const lv = loggedVolume(data, { asOf: NOW, weeks: 2 });
    expect(lv.weeks).toHaveLength(2);
    expect(lv.weeks[1]!.week).toBe("2026-W10");
    expect(lv.weeks[1]!.hardSets).toBe(2);
    expect(lv.weeks[0]!.hardSets).toBe(1);
    const chest = lv.weeks[1]!.muscles.find((m) => m.muscle === "chest")!;
    expect(chest).toMatchObject({ sets: 2, min: 12, max: 18, status: "below" });
    expect(JSON.parse(JSON.stringify(lv))).toEqual(lv);
  });
});

describe("loggedContributors", () => {
  it("lists what fed a muscle that week, adding up to its weekly hard sets", () => {
    const swing = workout(at(2026, 3, 4), [{ id: "kettlebell_swing", sets: [[24, 10]] }]);
    swing.exercises[0]!.role = "power";
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      workouts: [
        workout(at(2026, 3, 3), [
          { id: "barbell_row", sets: [[60, 8], [60, 8], [60, 8, 6]] },
          { id: "pullup", sets: [[0, 8]] },
          { id: "bench_press", sets: [[80, 8]] },
        ]),
        swing,
        workout(at(2026, 2, 24), [{ id: "barbell_row", sets: [[60, 8]] }]),
      ],
    });
    const lv = loggedVolume(data, { asOf: NOW, weeks: 1 });
    const week = lv.weeks[0]!;
    const list = loggedContributors(data, week.start, "back", NOW);
    expect(list.map((c) => c.exerciseId)).toEqual(["barbell_row", "pullup"]);
    expect(list[0]).toMatchObject({ sets: 2, credit: 1, hardSets: 2 }); // the RIR 6 set is not hard
    const total = list.reduce((a, c) => a + c.hardSets, 0);
    expect(total).toBe(week.muscles.find((m) => m.muscle === "back")!.sets);
    expect(loggedContributors(data, week.start, "chest", NOW).map((c) => c.exerciseId)).toEqual(["bench_press"]);
  });
});

describe("plannedVsLogged", () => {
  it("compares the plan's week with what is logged and what the remaining sessions add", () => {
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      programs: [program],
      programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 1 },
      workouts: [workout(at(2026, 3, 3), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }], { programId: "p" })],
    });
    const r = plannedVsLogged(data, NOW);
    expect(r.planned.chest).toBe(4);
    expect(r.logged.chest).toBe(4);
    expect(r.remainingDayIds).toEqual(["b"]);
    expect(r.remaining.back).toBe(4);
    expect(r.projected.back).toBe(4);
    expect(r.totals).toEqual({ planned: 8, logged: 4, remaining: 4, projected: 8 });
  });

  const base = {
    profile: profile({ goal: "build_muscle" as const }),
    preferences: preferences(),
    programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 0 },
  };
  const three: Program = { ...program, daysPerWeek: 3, days: [...program.days, { ...program.days[0]!, id: "c", label: "C" }] };
  const old: Program = { ...program, id: "old" };

  it("counts sessions from a program switched away from mid-week as done", () => {
    // Monday and Tuesday on the old program, then a switch to the 3-day plan: one session is left.
    const data = emptyData({
      ...base,
      programs: [old, three],
      workouts: [
        workout(at(2026, 3, 2, 9), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }], { programId: "old" }),
        workout(at(2026, 3, 3, 9), [{ id: "barbell_row", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }], { programId: "old" }),
      ],
    });
    data.programState = { ...base.programState, activeProgramId: three.id };
    const r = plannedVsLogged(data, NOW);
    expect(r.remainingDayIds).toEqual(["a"]);
    expect(r.logged.chest + r.logged.back).toBe(8);
    expect(r.projected.chest).toBe(8);
    expect(r.projected.back).toBe(4);
    expect(r.totals).toMatchObject({ logged: 8, remaining: 4, projected: 12 });
  });

  it("never projects more sessions than calendar days left, and not a second one today", () => {
    const sunday = at(2026, 3, 8, 10);
    const data = emptyData({ ...base, programs: [three] });
    expect(plannedVsLogged(data, sunday).remainingDayIds).toHaveLength(1);
    const trained = emptyData({ ...base, programs: [three], workouts: [workout(at(2026, 3, 8, 8), [{ id: "bench_press", sets: [[80, 8]] }], { programId: "p" })] });
    expect(plannedVsLogged(trained, sunday).remainingDayIds).toEqual([]);
    expect(plannedVsLogged(emptyData({ ...base, programs: [three] }), at(2026, 3, 2, 8)).remainingDayIds).toEqual(["a", "b", "c"]);
  });

  it("is inclusive to the end of asOf's minute", () => {
    const started = at(2026, 3, 5, 18) + 30_000; // 18:00:30
    const minute = at(2026, 3, 5, 18); // 18:00:00, as screens pass it
    const data = emptyData({ ...base, programs: [program], workouts: [workout(started, [{ id: "bench_press", sets: [[80, 8], [80, 8]] }], { programId: "p" })] });
    expect(plannedVsLogged(data, minute).logged.chest).toBe(2);
    expect(loggedVolume(data, { asOf: minute }).weeks[0]!.hardSets).toBe(2);
    expect(loggedVolume(data, { asOf: minute - 60_000 }).weeks[0]!.hardSets).toBe(0);
  });
});

describe("liftedOver", () => {
  // Saturday 28 November 2026, 10:00. Each session: 100 kg × 10 = 1000 kg.
  const asOf = at(2026, 11, 28, 10);
  const lift = (when: number, over = {}) => workout(when, [{ id: "bench_press", sets: [[100, 10]] }], over);
  const data = emptyData({
    workouts: [
      lift(at(2026, 11, 27, 18)), // this week, this month
      lift(at(2026, 11, 2, 18)), // 26 days ago: in the month
      lift(at(2026, 10, 27, 18)), // 32 days ago: out of the month, in 3 months
      lift(at(2026, 9, 1, 18)), // 13th week back: just out of 3 months, in the year
      lift(at(2025, 12, 15, 18)), // 12th month back: in the year
      lift(at(2025, 11, 30, 18)), // out of every range
      lift(at(2026, 11, 20, 18), { status: "active" }), // not finished: never counted
      workout(at(2026, 11, 25, 18), [{ id: "plank", sets: [[0, 0]] }]), // no load: not a lifting session
    ],
  });

  it("the week is this ISO week, Monday to Sunday, day by day", () => {
    const r = liftedOver(data, { asOf, range: "week" });
    expect(r.bucket).toBe("day");
    expect(r.from).toBe(at(2026, 11, 23, 0));
    expect(r.buckets).toHaveLength(7);
    expect(r.buckets.map((b) => b.kg)).toEqual([0, 0, 0, 0, 1000, 0, 0]); // Friday 27th
    expect(r.workouts).toBe(1);
    expect(r.totalKg).toBe(1000);
  });

  it("the month is the last 30 days, session by session", () => {
    const r = liftedOver(data, { asOf, range: "month" });
    expect(r.bucket).toBe("session");
    expect(r.workouts).toBe(2);
    expect(r.totalKg).toBe(2000);
    expect(r.sessions.map((s) => new Date(s.at).getDate())).toEqual([2, 27]);
    expect(r.buckets).toEqual([]);
  });

  it("3 months is 13 ISO weeks, this one last, empty weeks at zero", () => {
    const r = liftedOver(data, { asOf, range: "3m" });
    expect(r.bucket).toBe("week");
    expect(r.buckets).toHaveLength(13);
    expect(r.buckets.at(-1)!.start).toBe(at(2026, 11, 23, 0));
    expect(r.buckets[0]!.start).toBe(at(2026, 8, 31, 0));
    expect(r.workouts).toBe(4); // 27 Nov, 2 Nov, 27 Oct, 1 Sep (in the first week)
    expect(r.buckets.at(-1)!.kg).toBe(1000);
    expect(r.buckets.reduce((a, b) => a + b.kg, 0)).toBe(r.totalKg);
    expect(r.buckets.some((b) => b.kg === 0)).toBe(true);
  });

  it("the year is 12 calendar months, this one last", () => {
    const r = liftedOver(data, { asOf, range: "year" });
    expect(r.bucket).toBe("month");
    expect(r.buckets.map((b) => new Date(b.start).getMonth())).toEqual([11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.buckets[0]!.kg).toBe(1000); // December 2025
    expect(r.buckets.at(-1)!.kg).toBe(2000); // November 2026
    expect(r.workouts).toBe(5);
    expect(r.totalKg).toBe(5000);
  });
});

describe("liftedOver: compared with the span before", () => {
  // Saturday 28 November 2026, 10:00. 100 kg × 10 = 1000 kg a session.
  const asOf = at(2026, 11, 28, 10);
  const lift = (when: number, kg = 100) => workout(when, [{ id: "bench_press", sets: [[kg, 10]] }]);

  it("this week so far against last week to the same day and time", () => {
    const data = emptyData({
      workouts: [
        lift(at(2026, 11, 24, 18)), // this Tuesday
        lift(at(2026, 11, 26, 18), 150), // this Thursday: 1500
        lift(at(2026, 11, 17, 18)), // last Tuesday
        lift(at(2026, 11, 28, 18)), // this Saturday 18:00: after asOf, not yet
        lift(at(2026, 11, 21, 18)), // last Saturday 18:00: after the same point last week
      ],
    });
    const r = liftedOver(data, { asOf, range: "week" });
    expect(r.totalKg).toBe(2500);
    expect(r.previous).toMatchObject({ from: at(2026, 11, 16, 0), totalKg: 1000, workouts: 1 });
    expect(r.changePct).toBe(150);
  });

  it("the month against the 30 days before; a drop is negative", () => {
    const data = emptyData({ workouts: [lift(at(2026, 11, 20, 9)), lift(at(2026, 10, 20, 9)), lift(at(2026, 10, 10, 9))] });
    const r = liftedOver(data, { asOf, range: "month" });
    expect(r.totalKg).toBe(1000);
    expect(r.previous.totalKg).toBe(2000);
    expect(r.changePct).toBe(-50);
  });

  it("the year against the year before, to the same date", () => {
    const data = emptyData({ workouts: [lift(at(2026, 3, 1, 9)), lift(at(2025, 3, 1, 9)), lift(at(2024, 11, 1, 9))] });
    const r = liftedOver(data, { asOf, range: "year" });
    expect(r.previous.from).toBe(at(2024, 12, 1, 0));
    expect(r.previous.totalKg).toBe(1000);
    expect(r.changePct).toBe(0);
  });

  it("no change to report when nothing was lifted before", () => {
    const r = liftedOver(emptyData({ workouts: [lift(at(2026, 11, 27, 9))] }), { asOf, range: "3m" });
    expect(r.previous.totalKg).toBe(0);
    expect(r.changePct).toBeNull();
  });
});

describe("exerciseLogged", () => {
  const w = workout(at(2026, 11, 28, 10), [
    { id: "bench_press", sets: [[60, 10], [65, 8], [65, 8]] },
    { id: "bench_press", sets: [[60, 10], [60, 10]] },
  ]);
  const [all, part] = w.exercises as [(typeof w.exercises)[0], (typeof w.exercises)[0]];

  it("sums load × reps of completed working sets and names the heaviest set", () => {
    const r = exerciseLogged(all);
    expect(r).toMatchObject({ done: 3, total: 3, workingSets: 3, finished: true, skipped: false });
    expect(r.volumeKg).toBe(60 * 10 + 65 * 8 * 2);
    expect(r.top).toEqual({ massKg: 65, reps: 8, durationS: 0, distanceM: 0 });
    // The workout's volume is the sum of its exercises'.
    expect(exerciseLogged(all).volumeKg + exerciseLogged(part).volumeKg).toBe(sessionVolume(w).volumeLoadKg);
  });

  it("counts what is done so far and is not finished until every set is", () => {
    const half = { ...part, sets: part.sets.map((s, i) => (i === 1 ? { ...s, completedAt: undefined } : s)) };
    const r = exerciseLogged(half);
    expect(r).toMatchObject({ done: 1, total: 2, workingSets: 1, finished: false, volumeKg: 600 });
  });

  it("a timed exercise names its longest hold", () => {
    const hold = { ...part, exerciseId: "plank", sets: part.sets.map((x, i) => ({ ...x, massKg: 0, reps: undefined, durationS: i === 0 ? 30 : 45 })) };
    expect(exerciseLogged(hold).top).toMatchObject({ massKg: 0, durationS: 45 });
    expect(exerciseLogged(hold).volumeKg).toBe(0);
  });

  it("a skipped exercise is finished and moved nothing", () => {
    expect(exerciseLogged({ ...all, skipped: true })).toMatchObject({ finished: true, skipped: true, volumeKg: 0 });
  });
});
