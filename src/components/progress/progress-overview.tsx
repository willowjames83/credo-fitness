"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { ShareButton } from "@/components/share";
import { HeatStrip } from "@/components/charts/heat-strip";
import { useWidth } from "@/components/charts/use-width";
import { LineChart } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useUserData } from "@/data/hooks";
import { volumeText } from "@/components/workout/format";
import {
  keyLifts,
  scoreHistory,
  scoreMemo,
  startOfIsoWeek,
  trainingStreakWeeks,
  weekOverWeekDelta,
  weeksBetween,
  weekVolume,
  type UserData,
} from "@/domain";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { activityCells } from "./compare";
import { LiftList } from "./lifts";
import { fmtDate, fmtSigned } from "./format";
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
  // This week's load × reps, so the hub answers "how much did I lift" without opening Volume.
  const liftedThisWeek = useMemo(
    () => (now === 0 ? 0 : weekVolume(data, startOfIsoWeek(now), now).volumeLoadKg),
    [data, now],
  );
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

  // Finished weeks are scored once per data change; switching range or the minute tick reuses them.
  const memo = useMemo(() => scoreMemo(data), [data]);
  const history = useMemo(
    () => scoreHistory(data, { weeks, asOf: now, scoresAt: memo.at }),
    [data, weeks, now, memo],
  );
  const delta = useMemo(() => weekOverWeekDelta(data, now), [data, now]);
  const lifts = useMemo(() => keyLifts(data, now), [data, now]);
  const cells = useMemo(() => activityCells(data, now, 16), [data, now]);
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

      <div className="flex flex-col gap-8">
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
              height={168}
              minSpan={10}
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

        {lifts.length > 0 ? (
          <section aria-labelledby="lifts-heading">
            {/* Each row says what its change compares against ("since 5 Oct"). */}
            <SectionHeader title={<span id="lifts-heading">Lifts</span>} />
            <LiftList
              lifts={lifts}
              unit={units.mass}
              now={now}
              custom={data.customExercises}
              label="Key lifts"
            />
            <Link
              href="/app/progress/lifts"
              className="mt-1 flex min-h-11 items-center justify-end gap-1 text-13 font-medium text-text-2 transition-colors hover:text-text"
            >
              All lifts
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </section>
        ) : null}

        <section aria-labelledby="pillars-heading">
          <SectionHeader
            title={<span id="pillars-heading">What counts</span>}
            action={
              <Link href="/app/you/score" className="text-13 font-medium text-text-2 hover:text-text">
                Change
              </Link>
            }
          />
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {(scores?.enabled ?? PILLAR_ORDER).map((p) => {
              const meta = PILLAR_META[p];
              const s = scores?.categories[p];
              const locked = !pillarScores && p !== "strength";
              const series = locked ? [] : history.map((h) => h.categories[p]);
              const d = locked ? null : delta[p];
              return (
                <li key={p}>
                  <Link
                    href={`/app/progress/${p}`}
                    className="flex min-h-16 items-center gap-4 px-4 py-2.5 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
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
              {/* Each day's sessions live in History: the grid opens it (no hover-only day labels). */}
              <Link
                href="/app/progress/history"
                aria-label="Training days over the last 16 weeks. Open history"
                className="block rounded-card border border-border bg-surface p-4 transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
              >
                <ConsistencyGrid cells={cells} />
              </Link>
            </section>
          </>
        ) : null}

        <nav aria-label="More progress">
          <ListGroup>
            <ListRow
              href="/app/progress/credo-ten"
              title="The Credo Ten"
              trailing={<ProBadge feature="credo_ten" />}
            />
            <ListRow
              href="/app/progress/volume"
              title="Volume"
              description={liftedThisWeek > 0 ? `${volumeText(liftedThisWeek, units.mass)} lifted this week` : undefined}
            />
            <ListRow href="/app/progress/history" title="History and records" />
            <ListRow href="/app/progress/body" title="Body" />
          </ListGroup>
        </nav>
      </div>
    </Screen>
  );
}

/** The 16-week grid, its cells sized to fit the card (15 px, smaller on a 320 px phone). */
function ConsistencyGrid({ cells }: { cells: Parameters<typeof HeatStrip>[0]["cells"] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const weeks = Math.ceil(cells.length / 7);
  // gap = round(cell / 5): solve weeks × cell + (weeks − 1) × gap ≤ width.
  const fit = width > 0 ? Math.floor((width + 3) / (weeks * 1.2)) : 15;
  return (
    <div ref={ref}>
      <HeatStrip
        cells={cells}
        variant="grid"
        tone="neutral"
        cellSize={Math.max(8, Math.min(15, fit))}
        label="Training days over the last 16 weeks. Each column is a week, Monday at the top"
      />
    </div>
  );
}
