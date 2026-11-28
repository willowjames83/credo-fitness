"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import {
  displayMassValue,
  getExercise,
  type CustomExercise,
  type KeyLift,
  type LiftMetric,
  type LiftSession,
  type LiftSet,
  type LiftTrend,
  type MassUnit,
  type Timestamp,
} from "@/domain";
import { massNumber } from "@/components/workout/format";
import { cn } from "@/lib/cn";
import { fmtDate } from "./format";

/**
 * A lift's value in its own measure: "212 lb" (est. 1RM or power load), "20 lb × 12" (best set),
 * "12 reps", "75 s", "40 m". `set` is the set behind the value (needed for a best set).
 */
export function liftValueText(metric: LiftMetric, value: number, unit: MassUnit, set?: LiftSet | null): string {
  switch (metric) {
    case "e1rm":
    case "load":
      return `${Math.round(displayMassValue(value, unit))} ${unit}`;
    case "best_set":
      return set ? `${massNumber(set.massKg, unit)} ${unit} × ${set.reps}` : `${Math.round(displayMassValue(value, unit))} ${unit}`;
    case "reps":
      return `${Math.round(value)} ${Math.round(value) === 1 ? "rep" : "reps"}`;
    case "duration":
      return `${Math.round(value)} s`;
    default:
      return `${Math.round(value)} m`;
  }
}

/** What the value is: "est. 1RM", "load", "best set", "most reps", "longest hold", "longest carry". */
export function liftMetricLabel(metric: LiftMetric): string {
  switch (metric) {
    case "e1rm":
      return "est. 1RM";
    case "load":
      return "load";
    case "best_set":
      return "best set";
    case "reps":
      return "most reps";
    case "duration":
      return "longest hold";
    default:
      return "longest carry";
  }
}

/** The change as a signed whole number and its unit word ("lb", "reps", "s", "m"). */
function changeParts(trend: Pick<LiftTrend, "metric" | "change">, unit: MassUnit): { v: number; what: string } | null {
  const c = trend.change;
  if (!c) return null;
  const plural = (v: number, one: string, many: string) => (Math.abs(v) === 1 ? one : many);
  switch (trend.metric) {
    case "e1rm":
    case "load":
      return { v: Math.round(displayMassValue(c.value, unit)), what: unit };
    case "best_set": {
      // A best set moves by load, or by reps at the same load.
      const dKg = c.to.massKg - c.from.massKg;
      if (Math.abs(dKg) > 1e-6) return { v: Math.round(displayMassValue(dKg, unit)), what: unit };
      const d = c.to.reps - c.from.reps;
      return { v: d, what: plural(d, "rep", "reps") };
    }
    case "reps": {
      const v = Math.round(c.value);
      return { v, what: plural(v, "rep", "reps") };
    }
    case "duration":
      return { v: Math.round(c.value), what: "s" };
    default:
      return { v: Math.round(c.value), what: "m" };
  }
}

/** "+15 lb", "+2 reps", "−5 lb", "±0": the change in the lift's own measure; null when there is none. */
export function liftChangeText(trend: Pick<LiftTrend, "metric" | "change">, unit: MassUnit): string | null {
  const p = changeParts(trend, unit);
  if (!p) return null;
  if (p.v === 0) return "±0";
  return `${p.v > 0 ? "+" : "−"}${Math.abs(p.v)} ${p.what}`;
}

/** Sign of the shown change, for colour: 1, 0 or −1. */
export function liftChangeSign(trend: Pick<LiftTrend, "metric" | "change">, unit: MassUnit): number {
  return Math.sign(changeParts(trend, unit)?.v ?? 0);
}

/** "since 5 Oct": what the change compares against. */
export function liftSinceText(trend: Pick<LiftTrend, "change">, now: Timestamp): string | null {
  return trend.change ? `since ${fmtDate(trend.change.since, now)}` : null;
}

/** The y value a chart draws for a session's level: kg values in display units, a best set by its load. */
export function liftChartValue(metric: LiftMetric, s: Pick<LiftSession, "value" | "best">, unit: MassUnit): number {
  if (metric === "e1rm" || metric === "load") return displayMassValue(s.value, unit);
  if (metric === "best_set") return displayMassValue(s.best.massKg, unit);
  return s.value;
}

