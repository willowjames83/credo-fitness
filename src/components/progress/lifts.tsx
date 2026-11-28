"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import {
  displayMassValue,
  getExercise,
  LIFT_WINDOW_WEEKS,
  type CustomExercise,
  type KeyLift,
  type LiftMetric,
  type LiftTrend,
  type MassUnit,
  type Timestamp,
} from "@/domain";
import { cn } from "@/lib/cn";
import { fmtDate } from "./format";

const WEEK = 7 * 86_400_000;

/** A lift's value in its own terms: "212 lb", "12 reps", "75 s", "40 m". */
export function liftValueText(metric: LiftMetric, value: number, unit: MassUnit): string {
  switch (metric) {
    case "e1rm":
      return `${Math.round(displayMassValue(value, unit))} ${unit}`;
    case "reps":
      return `${Math.round(value)} ${Math.round(value) === 1 ? "rep" : "reps"}`;
    case "duration":
      return `${Math.round(value)} s`;
    default:
      return `${Math.round(value)} m`;
  }
}

/** What the value is: "est. 1RM", "best set", "longest hold", "longest carry". */
export function liftMetricLabel(metric: LiftMetric): string {
  return metric === "e1rm"
    ? "est. 1RM"
    : metric === "reps"
      ? "most reps"
      : metric === "duration"
        ? "longest hold"
        : "longest carry";
}

/** "+15 lb", "−2 reps", "±0": the change in the lift's own unit; null when there is none to show. */
export function liftChangeText(
  trend: Pick<LiftTrend, "metric" | "change">,
  unit: MassUnit,
): string | null {
  const c = trend.change;
  if (!c) return null;
  const v =
    trend.metric === "e1rm" ? Math.round(displayMassValue(c.value, unit)) : Math.round(c.value);
  if (v === 0) return "±0";
  const suffix =
    trend.metric === "e1rm"
      ? ` ${unit}`
      : trend.metric === "reps"
        ? Math.abs(v) === 1
          ? " rep"
          : " reps"
        : trend.metric === "duration"
          ? " s"
          : " m";
  return `${v > 0 ? "+" : "−"}${Math.abs(v)}${suffix}`;
}

/** Sign of the rounded change, for colour: 1, 0 or −1. */
function changeSign(trend: Pick<LiftTrend, "metric" | "change">, unit: MassUnit): number {
  const c = trend.change;
  if (!c) return 0;
  const v =
    trend.metric === "e1rm" ? Math.round(displayMassValue(c.value, unit)) : Math.round(c.value);
  return Math.sign(v);
}

/** Non-deload values in the window, for a sparkline. */
function sparkValues(trend: LiftTrend, windowWeeks: number): number[] {
  if (trend.lastAt == null) return [];
  const since = trend.lastAt - windowWeeks * WEEK;
  return trend.sessions.filter((s) => !s.deload && s.at >= since).map((s) => s.value);
}

/**
 * One lift as a row: name and its last session date, a sparkline of the window, the current value
 * and its change. Opens the exercise's page, where its history lives.
 */
export function LiftRow({
  lift,
  unit,
  now,
  custom,
  windowWeeks = LIFT_WINDOW_WEEKS,
}: {
  lift: KeyLift;
  unit: MassUnit;
  now: Timestamp;
  custom?: readonly CustomExercise[];
  windowWeeks?: number;
}) {
  const { trend } = lift;
  const name = getExercise(lift.exerciseId, custom)?.name ?? lift.exerciseId;
  const values = sparkValues(trend, windowWeeks);
  const change = liftChangeText(trend, unit);
  const sign = changeSign(trend, unit);
  const current = trend.current ?? trend.best?.value ?? 0;
  const value = liftValueText(trend.metric, current, unit);
  const sub =
    trend.sessions.length === 1
      ? `Baseline · ${trend.lastAt != null ? fmtDate(trend.lastAt, now) : ""}`
      : trend.change && trend.change.weeks < windowWeeks - 1
        ? // A history shorter than the window: say what the change is over.
          `${liftMetricLabel(trend.metric)} · change over ${trend.change.weeks} wk`
        : `${liftMetricLabel(trend.metric)} · ${trend.lastAt != null ? fmtDate(trend.lastAt, now) : ""}`;
  return (
    <Link
      href={`/app/train/exercises/${encodeURIComponent(lift.exerciseId)}`}
      aria-label={`${name}: ${value} ${liftMetricLabel(trend.metric)}${change && trend.change ? `, ${change} in ${trend.change.weeks} weeks` : ""}`}
      className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-15 font-medium text-text">{name}</span>
        <span className="truncate text-13 text-text-2">{sub}</span>
      </span>
      <span aria-hidden className="w-16 shrink-0 max-[359px]:hidden">
        {values.length >= 2 ? (
          <Sparkline data={values} tone="strength" height={28} area={false} label="" />
        ) : null}
      </span>
      <span className="flex w-[4.75rem] shrink-0 flex-col items-end">
        <span className="font-mono text-15 text-text">{value}</span>
        {change ? (
          <span
            className={cn(
              "font-mono text-13",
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
