/**
 * Golden plans (PROGRAMMING.md §4): representative generated plans snapshotted in readable form
 * so changes to the generator are visible in review. Update with `vitest -u` after checking the
 * diff makes coaching sense.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import { renderPlan } from "../testing/render-plan";
import type { Equipment, Preferences, Profile } from "../types";
import { generateProgramWithReport } from "./generator";
import { goodPair, needsBrace } from "./supersets";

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
    // Every muscle inside its band (the review found back, glutes, hamstrings and shoulders over, traps under).
    for (const row of r.audit.volume) expect(row.status, `${row.muscle} ${row.sets} (${row.min}–${row.max})`).toBe("in");
    expect(r.audit.balance.filter((b) => b.status !== "pass").map((b) => b.key)).toEqual([]);
  });

  it("the owner's pairs follow the coaching rules", () => {
    const g = GOLDEN[3]!;
    const r = generateProgramWithReport(profile(g.profile), preferences(g.prefs), g.equipment, { now: NOW, id: "golden" });
    let pairs = 0;
    let equal = 0;
    for (const d of r.program.days) {
      const groups = [...new Set(d.exercises.map((e) => e.supersetGroup).filter(Boolean))];
      for (const gid of groups) {
        const members = d.exercises.filter((e) => e.supersetGroup === gid);
        const defs = members.map((e) => getExercise(e.exerciseId)!);
        pairs++;
        if (new Set(members.map((e) => e.sets)).size === 1) equal++;
        for (let a = 0; a < defs.length; a++) for (let b = a + 1; b < defs.length; b++) expect(goodPair(defs[a]!, defs[b]!), `${d.label} ${gid}`).toBe(true);
        // No compound + two isolations.
        if (members.length === 3) expect(defs.filter((x) => x.compound).length, `${d.label} ${gid}`).toBe(0);
      }
      const last = d.exercises[d.exercises.length - 1]!;
      const lastBlock = last.supersetGroup ? d.exercises.filter((e) => e.supersetGroup === last.supersetGroup) : [last];
      for (const e of lastBlock) {
        expect(e.role, `${d.label} ends with ${e.exerciseId}`).not.toBe("main");
        expect(needsBrace(getExercise(e.exerciseId)!), `${d.label} ends with ${e.exerciseId}`).toBe(false);
      }
    }
    // Partners share a set count wherever one more set keeps the muscle in band.
    expect(equal / pairs).toBeGreaterThanOrEqual(0.75);
  });
});
