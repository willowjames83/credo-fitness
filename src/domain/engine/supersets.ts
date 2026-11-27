/**
 * Superset pairing (PROGRAMMING.md "Lifter preferences").
 *
 *  - "none": straight sets.
 *  - "some": antagonist accessories only (push/pull, biceps/triceps), never squats or hinges, the
 *    first two compounds stay straight; a carry may take a core or small isolation finisher.
 *    Rest 60 s after each round.
 *  - "mostly": after the primer the whole day is organised as A1/A2, B1/B2… pairs.
 *
 * Pairing rules ("mostly"):
 *  - Prefer antagonists — horizontal push + horizontal pull, vertical push + vertical pull,
 *    quads + hamstrings, biceps + triceps — then non-competing upper + lower pairs.
 *  - Never pair two exercises that share a primary muscle, two heavily spine-loaded lifts, or
 *    two grip-limited lifts.
 *  - Never let a partner degrade a heavy lift: no core or carry work alongside a free-weight
 *    squat or hinge (it pre-fatigues the brace), no grip work alongside a hinge held in the hands
 *    (a Pallof press with the leg press is fine, with the deadlift it is not).
 *  - One station: partners must be practical without walking the gym (`stationsCompatible`: a
 *    barbell, machine or cable station plus portable dumbbell, kettlebell, band or bodyweight
 *    work, or two cable moves; never two barbells, two machines or a bar and a machine).
 *  - With a strength emphasis the first main lift stays as straight sets with full rest. Other
 *    main lifts may pair only with a low-fatigue, non-competing movement (accessory or core, or
 *    an upper/lower opposite that is not spine-loaded).
 *  - Primer and power work stay straight (power must be fresh).
 *  - An odd exercise left over stays straight, or joins a pair of small moves as a tri-set when
 *    it is a small isolation or core move that conflicts with neither partner. A compound with
 *    two isolations is only formed when time requires it (`allowCompoundTriSets`).
 *  - Partners two sets apart pair only after the smaller gains a set, unless the caller manages
 *    set counts itself (`growPartners: false`, the generator, which keeps them inside the bands).
 *  - Blocks run in role order and the day never ends on a main lift, a heavy squat or hinge, or
 *    power work: the last block is the lower-skill work.
 *  - Rest: 30 s between partners (time model), then 60 s after an accessory round, 75 s after a
 *    compound round and 90 s when a main lift is in the pair (120 s with a strength emphasis).
 */
import { getExercise, type CustomLookup } from "../catalog/exercises";
import type { ExerciseDefinition, ExerciseRole, ProgramExercise, SupersetStyle, TrainingEmphasis } from "../types";
import { bodyHalf, countsAsPull, inferRole, isAxiallyLoaded, isGripLimited, planeOf, roleRank, stationOf } from "./roles";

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

const HAND_LOADS = new Set(["barbell", "dumbbell", "kettlebell", "trap_bar"]);

/** A free-weight squat or hinge loaded through the trunk: it needs a fresh brace. */
export function needsBrace(def: ExerciseDefinition): boolean {
  return (
    (def.pattern === "squat" || def.pattern === "hinge") &&
    def.compound &&
    def.tracking === "weight_reps" &&
    !def.equipment.includes("machine") &&
    def.equipment.some((e) => HAND_LOADS.has(e)) &&
    def.id !== "hip_thrust"
  );
}

/** A hinge held in the hands (deadlift family, RDLs, swings): it needs a fresh grip. */
export function needsGrip(def: ExerciseDefinition): boolean {
  return needsBrace(def) && def.pattern === "hinge";
}

/** Work that tires the grip: grip-limited lifts, forearm work, loaded curls and pulls with forearm involvement. */
export function taxesGrip(def: ExerciseDefinition): boolean {
  if (isGripLimited(def) || (def.tags ?? []).includes("grip") || def.primaryMuscles.includes("forearms")) return true;
  return def.tracking === "weight_reps" && def.secondaryMuscles.includes("forearms") && (def.pattern === "pull" || def.pattern === "isolation");
}

/** Work that tires the trunk's brace: core exercises and carries. */
export function taxesBrace(def: ExerciseDefinition): boolean {
  return def.pattern === "core" || def.pattern === "carry";
}

/** Would doing `partner` between sets of `lift` degrade the lift (pre-fatigued brace or grip)? */
export function degradesLift(lift: ExerciseDefinition, partner: ExerciseDefinition): boolean {
  if (needsBrace(lift) && taxesBrace(partner)) return true;
  if (needsGrip(lift) && taxesGrip(partner)) return true;
  return false;
}

/**
 * Can both be done from one place? A barbell, machine or cable station pairs with portable work
 * (dumbbells, kettlebells, bands, medicine ball, bodyweight or a pull-up bar); two cable moves
 * share a cable stack. Two barbells, two machines, or a bar with a machine or cable mean walking
 * between stations and losing them at a busy gym.
 */
