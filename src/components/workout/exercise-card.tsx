"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Check, Ellipsis, Info, TrendingDown, TrendingUp, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FavoriteToggle } from "@/components/exercises/favorite-toggle";
import {
  isBarbellLoaded,
  type AutoregulationHint,
  type ExerciseDefinition,
  type MassUnit,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/domain";
import type { PreviousPerformance, SetPatch } from "@/domain/engine/logging";
import { cn } from "@/lib/cn";
import { loadText, restText, setText, targetText } from "./format";
import { SetEditor } from "./set-editor";

export interface ExerciseCardProps {
  exercise: WorkoutExercise;
  def: ExerciseDefinition | undefined;
  unit: MassUnit;
  index: number;
  total: number;
  supersetLabel?: string;
  /** Partner names for the superset caption. */
  supersetWith?: string[];
  previous: PreviousPerformance | null;
  note: string | null;
  selectedSetId: string | null;
  hint: AutoregulationHint | null;
  onSelectSet: (setId: string) => void;
  onChangeSet: (setId: string, patch: SetPatch, cascade: boolean) => void;
  onUncheck: (setId: string) => void;
  onRemoveSet: (setId: string) => void;
  onAddSet: () => void;
  onApplyHint: (kg: number) => void;
  onDismissHint: () => void;
  onOpenInfo: () => void;
  onOpenActions: () => void;
  onOpenPlates: (kg: number) => void;
  onUnskip: () => void;
}

/** The one exercise in focus: what to do, why this load, last time, and the sets. */
export function ExerciseCard(p: ExerciseCardProps) {
  const { exercise: ex, def, unit } = p;
  const name = def?.name ?? "Unknown exercise";
  const working = ex.sets.filter((s) => s.kind === "working");
  const rec = loadText(ex.recommendedKg, unit, def?.perSide);
  const barbell = def ? isBarbellLoaded(def) : false;
  const selected = ex.sets.find((s) => s.id === p.selectedSetId) ?? null;
  const hintBeforeId = selected && !selected.completedAt ? selected.id : null;
  const hintAtEnd = hintBeforeId === null;
  const hintEl = p.hint && p.hint.action !== "hold" ? (
        <div
          role="status"
          className={cn(
            "mb-2 flex items-start gap-3 rounded-card px-4 py-3",
            p.hint.action === "reduce" ? "bg-warning-tint" : "bg-success-tint",
          )}
        >
          {p.hint.action === "reduce" ? (
            <TrendingDown aria-hidden className="mt-0.5 size-[18px] shrink-0 text-warning-ink" />
          ) : (
            <TrendingUp aria-hidden className="mt-0.5 size-[18px] shrink-0 text-success-ink" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-15 text-text">{p.hint.message}</p>
            <div className="mt-2 flex gap-2">
              {p.hint.action === "reduce" && p.hint.suggestedKg != null ? (
                <Button variant="primary" size="sm" onClick={() => p.onApplyHint(p.hint!.suggestedKg!)}>
                  Use {loadText(p.hint.suggestedKg, unit) ?? "it"}
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={p.onDismissHint} className="text-text-2">
                {p.hint.action === "reduce" ? "Keep load" : "Got it"}
              </Button>
            </div>
          </div>
        </div>
      ) : null;

  return (
    <article aria-label={name} className="animate-rise">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-1">
          <p className="label-caps text-text-2">
            {p.supersetLabel ? (
              <>
                <span className="text-ember-ink">Superset {p.supersetLabel}</span>
                {p.supersetWith && p.supersetWith.length > 0 ? <span> · with {p.supersetWith.join(", ")}</span> : null}
              </>
            ) : (
              <>
                Exercise {p.index + 1} of {p.total}
              </>
            )}
          </p>
          <h2 className="mt-1.5">
            <button
              type="button"
              onClick={p.onOpenInfo}
              className="group inline text-left font-display display-tight text-30 text-text text-balance"
            >
              {name}
              <Info aria-hidden className="ml-1.5 inline size-4 align-[3px] text-text-3 group-active:text-text" />
              <span className="sr-only">: cues, history and notes</span>
            </button>
          </h2>
        </div>
        <div className="-mr-2 flex shrink-0 items-center">
          {def ? <FavoriteToggle exerciseId={def.id} name={name} /> : null}
          <IconButton label={`More for ${name}`} icon={<Ellipsis />} onClick={p.onOpenActions} round />
        </div>
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-15 text-text-2">
        <span className="font-mono text-text">{targetText(ex.target, def?.tracking)}</span>
        <span aria-hidden className="text-text-3">·</span>
        <span>
          Rest <span className="font-mono text-text">{restText(ex.target.restS)}</span>
        </span>
        {def?.perSide ? (
          <>
            <span aria-hidden className="text-text-3">·</span>
            <span>{def.tracking === "weight_reps" || def.tracking === "carry" ? "Load per hand" : "Each side"}</span>
          </>
        ) : null}
      </p>

      {rec || ex.rationale ? (
        <div className="mt-4 rounded-card bg-surface-2 px-4 py-3">
          <div className={cn("flex items-center justify-between gap-3", !rec && "hidden")}>
            <div className="flex items-baseline gap-2">
              <span className="label-caps text-text-2">Today</span>
              <span className="font-mono text-17 font-medium text-text">{rec ?? "Bodyweight"}</span>
            </div>
            {barbell && ex.recommendedKg ? (
              <Button variant="ghost" size="sm" leadingIcon={<Weight />} onClick={() => p.onOpenPlates(selected?.massKg ?? ex.recommendedKg ?? 0)} className="-mr-2">
                Plates
              </Button>
            ) : null}
          </div>
          {ex.rationale ? <p className={cn("text-13 text-text-2", rec && "mt-1")}>{ex.rationale}</p> : null}
        </div>
      ) : null}

      {p.note || ex.notes ? (
        <div className="mt-3 flex flex-col gap-1 border-l-2 border-border-strong/50 pl-3 text-13 text-text-2">
          {p.note ? (
            <p>
              <span className="font-semibold text-text">Your note:</span> {p.note}
            </p>
          ) : null}
          {ex.notes ? <p>{ex.notes}</p> : null}
        </div>
      ) : null}

      {ex.skipped ? (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-card border border-dashed border-border px-4 py-4">
          <p className="text-15 text-text-2">Skipped today.</p>
          <Button variant="secondary" size="sm" onClick={p.onUnskip}>
            Do it anyway
          </Button>
        </div>
      ) : (
        <ol aria-label="Sets" className="mt-5 flex flex-col gap-2">
          {ex.sets.map((s) => {
            const workingIndex = working.indexOf(s);
            const prev = s.kind === "working" ? (p.previous?.sets[workingIndex] ?? null) : null;
            const isSel = s.id === p.selectedSetId;
            return (
              <li key={s.id}>
                {s.id === hintBeforeId ? hintEl : null}
                <SetRow
                  set={s}
                  tag={s.kind === "warmup" ? "W" : String(workingIndex + 1)}
                  label={s.kind === "warmup" ? "Warm-up" : `Set ${workingIndex + 1}`}
                  text={setText(s, def?.tracking, unit, { withUnit: true })}
                  previous={prev ? setText(prev, def?.tracking, unit) : null}
                  selected={isSel}
                  onSelect={() => p.onSelectSet(s.id)}
                  onUncheck={() => p.onUncheck(s.id)}
                >
                  {isSel ? (
                    <SetEditor
                      set={s}
                      exercise={ex}
                      def={def}
                      unit={unit}
                      onChange={(patch, cascade) => p.onChangeSet(s.id, patch, cascade)}
                      onRemove={() => p.onRemoveSet(s.id)}
                      onPlates={barbell && s.massKg > 0 ? () => p.onOpenPlates(s.massKg) : undefined}
                    />
                  ) : null}
                </SetRow>
              </li>
            );
          })}
        </ol>
      )}

      {hintAtEnd ? hintEl : null}

      {!ex.skipped ? (
        <Button variant="ghost" onClick={p.onAddSet} className="mt-2 w-full text-text-2">
          + Add set
        </Button>
      ) : null}
    </article>
  );
}

function SetRow({
  set,
  tag,
  label,
  text,
  previous,
  selected,
  onSelect,
  onUncheck,
  children,
}: {
  children?: ReactNode;
  set: WorkoutSet;
  tag: string;
  label: string;
  text: string;
  previous: string | null;
  selected: boolean;
  onSelect: () => void;
  onUncheck: () => void;
}) {
  const done = !!set.completedAt;
  const warm = set.kind === "warmup";
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);
  return (
    <div
      ref={ref}
      className={cn(
        "scroll-mt-36 scroll-mb-56 rounded-card border transition-[background-color,border-color] duration-150",
        selected ? "border-text bg-surface shadow-float" : warm ? "border-dashed border-border bg-transparent" : "border-border bg-surface",
      )}
    >
    <div className="flex min-h-14 items-center gap-1 pr-1.5">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${label}: ${text}${done ? ", done" : ""}. ${selected ? "Editing" : "Tap to edit"}`}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-card py-2 pl-3 text-left"
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-13 font-medium",
            warm ? "border border-dashed border-border-strong/60 text-text-3" : "bg-surface-2 text-text-2",
          )}
        >
          {tag}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={cn("font-mono text-17 tracking-tight", warm ? "text-text-2" : "text-text", done && !selected && "text-text")}>
            {text}
          </span>
          {previous ? <span className="font-mono text-11 text-text-3">Last {previous}</span> : warm ? <span className="text-11 text-text-3">Warm-up</span> : null}
        </span>
      </button>
      {done ? (
        <button
          type="button"
          onClick={onUncheck}
          aria-label={`Uncheck ${label.toLowerCase()}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-text text-bg">
            <Check aria-hidden className="size-[18px]" strokeWidth={2.5} />
          </span>
        </button>
      ) : (
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center">
          <span className={cn("size-8 rounded-full border-2", selected ? "border-ember" : "border-border")} />
        </span>
      )}
    </div>
    {children ? <div className="border-t border-border px-4 pt-4 pb-3">{children}</div> : null}
    </div>
  );
}
