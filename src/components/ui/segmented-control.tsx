"use client";

import Link from "next/link";
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SegmentOption<V extends string = string> {
  value: V;
  label: ReactNode;
  /** When every option has an `href`, the control renders as navigation links. */
  href?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<V extends string = string> {
  options: SegmentOption<V>[];
  value: V;
  /** Called on selection (not called in link mode). */
  onValueChange?: (value: V) => void;
  /** Accessible name for the group. */
  label: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * 2–5 equal-width segments with a sliding thumb. Radio-group semantics (arrow keys move the
 * selection), or a `<nav>` of links when the options carry `href`s.
 */
export function SegmentedControl<V extends string>({
  options,
  value,
  onValueChange,
  label,
  size = "md",
  className,
}: SegmentedControlProps<V>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const isNav = options.every((o) => o.href);
  const refs = useRef<Array<HTMLElement | null>>([]);
  const name = useId();

  function onKeyDown(e: KeyboardEvent) {
    if (isNav) return;
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    let next = index;
    for (let i = 0; i < options.length; i++) {
      next = (next + dir + options.length) % options.length;
      if (!options[next]?.disabled) break;
    }
    const option = options[next];
    if (option) {
      onValueChange?.(option.value);
      refs.current[next]?.focus();
    }
  }

  const segment = cn(
    "relative z-10 flex min-w-0 flex-1 items-center justify-center rounded-[7px] px-3 font-semibold transition-colors duration-150",
    "text-text-2 hover:text-text aria-checked:text-text aria-[current=page]:text-text",
    "disabled:opacity-40 focus-visible:outline-offset-0",
    size === "sm" ? "text-13" : "text-15",
  );

  const Wrapper = isNav ? "nav" : "div";
  return (
    <Wrapper
      role={isNav ? undefined : "radiogroup"}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        "relative flex rounded-control bg-surface-2 p-1",
        size === "sm" ? "h-9" : "h-11",
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-[7px] border border-border bg-surface shadow-[0_1px_2px_rgb(var(--shadow-color)/0.08)] transition-transform duration-250 ease-out"
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option, i) => {
        const selected = i === index;
        if (isNav && option.href) {
          return (
            <Link
              key={option.value}
              href={option.href}
              aria-current={selected ? "page" : undefined}
              className={segment}
              ref={(el) => {
                refs.current[i] = el;
              }}
            >
              <span className="truncate">{option.label}</span>
            </Link>
          );
        }
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            name={name}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onValueChange?.(option.value)}
            className={segment}
            ref={(el) => {
              refs.current[i] = el;
            }}
          >
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </Wrapper>
  );
}
