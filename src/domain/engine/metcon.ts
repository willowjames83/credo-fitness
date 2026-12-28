/**
 * Metcons and the race week (PROGRAMMING.md §3.9). A metcon is one superset done for time: two or
 * three movements, usually opened by a run, for a number of rounds. The movements are the eight
 * stations of a HYROX race (eight times: a 1 km run, then a station), or the closest thing the
 * lifter's gym has.
 *
 * It is stored as an ordinary superset — consecutive exercises with one `supersetGroup`, the
 * `metcon` role and the same number of sets (the rounds) — so the logger, the time model, the
 * program editor and sharing need nothing new. A strength day ends with the same block without the
 * run (`finisher`). Pure: the generator asks for a block and places it.
 */
import { getExercise } from "../catalog/exercises";
import type { ExerciseDefinition, ExperienceLevel, Id, MetconRun, Program, ProgramExercise, RaceSessions } from "../types";
import { estimateSessionSeconds } from "./time";

export const RACE_SESSIONS: readonly RaceSessions[] = ["mixed", "strength", "metcon"];
export const METCON_RUNS: readonly MetconRun[] = [1000, 500, 0];
export const DEFAULT_RACE_SESSIONS: RaceSessions = "mixed";
export const DEFAULT_METCON_RUN: MetconRun = 1000;

/** The superset group a metcon block uses (one block a day). */
export const METCON_GROUP = "metcon";

export type RaceStationId = "ski_erg" | "sled_push" | "sled_pull" | "burpee_broad_jump" | "row_erg" | "farmers_carry" | "lunges" | "wall_balls";
/**
 * What gives out first at a station. A round never takes two of a kind: two leg movements back to
 * back after a run stall, and two grip movements test the hands instead of the lungs.
 */
type StationKind = "legs" | "grip" | "engine";

interface StationOption {
  id: Id;
  /** Reps, or metres for distances. */
  target: [number, number];
}

export interface RaceStation {
  id: RaceStationId;
  /** As it reads in a sentence. */
  name: string;
  /** What the race asks for. */
  race: string;
  kind: StationKind;
  /** The station itself first, then the closest stand-ins, in order of preference. */
  options: readonly StationOption[];
  /** How many of `options` are the station itself (the rest stand in for it). */
  own: number;
}

const o = (id: Id, min: number, max: number = min): StationOption => ({ id, target: [min, max] });

/** The eight stations, in race order. */
export const RACE_STATIONS: readonly RaceStation[] = [
  { id: "ski_erg", name: "ski erg", race: "1,000 m", kind: "engine", own: 1, options: [o("ski_erg", 250), o("med_ball_slam", 12, 15), o("kettlebell_swing", 15, 20)] },
  { id: "sled_push", name: "sled push", race: "50 m", kind: "legs", own: 1, options: [o("sled_push", 20, 30), o("kb_goblet_squat", 12, 15), o("goblet_squat", 12, 15), o("jump_squat", 10, 15), o("bodyweight_squat", 20, 25)] },
  { id: "sled_pull", name: "sled pull", race: "50 m", kind: "grip", own: 1, options: [o("sled_pull", 20, 30), o("db_bent_over_row", 12, 15), o("kb_row", 10, 12), o("cable_row", 12, 15), o("band_row", 15, 20), o("table_row", 8, 12), o("doorway_row", 10, 15)] },
  { id: "burpee_broad_jump", name: "burpee broad jumps", race: "80 m", kind: "engine", own: 1, options: [o("burpee_broad_jump", 20, 30)] },
  { id: "row_erg", name: "row", race: "1,000 m", kind: "engine", own: 1, options: [o("row_erg", 250), o("kettlebell_swing", 15, 20), o("med_ball_slam", 12, 15)] },
  { id: "farmers_carry", name: "farmers carry", race: "200 m", kind: "grip", own: 3, options: [o("kb_farmer_carry", 40, 50), o("farmer_carry", 40, 50), o("trap_bar_carry", 40, 50), o("bear_crawl", 10, 20)] },
  { id: "lunges", name: "sandbag lunges", race: "100 m", kind: "legs", own: 1, options: [o("walking_lunge", 10, 12), o("reverse_lunge", 10, 12), o("split_squat", 10, 12)] },
  { id: "wall_balls", name: "wall balls", race: "100 reps", kind: "legs", own: 1, options: [o("wall_ball", 15, 20), o("db_thruster", 10, 15), o("bodyweight_squat", 20, 25)] },
];

