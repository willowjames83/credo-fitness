/**
 * PROGRAMMING.md §4 proof: every generated plan across the matrix passes its own audit with no
 * errors, and every day is within ±10% of the session length or the plan says why (minimum
 * dose when time is short, short days when more sets would exceed the volume bands).
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import type { Equipment, ExperienceLevel, Preferences, TrainingGoal } from "../types";
import { generateProgramWithReport } from "./generator";

const NOW = new Date(2026, 10, 2).getTime();
const GOALS: TrainingGoal[] = ["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness"];
const LEVELS: ExperienceLevel[] = ["beginner", "intermediate", "advanced"];
const GYMS: Record<string, readonly Equipment[]> = { full: ALL_EQUIPMENT, dumbbells: EQUIPMENT_PRESETS.dumbbells_home, bodyweight: EQUIPMENT_PRESETS.bodyweight_only };
const AGES = [30, 55, 65];

function check(label: string, r: ReturnType<typeof generateProgramWithReport>, minutes: number) {
  expect(r.audit.errors.map((e) => e.message), label).toEqual([]);
  const inBand = r.dayMinutes.every((m) => m >= minutes * 0.9 && m <= minutes * 1.1);
  expect(inBand || r.minimumDose || r.shortDays, `${label}: ${r.dayMinutes.join(",")}`).toBe(true);
  if (r.dayMinutes.some((m) => m > minutes * 1.1)) expect(r.minimumDose, label).toBe(true);
  if (r.minimumDose) expect(r.program.summary).toContain("minimum-dose");
  for (const d of r.program.days) for (const e of d.exercises) {
    expect(e.role, `${label} ${e.exerciseId}`).toBeTruthy();
    expect(e.progression, `${label} ${e.exerciseId}`).toBeTruthy();
  }
}

describe("audit matrix: days × minutes × goals × experience × equipment × age", () => {
  for (const days of [2, 3, 4, 5, 6] as const) {
    for (const [gymName, equipment] of Object.entries(GYMS)) {
      it(`${days} days · ${gymName}`, () => {
        for (const minutes of [30, 45, 60, 75, 90] as const) {
          for (const goal of GOALS) {
            for (const experience of LEVELS) {
              for (const age of AGES) {
                const r = generateProgramWithReport(profile({ goal, experience, birthYear: 2026 - age }), preferences({ daysPerWeek: days, sessionMinutes: minutes }), equipment, { now: NOW, id: "m" });
                check(`${days}d ${minutes}m ${goal} ${experience} ${age}y ${gymName}`, r, minutes);
              }
            }
          }
        }
      });
    }
  }
});

describe("audit matrix: lifter preferences (2/3/4 days × split × rep range × superset style × emphasis)", () => {
  const splits: NonNullable<Preferences["split"]>[] = ["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"];
  for (const days of [2, 3, 4] as const) {
    for (const split of splits) {
      it(`${days} days · ${split}`, () => {
        for (const repRange of ["4-6", "7-12", "8-15"] as const) {
          for (const supersetStyle of ["none", "some", "mostly"] as const) {
            for (const emphasis of ["strength", "hypertrophy"] as const) {
              for (const minutes of [45, 60, 75] as const) {
                for (const [gymName, equipment] of Object.entries(GYMS)) {
                  const r = generateProgramWithReport(
                    profile({ goal: emphasis === "strength" ? "increase_strength" : "build_muscle", experience: "intermediate", birthYear: 1986 }),
                    preferences({ daysPerWeek: days, sessionMinutes: minutes, split, repRange, supersetStyle, emphasis }),
                    equipment,
                    { now: NOW, id: "p" },
                  );
                  check(`${days}d ${split} ${repRange} ${supersetStyle} ${emphasis} ${minutes}m ${gymName}`, r, minutes);
                }
              }
            }
          }
        }
      });
    }
  }
});
