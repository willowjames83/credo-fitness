/**
 * Superset pairing (PROGRAMMING.md "Lifter preferences").
 *
 *  - "none": straight sets.
 *  - "some": antagonist accessories only (push/pull, biceps/triceps), never squats or hinges, the
 *    first two compounds stay straight. Rest 60 s after each round.
 *  - "mostly": after the primer the whole day is organised as A1/A2, B1/B2… pairs.
 *
 * Pairing rules ("mostly"):
 *  - Prefer antagonists — horizontal push + horizontal pull, vertical push + vertical pull,
 *    quads + hamstrings, biceps + triceps — then non-competing upper + lower pairs.
 *  - Never pair two exercises that share a primary muscle, two heavily spine-loaded lifts, or
 *    two grip-limited lifts; partners' set counts differ by at most one.
 *  - Prefer pairs practical at one station: a barbell or machine lift with a dumbbell,
 *    bodyweight, band or cable move.
 *  - With a strength emphasis the first main lift stays as straight sets with full rest. Other
 *    main lifts may pair only with a low-fatigue, non-competing movement (accessory or core, or
 *    an upper/lower opposite that is not spine-loaded).
 *  - Primer and power work stay straight (power must be fresh).
 *  - An odd exercise left over stays straight, or joins the previous pair as a tri-set when it is
 *    a small isolation or core move that conflicts with neither partner.
 *  - Rest: 30 s between partners (time model), then 60 s after an accessory round, 75 s after a
 *    compound round and 90 s when a main lift is in the pair (120 s with a strength emphasis).
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import type { ExerciseDefinition, ExerciseRole, ProgramExercise, SupersetStyle, TrainingEmphasis } from "../types";
import { bodyHalf, inferRole, isAxiallyLoaded, isGripLimited, planeOf, stationOf } from "./roles";

/** Effective superset style: `supersetStyle` wins; else `enableSupersets` true ≈ "some". */
export function supersetStyleOf(prefs: { supersetStyle?: SupersetStyle | null; enableSupersets?: boolean }): SupersetStyle {
  if (prefs.supersetStyle) return prefs.supersetStyle;
  return prefs.enableSupersets ? "some" : "none";
}

interface Item {
  pe: ProgramExercise;
  def: ExerciseDefinition;
  role: ExerciseRole;
  index: number;
}

function sharesPrimary(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  return a.primaryMuscles.some((m) => b.primaryMuscles.includes(m));
}

function dominant(def: ExerciseDefinition): "quads" | "hams" | null {
  const p = def.primaryMuscles;
  if (p.includes("quads") && !p.includes("hamstrings")) return "quads";
  if (p.includes("hamstrings") || (def.pattern === "hinge" && p.includes("glutes"))) return "hams";
  return null;
}

/** Can a and b be done back to back? */
export function compatiblePartners(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  if (a.id === b.id || sharesPrimary(a, b)) return false;
  if (isAxiallyLoaded(a) && isAxiallyLoaded(b)) return false;
  if (isGripLimited(a) && isGripLimited(b)) return false;
  return true;
}

/** Higher is a better pair. */
export function pairScore(a: ExerciseDefinition, b: ExerciseDefinition): number {
  let s = 0;
  const pa = planeOf(a);
  const pb = planeOf(b);
  const planes = new Set([pa, pb]);
  if (planes.has("push_horizontal") && planes.has("pull_horizontal")) s += 9;
  else if (planes.has("push_vertical") && planes.has("pull_vertical")) s += 9;
  else if ((planes.has("push_horizontal") && planes.has("pull_vertical")) || (planes.has("push_vertical") && planes.has("pull_horizontal"))) s += 4;
  const da = dominant(a);
  const db = dominant(b);
  if (da && db && da !== db) s += 6;
  const arms = new Set([...a.primaryMuscles, ...b.primaryMuscles]);
  if (arms.has("biceps") && arms.has("triceps") && a.pattern === "isolation" && b.pattern === "isolation") s += 7;
  const ha = bodyHalf(a);
  const hb = bodyHalf(b);
  if ((ha === "upper" && hb === "lower") || (ha === "lower" && hb === "upper")) s += 4;
  if (ha === "core" || hb === "core") s += 2;
  const sa = stationOf(a);
  const sb = stationOf(b);
  const heavyStation = (x: string) => x === "barbell" || x === "machine";
  if (heavyStation(sa) !== heavyStation(sb)) s += 2;
  if (sa === "barbell" && sb === "barbell") s -= 2;
  if (sa === "machine" && sb === "machine") s -= 1;
  return s;
}

