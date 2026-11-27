"use client";

import { useMemo } from "react";
import { BarChart } from "@/components/charts";
import { Card, ProgressBar, SectionHeader, Stat } from "@/components/ui";
import {
  nutritionScore,
  proteinStreakDays,
  type DayKey,
  type ProteinEntry,
  type UserData,
} from "@/domain";
import { proteinWeek } from "@/domain/nutrition/pacing";
import { weekdayInitial } from "./format";

/** Seven days against the target, days hit, average, streak and the nutrition score. */
export function ProteinWeekCard({
  data,
  entries,
  today,
  now,
  target,
}: {
  data: UserData;
  entries: readonly ProteinEntry[];
  today: DayKey;
  now: number;
  target: number;
}) {
  const week = useMemo(() => proteinWeek(entries, today, target), [entries, today, target]);
  const withEntries = useMemo(() => ({ ...data, proteinEntries: [...entries] }), [data, entries]);
  const streak = proteinStreakDays(withEntries, now);
  const score = nutritionScore(withEntries, now);

  return (
    <section aria-labelledby="week-heading" className="flex flex-col">
      <SectionHeader title={<span id="week-heading">Last 7 days</span>} />
      <Card padding="lg" className="flex flex-col gap-5">
        {week.daysLogged === 0 ? (
          <p className="text-15 text-text-2">
            Your week fills in as you log. Hit about 90% of your target to count a day, and string
            days together for a streak.
          </p>
        ) : (
          <>
            <BarChart
              data={week.days.map((d) => ({
                label: weekdayInitial(d.day),
                value: d.grams || null,
              }))}
              target={target > 0 ? target : undefined}
              tone="nutrition"
              height={150}
              formatValue={(v) => `${Math.round(v)}`}
              label={`Protein per day over the last 7 days: ${week.days.map((d) => `${d.grams} g`).join(", ")}. Target ${target} g.`}
            />
            <div className="grid grid-cols-3 gap-3 border-t border-border pt-4">
              <Stat size="sm" label="Days hit" value={`${week.daysHit}/7`} />
              <Stat size="sm" label="Average" value={week.averageG} unit="g" />
              <Stat size="sm" label="Streak" value={streak} unit={streak === 1 ? "day" : "days"} />
            </div>
          </>
        )}
      </Card>

      <Card padding="lg" className="mt-3 flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="label-caps text-text-2">Nutrition score</span>
            <span className="text-15 font-semibold text-text">
              {score.score === null ? "Not scored yet" : score.label}
            </span>
          </div>
          <span
            className="font-mono text-44 leading-none font-medium tracking-[-0.03em] text-text tabular-nums"
            data-testid="nutrition-score"
          >
            {score.score ?? "—"}
          </span>
        </div>
        {score.score === null ? (
          <p className="text-13 text-text-2">
            Log protein on any day this week to get a score. It is protein only: how close you get
            to your target (60%) and how many of the last 7 days you log (40%).
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {score.components.map((c) => (
              <div key={c.key} className="flex flex-col gap-1.5">
                <ProgressBar
                  tone="nutrition"
                  size="sm"
                  value={c.score}
                  label={`${c.key === "protein" ? "Hitting your target" : "Logging"} · ${Math.round(c.weight * 100)}%`}
                  valueLabel={<span className="font-mono tabular-nums">{c.score}</span>}
                />
                {c.detail ? <span className="text-13 text-text-2">{c.detail}</span> : null}
              </div>
            ))}
            <p className="text-13 text-text-3">
              Days within 10% of target score full marks. The window is the last 7 days, ending
              yesterday until you log today.
            </p>
          </div>
        )}
      </Card>
    </section>
  );
}
