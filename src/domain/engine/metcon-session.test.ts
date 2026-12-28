import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise } from "../catalog/exercises";
import { DAY, at, emptyData, gym, preferences, profile, setting, uid, workout } from "../testing/fixtures";
import type { Equipment, MetconRun, UserData, Workout, WorkoutExercise } from "../types";
import { asksForEffort } from "./outcome";
import { formatAmount, formatMetres, formatTarget } from "./format";
import { generateProgram } from "./generator";
import { completeSet, focusAfterSet, partnerRestS, SUPERSET_TRANSITION_S } from "./logging";
import { isMetcon } from "./metcon";
import { describePlanPreferences } from "./describe";
import { planPrefsOf, prefsForGoal, prefsPatch } from "./plan-preferences";
import { rotateExercises } from "./rotation";
import { buildWorkout, lowReadinessTrim, swapExercise, swapsFor } from "./session";
import { estimateSessionSeconds, METCON_TRANSITION_S, SUPERSET_PARTNER_REST_S } from "./time";
import { fitWorkoutToTime, oneOffLengths, oneOffSession, SESSION_FOCI } from "./today";

const NOW = at(2026, 3, 2, 18);
const newId = () => uid("mc");
const working = (e: WorkoutExercise) => e.sets.filter((s) => s.kind === "working");
const block = (w: Pick<Workout, "exercises">) => w.exercises.filter(isMetcon);
const rounds = (w: Pick<Workout, "exercises">) => {
  const n = new Set(block(w).map((e) => working(e).length));
  expect(n.size, "every movement has the same rounds").toBe(1);
  return [...n][0]!;
};

function setup(over: Partial<UserData> = {}, equipment: readonly Equipment[] = EQUIPMENT_PRESETS.race_gym) {
  const p = profile({ goal: "hyrox" });
  const prefs = preferences({ daysPerWeek: 3, sessionMinutes: 60, metconRunM: 1000 });
  const program = generateProgram(p, prefs, EQUIPMENT_PRESETS.race_gym, { now: NOW, id: "race" });
  const data = emptyData({
    profile: p,
    preferences: prefs,
    gymProfiles: [gym([...equipment])],
    programs: [program],
    programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "race", startedAt: NOW, week: 1, nextDayIndex: 0 },
    ...over,
  });
  const build = (i: number, extra: { isDeload?: boolean; readiness?: "low" } = {}) => buildWorkout(data, { programDay: program.days[i]!, program, week: 1, now: NOW, newId, ...extra });
  return { data, program, build };
}

describe("a metcon day in the logger", () => {
  it("prescribes the run's distance with no load, effort or warm-up", () => {
    const w = setup().build(1);
    const run = block(w)[0]!;
    expect(run.exerciseId).toBe("run");
    for (const s of run.sets) {
      expect(s).toMatchObject({ kind: "working", distanceM: 1000, massKg: 0 });
      expect(s.targetRir ?? null).toBeNull();
    }
    expect(run.rationaleShort).toBe("1 km at a pace you can repeat");
    expect(block(w).every((e) => e.sets.every((s) => s.kind === "working"))).toBe(true);
    expect(rounds(w)).toBeGreaterThanOrEqual(3);
  });

  it("goes straight from movement to movement and rests after the round", () => {
    let w = setup().build(1);
    const members = block(w);
    members.forEach((m, k) => {
      const set = w.exercises.find((e) => e.id === m.id)!.sets[0]!;
      w = completeSet(w, m.id, set.id, NOW);
      const f = focusAfterSet(w, m.id, set.id);
      const last = k === members.length - 1;
      expect(f).toEqual({ exerciseId: members[last ? 0 : k + 1]!.id, restS: last ? m.target.restS : 0, partner: !last });
    });
    expect(partnerRestS({ role: "accessory" })).toBe(SUPERSET_TRANSITION_S);
  });

  it("gives a jump no load, however it is measured", () => {
    const burpees = setup().build(1).exercises.find((e) => e.exerciseId === "burpee_broad_jump")!;
    expect(burpees.sets.every((s) => s.massKg === 0 && s.distanceM! >= 20)).toBe(true);
  });

  it("never asks how a metcon movement felt", () => {
    const w = setup().build(1);
    for (const e of block(w)) {
      const done = { ...e, sets: e.sets.map((s) => ({ ...s, completedAt: NOW })) };
      expect(asksForEffort(done, getExercise(e.exerciseId)?.tracking)).toBe(false);
    }
  });

  it("repeats the run's distance and moves a station on once its full distance is done", () => {
    const { data, program } = setup();
    const day = program.days[1]!;
    const sled = day.exercises.find((e) => e.exerciseId === "sled_push")!;
    const first = buildWorkout(data, { programDay: day, program, week: 1, now: NOW, newId });
    const load = working(first.exercises.find((e) => e.exerciseId === "sled_push")!)[0]!.massKg;
    expect(load).toBeGreaterThan(0);
    const done = workout(
      NOW,
      [
        { id: "run", sets: Array.from({ length: 3 }, () => ({ distanceM: 1000 })) },
        { id: "sled_push", sets: Array.from({ length: 3 }, () => ({ distanceM: sled.repMax, kg: load })) },
      ],
      { programDayId: day.id, programId: program.id },
    );
    const next = buildWorkout({ ...data, workouts: [done] }, { programDay: day, program, week: 2, now: NOW + 7 * DAY, newId });
    expect(working(next.exercises.find((e) => e.exerciseId === "run")!)[0]!.distanceM).toBe(1000);
    expect(working(next.exercises.find((e) => e.exerciseId === "sled_push")!)[0]!.massKg).toBeGreaterThan(load);
  });
});

