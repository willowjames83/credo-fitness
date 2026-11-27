/**
 * Test data for the coach modules: a heavy, realistic user. Not exported from the barrel.
 */
import { generateProgram } from "../engine/generator";
import { DAY, at, benchmark, cardio, emptyData, mobility, preferences, profile, protein, setting, workout } from "../testing/fixtures";
import type { UserData } from "../types";

export const ASOF = at(2026, 11, 27, 18);

/** 12 weeks, four strength sessions a week with progressing loads, cardio, protein, benchmarks. */
export function heavyUser(): UserData {
  const prefs = preferences({ daysPerWeek: 4, sessionMinutes: 60, updatedAt: ASOF - 90 * DAY });
  const program = generateProgram(profile(), prefs, ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "kettlebell"], {
    now: ASOF - 90 * DAY,
    id: "prog-1",
  });
  const workouts = [];
  for (let i = 0; i < 48; i++) {
    const when = ASOF - (84 - Math.floor(i * 1.75)) * DAY;
    const p = i / 48;
    workouts.push(
      workout(
        when,
        [
          { id: "bench_press", sets: [[80 + p * 10, 6], [80 + p * 10, 6], [80 + p * 10, 5]] },
          { id: "back_squat", sets: [[110 + p * 15, 5], [110 + p * 15, 5]] },
          { id: "deadlift", sets: [[140 + p * 10, 5]] },
          { id: "barbell_row", sets: [[70, 8], [70, 8]] },
          { id: "farmer_carry", sets: [{ kg: 32, distanceM: 40 }] },
          { id: "plank", sets: [{ durationS: 60 }] },
        ],
        { name: `Session ${i + 1} with a long name that keeps going and going for the cap test`, warmupDone: i % 2 === 0 },
      ),
    );
  }
  return emptyData({
    profile: profile({ units: { mass: "lb", distance: "mi" } }),
    preferences: prefs,
    programs: [program],
    programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "prog-1", startedAt: ASOF - 80 * DAY, week: 3, nextDayIndex: 1 },
    workouts,
    cardioSessions: Array.from({ length: 30 }, (_, i) => cardio(ASOF - i * 2 * DAY - 3_600_000, { avgHr: 128, distanceM: 7000 })),
    mobilitySessions: Array.from({ length: 10 }, (_, i) => mobility(ASOF - i * 3 * DAY, { kind: i % 2 ? "balance" : "mobility" })),
    proteinEntries: Array.from({ length: 20 }, (_, i) => protein(ASOF - Math.floor(i / 2) * DAY - 7_200_000, 60)),
    benchmarkResults: [benchmark("dead_hang", 75, ASOF - 20 * DAY), benchmark("vo2max", 44, ASOF - 40 * DAY), benchmark("plank", 120, ASOF - 10 * DAY)],
    exerciseSettings: [setting("kettlebell_swing", { favorite: true }), setting("bench_press", { favorite: true }), setting("leg_press", { avoid: true })],
  });
}
