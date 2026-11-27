"use client";

import { useState } from "react";
import { ArrowUpRight, Award, CalendarDays, Minus, TrendingDown, Trophy } from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { Sheet } from "@/components/ui/sheet";
import {
  getExercise,
  type InsightKind,
  type ProgressionInsight,
  type Timestamp,
} from "@/domain";
import { fmtRelativeDay } from "@/components/progress/format";
import type { SessionItem } from "@/components/progress/sessions";

const INSIGHT_ICON: Record<InsightKind, React.ReactNode> = {
  pr: <Trophy />,
  increase: <ArrowUpRight />,
  deload: <TrendingDown />,
  plateau: <Minus />,
  milestone: <Award />,
};

/** "3 new records" / "1 lift stalled": the one-line summary of the progression notes. */
export function insightsSummary(insights: readonly ProgressionInsight[]): string {
  const records = insights.filter((i) => i.kind === "pr" || i.kind === "milestone").length;
  if (records > 0) return `${records} new ${records === 1 ? "record" : "records"}`;
  const ups = insights.filter((i) => i.kind === "increase").length;
  if (ups > 0) return `${ups} ${ups === 1 ? "lift" : "lifts"} moving up`;
  const n = insights.length;
  return `${n} ${n === 1 ? "lift" : "lifts"} to look at`;
}

/**
 * Today's two summary rows: the progression notes (a sheet with each lift, and the coach for a
 * stalled one) and the history (its last session's day). Each is one line; the detail is a tap away.
 */
export function TodayLinks({
  insights,
  recent,
  now,
  custom,
}: {
  insights: ProgressionInsight[];
  recent: SessionItem | null;
  now: Timestamp;
  custom?: Parameters<typeof getExercise>[1];
}) {
  const [open, setOpen] = useState(false);
  if (insights.length === 0 && !recent) return null;
  // A stalled lift is the question people bring to a coach: offer it, already asked.
  const stuck = insights.find((i) => i.kind === "plateau" || i.kind === "deload");
  const stuckName = stuck ? (getExercise(stuck.exerciseId, custom)?.name ?? stuck.title) : null;
  return (
    <nav aria-label="Progression and history" className="lg:col-span-2">
      <ListGroup>
        {insights.length > 0 ? (
          <ListRow
            onClick={() => setOpen(true)}
            leading={<Trophy />}
            title="Progression"
            trailing={<span className="text-13">{insightsSummary(insights)}</span>}
            chevron
            aria-haspopup="dialog"
          />
        ) : null}
        {recent ? (
          <ListRow
            href="/app/progress/history"
            leading={<CalendarDays />}
            title="History"
            trailing={
              <span className="max-w-48 truncate text-13">
                {recent.title} · {fmtRelativeDay(recent.at, now)}
              </span>
            }
          />
        ) : null}
      </ListGroup>
      <Sheet open={open} onOpenChange={setOpen} title="Progression">
        <ul className="-mx-1 overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
          {insights.map((i) => (
            <li key={`${i.kind}-${i.exerciseId}`}>
              <ListRow
                href={`/app/train/exercises/${i.exerciseId}`}
                leading={INSIGHT_ICON[i.kind]}
                title={getExercise(i.exerciseId, custom)?.name ?? i.title}
                description={
                  <>
                    <span className="block text-text">{i.title}</span>
                    <span className="block">{i.detail}</span>
                  </>
                }
              />
            </li>
          ))}
        </ul>
        {stuck && stuckName ? (
          <CoachEntry
            variant="row"
            className="mt-2 px-1"
            title={
              stuck.kind === "plateau"
                ? `Why has my ${stuckName} stalled?`
                : `Do I need a deload on ${stuckName}?`
            }
            prompt={
              stuck.kind === "plateau"
                ? `My ${stuckName} has stalled (${stuck.detail}). What should I change?`
                : `Credo suggests backing off on ${stuckName} (${stuck.detail}). Should I deload, and how?`
            }
          />
        ) : null}
      </Sheet>
    </nav>
  );
}
