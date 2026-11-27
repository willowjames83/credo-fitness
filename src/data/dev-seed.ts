/**
 * Development-only demo data: eight weeks of a consistent user ending today, built with the real
 * engine (generated plan, per-set targets, progression). Week 7 is the deload the engine schedules
 * after six training weeks. Used by `/app/dev/seed`, by screenshots
 * and by end-to-end tests. Never imported by product code.
 */
import {
  COLLECTION_NAMES,
  SINGLETON_ID,
  addDays,
  advanceProgramState,
  buildWorkout,
  dayKey,
  generateProgram,
  getExercise,
  nextSession,
  startOfIsoWeek,
  type Collections,
  type CollectionName,
  type Equipment,
  type SyncMeta,
  type UserData,
  type Workout,
} from "@/domain";
import { EXPORT_FORMAT, EXPORT_VERSION, importAll, type ExportEnvelope } from "./transfer";

const HOUR = 3_600_000;
const EQUIPMENT: Equipment[] = ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "cable", "trap_bar", "kettlebell"];

function meta(id: string, at: number): SyncMeta {
  return { id, createdAt: at, updatedAt: at, deletedAt: null };
}

/**
 * Log every prescribed set at its target load and reps with the reserve the engine asked for —
 * and, every other session, one rep more on the first set (a lifter who is getting stronger).
 * Deload sessions are logged as prescribed.
 */
function complete(workout: Workout, end: number, beat: boolean): Workout {
  let t = workout.startedAt;
  return {
    ...workout,
    status: "completed",
    endedAt: end,
    updatedAt: end,
    warmupDone: true,
    exercises: workout.exercises.map((exercise) => {
      const def = getExercise(exercise.exerciseId);
      let first = true;
      return {
        ...exercise,
        rir: 2,
        sets: exercise.sets.map((set) => {
          t += 2 * 60_000;
          const target = set.targetReps ?? exercise.target.repMax;
          if (def?.tracking === "duration") return { ...set, durationS: target, completedAt: t };
          if (def?.tracking === "carry") return { ...set, distanceM: target, completedAt: t };
          if (set.kind === "warmup") return { ...set, completedAt: t };
          const extra = beat && first && !workout.isDeload ? 1 : 0;
          first = false;
          return { ...set, reps: target + extra, rir: set.targetRir ?? 2, completedAt: t };
        }),
      };
    }),
  };
}

