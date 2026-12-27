"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { LineChart, type LinePoint } from "@/components/charts/line-chart";
import { StrengthWheel } from "@/components/charts/strength-wheel";
import { Disclosure } from "@/components/ui/disclosure";
import { weeksBetween, type MassUnit, type Sex } from "@/domain";
import type { StrengthBreakdown, StrengthSubscoreKey } from "@/domain/scoring/strength";
import { cn } from "@/lib/cn";
import { fmtDate, fmtSigned } from "./format";
import {
  WHEEL_ORDER,
  consistencyShare,
  levelLine,
  movementLine,
  movementShare,
  peers,
  subscoreLine,
  wedgeDescription,
} from "./strength-meaning";

/**
 * The Strength Score as a picture of what it means: the wheel (eight movements by percentile, the
 * typical line, consistency around the number), one sentence that says who it is measured
 * against, and the two parts that add up to it. Tapping a wedge says the same for that movement.
 */
export function StrengthScoreCard({
  breakdown,
  delta,
  shareLine,
  points,
  sex,
  unit,
  now,
}: {
  breakdown: StrengthBreakdown;
  /** Change from last week, or null. */
  delta: number | null;
  /** "35% of your Credo Score". */
  shareLine: string;
  /** The score by week, oldest first. */
  points: LinePoint[];
  sex: Sex | undefined;
  unit: MassUnit;
  now: number;
}) {
  const [selected, setSelected] = useState<StrengthSubscoreKey | null>(null);
  const { score, subscores, percentile, consistency } = breakdown;
  const measured = subscores.filter((s) => s.score != null).length;
  const picked = subscores.find((s) => s.key === selected) ?? null;
  const pickedShare = picked ? movementShare(breakdown, picked) : null;
  const first = points[0];
  const last = points.at(-1);

  return (
    <section
      aria-label="Strength score"
      className="overflow-hidden rounded-card border border-border bg-surface"
      data-testid="strength-score"
    >
      <div className="px-4 pt-4 pb-5 lg:grid lg:grid-cols-2 lg:items-center lg:gap-8">
        <StrengthWheel
          score={score.score}
          ring={consistency ? consistency.score : null}
          segments={WHEEL_ORDER.map((key) => {
            const s = subscores.find((x) => x.key === key)!;
            return {
              key,
              label: s.label,
              weight: s.weight,
              value: s.percentile,
              description: wedgeDescription(s),
            };
          })}
          selected={selected}
          onSelect={setSelected}
          label={`Strength score: ${score.score == null ? "not scored yet" : `${score.score}, ${score.label}`}. Eight movements`}
        />

        <div>
          <div aria-live="polite" className="mt-5" data-testid="strength-meaning">
            <p className="flex items-baseline justify-between gap-3 text-15">
              <span className="font-semibold text-strength-ink">
                {picked ? picked.label : score.label}
              </span>
              <span className="text-13 text-text-2">
                {picked ? (
                  pickedShare != null ? (
                    `${Math.round(pickedShare * 100)}% of this score`
                  ) : null
                ) : delta != null ? (
                  <>
                    <span
                      className={cn(
                        "font-mono text-15",
                        delta > 0
                          ? "text-success-ink"
                          : delta < 0
                            ? "text-danger-ink"
                            : "text-text",
                      )}
                    >
                      {fmtSigned(delta)}
                    </span>{" "}
                    vs last week
                  </>
                ) : null}
              </span>
            </p>
            {/* Two lines are always kept, so tapping round the wheel never moves the page. */}
            <p className="mt-1 min-h-17 font-display text-30 text-balance text-text">
              {picked ? movementLine(picked, sex) : levelLine(percentile, sex)}
            </p>
            <p className="mt-2 min-h-9 text-13 text-text-2">
              {picked ? (
                subscoreLine(picked, unit, now)
              ) : (
                <>
                  {measured > 0 ? (
                    <span className="flex items-center gap-2">
                      <svg aria-hidden width="20" height="2" className="shrink-0">
                        <line
                          x1="0"
                          x2="20"
                          y1="1"
                          y2="1"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeDasharray="3 4"
                        />
                      </svg>
                      Typical for {peers(sex)}
                    </span>
                  ) : null}
                  <span className="block">
                    {measured < subscores.length
                      ? `${measured} of ${subscores.length} movements measured so far.`
                      : "Tap a movement for its result."}
                  </span>
                </>
              )}
            </p>
          </div>

          {consistency && percentile != null ? (
            <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-4">
              <Part
                mark={<span className="h-3 w-2 rounded-[3px] bg-strength" />}
                name="Your lifts"
                value={percentile}
                share={1 - consistencyShare(breakdown)}
              />
              <Part
                mark={<span className="size-3 rounded-full border-2 border-text" />}
                name="Consistency"
                value={consistency.score}
                share={consistencyShare(breakdown)}
              />
            </dl>
          ) : null}

          <p className="mt-4 text-13 text-text-3">
            <Link
              href="/app/you/score"
              className="underline decoration-border-strong decoration-dotted underline-offset-4 hover:text-text"
              data-testid="category-share"
            >
              {shareLine}
            </Link>
          </p>
        </div>
      </div>

      {first && last && points.length >= 2 ? (
        <Disclosure
          className="border-t border-border"
          title="Trend"
          value={`${fmtSigned(last.y - first.y)} in ${weeksBetween(first.x, last.x)} wk`}
        >
          <LineChart
            tone="strength"
            height={150}
            series={{ label: "Strength", points }}
            formatX={(x) => fmtDate(x, now)}
            formatY={(y) => String(Math.round(y))}
            yDomain={[0, 100]}
            label={`Strength score by week, from ${first.y} to ${last.y}`}
          />
        </Disclosure>
      ) : null}
    </section>
  );
}

/** One of the two parts of the score, with the mark it has on the wheel. */
function Part({
  mark,
  name,
  value,
  share,
}: {
  mark: ReactNode;
  name: string;
  value: number;
  share: number;
}) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-13 text-text-2">
        <span aria-hidden className="flex size-3 items-center justify-center">
          {mark}
        </span>
        {name}
      </dt>
      <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-22 text-text">{Math.round(value)}</span>
        <span className="text-13 text-text-3">{Math.round(share * 100)}% of score</span>
      </dd>
    </div>
  );
}
