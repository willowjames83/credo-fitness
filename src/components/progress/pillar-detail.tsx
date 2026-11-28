"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Info } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { CoachEntry } from "@/components/coach";
import { LineChart } from "@/components/charts/line-chart";
import { PercentileBar } from "@/components/charts/percentile-bar";
import { IconButton } from "@/components/ui/icon-button";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { Sheet } from "@/components/ui/sheet";
import { PageHeader } from "@/components/ui/page-header";
import { Disclosure } from "@/components/ui/disclosure";
import { SectionHeader } from "@/components/ui/section-header";
import { useUserData } from "@/data/hooks";
import {
  categoryGoal,
  isExtraCategory,
  sharePercents,
  addDaysToKey,
  dayKey,
  formatMass,
  proteinByDay,
  scoreHistory,
  scoreMemo,
  strengthBreakdown,
  weekOverWeekDelta,
  type CategoryGoal,
  type CategoryScore,
  type Pillar,
  type ScoreCategory,
} from "@/domain";
import type { StrengthBreakdown, StrengthSubscore } from "@/domain/scoring/strength";
import { toneFill, type Tone } from "@/components/ui/tone";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { fmtDate, fmtSigned } from "./format";
import { ordinal, pillarLever, type Lever } from "./levers";
import { PILLAR_META, isPillar } from "./pillar-meta";
import { CategoryLog } from "@/components/checkin/category-log";
import { ProGate } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";
import { FREE_TREND_WEEKS } from "@/lib/entitlements";

/** A category's page: its score and trend, what builds it, and (for the daily check-ins) its log. */
export function PillarDetail({ pillar }: { pillar: ScoreCategory }) {
  const { data } = useUserData();
  const scores = useScores();
  const now = useNow();
  const units = useUnits();
  const meta = PILLAR_META[pillar];
  const [about, setAbout] = useState(false);
  // Free keeps the Strength pillar; the others' scores and breakdowns are Pro. Trends: 4 weeks.
  const gateFeature = pillar === "strength" ? null : "pillar_scores";
  const trendWeeks = useCan("long_trends") ? 12 : FREE_TREND_WEEKS;
  const scoreVisible = useCan("pillar_scores") || gateFeature === null;

  // Finished weeks are scored once per data change; the minute tick only rescores this week.
  const memo = useMemo(() => scoreMemo(data), [data]);
  const history = useMemo(
    () => scoreHistory(data, { weeks: trendWeeks, asOf: now, scoresAt: memo.at }),
    [data, now, trendWeeks, memo],
  );
  const delta = useMemo(() => weekOverWeekDelta(data, now)[pillar], [data, now, pillar]);
  const strength = useMemo(
    () => (pillar === "strength" ? strengthBreakdown(data, now, { unit: units.mass }) : null),
    [pillar, data, now, units.mass],
  );
  const score: CategoryScore | undefined = scores?.categories[pillar];
  const lever = scores && isPillar(pillar) ? pillarLever(pillar, scores.pillars[pillar], strength?.subscores) : null;
  // Its share of the total as this person set it up; 0 when it is switched off.
  const share = scores ? sharePercents(scores.shares)[pillar] : 0;
  const shareLine = share > 0 ? `${share}% of your Credo Score` : "Not counted in your Credo Score";
  const goal = useMemo(() => categoryGoal(data, now, pillar), [data, now, pillar]);
  const points = history
    .filter((h) => h.categories[pillar] != null)
    .map((h) => ({ x: h.weekStart, y: h.categories[pillar]! }));

  return (
    <Screen>
      <PageHeader
        title={meta.name}
        back="/app/progress"
        size="md"
        actions={
          <IconButton label={`About the ${meta.name.toLowerCase()} score`} icon={<Info />} onClick={() => setAbout(true)} />
        }
      />
      <Sheet open={about} onOpenChange={setAbout} title={`${meta.name} score`}>
        <p className="text-15 text-text-2">{meta.blurb}</p>
        <p className="mt-3 text-15 text-text-2">
          {shareLine}
          {strength?.demographic ? `, compared with ${strength.demographic}` : ""}.
        </p>
      </Sheet>
      {!score ? null : (
        <div className="flex flex-col gap-8">
          <ProGate
            feature={gateFeature}
            title={`Your ${meta.name.toLowerCase()} score`}
            description={`See what builds your ${meta.name.toLowerCase()} score and what would move it most. Everything you log here still counts.`}
          >
            <section
              aria-label={`${meta.name} score`}
              className="rounded-card border border-border bg-surface p-5"
            >
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 label-caps text-text-2">
                    <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
                    Score
                  </p>
                  <p className="mt-1 flex items-baseline gap-2">
                    <span
                      className={cn(
                        "font-display text-72 leading-none tracking-[-0.02em]",
                        score.score == null ? "text-text-3" : "text-text",
                      )}
                    >
                      {score.score ?? "—"}
                    </span>
                    <span className="text-15 text-text-2">{score.label}</span>
                  </p>
                </div>
                <p className="pb-2 text-right text-13 text-text-2">
                  {delta != null ? (
                    <span
                      className={cn(
                        "block font-mono text-17",
                        delta > 0
                          ? "text-success-ink"
                          : delta < 0
                            ? "text-danger-ink"
                            : "text-text",
                      )}
                    >
                      {fmtSigned(delta)}
                    </span>
                  ) : null}
                  {delta != null ? "vs last week" : null}
                </p>
              </div>
              <p className="mt-2 text-13 text-text-3">
                <Link href="/app/you/score" className="underline decoration-border-strong decoration-dotted underline-offset-4 hover:text-text" data-testid="category-share">
                  {shareLine}
                </Link>
              </p>
              {points.length >= 2 ? (
                <LineChart
                  className="mt-4"
                  tone={meta.tone}
                  height={150}
                  series={{ label: meta.name, points }}
                  formatX={(x) => fmtDate(x, now)}
                  formatY={(y) => String(Math.round(y))}
                  yDomain={[0, 100]}
                  label={`${meta.name} score over ${trendWeeks} weeks, from ${points[0]!.y} to ${points.at(-1)!.y}`}
                />
              ) : null}
            </section>
          </ProGate>

          <GoalCard goal={goal} tone={meta.tone} />

          {lever ? <LeverCard lever={lever} scored={score.score != null} /> : null}

          {isExtraCategory(pillar) ? <CategoryLog category={pillar} metrics={data.bodyMetrics} today={dayKey(now)} /> : null}

          {pillar === "strength" && strength ? (
            <StrengthSubscores breakdown={strength} unit={units.mass} now={now} />
          ) : score.components.length > 0 ? (
            <ProGate feature={gateFeature} quiet>
              <Components score={score} tone={meta.tone} />
            </ProGate>
          ) : null}

          {pillar === "nutrition" || pillar === "strength" ? (
            <ListGroup>
              {pillar === "nutrition" ? <ProteinWeekRow /> : null}
              {pillar === "strength" ? (
                <ListRow href="/app/progress/volume" title="Training volume" />
              ) : null}
            </ListGroup>
          ) : null}

          {scoreVisible && score.score != null ? (
            <CoachEntry
              variant="row"
              className="-mt-4 px-1"
              title={`Why is my ${meta.name.toLowerCase()} score ${score.score}?`}
              prompt={`Why is my ${meta.name.toLowerCase()} score ${score.score}? What would move it most?`}
            />
          ) : null}
        </div>
      )}
    </Screen>
  );
}

