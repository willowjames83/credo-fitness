"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, CalendarDays, ChevronRight, Scale, Trophy } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { ShareButton } from "@/components/share";
import { HeatStrip } from "@/components/charts/heat-strip";
import { LineChart } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useUserData } from "@/data/hooks";
import {
  personalRecords,
  scoreHistory,
  startOfIsoWeek,
  toDisplayMass,
  totalStats,
  trainingStreakWeeks,
  weekOverWeekDelta,
  weeksBetween,
  type UserData,
} from "@/domain";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { activityCells, weekVsLastWeek, type WeekNumbers } from "./compare";
import { fmtDate, fmtNumber, fmtSigned } from "./format";
import { PILLAR_META, PILLAR_ORDER } from "./pillar-meta";
import { LockedValue, ProBadge, UpgradePrompt } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";

type Range = "4" | "8" | "12" | "all";
const RANGES: Array<{ value: Range; label: string }> = [
  { value: "4", label: "4 wk" },
  { value: "8", label: "8 wk" },
  { value: "12", label: "12 wk" },
  { value: "all", label: "All" },
];

/** Earliest logged record, for the "All" range. */
function firstActivity(data: UserData): number | null {
  const times = [
    ...data.workouts.map((w) => w.startedAt),
    ...data.cardioSessions.map((c) => c.startedAt),
    ...data.mobilitySessions.map((m) => m.startedAt),
    ...data.benchmarkResults.map((b) => b.testedAt),
    ...data.proteinEntries.map((p) => p.loggedAt),
  ];
  return times.length ? Math.min(...times) : null;
}