export function stationsCompatible(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  const sa = stationOf(a);
  const sb = stationOf(b);
  if (sa === "free" || sb === "free" || sa === "floor" || sb === "floor") return true;
  return sa === "cable" && sb === "cable";
}

/** Can a and b be done back to back? */
export function compatiblePartners(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  if (a.id === b.id || sharesPrimary(a, b)) return false;
  if (isAxiallyLoaded(a) && isAxiallyLoaded(b)) return false;
  if (isGripLimited(a) && isGripLimited(b)) return false;
  if (degradesLift(a, b) || degradesLift(b, a)) return false;
  return true;
}

/** `compatiblePartners` plus one station — the rule for "mostly". */
export function goodPair(a: ExerciseDefinition, b: ExerciseDefinition): boolean {
  return compatiblePartners(a, b) && stationsCompatible(a, b);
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
  // A carry with a small finisher (calves, raises, core) ends the day in one block.
  if ((a.pattern === "carry") !== (b.pattern === "carry") && !(a.compound && b.compound)) s += 2;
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

export interface SupersetOptions {
  emphasis?: TrainingEmphasis;
  custom?: CustomLookup;
  prefix?: string;
  /** Let a compound pair take a third, isolation member (only when time requires it). Default false. */
  allowCompoundTriSets?: boolean;
  /**
   * Partners two sets apart: true (default) gives the smaller a set so they pair; false pairs them
   * as they are (the caller keeps set counts inside the volume bands).
   */
  growPartners?: boolean;
}

/** Small isolation or core move — the only kind that joins a pair as a third member. */
function smallMove(def: ExerciseDefinition): boolean {
  return def.pattern === "core" || (def.pattern === "isolation" && !def.compound);
}

/** Heavy or skilled work that must not close a session. */
function heavyBlockMember(it: Item): boolean {
  return it.role === "main" || it.role === "power" || it.role === "primer" || needsBrace(it.def);
}

/**
 * Pair a day's exercises in place (sets `supersetGroup` and round rest). Returns the exercises
 * in session order with partners adjacent.
 */
export function applySupersetStyle(exercises: ProgramExercise[], style: SupersetStyle, opts: SupersetOptions = {}): ProgramExercise[] {
  for (const e of exercises) e.supersetGroup = null;
  if (style === "none") return exercises;
  if (style === "some") {
    applyAntagonistAccessories(exercises, opts.custom);
    return groupSupersets(exercises);
  }
  const emphasis = opts.emphasis ?? "balanced";
  const grow = opts.growPartners ?? true;
  const items: Item[] = exercises
    .map((pe, index) => ({ pe, def: getExercise(pe.exerciseId, opts.custom)!, role: pe.role ?? inferRole(exercises, index, opts.custom), index }))
    .filter((x) => !!x.def);
  const firstMain = items.find((i) => i.role === "main");
  const pairable = items.filter((i) => i.role !== "primer" && i.role !== "power" && !(emphasis === "strength" && i === firstMain));
  const valid = (a: Item, b: Item) => {
    if (!goodPair(a.def, b.def)) return false;
    // Two main lifts are never paired.
    if (a.role === "main" && b.role === "main") return false;
    if (a.role === "main" && !partnerForMainOk(a, b)) return false;
    if (b.role === "main" && !partnerForMainOk(b, a)) return false;
    return true;
  };
  // Greedy maximum-weight matching: the best-scoring valid pair first, then the next, …
  const taken = new Set<Item>();
  const groups: Item[][] = [];
  const candidates: Array<{ a: Item; b: Item; score: number }> = [];
  for (const a of pairable) {
    for (const b of pairable) {
      if (b.index <= a.index) continue;
      if (Math.abs(a.pe.sets - b.pe.sets) > 1) continue;
      if (!valid(a, b)) continue;
      // Keep partners near each other in the session.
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
  // Second pass: partners two sets apart (the smaller gains a set when `growPartners`); never
  // changes a main lift.
  for (const a of pairable) {
    if (taken.has(a)) continue;
    let best: { b: Item; score: number } | null = null;
    for (const b of pairable) {
      if (b === a || taken.has(b) || Math.abs(a.pe.sets - b.pe.sets) !== 2) continue;
      const small = a.pe.sets < b.pe.sets ? a : b;
      if (grow && (small.role === "main" || small.pe.sets >= 4)) continue;
      if (!valid(a, b)) continue;
      const sc = pairScore(a.def, b.def) - 0.15 * Math.abs(b.index - a.index);
      if (!best || sc > best.score) best = { b, score: sc };
    }
    if (best) {
      if (grow) {
        const small = a.pe.sets < best.b.pe.sets ? a : best.b;
        small.pe.sets += 1;
      }
      taken.add(a);
      taken.add(best.b);
      groups.push(a.index < best.b.index ? [a, best.b] : [best.b, a]);
    }
  }
  groups.sort((x, y) => Math.min(...x.map((i) => i.index)) - Math.min(...y.map((i) => i.index)));
  // Leftovers: small isolation/core moves may join a compatible pair of small moves as a tri-set
  // (or any non-main pair when time requires it).
  for (const it of pairable) {
    if (taken.has(it) || !smallMove(it.def)) continue;
    for (let g = groups.length - 1; g >= 0; g--) {
      const grp = groups[g]!;
      if (grp.length >= 3 || grp.some((m) => m.role === "main")) continue;
      if (!opts.allowCompoundTriSets && grp.some((m) => !smallMove(m.def))) continue;
      if (grp.every((m) => valid(m, it) && Math.abs(m.pe.sets - it.pe.sets) <= 1)) {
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
  return orderBlocks(groupSupersets(exercises), items);
}

/**
 * Blocks (straight exercises and superset groups) in role order — the earliest role in each
 * block decides — keeping the given order within a role, and never ending the day on heavy or
 * skilled work when a lighter block exists.
 */
function orderBlocks(exercises: ProgramExercise[], items: Item[]): ProgramExercise[] {
  const itemOf = new Map(items.map((i) => [i.pe, i]));
  const blocks: ProgramExercise[][] = [];
  for (const e of exercises) {
    const last = blocks[blocks.length - 1];
    if (e.supersetGroup && last && last[0]!.supersetGroup === e.supersetGroup) last.push(e);
    else blocks.push([e]);
  }
  const rank = (b: ProgramExercise[]) => Math.min(...b.map((e) => roleRank(itemOf.get(e)?.role ?? "accessory")));
  const ordered = blocks.map((b, k) => ({ b, k })).sort((x, y) => rank(x.b) - rank(y.b) || x.k - y.k).map((x) => x.b);
  const heavy = (b: ProgramExercise[]) => b.some((e) => {
    const it = itemOf.get(e);
    return it ? heavyBlockMember(it) : false;
  });
  if (ordered.length > 1 && heavy(ordered[ordered.length - 1]!)) {
    for (let k = ordered.length - 2; k >= 0; k--) {
      if (!heavy(ordered[k]!) && rank(ordered[k]!) >= roleRank("secondary")) {
        const [light] = ordered.splice(k, 1);
        ordered.push(light!);
        break;
      }
    }
  }
  return ordered.flat();
}

function antagonistKey(def: ExerciseDefinition): "push" | "pull" | "biceps" | "triceps" | null {
  if (def.pattern === "isolation" && def.primaryMuscles.includes("biceps")) return "biceps";
  if (def.primaryMuscles.includes("triceps") && (def.pattern === "isolation" || def.pattern === "push") && !def.primaryMuscles.includes("chest")) return "triceps";
  if (def.pattern === "push") return "push";
  if (def.pattern === "pull") return "pull";
  // Flies press; rear-delt flies and Y raises pull (the posterior shoulder against the anterior).
  if (def.pattern === "isolation" && def.primaryMuscles[0] === "chest") return "push";
  if (countsAsPull(def)) return "pull";
  return null;
}

/**
 * "some": pair antagonists among non-main work (never squats/hinges), set counts within one;
 * then a carry may take a core or small isolation finisher.
 */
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
  const pair = (ia: number, ib: number) => {
    const g = String.fromCharCode(65 + label++);
    for (const i of [ia, ib]) {
      exercises[i]!.supersetGroup = g;
      exercises[i]!.restS = 60;
      taken.add(i);
    }
  };
  for (const [a, b] of pairs) {
    // The first antagonist pair (in session order) within one set of each other that can share a round.
    const of = (key: string) =>
      exercises
        .map((e, i) => ({ e, i, d: getExercise(e.exerciseId, custom) }))
        .filter((x) => x.i >= start && !taken.has(x.i) && x.d && x.d.pattern !== "squat" && x.d.pattern !== "hinge" && x.e.role !== "main" && antagonistKey(x.d) === key);
    let found: [number, number] | null = null;
    for (const x of of(a)) {
      for (const y of of(b)) {
        if (Math.abs(x.e.sets - y.e.sets) <= 1 && compatiblePartners(x.d!, y.d!)) {
          found = [x.i, y.i];
          break;
        }
      }
      if (found) break;
    }
    if (found) pair(found[0], found[1]);
  }
  // A carry finisher: carry + an unpaired small move that does not tire the grip.
  const ic = exercises.findIndex((e, i) => !taken.has(i) && getExercise(e.exerciseId, custom)?.pattern === "carry");
  if (ic >= 0) {
    const dc = getExercise(exercises[ic]!.exerciseId, custom)!;
    const ifin = exercises.findIndex((e, i) => {
      if (taken.has(i) || i === ic || e.role === "primer" || e.role === "power" || e.role === "main") return false;
      const d = getExercise(e.exerciseId, custom);
      return !!d && smallMove(d) && !taxesGrip(d) && compatiblePartners(dc, d) && Math.abs(e.sets - exercises[ic]!.sets) <= 1;
    });
    if (ifin >= 0) pair(Math.min(ic, ifin), Math.max(ic, ifin));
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
