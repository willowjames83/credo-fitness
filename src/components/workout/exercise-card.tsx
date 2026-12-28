"use client";

import { useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Ellipsis, History, Info, TrendingDown, TrendingUp, Trophy, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ExerciseThumb } from "@/components/exercises/movement-photo";
import { FavoriteToggle } from "@/components/exercises/favorite-toggle";
import { briefRationale, isBarbellLoaded, isMetcon, type ExerciseDefinition, type MassUnit, type SetFlag, type WorkoutExercise, type WorkoutSet, type LadderMove } from "@/domain";
import type { PreviousPerformance, SetPatch } from "@/domain/engine/logging";
import { cn } from "@/lib/cn";
import { ROLE_LABEL, prescriptionEffort, prescriptionLine, progressionLine, progressionName, setKindLabel } from "@/lib/programming";
import { restText, setAside, setText } from "./format";
import { SetEditor } from "./set-editor";

/** A live note after a set: the engine raised or lowered the next set (undoable), or a heads-up. */
export interface LiveHint {
  tone: "up" | "down" | "info";
  message: string;
  /** Loads of the later sets before the change, to undo it. */
  undo?: Record<string, number>;
}

const RIR_TAPS = [
  { rir: 0, label: "0" },
  { rir: 1, label: "1" },
  { rir: 2, label: "2" },
  { rir: 3, label: "3+" },
] as const;

export interface ExerciseCardProps {
  exercise: WorkoutExercise;
  def: ExerciseDefinition | undefined;
  unit: MassUnit;
  supersetLabel?: string;
  /** Partner names for the superset caption. */
  supersetWith?: string[];
  /** "30 s to A2" / "90 s after the round" for a superset partner. */
  restLine?: string | null;
  ladder?: LadderMove | null;
  /** Show a quick per-set reps-in-reserve tap. */
  perSetRir?: boolean;
  onSetRir?: (setId: string, rir: number | null) => void;
  previous: PreviousPerformance | null;
  /** Marks on completed sets: a record, or better than the same set last time. */
  flags?: ReadonlyMap<string, SetFlag>;
  note: string | null;
  selectedSetId: string | null;
  hint: LiveHint | null;
  /** The effort question about this exercise, when one is open: shown by the next set. */
  question?: ReactNode;
  onUndoHint: () => void;
  onSelectSet: (setId: string) => void;
  onChangeSet: (setId: string, patch: SetPatch, cascade: boolean) => void;
  onUncheck: (setId: string) => void;
  onRemoveSet: (setId: string) => void;
  onAddSet: () => void;
  onDismissHint: () => void;
  onOpenInfo: () => void;
  /** This exercise's full history (trend, best sets, last sessions, records). */
  onOpenHistory: () => void;
  onOpenActions: () => void;
  onOpenPlates: (kg: number) => void;
  onUnskip: () => void;
  /** A timed hold was stopped: log the time and check the set off. */
  onHoldDone?: (setId: string, seconds: number) => void;
}

