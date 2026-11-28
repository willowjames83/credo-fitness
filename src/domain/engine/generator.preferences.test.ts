/**
 * Lifter preferences matrix (PROGRAMMING.md "Lifter preferences"): 2/3/4 days × every split ×
 * every superset style × strength/hypertrophy × every session length, with the rep range and the
 * equipment rotating. Every plan passes its own audit, never runs long and is short only when it
 * says so; at 45 minutes and up on 3–4 days, 90% of muscle rows sit inside their band.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import { checkPlan, newTally } from "../testing/plan-checks";
import type { Equipment, Preferences } from "../types";
import { generateProgramWithReport } from "./generator";

const NOW = new Date(2026, 10, 2).getTime();
const GYMS: Array<[string, readonly Equipment[]]> = [
  ["full", ALL_EQUIPMENT],
  ["dumbbells", EQUIPMENT_PRESETS.dumbbells_home],
];
const RANGES = ["4-6", "7-12", "8-15"] as const;

describe("audit matrix: lifter preferences (2/3/4 days × split × superset style × emphasis × minutes)", () => {
  const tally = newTally();
  const splits: NonNullable<Preferences["split"]>[] = ["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"];
  for (const days of [2, 3, 4] as const) {
    for (const split of splits) {
      it(`${days} days · ${split}`, () => {
        let k = 0;
        for (const supersetStyle of ["none", "some", "mostly"] as const) {
          for (const emphasis of ["strength", "hypertrophy"] as const) {
            for (const minutes of [30, 45, 60, 75, 90] as const) {
              for (const [gymName, equipment] of GYMS) {
                const repRange = RANGES[k++ % RANGES.length]!;
                const r = generateProgramWithReport(
                  profile({ goal: emphasis === "strength" ? "increase_strength" : "build_muscle", experience: "intermediate", birthYear: 1986 }),
                  preferences({ daysPerWeek: days, sessionMinutes: minutes, split, repRange, supersetStyle, emphasis }),
                  equipment,
                  { now: NOW, id: "p" },
                );
                checkPlan(`${days}d ${split} ${repRange} ${supersetStyle} ${emphasis} ${minutes}m ${gymName}`, r, minutes, minutes >= 45 && days >= 3 ? tally : undefined, { days, style: supersetStyle, emphasis });
              }
            }
          }
        }
      });
    }
  }

  it("keeps at least 90% of muscle rows inside their band (45 min+, 3–4 days)", () => {
    expect(tally.inBand / tally.cells).toBeGreaterThanOrEqual(0.9);
  });
});
