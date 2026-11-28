import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT } from "../catalog/exercises";
import { at, DAY, emptyData, preferences, profile, uid, workout } from "../testing/fixtures";
import type { WorkoutExercise, WorkoutSet } from "../types";
import { progressionInsights } from "./insights";
import { describeStep, inActivePlan, nextChangeFor, nextPrescriptionFor, nextStep, upcomingPrescriptions } from "./next-time";
import { nextTimeSteps, sessionOutcome } from "./outcome";
import { buildWorkout, nextSession } from "./session";
import { runSimulation } from "./simulate";

const START = at(2026, 1, 5, 7);

function sim(weeks: number, units: "kg" | "lb" = "lb") {
  return runSimulation({
    profile: profile({ units: { mass: units, distance: units === "lb" ? "mi" : "km" } }),
    preferences: preferences({ daysPerWeek: 3 }),
    equipment: ALL_EQUIPMENT,
    start: START,
    weeks,
  });
}

function set(over: Partial<WorkoutSet>): WorkoutSet {
  return { id: uid("s"), kind: "working", massKg: 0, completedAt: START, ...over };
}

function we(over: Partial<WorkoutExercise> & { sets: WorkoutSet[] }): WorkoutExercise {
  return { id: uid("we"), exerciseId: "bench_press", target: { sets: over.sets.length, repMin: 6, repMax: 8, restS: 120 }, ...over };
}

describe("describeStep", () => {
  it("says every step as a signed amount in the lifter's units", () => {
    expect(describeStep({ metric: "load", from: 60, to: 62.5 }, "kg")).toBe("+2.5 → 62.5 kg");
    expect(describeStep({ metric: "load", from: 20, to: 22 }, "kg", true)).toBe("+2 → 22 kg / hand");
    expect(describeStep({ metric: "load", from: 45.359237, to: 47.627199 }, "lb")).toBe("+5 → 105 lb");
    expect(describeStep({ metric: "reps", from: 8, to: 9 }, "kg")).toBe("+1 rep a set");
    expect(describeStep({ metric: "reps", from: 44, to: 48, total: true }, "kg")).toBe("+4 reps");
    expect(describeStep({ metric: "time", from: 40, to: 45 }, "kg")).toBe("+5 s");
    expect(describeStep({ metric: "distance", from: 30, to: 35 }, "kg")).toBe("+5 m");
  });
});

describe("nextStep", () => {
  const today = we({ sets: [set({ massKg: 60, reps: 8, targetReps: 8 }), set({ massKg: 60, reps: 8, targetReps: 8 })] });

  it("reports a load increase, more reps at the same load, and nothing for a hold or a drop", () => {
    expect(nextStep(today, we({ sets: [set({ massKg: 62.5, targetReps: 6, completedAt: null })] }), "weight_reps")).toEqual({ metric: "load", from: 60, to: 62.5 });
    expect(nextStep(today, we({ sets: [set({ massKg: 60, targetReps: 9, completedAt: null })] }), "weight_reps")).toEqual({ metric: "reps", from: 8, to: 9 });
    expect(nextStep(today, we({ sets: [set({ massKg: 60, targetReps: 8, completedAt: null })] }), "weight_reps")).toBeNull();
    expect(nextStep(today, we({ sets: [set({ massKg: 55, targetReps: 10, completedAt: null })] }), "weight_reps")).toBeNull();
    expect(nextStep(today, null, "weight_reps")).toBeNull();
  });
});

