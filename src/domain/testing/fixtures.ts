/**
 * Builders for tests. Not exported from the domain barrel. All times are local so tests are
 * independent of the machine's time zone.
 */
import type {
  BenchmarkId,
  BenchmarkResult,
  CardioSession,
  GymProfile,
  MobilitySession,
  ProteinEntry,
  ExerciseSetting,
  Preferences,
  Profile,
  UserData,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "../types";
import { dayKey } from "../units";

let counter = 0;
export const uid = (prefix = "id"): string => `${prefix}-${++counter}`;

/** Local timestamp. Month is 1-based for readability. */
export const at = (y: number, m: number, d: number, h = 12, min = 0): number => new Date(y, m - 1, d, h, min).getTime();

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export function profile(over: Partial<Profile> = {}): Profile {
  return {
    id: "me",
    createdAt: 0,
    updatedAt: 0,
    name: "Alex",
    birthYear: 1986,
    sex: "male",
    heightCm: 180,
    massKg: 84,
    experience: "intermediate",
    goal: "longevity",
    units: { mass: "kg", distance: "km" },
    onboardedAt: 0,
    ...over,
  };
}

export function preferences(over: Partial<Preferences> = {}): Preferences {
  return {
    id: "me",
    createdAt: 0,
    updatedAt: 0,
    daysPerWeek: 3,
    sessionMinutes: 60,
    enableSupersets: false,
    variety: "medium",
    focusMuscles: [],
    excludeMuscles: [],
    activeGymProfileId: "gym",
    defaultRestS: null,
    autoStartRestTimer: true,
    zone2TargetMinPerWeek: 150,
    maxHrOverride: null,
    proteinTargetG: null,
    warmupBeforeWorkout: true,
    ...over,
  };
}

export function gym(equipment: GymProfile["equipment"], over: Partial<GymProfile> = {}): GymProfile {
  return { id: "gym", createdAt: 0, updatedAt: 0, name: "Gym", location: "commercial_gym", equipment, ...over };
}

/** [kg, reps, rir?] or { durationS } / { distanceM, kg } for other tracking modes. */
export type SetSpec = [number, number, number?] | { kg?: number; reps?: number; durationS?: number; distanceM?: number };

export function sets(specs: SetSpec[], when: number, kind: WorkoutSet["kind"] = "working"): WorkoutSet[] {
  return specs.map((s, i) => {
    if (Array.isArray(s)) {
      return { id: uid("set"), kind, massKg: s[0], reps: s[1], rir: s[2] ?? null, completedAt: when + i * 120_000 };
    }
    return {
      id: uid("set"),
      kind,
      massKg: s.kg ?? 0,
      reps: s.reps ?? null,
      durationS: s.durationS ?? null,
      distanceM: s.distanceM ?? null,
      completedAt: when + i * 120_000,
    };
  });
}

export interface ExSpec {
  id: string;
  sets: SetSpec[];
  rir?: number | null;
  target?: Partial<WorkoutExercise["target"]>;
}

export function workout(when: number, exercises: ExSpec[], over: Partial<Workout> = {}): Workout {
  return {
    id: uid("w"),
    createdAt: when,
    updatedAt: when,
    status: "completed",
    kind: "strength",
    name: "Session",
    startedAt: when,
    endedAt: when + HOUR,
    bodyMassKg: 84,
    warmupDone: false,
    exercises: exercises.map((e) => ({
      id: uid("we"),
      exerciseId: e.id,
      target: { sets: e.sets.length, repMin: 6, repMax: 8, restS: 120, ...e.target },
      sets: sets(e.sets, when + 5 * 60_000),
      rir: e.rir ?? null,
    })),
    ...over,
  };
}

export function benchmark(id: BenchmarkId, value: number, when: number, over: Partial<BenchmarkResult> = {}): BenchmarkResult {
  return { id: uid("b"), createdAt: when, updatedAt: when, benchmarkId: id, value, testedAt: when, bodyMassKg: 84, ...over };
}

export function cardio(when: number, over: Partial<CardioSession> = {}): CardioSession {
  return {
    id: uid("c"),
    createdAt: when,
    updatedAt: when,
    type: "run",
    protocol: "zone2",
    startedAt: when,
    durationS: 45 * 60,
    source: "manual",
    ...over,
  };
}

export function mobility(when: number, over: Partial<MobilitySession> = {}): MobilitySession {
  return {
    id: uid("m"),
    createdAt: when,
    updatedAt: when,
    kind: "mobility",
    startedAt: when,
    durationS: 15 * 60,
    drillIds: [],
    ...over,
  };
}

export function protein(when: number, grams: number, over: Partial<ProteinEntry> = {}): ProteinEntry {
  return { id: uid("p"), createdAt: when, updatedAt: when, day: dayKey(when), loggedAt: when, grams, ...over };
}

export function setting(exerciseId: string, over: Partial<ExerciseSetting> = {}): ExerciseSetting {
  return { id: exerciseId, createdAt: 0, updatedAt: 0, favorite: false, avoid: false, ...over };
}

export function emptyData(over: Partial<UserData> = {}): UserData {
  return {
    profile: null,
    preferences: null,
    gymProfiles: [],
    programs: [],
    programState: null,
    workouts: [],
    customExercises: [],
    exerciseSettings: [],
    cardioSessions: [],
    mobilitySessions: [],
    benchmarkResults: [],
    proteinEntries: [],
    proteinPresets: [],
    bodyMetrics: [],
    ...over,
  };
}
