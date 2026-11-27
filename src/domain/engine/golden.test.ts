/**
 * Golden plans (PROGRAMMING.md §4): representative generated plans snapshotted in readable form
 * so changes to the generator are visible in review. Update with `vitest -u` after checking the
 * diff makes coaching sense.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import { renderPlan } from "../testing/render-plan";
import type { Equipment, Preferences, Profile } from "../types";
import { generateProgramWithReport } from "./generator";

const NOW = new Date(2026, 10, 2).getTime();

interface Golden {
  name: string;
  profile: Partial<Profile>;
  prefs: Partial<Preferences>;
  equipment: readonly Equipment[];
}

const age = (a: number) => 2026 - a;

const GOLDEN: Golden[] = [
  { name: "longevity-40-intermediate-3x60-full", profile: { birthYear: age(40), experience: "intermediate", goal: "longevity" }, prefs: { daysPerWeek: 3, sessionMinutes: 60 }, equipment: ALL_EQUIPMENT },
  { name: "muscle-28-intermediate-5x75-full", profile: { birthYear: age(28), experience: "intermediate", goal: "build_muscle" }, prefs: { daysPerWeek: 5, sessionMinutes: 75 }, equipment: ALL_EQUIPMENT },
  { name: "longevity-62-beginner-2x30-dumbbells", profile: { birthYear: age(62), experience: "beginner", goal: "longevity" }, prefs: { daysPerWeek: 2, sessionMinutes: 30 }, equipment: EQUIPMENT_PRESETS.dumbbells_home },
  {
    name: "owner-fullbody-3x60-mostly-supersets-hypertrophy-7-12",
    profile: { birthYear: age(40), experience: "intermediate", goal: "build_muscle" },
    prefs: { daysPerWeek: 3, sessionMinutes: 60, split: "full_body", supersetStyle: "mostly", emphasis: "hypertrophy", repRange: "7-12" },
    equipment: ALL_EQUIPMENT,
  },
  { name: "strength-35-advanced-4x75-upper-lower", profile: { birthYear: age(35), experience: "advanced", goal: "increase_strength" }, prefs: { daysPerWeek: 4, sessionMinutes: 75, split: "upper_lower" }, equipment: ALL_EQUIPMENT },
  { name: "longevity-50-beginner-3x45-bodyweight", profile: { birthYear: age(50), experience: "beginner", goal: "longevity" }, prefs: { daysPerWeek: 3, sessionMinutes: 45 }, equipment: EQUIPMENT_PRESETS.bodyweight_only },
  { name: "muscle-30-intermediate-2x60-push-pull", profile: { birthYear: age(30), experience: "intermediate", goal: "build_muscle" }, prefs: { daysPerWeek: 2, sessionMinutes: 60, split: "push_pull", supersetStyle: "some" }, equipment: ALL_EQUIPMENT },
];

describe("golden plans", () => {
  for (const g of GOLDEN) {
    it(g.name, async () => {
      const p = profile(g.profile);
      const r = generateProgramWithReport(p, preferences(g.prefs), g.equipment, { now: NOW, id: "golden" });
      expect(r.audit.errors).toEqual([]);
      const text = renderPlan(r.program, r.audit, { experience: p.experience, age: 2026 - p.birthYear, report: r });
      await expect(text).toMatchFileSnapshot(`./__golden__/${g.name}.txt`);
    });
  }

  it("the owner's setup is fully paired after the main lifts and inside the time", () => {
    const g = GOLDEN[3]!;
    const r = generateProgramWithReport(profile(g.profile), preferences(g.prefs), g.equipment, { now: NOW, id: "golden" });
    for (const [i, d] of r.program.days.entries()) {
      const paired = d.exercises.filter((e) => e.supersetGroup).length;
      expect(paired / d.exercises.length, d.label).toBeGreaterThanOrEqual(0.7);
      expect(r.dayMinutes[i]!, d.label).toBeLessThanOrEqual(66);
      expect(r.dayMinutes[i]!, d.label).toBeGreaterThanOrEqual(54);
    }
    for (const row of r.audit.volume.filter((x) => ["chest", "back", "shoulders", "quads", "hamstrings", "glutes"].includes(x.muscle))) {
      expect(row.sets, row.muscle).toBeGreaterThanOrEqual(row.min);
    }
  });
});
