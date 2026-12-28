import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise, isAvailable } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import type { Equipment, ExperienceLevel, MetconRun, Preferences, RaceSessions } from "../types";
import { generateProgramWithReport } from "./generator";
import {
  METCON_GROUP,
  MIN_ROUNDS,
  RACE_STATIONS,
  buildFinisher,
  buildMetcon,
  editDayExercise,
  isMetcon,
  maxRounds,
  metconNote,
  metconSwaps,
  metconTarget,
  pickMoves,
  raceWeek,
  runFor,
  stationMove,
  stationUse,
  stationsTrained,
  type CanDo,
} from "./metcon";
import { estimateSessionMinutes } from "./time";

const has = (equipment: readonly Equipment[]): CanDo => (d) => isAvailable(d, equipment);
const FULL = has(ALL_EQUIPMENT);
const DUMBBELLS = has(EQUIPMENT_PRESETS.dumbbells_home);
const BODYWEIGHT = has(EQUIPMENT_PRESETS.bodyweight_only);
const station = (id: string) => RACE_STATIONS.find((s) => s.id === id)!;
const def = (id: string) => getExercise(id)!;

describe("race stations", () => {
  it("lists the eight stations with exercises the catalogue has", () => {
    expect(RACE_STATIONS).toHaveLength(8);
    for (const s of RACE_STATIONS) {
      expect(s.own, s.id).toBeGreaterThan(0);
      for (const o of s.options) expect(getExercise(o.id), `${s.id}/${o.id}`).toBeDefined();
    }
  });

  it("uses the station itself where the gym has it, else the closest stand-in", () => {
    expect(stationMove(station("sled_push"), FULL)).toMatchObject({ def: { id: "sled_push" }, standIn: false });
    expect(stationMove(station("sled_push"), DUMBBELLS)).toMatchObject({ def: { id: "goblet_squat" }, standIn: true });
    expect(stationMove(station("sled_push"), () => false)).toBeNull();
  });

  it("picks one leg, one grip and one engine movement, in race order, least used first", () => {
    const first = pickMoves(3, FULL, new Map());
    expect(new Set(first.map((m) => m.station.kind)).size).toBe(3);
    const order = first.map((m) => RACE_STATIONS.indexOf(m.station));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const next = pickMoves(3, FULL, new Map(first.map((m) => [m.station.id, 1])));
    expect(next.some((m) => first.some((f) => f.station.id === m.station.id))).toBe(false);
  });
});

describe("buildMetcon", () => {
  const base = { minutes: 40, runM: 1000, experience: "intermediate" as const, canDo: FULL };

  it("is one superset with equal rounds, the run first", () => {
    const { exercises } = buildMetcon({ ...base, used: new Map() });
    expect(exercises[0]).toMatchObject({ exerciseId: "run", repMin: 1000, repMax: 1000 });
    expect(exercises.length).toBeGreaterThanOrEqual(3);
    expect(exercises.length).toBeLessThanOrEqual(4);
    expect(new Set(exercises.map((e) => `${e.sets}|${e.restS}|${e.supersetGroup}|${e.role}`)).size).toBe(1);
    expect(exercises[0]!.supersetGroup).toBe(METCON_GROUP);
  });

  it("fits the minutes, with more rounds of a shorter run", () => {
    const km = buildMetcon({ ...base, used: new Map() }).exercises;
    const half = buildMetcon({ ...base, runM: 500, used: new Map() }).exercises;
    const none = buildMetcon({ ...base, runM: 0, used: new Map() }).exercises;
    expect(half[0]).toMatchObject({ exerciseId: "run", repMin: 500 });
    expect(none.some((e) => e.exerciseId === "run")).toBe(false);
    expect(half[0]!.sets).toBeGreaterThan(km[0]!.sets);
    for (const b of [km, half]) expect(Math.abs(estimateSessionMinutes(b) - 40)).toBeLessThanOrEqual(5);
  });

  it("keeps rounds between the minimum and the lifter's maximum", () => {
    for (const experience of ["beginner", "advanced"] as const)
      for (const runM of [0, 500, 1000])
        for (const minutes of [20, 30, 45, 60, 90]) {
          const sets = buildMetcon({ minutes, runM, experience, canDo: BODYWEIGHT, used: new Map() }).exercises[0]!.sets;
          expect(sets).toBeGreaterThanOrEqual(MIN_ROUNDS);
          expect(sets).toBeLessThanOrEqual(maxRounds(experience, runM));
        }
  });

  it("goes round the stations across a week", () => {
    const used = new Map();
    const a = buildMetcon({ ...base, used });
    const b = buildMetcon({ ...base, used });
    expect(a.moves.some((m) => b.moves.some((n) => n.station.id === m.station.id))).toBe(false);
  });

  it("runs on an erg when running is out, and has no run when nothing is left", () => {
    expect(runFor((d) => d.id !== "run")!.id).toBe("row_erg");
    expect(runFor((d) => d.pattern !== "cardio")).toBeNull();
    expect(buildMetcon({ ...base, canDo: () => false, used: new Map() }).exercises).toEqual([]);
  });

  it("closes a strength day with two stations and no run", () => {
    const { exercises } = buildFinisher({ minutes: 10, experience: "intermediate", canDo: FULL, used: new Map() });
    expect(exercises).toHaveLength(2);
    expect(exercises.every((e) => e.exerciseId !== "run" && isMetcon(e))).toBe(true);
  });
});

