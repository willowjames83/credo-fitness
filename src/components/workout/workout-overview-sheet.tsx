"use client";

import { Check, Plus } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { exerciseLogged, sessionVolume, type CustomLookup, type ExerciseDefinition, type Id, type MassUnit, type Workout } from "@/domain";
import { prescriptionLine } from "@/lib/programming";
import { setText, volumeText } from "./format";

/**
 * The whole workout at a glance, from the logger: time, weight lifted and sets so far, then every
 * exercise with where it stands (done: what it added; part done: how many sets; not started: the
 * plan). A row opens that exercise's page; Add and Finish sit here too.
 */
export function WorkoutOverviewSheet({
  open,
  onOpenChange,
  workout,
  labels,
  defOf,
  custom,
  unit,
  elapsed,
  activeId,
  onSelect,
  onAdd,
  onFinish,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  workout: Workout;
  labels: Map<Id, string>;
  defOf: (exerciseId: string) => ExerciseDefinition | undefined;
  custom?: CustomLookup;
  unit: MassUnit;
  /** "45:12" (or the day, for a past workout). */
  elapsed: string;
  activeId: Id | null;
  onSelect: (id: Id) => void;
  onAdd: () => void;
  onFinish: () => void;
}) {
  const list = workout.exercises;
  const volume = sessionVolume(workout, custom);
  const doneSets = list.reduce((a, e) => a + e.sets.filter((s) => s.completedAt).length, 0);
  const totalSets = list.reduce((a, e) => a + e.sets.length, 0);
  const stats = [
    { label: "Time", value: elapsed },
    { label: "Lifted", value: volumeText(volume.volumeLoadKg, unit) },
    { label: "Sets", value: `${doneSets}/${totalSets}` },
  ];
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={workout.name}
      footer={
        <Button variant="ember" size="lg" block leadingIcon={<Check />} onClick={onFinish}>
          Finish
        </Button>
      }
    >
      <dl className="grid grid-cols-3 gap-2 border-b border-border pb-4" data-testid="workout-overview-stats">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <dt className="text-13 text-text-2">{s.label}</dt>
            <dd className="truncate font-mono text-17 text-text">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center justify-between pt-4 pb-2">
        <h3 className="text-17 font-semibold text-text">
          <span className="font-mono">{list.length}</span> {list.length === 1 ? "exercise" : "exercises"}
        </h3>
        <Button variant="secondary" size="sm" leadingIcon={<Plus />} onClick={onAdd}>
          Add
        </Button>
      </div>

      <ol aria-label="Exercises" className="-mx-2 flex flex-col">
        {list.map((e, i) => {
          const def = defOf(e.exerciseId);
          const name = def?.name ?? "Exercise";
          const r = exerciseLogged(e, custom);
          const tag = labels.get(e.id);
          const status = r.skipped
            ? "Skipped"
            : r.finished
              ? [
                  `${r.workingSets} ${r.workingSets === 1 ? "set" : "sets"}`,
                  r.top ? setText(r.top, def?.tracking, unit, { withUnit: true, perSide: def?.perSide }) : null,
                  r.volumeKg > 0 ? volumeText(r.volumeKg, unit) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : r.done > 0
                ? `${r.done}/${r.total} logged`
                : prescriptionLine(e, unit, def);
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onSelect(e.id)}
                aria-current={e.id === activeId ? "step" : undefined}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 rounded-control px-2 py-2 text-left transition-colors active:bg-surface-2",
                  e.id === activeId && "bg-surface-2/70",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-13",
                    r.finished && !r.skipped ? "bg-success text-bg" : "bg-surface-2 text-text-2",
                  )}
                >
                  {r.finished && !r.skipped ? <Check className="size-4" strokeWidth={3} /> : (tag ?? i + 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    {/* The circle shows the tag until the exercise is done; then the tag moves here. */}
                    {tag && r.finished && !r.skipped ? <span className="shrink-0 font-mono text-13 text-text-2">{tag}</span> : null}
                    <span className={cn("truncate text-15 font-medium", r.skipped ? "text-text-3 line-through" : "text-text")}>{name}</span>
                  </span>
                  <span
                    className={cn("block truncate font-mono text-13", r.finished && !r.skipped ? "text-success-ink" : r.done > 0 ? "text-text" : "text-text-2")}
                    data-testid="overview-status"
                  >
                    {status}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