/** What success looks like here, and where the person stands against it this week or today. */
function GoalCard({ goal, tone }: { goal: CategoryGoal; tone: (typeof PILLAR_META)[Pillar]["tone"] }) {
  // Protein and Zone 2 are set (with their suggestions) on Targets; the rest on What counts.
  const href = goal.category === "cardio" || goal.category === "nutrition" ? "/app/you/targets" : "/app/you/score";
  const over = goal.limit && goal.value != null && !goal.met;
  return (
    <section aria-label="Goal" className="rounded-card border border-border bg-surface px-4 py-3.5" data-testid="category-goal">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-15 text-text-2">
          Goal: <span className="font-semibold text-text">{goal.label}</span>
        </p>
        <Link href={href} className="shrink-0 text-13 font-medium text-text-2 hover:text-text">
          Change
        </Link>
      </div>
      <Meter value={Math.round(goal.fraction * 100)} tone={over ? "warning" : tone} />
      <p className="mt-2 flex items-center gap-1.5 text-13 text-text-2" data-testid="category-goal-progress">
        {goal.met ? <Check aria-hidden className="size-4 text-success-ink" strokeWidth={3} /> : null}
        <span className={cn(goal.met && "font-medium text-text")}>
          {goal.progress}
          {goal.met ? (goal.limit ? ": within your limit" : ": goal met") : over ? ": over your limit" : ""}
        </span>
      </p>
    </section>
  );
}

/** The one thing that would move the score most, as a single linked row. */
function LeverCard({ lever, scored }: { lever: Lever; scored: boolean }) {
  return (
    <Link
      href={lever.href}
      aria-label={`${scored ? "What would move it most" : "How to earn this score"}: ${lever.action} ${lever.cta}`}
      className="flex items-center gap-3 rounded-card bg-surface-2 px-4 py-3 transition-colors hover:bg-surface-2/70"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-15 font-semibold text-text">{lever.action}</span>
        <span className="block text-13 text-text-2">{lever.why}</span>
      </span>
      <span className="shrink-0 text-13 font-medium text-text-2">{lever.cta}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
    </Link>
  );
}

