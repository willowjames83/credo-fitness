"use client";

import { Check } from "lucide-react";
import { useId, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface RadioListOption<V extends string> {
  value: V;
  label: ReactNode;
  description?: ReactNode;
}

/** A settings-style single choice: a card of rows with a check on the selected one. */
export function RadioList<V extends string>({
  label,
  options,
  value,
  onValueChange,
}: {
  label: string;
  options: RadioListOption<V>[];
  value: V;
  onValueChange: (value: V) => void;
}) {
  const name = useId();
  const index = options.findIndex((o) => o.value === value);

  function onKeyDown(e: KeyboardEvent) {
    const dir =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const next = options[(Math.max(0, index) + dir + options.length) % options.length];
    if (next) {
      onValueChange(next.value);
      document.getElementById(`${name}-${next.value}`)?.focus();
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border"
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            id={`${name}-${o.value}`}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (index < 0 && o === options[0]) ? 0 : -1}
            onClick={() => onValueChange(o.value)}
            className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2 focus-visible:outline-offset-[-3px]"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={cn("text-15 text-text", selected ? "font-semibold" : "font-medium")}>
                {o.label}
              </span>
              {o.description ? <span className="text-13 text-text-2">{o.description}</span> : null}
            </span>
            <Check
              aria-hidden
              className={cn("size-5 shrink-0 text-text", selected ? "opacity-100" : "opacity-0")}
              strokeWidth={2.4}
            />
          </button>
        );
      })}
    </div>
  );
}
