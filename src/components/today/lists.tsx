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
import { nextStepText, recordText, setText } from "@/components/workout/format";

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
    const def = getExercise(top.exerciseId, custom);
    // An e1RM record by its estimate; a set record by its set ("Hammer Curl 20 lb × 12").
    const what = r.value ?? setText(top.set, def?.tracking, unit, { withUnit: true, perSide: def?.perSide });
    return `${n} ${n === 1 ? "record" : "records"} · ${name} ${what}`;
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

export interface LiftNoteRow {
  exerciseId: string;
  /** The one line: what goes up next time ("+5 lb", "+1 rep a set"), else the note's title. */
  line: string;
  /** The lift set a record last session. */
  record: boolean;
  /** What the row is about, for its icon. */
  kind: "up" | Exclude<InsightKind, "increase">;
}

/**
 * The "Your lifts" sheet as one row per lift, in one wording: each lift the last session moves
 * up (its step), then lifts whose next session goes up without having been trained last time
 * (their increase, same wording), then the other notes. A record is a mark on the lift's row,
 * not a row of its own; a stalled or reset lift keeps its note.
 */
export function liftNoteRows(
  steps: readonly ExerciseOutcome[],
  insights: readonly ProgressionInsight[],
  unit: MassUnit,
  custom?: Custom,
): LiftNoteRow[] {
  const rows = new Map<string, LiftNoteRow>();
  const perSide = (id: string) => getExercise(id, custom)?.perSide;
  for (const s of steps) {
    if (!s.next) continue;
    rows.set(s.exerciseId, { exerciseId: s.exerciseId, line: nextStepText(s.next, unit, perSide(s.exerciseId)), record: false, kind: "up" });
  }
  // Increases first (they read like steps), then stalls and resets, then milestones.
  const order: Record<InsightKind, number> = { increase: 0, deload: 1, plateau: 2, pr: 3, milestone: 4 };
  for (const i of [...insights].sort((a, b) => order[a.kind] - order[b.kind])) {
    const row = rows.get(i.exerciseId);
    if (i.kind === "pr") {
      if (row) row.record = true;
      else rows.set(i.exerciseId, { exerciseId: i.exerciseId, line: i.title, record: true, kind: "pr" });
      continue;
    }
    if (row) {
      // A stall or reset says more than a step; an increase is the same comparison as the step.
      if (i.kind === "deload" || i.kind === "plateau") Object.assign(row, { line: i.title, kind: i.kind });
      continue;
    }
    rows.set(i.exerciseId, { exerciseId: i.exerciseId, line: i.title, record: false, kind: i.kind === "increase" ? "up" : i.kind });
  }
  return [...rows.values()];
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
  const rows = liftNoteRows(steps, insights, unit, custom);
  const count = rows.length;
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
        <ul
          className="-mx-1 overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border"
          data-testid="lift-notes"
        >
          {rows.map((r) => (
            <li key={r.exerciseId}>
              <ListRow
                href={`/app/train/exercises/${r.exerciseId}`}
                leading={
                  r.record ? (
                    <Trophy className="text-ember-ink" />
                  ) : r.kind === "up" ? (
                    <ArrowUp className="text-success-ink" />
                  ) : (
                    INSIGHT_ICON[r.kind]
                  )
                }
                title={nameOf(r.exerciseId)}
                description={
                  <span data-testid="lift-note">
                    <span className={r.kind === "up" ? "font-mono text-text" : "text-text"}>{r.line}</span>
                    {r.record && r.kind !== "pr" ? <span className="text-ember-ink"> · new record</span> : null}
                  </span>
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