const STATION = new Map(RACE_STATIONS.map((s) => [s.id, s]));
/** The order a kind's stations are used in across a week (least used first, then this order). */
const DECK: Readonly<Record<StationKind, readonly RaceStationId[]>> = {
  legs: ["wall_balls", "sled_push", "lunges"],
  grip: ["sled_pull", "farmers_carry"],
  engine: ["burpee_broad_jump", "row_erg", "ski_erg"],
};
/** Kinds in a round of two, by turns: legs with an engine station, then legs with a grip one. */
const PAIR_KINDS: ReadonlyArray<readonly StationKind[]> = [
  ["legs", "grip"],
  ["legs", "engine"],
];

/** Runs, and the machines that take the run's place when running is out. */
const RUN_OPTIONS: readonly Id[] = ["run", "row_erg", "ski_erg"];

export interface MetconMove {
  station: RaceStation;
  def: ExerciseDefinition;
  target: [number, number];
  /** Another exercise in the station's place (the gym has no sled). */
  standIn: boolean;
}

/** Whether the lifter can do an exercise: equipment, avoided exercises, muscles left out. */
export type CanDo = (def: ExerciseDefinition) => boolean;

/** What a station becomes in this gym, or null when nothing there comes close. */
export function stationMove(station: RaceStation, canDo: CanDo, taken: ReadonlySet<Id> = new Set()): MetconMove | null {
  for (let i = 0; i < station.options.length; i++) {
    const opt = station.options[i]!;
    const def = getExercise(opt.id);
    if (!def || taken.has(opt.id) || !canDo(def)) continue;
    return { station, def, target: opt.target, standIn: i >= station.own };
  }
  return null;
}

/** How often each station has been used, so a week goes round as many as it can. */
export type StationUse = Map<RaceStationId, number>;

/**
 * The movements of one round, in race order: one per kind for three, legs plus one other for two.
 * The least used stations come first, and a station the gym has beats a stand-in used as often.
 */
export function pickMoves(count: 2 | 3, canDo: CanDo, used: StationUse, turn = 0): MetconMove[] {
  const kinds: readonly StationKind[] = count === 3 ? ["legs", "grip", "engine"] : PAIR_KINDS[turn % PAIR_KINDS.length]!;
  const out: MetconMove[] = [];
  const taken = new Set<Id>();
  const take = (kind: StationKind) => {
    const best = DECK[kind]
      .map((id, order) => ({ move: stationMove(STATION.get(id)!, canDo, taken), uses: used.get(id) ?? 0, order }))
      .filter((c): c is { move: MetconMove; uses: number; order: number } => c.move != null && !out.some((m) => m.station.id === c.move!.station.id))
      .sort((a, b) => a.uses - b.uses || Number(a.move.standIn) - Number(b.move.standIn) || a.order - b.order)[0];
    if (!best) return;
    out.push(best.move);
    taken.add(best.move.def.id);
  };
  for (const k of kinds) take(k);
  // A gym with nothing for one kind (no weights for a row or a carry) fills the round from the others.
  for (const k of ["engine", "grip", "legs"] as const) if (out.length < count) take(k);
  const order = (m: MetconMove) => RACE_STATIONS.indexOf(m.station);
  return out.sort((a, b) => order(a) - order(b));
}

export function countMoves(used: StationUse, moves: readonly MetconMove[]): void {
  for (const m of moves) used.set(m.station.id, (used.get(m.station.id) ?? 0) + 1);
}

