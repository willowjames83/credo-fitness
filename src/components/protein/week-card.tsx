"use client";

import { useMemo } from "react";
import { BarChart } from "@/components/charts";
import { Card, SectionHeader, Stat } from "@/components/ui";
import {
  proteinStreakDays,
  type DayKey,
  type ProteinEntry,
  type UserData,
} from "@/domain";
import { proteinWeek } from "@/domain/nutrition/pacing";
import { weekdayInitial } from "./format";

/** Seven days against the target: days hit, average and streak. */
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

  return (
    <section aria-labelledby="week-heading" className="flex flex-col">
      <SectionHeader title={<span id="week-heading">Last 7 days</span>} />
      <Card padding="md" className="flex flex-col gap-4">
        {week.daysLogged === 0 ? (
          <p className="text-15 text-text-2">Your week fills in as you log.</p>
        ) : (
          <>
            <BarChart
              data={week.days.map((d) => ({
                label: weekdayInitial(d.day),
                value: d.grams || null,
              }))}
              target={target > 0 ? target : undefined}
              tone="nutrition"
              height={130}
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

    </section>
  );
}