/** The one exercise in focus: what to do, why this load, last time, and the sets. */
export function ExerciseCard(p: ExerciseCardProps) {
  const { exercise: ex, def, unit } = p;
  const [whyOpen, setWhyOpen] = useState(false);
  const name = def?.name ?? "Unknown exercise";
  const working = ex.sets.filter((s) => s.kind === "working");
  const barbell = def ? isBarbellLoaded(def) : false;
  const selected = ex.sets.find((s) => s.id === p.selectedSetId) ?? null;
  const hintBeforeId = selected && !selected.completedAt ? selected.id : null;
  const hintAtEnd = hintBeforeId === null;
  // An open question takes the hint's place: its answer is what the next hint will say.
  const hintEl = p.question ? (
    p.question
  ) : p.hint ? (
    <div
      role="status"
      className={cn(
        "mb-2 flex items-center gap-3 rounded-card px-4 py-2.5",
        p.hint.tone === "down" ? "bg-warning-tint" : p.hint.tone === "up" ? "bg-success-tint" : "bg-surface-2",
      )}
    >
      {p.hint.tone === "down" ? (
        <TrendingDown aria-hidden className="size-[18px] shrink-0 text-warning-ink" />
      ) : (
        <TrendingUp aria-hidden className={cn("size-[18px] shrink-0", p.hint.tone === "up" ? "text-success-ink" : "text-text-2")} />
      )}
      <p className="min-w-0 flex-1 text-15 text-text">{p.hint.message}</p>
      {p.hint.undo ? (
        <Button variant="ghost" size="sm" leadingIcon={<Undo2 />} onClick={p.onUndoHint} className="-mr-2 shrink-0 text-text-2">
          Undo
        </Button>
      ) : (
        <Button variant="ghost" size="sm" onClick={p.onDismissHint} className="-mr-2 shrink-0 text-text-2">
          OK
        </Button>
      )}
    </div>
  ) : null;
  const effort = prescriptionEffort(ex);
  const mode = ex.progression ? { name: progressionName(ex.progression), line: progressionLine(ex.progression) } : null;
  const brief = briefRationale(ex);
  // The load is in the header's prescription line; the disclosure holds only what it does not say.
  const hasDetails = !!(brief || ex.rationale || mode || p.note || ex.notes);

  return (
    <article aria-label={name} data-exercise-card className="animate-rise">
      {/* Picture, pairing and actions, then the title. Short screens drop the picture and set the title beside the actions. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 [@media(max-height:700px)]:grid-cols-[minmax(0,1fr)_auto] [@media(max-height:700px)]:items-start [@media(max-height:700px)]:gap-x-2">
        {/* The title below is the named control for the same sheet; the picture is a second way to tap it. */}
        {def ? (
          <button type="button" tabIndex={-1} aria-hidden onClick={p.onOpenInfo} className="rounded-control [@media(max-height:700px)]:hidden">
            <ExerciseThumb exercise={def} className="size-14" />
          </button>
        ) : null}
        <div className={cn("min-w-0 [@media(max-height:700px)]:col-start-1 [@media(max-height:700px)]:pt-1", !def && "col-span-2 [@media(max-height:700px)]:col-span-1")}>
          {/* Position is on the exercise rail; the eyebrow says only the pairing and the role. */}
          {p.supersetLabel || ex.role ? (
            <p className="label-caps text-text-2">
              {p.supersetLabel ? (
                <>
                  <span className="text-text">{isMetcon(ex) ? "Metcon" : "Superset"} {p.supersetLabel}</span>
                  {p.supersetWith && p.supersetWith.length > 0 ? <span> · with {p.supersetWith.join(", ")}</span> : null}
                </>
              ) : null}
              {ex.role && !(p.supersetLabel && isMetcon(ex)) ? <span>{p.supersetLabel ? " · " : ""}{ROLE_LABEL[ex.role]}</span> : null}
            </p>
          ) : null}
        </div>
        <div className="-mr-2 flex items-center [@media(max-height:700px)]:col-start-2 [@media(max-height:700px)]:row-span-2 [@media(max-height:700px)]:row-start-1">
          {def ? <IconButton label={`History of ${name}`} icon={<History />} onClick={p.onOpenHistory} round /> : null}
          {def ? <FavoriteToggle exerciseId={def.id} name={name} /> : null}
          <IconButton label={`More for ${name}`} icon={<Ellipsis />} onClick={p.onOpenActions} round />
        </div>
        <h2 className="col-span-full mt-2 [@media(max-height:700px)]:col-span-1 [@media(max-height:700px)]:col-start-1 [@media(max-height:700px)]:mt-1.5">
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

      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-15 text-text-2">
        <span className="font-mono text-text" data-testid="set-plan">{prescriptionLine(ex, unit, def)}</span>
        {effort ? (
          <>
            <span aria-hidden className="text-text-3">·</span>
            <span data-testid="effort-target">{effort}</span>
          </>
        ) : null}
        <span aria-hidden className="text-text-3">·</span>
        <span>
          {p.restLine ?? (
            <>
              Rest <span className="font-mono text-text">{restText(ex.target.restS)}</span>
            </>
          )}
        </span>
        {def?.perSide ? (
          <>
            <span aria-hidden className="text-text-3">·</span>
            <span>{def.tracking === "weight_reps" || def.tracking === "carry" ? "Load per hand" : "Each side"}</span>
          </>
        ) : null}
      </p>

      {p.ladder ? (
        <p className="mt-3 flex items-center gap-2 text-13 text-text-2" data-testid="ladder-move">
          {p.ladder.direction === "up" ? <ArrowUpRight aria-hidden className="size-4 text-success-ink" /> : <ArrowDownRight aria-hidden className="size-4 text-text-2" />}
          <span>
            {p.ladder.direction === "up" ? "Up a rung" : "Down a rung"}: {p.ladder.from} → <span className="font-medium text-text">{p.ladder.to}</span>
          </span>
        </p>
      ) : null}

      {hasDetails ? (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setWhyOpen((o) => !o)}
            aria-expanded={whyOpen}
            className="-mx-2 flex min-h-11 max-w-full items-center gap-1.5 rounded-control px-2 text-left text-15 text-text-2 active:bg-surface-2"
            data-testid="reason-line"
          >
            <span className="line-clamp-2 min-w-0">{brief ?? "Why this target"}</span>
            {p.note || ex.notes ? <span className="shrink-0 text-13 text-text-3">· note</span> : null}
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-text-3 transition-transform duration-150", whyOpen && "rotate-180")} />
          </button>
          {whyOpen ? (
            <div className="mt-1 flex flex-col gap-1.5 rounded-card bg-surface-2 px-4 py-3 text-13 text-text-2">
              {ex.rationale && ex.rationale !== brief ? <p>{ex.rationale}</p> : null}
              {mode ? (
                <p data-testid="progression-mode">
                  <span className="font-medium text-text">{mode.name}</span> — {mode.line}
                </p>
              ) : null}
              {p.note ? (
                <p>
                  <span className="font-semibold text-text">Your note:</span> {p.note}
                </p>
              ) : null}
              {ex.notes ? <p>{ex.notes}</p> : null}
            </div>
          ) : null}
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
            const kindLabel = setKindLabel(ex, s);
            const target = setAside(s, def?.tracking, effort);
            return (
              <li key={s.id}>
                {s.id === hintBeforeId ? hintEl : null}
                <SetRow
                  set={s}
                  tag={s.kind === "warmup" ? "W" : String(workingIndex + 1)}
                  label={s.kind === "warmup" ? "Warm-up" : `Set ${workingIndex + 1}`}
                  kindLabel={kindLabel}
                  target={target}
                  text={setText(s, def?.tracking, unit, { withUnit: true })}
                  previous={prev ? setText(prev, def?.tracking, unit) : null}
                  flag={p.flags?.get(s.id) ?? null}
                  selected={isSel}
                  onSelect={() => p.onSelectSet(s.id)}
                  onUncheck={() => p.onUncheck(s.id)}
                >
                  {isSel ? (
                    <>
                    <SetEditor
                      set={s}
                      exercise={ex}
                      def={def}
                      unit={unit}
                      onChange={(patch, cascade) => p.onChangeSet(s.id, patch, cascade)}
                      onRemove={() => p.onRemoveSet(s.id)}
                      onPlates={barbell && s.massKg > 0 ? () => p.onOpenPlates(s.massKg) : undefined}
                      onHoldDone={p.onHoldDone ? (sec) => p.onHoldDone!(s.id, sec) : undefined}
                    />
                    {p.perSetRir && s.kind === "working" && p.onSetRir ? (
                      <RirTaps value={s.rir ?? null} target={s.targetRir ?? null} onChange={(r) => p.onSetRir!(s.id, r)} />
                    ) : null}
                    </>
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

function RirTaps({ value, target, onChange }: { value: number | null; target: number | null; onChange: (r: number | null) => void }) {
  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="mb-2 text-13 text-text-2">
        Reps left in the tank{target != null ? <span className="text-text-3"> · target {target <= 1 ? "1" : target === 2 ? "1–2" : `${target}`}</span> : null}
      </p>
      <div role="group" aria-label="Reps in reserve for this set" className="grid grid-cols-4 gap-2">
        {RIR_TAPS.map((t) => {
          const on = value != null && (t.rir === 3 ? value >= 3 : value === t.rir);
          return (
            <button
              key={t.rir}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? null : t.rir)}
              className={cn("h-11 rounded-control border font-mono text-15", on ? "border-text bg-text text-bg" : "border-border bg-surface-2 text-text")}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SetRow({
  set,
  tag,
  label,
  kindLabel,
  target,
  text,
  previous,
  flag,
  selected,
  onSelect,
  onUncheck,
  children,
}: {
  children?: ReactNode;
  set: WorkoutSet;
  tag: string;
  label: string;
  kindLabel?: string | null;
  target?: string | null;
  text: string;
  previous: string | null;
  flag: SetFlag | null;
  selected: boolean;
  onSelect: () => void;
  onUncheck: () => void;
}) {
  const done = !!set.completedAt;
  const warm = set.kind === "warmup";
  const flagText = done && flag ? (flag === "record" ? "Record" : "Beat last time") : null;
  // The logger keeps the selected set clear of the header and the bottom dock (`useRevealActiveSet`).
  return (
    <div
      data-active-set={selected ? "" : undefined}
      className={cn(
        "rounded-card border transition-[background-color,border-color] duration-150",
        selected ? "border-text bg-surface shadow-float" : warm ? "border-dashed border-border bg-transparent" : "border-border bg-surface",
      )}
    >
    <div className="flex min-h-14 items-center gap-1 pr-1.5">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${label}: ${text}${done ? ", done" : ""}${flagText ? `, ${flagText.toLowerCase()}` : ""}. ${selected ? "Editing" : "Tap to edit"}`}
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
          {kindLabel || target || previous || flagText ? (
            <span className="flex flex-wrap gap-x-2 text-13 text-text-2">
              {kindLabel ? <span className="text-11 font-semibold uppercase tracking-[0.06em] leading-[18px]">{kindLabel}</span> : null}
              {flagText ? (
                <span data-testid="set-flag" className={cn("inline-flex items-center gap-1 font-semibold", flag === "record" ? "text-ember-ink" : "text-success-ink")}>
                  {flag === "record" ? <Trophy aria-hidden className="size-3.5" /> : <ArrowUpRight aria-hidden className="size-3.5" />}
                  {flagText}
                </span>
              ) : null}
              {target ? <span data-testid="set-target">{target}</span> : null}
              {previous ? <span>Last <span className="font-mono">{previous}</span></span> : null}
            </span>
          ) : warm ? (
            <span className="text-13 text-text-3">Warm-up</span>
          ) : null}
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
    {children ? <div className="border-t border-border px-4 pt-4 pb-3 [@media(max-height:700px)]:px-3 [@media(max-height:700px)]:pt-2.5 [@media(max-height:700px)]:pb-2">{children}</div> : null}
    </div>
  );
}