describe("upcomingPrescriptions", () => {
  it("builds the next day exactly as Start does, then the rest of the cycle", () => {
    const { data } = sim(2);
    const now = data.workouts.at(-1)!.endedAt! + DAY;
    const upcoming = upcomingPrescriptions(data, now);
    const next = nextSession(data, now)!;
    let n = 0;
    const start = buildWorkout(data, { programDay: next.day, program: next.program, week: next.week, isDeload: next.isDeload, now, newId: () => `x-${++n}` });
    for (const e of start.exercises) {
      const u = upcoming.get(e.exerciseId)!;
      expect(u.sets.map((s) => [s.kind, s.massKg, s.targetReps])).toEqual(e.sets.map((s) => [s.kind, s.massKg, s.targetReps]));
    }
    // Every day of the program is represented.
    for (const d of next.program.days) expect(d.exercises.some((pe) => upcoming.has(pe.exerciseId) || !inActivePlan(data, pe.exerciseId))).toBe(true);
  });

  it("is empty without an active program", () => {
    expect(upcomingPrescriptions(emptyData({ profile: profile() }), START).size).toBe(0);
  });
});

describe("nextPrescriptionFor", () => {
  it("gives a lift outside the plan what adding it by hand gives, in the lifter's units", () => {
    const lb = profile({ units: { mass: "lb", distance: "mi" } });
    const w = workout(START, [{ id: "hammer_curl", sets: [[13.6077711, 12], [13.6077711, 12]], rir: 2 }]);
    const next = nextPrescriptionFor(emptyData({ profile: lb, workouts: [w] }), "hammer_curl", START + DAY)!;
    expect(next.exerciseId).toBe("hammer_curl");
    // Rounded to the lifter's own plates: a whole lb number.
    const lbLoad = next.sets[0]!.massKg / 0.45359237;
    expect(lbLoad, String(lbLoad)).toBeCloseTo(Math.round(lbLoad * 2) / 2, 2);
    expect(nextPrescriptionFor(emptyData(), "no_such_lift", START)).toBeNull();
  });
});

describe("one next time everywhere", () => {
  it("the summary, Today's notes and the next build agree after every session of eight weeks", () => {
    const { sessions, data } = sim(8);
    let checked = 0;
    let rises = 0;
    for (let i = 4; i < sessions.length; i++) {
      const s = sessions[i]!;
      // The log and program state just after this session, as the app has them at Finish.
      const upTo = data.workouts.filter((w) => w.startedAt <= s.at);
      const state = { ...data.programState!, nextDayIndex: (i + 1) % data.programs[0]!.days.length, week: Math.floor((i + 1) / data.programs[0]!.days.length) + 1 };
      const d = { ...data, workouts: upTo, programState: state };
      const asOf = s.workout.endedAt! + 1;
      const upcoming = upcomingPrescriptions(d, asOf);
      const outcome = sessionOutcome(d, s.workout.id, { asOf, upcoming })!;
      const insights = progressionInsights(d, asOf, { upcoming }).filter((x) => x.kind === "increase");
      for (const e of outcome.exercises) {
        const change = nextChangeFor(d, e.exerciseId, asOf, { upcoming });
        expect(e.next).toEqual(change?.step ?? null);
        const insight = insights.find((x) => x.exerciseId === e.exerciseId);
        // A deload or plateau note replaces the increase; otherwise they agree.
        if (e.next && insight) expect(insight.suggestedKg ?? null).toBe(e.next.metric === "load" ? e.next.to : null);
        if (e.next?.metric === "load") {
          rises++;
          // What the next build of a day that has the lift actually prescribes.
          expect(upcoming.get(e.exerciseId)?.sets.find((x) => x.kind === "working")?.massKg).toBe(e.next.to);
        }
        checked++;
      }
      expect(nextTimeSteps(outcome.exercises).every((x) => x.next != null)).toBe(true);
    }
    expect(checked).toBeGreaterThan(100);
    expect(rises).toBeGreaterThan(5);
  });

  it("names no next time for a session a later one has moved past", () => {
    const { sessions, data } = sim(2);
    const first = sessions[0]!.workout;
    const o = sessionOutcome(data, first.id, { asOf: data.workouts.at(-1)!.endedAt! + 1 })!;
    const later = new Set(sessions.slice(1).flatMap((s) => s.workout.exercises.map((e) => e.exerciseId)));
    for (const e of o.exercises) if (later.has(e.exerciseId)) expect(e.next).toBeNull();
  });
});
