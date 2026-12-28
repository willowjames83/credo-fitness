"use client";

import { PLAN_DAYS, SESSION_MINUTES, defaultRepRangeFor, planPrefsOf, validSplit, type MetconRun, type PlanPrefs, type TrainingGoal } from "@/domain";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChoiceList } from "@/components/onboarding/choice-list";
import { Disclosure } from "@/components/ui/disclosure";
import { cn } from "@/lib/cn";
import { EMPHASIS_CHOICES, METCON_RUN_CHOICES, RACE_SESSION_CHOICES, REP_RANGE_CHOICES, SUPERSET_CHOICES, accessoryRange, raceDays, splitChoices } from "@/lib/programming";

export type PlanSection = "schedule" | "split" | "style";

/**
 * How you train: days (2–4), session length, split, emphasis, rep range and superset style. One
 * form for onboarding (split over a step and a sheet with `sections`) and "Build my plan". With
 * schedule and style (the default), days, minutes and the rep range come first (the rep range is
 * always asked), then `extra` (e.g. goal and place), and split, emphasis and supersets sit under
 * one "Fine-tune" disclosure as compact pill groups with the chosen option's one line under each;
 * it starts open when any of them differs from the defaults for `goal`. Otherwise each listed section renders on its own:
 * `schedule` is days and minutes, `split` the split, `style` emphasis, rep range and supersets,
 * as large choice cards, or as the compact pill groups with `compact`. A race goal (HYROX) has a
 * week of strength and metcon days instead of a split: the kind of session and the run between
 * rounds, asked up front after `extra`.
 */
