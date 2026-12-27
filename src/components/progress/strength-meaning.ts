/**
 * What the Strength Score means, in words and for the wheel: who a result is measured against and
 * how it compares. Wording only; every number comes from `strengthBreakdown`. Pure.
 */
import { formatMass, type MassUnit, type Sex, type Timestamp } from "@/domain";
import type {
  StrengthBreakdown,
  StrengthSubscore,
  StrengthSubscoreKey,
} from "@/domain/scoring/strength";
import { fmtDate } from "./format";
import { ordinal } from "./levers";

/**
 * Clockwise from the top, so the wheel reads like a body: upper lifts above, lower lifts below,
 * push on the left mirrored by pull on the right. A lopsided wheel is a lopsided lifter.
 */
export const WHEEL_ORDER: readonly StrengthSubscoreKey[] = [
  "upper_pull",
  "grip",
  "carry",
  "lower_pull",
  "lower_push",
  "core",
  "endurance",
  "upper_push",
];

/** The people a percentile is measured against: "men your age". */
export function peers(sex: Sex | undefined): string {
  return sex === "male" ? "men your age" : sex === "female" ? "women your age" : "people your age";
}

/** "58 in 100 men your age". Nobody beats everyone or no one, so it stays within 1–99. */
export function outOf100(percentile: number, sex: Sex | undefined): string {
  return `${Math.max(1, Math.min(99, Math.round(percentile)))} in 100 ${peers(sex)}`;
}

/** The headline under the wheel: what the overall level says about the lifter. */
export function levelLine(percentile: number | null, sex: Sex | undefined): string {
  if (percentile == null) return "Two movements with a result give you a score.";
  return `Stronger than about ${outOf100(percentile, sex)}.`;
}

/** The same sentence for one movement. */
export function movementLine(s: StrengthSubscore, sex: Sex | undefined): string {
  if (s.percentile == null) return "No result yet, so it isn't part of your score.";
  return `Better than about ${outOf100(s.percentile, sex)}.`;
}

/** What a screen reader hears for a wedge. */
export function wedgeDescription(s: StrengthSubscore): string {
  return s.percentile == null
    ? `${s.label}, no result yet`
    : `${s.label}, ${ordinal(s.percentile)} percentile`;
}

/**
 * How much of the actual score a movement is, 0–1: its weight shared over the movements that have
 * a result, after consistency takes its part. Null when it does not count.
 */
export function movementShare(b: StrengthBreakdown, s: StrengthSubscore): number | null {
  if (b.score.score == null || s.score == null) return null;
  const measured = b.subscores.reduce((a, x) => a + (x.score != null ? x.weight : 0), 0);
  return (s.weight / measured) * (1 - consistencyShare(b));
}

/** Consistency's part of the score, 0–1 (0 while no session is logged). */
export function consistencyShare(b: StrengthBreakdown): number {
  return b.score.components.find((c) => c.key === "consistency")?.weight ?? 0;
}

/** The result behind a movement's percentile. A line only breaks between facts, never inside one. */
export function subscoreLine(s: StrengthSubscore, unit: MassUnit, now: Timestamp): string {
  if (!s.keyLift || s.value == null) return "Log a set or a benchmark to score it.";
  const facts = [s.keyLift.name];
  if (s.unit === "kg") {
    facts.push(
      s.e1rmKg != null
        ? `est. 1RM ${formatMass(s.e1rmKg, unit)}`
        : `${formatMass(s.value, unit)} per hand`,
    );
    if (s.relativeStrength != null) facts.push(`${s.relativeStrength.toFixed(2)}× bodyweight`);
  } else {
    facts.push(`${Math.round(s.value)} ${s.unit === "reps" ? "reps" : "s"}`);
  }
  if (s.at) facts.push(fmtDate(s.at, now));
  return facts.map((f) => f.replaceAll(" ", "\u00a0")).join(" · ");
}