/** What opens each round: a run, or an erg when running is out; null when none is possible. */
export function runFor(canDo: CanDo, taken: ReadonlySet<Id> = new Set()): ExerciseDefinition | null {
  for (const id of RUN_OPTIONS) {
    const def = getExercise(id);
    if (def && !taken.has(id) && canDo(def)) return def;
  }
  return null;
}

export interface MetconSpec {
  moves: readonly MetconMove[];
  rounds: number;
  /** Rest after each round, seconds. Movements inside a round follow each other. */
  restS: number;
  run?: ExerciseDefinition | null;
  runM?: number;
}

const RUN_NOTE = "A pace you can repeat every round";
/** "Race station: 100 m", or what a stand-in stands in for. */
function moveNote(m: Pick<MetconMove, "station" | "standIn">): string {
  return m.standIn ? `Stands in for the ${m.station.name} (race: ${m.station.race})` : `Race station: ${m.station.race}`;
}

/** The program exercises of a metcon: one superset, `rounds` sets each, the run first. */
export function metconBlock(spec: MetconSpec): ProgramExercise[] {
  const base = { sets: spec.rounds, restS: spec.restS, supersetGroup: METCON_GROUP, role: "metcon" as const };
  const out: ProgramExercise[] = [];
  if (spec.run && spec.runM) {
    out.push({ ...base, exerciseId: spec.run.id, repMin: spec.runM, repMax: spec.runM, progression: "time_distance", notes: RUN_NOTE });
  }
  for (const m of spec.moves) {
    out.push({
      ...base,
      exerciseId: m.def.id,
      repMin: m.target[0],
      repMax: m.target[1],
      progression: m.def.tracking === "carry" ? "time_distance" : m.def.tracking === "bodyweight_reps" ? "reps_to_load" : "double",
      notes: moveNote(m),
    });
  }
  return out;
}

/** Fewest rounds a metcon is worth. */
export const MIN_ROUNDS = 3;
/** Most rounds: longer rounds (a run each) stop sooner. */
export function maxRounds(experience: ExperienceLevel, runM: number): number {
  return (experience === "beginner" ? 5 : 6) + (runM === 0 ? 2 : 0);
}

/** Minutes of a session its metcon takes; the lifts get the rest. */
export function metconMinutes(sessionMinutes: number): number {
  if (sessionMinutes <= 30) return sessionMinutes;
  if (sessionMinutes <= 45) return 32;
  if (sessionMinutes <= 60) return 40;
  return sessionMinutes <= 75 ? 45 : 52;
}
/** Minutes the race-station finisher of a strength day takes. */
export function finisherMinutes(sessionMinutes: number): number {
  if (sessionMinutes <= 30) return 7;
  if (sessionMinutes <= 60) return 10;
  return sessionMinutes <= 75 ? 12 : 15;
}

/** Rest after a round: short, longer for beginners and when there is no run to spread the work. */
export function roundRest(experience: ExperienceLevel, runM: number): number {
  return experience === "beginner" || runM === 0 ? 90 : 60;
}

export interface MetconRequest {
  /** Minutes the block may take. */
  minutes: number;
  /** Minutes it may never pass (a session's hard limit). */
  limit?: number;
  runM: number;
  experience: ExperienceLevel;
  canDo: CanDo;
  /** Stations used so far this week; updated with the block's own. */
  used: StationUse;
  /** Which block of the week this is (varies rounds of two). */
  turn?: number;
}

export interface Metcon {
  exercises: ProgramExercise[];
  moves: MetconMove[];
}
const EMPTY: Metcon = { exercises: [], moves: [] };

const minutesOf = (block: readonly ProgramExercise[]) => estimateSessionSeconds(block).totalS / 60;

/**
 * A metcon that fills `minutes`: three movements a round when at least three rounds of them fit,
 * else two; then the number of rounds that comes closest.
 */
