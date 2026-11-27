/**
 * Benchmark inputs and display: which inputs each test needs, parsing them into the canonical
 * stored value (SI), and formatting stored values back in the user's units. Pure.
 */
import {
  epley,
  estimateFromCooper,
  formatMass,
  fromDisplayMass,
  isLive,
  type BenchmarkDefinition,
  type BenchmarkId,
  type BenchmarkResult,
  type MassUnit,
} from "@/domain";

export type InputKind = "lift" | "reps" | "hold" | "carry" | "time" | "watts" | "vo2";

export function inputKind(id: BenchmarkId): InputKind {
  switch (id) {
    case "hex_bar_deadlift":
    case "back_squat":
    case "bench_press":
      return "lift";
    case "pull_ups":
    case "push_ups":
      return "reps";
    case "dead_hang":
    case "plank":
    case "single_leg_balance":
    case "wall_sit":
      return "hold";
    case "farmer_carry":
      return "carry";
    case "row_1000m":
      return "time";
    case "norwegian_4x4":
      return "watts";
    case "vo2max":
      return "vo2";
  }
}

/** "m:ss" or plain seconds → seconds. Null when it is not a positive duration. */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/^\d+([.,]\d+)?$/.test(t)) {
    const v = Number(t.replace(",", "."));
    return v > 0 ? v : null;
  }
  const m = /^(\d{1,3}):([0-5]?\d)([.,]\d+)?$/.exec(t);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3].replace(",", ".")) : 0);
  return v > 0 ? v : null;
}

/** Seconds → "m:ss" (with a decimal when given). */
export function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const frac = seconds - whole;
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  const tail = frac >= 0.05 ? `.${Math.round(frac * 10)}` : "";
  return `${m}:${String(s).padStart(2, "0")}${tail}`;
}

/** Seconds as a hold: "45 s" under two minutes, else "2:05". */
export function formatHold(seconds: number): string {
  return seconds < 120 ? `${Math.round(seconds)} s` : formatClock(Math.round(seconds));
}

export function formatBenchmarkValue(
  def: Pick<BenchmarkDefinition, "id">,
  value: number,
  unit: MassUnit,
): string {
  switch (inputKind(def.id)) {
    case "lift":
      return formatMass(value, unit);
    case "carry":
      return `${formatMass(value, unit)} / hand`;
    case "reps":
      return `${Math.round(value)} reps`;
    case "hold":
      return formatHold(value);
    case "time":
      return formatClock(value);
    case "watts":
      return `${Math.round(value)} W`;
    case "vo2":
      return `${value.toFixed(1)} ml/kg/min`;
  }
}

/** Unit label shown next to a big value, if any ("ml/kg/min" for VO₂ max). */
export function benchmarkUnitNote(id: BenchmarkId): string | null {
  if (id === "vo2max") return "ml/kg/min";
  if (inputKind(id) === "lift") return "est. 1RM";
  return null;
}

export interface BenchmarkInputs {
  /** Load in the display unit (lift, carry). */
  weight?: number | null;
  reps?: number | null;
  /** Seconds (hold) — from the stopwatch or typed. */
  seconds?: number | null;
  /** "m:ss" text for the row. */
  clock?: string;
  watts?: number | null;
  vo2?: number | null;
  /** Cooper test distance in metres (VO₂ max estimate). */
  cooperM?: number | null;
}

export type ParsedResult =
  { ok: true; value: number; detail: BenchmarkResult["detail"] } | { ok: false; error: string };

/** Turn the sheet's inputs into the canonical stored value, or a kind error message. */
export function resultFromInputs(
  id: BenchmarkId,
  input: BenchmarkInputs,
  unit: MassUnit,
): ParsedResult {
  switch (inputKind(id)) {
    case "lift": {
      if (!(input.weight && input.weight > 0))
        return { ok: false, error: "Enter the weight you lifted." };
      if (!(input.reps && input.reps >= 1))
        return { ok: false, error: "Enter how many reps you did." };
      if (input.reps > 12)
        return { ok: false, error: "Use a set of 12 reps or fewer for a reliable estimate." };
      const kg = fromDisplayMass(input.weight, unit);
      return {
        ok: true,
        value: round2(epley(kg, input.reps)),
        detail: { massKg: kg, reps: input.reps },
      };
    }
    case "carry": {
      if (!(input.weight && input.weight > 0))
        return { ok: false, error: "Enter the load in one hand." };
      const kg = fromDisplayMass(input.weight, unit);
      return { ok: true, value: round2(kg), detail: { massKg: kg, distanceM: 40 } };
    }
    case "reps":
      if (!(input.reps && input.reps >= 1))
        return { ok: false, error: "Enter the number of full reps." };
      return { ok: true, value: Math.round(input.reps), detail: { reps: Math.round(input.reps) } };
    case "hold":
      if (!(input.seconds && input.seconds >= 1))
        return { ok: false, error: "Time the hold, or type the seconds." };
      return { ok: true, value: Math.round(input.seconds * 10) / 10, detail: null };
    case "time": {
      const s = parseClock(input.clock ?? "");
      if (s == null) return { ok: false, error: "Enter your time as minutes:seconds, like 3:55." };
      if (s < 150 || s > 900)
        return { ok: false, error: "That time looks off for 1000 m. Check minutes and seconds." };
      return { ok: true, value: s, detail: { distanceM: 1000 } };
    }
    case "watts":
      if (!(input.watts && input.watts > 0))
        return { ok: false, error: "Enter your average watts across the four intervals." };
      return { ok: true, value: Math.round(input.watts), detail: null };
    case "vo2": {
      if (input.cooperM && input.cooperM > 0) {
        const est = estimateFromCooper(input.cooperM);
        if (est == null)
          return { ok: false, error: "That distance is too short to estimate VO₂ max." };
        return { ok: true, value: round2(est), detail: { distanceM: input.cooperM } };
      }
      if (!(input.vo2 && input.vo2 >= 10 && input.vo2 <= 95))
        return { ok: false, error: "Enter a VO₂ max between 10 and 95 ml/kg/min." };
      return { ok: true, value: round2(input.vo2), detail: null };
    }
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Live results for one benchmark, newest first. */
export function resultsFor(
  results: readonly BenchmarkResult[],
  id: BenchmarkId,
): BenchmarkResult[] {
  return results
    .filter((r) => isLive(r) && r.benchmarkId === id)
    .sort((a, b) => b.testedAt - a.testedAt || b.updatedAt - a.updatedAt);
}

/** Latest minus previous, and whether that is an improvement. */
export function changeSincePrevious(
  sorted: readonly BenchmarkResult[],
  def: Pick<BenchmarkDefinition, "lowerIsBetter">,
): { diff: number; improved: boolean } | null {
  const [latest, prev] = sorted;
  if (!latest || !prev) return null;
  const diff = latest.value - prev.value;
  return { diff, improved: def.lowerIsBetter ? diff < 0 : diff > 0 };
}

/** The change formatted in the benchmark's own terms: "+10 lb", "−0:04", "+5 s". */
export function formatChange(id: BenchmarkId, diff: number, unit: MassUnit): string {
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
  const abs = Math.abs(diff);
  switch (inputKind(id)) {
    case "lift":
    case "carry":
      return `${sign}${formatMass(abs, unit)}`;
    case "reps":
      return `${sign}${Math.round(abs)}`;
    case "hold":
      return `${sign}${Math.round(abs)} s`;
    case "time":
      return `${sign}${formatClock(abs)}`;
    case "watts":
      return `${sign}${Math.round(abs)} W`;
    case "vo2":
      return `${sign}${abs.toFixed(1)}`;
  }
}
