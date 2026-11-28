import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  PROGRAM_TEMPLATES,
  buildWorkout,
  estimateDurationMin,
  isLive,
  nextSession,
  describeProgression,
  rirPhrase,
  type MassUnit,
  type Program,
  type WorkoutExercise,
  type UserData,
} from "@/domain";
import { defineTool } from "./define";
import { VOLUME_TOOLS } from "./volume";
import { exerciseName, iso, mass, unitInput } from "../format";

/** The working sets of a built exercise as targets ("top" for a top set, "backoff" after it). */
function workingTargets(e: WorkoutExercise, unit: MassUnit) {
  const working = e.sets.filter((s) => s.kind === "working");
  const topSet = e.progression === "top_set" && working.length > 1;
  return working.map((s, i) => ({
    kind: topSet ? (i === 0 ? "top" : "backoff") : "straight",
    weight: s.massKg > 0 ? mass(s.massKg, unit) : null,
    target: s.targetReps ?? s.reps ?? s.durationS ?? s.distanceM ?? null,
    targetRir: s.targetRir ?? null,
    effort: s.targetRir != null ? rirPhrase(s.targetRir) : null,
  }));
}

function dayJson(day: Program["days"][number], data: UserData) {
  return {
    id: day.id,
    label: day.label,
    focus: day.focus,
    estimatedMinutes: estimateDurationMin(day.exercises, data.customExercises),
    exercises: day.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: exerciseName(e.exerciseId, data.customExercises),
      sets: e.sets,
      repMin: e.repMin,
      repMax: e.repMax,
      restS: e.restS,
      supersetGroup: e.supersetGroup ?? null,
      notes: e.notes ?? null,
      role: e.role ?? null,
      progression: e.progression ?? null,
    })),
  };
}

export const getProgram = defineTool({
  name: "get_program",
  title: "Active program and next session",
  description:
    "The active training program: its days, where the user is (week, next day, deload week or not), and the next session " +
    "as Credo would build it today — exercises after rotation, favourites and equipment swaps, with recommended working weights, " +
    "warm-up sets and the reason for each weight. Returns null when no program is active (see list_programs, set_active_program).",
  kind: "read",
  input: { unit: unitInput },
  output: {
    program: z.looseObject({ id: z.string() }).nullable(),
    state: z.looseObject({}).nullable(),
    nextSession: z.looseObject({}).nullable(),
    unit: z.string(),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const next = nextSession(data, ctx.now);
    if (!next) {
      return {
        structured: { program: null, state: null, nextSession: null, unit },
        text: "No active program. list_programs shows the user's programs and the library; set_active_program starts one.",
      };
    }
    const workout = buildWorkout(data, {
      programDay: next.day,
      program: next.program,
      week: next.week,
      isDeload: next.isDeload,
      now: ctx.now,
      newId: () => randomUUID(),
    });
    const session = {
      dayId: next.day.id,
      label: workout.name,
      week: next.week,
      isDeload: next.isDeload,
      block: next.deload.blockWeeks > 0 ? { weekInBlock: next.deload.weekInBlock, blockWeeks: next.deload.blockWeeks, weeksUntilDeload: next.deload.weeksUntilDeload, detail: next.deload.detail } : null,
      effortStandard: "Working sets at 1–2 reps in reserve (targetRir per set); deload weeks 4+.",
      estimatedMinutes: estimateDurationMin(workout.exercises, data.customExercises),
      exercises: workout.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        name: exerciseName(e.exerciseId, data.customExercises),
        target: e.target,
        recommendedWeight: e.recommendedKg == null ? null : mass(e.recommendedKg, unit),
        rationale: e.rationale ?? null,
        warmupSets: e.sets.filter((s) => s.kind === "warmup").map((s) => ({ weight: mass(s.massKg, unit), reps: s.reps ?? null })),
        role: e.role ?? null,
        progression: e.progression ?? null,
        progressionDescription: e.progression ? describeProgression(e.progression) : null,
        // Per-set targets: load, target reps (seconds for holds, metres for carries) and reps in reserve.
        workingSets: workingTargets(e, unit),
        supersetGroup: e.supersetGroup ?? null,
        notes: e.notes ?? null,
      })),
    };
    const p = next.program;
    const program = {
      id: p.id,
      name: p.name,
      summary: p.summary,
      source: p.source,
      goal: p.goal,
      difficulty: p.difficulty,
      daysPerWeek: p.daysPerWeek,
      progression: p.progression,
      blockWeeks: p.blockWeeks,
      days: p.days.map((d) => dayJson(d, data)),
    };
    const state = {
      week: next.week,
      nextDayIndex: next.dayIndex,
      startedAt: iso(data.programState?.startedAt),
    };
    const text = [
      `${p.name} — week ${next.week}${next.isDeload ? " (deload)" : ""}, next: ${next.day.label} (~${session.estimatedMinutes} min)`,
      ...session.exercises.map(
        (e) =>
          `- ${e.name}: ${e.target.sets} × ${e.target.repMin}${e.target.repMax !== e.target.repMin ? `–${e.target.repMax}` : ""}` +
          (e.recommendedWeight ? ` @ ${e.recommendedWeight} ${unit}` : "") +
          (e.warmupSets.length ? ` (warm-up ${e.warmupSets.map((s) => `${s.weight}×${s.reps}`).join(", ")})` : "") +
          (e.workingSets.length ? ` [${e.workingSets.map((s) => `${s.kind === "top" ? "top " : ""}${s.weight ? `${s.weight}×` : ""}${s.target}${s.targetRir != null ? ` @${s.targetRir} RIR` : ""}`).join(", ")}]` : "") +
          (e.rationale ? ` — ${e.rationale}` : ""),
      ),
    ];
    return { structured: { program, state, nextSession: session, unit }, text: text.join("\n") };
  },
});

export const listPrograms = defineTool({
  name: "list_programs",
  title: "List programs",
  description:
    "The user's own programs (marking the active one) and the built-in library templates. Pass a program id or a library template id " +
    "to set_active_program to start it.",
  kind: "read",
  input: {},
  output: { programs: z.array(z.looseObject({ id: z.string() })), library: z.array(z.looseObject({ id: z.string() })), activeProgramId: z.string().nullable() },
  async run(_args, ctx) {
    const data = await ctx.data();
    const activeId = data.programState?.activeProgramId ?? null;
    const programs = data.programs
      .filter(isLive)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        summary: p.summary,
        source: p.source,
        libraryId: p.libraryId ?? null,
        goal: p.goal,
        difficulty: p.difficulty,
        daysPerWeek: p.daysPerWeek,
        dayLabels: p.days.map((d) => d.label),
        active: p.id === activeId,
        updatedAt: iso(p.updatedAt),
      }));
    const library = PROGRAM_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      summary: t.summary,
      goal: t.goal,
      difficulty: t.difficulty,
      daysPerWeek: t.daysPerWeek,
      blockWeeks: t.blockWeeks,
    }));
    const text = [
      programs.length ? "Your programs:" : "No programs of your own yet.",
      ...programs.map((p) => `- ${p.name} (${p.id})${p.active ? " — ACTIVE" : ""}: ${p.daysPerWeek} days, ${p.source}`),
      "Library:",
      ...library.map((t) => `- ${t.name} (${t.id}): ${t.daysPerWeek} days, ${t.difficulty} — ${t.summary}`),
    ];
    return { structured: { programs, library, activeProgramId: activeId }, text: text.join("\n") };
  },
});

export const PROGRAM_READ_TOOLS = [getProgram, listPrograms, ...VOLUME_TOOLS];