export function buildDemoData(now: number = Date.now(), weeks: number = 8): UserData {
  let n = 0;
  const id = (prefix: string) => `demo-${prefix}-${++n}`;
  // Start on the Monday `weeks - 1` weeks before this week, so the current week is in progress.
  const start = addDays(startOfIsoWeek(now), -(weeks - 1) * 7) + 7 * HOUR;

  const profile: Collections["profile"] = {
    ...meta(SINGLETON_ID, start),
    name: "Alex",
    birthYear: new Date(now).getFullYear() - 40,
    sex: "male",
    heightCm: 180,
    massKg: 84,
    experience: "intermediate",
    goal: "longevity",
    units: { mass: "lb", distance: "mi" },
    onboardedAt: start,
  };
  const preferences: Collections["preferences"] = {
    ...meta(SINGLETON_ID, start),
    daysPerWeek: 3,
    sessionMinutes: 60,
    enableSupersets: true,
    variety: "medium",
    focusMuscles: [],
    excludeMuscles: [],
    activeGymProfileId: "demo-gym",
    defaultRestS: null,
    autoStartRestTimer: true,
    zone2TargetMinPerWeek: 150,
    maxHrOverride: null,
    proteinTargetG: null,
    warmupBeforeWorkout: true,
  };
  const gymProfile: Collections["gymProfiles"] = {
    ...meta("demo-gym", start),
    name: "My gym",
    location: "commercial_gym",
    equipment: EQUIPMENT,
  };
  const program = generateProgram(profile, preferences, EQUIPMENT, { now: start, id: "demo-plan" });

  let data: UserData = {
    profile,
    preferences,
    gymProfiles: [gymProfile],
    programs: [program],
    programState: { ...meta(SINGLETON_ID, start), activeProgramId: program.id, startedAt: start, week: 1, nextDayIndex: 0 },
    workouts: [],
    customExercises: [],
    exerciseSettings: [
      { ...meta("trap_bar_deadlift", start), favorite: true, avoid: false, note: null },
      { ...meta("farmer_carry", start), favorite: true, avoid: false, note: null },
      { ...meta("goblet_squat", start), favorite: true, avoid: false, note: "Heels elevated" },
    ],
    cardioSessions: [],
    mobilitySessions: [],
    benchmarkResults: [],
    proteinEntries: [],
    proteinPresets: [
      { ...meta("demo-preset-1", start), name: "Morning shake", grams: 30 },
      { ...meta("demo-preset-2", start), name: "Greek yogurt bowl", grams: 25 },
    ],
    bodyMetrics: [],
  };

  for (let week = 0; week < weeks; week++) {
    const monday = addDays(start, week * 7);
    for (const dow of [0, 2, 4]) {
      const t = addDays(monday, dow) + 11 * HOUR;
      if (t > now) continue;
      const next = nextSession(data, t);
      if (!next) continue;
      const built = buildWorkout(data, { programDay: next.day, now: t, newId: () => id("w") });
      const done = complete(built, t + HOUR, data.workouts.length % 2 === 1);
      data = {
        ...data,
        workouts: [...data.workouts, done],
        programState: advanceProgramState(data.programState!, program, t + HOUR),
      };
    }
    for (const dow of [1, 3, 5]) {
      const t = addDays(monday, dow) + 10 * HOUR;
      if (t > now) continue;
      data.cardioSessions.push({
        ...meta(id("c"), t),
        type: dow === 3 ? "row" : "cycle",
        protocol: dow === 5 && week % 2 === 1 ? "norwegian_4x4" : "zone2",
        startedAt: t,
        durationS: dow === 5 && week % 2 === 1 ? 43 * 60 : 50 * 60,
        distanceM: null,
        avgHr: dow === 5 && week % 2 === 1 ? 152 : 128,
        maxHr: null,
        calories: null,
        zoneSeconds: dow === 5 && week % 2 === 1 ? [300, 1320, 0, 960, 0] : [300, 2700, 0, 0, 0],
        rpe: null,
        avgWatts: null,
        source: "manual",
      });
    }
    for (const dow of [1, 5]) {
      const t = addDays(monday, dow) + 19 * HOUR;
      if (t > now) continue;
      data.mobilitySessions.push({
        ...meta(id("m"), t),
        kind: "mobility",
        startedAt: t,
        durationS: 600,
        routineName: "Morning mobility",
        drillIds: [],
        workoutId: null,
      });
    }
    for (let d = 0; d < 7; d++) {
      const t = addDays(monday, d) + 13 * HOUR;
      if (t > now) continue;
      const day = dayKey(t);
      data.proteinEntries.push({ ...meta(id("p"), t), day, loggedAt: t - 5 * HOUR, grams: 30, label: "Morning shake", sourceId: "demo-preset-1" });
      data.proteinEntries.push({ ...meta(id("p"), t), day, loggedAt: t, grams: 45 + ((week + d) % 3) * 5, label: "Chicken and rice", sourceId: null });
      data.proteinEntries.push({ ...meta(id("p"), t), day, loggedAt: t + 6 * HOUR, grams: 50 + ((week * 2 + d) % 4) * 5, label: "Dinner", sourceId: null });
      if (d === 0) {
        data.bodyMetrics.push({ ...meta(id("b"), t), day, kind: "weight", value: 84.6 - week * 0.15, source: "manual" });
        data.bodyMetrics.push({ ...meta(id("b"), t), day, kind: "resting_hr", value: 58 - Math.floor(week / 3), source: "manual" });
      }
    }
  }

  data.benchmarkResults.push(
    { ...meta(id("bm"), start), benchmarkId: "vo2max", value: 44, detail: null, testedAt: start, bodyMassKg: 84.6 },
    { ...meta(id("bm"), start), benchmarkId: "dead_hang", value: 75, detail: null, testedAt: start, bodyMassKg: 84.6 },
    { ...meta(id("bm"), start), benchmarkId: "push_ups", value: 28, detail: null, testedAt: start, bodyMassKg: 84.6 },
    { ...meta(id("bm"), start), benchmarkId: "plank", value: 120, detail: null, testedAt: start, bodyMassKg: 84.6 },
  );
  return data;
}

/** Replace everything in the local database with the demo user. */
export async function seedDemoData(now: number = Date.now()): Promise<void> {
  const data = buildDemoData(now);
  const collections = Object.fromEntries(COLLECTION_NAMES.map((name) => [name, [] as unknown[]])) as {
    [K in CollectionName]: Collections[K][];
  };
  collections.profile = data.profile ? [data.profile] : [];
  collections.preferences = data.preferences ? [data.preferences] : [];
  collections.programState = data.programState ? [data.programState] : [];
  collections.gymProfiles = data.gymProfiles;
  collections.programs = data.programs;
  collections.workouts = data.workouts;
  collections.customExercises = data.customExercises;
  collections.exerciseSettings = data.exerciseSettings;
  collections.cardioSessions = data.cardioSessions;
  collections.mobilitySessions = data.mobilitySessions;
  collections.benchmarkResults = data.benchmarkResults;
  collections.proteinEntries = data.proteinEntries;
  collections.proteinPresets = data.proteinPresets;
  collections.bodyMetrics = data.bodyMetrics;
  const envelope: ExportEnvelope = { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now, collections };
  await importAll(envelope, "replace");
}
