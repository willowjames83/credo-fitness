/**
 * Shared assertions and the audit matrix for the generator (PROGRAMMING.md §4). Test-only.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS } from "../catalog/exercises";
import { generateProgramWithReport, type GenerationReport } from "../engine/generator";
import { MIN_EFFECTIVE_SETS } from "../engine/volume";
import type { Equipment, ExperienceLevel, Preferences, TrainingGoal } from "../types";
import { preferences, profile } from "./fixtures";

/** In-band tally across a matrix. */
export interface BandTally {
  cells: number;
  inBand: number;
}

export const newTally = (): BandTally => ({ cells: 0, inBand: 0 });

/**
 * A generated plan is audit-clean, never runs long, is short only when it says so, and names a
 * minimum-dose plan in its summary. With a tally (45 min+, 3–4 days) its muscle rows are counted
 * for the in-band share, and none may sit more than 15% over its band top or under the 4-set
 * floor.
 */
export function checkPlan(label: string, r: GenerationReport, minutes: number, tally?: BandTally): void {
  expect(r.audit.errors.map((e) => e.message), label).toEqual([]);
  for (const m of r.dayMinutes) expect(m, `${label}: ${r.dayMinutes.join(",")} min`).toBeLessThanOrEqual(minutes * 1.1);
  const short = r.dayMinutes.some((m) => m < minutes * 0.9);
  expect(r.shortDays, `${label}: ${r.dayMinutes.join(",")} min — a short day must be flagged`).toBe(short);
  if (short) expect(r.program.summary, label).toContain("finish under");
  if (r.minimumDose) expect(r.program.summary, label).toContain("minimum-dose plan");
  for (const d of r.program.days)
    for (const e of d.exercises) {
      expect(e.role, `${label} ${e.exerciseId}`).toBeTruthy();
      expect(e.progression, `${label} ${e.exerciseId}`).toBeTruthy();
    }
  if (!tally) return;
  for (const row of r.audit.volume) {
    if (row.status === "excluded") continue;
    tally.cells++;
    if (row.status === "in") tally.inBand++;
    expect(row.sets, `${label}: ${row.muscle} ${row.sets} against a top of ${row.max}`).toBeLessThanOrEqual(row.max * 1.15 + 1e-9);
    expect(row.sets, `${label}: ${row.muscle} under the ${MIN_EFFECTIVE_SETS}-set floor`).toBeGreaterThanOrEqual(MIN_EFFECTIVE_SETS);
  }
}

const NOW = new Date(2026, 10, 2).getTime();
const GOALS: TrainingGoal[] = ["longevity", "build_muscle", "increase_strength", "get_lean", "general_fitness"];
const LEVELS: ExperienceLevel[] = ["beginner", "intermediate", "advanced"];
const GYMS: Record<string, readonly Equipment[]> = { full: ALL_EQUIPMENT, dumbbells: EQUIPMENT_PRESETS.dumbbells_home, bodyweight: EQUIPMENT_PRESETS.bodyweight_only };
const AGES = [30, 55, 65];
const SPLITS: NonNullable<Preferences["split"]>[] = ["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"];
const STYLES: NonNullable<Preferences["supersetStyle"]>[] = ["none", "some", "mostly"];

/**
 * The audit matrix: days × 30–90 minutes × five goals × three experience levels × three
 * equipment presets × three ages, with the split and the superset style rotating through the
 * cells so every combination is covered without the full product (the preferences matrix runs
 * the full split × style × rep range product).
 *
 * Time (hard, every day count): no day over +10%; a day under −10% only as a flagged short day
 * (the volume bands are full). Volume (hard, 45 min+ at 3–4 days): no muscle 15% over its band
 * top or under the 4-set floor, and at least 90% of muscle rows inside their band.
 */
export function auditMatrix(dayCounts: ReadonlyArray<2 | 3 | 4 | 5 | 6>): void {
  describe(`audit matrix (${dayCounts.join("/")} days): minutes × goals × experience × equipment × age, split and superset style rotating`, () => {
    const tally = newTally();
    for (const days of dayCounts) {
      for (const [gymName, equipment] of Object.entries(GYMS)) {
        for (const minutes of [30, 45, 60, 75, 90] as const) {
          it(`${days} days · ${gymName} · ${minutes} min`, () => {
            let k = 0;
            for (const goal of GOALS) {
              for (const experience of LEVELS) {
                for (const age of AGES) {
                  k++;
                  const split = SPLITS[(k + days) % SPLITS.length]!;
                  const supersetStyle = STYLES[(k + Math.floor(k / SPLITS.length) + minutes) % STYLES.length]!;
                  const r = generateProgramWithReport(profile({ goal, experience, birthYear: 2026 - age }), preferences({ daysPerWeek: days, sessionMinutes: minutes, split, supersetStyle }), equipment, { now: NOW, id: "m" });
                  const label = `${days}d ${minutes}m ${goal} ${experience} ${age}y ${gymName} ${split} ${supersetStyle}`;
                  checkPlan(label, r, minutes, minutes >= 45 && days >= 3 && days <= 4 ? tally : undefined);
                }
              }
            }
          });
        }
      }
    }
    if (dayCounts.some((d) => d === 3 || d === 4)) {
      it("keeps at least 90% of muscle rows inside their band (45 min+, 3–4 days)", () => {
        expect(tally.cells).toBeGreaterThan(2000);
        expect(tally.inBand / tally.cells).toBeGreaterThanOrEqual(0.9);
      });
    }
  });
}
