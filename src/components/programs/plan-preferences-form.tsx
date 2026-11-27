"use client";

import { PLAN_DAYS, SESSION_MINUTES, defaultRepRangeFor, validSplit, type PlanPrefs } from "@/domain";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { ChoiceList } from "@/components/onboarding/choice-list";
import { cn } from "@/lib/cn";
import { EMPHASIS_CHOICES, REP_RANGE_CHOICES, SUPERSET_CHOICES, accessoryRange, splitChoices } from "@/lib/programming";

export type PlanSection = "schedule" | "style";

/**
 * How you train: days (2–4), session length, split, emphasis, rep range and superset style. One
 * form for onboarding (split over two screens with `sections`) and "Build my plan".
 */
export function PlanPreferencesForm({
  value,
  onChange,
  sections = ["schedule", "style"],
}: {
  value: PlanPrefs;
  onChange: (next: PlanPrefs) => void;
  sections?: PlanSection[];
}) {
  const set = (patch: Partial<PlanPrefs>) => onChange({ ...value, ...patch });
  const range = REP_RANGE_CHOICES.find((r) => r.value === value.repRange);
  return (
    <div className="flex flex-col gap-8">
      {sections.includes("schedule") ? (
        <>
          <Field label="Strength days per week">
            <Tiles
              label="Days per week"
              options={PLAN_DAYS.map((d) => ({ value: d, label: String(d) }))}
              value={value.daysPerWeek}
              onChange={(d) => set({ daysPerWeek: d, split: validSplit(value.split, d) })}
            />
          </Field>
          <Field label="Minutes per session">
            <Tiles
              label="Session length in minutes"
              options={SESSION_MINUTES.map((m) => ({ value: m, label: String(m) }))}
              value={value.sessionMinutes}
              onChange={(m) => set({ sessionMinutes: m })}
            />
          </Field>
          <Field label="Split" hint="How the week is divided. The day names show what you'd train.">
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
        </>
      ) : null}
      {sections.includes("style") ? (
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
      ) : null}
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