export function buildMetcon(req: MetconRequest): Metcon {
  const { minutes, runM, experience, canDo, used } = req;
  const limit = req.limit ?? minutes * 1.1;
  const restS = roundRest(experience, runM);
  let best: (Metcon & { gap: number }) | null = null;
  for (const count of [3, 2] as const) {
    const moves = pickMoves(count, canDo, used, req.turn);
    if (moves.length === 0) return EMPTY;
    const run = runM > 0 ? runFor(canDo, new Set(moves.map((m) => m.def.id))) : null;
    for (let rounds = MIN_ROUNDS; rounds <= maxRounds(experience, runM); rounds++) {
      const exercises = metconBlock({ moves, rounds, restS, run, runM });
      const t = minutesOf(exercises);
      if (rounds > MIN_ROUNDS && t > limit) break;
      const gap = Math.abs(t - minutes) + (t > limit ? 100 : 0);
      if (!best || gap < best.gap - 1e-9) best = { exercises, moves, gap };
    }
    // Three movements that fit are better than two that fit a minute closer.
    if (best && best.gap < 4) break;
  }
  countMoves(used, best!.moves);
  return { exercises: best!.exercises, moves: best!.moves };
}

/** The end of a strength day: two stations, no run, two to four rounds. */
export function buildFinisher(req: Omit<MetconRequest, "runM" | "limit">): Metcon {
  const moves = pickMoves(2, req.canDo, req.used, req.turn);
  if (moves.length === 0) return EMPTY;
  countMoves(req.used, moves);
  const make = (rounds: number) => metconBlock({ moves, rounds, restS: req.experience === "beginner" ? 90 : 60 });
  let block = make(req.minutes < 9 ? 2 : MIN_ROUNDS);
  for (let rounds = MIN_ROUNDS; rounds <= 4; rounds++) {
    const next = make(rounds);
    if (Math.abs(minutesOf(next) - req.minutes) < Math.abs(minutesOf(block) - req.minutes)) block = next;
  }
  return { exercises: block, moves };
}

// ───────────────────────────── the race week ─────────────────────────────

export interface RaceDay {
  kind: "strength" | "metcon";
  label: string;
  /** Which strength or metcon day of the week this is (0 = the first). */
  nth: number;
}

/** The sessions of a race week: strength and metcon in turn (strength first), or all of one kind. */
export function raceWeek(daysPerWeek: number, sessions: RaceSessions = DEFAULT_RACE_SESSIONS): RaceDay[] {
  const kinds = Array.from({ length: daysPerWeek }, (_, i): RaceDay["kind"] => (sessions === "mixed" ? (i % 2 === 0 ? "strength" : "metcon") : sessions));
  const total = { strength: 0, metcon: 0 };
  for (const k of kinds) total[k]++;
  const seen = { strength: 0, metcon: 0 };
  return kinds.map((kind) => {
    const nth = seen[kind]++;
    const name = kind === "strength" ? "Strength" : "Metcon";
    return { kind, nth, label: total[kind] > 1 ? `${name} ${String.fromCharCode(65 + nth)}` : name };
  });
}

// ───────────────────────────── reading a plan ─────────────────────────────

/** Whether an exercise of a day or workout belongs to a metcon. */
export const isMetcon = (e: { role?: string | null }): boolean => e.role === "metcon";

/**
 * The race stations a plan trains, themselves or by a stand-in. One movement counts for one
 * station (a goblet squat is the sled push or the wall ball, not both).
 */
export function stationsTrained(program: Pick<Program, "days">): RaceStation[] {
  const pool = program.days.flatMap((d) => d.exercises.filter((e) => isMetcon(e) || e.role === "carry").map((e) => e.exerciseId));
  const hit = new Set<RaceStationId>();
  const claim = (pick: (s: RaceStation) => readonly StationOption[]) => {
    for (const s of RACE_STATIONS) {
      if (hit.has(s.id)) continue;
      const i = pool.findIndex((id) => pick(s).some((x) => x.id === id));
      if (i < 0) continue;
      hit.add(s.id);
      pool.splice(i, 1);
    }
  };
  claim((s) => s.options.slice(0, s.own));
  claim((s) => s.options.slice(s.own));
  return RACE_STATIONS.filter((s) => hit.has(s.id));
}