describe("keeping rounds whole", () => {
  it("a deload takes rounds off, not metres", () => {
    const { build } = setup();
    const w = build(1, { isDeload: true });
    expect(rounds(w)).toBeLessThan(rounds(build(1)));
    expect(working(block(w)[0]!)[0]!.distanceM).toBe(1000);
  });

  it("a run-down day loses one whole round", () => {
    const { build } = setup();
    const full = build(1);
    expect(rounds({ exercises: lowReadinessTrim(full.exercises) })).toBe(rounds(full) - 1);
  });

  it("a shorter session trims rounds together and keeps the metcon", () => {
    const { build } = setup();
    for (const i of [0, 1, 2]) {
      const full = build(i);
      for (const minutes of [45, 30]) {
        const fit = fitWorkoutToTime(full, minutes);
        if (block(fit.workout).length > 0) expect(rounds(fit.workout)).toBeGreaterThanOrEqual(2);
        if (i === 1) expect(block(fit.workout)[0]!.exerciseId).toBe("run");
        expect(fit.minutes).toBeLessThanOrEqual(minutes * 1.1);
      }
    }
  });
});

describe("another gym, another movement", () => {
  it("stands in for missing kit with the station's own numbers", () => {
    const w = setup({}, EQUIPMENT_PRESETS.dumbbells_home).build(1);
    const names = block(w).map((e) => e.exerciseId);
    expect(names).not.toContain("sled_push");
    const squat = block(w).find((e) => e.exerciseId === "goblet_squat")!;
    expect(squat.target).toMatchObject({ repMin: 12, repMax: 15 });
    expect(squat.notes).toContain("Stands in for the sled push");
    expect(rounds(w)).toBeGreaterThanOrEqual(3);
  });

  it("swaps within the metcon and keeps the rounds", () => {
    const { data, build } = setup();
    const w = build(1);
    const run = block(w)[0]!;
    expect(swapsFor(run, getExercise("run")!, { equipment: ALL_EQUIPMENT }).slice(0, 2).map((d) => d.id)).toEqual(["row_erg", "ski_erg"]);
    const swapped = swapExercise(w, run.id, "row_erg", { data, now: NOW, newId });
    expect(block(swapped)[0]).toMatchObject({ exerciseId: "row_erg", target: { repMin: 1000, repMax: 1000 }, supersetGroup: run.supersetGroup });
    expect(rounds(swapped)).toBe(rounds(w));
    const sled = block(w).find((e) => e.exerciseId === "sled_push")!;
    const squats = block(swapExercise(w, sled.id, "goblet_squat", { data, now: NOW, newId })).find((e) => e.exerciseId === "goblet_squat")!;
    expect(squats.target).toMatchObject({ repMin: 12, repMax: 15 });
  });

  it("never rotates the stations", () => {
    const day = setup().program.days[1]!;
    for (const week of [1, 4, 7, 10]) {
      const slots = rotateExercises(day, { week, variety: "high", equipment: ALL_EQUIPMENT });
      day.exercises.forEach((e, i) => {
        if (isMetcon(e)) expect(slots[i]!.exerciseId).toBe(e.exerciseId);
      });
    }
  });
});