/** What a lift's chart draws: "Est. 1RM, lb", "Load, lb", "Best set load, lb", "Most reps"… */
export function liftChartLabel(metric: LiftMetric, unit: MassUnit): string {
  switch (metric) {
    case "e1rm":
      return `Est. 1RM, ${unit}`;
    case "load":
      return `Load, ${unit}`;
    case "best_set":
      return `Best set load, ${unit}`;
    default:
      return liftMetricLabel(metric).replace(/^./, (c) => c.toUpperCase());
  }
}

/** The level line: each non-deload session's level (best of its last three sessions), in chart units. */
export function liftLevelPoints(trend: LiftTrend, unit: MassUnit, since?: Timestamp): Array<{ x: number; y: number }> {
  return trend.sessions
    .filter((s) => !s.deload && s.level != null && (since == null || s.at >= since))
    .map((s) => ({ x: s.at, y: liftChartValue(trend.metric, { value: s.level!, best: s.levelSet ?? s.best }, unit) }));
}

/**
 * One lift as a row: name and what its change compares against, a sparkline of its level, the
 * current value and its change. Opens the exercise's page, where its history lives.
 */
export function LiftRow({
  lift,
  unit,
  now,
  custom,
}: {
  lift: KeyLift;
  unit: MassUnit;
  now: Timestamp;
  custom?: readonly CustomExercise[];
}) {
  const { trend } = lift;
  const name = getExercise(lift.exerciseId, custom)?.name ?? lift.exerciseId;
  const since = trend.change ? trend.change.since : undefined;
  const values = liftLevelPoints(trend, unit, since).map((p) => p.y);
  const change = liftChangeText(trend, unit);
  const sign = liftChangeSign(trend, unit);
  const value = liftValueText(trend.metric, trend.current ?? trend.best?.value ?? 0, unit, trend.currentSet ?? trend.best?.best);
  const label = liftMetricLabel(trend.metric);
  const sub =
    trend.sessions.length === 1
      ? `Baseline · ${trend.lastAt != null ? fmtDate(trend.lastAt, now) : ""}`
      : trend.change
        ? `${label} · ${liftSinceText(trend, now)}`
        : `${label} · ${trend.lastAt != null ? fmtDate(trend.lastAt, now) : ""}`;
  return (
    <Link
      href={`/app/train/exercises/${encodeURIComponent(lift.exerciseId)}`}
      aria-label={`${name}: ${value} ${label}${change && trend.change ? `, ${change} ${liftSinceText(trend, now)}` : ""}`}
      className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-15 font-medium text-text">{name}</span>
        <span className="truncate text-13 text-text-2">{sub}</span>
      </span>
      <span aria-hidden className="w-14 shrink-0 max-[359px]:hidden">
        {values.length >= 2 ? (
          <Sparkline data={values} tone="strength" height={28} area={false} label="" />
        ) : null}
      </span>
      <span className="flex min-w-[4.75rem] shrink-0 flex-col items-end">
        <span className="font-mono text-15 whitespace-nowrap text-text" data-testid="lift-row-value">
          {value}
        </span>
        {change ? (
          <span
            data-testid="lift-row-change"
            className={cn(
              "font-mono text-13 whitespace-nowrap",
              sign > 0 ? "text-success-ink" : sign < 0 ? "text-danger-ink" : "text-text-2",
            )}
          >
            {change}
          </span>
        ) : null}
      </span>
      <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
    </Link>
  );
}

/** Rows of lifts inside one surface. */
export function LiftList({
  lifts,
  unit,
  now,
  custom,
  label,
}: {
  lifts: readonly KeyLift[];
  unit: MassUnit;
  now: Timestamp;
  custom?: readonly CustomExercise[];
  label: string;
}) {
  return (
    <ul
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface"
    >
      {lifts.map((l) => (
        <li key={l.exerciseId}>
          <LiftRow lift={l} unit={unit} now={now} custom={custom} />
        </li>
      ))}
    </ul>
  );
}
