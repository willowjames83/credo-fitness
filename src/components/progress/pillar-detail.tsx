"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { CoachEntry } from "@/components/coach";
import { BarChart } from "@/components/charts/bar-chart";
import { LineChart } from "@/components/charts/line-chart";
import { PercentileBar } from "@/components/charts/percentile-bar";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { useUserData } from "@/data/hooks";
import {
  PILLAR_WEIGHTS,
  addDaysToKey,
  currentProteinTargetG,
  dayKey,
  formatMass,
  proteinByDay,
  scoreHistory,
  strengthBreakdown,
  weekOverWeekDelta,
  type Pillar,
  type PillarScore,
} from "@/domain";
import type { StrengthBreakdown, StrengthSubscore } from "@/domain/scoring/strength";
import { toneFill, type Tone } from "@/components/ui/tone";
import { useNow, useScores, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { fmtDate, fmtSigned } from "./format";
import { ordinal, pillarLever, type Lever } from "./levers";
import { PILLAR_META } from "./pillar-meta";
import { ProGate } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";
import { FREE_TREND_WEEKS } from "@/lib/entitlements";

export function PillarDetail({ pillar }: { pillar: Pillar }) {
  const { data } = useUserData();
  const scores = useScores();
  const now = useNow();
  const units = useUnits();
  const meta = PILLAR_META[pillar];
  // Free keeps the Strength pillar; the others' scores and breakdowns are Pro. Trends: 4 weeks.
  const gateFeature = pillar === "strength" ? null : "pillar_scores";
  const trendWeeks = useCan("long_trends") ? 12 : FREE_TREND_WEEKS;
  const scoreVisible = useCan("pillar_scores") || gateFeature === null;

  const history = useMemo(
    () => scoreHistory(data, { weeks: trendWeeks, asOf: now }),
    [data, now, trendWeeks],
  );
  const delta = useMemo(() => weekOverWeekDelta(data, now)[pillar], [data, now, pillar]);
  const strength = useMemo(
    () => (pillar === "strength" ? strengthBreakdown(data, now, { unit: units.mass }) : null),
    [pillar, data, now, units.mass],
  );
  const score: PillarScore | undefined = scores?.pillars[pillar];
  const lever = score ? pillarLever(pillar, score, strength?.subscores) : null;
  const points = history
    .filter((h) => h[pillar] != null)
    .map((h) => ({ x: h.weekStart, y: h[pillar]! }));

  return (
    <Screen>
      <PageHeader
        title={meta.name}
        eyebrow="Pillar"
        back="/app/progress"
        size="md"
        description={meta.blurb}
      />
      {!score ? null : (
        <div className="flex flex-col gap-10">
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
              <p className="mt-3 text-13 text-text-3">
                {Math.round(PILLAR_WEIGHTS[pillar] * 100)}% of your Credo Score
                {strength?.demographic ? ` · compared with ${strength.demographic}` : ""}
              </p>
              {points.length >= 2 ? (
                <LineChart
                  className="mt-4"
                  tone={meta.tone}
                  height={170}
                  series={{ label: meta.name, points }}
                  formatX={(x) => fmtDate(x, now)}
                  formatY={(y) => String(Math.round(y))}
                  yDomain={[0, 100]}
                  label={`${meta.name} score over ${trendWeeks} weeks, from ${points[0]!.y} to ${points.at(-1)!.y}`}
                />
              ) : null}
            </section>
          </ProGate>

          {lever ? <LeverCard lever={lever} scored={score.score != null} /> : null}

          {pillar === "strength" && strength ? (
            <StrengthSubscores breakdown={strength} unit={units.mass} now={now} />
          ) : score.components.length > 0 ? (
            <ProGate feature={gateFeature} quiet>
              <Components score={score} tone={meta.tone} />
            </ProGate>
          ) : null}

          {pillar === "nutrition" ? <ProteinWeek /> : null}

          {pillar === "strength" ? (
            <Link
              href="/app/progress/volume"
              className="flex min-h-15 items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 active:bg-surface-2"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-15 font-medium text-text">Training volume</span>
                <span className="text-13 text-text-2">Weekly hard sets per muscle against your band</span>
              </span>
              <ChevronRight aria-hidden className="size-[18px] text-text-3" />
            </Link>
          ) : null}

          {scoreVisible && score.score != null ? (
            <CoachEntry
              title={`Why is my ${meta.name.toLowerCase()} score ${score.score}?`}
              description="Ask the coach what's behind it and what would move it most."
              prompt={`Why is my ${meta.name.toLowerCase()} score ${score.score}? What would move it most?`}
            />
          ) : null}
        </div>
      )}
    </Screen>
  );
}

function LeverCard({ lever, scored }: { lever: Lever; scored: boolean }) {
  return (
    <section aria-labelledby="lever-heading" className="rounded-card bg-surface-2 p-5">
      <h2 id="lever-heading" className="label-caps text-text-2">
        {scored ? "What would move it most" : "How to earn this score"}
      </h2>
      <p className="mt-2 text-17 font-semibold text-text">{lever.action}</p>
      <p className="mt-1 text-15 text-text-2">{lever.why}</p>
      <Button variant="secondary" href={lever.href} trailingIcon={<ArrowRight />} className="mt-4">
        {lever.cta}
      </Button>
    </section>
  );
}

function Components({
  score,
  tone,
}: {
  score: PillarScore;
  tone: (typeof PILLAR_META)[Pillar]["tone"];
}) {
  const total = score.components.reduce((a, c) => a + c.weight, 0) || 1;
  return (
    <section aria-labelledby="why-heading">
      <SectionHeader
        title={<span id="why-heading">Why this score</span>}
        description="Each part, its share of the score, and where you are."
      />
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {score.components.map((c) => (
          <li key={c.key} className="px-4 py-4">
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
  return (
    <section aria-labelledby="subscores-heading">
      <SectionHeader
        title={<span id="subscores-heading">Eight movements</span>}
        description="Best result in the last 90 days, as a percentile of people your age and sex."
      />
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {breakdown.subscores.map((s) => (
          <li key={s.key} className="px-4 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-15 font-medium text-text">
                {s.label}
                <span className="ml-2 font-mono text-13 font-normal text-text-3">
                  {Math.round(s.weight * 100)}%
                </span>
              </span>
              {s.score == null ? (
                <span className="shrink-0 font-mono text-17 text-text-3">—</span>
              ) : null}
            </div>
            <p className="mt-0.5 text-13 text-text-2">{subscoreLine(s, unit, now)}</p>
            <PercentileBar
              value={s.percentile}
              tone="strength"
              label={`${s.label} percentile`}
              showScale={false}
              className="mt-3"
            />
          </li>
        ))}
      </ul>
    </section>
  );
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

function ProteinWeek() {
  const { data } = useUserData();
  const now = useNow();
  const target = currentProteinTargetG(data, now);
  const byDay = proteinByDay(data.proteinEntries);
  const today = dayKey(now);
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(today, i - 6));
  const fmt = new Intl.DateTimeFormat("en-GB", { weekday: "narrow" });
  const bars = days.map((d) => {
    const [y, m, dd] = d.split("-").map(Number);
    return { label: fmt.format(new Date(y!, m! - 1, dd!)), value: byDay.get(d) ?? null };
  });
  const logged = bars.filter((b) => b.value != null).length;
  return (
    <section aria-labelledby="protein-week">
      <SectionHeader
        title={<span id="protein-week">Last 7 days</span>}
        description={
          target > 0
            ? `Dashed line: your ${target} g target. ${logged} of 7 days logged.`
            : undefined
        }
        action={
          <Link
            href="/app/protein"
            className="flex min-h-11 items-center px-2 font-medium text-text-2 hover:text-text"
          >
            Protein
          </Link>
        }
      />
      <div className="rounded-card border border-border bg-surface p-4">
        <BarChart
          data={bars}
          target={target || undefined}
          tone="nutrition"
          height={160}
          formatValue={(v) => `${Math.round(v)}`}
          label="Protein per day, last 7 days"
        />
      </div>
    </section>
  );
}
