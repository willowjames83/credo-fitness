import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getExercise, type WorkoutExercise } from "@/domain";
import manifest from "../../scripts/photos/photos.json";
import { EXERCISE_PHOTO, PHOTOS, exercisePhoto, programPhoto, sessionLead, sessionPhoto, workoutPhoto } from "./movement-photos";

const DIR = join(__dirname, "../assets/photos");
const ex = (...ids: string[]) => ids.map((exerciseId) => ({ exerciseId }));

describe("movement photos", () => {
  it("maps only exercises that exist in the catalogue", () => {
    for (const id of Object.keys(EXERCISE_PHOTO)) expect(getExercise(id), id).toBeDefined();
  });

  it("has a full photo and a thumbnail for every entry, and no orphan files", () => {
    const slugs = Object.keys(PHOTOS);
    for (const s of slugs) for (const f of [`${s}.webp`, `${s}-thumb.webp`]) expect(existsSync(join(DIR, f)), f).toBe(true);
    expect(readdirSync(DIR)).toHaveLength(slugs.length * 2);
  });

  it("is generated from photos.json, with each exercise on one photo only", () => {
    const listed = Object.entries(manifest).flatMap(([slug, p]) => p.exercises.map((id) => [id, slug]));
    expect(new Set(listed.map(([id]) => id)).size).toBe(listed.length);
    expect(EXERCISE_PHOTO).toEqual(Object.fromEntries(listed));
    expect(Object.keys(PHOTOS)).toEqual(Object.keys(manifest));
  });

  it("describes every photo and keeps its focus in range", () => {
    for (const p of Object.values(PHOTOS)) {
      expect(p.alt.length).toBeGreaterThan(10);
      expect(p.focusY).toBeGreaterThanOrEqual(0);
      expect(p.focusY).toBeLessThanOrEqual(100);
    }
  });

  it("a session beside others takes a photo that is not already shown, while it has one", () => {
    const day = ex("back_squat", "bench_press", "plank");
    const first = sessionLead(day)!;
    expect(first.exerciseId).toBe("back_squat");
    const second = sessionLead(day, undefined, new Set([first.photo]))!;
    expect(second.exerciseId).toBe("bench_press");
    // Every one of its photos is taken: repeat its own lead rather than show none.
    expect(sessionLead(ex("back_squat"), undefined, new Set([first.photo]))).toEqual(first);
    expect(sessionLead(ex("custom_lift"))).toBeNull();
  });

  it("returns null for an exercise without its own photo", () => {
    expect(exercisePhoto("custom_lift")).toBeNull();
    expect(exercisePhoto("constructor")).toBeNull();
  });

  it("leads a session with its first compound lift that has a photo", () => {
    expect(sessionPhoto(ex("side_plank", "custom_lift", "goblet_squat", "deadlift"))).toBe(PHOTOS["goblet-squat"]);
    expect(sessionPhoto(ex("side_plank"))).toBe(PHOTOS["side-plank"]);
    expect(sessionPhoto(ex("custom_lift"))).toBeNull();
    expect(sessionPhoto([])).toBeNull();
  });

  it("leads a program with its first day's lift, and moves on when a day has no photo", () => {
    expect(programPhoto({ days: [{ exercises: ex("deadlift") }, { exercises: ex("goblet_squat") }] })).toBe(PHOTOS.deadlift);
    expect(programPhoto({ days: [{ exercises: ex("custom_lift") }, { exercises: ex("goblet_squat") }] })).toBe(PHOTOS["goblet-squat"]);
    expect(programPhoto({ days: [] })).toBeNull();
  });

  it("shows only a lift that was done after a workout", () => {
    const done = (exerciseId: string, completed: boolean, skipped = false) =>
      ({ exerciseId, skipped, sets: [{ kind: "working", completedAt: completed ? 1 : null, reps: 5, massKg: 50 }] }) as unknown as WorkoutExercise;
    const exercises = [done("deadlift", false), done("goblet_squat", true, true), done("bench_press", true)];
    expect(workoutPhoto({ exercises })).toBe(PHOTOS["bench-press"]);
    expect(workoutPhoto({ exercises: [done("deadlift", false)] })).toBeNull();
  });
});