describe("taking a movement's place", () => {
  it("offers the station's own options, and the ergs for a run", () => {
    expect(metconSwaps("run", FULL).map((d) => d.id)).toEqual(["row_erg", "ski_erg"]);
    expect(metconSwaps("sled_push", DUMBBELLS)[0]!.id).toBe("goblet_squat");
    expect(metconSwaps("wall_ball", DUMBBELLS)[0]!.id).toBe("db_thruster");
  });

  it("gives the stand-in the station's numbers in its own unit", () => {
    expect(metconTarget(def("goblet_squat"), { exerciseId: "sled_push", repMin: 20, repMax: 30 })).toEqual({ repMin: 12, repMax: 15 });
    expect(metconTarget(def("row_erg"), { exerciseId: "run", repMin: 1000, repMax: 1000 })).toEqual({ repMin: 1000, repMax: 1000 });
    expect(metconTarget(def("row_erg"), { exerciseId: "burpee_broad_jump", repMin: 20, repMax: 30 })).toEqual({ repMin: 250, repMax: 250 });
    expect(metconTarget(def("run"), { exerciseId: "wall_ball", repMin: 15, repMax: 20 })).toEqual({ repMin: 500, repMax: 500 });
  });

  it("says what it stands in for", () => {
    expect(metconNote(def("goblet_squat"), "sled_push")).toBe("Stands in for the sled push (race: 50 m)");
    expect(metconNote(def("sled_push"), "goblet_squat")).toBe("Race station: 50 m");
    expect(metconNote(def("row_erg"), "run")).toMatch(/pace/);
  });

  it("keeps the rounds whole when the plan is edited by hand", () => {
    const day = buildMetcon({ minutes: 30, runM: 1000, experience: "intermediate", canDo: FULL, used: new Map() }).exercises;
    const more = editDayExercise(day, 1, { sets: 6, restS: 45 });
    expect(more.every((e) => e.sets === 6 && e.restS === 45)).toBe(true);
    const lift = { exerciseId: "bench_press", sets: 3, repMin: 5, repMax: 8, restS: 120, supersetGroup: null };
    const joined = editDayExercise([...more, lift], more.length, { supersetGroup: METCON_GROUP });
    expect(joined.at(-1)).toMatchObject({ role: "metcon", sets: 6, restS: 45 });
    const left = editDayExercise(joined, joined.length - 1, { supersetGroup: null });
    expect(left.at(-1)).toMatchObject({ role: null, sets: 6 });
    expect(editDayExercise(left, left.length - 1, { sets: 2 }).slice(0, -1).every((e) => e.sets === 6)).toBe(true);
  });

  it("counts recent stations", () => {
    expect([...stationUse(["wall_ball", "wall_ball", "run", "bench_press"])]).toEqual([["wall_balls", 2]]);
  });
});

describe("raceWeek", () => {
  it("alternates strength and metcon, strength first", () => {
    expect(raceWeek(3).map((d) => d.label)).toEqual(["Strength A", "Metcon", "Strength B"]);
    expect(raceWeek(4).map((d) => d.label)).toEqual(["Strength A", "Metcon A", "Strength B", "Metcon B"]);
    expect(raceWeek(2, "metcon").map((d) => d.label)).toEqual(["Metcon A", "Metcon B"]);
    expect(raceWeek(2, "strength").map((d) => d.kind)).toEqual(["strength", "strength"]);
  });
});

