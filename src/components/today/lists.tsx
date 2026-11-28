"use client";

import { useState } from "react";
import { ArrowUpRight, Award, Minus, TrendingDown, Trophy } from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { Sheet } from "@/components/ui/sheet";
import {
  getExercise,
  nextUp,
  type InsightKind,
  type LastSession,
  type MassUnit,
  type ProgressionInsight,
  type Timestamp,
} from "@/domain";
import { fmtRelativeDay } from "@/components/progress/format";
import { recordText } from "@/components/workout/format";

const INSIGHT_ICON: Record<InsightKind, React.ReactNode> = {
  pr: <Trophy />,
  increase: <ArrowUpRight />,
  deload: <TrendingDown />,
  plateau: <Minus />,
  milestone: <Award />,
};

type Custom = Parameters<typeof getExercise>[1];

/**
 * The last session in one line: its records when it set any ("2 records · Squat 245 lb"), else
 * its size. A deload says so: lighter on purpose, not a bad day.
 */
export function lastSessionLine(last: LastSession, unit: MassUnit, custom?: Custom): string {
  const n = last.records.length;
  if (n > 0) {
    const top = last.records[0]!;
    const name = getExercise(top.exerciseId, custom)?.name ?? top.exerciseId;
    const r = recordText(top, unit);
    return `${n} ${n === 1 ? "record" : "records"} · ${name} ${r.value}`;
  }
  return `${last.sets} sets${last.isDeload ? " · deload" : ""}`;
}

/** What the next session changes, in one line; null when nothing moved. */
export function nextTimeLine(
  insights: readonly ProgressionInsight[],
  custom?: Custom,
): string | null {
  const { increases, stalls } = nextUp(insights);
  const name = (i: ProgressionInsight) => getExercise(i.exerciseId, custom)?.name ?? i.exerciseId;
  if (increases.length > 0) {
    const first = increases[0]!;
    const lead = `${name(first)} ${first.title.replace(/^Up to/, "up to")}`;
    return increases.length === 1 ? lead : `${increases.length} lifts go up · ${lead}`;
  }
  const stall = stalls[0];
  if (stall) return `${name(stall)}: ${stall.title.charAt(0).toLowerCase()}${stall.title.slice(1)}`;
  return null;
}

/**
 * Today's two rows between sessions: what the last session did (opens it) and what goes up next
 * time (a sheet with each lift, and the coach for a stalled one). Each is one line.
 */
export function TodayLinks({
  insights,
  last,
  now,
  unit,
  custom,
}: {
  insights: ProgressionInsight[];
  last: LastSession | null;
  now: Timestamp;
  unit: MassUnit;
  custom?: Custom;
}) {
  const [open, setOpen] = useState(false);
  const next = nextTimeLine(insights, custom);
  if (!last && insights.length === 0) return null;
  // A stalled lift is the question people bring to a coach: offer it, already asked.
  const stuck = insights.find((i) => i.kind === "plateau" || i.kind === "deload");
  const stuckName = stuck ? (getExercise(stuck.exerciseId, custom)?.name ?? stuck.title) : null;
  return (
    <nav aria-label="Last session and next" className="lg:col-span-2">
      <ListGroup>
        {last ? (
          <ListRow
            href={`/app/progress/history/${encodeURIComponent(last.workoutId)}`}
            leading={last.records.length > 0 ? <Trophy className="text-ember-ink" /> : undefined}
            title={`${last.name} · ${fmtRelativeDay(last.at, now)}`}
            description={
              <span data-testid="last-session">{lastSessionLine(last, unit, custom)}</span>
            }
          />
        ) : null}
        {insights.length > 0 ? (
          <ListRow
            onClick={() => setOpen(true)}
            title="Next time"
            description={
              <span data-testid="next-time">
                {next ?? `Notes on ${insights.length} ${insights.length === 1 ? "lift" : "lifts"}`}
              </span>
            }
            chevron
            aria-haspopup="dialog"
          />
        ) : null}
      </ListGroup>
      <Sheet open={open} onOpenChange={setOpen} title="Your lifts">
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
