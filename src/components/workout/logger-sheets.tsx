"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Sheet, useSheetLeave } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { TextArea } from "@/components/ui/text-area";
import { ExercisePicker } from "@/components/exercises/exercise-picker";
import { CustomExerciseSheet } from "@/components/exercises/custom-exercise-sheet";
import { getExercise, type ExerciseDefinition, type Id, type UserData, type WorkoutExercise } from "@/domain";
import { supersetLabels } from "@/domain/engine/logging";
import { cn } from "@/lib/cn";

export interface ActionItem {
  label: string;
  description?: string;
  icon?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/** A thumb-friendly action list in a sheet (used for overflow menus). */
export function ActionSheet({
  open,
  onOpenChange,
  title,
  description,
  actions,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  actions: ActionItem[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <ActionList actions={actions} />
    </Sheet>
  );
}

/** The actions; choosing one unmounts the sheet first, since an action may change the route. */
function ActionList({ actions }: { actions: ActionItem[] }) {
  const leave = useSheetLeave();
  return (
      <ul className="-mx-2 flex flex-col">
        {actions.map((a) => (
          <li key={a.label}>
            <button
              type="button"
              disabled={a.disabled}
              onClick={() => leave(() => void a.onSelect())}
              className={cn(
                "flex min-h-14 w-full items-center gap-3 rounded-control px-2 text-left active:bg-surface-2 disabled:opacity-40",
                a.destructive ? "text-danger-ink" : "text-text",
              )}
            >
              {a.icon ? (
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 [&_svg]:size-[18px]", a.destructive ? "text-danger-ink" : "text-text-2")}>
                  {a.icon}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-col">
                <span className="text-15 font-medium">{a.label}</span>
                {a.description ? <span className="text-13 text-text-2">{a.description}</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
  );
}

/** Pick an exercise from the library (with a custom-exercise shortcut). */
export function PickExerciseSheet({
  open,
  onOpenChange,
  title,
  description,
  exclude,
  suggestions,
  suggestionsTitle,
  pickLabel,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: ReactNode;
  exclude?: ReadonlySet<Id>;
  suggestions?: ExerciseDefinition[];
  suggestionsTitle?: ReactNode;
  pickLabel?: string;
  onPick: (def: ExerciseDefinition) => void;
}) {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
        {open ? (
          <ExercisePicker
            exclude={exclude}
            suggestions={suggestions}
            suggestionsTitle={suggestionsTitle}
            pickLabel={pickLabel}
            onPick={(def) => {
              onOpenChange(false);
              onPick(def);
            }}
            onCreateCustom={() => {
              onOpenChange(false);
              setCreating(true);
            }}
          />
        ) : null}
      </Sheet>
      <CustomExerciseSheet open={creating} onOpenChange={setCreating} onSaved={onPick} />
    </>
  );
}

/** Reorder by moving exercises up and down (big targets, no drag precision needed). */
export function ReorderSheet({
  open,
  onOpenChange,
  exercises,
  data,
  onMove,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  exercises: WorkoutExercise[];
  data: Pick<UserData, "customExercises">;
  onMove: (from: number, to: number) => void;
}) {
  const labels = supersetLabels(exercises);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Reorder" description="Moving an exercise out of its superset makes it a straight set.">
      <ol className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
        {exercises.map((e, i) => {
          const name = getExercise(e.exerciseId, data.customExercises)?.name ?? e.exerciseId;
          return (
            <li key={e.id} className="flex min-h-15 items-center gap-2 pl-4 pr-1.5">
              <span className="w-7 shrink-0 font-mono text-13 text-text-3">{labels.get(e.id) ?? i + 1}</span>
              <span className={cn("min-w-0 flex-1 truncate text-15 font-medium", e.skipped ? "text-text-3 line-through" : "text-text")}>{name}</span>
              <IconButton label={`Move ${name} up`} icon={<ArrowUp />} disabled={i === 0} onClick={() => onMove(i, i - 1)} />
              <IconButton label={`Move ${name} down`} icon={<ArrowDown />} disabled={i === exercises.length - 1} onClick={() => onMove(i, i + 1)} />
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

/** Free-text notes (workout or exercise), saved on Done. */
export function NotesSheet({
  open,
  onOpenChange,
  title,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  initial: string;
  onSave: (text: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title}>
      {open ? <NotesForm initial={initial} onSave={(t) => (onSave(t), onOpenChange(false))} /> : null}
    </Sheet>
  );
}

function NotesForm({ initial, onSave }: { initial: string; onSave: (t: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <div className="flex flex-col gap-4">
      <TextArea label="Notes" hideLabel value={text} onChange={(e) => setText(e.target.value)} rows={4} autoFocus placeholder="How it went, what to change next time…" />
      <Button variant="primary" size="lg" block onClick={() => onSave(text)}>
        Save notes
      </Button>
    </div>
  );
}