function lowFatigue(it: Item): boolean {
  return it.role === "accessory" || it.role === "core" || (!it.def.compound && it.def.pattern !== "carry");
}

function partnerForMainOk(main: Item, other: Item): boolean {
  if (lowFatigue(other)) return true;
  if (isAxiallyLoaded(other.def)) return false;
  // A main press with its antagonist pull (or the reverse) is the classic pairing.
  const pm = planeOf(main.def);
  const po = planeOf(other.def);
  if (pm && po && other.role !== "main" && pm.split("_")[0] !== po.split("_")[0]) return true;
  const hm = bodyHalf(main.def);
  const ho = bodyHalf(other.def);
  return other.role !== "main" && hm !== ho && ho !== "core";
}

function restFor(items: Item[], emphasis: TrainingEmphasis): number {
  if (items.some((i) => i.role === "main")) return emphasis === "strength" ? 120 : 90;
  if (items.some((i) => i.def.compound && i.role === "secondary")) return 75;
  return 60;
}

/**
 * Pair a day's exercises in place (sets `supersetGroup` and round rest). Returns the exercises
 * in session order with partners adjacent.
 */
export function applySupersetStyle(
  exercises: ProgramExercise[],
  style: SupersetStyle,
  opts: { emphasis?: TrainingEmphasis; custom?: CustomLookup; prefix?: string } = {},
): ProgramExercise[] {
  for (const e of exercises) e.supersetGroup = null;
  if (style === "none") return exercises;
  if (style === "some") {
    applyAntagonistAccessories(exercises, opts.custom);
    return groupSupersets(exercises);
  }
  const emphasis = opts.emphasis ?? "balanced";
  const items: Item[] = exercises
    .map((pe, index) => ({ pe, def: getExercise(pe.exerciseId, opts.custom)!, role: pe.role ?? inferRole(exercises, index, opts.custom), index }))
    .filter((x) => !!x.def);
  const firstMain = items.find((i) => i.role === "main");
  const pairable = items.filter(
    (i) => i.role !== "primer" && i.role !== "power" && !(emphasis === "strength" && i === firstMain),
  );
  // Greedy maximum-weight matching: the best-scoring valid pair first, then the next, …
  const taken = new Set<Item>();
  const groups: Item[][] = [];
  const candidates: Array<{ a: Item; b: Item; score: number }> = [];
  for (const a of pairable) {
    for (const b of pairable) {
      if (b.index <= a.index) continue;
      if (Math.abs(a.pe.sets - b.pe.sets) > 1) continue;
      if (!compatiblePartners(a.def, b.def)) continue;
      if (a.role === "main" && !partnerForMainOk(a, b)) continue;
      if (b.role === "main" && !partnerForMainOk(b, a)) continue;
      // Two main lifts are never paired; keep partners near each other in the session.
      if (a.role === "main" && b.role === "main") continue;
      candidates.push({ a, b, score: pairScore(a.def, b.def) - 0.15 * (b.index - a.index) });
    }
  }
  candidates.sort((x, y) => y.score - x.score || x.a.index - y.a.index || x.b.index - y.b.index);
  for (const c of candidates) {
    if (taken.has(c.a) || taken.has(c.b)) continue;
    taken.add(c.a);
    taken.add(c.b);
    groups.push([c.a, c.b]);
  }
  // Second pass: partners two sets apart pair up after the smaller one gains a set (so a whole
  // session can be paired); never changes a main lift.
  for (const a of pairable) {
    if (taken.has(a)) continue;
    let best: { b: Item; score: number } | null = null;
    for (const b of pairable) {
      if (b === a || taken.has(b) || Math.abs(a.pe.sets - b.pe.sets) !== 2) continue;
      const small = a.pe.sets < b.pe.sets ? a : b;
      if (small.role === "main" || small.pe.sets >= 4) continue;
      if (!compatiblePartners(a.def, b.def) || (a.role === "main" && b.role === "main")) continue;
      if (a.role === "main" && !partnerForMainOk(a, b)) continue;
      if (b.role === "main" && !partnerForMainOk(b, a)) continue;
      const sc = pairScore(a.def, b.def) - 0.15 * Math.abs(b.index - a.index);
      if (!best || sc > best.score) best = { b, score: sc };
    }
    if (best) {
      const small = a.pe.sets < best.b.pe.sets ? a : best.b;
      small.pe.sets += 1;
      taken.add(a);
      taken.add(best.b);
      groups.push(a.index < best.b.index ? [a, best.b] : [best.b, a]);
    }
  }
  groups.sort((x, y) => Math.min(...x.map((i) => i.index)) - Math.min(...y.map((i) => i.index)));
  // Leftovers: small isolation/core moves may join the last compatible pair as a tri-set.
  for (const it of pairable) {
    if (taken.has(it)) continue;
    const small = it.def.pattern === "core" || (it.def.pattern === "isolation" && !it.def.compound);
    if (!small) continue;
    for (let g = groups.length - 1; g >= 0; g--) {
      const grp = groups[g]!;
      if (grp.length >= 3 || grp.some((m) => m.role === "main")) continue;
      if (grp.every((m) => compatiblePartners(m.def, it.def) && Math.abs(m.pe.sets - it.pe.sets) <= 1)) {
        grp.push(it);
        taken.add(it);
        break;
      }
    }
  }
  const prefix = opts.prefix ?? "";
  groups.forEach((grp, k) => {
    const label = `${prefix}${String.fromCharCode(65 + k)}`;
    const rest = restFor(grp, emphasis);
    for (const m of grp) {
      m.pe.supersetGroup = label;
      m.pe.restS = rest;
    }
  });
  return groupSupersets(exercises);
}

