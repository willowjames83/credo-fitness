"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LineChart } from "@/components/charts/line-chart";
import { Disclosure } from "@/components/ui/disclosure";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  recordKind,
  repBests,
  type ExerciseDefinition,
  type LiftSet,
  type LiftTrend,
  type MassUnit,
  type PersonalRecord,
  type Timestamp,
} from "@/domain";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/components/progress/format";
import {
  liftChangeSign,
  liftChangeText,
  liftChartLabel,
  liftChartValue,
  liftLevelPoints,
  liftMetricLabel,
  liftSinceText,
  liftValueText,
} from "@/components/progress/lifts";
import { massNumber, recordText, setText } from "@/components/workout/format";

type Range = "3m" | "1y" | "all";
const RANGE_WEEKS: Record<Range, number | null> = { "3m": 13, "1y": 52, all: null };
const WEEK = 7 * 86_400_000;
const RECENT = 5;

/** "155 × 10, 10, 9 · 135 × 12": a session's sets, one load at a time, in the lifter's units. */
export function setsText(
  sets: readonly LiftSet[],
  def: Pick<ExerciseDefinition, "tracking">,
  unit: MassUnit,
): string {
  if (def.tracking !== "weight_reps")
    return sets.map((s) => setText(s, def.tracking, unit)).join(", ");
  const groups: Array<{ massKg: number; reps: number[] }> = [];
  for (const s of sets) {
    const g = groups.at(-1);
    if (g && Math.abs(g.massKg - s.massKg) < 1e-6) g.reps.push(s.reps);
    else groups.push({ massKg: s.massKg, reps: [s.reps] });
  }
  return groups.map((g) => `${massNumber(g.massKg, unit)} × ${g.reps.join(", ")}`).join(" · ");
}

/**
 * The lifter's own numbers for one exercise, first on its page: the current value and its change,
 * the trend over a chosen range (deload sessions as open dots), best sets by rep count, records
 * and the last sessions with every set.
 */