describe("a one-off metcon", () => {
  it("is offered to every goal and fills the time with rounds", () => {
    expect(SESSION_FOCI).toContain("metcon");
    const data = emptyData({ profile: profile({ goal: "longevity" }), preferences: preferences(), gymProfiles: [gym([...ALL_EQUIPMENT])] });
    for (const runM of [1000, 500, 0] as MetconRun[]) {
      const lengths = oneOffLengths(data, { focus: "metcon", runM, now: NOW, newId });
      // Without a run the rounds are short: seven or eight of them never fill 45 minutes.
      expect(lengths.length).toBeGreaterThanOrEqual(runM > 0 ? 2 : 1);
      for (const { minutes, session } of lengths) {
        expect(session.workout.name).toBe("Metcon");
        expect(session.workout.programId).toBeNull();
        expect(session.workout.exercises.every(isMetcon)).toBe(true);
        expect(session.minutes).toBeLessThanOrEqual(minutes * 1.1);
        expect(session.workout.exercises[0]!.exerciseId === "run").toBe(runM > 0);
        rounds(session.workout);
      }
    }
  });

  it("follows the saved run length and turns to the stations done least lately", () => {
    const base = emptyData({ profile: profile({ goal: "hyrox" }), preferences: preferences({ metconRunM: 500 }), gymProfiles: [gym([...ALL_EQUIPMENT])] });
    const first = oneOffSession(base, { focus: "metcon", minutes: 45, now: NOW, newId }).workout;
    expect(working(first.exercises[0]!)[0]!.distanceM).toBe(500);
    const done: Workout = { ...first, status: "completed", startedAt: NOW - 2 * DAY, endedAt: NOW - 2 * DAY + 45 * 60_000 };
    const second = oneOffSession({ ...base, workouts: [done] }, { focus: "metcon", minutes: 45, now: NOW, newId }).workout;
    const stations = (w: Workout) => w.exercises.map((e) => e.exerciseId).filter((id) => id !== "run");
    expect(stations(second).some((id) => stations(first).includes(id))).toBe(false);
  });

  it("leaves avoided movements out, and still lifts on the other focuses", () => {
    const data = emptyData({ profile: profile({ goal: "hyrox" }), preferences: preferences(), gymProfiles: [gym([...ALL_EQUIPMENT])], exerciseSettings: [setting("wall_ball", { avoid: true })] });
    expect(oneOffSession(data, { focus: "metcon", minutes: 45, now: NOW, newId }).workout.exercises.map((e) => e.exerciseId)).not.toContain("wall_ball");
    const upper = oneOffSession(data, { focus: "upper", minutes: 45, now: NOW, newId }).workout;
    expect(upper.exercises.length).toBeGreaterThan(2);
    expect(upper.exercises.some(isMetcon)).toBe(false);
  });
});

describe("race preferences", () => {
  it("default to a mixed week with 1 km runs and are stored with the plan", () => {
    const p = planPrefsOf(null, "hyrox");
    expect(p).toMatchObject({ raceSessions: "mixed", metconRunM: 1000, emphasis: "strength", repRange: "4-6" });
    expect(prefsPatch({ ...p, raceSessions: "metcon", metconRunM: 500 })).toMatchObject({ raceSessions: "metcon", metconRunM: 500 });
  });

  it("moves a default emphasis with the goal and keeps a chosen one", () => {
    const p = planPrefsOf(null, "longevity");
    expect(prefsForGoal(p, "longevity", "hyrox")).toMatchObject({ emphasis: "strength", repRange: "4-6" });
    const chosen = { ...p, emphasis: "hypertrophy" as const };
    expect(prefsForGoal(chosen, "longevity", "hyrox")).toEqual(chosen);
  });

  it("describes the week in the split's place", () => {
    const text = (over: object) => describePlanPreferences({ daysPerWeek: 3, ...over }, { goal: "hyrox" }).split(",")[0];
    expect(text({})).toBe("Strength and metcons with 1 km runs");
    expect(text({ raceSessions: "metcon", metconRunM: 0 })).toBe("Metcons");
    expect(text({ raceSessions: "strength" })).toBe("Strength with race stations");
  });
});

describe("distances and time", () => {
  it("says metres and kilometres the way people do", () => {
    expect(formatMetres(500)).toBe("500 m");
    expect(formatMetres(1000)).toBe("1 km");
    expect(formatMetres(1500)).toBe("1.5 km");
    expect(formatTarget(1000, "metres")).toBe("1 km");
    expect(formatTarget({ repMin: 20, repMax: 30 }, "metres")).toBe("20–30 m");
    expect(formatAmount(8, 12, "weight_reps")).toBe("8–12");
    expect(formatAmount(1000, 1000, "carry")).toBe("1 km");
  });

  it("charges a metcon the walk between movements, not a rest", () => {
    const pair = (role: "metcon" | "accessory") =>
      ["db_thruster", "walking_lunge"].map((exerciseId) => ({ exerciseId, sets: 3, repMin: 10, repMax: 10, restS: 60, supersetGroup: "a", role }));
    const saved = estimateSessionSeconds(pair("accessory")).totalS - estimateSessionSeconds(pair("metcon")).totalS;
    expect(saved).toBe(3 * (SUPERSET_PARTNER_REST_S - METCON_TRANSITION_S));
  });
});
