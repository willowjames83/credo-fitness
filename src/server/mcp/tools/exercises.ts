import { z } from "zod";
import {
  ALL_EQUIPMENT,
  ALL_MUSCLE_GROUPS,
  ALL_PATTERNS,
  alternativesFor,
  avoidedIds,
  bestE1rm,
  liftMeasure,
  exerciseNote,
  exerciseUsage,
  favoriteIds,
  isLive,
  searchExercises,
  similarExercises,
  type Equipment,
  type ExerciseDefinition,
  type MovementPattern,
  type MuscleGroup,
  type UserData,
} from "@/domain";
import { defineTool } from "./define";
import { cursorInput, iso, limitInput, mass, page, requireExercise, unitInput } from "../format";

export const muscleInput = z.enum(ALL_MUSCLE_GROUPS as [MuscleGroup, ...MuscleGroup[]]);
export const equipmentInput = z.enum(ALL_EQUIPMENT as [Equipment, ...Equipment[]]);
export const patternInput = z.enum(ALL_PATTERNS as [MovementPattern, ...MovementPattern[]]);

export function activeEquipment(data: UserData): readonly Equipment[] | null {
  const gym = data.gymProfiles.find((g) => isLive(g) && g.id === data.preferences?.activeGymProfileId) ?? data.gymProfiles.find(isLive);
  return gym?.equipment ?? null;
}

function brief(e: ExerciseDefinition, favs: Set<string>, avoid: Set<string>) {
  return {
    id: e.id,
    name: e.name,
    pattern: e.pattern,
    primaryMuscles: e.primaryMuscles,
    equipment: e.equipment,
    tracking: e.tracking,
    difficulty: e.difficulty,
    compound: e.compound,
    favorite: favs.has(e.id),
    avoided: avoid.has(e.id),
  };
}

export const searchExercisesTool = defineTool({
  name: "search_exercises",
  title: "Search exercises",
  description:
    "Search Credo's exercise library (230+ built-in plus the user's custom exercises) by name or alias and filter by muscle, " +
    "equipment, movement pattern, the active gym's equipment, or favourites. Each result says whether the user marked it a favourite " +
    "or 'don't recommend'. Use the returned ids in other tools.",
  kind: "read",
  input: {
    query: z.string().max(100).optional().describe("Name or alias, e.g. \"romanian deadlift\" or \"rdl\"."),
    muscle: muscleInput.optional().describe("Primary muscle trained."),
    include_secondary: z.boolean().optional().describe("Also match secondary muscles (default false)."),
    equipment: equipmentInput.optional().describe("Only exercises that use this equipment."),
    pattern: patternInput.optional().describe("Movement pattern."),
    at_my_gym: z.boolean().optional().describe("Only exercises possible with the active gym's equipment."),
    favorites_only: z.boolean().optional().describe("Only the user's favourites."),
    limit: limitInput(50, 15),
    cursor: cursorInput,
  },
  output: { exercises: z.array(z.looseObject({ id: z.string(), name: z.string() })), total: z.number(), nextCursor: z.string().nullable() },
  async run(args, ctx) {
    const data = await ctx.data();
    const favs = new Set(favoriteIds(data));
    const avoid = new Set(avoidedIds(data));
    let hits = searchExercises({
      query: args.query,
      muscle: args.muscle ?? null,
      includeSecondary: args.include_secondary,
      uses: args.equipment ?? null,
      pattern: args.pattern ?? null,
      equipment: args.at_my_gym ? activeEquipment(data) : null,
      custom: data.customExercises,
    });
    if (args.favorites_only) hits = hits.filter((e) => favs.has(e.id));
    if (!args.query) {
      // Without a text query, favourites first, then most used.
      const usage = exerciseUsage(data.workouts, ctx.now);
      hits = [...hits].sort(
        (a, b) => Number(favs.has(b.id)) - Number(favs.has(a.id)) || (usage.get(b.id)?.sessions ?? 0) - (usage.get(a.id)?.sessions ?? 0),
      );
    }
    const p = page(hits, args.cursor, args.limit ?? 15);
    const exercises = p.items.map((e) => brief(e, favs, avoid));
    const text = exercises.length
      ? exercises
          .map((e) => `${e.id} — ${e.name} (${e.pattern}; ${e.primaryMuscles.join(", ")}; ${e.equipment.join(", ") || "bodyweight"})${e.favorite ? " ♥" : ""}${e.avoided ? " [don't recommend]" : ""}`)
          .join("\n") + (p.nextCursor ? `\n… ${p.total - Number(p.nextCursor)} more (cursor ${p.nextCursor})` : "")
      : "No exercises match. Try fewer filters or another name.";
    return { structured: { exercises, total: p.total, nextCursor: p.nextCursor }, text };
  },
});