export function ExerciseHistory({
  def,
  trend,
  records,
  unit,
  now,
}: {
  def: ExerciseDefinition;
  trend: LiftTrend;
  records: readonly PersonalRecord[];
  unit: MassUnit;
  now: Timestamp;
}) {
  const sessions = trend.sessions;
  const spanWeeks = sessions.length > 1 ? (sessions.at(-1)!.at - sessions[0]!.at) / WEEK : 0;
  const [range, setRange] = useState<Range>("1y");
  const rangeWeeks = RANGE_WEEKS[range];
  const shown = useMemo(() => {
    if (rangeWeeks == null || trend.lastAt == null) return sessions;
    const since = trend.lastAt - rangeWeeks * WEEK;
    return sessions.filter((s) => s.at >= since);
  }, [sessions, rangeWeeks, trend.lastAt]);
  // The line is the lift's level (best of its last three sessions), the same number as the
  // headline; deloads are open dots at what was done.
  const firstShown = shown[0]?.at;
  const line = liftLevelPoints(trend, unit, firstShown);
  const marks = shown
    .filter((s) => s.deload)
    .map((s) => ({ x: s.at, y: liftChartValue(trend.metric, s, unit) }));
  // Best sets by rep count: for lifts measured by load × reps (not power work, which has one rep count).
  const bests = useMemo(
    () =>
      (trend.metric === "e1rm" || trend.metric === "best_set") && sessions.length > 1 ? repBests(sessions).slice(-6) : [],
    [sessions, trend.metric],
  );
  const change = liftChangeText(trend, unit);
  const sign = liftChangeSign(trend, unit);
  const current = trend.current ?? trend.best?.value ?? 0;
  const best = trend.best;
  const metricName = liftChartLabel(trend.metric, unit);
  const recent = [...sessions].reverse().slice(0, RECENT);

  return (
    <section aria-labelledby="history" className="flex flex-col gap-5">
      <h2 id="history" className="sr-only">
        Your history
      </h2>
      <div className="rounded-card border border-border bg-surface px-4 pt-4 pb-2">
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="label-caps text-text-2">
              {trend.metric === "e1rm" ? "Est. 1RM" : liftMetricLabel(trend.metric)}
            </dt>
            <dd className="mt-1 flex items-baseline gap-2">
              <span
                className={cn("font-mono leading-none text-text", trend.metric === "best_set" ? "text-22" : "text-30")}
                data-testid="lift-current"
              >
                {liftValueText(trend.metric, current, unit, trend.currentSet)}
              </span>
            </dd>
            {change && trend.change ? (
              <dd
                data-testid="lift-change"
                className={cn(
                  "mt-1 font-mono text-13",
                  sign > 0 ? "text-success-ink" : sign < 0 ? "text-danger-ink" : "text-text-2",
                )}
              >
                {change} <span className="font-sans text-text-2">{liftSinceText(trend, now)}</span>
              </dd>
            ) : (
              <dd className="mt-1 text-13 text-text-2">
                {sessions.length === 1
                  ? `Baseline · ${setText(sessions[0]!.best, def.tracking, unit)}`
                  : "Change shows after two weeks"}
              </dd>
            )}
          </div>
          {/* The best only when it says something the headline does not (one session, or the current level is the best: saying it twice is noise). */}
          {sessions.length > 1 && best && Math.abs(best.value - current) > 1e-6 ? (
            <div className="text-right">
              <dt className="label-caps text-text-2">Best</dt>
              <dd className="mt-1 font-mono text-17 text-text" data-testid="lift-best">
                {best ? liftValueText(trend.metric, best.value, unit, best.best) : "—"}
              </dd>
              {best ? (
                <dd className="mt-1 text-13 text-text-2">
                  {trend.metric === "best_set" ? "" : `${setText(best.best, def.tracking, unit)} · `}
                  {fmtDate(best.at, now)}
                </dd>
              ) : null}
            </div>
          ) : null}
        </dl>
        {/* A best set is told by its sessions below: a chart of its load sits flat while the reps climb. */}
        {sessions.length >= 2 && trend.metric !== "best_set" ? (
          <>
            {spanWeeks > 13 ? (
              <SegmentedControl
                label="Chart range"
                size="sm"
                className="mt-4"
                value={range}
                onValueChange={setRange}
                options={[
                  { value: "3m", label: "3 mo" },
                  { value: "1y", label: "1 yr" },
                  { value: "all", label: "All" },
                ]}
              />
            ) : null}
            <LineChart
              className="mt-3"
              label={`${metricName}, best of the last 3 sessions${line.length ? `, from ${Math.round(line[0]!.y)} to ${Math.round(line.at(-1)!.y)}` : ""}`}
              series={{ label: metricName, points: line }}
              marks={marks}
              // A few pounds of noise should look like a few pounds: at least 10% of the lift.
              minSpan={Math.max(5, Math.max(0, ...line.map((p) => p.y)) * 0.1)}
              tone="strength"
              height={180}
              formatX={(x) => fmtDate(x, now)}
              formatY={(v) => String(Math.round(v))}
            />
            <p className="flex items-center gap-3 pb-2 text-11 text-text-2">
              <span>{metricName} · best of last 3 sessions</span>
              {marks.length > 0 ? (
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 rounded-full border-[1.5px] border-text-3" />
                  Deload
                </span>
              ) : null}
            </p>
          </>
        ) : null}
      </div>

      {bests.length > 0 ? (
        <section aria-labelledby="rep-bests">
          <h3 id="rep-bests" className="mb-2 text-13 font-semibold text-text-2">
            Best sets
          </h3>
          <ul className="grid grid-cols-3 gap-2" data-testid="rep-bests">
            {bests.map((b) => (
              <li
                key={b.reps}
                className="rounded-control border border-border bg-surface px-3 py-2"
              >
                <span className="block font-mono text-15 text-text">
                  {massNumber(b.massKg, unit)}{" "}
                  <span className="text-13 text-text-2">× {b.reps}</span>
                </span>
                <span className="block text-11 text-text-2">{fmtDate(b.at, now)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="recent-sessions">
        <h3 id="recent-sessions" className="mb-2 text-13 font-semibold text-text-2">
          Last sessions
        </h3>
        <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
          {recent.map((s) => (
            <li key={s.workoutId}>
              <Link
                href={`/app/progress/history/${encodeURIComponent(s.workoutId)}`}
                className="flex min-h-12 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
              >
                <span className="w-14 shrink-0 text-13 text-text-2">{fmtDate(s.at, now)}</span>
                <span className="min-w-0 flex-1 font-mono text-13 text-text">
                  {setsText(s.sets, def, unit)}
                  {s.deload ? (
                    <span className="ml-2 font-sans text-11 text-text-3">Deload</span>
                  ) : null}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
              </Link>
            </li>
          ))}
        </ul>
        {sessions.length > RECENT ? (
          <Link
            href={`/app/progress/history?exercise=${encodeURIComponent(def.id)}`}
            className="mt-1 flex min-h-11 items-center justify-end gap-1 text-13 font-medium text-text-2 transition-colors hover:text-text"
          >
            All {sessions.length} sessions
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </section>

      {records.length > 0 ? (
        <Disclosure
          variant="card"
          title={`Records · ${records.length}`}
          value={<span className="font-mono text-13">{fmtDate(records[0]!.achievedAt, now)}</span>}
          contentClassName="p-0"
        >
          <ul data-testid="lift-records" className="[&>*+*]:border-t [&>*+*]:border-border">
            {records.map((p) => {
              const r = recordText(p, unit);
              return (
                <li
                  key={`${p.workoutId}-${p.kind ?? "e1rm"}`}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="text-15 text-text">{fmtDate(p.achievedAt, now)}</span>
                  <span className="text-right font-mono text-15 text-text">
                    {massNumber(p.set.massKg, unit)} × {p.set.reps}
                    <span className="ml-2 text-13 text-ember-ink" data-testid="record-value">
                      {recordKind(p) === "e1rm" ? r.value : r.label}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Disclosure>
      ) : null}
    </section>
  );
}