function antagonistKey(def: ExerciseDefinition): "push" | "pull" | "biceps" | "triceps" | null {
  if (def.pattern === "isolation" && def.primaryMuscles.includes("biceps")) return "biceps";
  if (def.primaryMuscles.includes("triceps") && (def.pattern === "isolation" || def.pattern === "push") && !def.primaryMuscles.includes("chest")) return "triceps";
  if (def.pattern === "push") return "push";
  if (def.pattern === "pull") return "pull";
  return null;
}

/** "some": pair antagonists among non-main work (never squats/hinges), set counts within one. */
function applyAntagonistAccessories(exercises: ProgramExercise[], custom?: CustomLookup): void {
  const pairs: Array<["push", "pull"] | ["biceps", "triceps"]> = [
    ["push", "pull"],
    ["biceps", "triceps"],
    ["push", "pull"],
  ];
  const taken = new Set<number>();
  let label = 0;
  let start = exercises.length;
  let compounds = 0;
  for (let i = 0; i < exercises.length; i++) {
    const d = getExercise(exercises[i]!.exerciseId, custom);
    if (d?.compound && d.pattern !== "core" && exercises[i]!.role !== "primer") compounds++;
    if (compounds >= 2) {
      start = i + 1;
      break;
    }
  }
  for (const [a, b] of pairs) {
    let ia = -1;
    let ib = -1;
    for (let i = start; i < exercises.length; i++) {
      if (taken.has(i)) continue;
      const d = getExercise(exercises[i]!.exerciseId, custom);
      if (!d || d.pattern === "squat" || d.pattern === "hinge" || exercises[i]!.role === "main") continue;
      const k = antagonistKey(d);
      if (k === a && ia < 0) ia = i;
      else if (k === b && ib < 0) ib = i;
    }
    if (ia < 0 || ib < 0) continue;
    const ea = exercises[ia]!;
    const eb = exercises[ib]!;
    if (Math.abs(ea.sets - eb.sets) > 1) continue;
    const da = getExercise(ea.exerciseId, custom)!;
    const db = getExercise(eb.exerciseId, custom)!;
    if (!compatiblePartners(da, db)) continue;
    const g = String.fromCharCode(65 + label++);
    ea.supersetGroup = g;
    eb.supersetGroup = g;
    ea.restS = 60;
    eb.restS = 60;
    taken.add(ia);
    taken.add(ib);
  }
}

/** Make superset members adjacent, keeping the position of the first member. */
export function groupSupersets(exercises: ProgramExercise[]): ProgramExercise[] {
  const out: ProgramExercise[] = [];
  const placed = new Set<ProgramExercise>();
  for (const e of exercises) {
    if (placed.has(e)) continue;
    out.push(e);
    placed.add(e);
    if (e.supersetGroup) {
      for (const f of exercises) {
        if (!placed.has(f) && f.supersetGroup === e.supersetGroup) {
          out.push(f);
          placed.add(f);
        }
      }
    }
  }
  return out;
}