function Components({
  score,
  tone,
}: {
  score: CategoryScore;
  tone: (typeof PILLAR_META)[Pillar]["tone"];
}) {
  const total = score.components.reduce((a, c) => a + c.weight, 0) || 1;
  return (
    <section aria-labelledby="why-heading">
      <SectionHeader title={<span id="why-heading">Why this score</span>} />
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {score.components.map((c) => (
          <li key={c.key} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-15 font-medium text-text">{c.label}</span>
              <span className="shrink-0 text-13 text-text-2">
                <span className="font-mono text-17 text-text">{c.score}</span>
                <span className="text-text-3">
                  {" "}
                  / 100 · {Math.round((c.weight / total) * 100)}%
                </span>
              </span>
            </div>
            <Meter value={c.score} tone={tone} />
            {c.detail ? <p className="mt-2 text-13 text-text-2">{c.detail}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Meter({ value, tone }: { value: number; tone: Tone }) {
  return (
    <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2">
      <span
        className={cn("block h-full rounded-full", toneFill[tone])}
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </span>
  );
}

function StrengthSubscores({
  breakdown,
  unit,
  now,
}: {
  breakdown: StrengthBreakdown;
  unit: "lb" | "kg";
  now: number;
}) {
  // The eight movements are the strength level: 80% of the score once consistency counts.
  const consistency = breakdown.score.components.find((c) => c.key === "consistency");
  const levelShare = consistency ? 1 - consistency.weight : 1;
  return (
    <section aria-labelledby="subscores-heading">
      <SectionHeader
        title={<span id="subscores-heading">Eight movements</span>}
        action={<span className="pr-2 text-13 text-text-2">Percentile, last 90 days</span>}
      />
      <ul className="divide-y divide-border rounded-card border border-border bg-surface" data-testid="strength-subscores">
        {breakdown.subscores.map((s) => (
          <li key={s.key}>
            <Disclosure
              title={
                <>
                  <span className="block truncate">
                    {s.label}
                    <span className="ml-2 font-mono text-13 font-normal text-text-3">{Math.round(s.weight * levelShare * 100)}%</span>
                  </span>
                  <span className="block truncate text-13 font-normal text-text-2">{s.keyLift?.name ?? "No result yet"}</span>
                </>
              }
              value={
                <span className="block text-right">
                  <span className={cn("block text-15", s.score == null ? "text-text-3" : "text-text")}>{subscoreValue(s, unit)}</span>
                  {s.percentile != null ? <span className="block text-13 text-text-2">{ordinal(s.percentile)}</span> : null}
                </span>
              }
              contentClassName="flex flex-col gap-2"
            >
              <p className="text-13 text-text-2">{subscoreLine(s, unit, now)}</p>
              <PercentileBar value={s.percentile} tone="strength" label={`${s.label} percentile`} showScale={false} />
            </Disclosure>
          </li>
        ))}
      </ul>
      {consistency ? (
        <div className="mt-3 rounded-card border border-border bg-surface px-4 py-3" data-testid="strength-consistency">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-15 font-medium text-text">
              Consistency
              <span className="ml-2 font-mono text-13 font-normal text-text-3">{Math.round(consistency.weight * 100)}%</span>
            </span>
            <span className="shrink-0 text-13 text-text-2">
              <span className="font-mono text-17 text-text">{consistency.score}</span>
              <span className="text-text-3"> / 100</span>
            </span>
          </div>
          <Meter value={consistency.score} tone="strength" />
          {consistency.detail ? <p className="mt-2 text-13 text-text-2">{consistency.detail}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/** The subscore's result at the right of its row: an e1RM, a load per hand, reps or seconds. */
function subscoreValue(s: StrengthSubscore, unit: "lb" | "kg"): string {
  if (!s.keyLift || s.value == null) return "—";
  if (s.unit === "kg" && s.e1rmKg != null) return formatMass(s.e1rmKg, unit);
  if (s.unit === "kg") return formatMass(s.value, unit);
  return `${Math.round(s.value)} ${s.unit === "reps" ? "reps" : "s"}`;
}

function subscoreLine(s: StrengthSubscore, unit: "lb" | "kg", now: number): string {
  if (!s.keyLift || s.value == null) return "No result yet. Log a set or a benchmark to score it.";
  const when = s.at ? ` · ${fmtDate(s.at, now)}` : "";
  if (s.unit === "kg" && s.e1rmKg != null) {
    return `${s.keyLift.name} · est. 1RM ${formatMass(s.e1rmKg, unit)} · ${s.relativeStrength?.toFixed(2)}× bodyweight${when}`;
  }
  if (s.unit === "kg")
    return `${s.keyLift.name} · ${formatMass(s.value, unit)} per hand · ${s.relativeStrength?.toFixed(2)}× bodyweight${when}`;
  if (s.key === "upper_pull" && s.relativeStrength != null)
    return `${s.keyLift.name} · ${Math.round(s.value)} reps${when}`;
  const pct = s.percentile != null ? ` · ${ordinal(s.percentile)} percentile` : "";
  return `${s.keyLift.name} · ${Math.round(s.value)} ${s.unit === "reps" ? "reps" : "s"}${pct}${when}`;
}

/** The week's protein as one row; the chart lives on the Protein screen. */
function ProteinWeekRow() {
  const { data } = useUserData();
  const now = useNow();
  const byDay = proteinByDay(data.proteinEntries);
  const today = dayKey(now);
  const logged = Array.from({ length: 7 }, (_, i) => addDaysToKey(today, i - 6)).filter((d) => byDay.has(d)).length;
  return (
    <ListRow
      href="/app/protein"
      title="Protein, last 7 days"
      trailing={<span className="text-13">{logged} of 7 days logged</span>}
    />
  );
}