/** Stations an exercise is, or stands in for (the ones it is itself first). */
function stationsOf(id: Id): RaceStation[] {
  const has = RACE_STATIONS.filter((s) => s.options.some((x) => x.id === id));
  const own = (s: RaceStation) => s.options.findIndex((x) => x.id === id) < s.own;
  return [...has.filter(own), ...has.filter((s) => !own(s))];
}

/**
 * What can take a metcon movement's place, closest first: the other ergs for a run, the other
 * options of its station for the rest. Same-pattern alternatives come from the catalogue as usual.
 */
export function metconSwaps(exerciseId: Id, canDo: CanDo): ExerciseDefinition[] {
  const ids = exerciseId === "run" ? RUN_OPTIONS : stationsOf(exerciseId).flatMap((s) => s.options.map((x) => x.id));
  return [...new Set(ids)]
    .filter((id) => id !== exerciseId)
    .map((id) => getExercise(id))
    .filter((d): d is ExerciseDefinition => !!d && canDo(d));
}

/**
 * The target a movement gets when it takes another's place in a metcon: the run's distance for an
 * erg, the station's own numbers for a stand-in (a 25 m sled push becomes 12–15 squats, not 25).
 */
export function metconTarget(def: ExerciseDefinition, replaced: { exerciseId: Id; repMin: number; repMax: number }): { repMin: number; repMax: number } {
  if (def.pattern === "cardio" && replaced.exerciseId === "run") return { repMin: replaced.repMin, repMax: replaced.repMax };
  const near = stationsOf(replaced.exerciseId).filter((s) => s.options.some((x) => x.id === def.id));
  const target = [...near, ...stationsOf(def.id)][0]?.options.find((x) => x.id === def.id)?.target;
  if (target) return { repMin: target[0], repMax: target[1] };
  if (def.tracking === getExercise(replaced.exerciseId)?.tracking && def.pattern !== "cardio") return { repMin: replaced.repMin, repMax: replaced.repMax };
  return { repMin: def.defaults.repMin, repMax: def.defaults.repMin };
}

/** The note of a movement that took another's place (the replaced station's note would be wrong). */
export function metconNote(def: ExerciseDefinition, replacedId: Id): string | undefined {
  if (def.pattern === "cardio" && replacedId === "run") return RUN_NOTE;
  const near = stationsOf(replacedId).filter((s) => s.options.some((x) => x.id === def.id));
  const station = [...near, ...stationsOf(def.id)][0];
  return station ? moveNote({ station, standIn: station.options.findIndex((x) => x.id === def.id) >= station.own }) : undefined;
}

/**
 * One edit to a day's exercise, with a metcon kept whole: its rounds and the rest after a round
 * belong to every movement in it. An exercise that joins takes them on; one that leaves is a
 * straight set again.
 */
export function editDayExercise(exercises: readonly ProgramExercise[], index: number, patch: Partial<ProgramExercise>): ProgramExercise[] {
  const was = exercises[index];
  if (!was) return [...exercises];
  const next: ProgramExercise = { ...was, ...patch };
  if (patch.supersetGroup === METCON_GROUP && !isMetcon(was)) {
    next.role = "metcon";
    const mate = exercises.find((e, i) => i !== index && isMetcon(e));
    if (mate) Object.assign(next, { sets: mate.sets, restS: mate.restS });
  } else if (patch.supersetGroup !== undefined && patch.supersetGroup !== METCON_GROUP && isMetcon(was)) next.role = null;
  const shared = isMetcon(was) && isMetcon(next);
  return exercises.map((e, i) => (i === index ? next : shared && isMetcon(e) && e.supersetGroup === was.supersetGroup ? { ...e, sets: next.sets, restS: next.restS } : e));
}

/** How often each station was trained in a list of metcon exercises (each counts once). */
export function stationUse(exerciseIds: readonly Id[]): StationUse {
  const used: StationUse = new Map();
  for (const id of exerciseIds) {
    const s = stationsOf(id)[0];
    if (s) used.set(s.id, (used.get(s.id) ?? 0) + 1);
  }
  return used;
}