// ───────────────────────────── the generated week ─────────────────────────────

const NOW = new Date(2026, 10, 2).getTime();
const GYMS: Record<string, readonly Equipment[]> = {
  race: EQUIPMENT_PRESETS.race_gym,
  full: EQUIPMENT_PRESETS.full_gym,
  dumbbells: EQUIPMENT_PRESETS.dumbbells_home,
  bodyweight: EQUIPMENT_PRESETS.bodyweight_only,
};
const LEVELS: ExperienceLevel[] = ["beginner", "intermediate", "advanced"];
const SESSIONS: RaceSessions[] = ["mixed", "strength", "metcon"];
const RUNS: MetconRun[] = [1000, 500, 0];

describe("HYROX plans", () => {
  const plan = (p: Partial<Preferences>, equipment: readonly Equipment[], experience: ExperienceLevel = "intermediate", age = 35) =>
    generateProgramWithReport(profile({ goal: "hyrox", experience, birthYear: 2026 - age }), preferences(p), equipment, { now: NOW, id: "h" });

  for (const [gym, equipment] of Object.entries(GYMS)) {
    for (const days of [2, 3, 4] as const) {
      it(`${gym} · ${days} days: every length, level, session type and run is clean and on time`, () => {
        for (const minutes of [30, 45, 60, 75, 90] as const)
          for (const raceSessions of SESSIONS)
            for (const [k, experience] of LEVELS.entries()) {
              const metconRunM = RUNS[(k + minutes / 15) % RUNS.length]!;
              const r = plan({ daysPerWeek: days, sessionMinutes: minutes, raceSessions, metconRunM, supersetStyle: (["none", "some", "mostly"] as const)[k]! }, equipment, experience, [30, 55, 65][k]!);
              const label = `${gym} ${days}d ${minutes}m ${raceSessions} ${metconRunM} ${experience}`;
              expect(r.audit.errors.map((e) => e.message), label).toEqual([]);
              expect(r.program.days, label).toHaveLength(days);
              for (const [i, d] of r.program.days.entries()) {
                const block = d.exercises.filter(isMetcon);
                const metconDay = d.label.startsWith("Metcon");
                expect(r.dayMinutes[i]!, `${label} ${d.label}: ${r.dayMinutes.join("/")}`).toBeLessThanOrEqual(minutes * 1.12);
                expect(block.length, `${label} ${d.label}`).toBeGreaterThanOrEqual(2);
                expect(new Set(block.map((e) => `${e.sets}|${e.supersetGroup}`)).size, `${label} ${d.label}`).toBe(1);
                // The block closes the day, and nothing in it repeats a lift.
                expect(d.exercises.slice(-block.length).every(isMetcon), `${label} ${d.label}`).toBe(true);
                expect(new Set(d.exercises.map((e) => e.exerciseId)).size, `${label} ${d.label}`).toBe(d.exercises.length);
                expect(block[0]!.exerciseId === "run", `${label} ${d.label}`).toBe(metconDay && metconRunM > 0);
                for (const e of d.exercises) expect(isAvailable(def(e.exerciseId), equipment), `${label} ${e.exerciseId}`).toBe(true);
              }
            }
      });
    }
  }

  it("covers most of the eight stations in a mixed three-day week with race kit", () => {
    const r = plan({ daysPerWeek: 3, sessionMinutes: 60 }, EQUIPMENT_PRESETS.race_gym);
    expect(r.program.name).toBe("HYROX · 3 days");
    expect(stationsTrained(r.program).length).toBeGreaterThanOrEqual(6);
    expect(r.program.summary).not.toContain("stands in");
  });

  it("names the stand-ins when kit is missing", () => {
    expect(plan({ daysPerWeek: 3, sessionMinutes: 60 }, EQUIPMENT_PRESETS.dumbbells_home).program.summary).toContain("stands in");
  });

  it("leaves avoided movements and muscles out of the metcon", () => {
    const r = generateProgramWithReport(profile({ goal: "hyrox" }), preferences({ daysPerWeek: 3 }), ALL_EQUIPMENT, { now: NOW, id: "h", exercisePrefs: { favorites: [], avoid: ["run", "wall_ball"], lastUsed: new Map() } });
    const ids = r.program.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
    expect(ids).not.toContain("run");
    expect(ids).not.toContain("wall_ball");
  });
});
