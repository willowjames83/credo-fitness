"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export interface Choice<V extends string> {
  value: V;
  title: ReactNode;
  description?: ReactNode;
  /** Small tag after the title ("Recommended"). */
  tag?: ReactNode;
  /** Extra content shown under the description (e.g. a detail line). */
  meta?: ReactNode;
}

/**
 * Large single-choice cards (a radio group with roving focus). Used for one-question onboarding
 * screens where each option needs a sentence of explanation. `onCommit` runs when an option is
 * chosen deliberately (a tap, Enter or Space), not when arrow keys move through the options, so
 * a step can advance on the choice without trapping keyboard users.
 */
export function ChoiceList<V extends string>({
  label,
  labelledBy,
  value,
  onValueChange,
  onCommit,
  options,
  error,
  className,
}: {
  label: string;
  /** Id of a visible element that names the group (overrides `label` for assistive tech). */
  labelledBy?: string;
  value: V | null;
  onValueChange: (value: V) => void;
  onCommit?: (value: V) => void;
  options: ReadonlyArray<Choice<V>>;
  error?: string;
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  function onKeyDown(e: KeyboardEvent, i: number) {
    const dir =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + options.length) % options.length;
    onValueChange(options[next]!.value);
    refs.current[next]?.focus();
  }

  return (
    <div className={className}>
      <div
        role="radiogroup"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-invalid={error ? true : undefined}
        className="flex flex-col gap-2.5"
      >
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
              onClick={() => {
                onValueChange(o.value);
                onCommit?.(o.value);
              }}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "flex min-h-16 w-full items-start gap-3 rounded-card border bg-surface px-4 py-3.5 text-left",
                "transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.99]",
                selected
                  ? "border-text ring-1 ring-text"
                  : "border-border hover:border-border-strong",
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-17 font-semibold text-text">
                  {o.title}
                  {o.tag ? <span className="label-caps text-ember-ink">{o.tag}</span> : null}
                </span>
                {o.description ? (
                  <span className="text-15 text-text-2">{o.description}</span>
                ) : null}
                {o.meta ? <span className="mt-1 text-13 text-text-3">{o.meta}</span> : null}
              </span>
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
                  selected ? "border-text bg-text text-bg" : "border-border-strong",
                )}
              >
                {selected ? <Check className="size-3.5" strokeWidth={3} /> : null}
              </span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-13 text-danger-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
