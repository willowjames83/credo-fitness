"use client";

import { PLAN_DAYS, SESSION_MINUTES, defaultRepRangeFor, planPrefsOf, validSplit, type PlanPrefs, type TrainingGoal } from "@/domain";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ChoiceList } from "@/components/onboarding/choice-list";
import { cn } from "@/lib/cn";
import { EMPHASIS_CHOICES, REP_RANGE_CHOICES, SUPERSET_CHOICES, accessoryRange, splitChoices } from "@/lib/programming";

export type PlanSection = "schedule" | "style";

/**
 * How you train: days (2–4), session length, split, emphasis, rep range and superset style. One
 * form for onboarding (split over two screens with `sections`) and "Build my plan". With both
 * sections (the default), days and minutes come first, then `extra` (e.g. goal and place), and
 * split, emphasis, rep range and supersets sit under one "Fine-tune" disclosure with their
 * defaults; it starts open when any of them differs from the defaults for `goal`.
 */
export function PlanPreferencesForm({
  value,
  onChange,
  sections = ["schedule", "style"],
  goal,
  extra,
  fineTuneExtra,
}: {
  value: PlanPrefs;
  onChange: (next: PlanPrefs) => void;
  sections?: PlanSection[];
  /** The goal the defaults come from (opens Fine-tune when the user has customised). */
  goal?: TrainingGoal;
  /** Rendered after days and minutes (both sections only). */
  extra?: ReactNode;
  /** Rendered at the end of the Fine-tune disclosure (both sections only). */
  fineTuneExtra?: ReactNode;
}) {
  const set = (patch: Partial<PlanPrefs>) => onChange({ ...value, ...patch });
  const range = REP_RANGE_CHOICES.find((r) => r.value === value.repRange);
  const both = sections.includes("schedule") && sections.includes("style");
  const [fineTune, setFineTune] = useState(() => {
    if (!both || !goal) return false;
    const d = planPrefsOf(null, goal);
    return value.split !== d.split || value.emphasis !== d.emphasis || value.repRange !== d.repRange || value.supersetStyle !== d.supersetStyle;
  });

  const days = (
    <Field label="Strength days per week">
      <Tiles
        label="Days per week"
        options={PLAN_DAYS.map((d) => ({ value: d, label: String(d) }))}
        value={value.daysPerWeek}
        onChange={(d) => set({ daysPerWeek: d, split: validSplit(value.split, d) })}
      />
    </Field>
  );
  const minutes = (
    <Field label="Minutes per session">
      <Tiles
        label="Session length in minutes"
        options={SESSION_MINUTES.map((m) => ({ value: m, label: String(m) }))}
        value={value.sessionMinutes}
        onChange={(m) => set({ sessionMinutes: m })}
      />
    </Field>
  );
  const split = (
    <Field label="Split" hint={both ? undefined : "How the week is divided. The day names show what you'd train."}>
      <ChoiceList
        label="Split"
        value={value.split}
        onValueChange={(s) => set({ split: s })}
        options={splitChoices(value.daysPerWeek).map((c) => ({
          value: c.value,
          title: c.title,
          tag: c.value === "auto" ? "Recommended" : undefined,
          description: c.line,
          meta: <span className="font-mono">{c.days.join(" · ")}</span>,
        }))}
      />
    </Field>
  );
  const style = (
    <>
      <Field label="Emphasis">
        <ChoiceList
          label="Emphasis"
          value={value.emphasis}
          onValueChange={(e) => set({ emphasis: e, repRange: defaultRepRangeFor(value, e) })}
          options={EMPHASIS_CHOICES.map((c) => ({ value: c.value, title: c.title, description: c.line }))}
        />
      </Field>
      <Field label="Rep range" hint="For main and secondary lifts.">
        <Tiles
          label="Rep range"
          options={REP_RANGE_CHOICES.map((r) => ({ value: r.value, label: r.title }))}
          value={value.repRange}
          onChange={(r) => set({ repRange: r })}
        />
        <p className="text-13 text-text-2">
          {range?.line} Accessories sit one band higher: <span className="font-mono text-text">{accessoryRange(value.repRange)}</span>.
        </p>
      </Field>
      <Field label="Supersets">
        <ChoiceList
          label="Supersets"
          value={value.supersetStyle}
          onValueChange={(s) => set({ supersetStyle: s })}
          options={SUPERSET_CHOICES.map((c) => ({ value: c.value, title: c.title, description: c.line }))}
        />
      </Field>
    </>
  );

  if (both) {
    return (
      <div className="flex flex-col gap-6">
        {days}
        {minutes}
        {extra}
        <div className="border-t border-border">
          <button
            type="button"
            aria-expanded={fineTune}
            onClick={() => setFineTune((o) => !o)}
            className="flex min-h-13 w-full items-center gap-2 text-left"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-15 font-medium text-text">Fine-tune</span>
              <span className="truncate text-13 text-text-2">Split, emphasis, rep range, supersets</span>
            </span>
            <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-text-3 transition-transform duration-150", fineTune && "rotate-180")} />
          </button>
          {fineTune ? (
            <div className="flex flex-col gap-8 pt-3 pb-2">
              {split}
              {style}
              {fineTuneExtra}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {sections.includes("schedule") ? (
        <>
          {days}
          {minutes}
          {split}
        </>
      ) : null}
      {sections.includes("style") ? style : null}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-15 font-medium text-text">{label}</p>
        {hint ? <p className="mt-0.5 text-13 text-text-2">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Big single-choice tiles (a radio group with arrow-key movement). */
export function Tiles<V extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: V; label: string }>;
  value: V;
  onChange: (v: V) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = Math.max(0, options.findIndex((o) => o.value === value));
  function onKeyDown(e: KeyboardEvent, i: number) {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + options.length) % options.length;
    onChange(options[n]!.value);
    refs.current[n]?.focus();
  }
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === active ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex h-14 items-center justify-center rounded-card border font-mono text-17 transition-[background-color,border-color,color,transform] duration-150 active:scale-95",
              selected ? "border-text bg-text text-bg" : "border-border bg-surface text-text hover:border-border-strong",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
