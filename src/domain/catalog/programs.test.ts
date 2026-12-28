import { describe, expect, it } from "vitest";
import { isMetcon, stationsTrained } from "../engine/metcon";
import { auditProgram } from "../engine/volume";
import { ALL_EQUIPMENT, getExercise } from "./exercises";
import { PROGRAM_ALIASES, PROGRAM_TEMPLATES, getProgramTemplate, instantiateProgram } from "./programs";

describe("library programs", () => {
  it("keeps the six iOS template ids and adds the minimum-dose, upper/lower hypertrophy and race plans", () => {
    expect(PROGRAM_TEMPLATES.map((p) => p.id)).toEqual([
      "longevity_foundations_3day",
      "attia_strength_4day",
      "huberman_weekly_5day",
      "starting_strength_3day",
      "simple_sinister_6day",
      "strength_4day",
      "minimum_dose_2day",
      "upper_lower_hypertrophy_4day",
      "race_strength_3day",
    ]);
    for (const [from, to] of Object.entries(PROGRAM_ALIASES)) expect(getProgramTemplate(from)!.id).toBe(to);
  });

  it("uses descriptive names, never people or products", () => {
    for (const p of PROGRAM_TEMPLATES) {
      expect(p.name, p.id).not.toMatch(/Attia|Huberman|Rippetoe|Starting Strength|Simple & Sinister|Pavel|Dan John|McGill Protocol|HYROX/);
      expect(`${p.summary} ${p.description}`, p.id).not.toMatch(/Attia|Huberman|Rippetoe|Pavel|Tsatsouline|Galpin|Dan John/);
    }
  });

  it("passes the plan audit with roles and progression modes on every exercise", () => {
    for (const p of PROGRAM_TEMPLATES) {
      const audit = auditProgram(p, { goal: p.goal, experience: p.difficulty, equipment: ALL_EQUIPMENT });
      expect(audit.errors.map((e) => e.message), p.id).toEqual([]);
      expect(p.blockWeeks, p.id).toBe(6);
      for (const d of p.days) for (const e of d.exercises) {
        expect(e.role, `${d.id}/${e.exerciseId}`).toBeTruthy();
        expect(e.progression, `${d.id}/${e.exerciseId}`).toBeTruthy();
      }
    }
  });

  it("is coherent: one day per training day, known exercises, sane targets", () => {
    for (const p of PROGRAM_TEMPLATES) {
      expect(p.days.length, p.id).toBe(p.daysPerWeek);
      expect(new Set(p.days.map((d) => d.id)).size, p.id).toBe(p.days.length);
      expect(p.summary.length).toBeGreaterThan(20);
      expect(p.blockWeeks).toBeGreaterThanOrEqual(0);
      for (const d of p.days) {
        expect(d.exercises.length, d.id).toBeGreaterThan(0);
        expect(d.focus.length, d.id).toBeGreaterThan(0);
        for (const e of d.exercises) {
          const def = getExercise(e.exerciseId);
          expect(def, `${d.id}/${e.exerciseId}`).toBeDefined();
          expect(e.sets).toBeGreaterThan(0);
          expect(e.repMax).toBeGreaterThanOrEqual(e.repMin);
          if (def!.tracking === "carry") expect(e.repMin, "carries are metres").toBeGreaterThanOrEqual(20);
        }
        // Superset groups always pair at least two exercises.
        const groups = d.exercises.map((e) => e.supersetGroup).filter(Boolean);
        for (const g of new Set(groups)) expect(groups.filter((x) => x === g).length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("fixes Simple & Sinister to six real sessions", () => {
    const sns = getProgramTemplate("simple_sinister_6day")!;
    expect(sns.daysPerWeek).toBe(6);
    expect(sns.days).toHaveLength(6);
    expect(sns.days.map((d) => d.label)).toEqual([
      "Swings & Get-Ups",
      "Easy Practice",
      "Swings & Get-Ups",
      "Easy Practice",
      "Swings & Get-Ups",
      "Easy Practice",
    ]);
  });

  it("trains all eight race stations in the HYROX plan, with a 1 km run opening every metcon round", () => {
    const p = getProgramTemplate("race_strength_3day")!;
    expect(stationsTrained(p)).toHaveLength(8);
    const block = p.days[1]!.exercises.filter(isMetcon);
    expect(block[0]).toMatchObject({ exerciseId: "run", repMin: 1000, repMax: 1000 });
    for (const d of p.days) {
      const m = d.exercises.filter(isMetcon);
      expect(new Set(m.map((e) => `${e.sets}/${e.restS}/${e.supersetGroup}`)).size, d.id).toBe(1);
    }
  });

  it("keeps the longevity staples in Longevity Foundations", () => {
    const lf = getProgramTemplate("longevity_foundations_3day")!;
    for (const d of lf.days) {
      const ids = d.exercises.map((e) => e.exerciseId);
      expect(ids.slice(0, 3)).toEqual(["bird_dog", "mcgill_curlup", "side_plank"]);
      expect(ids[ids.length - 1]).toBe("farmer_carry");
    }
  });
});

describe("instantiateProgram", () => {
  it("creates a library-sourced Program with namespaced day ids", () => {
    const t = getProgramTemplate("attia_strength_4day")!;
    const p = instantiateProgram(t, 1000, { id: "prog-1" });
    expect(p.id).toBe("prog-1");
    expect(p.source).toBe("library");
    expect(p.libraryId).toBe("attia_strength_4day");
    expect(p.createdAt).toBe(1000);
    expect(p.updatedAt).toBe(1000);
    expect(p.days[0]!.id).toBe("prog-1:attia_upper_a");
    expect(p.blockWeeks).toBe(6);
    // Deep copy: mutating the instance leaves the template untouched.
    p.days[0]!.exercises[0]!.sets = 99;
    expect(t.days[0]!.exercises[0]!.sets).toBe(2);
    expect(instantiateProgram(t, 5).id).toBe("attia_strength_4day-5");
  });
});
