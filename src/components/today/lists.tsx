"use client";

import { useState } from "react";
import { ArrowUp, Award, Minus, TrendingDown, Trophy } from "lucide-react";
import { CoachEntry } from "@/components/coach";
import { ListRow } from "@/components/ui/list-row";
import { ListGroup } from "@/components/ui/list-row";
import { Sheet } from "@/components/ui/sheet";
import {
  getExercise,
  nextUp,
  type ExerciseOutcome,
  type InsightKind,
  type LastSession,
  type MassUnit,
  type ProgressionInsight,
  type Timestamp,
} from "@/domain";
import { fmtRelativeDay } from "@/components/progress/format";
import { nextStepText, recordText } from "@/components/workout/format";

const INSIGHT_ICON: Record<Exclude<InsightKind, "increase">, React.ReactNode> = {
  pr: <Trophy />,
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

/**
 * What the next session raises, in one line, from the last session's steps (the same rows as its
 * summary's "Goes up next time"): "3 lifts go up · Back Squat 135 → 145 lb". Without a rise, a
 * stalled lift; null when nothing moved.
 */
export function nextTimeLine(
  steps: readonly ExerciseOutcome[],
  insights: readonly ProgressionInsight[],
  unit: MassUnit,
  custom?: Custom,
): string | null {
  const def = (id: string) => getExercise(id, custom);
  const first = steps[0];
  if (first?.next) {
    const lead = `${def(first.exerciseId)?.name ?? first.exerciseId} ${nextStepText(first.next, unit, def(first.exerciseId)?.perSide)}`;
    return steps.length === 1 ? lead : `${steps.length} lifts go up · ${lead}`;
  }
  const stall = nextUp(insights).stalls[0];
  if (stall) return `${def(stall.exerciseId)?.name ?? stall.exerciseId}: ${stall.title.charAt(0).toLowerCase()}${stall.title.slice(1)}`;
  return null;
}

/**
 * Today's two rows between sessions: what the last session did (opens it) and what goes up next
 * time (a sheet with each lift the last session moved up, the other notes, and the coach for a
 * stalled one). Each is one line.
 */
export function TodayLinks({
  insights,
  steps,
  last,
  now,
  unit,
  custom,
}: {
  insights: ProgressionInsight[];
  /** The last session's "goes up next time" steps (`nextTimeSteps`). */
  steps: ExerciseOutcome[];
  last: LastSession | null;
  now: Timestamp;
  unit: MassUnit;
  custom?: Custom;
}) {
  const [open, setOpen] = useState(false);
  const next = nextTimeLine(steps, insights, unit, custom);
  // The sheet: the last session's rises (as its summary lists them), then the other notes. An
  // increase note is the same comparison, so only lifts the last session did not train add one.
  const stepIds = new Set(steps.map((s) => s.exerciseId));
  const notes = insights.filter((i) => i.kind !== "increase" || !stepIds.has(i.exerciseId));
  const count = steps.length + notes.length;
  if (!last && count === 0) return null;
  // A stalled lift is the question people bring to a coach: offer it, already asked.
  const stuck = insights.find((i) => i.kind === "plateau" || i.kind === "deload");
  const stuckName = stuck ? (getExercise(stuck.exerciseId, custom)?.name ?? stuck.title) : null;
  const nameOf = (id: string) => getExercise(id, custom)?.name ?? id;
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
        {count > 0 ? (
          <ListRow
            onClick={() => setOpen(true)}
            title="Next time"
            description={
              <span data-testid="next-time">
                {next ?? `Notes on ${count} ${count === 1 ? "lift" : "lifts"}`}
              </span>
            }
            chevron
            aria-haspopup="dialog"
          />
        ) : null}
      </ListGroup>
      <Sheet open={open} onOpenChange={setOpen} title="Your lifts">
        <ul className="-mx-1 overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
          {steps.map((s) => (
            <li key={`step-${s.exerciseId}`}>
              <ListRow
                href={`/app/train/exercises/${s.exerciseId}`}
                leading={<ArrowUp className="text-success-ink" />}
                title={nameOf(s.exerciseId)}
                description={
                  <span className="font-mono text-text">
                    {nextStepText(s.next!, unit, getExercise(s.exerciseId, custom)?.perSide)}
                  </span>
                }
              />
            </li>
          ))}
          {notes.map((i) => (
            <li key={`${i.kind}-${i.exerciseId}`}>
              <ListRow
                href={`/app/train/exercises/${i.exerciseId}`}
                leading={i.kind === "increase" ? <ArrowUp className="text-success-ink" /> : INSIGHT_ICON[i.kind]}
                title={nameOf(i.exerciseId)}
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
