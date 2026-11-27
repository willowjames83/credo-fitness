import { describe, expect, it } from "vitest";
import { FAVORITE_RATIONALE, generateProgram } from "../engine/generator";
import { FOCUS_GOAL, PLAN_FOCUSES, planCatalogue, planIssues, renderCatalogue, toProgram, unsupportedExercises, type PlanRequest } from "./plan";

const REQUEST: PlanRequest = {
  daysPerWeek: 3,
  sessionMinutes: 60,
  focus: "longevity",
  equipment: ["dumbbell", "kettlebell", "bench", "pull_up_bar"],
  notes: "",
  experience: "intermediate",
  favorites: ["kettlebell_swing"],
  avoided: ["goblet_squat"],
};

const catalogue = planCatalogue(REQUEST.equipment, { favorites: REQUEST.favorites, avoided: REQUEST.avoided });

const ex = (exerciseId: string, over: Record<string, unknown> = {}) => ({
  exerciseId,
  sets: 3,
  repMin: 8,
  repMax: 10,
  restS: 90,
  supersetGroup: null,
  notes: null,
  ...over,
});

function goodPlan() {
  const day = (label: string, extra: ReturnType<typeof ex>[]) => ({
    label,
    focus: ["quads", "back"],
    exercises: [
      ex("bird_dog", { sets: 1, supersetGroup: "primer" }),
      ex("mcgill_curlup", { sets: 1, supersetGroup: "primer" }),
      ex("side_plank", { sets: 1, repMin: 20, repMax: 30, supersetGroup: "primer" }),
      ...extra,
    ],
  });
  return {
    name: "Durable",
    summary: "s",
    description: "d",
    difficulty: "intermediate",
    progression: "double",
    blockWeeks: 4,
    days: [
      day("A", [ex("db_bench_press"), ex("pullup"), ex("bulgarian_split_squat")]),
      day("B", [ex("kettlebell_swing"), ex("db_row"), ex("farmer_carry", { repMin: 40, repMax: 40 })]),
      day("C", [ex("db_rdl"), ex("db_ohp"), ex("db_front_squat"), ex("push_up", { sets: 2 }), ex("chin_up", { sets: 2 })]),
    ],
  };
}

describe("planCatalogue", () => {
  it("keeps only what the gym supports, removes avoided, marks favourites", () => {
    expect(catalogue.every((e) => e.equipment.every((q) => q === "bodyweight" || REQUEST.equipment.includes(q)))).toBe(true);
    expect(catalogue.some((e) => e.id === "goblet_squat")).toBe(false);
    expect(catalogue.some((e) => e.id === "back_squat")).toBe(false);
    expect(catalogue.find((e) => e.id === "kettlebell_swing")?.favorite).toBe(true);
    expect(catalogue.filter((e) => e.mcgill).map((e) => e.id).sort()).toEqual(["bird_dog", "mcgill_curlup", "side_plank"]);
  });

  it("renders favourites first, one line each", () => {
    const text = renderCatalogue(catalogue);
    const lines = text.split("\n");
    expect(lines).toHaveLength(catalogue.length);
    expect(lines[0]).toMatch(/^kettlebell_swing \| .* \| favourite/);
    expect(text).toMatch(/farmer_carry \| Farmer Carry \| carry \| dumbbell \| metres/);
  });
});

describe("toProgram", () => {
  it("builds an ai Program and gives favourites their rationale", () => {
    const { program, dropped } = toProgram(goodPlan(), REQUEST, catalogue, { id: "p1", now: 1000 });
    expect(dropped).toEqual([]);
    expect(program.source).toBe("ai");
    expect(program.goal).toBe("longevity");
    expect(program.daysPerWeek).toBe(3);
    expect(program.days.map((d) => d.id)).toEqual(["p1-d1", "p1-d2", "p1-d3"]);
    const swing = program.days[1]!.exercises.find((e) => e.exerciseId === "kettlebell_swing");
    expect(swing?.rationale).toBe(FAVORITE_RATIONALE);
    expect(program.days[0]!.exercises[0]!.rationale).toBeNull();
  });

  it("drops unknown, unsupported and avoided ids and duplicates", () => {
    const raw = goodPlan();
    raw.days[0]!.exercises.push(ex("made_up_lift"), ex("back_squat"), ex("goblet_squat"), ex("pullup"));
    const { program, dropped } = toProgram(raw, REQUEST, catalogue, { id: "p", now: 0 });
    expect(dropped.sort()).toEqual(["back_squat", "goblet_squat", "made_up_lift"]);
    expect(program.days[0]!.exercises.filter((e) => e.exerciseId === "pullup")).toHaveLength(1);
    expect(unsupportedExercises(program, REQUEST.equipment)).toEqual([]);
  });

  it("clamps silly numbers and cuts extra days", () => {
    const raw = goodPlan();
    raw.days.push(raw.days[0]!);
    raw.days[0]!.exercises[3] = ex("db_bench_press", { sets: 40, repMin: 30, repMax: 2, restS: 9000 });
    const { program } = toProgram(raw, REQUEST, catalogue, { id: "p", now: 0 });
    expect(program.days).toHaveLength(3);
    const e = program.days[0]!.exercises[3]!;
    expect(e.sets).toBe(8);
    expect(e.restS).toBe(300);
    expect(e.repMax).toBeGreaterThanOrEqual(e.repMin);
  });

  it("never throws on garbage", () => {
    const { program } = toProgram("nonsense", REQUEST, catalogue, { id: "p", now: 0 });
    expect(program.days).toEqual([]);
    expect(planIssues(program, REQUEST, catalogue).some((i) => i.code === "day_count")).toBe(true);
  });
});

