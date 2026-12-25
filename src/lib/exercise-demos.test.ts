import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getExercise } from "@/domain";
import manifest from "../../scripts/demos/demos.json";
import { DEMO_DATA, EXERCISE_DEMO, exerciseDemo } from "./exercise-demos";

const PUBLIC = join(__dirname, "../../public");
const DATA = join(PUBLIC, DEMO_DATA);

describe("exercise demos", () => {
  it("maps only exercises that exist in the catalogue", () => {
    for (const id of Object.keys(EXERCISE_DEMO)) expect(getExercise(id), id).toBeDefined();
  });

  it("is generated from demos.json", () => {
    const built = Object.entries(EXERCISE_DEMO).map(([id, { clip, body }]) => [id, { clip, body }]);
    expect(Object.fromEntries(built)).toEqual(manifest);
  });

  it("has every file each demo loads, and no orphan files", () => {
    const needed = new Set(["skins/female.webp", "skins/male.webp"]);
    for (const { clip, body } of Object.values(EXERCISE_DEMO)) {
      const file = `clips/${clip}-${body}.bin`;
      needed.add(file);
      const bytes = readFileSync(join(DATA, file));
      const header = JSON.parse(bytes.subarray(8, bytes.readUInt32LE(4)).toString("utf8"));
      const parts = [header.prop, header.stationary, ...(header.pieces ?? []).map((p: unknown[]) => p[0]), ...(header.rigid ?? [])];
      for (const path of [`rigs/${header.rig}`, ...parts.filter(Boolean).map((name) => `equipment/${name}`)]) {
        needed.add(`${path}.json`).add(`${path}.bin`);
      }
    }
    const present = readdirSync(DATA, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).slice(DATA.length + 1));
    expect(present.sort()).toEqual([...needed].sort());
  });

  it("ships the licences with the files", () => {
    for (const f of ["LICENSE.txt", "LICENSE-gym-machines.txt"]) expect(existsSync(join(PUBLIC, "demos", f)), f).toBe(true);
  });

  it("returns null for an exercise without its own demo", () => {
    expect(exerciseDemo("custom_lift")).toBeNull();
    expect(exerciseDemo("constructor")).toBeNull();
  });
});