export const getExerciseTool = defineTool({
  name: "get_exercise",
  title: "Exercise detail",
  description:
    "One exercise: muscles, equipment, tracking mode, coaching cues, common mistakes, the user's note and favourite / don't-recommend " +
    "state, their best estimated 1RM and last session, alternatives available at their gym (favourites first) and similar exercises.",
  kind: "read",
  input: { exercise_id: z.string().min(1).max(128).describe("Exercise id, e.g. goblet_squat."), unit: unitInput },
  output: { exercise: z.looseObject({ id: z.string(), name: z.string() }), alternatives: z.array(z.looseObject({ id: z.string() })), similar: z.array(z.looseObject({ id: z.string() })) },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const def = requireExercise(args.exercise_id, data.customExercises);
    const favs = new Set(favoriteIds(data));
    const avoid = new Set(avoidedIds(data));
    const equipment = activeEquipment(data) ?? undefined;
    const alternatives = alternativesFor(def, {
      equipment,
      favorites: [...favs],
      avoid: [...avoid],
      custom: data.customExercises,
      limit: 6,
    }).map((e) => brief(e, favs, avoid));
    const similar = similarExercises(def, 6, data.customExercises).map((e) => brief(e, favs, avoid));
    // An e1RM only for loaded compound lifts (`liftMeasure`), as in the app.
    const best = liftMeasure(def) === "e1rm" ? bestE1rm(data.workouts, def.id, { asOf: ctx.now, benchmarks: data.benchmarkResults }) : null;
    const usage = exerciseUsage(data.workouts, ctx.now).get(def.id);
    const exercise = {
      ...brief(def, favs, avoid),
      secondaryMuscles: def.secondaryMuscles,
      perSide: def.perSide,
      staple: def.staple ?? false,
      defaults: def.defaults,
      cues: def.cues,
      mistakes: def.mistakes ?? [],
      videoUrl: def.videoUrl ?? null,
      custom: !!data.customExercises.find((c) => c.id === def.id || c.definition.id === def.id),
      note: exerciseNote(data, def.id),
      bestE1rm: best && best.e1rmKg > 0 ? mass(best.e1rmKg, unit) : null,
      sessionsLogged: usage?.sessions ?? 0,
      lastUsedAt: iso(usage?.lastUsedAt ?? null),
      unit,
    };
    const text = [
      `${def.name} (${def.id}) — ${def.pattern}, ${def.primaryMuscles.join(", ")}${def.secondaryMuscles.length ? ` (+ ${def.secondaryMuscles.join(", ")})` : ""}; ${def.equipment.join(", ") || "bodyweight"}; tracked as ${def.tracking.replace("_", " ")}${def.perSide ? ", load per side" : ""}.`,
      exercise.favorite ? "Favourite." : exercise.avoided ? "Marked don't recommend." : null,
      exercise.note ? `Note: ${exercise.note}` : null,
      `Cues: ${def.cues.join(" · ")}`,
      exercise.mistakes.length ? `Mistakes: ${exercise.mistakes.join(" · ")}` : null,
      exercise.bestE1rm ? `Best e1RM ${exercise.bestE1rm} ${unit}; ${exercise.sessionsLogged} sessions.` : `${exercise.sessionsLogged} sessions logged.`,
      alternatives.length ? `Alternatives: ${alternatives.map((a) => `${a.name} (${a.id})`).join(", ")}` : null,
    ].filter(Boolean);
    return { structured: { exercise, alternatives, similar }, text: text.join("\n") };
  },
});

export const EXERCISE_TOOLS = [searchExercisesTool, getExerciseTool];
