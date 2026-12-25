import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getExercise } from "@/domain";
import { EXERCISE_PHOTO, PHOTOS, exercisePhoto, sessionPhoto } from "./movement-photos";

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

  it("describes every photo and keeps its focus in range", () => {
    for (const p of Object.values(PHOTOS)) {
      expect(p.alt.length).toBeGreaterThan(10);
      expect(p.focusY).toBeGreaterThanOrEqual(0);
      expect(p.focusY).toBeLessThanOrEqual(100);
    }
  });

  it("returns null for an exercise without its own photo", () => {
    expect(exercisePhoto("front_squat")).toBeNull();
    expect(exercisePhoto("constructor")).toBeNull();
  });

  it("leads a session with its first compound lift that has a photo", () => {
    expect(sessionPhoto(ex("side_plank", "front_squat", "goblet_squat", "deadlift"))).toBe(PHOTOS["goblet-squat"]);
    expect(sessionPhoto(ex("side_plank"))).toBe(PHOTOS["side-plank"]);
    expect(sessionPhoto(ex("front_squat"))).toBeNull();
    expect(sessionPhoto([])).toBeNull();
  });
});