export function ProgressOverview() {
  const { data } = useUserData();
  const scores = useScores();
  const now = useNow();
  const units = useUnits();
  const [chosenRange, setRange] = useState<Range>("8");
  // Free: the Strength Score trend over 4 weeks; pillar scores show "Pro".
  const fullScore = useCan("credo_score");
  const pillarScores = useCan("pillar_scores");
  const longTrends = useCan("long_trends");
  const range: Range = longTrends ? chosenRange : "4";
  const headline = fullScore ? "credo" : "strength";

  const first = useMemo(() => firstActivity(data), [data]);
  const weeks = useMemo(() => {
    if (range !== "all") return Number(range);
    if (first == null) return 4;
    return Math.min(104, Math.max(4, weeksBetween(startOfIsoWeek(first), startOfIsoWeek(now)) + 1));
  }, [range, first, now]);

  const history = useMemo(() => scoreHistory(data, { weeks, asOf: now }), [data, weeks, now]);
  const delta = useMemo(() => weekOverWeekDelta(data, now), [data, now]);
  const compare = useMemo(() => weekVsLastWeek(data, now), [data, now]);
  const cells = useMemo(() => activityCells(data, now, 16), [data, now]);
  const totals = useMemo(() => totalStats(data, now), [data, now]);
  const prCount = useMemo(
    () => personalRecords(data.workouts, { asOf: now, benchmarks: data.benchmarkResults }).length,
    [data, now],
  );
  const streak = useMemo(() => trainingStreakWeeks(data, now), [data, now]);

  const credoPoints = history
    .filter((p) => p[headline] != null)
    .map((p) => ({ x: p.weekStart, y: p[headline]! }));
  const headlineScore = fullScore ? scores?.credo : scores?.pillars.strength.score;
  const headlineName = fullScore ? "Credo Score" : "Strength Score";
  const firstScored = credoPoints[0];
  const lastScored = credoPoints.at(-1);
  const change =
    firstScored && lastScored && credoPoints.length > 1 ? lastScored.y - firstScored.y : null;
  const hasAny = first != null;

  return (
    <Screen>
      <PageHeader
        title="Progress"
        actions={
          !fullScore ? undefined : scores?.credo != null ? (
            <ShareButton
              target={{ kind: "score", scores, delta: delta.credo }}
              label="Share your Credo Score"
            />
          ) : (
            <span aria-hidden className="size-11" />
          )
        }
      />

      <div className="flex flex-col gap-10">
        <section
          aria-labelledby="score-trend"
          className="rounded-card border border-border bg-surface p-5"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="score-trend" className="label-caps text-text-2">
                {headlineName}
              </h2>
              <p className="mt-1 flex items-baseline gap-2">
                <span
                  className={cn(
                    "font-display text-72 leading-none tracking-[-0.02em]",
                    headlineScore == null ? "text-text-3" : "text-text",
                  )}
                >
                  {headlineScore ?? "—"}
                </span>
                {headlineScore != null ? (
                  <span className="text-15 text-text-2">
                    {fullScore ? scores!.label : scores!.pillars.strength.label}
                  </span>
                ) : null}
              </p>
            </div>
            {change != null ? (
              <p className="pb-2 text-right text-13 text-text-2">
                <span
                  className={cn(
                    "block font-mono text-17",
                    change > 0 ? "text-success-ink" : change < 0 ? "text-danger-ink" : "text-text",
                  )}
                >
                  {fmtSigned(change)}
                </span>
                over {range === "all" ? "all time" : `${weeks} weeks`}
              </p>
            ) : null}
          </div>
          {hasAny ? (
            <SegmentedControl
              label="Range"
              size="sm"
              options={
                longTrends ? RANGES : RANGES.map((r) => ({ ...r, disabled: r.value !== "4" }))
              }
              value={range}
              onValueChange={setRange}
              className="mt-5"
            />
          ) : null}
          {credoPoints.length >= 2 ? (
            <LineChart
              className="mt-4"
              tone="ember"
              height={200}
              series={{ label: headlineName, points: credoPoints }}
              formatX={(x) => fmtDate(x, now)}
              formatY={(y) => String(Math.round(y))}
              label={`${headlineName} over ${weeks} weeks, from ${firstScored!.y} to ${lastScored!.y}`}
            />
          ) : (
            <p className="mt-5 rounded-control bg-surface-2 px-4 py-6 text-center text-15 text-text-2">
              {headlineScore == null
                ? "Log a workout, cardio, protein or a benchmark and your score starts here."
                : "Your trend line appears after your second week."}
            </p>
          )}
          {hasAny && (!longTrends || !fullScore) ? (
            <UpgradePrompt
              feature={fullScore ? "long_trends" : "credo_score"}
              variant="inline"
              description="Pro adds the full Credo Score and trends over 8 and 12 weeks and all time."
              className="mt-4"
            />
          ) : null}
        </section>

        <section aria-labelledby="pillars-heading">
          <SectionHeader
            title={<span id="pillars-heading">Pillars</span>}
            description="Tap a pillar to see what builds its score."
          />
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {PILLAR_ORDER.map((p) => {
              const meta = PILLAR_META[p];
              const s = scores?.pillars[p];
              const locked = !pillarScores && p !== "strength";
              const series = locked ? [] : history.map((h) => h[p]);
              const d = locked ? null : delta[p];
              return (
                <li key={p}>
                  <Link
                    href={`/app/progress/${p}`}
                    className="flex min-h-18 items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
                  >
                    <span className="flex w-28 shrink-0 flex-col">
                      <span className="flex items-center gap-2 text-15 font-medium text-text">
                        <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
                        {meta.name}
                      </span>
                      <span className="pl-4 text-13 text-text-2">
                        {locked ? "With Pro" : s?.label}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      {series.filter((x) => x != null).length >= 2 ? (
                        <Sparkline
                          data={series}
                          tone={meta.tone}
                          height={30}
                          showLast={false}
                          label={`${meta.name} score trend`}
                        />
                      ) : null}
                    </span>
                    <span className="flex w-14 shrink-0 flex-col items-end">
                      {locked ? (
                        <LockedValue className="h-8 text-17" />
                      ) : (
                        <span
                          className={cn(
                            "font-mono text-22",
                            s?.score == null ? "text-text-3" : "text-text",
                          )}
                        >
                          {s?.score ?? "—"}
                        </span>
                      )}
                      {d != null && d !== 0 ? (
                        <span
                          className={cn(
                            "font-mono text-13",
                            d > 0 ? "text-success-ink" : "text-danger-ink",
                          )}
                        >
                          {fmtSigned(d)}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {hasAny ? (
          <>
            <section aria-labelledby="week-compare">
              <SectionHeader title={<span id="week-compare">This week vs last week</span>} />
              <WeekTable
                thisWeek={compare.thisWeek}
                lastWeek={compare.lastWeek}
                unit={units.mass}
              />
            </section>

            <section aria-labelledby="consistency">
              <SectionHeader
                title={<span id="consistency">Consistency</span>}
                action={
                  <span className="pr-2 text-13 text-text-2">
                    <span className="font-mono text-text">{streak}</span>{" "}
                    {streak === 1 ? "week" : "weeks"} in a row
                  </span>
                }
              />
              <div className="rounded-card border border-border bg-surface p-4">
                <HeatStrip
                  cells={cells}
                  variant="grid"
                  tone="neutral"
                  cellSize={15}
                  label="Training days over the last 16 weeks"
                />
                <p className="mt-3 text-13 text-text-3">
                  16 weeks · each column is a week, Monday at the top
                </p>
              </div>
            </section>

            <section aria-labelledby="totals">
              <SectionHeader title={<span id="totals">All time</span>} />
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-border bg-border">
                <Total label="Workouts" value={fmtNumber(totals.workouts)} />
                <Total
                  label="Volume lifted"
                  value={fmtNumber(Math.round(toDisplayMass(totals.volumeKg, units.mass)))}
                  unit={units.mass}
                />
                <Total
                  label="Cardio"
                  value={fmtNumber(Math.round(totals.cardioTimeS / 3600))}
                  unit="hours"
                />
                <Total label="Personal records" value={fmtNumber(prCount)} />
              </dl>
            </section>
          </>
        ) : null}

        <nav aria-label="More progress">
          <ListGroup>
            <ListRow
              href="/app/progress/credo-ten"
              leading={<Trophy />}
              title="The Credo Ten"
              description="Ten benchmarks of a long, capable life"
              trailing={<ProBadge feature="credo_ten" />}
            />
            <ListRow
              href="/app/progress/volume"
              leading={<BarChart3 />}
              title="Volume"
              description="Weekly hard sets per muscle, patterns and load"
            />
            <ListRow
              href="/app/progress/history"
              leading={<CalendarDays />}
              title="History and records"
              description={
                hasAny ? "Every session and personal record" : "Your sessions will appear here"
              }
            />
            <ListRow
              href="/app/progress/body"
              leading={<Scale />}
              title="Body"
              description="Weight, resting heart rate, sleep and more"
            />
          </ListGroup>
        </nav>
      </div>
    </Screen>
  );
}

function Total({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="bg-surface px-4 py-4">
      <dt className="text-13 text-text-2">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1">
        <span className="font-mono text-22 text-text">{value}</span>
        {unit ? <span className="text-13 text-text-2">{unit}</span> : null}
      </dd>
    </div>
  );
}

function WeekTable({
  thisWeek,
  lastWeek,
  unit,
}: {
  thisWeek: WeekNumbers;
  lastWeek: WeekNumbers;
  unit: "lb" | "kg";
}) {
  const vol = (kg: number) => (kg > 0 ? fmtNumber(Math.round(toDisplayMass(kg, unit))) : "—");
  const rows: Array<{ label: string; a: string; b: string }> = [
    { label: "Strength sessions", a: String(thisWeek.strength), b: String(lastWeek.strength) },
    { label: `Volume, ${unit}`, a: vol(thisWeek.volumeKg), b: vol(lastWeek.volumeKg) },
    { label: "Cardio, min", a: String(thisWeek.cardioMin), b: String(lastWeek.cardioMin) },
    { label: "Mobility sessions", a: String(thisWeek.mobility), b: String(lastWeek.mobility) },
    {
      label: "Protein per day, g",
      a: thisWeek.proteinAvgG != null ? String(thisWeek.proteinAvgG) : "—",
      b: lastWeek.proteinAvgG != null ? String(lastWeek.proteinAvgG) : "—",
    },
  ];
  return (
    <table className="w-full overflow-hidden rounded-card border border-border bg-surface text-15">
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="px-4 py-2.5 text-left">
            <span className="sr-only">Measure</span>
          </th>
          <th scope="col" className="py-2.5 pl-2 text-right label-caps text-text">
            This week
          </th>
          <th scope="col" className="py-2.5 pr-4 pl-4 text-right label-caps text-text-3">
            Last week
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-b border-border last:border-b-0">
            <th scope="row" className="py-3 pl-4 text-left font-normal text-text-2">
              {r.label}
            </th>
            <td className="py-3 pl-2 text-right font-mono text-text">{r.a}</td>
            <td className="py-3 pr-4 pl-4 text-right font-mono text-text-3">{r.b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