export function PlanPreferencesForm({
  value,
  onChange,
  sections = ["schedule", "style"],
  compact = false,
  goal,
  extra,
  fineTuneExtra,
}: {
  value: PlanPrefs;
  onChange: (next: PlanPrefs) => void;
  sections?: PlanSection[];
  /** Pill groups instead of large cards when the sections render on their own. */
  compact?: boolean;
  /** The goal the defaults come from (opens Fine-tune when the user has customised); "hyrox" asks for sessions, not a split. */
  goal?: TrainingGoal;
  /** Rendered after days and minutes (both sections only). */
  extra?: ReactNode;
  /** Rendered at the end of the Fine-tune disclosure (both sections only). */
  fineTuneExtra?: ReactNode;
}) {
  const set = (patch: Partial<PlanPrefs>) => onChange({ ...value, ...patch });
  const range = REP_RANGE_CHOICES.find((r) => r.value === value.repRange);
  const race = goal === "hyrox";
  const both = sections.includes("schedule") && sections.includes("style");
  const pills = both || compact;
  const [fineTuneOpen] = useState(() => {
    if (!both || !goal) return false;
    const d = planPrefsOf(null, goal);
    return (!race && value.split !== d.split) || value.emphasis !== d.emphasis || value.supersetStyle !== d.supersetStyle;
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
  const splits = splitChoices(value.daysPerWeek);
  const chosenSplit = splits.find((c) => c.value === value.split);
  const raceWeek = (
    <>
      <Field label="Sessions">
        <Pills label="Sessions" value={value.raceSessions} onChange={(s) => set({ raceSessions: s })} options={RACE_SESSION_CHOICES.map((c) => ({ value: c.value, label: c.title }))} />
        <p className="text-13 text-text-2">
          {RACE_SESSION_CHOICES.find((c) => c.value === value.raceSessions)?.line}{" "}
          <span className="font-mono text-text">{raceDays(value.daysPerWeek, value.raceSessions).join(" · ")}</span>
        </p>
      </Field>
      {value.raceSessions === "strength" ? null : <MetconRunField value={value.metconRunM} onChange={(m) => set({ metconRunM: m })} />}
    </>
  );
  const split = race ? (
    raceWeek
  ) : pills ? (
    <Field label="Split">
      <Pills label="Split" value={value.split} onChange={(s) => set({ split: s })} options={splits.map((c) => ({ value: c.value, label: c.title }))} />
      {chosenSplit ? (
        <p className="text-13 text-text-2">
          {chosenSplit.line} <span className="font-mono text-text">{chosenSplit.days.join(" · ")}</span>
        </p>
      ) : null}
    </Field>
  ) : (
    <Field label="Split" hint="How the week is divided. The day names show what you'd train.">
      <ChoiceList
        label="Split"
        value={value.split}
        onValueChange={(s) => set({ split: s })}
        options={splits.map((c) => ({
          value: c.value,
          title: c.title,
          tag: c.value === "auto" ? "Recommended" : undefined,
          description: c.line,
          meta: <span className="font-mono">{c.days.join(" · ")}</span>,
        }))}
      />
    </Field>
  );
  const emphasisLine = EMPHASIS_CHOICES.find((c) => c.value === value.emphasis)?.line;
  const supersetLine = SUPERSET_CHOICES.find((c) => c.value === value.supersetStyle)?.line;
  const repRangePills = (
    <Field label="Rep range">
      <Pills label="Rep range" mono value={value.repRange} onChange={(r) => set({ repRange: r })} options={REP_RANGE_CHOICES.map((r) => ({ value: r.value, label: r.title }))} />
      <p className="text-13 text-text-2">
        {range?.line} Accessories: <span className="font-mono text-text">{accessoryRange(value.repRange)}</span>.
      </p>
    </Field>
  );
  const style = pills ? (
    <>
      <Field label="Emphasis">
        <Pills
          label="Emphasis"
          value={value.emphasis}
          onChange={(e) => set({ emphasis: e, repRange: defaultRepRangeFor(value, e) })}
          options={EMPHASIS_CHOICES.map((c) => ({ value: c.value, label: c.title }))}
        />
        {emphasisLine ? <p className="text-13 text-text-2">{emphasisLine}</p> : null}
      </Field>
      {both ? null : repRangePills}
      <Field label="Supersets">
        <Pills label="Supersets" value={value.supersetStyle} onChange={(s) => set({ supersetStyle: s })} options={SUPERSET_CHOICES.map((c) => ({ value: c.value, label: c.title }))} />
        {supersetLine ? <p className="text-13 text-text-2">{supersetLine}</p> : null}
      </Field>
    </>
  ) : (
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
        {repRangePills}
        {extra}
        {race ? raceWeek : null}
        <Disclosure
          className="-mx-4 border-t border-border"
          contentClassName="flex flex-col gap-6 pt-2"
          defaultOpen={fineTuneOpen}
          title={
            <>
              <span className="block">Fine-tune</span>
              <span className="block truncate text-13 font-normal text-text-2">{race ? "Emphasis, supersets" : "Split, emphasis, supersets"}</span>
            </>
          }
        >
          {race ? null : split}
          {style}
          {fineTuneExtra}
        </Disclosure>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col", pills ? "gap-6" : "gap-8")}>
      {sections.includes("schedule") ? (
        <>
          {days}
          {minutes}
        </>
      ) : null}
      {sections.includes("split") ? split : null}
      {sections.includes("style") ? style : null}
    </div>
  );
}

/** The run that opens each round of a metcon: 1 km, 500 m or none. */
export function MetconRunField({ value, onChange }: { value: MetconRun; onChange: (m: MetconRun) => void }) {
  return (
    <Field label="Run each round">
      <Pills label="Run each round" value={value} onChange={onChange} options={METCON_RUN_CHOICES.map((c) => ({ value: c.value, label: c.title }))} />
    </Field>
  );
}

/** A labelled group of controls (the form's one label style). */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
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

/** Compact single choice: wrapping pills (a radio group with arrow-key movement). */
function Pills<V extends string | number>({
  label,
  options,
  value,
  onChange,
  mono,
}: {
  label: string;
  options: ReadonlyArray<{ value: V; label: string }>;
  value: V;
  onChange: (v: V) => void;
  mono?: boolean;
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
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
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
              "flex min-h-11 items-center rounded-full border px-4 text-15 transition-[background-color,border-color,color,transform] duration-150 active:scale-95",
              mono && "font-mono",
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