describe("planIssues", () => {
  it("passes a plan that meets every rule", () => {
    const { program } = toProgram(goodPlan(), REQUEST, catalogue, { id: "p", now: 0 });
    expect(planIssues(program, REQUEST, catalogue).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("flags what the goal's audit requires (carry, bracing core, patterns), the deload and thin days", () => {
    const raw = goodPlan();
    raw.blockWeeks = 0;
    raw.days = raw.days.map((d) => ({ ...d, exercises: d.exercises.filter((e) => !["farmer_carry", "bird_dog", "mcgill_curlup", "side_plank", "pullup", "db_row"].includes(e.exerciseId)) }));
    raw.days[2]!.exercises = raw.days[2]!.exercises.slice(0, 1);
    const { program } = toProgram(raw, REQUEST, catalogue, { id: "p", now: 0 });
    const issues = planIssues(program, REQUEST, catalogue);
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(["audit", "no_deload", "thin_day"]));
    expect(issues.filter((i) => i.code === "audit" && i.severity === "error").map((i) => i.rule)).toEqual(expect.arrayContaining(["carry", "bracing_core", "coverage"]));
  });

  it("asks for a carry and bracing core only where the goal does (one rule set with the engine)", () => {
    const raw = goodPlan();
    raw.days = raw.days.map((d) => ({ ...d, exercises: d.exercises.filter((e) => !["farmer_carry", "bird_dog", "mcgill_curlup", "side_plank"].includes(e.exerciseId)) }));
    const rules = (focus: PlanRequest["focus"]) => {
      const req = { ...REQUEST, focus };
      const { program } = toProgram(raw, req, catalogue, { id: "p", now: 0 });
      return planIssues(program, req, catalogue).filter((i) => i.severity === "error").map((i) => i.rule);
    };
    expect(rules("longevity")).toEqual(expect.arrayContaining(["carry", "bracing_core"]));
    expect(rules("hypertrophy")).not.toContain("carry");
    expect(rules("strength")).not.toContain("bracing_core");
  });

  it("passes every plan the engine builds, for every goal", () => {
    const equipment = ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "kettlebell", "cable", "machine"] as const;
    for (const focus of PLAN_FOCUSES) {
      for (const daysPerWeek of [2, 3, 4] as const) {
        const req: PlanRequest = { ...REQUEST, focus, daysPerWeek, equipment: [...equipment], favorites: [], avoided: [] };
        const cat = planCatalogue(req.equipment);
        const program = generateProgram(
          { experience: "intermediate", goal: FOCUS_GOAL[focus] },
          { daysPerWeek, sessionMinutes: 60, enableSupersets: true, focusMuscles: [], excludeMuscles: [], updatedAt: 0 },
          [...equipment, "bodyweight"],
          { now: 0, id: "e" },
        );
        expect(planIssues(program, req, cat).filter((i) => i.severity === "error"), `${focus} ${daysPerWeek}`).toEqual([]);
      }
    }
  });

  it("flags sessions that don't fit the time", () => {
    const raw = goodPlan();
    for (let i = 0; i < 9; i++) raw.days[0]!.exercises.push(ex(["db_curl", "lateral_raise", "push_up", "chin_up", "db_shrug", "incline_db_press", "hammer_curl", "db_skull_crusher", "dead_bug"][i]!, { sets: 5, restS: 180 }));
    const { program } = toProgram(raw, REQUEST, catalogue, { id: "p", now: 0 });
    expect(planIssues(program, REQUEST, catalogue).map((i) => i.code)).toContain("too_long");
  });

  it("warns when favourites are left out", () => {
    const raw = goodPlan();
    raw.days[1]!.exercises = raw.days[1]!.exercises.filter((e) => e.exerciseId !== "kettlebell_swing");
    raw.days[1]!.exercises.push(ex("db_rdl"));
    const { program } = toProgram(raw, REQUEST, catalogue, { id: "p", now: 0 });
    const issue = planIssues(program, REQUEST, catalogue).find((i) => i.code === "favourites_unused");
    expect(issue?.severity).toBe("warning");
  });
});
